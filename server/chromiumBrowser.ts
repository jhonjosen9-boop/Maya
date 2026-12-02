import express, { type Express, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type BrowserContext, type CDPSession, type Dialog, type Download, type FileChooser, type Page } from 'playwright-core';
import { WebSocketServer, WebSocket } from 'ws';

export interface BrowserDownloadRecord {
  id: string;
  tabId: string;
  filename: string;
  url: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'in_progress' | 'completed' | 'failed' | 'canceled';
  createdAt: string;
  error?: string;
  filePath: string;
}

interface ManagedTab {
  id: string;
  page: Page;
  cdp: CDPSession;
  url: string;
  title: string;
  faviconUrl?: string;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  zoomFactor: number;
  width: number;
  height: number;
  screencastActive: boolean;
  lastActiveAt: number;
  lastHoverCheckAt?: number;
  cachedText?: string;
  cachedInteractive?: string[];
  cachedMediaState?: { hasVideo: boolean; paused: boolean; currentTime: number; duration: number };
}

interface PendingChooser {
  chooser: FileChooser;
  tabId: string;
  createdAt: number;
}

interface PendingDialog {
  dialog: Dialog;
  tabId: string;
  createdAt: number;
}

const KEY_CODE_MAP: Record<string, { code: string; keyCode: number; text?: string }> = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  Delete: { code: 'Delete', keyCode: 46 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
  PageUp: { code: 'PageUp', keyCode: 33 },
  PageDown: { code: 'PageDown', keyCode: 34 },
  Insert: { code: 'Insert', keyCode: 45 },
  ' ': { code: 'Space', keyCode: 32, text: ' ' },
};

function findChromiumExecutable(): string | undefined {
  const roots = ['/ms-playwright', path.join(process.env.HOME || '/root', '.cache/ms-playwright')];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root);
      for (const entry of entries) {
        if (entry.startsWith('chromium-')) {
          const candidate = path.join(root, entry, 'chrome-linux', 'chrome');
          if (fs.existsSync(candidate)) return candidate;
        }
      }
      for (const entry of entries) {
        if (entry.startsWith('chromium_headless_shell-')) {
          const candidate = path.join(root, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
          if (fs.existsSync(candidate)) return candidate;
        }
      }
    } catch {
      // ignore fs errors
    }
  }
  try {
    const fallback = chromium.executablePath();
    if (fallback && fs.existsSync(fallback)) return fallback;
  } catch {
    // ignore
  }
  return undefined;
}

function sanitizeDownloadFilename(rawName: string): string {
  const base = path.basename(rawName || 'download.bin')
    .replace(/[\r\n\t<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim();
  return (base || 'download.bin').slice(0, 140);
}

export function setupChromiumBrowser(
  app: Express,
  browserWss: WebSocketServer,
  rootDir: string,
  validatePublicHttpUrl: (rawUrl: string) => Promise<URL>
) {
  const profileDir = path.resolve(rootDir, '.nova-browser-profile');
  const downloadsDir = path.resolve(rootDir, '.nova-browser-downloads');
  const uploadsDir = path.resolve(rootDir, '.nova-browser-uploads');

  fs.mkdirSync(profileDir, { recursive: true });
  fs.mkdirSync(downloadsDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });

  let context: BrowserContext | null = null;
  let contextInitPromise: Promise<BrowserContext> | null = null;
  let browserEngineError: string | null = null;
  const executablePath = findChromiumExecutable();

  const tabs = new Map<string, ManagedTab>();
  const pageToTabId = new Map<Page, string>();
  const downloads = new Map<string, BrowserDownloadRecord>();
  const pendingChoosers = new Map<string, PendingChooser>();
  const pendingDialogs = new Map<string, PendingDialog>();
  const validatedHostCache = new Map<string, number>();

  // Client WebSockets subscribed to browser events & frames
  const clientSockets = new Map<WebSocket, { activeTabId: string | null }>();

  const broadcast = (payload: Record<string, unknown>, onlyTabId?: string) => {
    const encoded = JSON.stringify(payload);
    for (const [ws, meta] of clientSockets.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (onlyTabId && meta.activeTabId !== onlyTabId) continue;
      ws.send(encoded);
    }
  };

  const emitTabState = (tab: ManagedTab) => {
    broadcast({
      type: 'tab_state',
      tabId: tab.id,
      url: tab.url,
      title: tab.title,
      faviconUrl: tab.faviconUrl,
      isLoading: tab.isLoading,
      canGoBack: tab.canGoBack,
      canGoForward: tab.canGoForward,
      zoomFactor: tab.zoomFactor,
    });
  };

  const refreshTabNavState = async (tab: ManagedTab) => {
    if (tab.page.isClosed()) return;
    try {
      tab.url = tab.page.url() || tab.url;
      const meta = await tab.page
        .evaluate(() => {
          const iconEl = document.querySelector(
            'link[rel="icon"], link[rel="shortcut icon"], link[rel*="icon"]'
          ) as HTMLLinkElement | null;
          let iconHref = iconEl?.href || '';
          if (!iconHref && /^https?:$/i.test(window.location.protocol)) {
            iconHref = `${window.location.origin}/favicon.ico`;
          }
          const text = (document.body?.innerText || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 3200);
          const interactive: string[] = [];
          const els = document.querySelectorAll(
            'a[href], button, [role="button"], input, textarea, [contenteditable="true"]'
          );
          for (const el of Array.from(els)) {
            if (interactive.length >= 25) break;
            const h = el as HTMLElement;
            const rect = h.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) continue;
            const label = (
              h.innerText ||
              h.getAttribute('aria-label') ||
              (h as HTMLInputElement).placeholder ||
              h.getAttribute('title') ||
              ''
            )
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 60);
            if (label) {
              interactive.push(`${h.tagName.toLowerCase()}: ${label}`);
            }
          }
          const vid = document.querySelector('video, audio') as HTMLMediaElement | null;
          const mediaState = vid
            ? {
                hasVideo: true,
                paused: vid.paused,
                currentTime: Math.round(vid.currentTime || 0),
                duration: Math.round(Number.isFinite(vid.duration) ? vid.duration : 0),
              }
            : { hasVideo: false, paused: true, currentTime: 0, duration: 0 };
          return {
            title: document.title || '',
            faviconUrl: /^https?:\/\//i.test(iconHref) ? iconHref : '',
            text,
            interactive,
            mediaState,
          };
        })
        .catch(() => null);
      if (meta?.title) tab.title = meta.title;
      if (meta?.faviconUrl) tab.faviconUrl = meta.faviconUrl;
      if (meta?.text !== undefined) tab.cachedText = meta.text;
      if (meta?.interactive) tab.cachedInteractive = meta.interactive;
      if (meta?.mediaState) tab.cachedMediaState = meta.mediaState;
      const navHistory = await tab.cdp
        .send('Page.getNavigationHistory')
        .catch(() => null) as { currentIndex?: number; entries?: unknown[] } | null;
      if (navHistory && typeof navHistory.currentIndex === 'number' && Array.isArray(navHistory.entries)) {
        tab.canGoBack = navHistory.currentIndex > 0;
        tab.canGoForward = navHistory.currentIndex < navHistory.entries.length - 1;
      }
      emitTabState(tab);
    } catch {
      // ignore closed/navigating races
    }
  };

  const ensureYouTubePlaybackIfNeeded = async (tab: ManagedTab) => {
    if (tab.page.isClosed()) return;
    if (!/youtube\.com\/(watch|shorts)/i.test(tab.url)) return;
    await tab.page
      .evaluate(() => {
        const consentBtn = Array.from(document.querySelectorAll('button')).find((b) =>
          /accept all|reject all|i agree/i.test((b.innerText || b.getAttribute('aria-label') || '').trim())
        );
        if (consentBtn) consentBtn.click();

        const video = document.querySelector('video') as HTMLVideoElement | null;
        if (video) {
          // Headless container cannot route Chromium audio; client plays synced stereo audio
          video.muted = true;
          if (video.paused) {
            void video.play().catch(() => {
              const playBtn = document.querySelector('.ytp-large-play-button, .ytp-play-button') as HTMLElement | null;
              playBtn?.click();
            });
          }
        }
      })
      .catch(() => undefined);
  };

  const syncScreencasts = async () => {
    const watchedTabs = new Set<string>();
    for (const meta of clientSockets.values()) {
      if (meta.activeTabId) watchedTabs.add(meta.activeTabId);
    }

    for (const tab of tabs.values()) {
      if (tab.page.isClosed()) continue;
      const shouldStream = watchedTabs.has(tab.id);
      if (shouldStream && !tab.screencastActive) {
        tab.screencastActive = true;
        await tab.cdp
          .send('Page.startScreencast', {
            format: 'jpeg',
            quality: 82,
            maxWidth: tab.width,
            maxHeight: tab.height,
            everyNthFrame: 1,
          })
          .catch(() => {
            tab.screencastActive = false;
          });
      } else if (!shouldStream && tab.screencastActive) {
        tab.screencastActive = false;
        await tab.cdp.send('Page.stopScreencast').catch(() => undefined);
      }
    }
  };

  const verifySafeUrlCached = async (rawUrl: string): Promise<boolean> => {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return false;
    }
    if (
      parsed.protocol === 'about:' ||
      parsed.protocol === 'data:' ||
      parsed.protocol === 'blob:'
    ) {
      return true;
    }
    if (parsed.protocol === 'ws:' || parsed.protocol === 'wss:') {
      const httpEquiv = rawUrl.replace(/^ws/i, 'http');
      const hostKey = parsed.hostname.toLowerCase();
      const cachedUntil = validatedHostCache.get(hostKey);
      if (cachedUntil && cachedUntil > Date.now()) {
        return true;
      }
      try {
        await validatePublicHttpUrl(httpEquiv);
        validatedHostCache.set(hostKey, Date.now() + 30_000);
        return true;
      } catch {
        return false;
      }
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const hostKey = parsed.hostname.toLowerCase();
    const cachedUntil = validatedHostCache.get(hostKey);
    if (cachedUntil && cachedUntil > Date.now()) {
      return true;
    }
    try {
      await validatePublicHttpUrl(rawUrl);
      validatedHostCache.set(hostKey, Date.now() + 30_000);
      if (validatedHostCache.size > 500) {
        const firstKey = validatedHostCache.keys().next().value;
        if (firstKey) validatedHostCache.delete(firstKey);
      }
      return true;
    } catch {
      return false;
    }
  };

  const attachPageListeners = async (tabId: string, page: Page, initialUrl?: string): Promise<ManagedTab> => {
    const cdp = await page.context().newCDPSession(page);
    const tab: ManagedTab = {
      id: tabId,
      page,
      cdp,
      url: initialUrl || page.url() || 'about:blank',
      title: 'New Tab',
      isLoading: false,
      canGoBack: false,
      canGoForward: false,
      zoomFactor: 1,
      width: 1024,
      height: 680,
      screencastActive: false,
      lastActiveAt: Date.now(),
    };

    tabs.set(tabId, tab);
    pageToTabId.set(page, tabId);

    cdp.on('Page.screencastFrame', (params) => {
      void cdp.send('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => undefined);
      if (!tab.screencastActive) return;
      broadcast(
        {
          type: 'frame',
          tabId: tab.id,
          data: params.data,
          width: tab.width,
          height: tab.height,
        },
        tab.id
      );
    });

    page.on('framenavigated', (frame) => {
      if (frame !== page.mainFrame()) return;
      tab.url = frame.url() || tab.url;
      tab.isLoading = true;
      void refreshTabNavState(tab);
    });

    page.on('domcontentloaded', () => {
      if (tab.zoomFactor !== 1) {
        void page
          .evaluate((zf) => {
            if (document.documentElement) {
              document.documentElement.style.zoom = String(zf);
            }
          }, tab.zoomFactor)
          .catch(() => undefined);
      }
      void refreshTabNavState(tab);
      void ensureYouTubePlaybackIfNeeded(tab);
    });

    page.on('load', () => {
      tab.isLoading = false;
      void refreshTabNavState(tab);
      void ensureYouTubePlaybackIfNeeded(tab);
    });

    page.on('download', (download: Download) => {
      const id = `dl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const cleanName = sanitizeDownloadFilename(download.suggestedFilename());
      const storedName = `${id}_${cleanName}`;
      const targetPath = path.resolve(downloadsDir, storedName);
      if (!targetPath.startsWith(downloadsDir + path.sep)) {
        void download.cancel().catch(() => undefined);
        return;
      }

      const record: BrowserDownloadRecord = {
        id,
        tabId: tab.id,
        filename: cleanName,
        url: download.url(),
        totalBytes: 0,
        receivedBytes: 0,
        state: 'in_progress',
        createdAt: new Date().toISOString(),
        filePath: targetPath,
      };
      downloads.set(id, record);
      broadcast({ type: 'download_updated', download: { ...record, filePath: undefined } });

      void (async () => {
        try {
          await download.saveAs(targetPath);
          const stat = fs.statSync(targetPath);
          record.state = 'completed';
          record.totalBytes = stat.size;
          record.receivedBytes = stat.size;
        } catch (err) {
          const failure = await download.failure().catch(() => null);
          record.state = failure === 'canceled' ? 'canceled' : 'failed';
          record.error = failure || (err instanceof Error ? err.message : 'Download failed');
        }
        broadcast({ type: 'download_updated', download: { ...record, filePath: undefined } });
      })();
    });

    page.on('filechooser', (chooser: FileChooser) => {
      const chooserId = `fc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      pendingChoosers.set(chooserId, { chooser, tabId: tab.id, createdAt: Date.now() });
      setTimeout(() => {
        pendingChoosers.delete(chooserId);
      }, 5 * 60_000);
      broadcast({
        type: 'file_chooser',
        chooserId,
        tabId: tab.id,
        multiple: chooser.isMultiple(),
      });
    });

    page.on('dialog', (dialog: Dialog) => {
      const dialogId = `dlg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      pendingDialogs.set(dialogId, { dialog, tabId: tab.id, createdAt: Date.now() });
      setTimeout(() => {
        const pending = pendingDialogs.get(dialogId);
        if (pending) {
          pendingDialogs.delete(dialogId);
          void pending.dialog.dismiss().catch(() => undefined);
        }
      }, 60_000);
      broadcast({
        type: 'js_dialog',
        dialogId,
        tabId: tab.id,
        dialogType: dialog.type(),
        message: dialog.message(),
        defaultValue: dialog.defaultValue(),
      });
    });

    page.on('close', () => {
      tabs.delete(tab.id);
      pageToTabId.delete(page);
    });

    return tab;
  };

  const ensureContext = async (): Promise<BrowserContext> => {
    if (context) return context;
    if (contextInitPromise) return contextInitPromise;

    contextInitPromise = (async () => {
      try {
        const ctx = await chromium.launchPersistentContext(profileDir, {
          executablePath,
          headless: true,
          acceptDownloads: true,
          viewport: { width: 1024, height: 680 },
          userAgent:
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          locale: 'en-US',
          args: [
            '--no-sandbox',
            '--disable-dev-shm-usage',
            '--disable-blink-features=AutomationControlled',
            '--disable-infobars',
            '--autoplay-policy=no-user-gesture-required',
            '--window-size=1440,900',
          ],
        });

        await ctx.addInitScript(() => {
          Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        });

        // SSRF protection on all subresource & main-frame requests inside Chromium
        await ctx.route('**/*', async (route) => {
          const reqUrl = route.request().url();
          const ok = await verifySafeUrlCached(reqUrl);
          if (!ok) {
            await route.abort('blockedbyclient').catch(() => undefined);
            return;
          }
          await route.continue().catch(() => undefined);
        });

        ctx.on('page', (newPage) => {
          // If this page was created by ensureTab, pageToTabId already has it or will set it immediately
          setTimeout(() => {
            if (pageToTabId.has(newPage) || newPage.isClosed()) return;
            const newTabId = `tab-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
            void (async () => {
              const opener = await newPage.opener().catch(() => null);
              const openerTabId = opener ? pageToTabId.get(opener) : undefined;
              const managed = await attachPageListeners(newTabId, newPage, newPage.url());
              broadcast({
                type: 'new_tab_opened',
                tabId: managed.id,
                openerTabId,
                url: newPage.url() || 'about:blank',
                title: 'New Tab',
              });
              await refreshTabNavState(managed);
              await syncScreencasts();
            })();
          }, 30);
        });

        ctx.on('close', () => {
          context = null;
          contextInitPromise = null;
          tabs.clear();
          pageToTabId.clear();
        });

        context = ctx;
        browserEngineError = null;
        return ctx;
      } catch (err) {
        browserEngineError = err instanceof Error ? err.message : 'Failed to start Chromium engine';
        contextInitPromise = null;
        throw err;
      }
    })();

    return contextInitPromise;
  };

  const ensureTab = async (tabId: string, width = 1024, height = 680): Promise<ManagedTab> => {
    const existing = tabs.get(tabId);
    if (existing && !existing.page.isClosed()) {
      existing.lastActiveAt = Date.now();
      return existing;
    }

    const ctx = await ensureContext();
    // Reuse initial blank page if no tabs exist yet, otherwise open a fresh page
    const unclaimedBlank = Array.from(ctx.pages()).find(
      (p) => !pageToTabId.has(p) && !p.isClosed() && (p.url() === 'about:blank' || !p.url())
    );
    const page = unclaimedBlank || (await ctx.newPage());
    const clampedW = Math.max(240, Math.min(1920, Math.round(width)));
    const clampedH = Math.max(180, Math.min(1200, Math.round(height)));
    await page.setViewportSize({ width: clampedW, height: clampedH }).catch(() => undefined);

    const managed = await attachPageListeners(tabId, page);
    managed.width = clampedW;
    managed.height = clampedH;
    return managed;
  };

  const navigateTab = async (tabId: string, rawUrl: string, width?: number, height?: number) => {
    const safeUrl = await validatePublicHttpUrl(rawUrl);
    const tab = await ensureTab(tabId, width, height);
    tab.isLoading = true;
    tab.url = safeUrl.toString();
    emitTabState(tab);

    try {
      await tab.page.goto(safeUrl.toString(), {
        waitUntil: 'domcontentloaded',
        timeout: 25_000,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Navigation error';
      // Timeout or aborted sub-navigation shouldn't crash the tab
      if (!msg.includes('ERR_ABORTED')) {
        broadcast({ type: 'tab_error', tabId: tab.id, error: msg });
      }
    } finally {
      tab.isLoading = false;
      await ensureYouTubePlaybackIfNeeded(tab);
      await refreshTabNavState(tab);
      await syncScreencasts();
    }
  };

  const getMostRecentActiveTab = (preferredTabId?: string): ManagedTab | undefined => {
    if (preferredTabId) {
      const exact = tabs.get(preferredTabId);
      if (exact && !exact.page.isClosed()) return exact;
    }
    for (const meta of clientSockets.values()) {
      if (meta.activeTabId) {
        const t = tabs.get(meta.activeTabId);
        if (t && !t.page.isClosed()) return t;
      }
    }
    let best: ManagedTab | undefined;
    for (const t of tabs.values()) {
      if (!t.page.isClosed() && (!best || t.lastActiveAt > best.lastActiveAt)) {
        best = t;
      }
    }
    return best;
  };

  const runTabAutomation = async (
    tab: ManagedTab,
    payload: {
      action: string;
      text?: string;
      target?: string;
      submit?: boolean;
      zoomFactor?: number;
    }
  ): Promise<Record<string, unknown>> => {
    if (tab.page.isClosed()) {
      return { ok: false, error: 'Tab is closed.' };
    }
    tab.lastActiveAt = Date.now();
    const act = String(payload.action || '').toLowerCase().trim();
    const text = String(payload.text || '').trim();
    const target = String(payload.target || '').trim();

    if (act === 'back') {
      await tab.page.goBack({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined);
      await refreshTabNavState(tab);
      return { ok: true, action: 'back', url: tab.url, title: tab.title };
    }
    if (act === 'forward') {
      await tab.page.goForward({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined);
      await refreshTabNavState(tab);
      return { ok: true, action: 'forward', url: tab.url, title: tab.title };
    }
    if (act === 'reload') {
      await tab.page.reload({ waitUntil: 'domcontentloaded', timeout: 20_000 }).catch(() => undefined);
      await refreshTabNavState(tab);
      return { ok: true, action: 'reload', url: tab.url, title: tab.title };
    }
    if (act === 'stop') {
      await tab.cdp.send('Page.stopLoading').catch(() => undefined);
      tab.isLoading = false;
      emitTabState(tab);
      return { ok: true, action: 'stop' };
    }
    if (act === 'zoom_in' || act === 'zoom_out' || act === 'zoom_reset' || act === 'zoom') {
      const nextZoom =
        act === 'zoom_reset'
          ? 1
          : act === 'zoom_in'
            ? Math.min(2.0, Math.round((tab.zoomFactor + 0.15) * 100) / 100)
            : act === 'zoom_out'
              ? Math.max(0.5, Math.round((tab.zoomFactor - 0.15) * 100) / 100)
              : Math.max(0.5, Math.min(2.0, Number(payload.zoomFactor) || 1));
      tab.zoomFactor = nextZoom;
      await tab.page
        .evaluate((zf) => {
          if (document.documentElement) document.documentElement.style.zoom = String(zf);
        }, tab.zoomFactor)
        .catch(() => undefined);
      emitTabState(tab);
      return { ok: true, action: act, zoomFactor: tab.zoomFactor };
    }
    if (act === 'scroll_down' || act === 'scroll_up' || act === 'scroll_top' || act === 'scroll_bottom') {
      await tab.page
        .evaluate((mode) => {
          if (mode === 'scroll_top') window.scrollTo({ top: 0, behavior: 'smooth' });
          else if (mode === 'scroll_bottom') window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
          else if (mode === 'scroll_up') window.scrollBy({ top: -460, behavior: 'smooth' });
          else window.scrollBy({ top: 460, behavior: 'smooth' });
        }, act)
        .catch(() => undefined);
      return { ok: true, action: act };
    }
    if (
      act === 'play_media' ||
      act === 'resume_media' ||
      act === 'pause_media' ||
      act === 'toggle_media' ||
      act === 'mute_media' ||
      act === 'unmute_media' ||
      act === 'seek_forward' ||
      act === 'seek_backward' ||
      act === 'skip_ad' ||
      act === 'next_track' ||
      act === 'previous_track'
    ) {
      const mediaRes = await tab.page
        .evaluate((cmd) => {
          if (cmd === 'skip_ad') {
            const skipBtn = document.querySelector(
              '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button'
            ) as HTMLElement | null;
            if (skipBtn) {
              skipBtn.click();
              return { ok: true, detail: 'Skipped ad' };
            }
            return { ok: false, detail: 'No skippable ad button right now' };
          }
          if (cmd === 'next_track') {
            const nextBtn = document.querySelector('.ytp-next-button') as HTMLElement | null;
            if (nextBtn) {
              nextBtn.click();
              return { ok: true, detail: 'Clicked next video button' };
            }
          }
          if (cmd === 'previous_track') {
            const prevBtn = document.querySelector('.ytp-prev-button') as HTMLElement | null;
            if (prevBtn) {
              prevBtn.click();
              return { ok: true, detail: 'Clicked previous video button' };
            }
          }
          const media = document.querySelector('video, audio') as HTMLMediaElement | null;
          if (!media) return { ok: false, detail: 'No active video or audio element found on page' };
          if (cmd === 'play_media' || cmd === 'resume_media') {
            void media.play().catch(() => undefined);
            return { ok: true, detail: 'Playing media' };
          }
          if (cmd === 'pause_media') {
            media.pause();
            return { ok: true, detail: 'Paused media' };
          }
          if (cmd === 'toggle_media') {
            if (media.paused) void media.play().catch(() => undefined);
            else media.pause();
            return { ok: true, detail: media.paused ? 'Paused media' : 'Playing media' };
          }
          if (cmd === 'mute_media') {
            media.muted = true;
            return { ok: true, detail: 'Muted media' };
          }
          if (cmd === 'unmute_media') {
            media.muted = false;
            return { ok: true, detail: 'Unmuted media' };
          }
          if (cmd === 'seek_forward') {
            media.currentTime = Math.min(media.duration || media.currentTime + 15, media.currentTime + 15);
            return { ok: true, detail: 'Skipped forward 15s' };
          }
          if (cmd === 'seek_backward') {
            media.currentTime = Math.max(0, media.currentTime - 15);
            return { ok: true, detail: 'Rewound 15s' };
          }
          return { ok: true, detail: 'Media state unchanged' };
        }, act)
        .catch(() => ({ ok: false, detail: 'Media control failed' }));
      await refreshTabNavState(tab);
      return { ...mediaRes, action: act };
    }
    if (act === 'click') {
      const clickResult = await tab.page
        .evaluate((queryText) => {
          const q = queryText.toLowerCase().trim();
          if (!q) return { clicked: false, reason: 'No target text provided' };

          if (/^(first|top)\s*(video|song|result)?$/i.test(q)) {
            const firstYt = document.querySelector(
              'ytd-video-renderer a#video-title, ytd-rich-item-renderer a#video-title, a[href*="/watch?v="]'
            ) as HTMLElement | null;
            if (firstYt) {
              firstYt.scrollIntoView({ block: 'center' });
              firstYt.click();
              return { clicked: true, label: firstYt.innerText?.trim() || 'First video' };
            }
          }

          const candidates = Array.from(
            document.querySelectorAll(
              'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"], input[type="submit"], input[type="button"], label, summary'
            )
          ) as HTMLElement[];

          let exactMatch: HTMLElement | null = null;
          let partialMatch: HTMLElement | null = null;

          for (const el of candidates) {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) continue;
            const txt = (
              el.innerText ||
              el.getAttribute('aria-label') ||
              el.getAttribute('title') ||
              (el as HTMLInputElement).value ||
              ''
            )
              .replace(/\s+/g, ' ')
              .trim();
            const low = txt.toLowerCase();
            if (!low) continue;
            if (low === q) {
              exactMatch = el;
              break;
            }
            if (!partialMatch && low.includes(q)) {
              partialMatch = el;
            }
          }

          const chosen = exactMatch || partialMatch;
          if (!chosen) return { clicked: false, reason: `No visible clickable element matching "${queryText}"` };
          chosen.scrollIntoView({ block: 'center', behavior: 'instant' });
          chosen.click();
          return {
            clicked: true,
            label: (chosen.innerText || chosen.getAttribute('aria-label') || queryText).trim().slice(0, 80),
          };
        }, text)
        .catch(() => ({ clicked: false, reason: 'Click evaluation failed' }));

      await new Promise((r) => setTimeout(r, 350));
      await refreshTabNavState(tab);
      return { ok: Boolean(clickResult.clicked), action: 'click', ...clickResult };
    }
    if (act === 'type') {
      const focused = await tab.page
        .evaluate((targetHint) => {
          const hint = targetHint.toLowerCase().trim();
          const inputs = Array.from(
            document.querySelectorAll('input, textarea, [contenteditable="true"]')
          ) as HTMLElement[];
          const visibleInputs = inputs.filter((el) => {
            const r = el.getBoundingClientRect();
            const type = (el as HTMLInputElement).type || '';
            return r.width > 0 && r.height > 0 && type !== 'hidden';
          });
          let chosen: HTMLElement | null = null;
          if (hint) {
            chosen =
              visibleInputs.find((el) => {
                const ph = ((el as HTMLInputElement).placeholder || '').toLowerCase();
                const aria = (el.getAttribute('aria-label') || '').toLowerCase();
                const name = ((el as HTMLInputElement).name || '').toLowerCase();
                const id = (el.id || '').toLowerCase();
                return ph.includes(hint) || aria.includes(hint) || name.includes(hint) || id.includes(hint);
              }) || null;
          }
          if (!chosen) {
            const active = document.activeElement as HTMLElement | null;
            if (active && visibleInputs.includes(active)) {
              chosen = active;
            }
          }
          if (!chosen) {
            chosen =
              visibleInputs.find((el) =>
                /search|q|query|message/i.test(
                  `${(el as HTMLInputElement).name || ''} ${(el as HTMLInputElement).placeholder || ''} ${el.getAttribute('aria-label') || ''}`
                )
              ) || visibleInputs[0] || null;
          }
          if (!chosen) return false;
          chosen.scrollIntoView({ block: 'center', behavior: 'instant' });
          chosen.focus();
          chosen.click();
          if (chosen instanceof HTMLInputElement || chosen instanceof HTMLTextAreaElement) {
            chosen.value = '';
          }
          return true;
        }, target)
        .catch(() => false);

      if (!focused) {
        return { ok: false, action: 'type', reason: 'No visible text field found to type into.' };
      }
      if (text) {
        await tab.cdp.send('Input.insertText', { text }).catch(async () => {
          await tab.page.keyboard.type(text, { delay: 10 });
        });
      }
      if (payload.submit) {
        await tab.page.keyboard.press('Enter').catch(() => undefined);
        await new Promise((r) => setTimeout(r, 350));
      }
      await refreshTabNavState(tab);
      return { ok: true, action: 'type', typed: text, submitted: Boolean(payload.submit) };
    }
    if (act === 'press_key') {
      const rawKey = text || 'Enter';
      const normalized =
        rawKey.toLowerCase() === 'enter'
          ? 'Enter'
          : rawKey.toLowerCase() === 'space'
            ? 'Space'
            : rawKey.toLowerCase() === 'escape' || rawKey.toLowerCase() === 'esc'
              ? 'Escape'
              : rawKey.toLowerCase() === 'tab'
                ? 'Tab'
                : rawKey.toLowerCase() === 'backspace'
                  ? 'Backspace'
                  : rawKey;
      await tab.page.keyboard.press(normalized).catch(() => undefined);
      await refreshTabNavState(tab);
      return { ok: true, action: 'press_key', key: normalized };
    }
    if (act === 'find') {
      const found = await tab.page
        .evaluate((q) => {
          const win = window as unknown as { find?: (s: string) => boolean };
          return q && typeof win.find === 'function' ? win.find(q) : false;
        }, text)
        .catch(() => false);
      return { ok: true, action: 'find', query: text, found };
    }
    if (act === 'read_page') {
      await refreshTabNavState(tab);
      return {
        ok: true,
        action: 'read_page',
        title: tab.title,
        url: tab.url,
        text: tab.cachedText || '',
        interactive: tab.cachedInteractive || [],
        media: tab.cachedMediaState,
      };
    }

    return { ok: false, error: `Unsupported automation action: ${act}` };
  };

  // WebSocket handler (/ws/browser)
  browserWss.on('connection', (ws: WebSocket) => {
    clientSockets.set(ws, { activeTabId: null });

    ws.on('message', (raw) => {
      void (async () => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = String(msg.type || '');
        const tabId = String(msg.tabId || '').trim();
        const clientMeta = clientSockets.get(ws);

        try {
          if (type === 'attach_tab' && tabId) {
            const width = typeof msg.width === 'number' ? msg.width : 1024;
            const height = typeof msg.height === 'number' ? msg.height : 680;
            if (clientMeta) clientMeta.activeTabId = tabId;
            const tab = await ensureTab(tabId, width, height);
            const clampedW = Math.max(240, Math.min(1920, Math.round(width)));
            const clampedH = Math.max(180, Math.min(1200, Math.round(height)));
            if (tab.width !== clampedW || tab.height !== clampedH) {
              tab.width = clampedW;
              tab.height = clampedH;
              await tab.page.setViewportSize({ width: clampedW, height: clampedH }).catch(() => undefined);
              if (tab.screencastActive) {
                await tab.cdp.send('Page.stopScreencast').catch(() => undefined);
                tab.screencastActive = false;
              }
            }
            const targetUrl = typeof msg.url === 'string' ? msg.url.trim() : '';
            if (
              targetUrl &&
              /^https?:\/\//i.test(targetUrl) &&
              (tab.url === 'about:blank' || !tab.url)
            ) {
              await navigateTab(tabId, targetUrl, tab.width, tab.height);
            } else {
              await refreshTabNavState(tab);
              await syncScreencasts();
            }
            return;
          }

          if (type === 'detach_tab') {
            if (clientMeta) clientMeta.activeTabId = null;
            await syncScreencasts();
            return;
          }

          if (type === 'close_tab' && tabId) {
            const tab = tabs.get(tabId);
            if (clientMeta && clientMeta.activeTabId === tabId) {
              clientMeta.activeTabId = null;
            }
            if (tab) {
              tabs.delete(tabId);
              pageToTabId.delete(tab.page);
              await tab.cdp.detach().catch(() => undefined);
              if (!tab.page.isClosed()) {
                await tab.page.close().catch(() => undefined);
              }
            }
            await syncScreencasts();
            return;
          }

          if (type === 'navigate' && tabId) {
            const url = String(msg.url || '').trim();
            if (!url) return;
            if (clientMeta) clientMeta.activeTabId = tabId;
            const width = typeof msg.width === 'number' ? msg.width : undefined;
            const height = typeof msg.height === 'number' ? msg.height : undefined;
            await navigateTab(tabId, url, width, height);
            return;
          }

          if (type === 'back' && tabId) {
            const tab = tabs.get(tabId);
            if (tab && !tab.page.isClosed()) {
              await tab.page.goBack({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined);
              await refreshTabNavState(tab);
            }
            return;
          }

          if (type === 'forward' && tabId) {
            const tab = tabs.get(tabId);
            if (tab && !tab.page.isClosed()) {
              await tab.page.goForward({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined);
              await refreshTabNavState(tab);
            }
            return;
          }

          if (type === 'reload' && tabId) {
            const tab = tabs.get(tabId);
            if (tab && !tab.page.isClosed()) {
              tab.isLoading = true;
              emitTabState(tab);
              await tab.page.reload({ waitUntil: 'domcontentloaded', timeout: 20_000 }).catch(() => undefined);
              tab.isLoading = false;
              await refreshTabNavState(tab);
            }
            return;
          }

          if (type === 'stop' && tabId) {
            const tab = tabs.get(tabId);
            if (tab && !tab.page.isClosed()) {
              await tab.cdp.send('Page.stopLoading').catch(() => undefined);
              tab.isLoading = false;
              emitTabState(tab);
            }
            return;
          }

          if (type === 'resize' && tabId) {
            const tab = tabs.get(tabId);
            if (tab && !tab.page.isClosed()) {
              const w = Math.max(240, Math.min(1920, Math.round(Number(msg.width) || 1024)));
              const h = Math.max(180, Math.min(1200, Math.round(Number(msg.height) || 680)));
              if (tab.width !== w || tab.height !== h) {
                tab.width = w;
                tab.height = h;
                await tab.page.setViewportSize({ width: w, height: h }).catch(() => undefined);
                if (tab.screencastActive) {
                  await tab.cdp.send('Page.stopScreencast').catch(() => undefined);
                  tab.screencastActive = false;
                  await syncScreencasts();
                }
              }
            }
            return;
          }

          if (type === 'zoom' && tabId) {
            const tab = tabs.get(tabId);
            if (tab && !tab.page.isClosed()) {
              const nextZoom = Math.max(0.5, Math.min(2.0, Number(msg.zoomFactor) || 1));
              tab.zoomFactor = Math.round(nextZoom * 100) / 100;
              await tab.page
                .evaluate((zf) => {
                  if (document.documentElement) {
                    document.documentElement.style.zoom = String(zf);
                  }
                }, tab.zoomFactor)
                .catch(() => undefined);
              emitTabState(tab);
            }
            return;
          }

          if (type === 'mouse' && tabId) {
            const tab = tabs.get(tabId);
            if (!tab || tab.page.isClosed()) return;
            const action = String(msg.action || '');
            const x = Math.max(0, Math.min(tab.width, Number(msg.x) || 0));
            const y = Math.max(0, Math.min(tab.height, Number(msg.y) || 0));
            const btnNum = Number(msg.button) || 0;
            const button: 'left' | 'middle' | 'right' | 'none' =
              btnNum === 1 ? 'middle' : btnNum === 2 ? 'right' : 'left';
            const modifiers = Number(msg.modifiers) || 0;

            if (action === 'move') {
              await tab.cdp.send('Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                x,
                y,
                modifiers,
              });
              const now = Date.now();
              if (!tab.lastHoverCheckAt || now - tab.lastHoverCheckAt >= 120) {
                tab.lastHoverCheckAt = now;
                const hoverInfo = await tab.page
                  .evaluate(({ px, py }) => {
                    const el = document.elementFromPoint(px, py) as HTMLElement | null;
                    if (!el) return { cursor: 'default', linkUrl: '' };
                    const link = el.closest('a[href]') as HTMLAnchorElement | null;
                    const computedCursor = window.getComputedStyle(el).cursor || 'default';
                    let cursor = 'default';
                    if (computedCursor.includes('pointer') || link) cursor = 'pointer';
                    else if (
                      computedCursor.includes('text') ||
                      el.tagName === 'INPUT' ||
                      el.tagName === 'TEXTAREA' ||
                      el.isContentEditable
                    ) {
                      cursor = 'text';
                    } else if (computedCursor.includes('not-allowed')) {
                      cursor = 'not-allowed';
                    } else if (computedCursor.includes('grab')) {
                      cursor = 'grab';
                    }
                    const href = link?.href && /^https?:\/\//i.test(link.href) ? link.href : '';
                    return { cursor, linkUrl: href };
                  }, { px: x, py: y })
                  .catch(() => null);
                if (hoverInfo && ws.readyState === WebSocket.OPEN) {
                  ws.send(
                    JSON.stringify({
                      type: 'hover_info',
                      tabId,
                      cursor: hoverInfo.cursor,
                      linkUrl: hoverInfo.linkUrl,
                    })
                  );
                }
              }
            } else if (action === 'down') {
              await tab.cdp.send('Input.dispatchMouseEvent', {
                type: 'mousePressed',
                x,
                y,
                button,
                clickCount: Number(msg.clickCount) || 1,
                modifiers,
              });
            } else if (action === 'up') {
              await tab.cdp.send('Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                x,
                y,
                button,
                clickCount: Number(msg.clickCount) || 1,
                modifiers,
              });
            } else if (action === 'dblclick') {
              await tab.cdp.send('Input.dispatchMouseEvent', {
                type: 'mousePressed',
                x,
                y,
                button: 'left',
                clickCount: 2,
                modifiers,
              });
              await tab.cdp.send('Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                x,
                y,
                button: 'left',
                clickCount: 2,
                modifiers,
              });
            } else if (action === 'wheel') {
              await tab.cdp.send('Input.dispatchMouseEvent', {
                type: 'mouseWheel',
                x,
                y,
                deltaX: Number(msg.deltaX) || 0,
                deltaY: Number(msg.deltaY) || 0,
                modifiers,
              });
            }
            return;
          }

          if (type === 'key' && tabId) {
            const tab = tabs.get(tabId);
            if (!tab || tab.page.isClosed()) return;
            const action = String(msg.action || '');
            const key = String(msg.key || '');
            const code = String(msg.code || '');
            const modifiers = Number(msg.modifiers) || 0;

            if (action === 'text') {
              const text = String(msg.text || '');
              if (text) {
                await tab.cdp.send('Input.insertText', { text });
              }
              return;
            }

            if (action === 'clipboard_paste') {
              const text = String(msg.text || '');
              if (text) {
                await tab.cdp.send('Input.insertText', { text });
              }
              return;
            }

            if (action === 'clipboard_copy_request') {
              const copiedText = await tab.page
                .evaluate(() => {
                  const sel = window.getSelection()?.toString() || '';
                  if (sel) return sel;
                  const active = document.activeElement;
                  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
                    const start = active.selectionStart ?? 0;
                    const end = active.selectionEnd ?? 0;
                    if (end > start) return active.value.slice(start, end);
                  }
                  return '';
                })
                .catch(() => '');
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'clipboard_copy', tabId, text: copiedText }));
              }
              return;
            }

            const mapped = KEY_CODE_MAP[key];
            const hasCtrlOrAltOrMeta =
              (modifiers & 1) !== 0 || (modifiers & 2) !== 0 || (modifiers & 4) !== 0;
            const isPrintableSingle = key.length === 1 && !hasCtrlOrAltOrMeta;
            const isAsciiPrintable =
              isPrintableSingle && key.charCodeAt(0) >= 32 && key.charCodeAt(0) <= 126;

            if (action === 'down') {
              if (key.length === 1 && !isAsciiPrintable && !hasCtrlOrAltOrMeta) {
                // Non-ASCII character (e.g., Bangla / Unicode)
                await tab.cdp.send('Input.insertText', { text: key });
                return;
              }

              // Handle Ctrl+A / Ctrl+X / Ctrl+Z / Ctrl+Y inside Chromium directly
              const lower = key.toLowerCase();
              const hasCtrlOrMeta = (modifiers & 2) !== 0 || (modifiers & 4) !== 0;
              if (hasCtrlOrMeta && lower === 'a') {
                await tab.page
                  .evaluate(() => {
                    const active = document.activeElement;
                    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
                      active.select();
                    } else {
                      document.execCommand('selectAll');
                    }
                  })
                  .catch(() => undefined);
                return;
              }
              if (hasCtrlOrMeta && lower === 'x') {
                const cutText = await tab.page
                  .evaluate(() => {
                    let selected = window.getSelection()?.toString() || '';
                    const active = document.activeElement;
                    if (
                      !selected &&
                      (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)
                    ) {
                      const s = active.selectionStart ?? 0;
                      const e = active.selectionEnd ?? 0;
                      if (e > s) selected = active.value.slice(s, e);
                    }
                    document.execCommand('delete');
                    return selected;
                  })
                  .catch(() => '');
                if (cutText && ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'clipboard_copy', tabId, text: cutText }));
                }
                return;
              }
              if (hasCtrlOrMeta && lower === 'z') {
                await tab.page
                  .evaluate((shift) => {
                    document.execCommand(shift ? 'redo' : 'undo');
                  }, (modifiers & 8) !== 0)
                  .catch(() => undefined);
                return;
              }
              if (hasCtrlOrMeta && lower === 'y') {
                await tab.page.evaluate(() => document.execCommand('redo')).catch(() => undefined);
                return;
              }

              const keyCode =
                mapped?.keyCode ||
                (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);

              await tab.cdp.send('Input.dispatchKeyEvent', {
                type: isAsciiPrintable || mapped?.text ? 'keyDown' : 'rawKeyDown',
                key,
                code: mapped?.code || code || undefined,
                text: isAsciiPrintable ? key : mapped?.text,
                unmodifiedText: isAsciiPrintable ? key : mapped?.text,
                windowsVirtualKeyCode: keyCode,
                nativeVirtualKeyCode: keyCode,
                modifiers,
              });
            } else if (action === 'up') {
              const keyCode =
                mapped?.keyCode ||
                (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
              await tab.cdp.send('Input.dispatchKeyEvent', {
                type: 'keyUp',
                key,
                code: mapped?.code || code || undefined,
                windowsVirtualKeyCode: keyCode,
                nativeVirtualKeyCode: keyCode,
                modifiers,
              });
            }
            return;
          }

          if (type === 'context_query' && tabId) {
            const tab = tabs.get(tabId);
            if (!tab || tab.page.isClosed()) return;
            const x = Math.max(0, Math.min(tab.width, Number(msg.x) || 0));
            const y = Math.max(0, Math.min(tab.height, Number(msg.y) || 0));
            const info = await tab.page
              .evaluate(({ px, py }) => {
                const el = document.elementFromPoint(px, py) as HTMLElement | null;
                const link = el?.closest?.('a[href]') as HTMLAnchorElement | null;
                const img =
                  el?.tagName === 'IMG'
                    ? (el as HTMLImageElement)
                    : (el?.closest?.('img[src]') as HTMLImageElement | null);
                const media = el?.closest?.('video[src], audio[src]') as HTMLMediaElement | null;
                const selectionText = window.getSelection()?.toString() || '';
                const isEditable = Boolean(
                  el &&
                    (el.tagName === 'INPUT' ||
                      el.tagName === 'TEXTAREA' ||
                      el.isContentEditable)
                );
                return {
                  linkUrl: link?.href || undefined,
                  imageUrl: img?.src || undefined,
                  mediaUrl: media?.currentSrc || media?.src || undefined,
                  selectionText: selectionText.trim().slice(0, 400) || undefined,
                  isEditable,
                  pageUrl: window.location.href,
                  pageTitle: document.title,
                };
              }, { px: x, py: y })
              .catch(() => null);

            if (ws.readyState === WebSocket.OPEN && info) {
              ws.send(
                JSON.stringify({
                  type: 'context_menu',
                  tabId,
                  x,
                  y,
                  clientX: Number(msg.clientX) || 0,
                  clientY: Number(msg.clientY) || 0,
                  ...info,
                })
              );
            }
            return;
          }

          if (type === 'find' && tabId) {
            const tab = tabs.get(tabId);
            if (!tab || tab.page.isClosed()) return;
            const query = String(msg.query || '');
            const forward = msg.forward !== false;
            if (!query) {
              await tab.page.evaluate(() => window.getSelection()?.removeAllRanges()).catch(() => undefined);
              return;
            }
            const found = await tab.page
              .evaluate(
                ({ q, fwd }) => {
                  const win = window as unknown as {
                    find?: (
                      str: string,
                      caseSensitive?: boolean,
                      backwards?: boolean,
                      wrapAround?: boolean,
                      wholeWord?: boolean,
                      searchInFrames?: boolean,
                      showDialog?: boolean
                    ) => boolean;
                  };
                  if (typeof win.find === 'function') {
                    return win.find(q, false, !fwd, true, false, true, false);
                  }
                  return false;
                },
                { q: query, fwd: forward }
              )
              .catch(() => false);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'find_result', tabId, query, found }));
            }
            return;
          }

          if (type === 'media_control' && tabId) {
            const tab = tabs.get(tabId);
            if (!tab || tab.page.isClosed()) return;
            await runTabAutomation(tab, { action: String(msg.command || 'toggle_media') });
            return;
          }

          if (type === 'dialog_response') {
            const dialogId = String(msg.dialogId || '');
            const pending = pendingDialogs.get(dialogId);
            if (!pending) return;
            pendingDialogs.delete(dialogId);
            if (msg.accept) {
              await pending.dialog
                .accept(typeof msg.promptText === 'string' ? msg.promptText : undefined)
                .catch(() => undefined);
            } else {
              await pending.dialog.dismiss().catch(() => undefined);
            }
            return;
          }

          if (type === 'cancel_file_chooser') {
            const chooserId = String(msg.chooserId || '');
            pendingChoosers.delete(chooserId);
            return;
          }
        } catch (err) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'tab_error',
                tabId,
                error: err instanceof Error ? err.message : 'Browser operation failed.',
              })
            );
          }
        }
      })();
    });

    ws.on('close', () => {
      clientSockets.delete(ws);
      void syncScreencasts();
    });
  });

  // REST Endpoints
  app.get('/api/browser/status', (_req: Request, res: Response) => {
    res.json({
      ready: Boolean(executablePath),
      running: Boolean(context),
      activeTabs: tabs.size,
      downloadsCount: downloads.size,
      error: browserEngineError,
    });
  });

  app.get('/api/browser/downloads', (_req: Request, res: Response) => {
    const list = Array.from(downloads.values())
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map(({ filePath: _fp, ...rest }) => rest);
    res.json({ downloads: list });
  });

  app.get('/api/browser/downloads/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const record = downloads.get(id);
    if (!record || record.state !== 'completed') {
      return res.status(404).json({ error: 'Download not found or not yet completed.' });
    }
    const resolved = path.resolve(record.filePath);
    if (!resolved.startsWith(downloadsDir + path.sep) || !fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Downloaded file is unavailable.' });
    }
    res.setHeader('Content-Disposition', `attachment; filename="${record.filename.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  app.delete('/api/browser/downloads/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const record = downloads.get(id);
    if (!record) {
      return res.status(404).json({ error: 'Download record not found.' });
    }
    downloads.delete(id);
    const resolved = path.resolve(record.filePath);
    if (resolved.startsWith(downloadsDir + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    res.json({ ok: true });
  });

  app.post(
    '/api/browser/upload-chooser',
    express.json({ limit: '30mb' }),
    async (req: Request, res: Response) => {
      const { chooserId, files } = (req.body || {}) as {
        chooserId?: string;
        files?: Array<{ name?: string; dataBase64?: string }>;
      };

      if (!chooserId || !pendingChoosers.has(chooserId)) {
        return res.status(404).json({ error: 'File chooser request expired or not found.' });
      }
      const pending = pendingChoosers.get(chooserId)!;
      pendingChoosers.delete(chooserId);

      if (!Array.isArray(files) || files.length === 0) {
        return res.status(400).json({ error: 'No files provided.' });
      }

      const safeDirId = chooserId.replace(/[^a-zA-Z0-9_-]/g, '');
      const tempSubdir = path.resolve(uploadsDir, safeDirId);
      if (!tempSubdir.startsWith(uploadsDir + path.sep)) {
        return res.status(400).json({ error: 'Invalid chooser identifier.' });
      }

      fs.mkdirSync(tempSubdir, { recursive: true });
      const filePaths: string[] = [];

      try {
        for (const f of files.slice(0, pending.chooser.isMultiple() ? 10 : 1)) {
          const safeName = sanitizeDownloadFilename(f.name || 'upload.bin');
          const destPath = path.resolve(tempSubdir, safeName);
          if (!destPath.startsWith(tempSubdir + path.sep)) {
            throw new Error('Blocked unsafe upload path.');
          }
          const rawBase64 = String(f.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
          const buf = Buffer.from(rawBase64, 'base64');
          if (buf.length > 20 * 1024 * 1024) {
            throw new Error(`File "${safeName}" exceeds 20 MB upload limit.`);
          }
          fs.writeFileSync(destPath, buf);
          filePaths.push(destPath);
        }

        await pending.chooser.setFiles(filePaths);
        res.json({ ok: true, count: filePaths.length });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to attach files to website.',
        });
      } finally {
        setTimeout(() => {
          fs.rmSync(tempSubdir, { recursive: true, force: true });
        }, 15_000);
      }
    }
  );

  app.get('/api/browser/tab-context', async (req: Request, res: Response) => {
    const tabId = String(req.query.tabId || '').trim();
    const tab = getMostRecentActiveTab(tabId || undefined);
    if (!tab || tab.page.isClosed()) {
      return res.json({ available: false, title: '', url: '', text: '', interactive: [] });
    }
    await refreshTabNavState(tab);
    res.json({
      available: true,
      tabId: tab.id,
      title: tab.title,
      url: tab.url,
      text: tab.cachedText || '',
      interactive: tab.cachedInteractive || [],
      media: tab.cachedMediaState,
    });
  });

  app.post(
    '/api/browser/automate',
    express.json({ limit: '1mb' }),
    async (req: Request, res: Response) => {
      try {
        const body = (req.body || {}) as {
          tabId?: string;
          action?: string;
          text?: string;
          target?: string;
          submit?: boolean;
          zoomFactor?: number;
        };
        const tab = getMostRecentActiveTab(body.tabId);
        if (!tab) {
          return res.status(404).json({ ok: false, error: 'No active Chromium browser tab is currently open.' });
        }
        const result = await runTabAutomation(tab, {
          action: String(body.action || ''),
          text: body.text,
          target: body.target,
          submit: body.submit,
          zoomFactor: body.zoomFactor,
        });
        res.json(result);
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Browser automation failed.',
        });
      }
    }
  );

  app.get('/api/browser/export-pdf', async (req: Request, res: Response) => {
    const tabId = String(req.query.tabId || '').trim();
    const tab = tabId ? tabs.get(tabId) : undefined;
    if (!tab || tab.page.isClosed()) {
      return res.status(404).json({ error: 'Active Chromium tab not found for PDF export.' });
    }
    try {
      const pdfBuffer = await tab.page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' },
      });
      const baseTitle = sanitizeDownloadFilename(`${tab.title || 'nova-page'}.pdf`).replace(/\.pdf$/i, '') + '.pdf';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${baseTitle}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(pdfBuffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'PDF export failed.',
      });
    }
  });

  app.post('/api/browser/clear-data', async (_req: Request, res: Response) => {
    try {
      if (context) {
        await context.clearCookies().catch(() => undefined);
        await context.clearPermissions().catch(() => undefined);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to clear browser data.',
      });
    }
  });

  const cleanup = async () => {
    try {
      await context?.close();
    } catch {
      // ignore
    }
  };
  process.once('SIGINT', () => void cleanup());
  process.once('SIGTERM', () => void cleanup());

  return {
    getCachedActivePageContext: (tabId?: string) => {
      const tab = getMostRecentActiveTab(tabId);
      if (!tab || tab.page.isClosed()) {
        return { available: false, title: '', url: '', text: '', interactive: [] };
      }
      return {
        available: true,
        tabId: tab.id,
        title: tab.title,
        url: tab.url,
        text: tab.cachedText || '',
        interactive: tab.cachedInteractive || [],
        media: tab.cachedMediaState,
      };
    },
    automateActiveTab: async (payload: {
      tabId?: string;
      action: string;
      text?: string;
      target?: string;
      submit?: boolean;
      zoomFactor?: number;
    }) => {
      const tab = getMostRecentActiveTab(payload.tabId);
      if (!tab) return { ok: false, error: 'No active Chromium browser tab is currently open.' };
      return runTabAutomation(tab, payload);
    },
  };
}
