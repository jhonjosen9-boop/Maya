import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent as ReactClipboardEvent,
  type CompositionEvent as ReactCompositionEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Globe,
  History,
  Home,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Monitor,
  MoreVertical,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Star,
  Trash2,
  Tv,
  Upload,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BrowserContextMenuInfo,
  BrowserDialogRequest,
  BrowserDownloadItem,
  BrowserFileChooserRequest,
  BrowserHistoryEntry,
  BrowserSiteMode,
  BrowserTab,
  CompanionState,
  PersonaProfile,
  QuickMessageDraft,
  SnapGuideState,
  WindowState,
} from '../types/stonic';
import {
  MAGNETIC_GRID_SIZE,
  computeMagneticDragRect,
  computeMagneticResizeRect,
  type ResizeDirection,
} from '../utils/workspaceLayout';
import { FloatingEdgeHandles } from './ResizeEdgeHandle';

interface NovaBrowserProps {
  isOpen: boolean;
  windowMode?: WindowState;
  onWindowModeChange?: (next: WindowState) => void;
  magneticSnapEnabled?: boolean;
  onMagneticGuideChange?: (guide: SnapGuideState) => void;
  tabs: BrowserTab[];
  activeTabId: string;
  commandTrigger?: { action: string; target?: string; text?: string; ts: number } | null;
  quickMessages: QuickMessageDraft[];
  persona: PersonaProfile;
  companionState: CompanionState;
  liveConnected: boolean;
  micMuted: boolean;
  cameraAwareness: boolean;
  onToggleLive: () => void;
  onToggleMicMute: () => void;
  onToggleCamera: () => void;
  onCloseBrowser: () => void;
  onSelectTab: (tabId: string) => void;
  onNewTab: (urlOrSite?: string) => void;
  onCloseTab: (tabId: string) => void;
  onReorderTabs: (fromIndex: number, toIndex: number) => void;
  onNavigate: (urlOrSite: string, query?: string) => void;
  onUpdateTabTitle: (tabId: string, title: string) => void;
  onSyncEngineTab?: (
    tabId: string,
    patch: Partial<
      Pick<
        BrowserTab,
        'url' | 'title' | 'loading' | 'canGoBack' | 'canGoForward' | 'zoomFactor' | 'error' | 'engineActive' | 'faviconUrl'
      >
    >
  ) => void;
  onOpenEnginePopupTab?: (payload: {
    tabId: string;
    openerTabId?: string;
    url: string;
    title?: string;
  }) => void;
  onRequestReaderSummary?: (tabId: string, url: string, siteMode: BrowserSiteMode, query?: string) => void;
  onSearchYouTube: (query: string) => void;
  onSelectYouTubeVideo: (videoId: string, title?: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onQueueWhatsApp: (recipient: string, body: string) => void;
  onSendToPc: (url: string) => void;
  onAskNovaAboutPage: (prompt: string) => void;
}

interface BookmarkItem {
  label: string;
  url: string;
}

const BOOKMARKS_STORAGE_KEY = 'nova_browser_bookmarks';
const HISTORY_STORAGE_KEY = 'nova_browser_history';

const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  { label: 'Wikipedia', url: 'https://en.wikipedia.org' },
  { label: 'Bing Search', url: 'https://www.bing.com' },
  { label: 'GitHub', url: 'https://github.com' },
  { label: 'BBC News', url: 'https://www.bbc.com/news' },
  { label: 'Hacker News', url: 'https://news.ycombinator.com' },
  { label: 'MDN Docs', url: 'https://developer.mozilla.org' },
  { label: 'YouTube', url: 'https://www.youtube.com' },
  { label: 'WhatsApp', url: 'https://web.whatsapp.com' },
  { label: 'Facebook', url: 'https://www.facebook.com' },
  { label: 'Spotify', url: 'https://open.spotify.com' },
];

function isSafeHttpUrl(raw?: string): raw is string {
  if (!raw || typeof raw !== 'string') return false;
  return /^https?:\/\//i.test(raw.trim());
}

function extractYouTubeVideoId(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
  );
  return match ? match[1] : null;
}

function normalizeBookmarkUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '').toLowerCase();
}

function loadSavedBookmarks(): BookmarkItem[] {
  try {
    if (typeof window === 'undefined') return DEFAULT_BOOKMARKS;
    const raw = window.localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return DEFAULT_BOOKMARKS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_BOOKMARKS;
    const valid = parsed.filter(
      (b): b is BookmarkItem =>
        Boolean(b) &&
        typeof b === 'object' &&
        typeof (b as BookmarkItem).label === 'string' &&
        typeof (b as BookmarkItem).url === 'string' &&
        isSafeHttpUrl((b as BookmarkItem).url)
    );
    return valid.length > 0 ? valid : DEFAULT_BOOKMARKS;
  } catch {
    return DEFAULT_BOOKMARKS;
  }
}

function loadSavedHistory(): BrowserHistoryEntry[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (h): h is BrowserHistoryEntry =>
          Boolean(h) &&
          typeof h === 'object' &&
          typeof (h as BrowserHistoryEntry).url === 'string' &&
          isSafeHttpUrl((h as BrowserHistoryEntry).url)
      )
      .slice(0, 250);
  } catch {
    return [];
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getEventModifiers(e: {
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}): number {
  let mod = 0;
  if (e.altKey) mod |= 1;
  if (e.ctrlKey) mod |= 2;
  if (e.metaKey) mod |= 4;
  if (e.shiftKey) mod |= 8;
  return mod;
}

export function NovaBrowser({
  isOpen,
  windowMode,
  onWindowModeChange,
  magneticSnapEnabled = true,
  onMagneticGuideChange,
  tabs,
  activeTabId,
  commandTrigger,
  quickMessages,
  persona,
  companionState,
  liveConnected,
  micMuted,
  cameraAwareness,
  onToggleLive,
  onToggleMicMute,
  onToggleCamera,
  onCloseBrowser,
  onSelectTab,
  onNewTab,
  onCloseTab,
  onReorderTabs,
  onNavigate,
  onUpdateTabTitle,
  onSyncEngineTab,
  onOpenEnginePopupTab,
  onRequestReaderSummary,
  onSearchYouTube,
  onSelectYouTubeVideo,
  onBack,
  onForward,
  onReload,
  onQueueWhatsApp,
  onSendToPc,
  onAskNovaAboutPage,
}: NovaBrowserProps) {
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const [addressInput, setAddressInput] = useState(activeTab?.url || 'nova://home');
  const [homeSearchInput, setHomeSearchInput] = useState('');
  const [homeSearchTarget, setHomeSearchTarget] = useState<'web' | 'youtube'>('web');
  const [ytSearchInput, setYtSearchInput] = useState(activeTab?.query || '');
  const [isPaused, setIsPaused] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [failedVideoIds, setFailedVideoIds] = useState<Record<string, boolean>>({});
  const [ytFallbackNote, setYtFallbackNote] = useState<string | null>(null);

  // View modes per site: ALL websites (including YouTube & WhatsApp) default to real Chromium ('live');
  // optional companion widget ('YT Player' / 'WA Drafts') can be toggled manually per tab
  const [webViewMode, setWebViewMode] = useState<'live' | 'reader'>('live');
  const [companionWidgetTabs, setCompanionWidgetTabs] = useState<Record<string, boolean>>({});

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(loadSavedBookmarks);
  const [historyEntries, setHistoryEntries] = useState<BrowserHistoryEntry[]>(loadSavedHistory);
  const [downloads, setDownloads] = useState<BrowserDownloadItem[]>([]);
  const [showDownloadShelf, setShowDownloadShelf] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'history' | 'downloads'>('none');
  const [historyFilter, setHistoryFilter] = useState('');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Find-in-page
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findNotFound, setFindNotFound] = useState(false);

  // Real Chromium WebSocket & Frame state
  const [wsConnected, setWsConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [tabFrames, setTabFrames] = useState<Record<string, string>>({});
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 1024,
    height: 680,
  });

  // Native file upload, JS dialogs, Right-click context menu
  const [pendingChooser, setPendingChooser] = useState<BrowserFileChooserRequest | null>(null);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [activeDialog, setActiveDialog] = useState<BrowserDialogRequest | null>(null);
  const [dialogPromptInput, setDialogPromptInput] = useState('');
  const [contextMenu, setContextMenu] = useState<BrowserContextMenuInfo | null>(null);
  const [toastNote, setToastNote] = useState<string | null>(null);

  const [internalWindowMode, setInternalWindowMode] = useState<WindowState>('normal');
  const currentWindowMode = windowMode ?? internalWindowMode;
  const setWindowMode = (next: WindowState) => {
    setInternalWindowMode(next);
    onWindowModeChange?.(next);
  };
  const maximized = currentWindowMode === 'maximized';
  const minimized = currentWindowMode === 'minimized';
  const [browserRect, setBrowserRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [visible, setVisible] = useState(false);
  const [viewportCursor, setViewportCursor] = useState<string>('default');
  const [hoveredLinkUrl, setHoveredLinkUrl] = useState<string>('');
  const [brokenFavicons, setBrokenFavicons] = useState<Record<string, boolean>>({});
  const [containerWidth, setContainerWidth] = useState<number>(1280);
  const [draggedTabIdx, setDraggedTabIdx] = useState<number | null>(null);
  const [dragOverTabIdx, setDragOverTabIdx] = useState<number | null>(null);
  const [ytAudioMuted, setYtAudioMuted] = useState(false);

  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytLiveAudioRef = useRef<HTMLIFrameElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const browserContainerRef = useRef<HTMLDivElement | null>(null);
  const chromiumViewportRef = useRef<HTMLDivElement | null>(null);
  const proxyInputRef = useRef<HTMLTextAreaElement | null>(null);
  const composingRef = useRef<boolean>(false);
  const activeTabIdRef = useRef<string>(activeTab?.id || '');
  activeTabIdRef.current = activeTab?.id || '';
  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);
  const browserWsRef = useRef<WebSocket | null>(null);
  const lastEngineUrlRef = useRef<Record<string, string>>({});
  const lastMouseMoveSentRef = useRef<number>(0);
  const prevTabIdsRef = useRef<string[]>([]);
  const draggedTabIdxRef = useRef<number | null>(null);
  const [waRecipient, setWaRecipient] = useState('');
  const [waBody, setWaBody] = useState('');

  const dragStateRef = useRef<
    | {
        mode: 'move';
        startX: number;
        startY: number;
        origRect: { x: number; y: number; width: number; height: number };
      }
    | {
        mode: 'resize';
        dir: ResizeDirection;
        startX: number;
        startY: number;
        origRect: { x: number; y: number; width: number; height: number };
      }
    | null
  >(null);

  const isCompanionWidgetMode = Boolean(
    activeTab &&
      (activeTab.siteMode === 'youtube' || activeTab.siteMode === 'whatsapp') &&
      companionWidgetTabs[activeTab.id]
  );

  const isLiveChromiumMode =
    Boolean(activeTab) &&
    activeTab.siteMode !== 'home' &&
    !isCompanionWidgetMode &&
    webViewMode === 'live' &&
    isSafeHttpUrl(activeTab.url);

  const liveYoutubeVideoId = isLiveChromiumMode ? extractYouTubeVideoId(activeTab.url) : null;

  const sendBrowserWs = useCallback((payload: Record<string, unknown>) => {
    const ws = browserWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const showNotice = useCallback((text: string) => {
    setToastNote(text);
    window.setTimeout(() => {
      setToastNote((prev) => (prev === text ? null : prev));
    }, 3000);
  }, []);

  const recordHistoryVisit = useCallback((url: string, title?: string, faviconUrl?: string) => {
    if (!isSafeHttpUrl(url) || url === 'about:blank') return;
    const safeFavicon = isSafeHttpUrl(faviconUrl) ? faviconUrl : undefined;
    setHistoryEntries((prev) => {
      const top = prev[0];
      const cleanTitle = (title || url).trim().slice(0, 100);
      if (top && top.url === url) {
        if ((cleanTitle && cleanTitle !== top.title && cleanTitle !== url) || (safeFavicon && !top.faviconUrl)) {
          const updated = [
            {
              ...top,
              title: cleanTitle || top.title,
              faviconUrl: safeFavicon || top.faviconUrl,
              visitedAt: new Date().toISOString(),
            },
            ...prev.slice(1),
          ];
          return updated;
        }
        return prev;
      }
      const entry: BrowserHistoryEntry = {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url,
        title: cleanTitle,
        visitedAt: new Date().toISOString(),
        ...(safeFavicon ? { faviconUrl: safeFavicon } : {}),
      };
      return [entry, ...prev.filter((item) => item.url !== url)].slice(0, 250);
    });
  }, []);

  // Subtle sci-fi slide-in on open & fade-out on close
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let closeTimer: number | undefined;

    if (isOpen) {
      setShouldRender(true);
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setVisible(true);
        });
      });
    } else {
      setVisible(false);
      closeTimer = window.setTimeout(() => {
        setShouldRender(false);
      }, 280);
    }

    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (closeTimer !== undefined) window.clearTimeout(closeTimer);
    };
  }, [isOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore quota errors
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(historyEntries));
    } catch {
      // ignore quota errors
    }
  }, [historyEntries]);

  // Fetch initial downloads list when browser opens
  useEffect(() => {
    if (!isOpen) return;
    void fetch('/api/browser/downloads')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { downloads?: BrowserDownloadItem[] } | null) => {
        if (data?.downloads) {
          setDownloads(data.downloads);
        }
      })
      .catch(() => undefined);
  }, [isOpen]);

  // Connect & maintain /ws/browser WebSocket while Nova Browser is open
  useEffect(() => {
    if (!isOpen) {
      if (browserWsRef.current) {
        browserWsRef.current.close();
        browserWsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/browser`);
      browserWsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        setWsConnected(true);
        setWsError(null);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          const type = String(msg.type || '');

          if (type === 'frame') {
            const tabId = String(msg.tabId || '');
            const b64 = String(msg.data || '');
            if (tabId && b64) {
              setTabFrames((prev) => ({
                ...prev,
                [tabId]: `data:image/jpeg;base64,${b64}`,
              }));
            }
            return;
          }

          if (type === 'tab_state') {
            const tabId = String(msg.tabId || '');
            const url = typeof msg.url === 'string' ? msg.url : undefined;
            const title = typeof msg.title === 'string' ? msg.title : undefined;
            const faviconUrl =
              typeof msg.faviconUrl === 'string' && isSafeHttpUrl(msg.faviconUrl)
                ? msg.faviconUrl
                : undefined;
            if (url && isSafeHttpUrl(url)) {
              lastEngineUrlRef.current[tabId] = url;
              recordHistoryVisit(url, title, faviconUrl);
            }
            onSyncEngineTab?.(tabId, {
              ...(url && isSafeHttpUrl(url) ? { url } : {}),
              ...(title ? { title } : {}),
              ...(faviconUrl ? { faviconUrl } : {}),
              loading: Boolean(msg.isLoading),
              canGoBack: Boolean(msg.canGoBack),
              canGoForward: Boolean(msg.canGoForward),
              zoomFactor: typeof msg.zoomFactor === 'number' ? msg.zoomFactor : 1,
              engineActive: true,
              error: undefined,
            });
            return;
          }

          if (type === 'hover_info') {
            const tabId = String(msg.tabId || '');
            if (tabId === activeTabIdRef.current) {
              const rawCursor = String(msg.cursor || 'default');
              const allowedCursors = new Set(['default', 'pointer', 'text', 'not-allowed', 'grab']);
              setViewportCursor(allowedCursors.has(rawCursor) ? rawCursor : 'default');
              const link = typeof msg.linkUrl === 'string' ? msg.linkUrl : '';
              setHoveredLinkUrl(isSafeHttpUrl(link) ? link : '');
            }
            return;
          }

          if (type === 'new_tab_opened') {
            const newTabId = String(msg.tabId || '');
            const url = String(msg.url || 'about:blank');
            if (newTabId) {
              if (isSafeHttpUrl(url)) {
                lastEngineUrlRef.current[newTabId] = url;
              }
              onOpenEnginePopupTab?.({
                tabId: newTabId,
                openerTabId: typeof msg.openerTabId === 'string' ? msg.openerTabId : undefined,
                url,
                title: typeof msg.title === 'string' ? msg.title : 'New Tab',
              });
            }
            return;
          }

          if (type === 'download_updated') {
            const dl = msg.download as BrowserDownloadItem | undefined;
            if (!dl?.id) return;
            setDownloads((prev) => {
              const idx = prev.findIndex((d) => d.id === dl.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = dl;
                return next;
              }
              return [dl, ...prev];
            });
            setShowDownloadShelf(true);
            return;
          }

          if (type === 'file_chooser') {
            const req: BrowserFileChooserRequest = {
              chooserId: String(msg.chooserId || ''),
              tabId: String(msg.tabId || ''),
              multiple: Boolean(msg.multiple),
            };
            if (req.chooserId) {
              setPendingChooser(req);
              window.setTimeout(() => {
                fileUploadInputRef.current?.click();
              }, 20);
            }
            return;
          }

          if (type === 'js_dialog') {
            const dlg: BrowserDialogRequest = {
              dialogId: String(msg.dialogId || ''),
              tabId: String(msg.tabId || ''),
              dialogType: (msg.dialogType as BrowserDialogRequest['dialogType']) || 'alert',
              message: String(msg.message || ''),
              defaultValue: typeof msg.defaultValue === 'string' ? msg.defaultValue : '',
            };
            if (dlg.dialogId) {
              setDialogPromptInput(dlg.defaultValue || '');
              setActiveDialog(dlg);
            }
            return;
          }

          if (type === 'context_menu') {
            setContextMenu({
              tabId: String(msg.tabId || ''),
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              clientX: Number(msg.clientX) || 0,
              clientY: Number(msg.clientY) || 0,
              linkUrl: typeof msg.linkUrl === 'string' ? msg.linkUrl : undefined,
              imageUrl: typeof msg.imageUrl === 'string' ? msg.imageUrl : undefined,
              mediaUrl: typeof msg.mediaUrl === 'string' ? msg.mediaUrl : undefined,
              selectionText: typeof msg.selectionText === 'string' ? msg.selectionText : undefined,
              isEditable: Boolean(msg.isEditable),
              pageUrl: typeof msg.pageUrl === 'string' ? msg.pageUrl : undefined,
              pageTitle: typeof msg.pageTitle === 'string' ? msg.pageTitle : undefined,
            });
            return;
          }

          if (type === 'find_result') {
            setFindNotFound(!msg.found && Boolean(msg.query));
            return;
          }

          if (type === 'clipboard_copy') {
            const txt = String(msg.text || '');
            if (txt && navigator.clipboard?.writeText) {
              void navigator.clipboard.writeText(txt).catch(() => undefined);
              showNotice('Copied selection to clipboard');
            }
            return;
          }

          if (type === 'tab_error') {
            const tabId = String(msg.tabId || '');
            const errorMsg = String(msg.error || 'Page load error');
            if (tabId) {
              onSyncEngineTab?.(tabId, { loading: false, error: errorMsg });
            }
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 1200);
        }
      };

      ws.onerror = () => {
        setWsError('Reconnecting to Chromium engine...');
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (browserWsRef.current) {
        browserWsRef.current.close();
        browserWsRef.current = null;
      }
    };
  }, [isOpen, onOpenEnginePopupTab, onSyncEngineTab, recordHistoryVisit, showNotice]);

  // Attach / navigate active Chromium tab whenever active tab or target URL changes
  useEffect(() => {
    if (!isOpen || !wsConnected || !activeTab) return;

    if (!isLiveChromiumMode) {
      sendBrowserWs({ type: 'detach_tab' });
      return;
    }

    const targetUrl = activeTab.url;
    const prevEngineUrl = lastEngineUrlRef.current[activeTab.id];

    sendBrowserWs({
      type: 'attach_tab',
      tabId: activeTab.id,
      url: targetUrl,
      width: viewportSize.width,
      height: viewportSize.height,
    });

    if (prevEngineUrl !== targetUrl && isSafeHttpUrl(targetUrl)) {
      lastEngineUrlRef.current[activeTab.id] = targetUrl;
      sendBrowserWs({
        type: 'navigate',
        tabId: activeTab.id,
        url: targetUrl,
        width: viewportSize.width,
        height: viewportSize.height,
      });
    }
  }, [
    isOpen,
    wsConnected,
    activeTab?.id,
    activeTab?.url,
    isLiveChromiumMode,
    viewportSize.width,
    viewportSize.height,
    sendBrowserWs,
  ]);

  // Close Chromium server tabs when tabs are removed from App state
  useEffect(() => {
    const currentIds = tabs.map((t) => t.id);
    const removed = prevTabIdsRef.current.filter((id) => !currentIds.includes(id));
    for (const id of removed) {
      delete lastEngineUrlRef.current[id];
      sendBrowserWs({ type: 'close_tab', tabId: id });
      setTabFrames((prev) => {
        if (!(id in prev)) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }
    prevTabIdsRef.current = currentIds;
  }, [tabs, sendBrowserWs]);

  // Track outer browser window width so chrome toolbars/tabs adapt cleanly when resized smaller
  useEffect(() => {
    const el = browserContainerRef.current;
    if (!el || !isOpen || minimized) return;
    const syncWidth = (w: number) => {
      if (w >= 200) setContainerWidth(Math.round(w));
    };
    syncWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (typeof w === 'number') syncWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isOpen, minimized]);

  // Observe live viewport dimensions & sync resolution with Chromium
  useEffect(() => {
    const el = chromiumViewportRef.current;
    if (!el || !isOpen || minimized || !isLiveChromiumMode) return;

    const applySize = (rawW: number, rawH: number) => {
      if (rawW < 100 || rawH < 100) return;
      const w = Math.max(240, Math.min(1920, Math.round(rawW)));
      const h = Math.max(180, Math.min(1200, Math.round(rawH)));
      setViewportSize((prev) => {
        if (Math.abs(prev.width - w) < 2 && Math.abs(prev.height - h) < 2) return prev;
        if (activeTab?.id) {
          sendBrowserWs({ type: 'resize', tabId: activeTab.id, width: w, height: h });
        }
        return { width: w, height: h };
      });
    };

    const initialRect = el.getBoundingClientRect();
    applySize(initialRect.width, initialRect.height);

    let timer: number | undefined;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        applySize(rect.width, rect.height);
      }, 45);
    });

    observer.observe(el);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [isOpen, minimized, isLiveChromiumMode, activeTab?.id, sendBrowserWs]);

  useEffect(() => {
    if (activeTab) {
      setAddressInput(activeTab.url || 'nova://home');
      setYtSearchInput(activeTab.query || '');
      setIsPaused(false);
      setYtFallbackNote(null);
      setContextMenu(null);
      setHoveredLinkUrl('');
      setViewportCursor('default');
    }
  }, [activeTab?.id, activeTab?.url, activeTab?.query, activeTab?.siteMode]);

  // Listen for YouTube IFrame player errors (both companion widget & live Chromium audio sync)
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (
        typeof ev.origin === 'string' &&
        (ev.origin.includes('youtube.com') || ev.origin.includes('youtube-nocookie.com'))
      ) {
        try {
          const parsed = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
          const isError =
            parsed?.event === 'onError' ||
            (parsed?.event === 'infoDelivery' && typeof parsed?.info?.errorCode === 'number');
          const activeVid = liveYoutubeVideoId || activeTab?.activeVideoId;
          if (isError && activeVid) {
            setFailedVideoIds((prev) => ({ ...prev, [activeVid]: true }));
            const candidates = activeTab?.youtubeResults || [];
            const nextPlayable =
              candidates.find(
                (v) => v.videoId !== activeVid && !failedVideoIds[v.videoId] && v.embeddable !== false
              ) || candidates.find((v) => v.videoId !== activeVid && !failedVideoIds[v.videoId]);
            if (nextPlayable) {
              setYtFallbackNote(
                `Owner disabled embedding on previous track — switched to "${nextPlayable.title}".`
              );
              onSelectYouTubeVideo(nextPlayable.videoId, nextPlayable.title);
            } else if (isLiveChromiumMode) {
              showNotice('Audio embed restricted for this video — Chromium video remains visible');
            } else {
              setYtFallbackNote(
                'Video owner disabled external embeds — switch to Live Chromium or open externally.'
              );
            }
          }
        } catch {
          // ignore non-JSON YouTube messages
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [
    liveYoutubeVideoId,
    activeTab?.activeVideoId,
    activeTab?.youtubeResults,
    failedVideoIds,
    isLiveChromiumMode,
    onSelectYouTubeVideo,
    showNotice,
  ]);

  const handleEngineBack = useCallback(() => {
    if (!activeTab) return;
    if (isLiveChromiumMode) {
      if (activeTab.canGoBack) {
        sendBrowserWs({ type: 'back', tabId: activeTab.id });
      } else if (
        activeTab.historyIndex > 0 &&
        activeTab.history[activeTab.historyIndex - 1] === 'nova://home'
      ) {
        onBack();
      }
    } else {
      onBack();
    }
  }, [activeTab, isLiveChromiumMode, onBack, sendBrowserWs]);

  const handleEngineForward = useCallback(() => {
    if (!activeTab) return;
    if (isLiveChromiumMode) {
      sendBrowserWs({ type: 'forward', tabId: activeTab.id });
    } else {
      onForward();
    }
  }, [activeTab, isLiveChromiumMode, onForward, sendBrowserWs]);

  const handleEngineReloadOrStop = useCallback(() => {
    if (!activeTab) return;
    if (isLiveChromiumMode) {
      if (activeTab.loading) {
        sendBrowserWs({ type: 'stop', tabId: activeTab.id });
      } else {
        sendBrowserWs({ type: 'reload', tabId: activeTab.id });
      }
    } else {
      onReload();
    }
  }, [activeTab, isLiveChromiumMode, onReload, sendBrowserWs]);

  const handleZoomChange = useCallback(
    (nextZoom: number) => {
      if (!activeTab) return;
      const clamped = Math.max(0.5, Math.min(2.0, Math.round(nextZoom * 100) / 100));
      sendBrowserWs({ type: 'zoom', tabId: activeTab.id, zoomFactor: clamped });
      onSyncEngineTab?.(activeTab.id, { zoomFactor: clamped });
    },
    [activeTab, onSyncEngineTab, sendBrowserWs]
  );

  const toggleBookmark = useCallback(() => {
    if (!activeTab || !isSafeHttpUrl(activeTab.url)) return;
    const norm = normalizeBookmarkUrl(activeTab.url);
    setBookmarks((prev) => {
      if (prev.some((b) => normalizeBookmarkUrl(b.url) === norm)) {
        showNotice('Bookmark removed');
        return prev.filter((b) => normalizeBookmarkUrl(b.url) !== norm);
      }
      let fallbackLabel = activeTab.title || 'Bookmark';
      try {
        if (!activeTab.title || activeTab.title === activeTab.url) {
          fallbackLabel = new URL(activeTab.url).hostname.replace(/^www\./, '');
        }
      } catch {
        // ignore
      }
      showNotice('Page bookmarked');
      return [{ label: fallbackLabel.slice(0, 26), url: activeTab.url }, ...prev];
    });
  }, [activeTab, showNotice]);

  // Desktop Chrome Keyboard Shortcuts while browser window is open
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();
      const insideBrowser = browserContainerRef.current?.contains(document.activeElement) ?? false;

      if (mod && keyLower === 'l') {
        e.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
      } else if (mod && !e.shiftKey && keyLower === 't' && insideBrowser) {
        e.preventDefault();
        onNewTab('home');
      } else if (mod && !e.shiftKey && keyLower === 'w' && insideBrowser) {
        e.preventDefault();
        if (activeTab?.id) onCloseTab(activeTab.id);
      } else if (mod && keyLower === 'f' && insideBrowser) {
        e.preventDefault();
        setFindOpen(true);
        window.setTimeout(() => {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        }, 20);
      } else if (mod && keyLower === 'h' && insideBrowser) {
        e.preventDefault();
        setActiveDrawer((prev) => (prev === 'history' ? 'none' : 'history'));
      } else if (mod && keyLower === 'j' && insideBrowser) {
        e.preventDefault();
        setActiveDrawer((prev) => (prev === 'downloads' ? 'none' : 'downloads'));
      } else if (mod && keyLower === 'd' && insideBrowser) {
        e.preventDefault();
        toggleBookmark();
      } else if (((mod && keyLower === 'r') || e.key === 'F5') && insideBrowser) {
        e.preventDefault();
        handleEngineReloadOrStop();
      } else if (mod && e.key === 'Tab' && insideBrowser && tabs.length > 1) {
        e.preventDefault();
        const curIdx = tabs.findIndex((t) => t.id === activeTab?.id);
        const nextIdx = (curIdx + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length;
        if (tabs[nextIdx]) onSelectTab(tabs[nextIdx].id);
      } else if (mod && (e.key === '=' || e.key === '+') && insideBrowser && isLiveChromiumMode) {
        e.preventDefault();
        handleZoomChange((activeTab?.zoomFactor ?? 1) + 0.1);
      } else if (mod && e.key === '-' && insideBrowser && isLiveChromiumMode) {
        e.preventDefault();
        handleZoomChange((activeTab?.zoomFactor ?? 1) - 0.1);
      } else if (mod && e.key === '0' && insideBrowser && isLiveChromiumMode) {
        e.preventDefault();
        handleZoomChange(1);
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        handleEngineBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        handleEngineForward();
      } else if (e.key === 'Escape') {
        if (contextMenu) setContextMenu(null);
        else if (moreMenuOpen) setMoreMenuOpen(false);
        else if (findOpen) setFindOpen(false);
        else if (activeDrawer !== 'none') setActiveDrawer('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    tabs,
    activeTab?.id,
    activeTab?.zoomFactor,
    isLiveChromiumMode,
    contextMenu,
    moreMenuOpen,
    findOpen,
    activeDrawer,
    onNewTab,
    onCloseTab,
    onSelectTab,
    toggleBookmark,
    handleEngineReloadOrStop,
    handleZoomChange,
    handleEngineBack,
    handleEngineForward,
  ]);

  // Voice/tool playback, navigation & browser control commands
  useEffect(() => {
    if (!commandTrigger) return;
    const act = commandTrigger.action;
    const postYtCommand = (func: string) => {
      const payload = JSON.stringify({ event: 'command', func, args: [] });
      ytIframeRef.current?.contentWindow?.postMessage(payload, '*');
      ytLiveAudioRef.current?.contentWindow?.postMessage(payload, '*');
    };

    if (act === 'scroll_down' || act === 'scroll_bottom') {
      const deltaY = act === 'scroll_bottom' ? 24000 : 480;
      if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({
          type: 'mouse',
          tabId: activeTab.id,
          action: 'wheel',
          x: Math.round(viewportSize.width / 2),
          y: Math.round(viewportSize.height / 2),
          deltaX: 0,
          deltaY,
        });
      } else {
        scrollBodyRef.current?.scrollBy({ top: act === 'scroll_bottom' ? 99999 : 340, behavior: 'smooth' });
      }
    } else if (act === 'scroll_up' || act === 'scroll_top') {
      const deltaY = act === 'scroll_top' ? -24000 : -480;
      if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({
          type: 'mouse',
          tabId: activeTab.id,
          action: 'wheel',
          x: Math.round(viewportSize.width / 2),
          y: Math.round(viewportSize.height / 2),
          deltaX: 0,
          deltaY,
        });
      } else {
        scrollBodyRef.current?.scrollBy({ top: act === 'scroll_top' ? -99999 : -340, behavior: 'smooth' });
      }
    } else if (act === 'pause_media') {
      postYtCommand('pauseVideo');
      if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({ type: 'media_control', tabId: activeTab.id, command: 'pause_media' });
      }
      setIsPaused(true);
    } else if (act === 'resume_media' || act === 'play_media') {
      postYtCommand('playVideo');
      if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({ type: 'media_control', tabId: activeTab.id, command: 'play_media' });
      }
      setIsPaused(false);
    } else if (act === 'toggle_media') {
      const nextPaused = !isPaused;
      postYtCommand(nextPaused ? 'pauseVideo' : 'playVideo');
      if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({
          type: 'media_control',
          tabId: activeTab.id,
          command: nextPaused ? 'pause_media' : 'play_media',
        });
      }
      setIsPaused(nextPaused);
    } else if (act === 'mute_media') {
      postYtCommand('mute');
      setYtAudioMuted(true);
      if (isLiveChromiumMode && activeTab?.id && !liveYoutubeVideoId) {
        sendBrowserWs({ type: 'media_control', tabId: activeTab.id, command: 'mute_media' });
      }
    } else if (act === 'unmute_media') {
      postYtCommand('unMute');
      setYtAudioMuted(false);
      if (isLiveChromiumMode && activeTab?.id && !liveYoutubeVideoId) {
        sendBrowserWs({ type: 'media_control', tabId: activeTab.id, command: 'unmute_media' });
      }
    } else if (act === 'seek_forward' || act === 'seek_backward' || act === 'skip_ad') {
      if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({ type: 'media_control', tabId: activeTab.id, command: act });
      }
    } else if (act === 'next_track') {
      if (activeTab?.youtubeResults?.length) {
        const idx = activeTab.youtubeResults.findIndex((v) => v.videoId === activeTab.activeVideoId);
        const next = activeTab.youtubeResults[(idx + 1) % activeTab.youtubeResults.length];
        if (next) onSelectYouTubeVideo(next.videoId, next.title);
      } else if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({ type: 'media_control', tabId: activeTab.id, command: 'next_track' });
      }
    } else if (act === 'previous_track') {
      if (activeTab?.youtubeResults?.length) {
        const idx = Math.max(
          0,
          activeTab.youtubeResults.findIndex((v) => v.videoId === activeTab.activeVideoId)
        );
        const prevVid =
          activeTab.youtubeResults[(idx - 1 + activeTab.youtubeResults.length) % activeTab.youtubeResults.length];
        if (prevVid) onSelectYouTubeVideo(prevVid.videoId, prevVid.title);
      } else if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({ type: 'media_control', tabId: activeTab.id, command: 'previous_track' });
      }
    } else if (act === 'back') {
      handleEngineBack();
    } else if (act === 'forward') {
      handleEngineForward();
    } else if (act === 'reload') {
      if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({ type: 'reload', tabId: activeTab.id });
      } else {
        onReload();
      }
    } else if (act === 'stop') {
      if (isLiveChromiumMode && activeTab?.id) {
        sendBrowserWs({ type: 'stop', tabId: activeTab.id });
      }
    } else if (act === 'zoom_in') {
      handleZoomChange((activeTab?.zoomFactor ?? 1) + 0.15);
    } else if (act === 'zoom_out') {
      handleZoomChange((activeTab?.zoomFactor ?? 1) - 0.15);
    } else if (act === 'zoom_reset') {
      handleZoomChange(1);
    } else if (act === 'bookmark') {
      toggleBookmark();
    } else if (act === 'history') {
      setActiveDrawer('history');
    } else if (act === 'downloads') {
      setActiveDrawer('downloads');
    } else if (act === 'save_pdf') {
      triggerPdfExport();
    } else if (act === 'find') {
      const q = (commandTrigger.text || commandTrigger.target || '').trim();
      setFindOpen(true);
      if (q) {
        setFindQuery(q);
        setFindNotFound(false);
        if (activeTab?.id) {
          sendBrowserWs({ type: 'find', tabId: activeTab.id, query: q, forward: true });
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commandTrigger]);

  // Window magnetic drag/resize listeners
  useEffect(() => {
    const onMove = (ev: globalThis.PointerEvent) => {
      const state = dragStateRef.current;
      if (!state) return;
      const dx = ev.clientX - state.startX;
      const dy = ev.clientY - state.startY;
      const viewport = {
        width: window.innerWidth,
        height: window.innerHeight,
      };
      if (state.mode === 'move') {
        const res = computeMagneticDragRect(
          {
            x: state.origRect.x + dx,
            y: state.origRect.y + dy,
            width: state.origRect.width,
            height: state.origRect.height,
          },
          viewport,
          [],
          magneticSnapEnabled,
          MAGNETIC_GRID_SIZE
        );
        setBrowserRect(res.rect);
        onMagneticGuideChange?.({
          active: true,
          gridSize: MAGNETIC_GRID_SIZE,
          verticalLines: res.verticalLines,
          horizontalLines: res.horizontalLines,
          previewRect: res.rect,
          snapLabel: res.snapLabel,
        });
      } else {
        const res = computeMagneticResizeRect(
          state.origRect,
          state.dir,
          dx,
          dy,
          viewport,
          magneticSnapEnabled,
          MAGNETIC_GRID_SIZE,
          { width: 320, height: 240 }
        );
        setBrowserRect(res.rect);
        onMagneticGuideChange?.({
          active: true,
          gridSize: MAGNETIC_GRID_SIZE,
          verticalLines: res.verticalLines,
          horizontalLines: res.horizontalLines,
          previewRect: res.rect,
          snapLabel: res.snapLabel,
        });
      }
    };
    const onUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        onMagneticGuideChange?.({
          active: false,
          gridSize: MAGNETIC_GRID_SIZE,
          verticalLines: [],
          horizontalLines: [],
        });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [magneticSnapEnabled, onMagneticGuideChange]);

  if (!shouldRender || !activeTab) return null;

  const getCurrentBrowserRect = () => {
    if (browserRect) return browserRect;
    const domRect = browserContainerRef.current?.getBoundingClientRect();
    if (domRect && domRect.width > 120 && domRect.height > 120) {
      return {
        x: Math.round(domRect.left),
        y: Math.round(domRect.top),
        width: Math.round(domRect.width),
        height: Math.round(domRect.height),
      };
    }
    const w = Math.min(Math.round(window.innerWidth * 0.98), 1560);
    const h = Math.min(Math.round(window.innerHeight * 0.92), 940);
    return {
      x: Math.max(8, Math.round((window.innerWidth - w) / 2)),
      y: Math.max(46, Math.round((window.innerHeight - h) / 2)),
      width: w,
      height: h,
    };
  };

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (maximized) return;
    if ((e.target as HTMLElement).closest('button, input, a, [data-tab-item="true"]')) return;
    const origRect = getCurrentBrowserRect();
    setBrowserRect(origRect);
    dragStateRef.current = {
      mode: 'move',
      startX: e.clientX,
      startY: e.clientY,
      origRect,
    };
  };

  const startResize = (dir: ResizeDirection, e: ReactPointerEvent<HTMLDivElement>) => {
    if (maximized) return;
    const origRect = getCurrentBrowserRect();
    setBrowserRect(origRect);
    dragStateRef.current = {
      mode: 'resize',
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origRect,
    };
  };

  const handleAddressSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!addressInput.trim()) return;
    setWebViewMode('live');
    onNavigate(addressInput.trim());
  };

  const handleHomeSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = homeSearchInput.trim();
    if (!q) return;
    setWebViewMode('live');
    if (homeSearchTarget === 'youtube') {
      onSearchYouTube(q);
    } else {
      onNavigate(q);
    }
    setHomeSearchInput('');
  };

  const handleYouTubeSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!ytSearchInput.trim()) return;
    onSearchYouTube(ytSearchInput.trim());
  };

  const togglePlayPause = () => {
    const func = isPaused ? 'playVideo' : 'pauseVideo';
    const payload = JSON.stringify({ event: 'command', func, args: [] });
    ytIframeRef.current?.contentWindow?.postMessage(payload, '*');
    ytLiveAudioRef.current?.contentWindow?.postMessage(payload, '*');
    if (isLiveChromiumMode && activeTab?.id) {
      sendBrowserWs({
        type: 'media_control',
        tabId: activeTab.id,
        command: isPaused ? 'play_media' : 'pause_media',
      });
    }
    setIsPaused(!isPaused);
  };

  const playAdjacentVideo = (delta: number) => {
    const list = activeTab.youtubeResults || [];
    if (list.length === 0) return;
    const idx = Math.max(
      0,
      list.findIndex((v) => v.videoId === activeTab.activeVideoId)
    );
    const nextIdx = (idx + delta + list.length) % list.length;
    const target = list[nextIdx];
    if (target) onSelectYouTubeVideo(target.videoId, target.title);
  };

  const mapViewportCoords = (clientX: number, clientY: number) => {
    const el = chromiumViewportRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(viewportSize.width, Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * viewportSize.width)));
    const y = Math.max(0, Math.min(viewportSize.height, Math.round(((clientY - rect.top) / Math.max(1, rect.height)) * viewportSize.height)));
    return { x, y };
  };

  const handleViewportPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isLiveChromiumMode) return;
    const now = performance.now();
    if (now - lastMouseMoveSentRef.current < 28) return;
    lastMouseMoveSentRef.current = now;
    const { x, y } = mapViewportCoords(e.clientX, e.clientY);
    sendBrowserWs({
      type: 'mouse',
      tabId: activeTab.id,
      action: 'move',
      x,
      y,
      modifiers: getEventModifiers(e),
    });
  };

  const handleViewportPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isLiveChromiumMode) return;
    setContextMenu(null);
    setMoreMenuOpen(false);
    if (proxyInputRef.current) {
      proxyInputRef.current.focus({ preventScroll: true });
    } else {
      chromiumViewportRef.current?.focus({ preventScroll: true });
    }
    const { x, y } = mapViewportCoords(e.clientX, e.clientY);
    if (e.button === 1) {
      e.preventDefault();
    }
    sendBrowserWs({
      type: 'mouse',
      tabId: activeTab.id,
      action: 'down',
      x,
      y,
      button: e.button,
      clickCount: e.detail || 1,
      modifiers: getEventModifiers(e),
    });
  };

  const handleViewportPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isLiveChromiumMode) return;
    const { x, y } = mapViewportCoords(e.clientX, e.clientY);
    sendBrowserWs({
      type: 'mouse',
      tabId: activeTab.id,
      action: 'up',
      x,
      y,
      button: e.button,
      clickCount: e.detail || 1,
      modifiers: getEventModifiers(e),
    });
  };

  const handleViewportDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!isLiveChromiumMode) return;
    const { x, y } = mapViewportCoords(e.clientX, e.clientY);
    sendBrowserWs({
      type: 'mouse',
      tabId: activeTab.id,
      action: 'dblclick',
      x,
      y,
      modifiers: getEventModifiers(e),
    });
  };

  const handleViewportWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!isLiveChromiumMode) return;
    const { x, y } = mapViewportCoords(e.clientX, e.clientY);
    sendBrowserWs({
      type: 'mouse',
      tabId: activeTab.id,
      action: 'wheel',
      x,
      y,
      deltaX: Math.round(e.deltaX),
      deltaY: Math.round(e.deltaY),
      modifiers: getEventModifiers(e),
    });
  };

  const handleViewportContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!isLiveChromiumMode) return;
    e.preventDefault();
    const { x, y } = mapViewportCoords(e.clientX, e.clientY);
    sendBrowserWs({
      type: 'context_query',
      tabId: activeTab.id,
      x,
      y,
      clientX: e.clientX,
      clientY: e.clientY,
    });
  };

  const handleViewportKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!isLiveChromiumMode) return;
    const mod = e.ctrlKey || e.metaKey;
    const lower = e.key.toLowerCase();

    // Let global browser chrome shortcuts bubble up
    if (mod && ['l', 't', 'w', 'f', 'h', 'j', 'd', 'r', '=', '+', '-', '0'].includes(lower)) {
      return;
    }
    if (mod && e.key === 'Tab') return;
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
    if (e.key === 'F5') return;

    // Allow OS IME composition & Android soft keyboards to complete inside the proxy textarea
    if (
      e.nativeEvent.isComposing ||
      composingRef.current ||
      e.key === 'Process' ||
      e.key === 'Unidentified'
    ) {
      return;
    }

    // Let paste handler deal with Ctrl+V/Cmd+V cleanly
    if (mod && lower === 'v') {
      if (navigator.clipboard?.readText && document.activeElement !== proxyInputRef.current) {
        e.preventDefault();
        void navigator.clipboard
          .readText()
          .then((text) => {
            if (text) {
              sendBrowserWs({
                type: 'key',
                tabId: activeTab.id,
                action: 'clipboard_paste',
                text,
              });
            }
          })
          .catch(() => undefined);
      }
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    if (mod && lower === 'c') {
      sendBrowserWs({
        type: 'key',
        tabId: activeTab.id,
        action: 'clipboard_copy_request',
      });
      return;
    }

    sendBrowserWs({
      type: 'key',
      tabId: activeTab.id,
      action: 'down',
      key: e.key,
      code: e.code,
      modifiers: getEventModifiers(e),
    });
  };

  const handleViewportKeyUp = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!isLiveChromiumMode) return;
    const mod = e.ctrlKey || e.metaKey;
    const lower = e.key.toLowerCase();
    if (mod && ['l', 't', 'w', 'f', 'h', 'j', 'd', 'r', 'c', 'v', '=', '+', '-', '0'].includes(lower)) {
      return;
    }
    if (e.nativeEvent.isComposing || composingRef.current || e.key === 'Process' || e.key === 'Unidentified') {
      return;
    }
    sendBrowserWs({
      type: 'key',
      tabId: activeTab.id,
      action: 'up',
      key: e.key,
      code: e.code,
      modifiers: getEventModifiers(e),
    });
  };

  const handleProxyCompositionStart = () => {
    composingRef.current = true;
  };

  const handleProxyCompositionEnd = (e: ReactCompositionEvent<HTMLTextAreaElement>) => {
    composingRef.current = false;
    const text = e.currentTarget.value;
    e.currentTarget.value = '';
    if (text && activeTab?.id && isLiveChromiumMode) {
      sendBrowserWs({ type: 'key', tabId: activeTab.id, action: 'text', text });
    }
  };

  const handleProxyInput = (e: ChangeEvent<HTMLTextAreaElement>) => {
    if (composingRef.current) return;
    const text = e.currentTarget.value;
    e.currentTarget.value = '';
    if (text && activeTab?.id && isLiveChromiumMode) {
      sendBrowserWs({ type: 'key', tabId: activeTab.id, action: 'text', text });
    }
  };

  const handleProxyPaste = (e: ReactClipboardEvent<HTMLTextAreaElement>) => {
    if (!isLiveChromiumMode || !activeTab?.id) return;
    e.preventDefault();
    const text = e.clipboardData?.getData('text');
    if (text) {
      sendBrowserWs({
        type: 'key',
        tabId: activeTab.id,
        action: 'clipboard_paste',
        text,
      });
    }
  };

  const handleFileInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const chooser = pendingChooser;
    const fileList = e.target.files;
    e.target.value = '';
    if (!chooser || !fileList || fileList.length === 0) {
      if (chooser) sendBrowserWs({ type: 'cancel_file_chooser', chooserId: chooser.chooserId });
      setPendingChooser(null);
      return;
    }

    setUploadingFiles(true);
    try {
      const files = await Promise.all(
        Array.from(fileList)
          .slice(0, chooser.multiple ? 10 : 1)
          .map(
            (file) =>
              new Promise<{ name: string; dataBase64: string }>((resolve, reject) => {
                if (file.size > 20 * 1024 * 1024) {
                  reject(new Error(`"${file.name}" exceeds 20 MB upload limit.`));
                  return;
                }
                const reader = new FileReader();
                reader.onload = () =>
                  resolve({ name: file.name, dataBase64: String(reader.result || '') });
                reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
                reader.readAsDataURL(file);
              })
          )
      );

      const res = await fetch('/api/browser/upload-chooser', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chooserId: chooser.chooserId, files }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      showNotice(`Uploaded ${files.length} file${files.length > 1 ? 's' : ''} to page`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'File upload failed');
    } finally {
      setUploadingFiles(false);
      setPendingChooser(null);
    }
  };

  const handleAskMayaLivePage = async () => {
    if (isLiveChromiumMode && activeTab) {
      try {
        const res = await fetch(`/api/browser/tab-context?tabId=${encodeURIComponent(activeTab.id)}`);
        if (res.ok) {
          const data = (await res.json()) as {
            available?: boolean;
            title?: string;
            url?: string;
            text?: string;
          };
          if (data.available && data.text) {
            onAskNovaAboutPage(
              `Help me with this webpage (${data.title || activeTab.title} - ${data.url || activeTab.url}):\n${data.text.slice(0, 2200)}`
            );
            return;
          }
        }
      } catch {
        // fallback below
      }
    }
    onAskNovaAboutPage(
      `Summarize or help me with this page (${activeTab.title} - ${activeTab.url})${activeTab.webSummary ? `: ${activeTab.webSummary}` : ''}`
    );
  };

  const triggerPdfExport = () => {
    if (!activeTab) return;
    setMoreMenuOpen(false);
    const a = document.createElement('a');
    a.href = `/api/browser/export-pdf?tabId=${encodeURIComponent(activeTab.id)}`;
    a.download = `${(activeTab.title || 'nova-page').replace(/[^a-z0-9._-]/gi, '_')}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showNotice('Exporting page as PDF...');
  };

  const triggerDownloadUrl = (targetUrl: string) => {
    if (!isSafeHttpUrl(targetUrl)) return;
    const a = document.createElement('a');
    a.href = targetUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const activeVideo =
    activeTab.youtubeResults?.find((v) => v.videoId === activeTab.activeVideoId) ||
    activeTab.youtubeResults?.[0];

  const externalLaunchUrl =
    activeTab.siteMode === 'youtube' && activeTab.activeVideoId
      ? `https://www.youtube.com/watch?v=${activeVideo?.videoId || activeTab.activeVideoId}`
      : isSafeHttpUrl(activeTab.url)
        ? activeTab.url
        : 'https://www.bing.com';

  const canBookmark = isSafeHttpUrl(activeTab.url);
  const isBookmarked =
    canBookmark &&
    bookmarks.some((b) => normalizeBookmarkUrl(b.url) === normalizeBookmarkUrl(activeTab.url));

  const removeBookmark = (targetUrl: string) => {
    const norm = normalizeBookmarkUrl(targetUrl);
    setBookmarks((prev) => prev.filter((b) => normalizeBookmarkUrl(b.url) !== norm));
  };

  const canGoBack = isLiveChromiumMode
    ? Boolean(activeTab.canGoBack) ||
      (activeTab.historyIndex > 0 && activeTab.history[activeTab.historyIndex - 1] === 'nova://home')
    : activeTab.historyIndex > 0;
  const canGoForward = isLiveChromiumMode
    ? Boolean(activeTab.canGoForward)
    : activeTab.historyIndex < activeTab.history.length - 1;

  const activeFrame = tabFrames[activeTab.id];
  const isNarrowWin = containerWidth < 740;
  const isCompactWin = containerWidth < 520;
  const filteredHistory = historyFilter.trim()
    ? historyEntries.filter(
        (h) =>
          h.title.toLowerCase().includes(historyFilter.toLowerCase()) ||
          h.url.toLowerCase().includes(historyFilter.toLowerCase())
      )
    : historyEntries;

  if (isOpen && minimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0D131E]/95 border border-cyan-400/35 shadow-[0_12px_36px_rgba(0,0,0,0.75)] backdrop-blur-md text-xs text-slate-100">
        <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        <button
          type="button"
          onClick={() => setWindowMode('normal')}
          className="font-mono text-[11px] text-cyan-200 hover:text-white truncate max-w-[180px]"
          title="Restore Nova Browser"
        >
          Nova Browser · {activeTab.title || `${tabs.length} tab`}
        </button>
        <button
          type="button"
          onClick={() => setWindowMode('maximized')}
          title="Maximize Browser"
          className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={onCloseBrowser}
          title="Close Browser"
          className="p-1 rounded hover:bg-rose-500/80 text-slate-300 hover:text-white"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-50 pointer-events-none flex items-center justify-center p-1.5 pt-11 sm:p-2.5 sm:pt-12 transition-opacity duration-300 ease-out ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <input
        ref={fileUploadInputRef}
        type="file"
        multiple={Boolean(pendingChooser?.multiple)}
        onChange={(e) => void handleFileInputChange(e)}
        className="hidden"
      />

      {/* Subtle backdrop */}
      <div
        className={`fixed inset-0 bg-[#02070F]/45 backdrop-blur-[2px] transition-opacity duration-300 pointer-events-none ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Outer transition wrapper */}
      <div
        className={`${
          maximized
            ? 'relative w-full h-full'
            : browserRect
              ? 'fixed inset-0 pointer-events-none'
              : 'relative'
        } transition-opacity duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Draggable & Edge-Resizable Desktop Browser Frame */}
        <div
          ref={browserContainerRef}
          className={`${
            isOpen ? 'pointer-events-auto' : 'pointer-events-none'
          } relative bg-[#0D131E] border rounded-xl flex flex-col overflow-hidden transition-[border-color,box-shadow] duration-200 ${
            visible
              ? 'border-cyan-400/35 shadow-[0_28px_80px_rgba(0,0,0,0.85),0_0_32px_rgba(34,211,238,0.12)]'
              : 'border-[#2D3A4F] shadow-[0_20px_50px_rgba(0,0,0,0.75)]'
          } ${
            maximized
              ? 'w-full h-full'
              : browserRect
                ? 'fixed'
                : 'w-[calc(100vw-12px)] sm:w-[min(98vw,1560px)] h-[calc(100vh-52px)] sm:h-[min(92vh,940px)]'
          }`}
          style={
            !maximized && browserRect
              ? {
                  left: `${browserRect.x}px`,
                  top: `${browserRect.y}px`,
                  width: `${browserRect.width}px`,
                  height: `${browserRect.height}px`,
                }
              : undefined
          }
        >
          {/* 1. Chrome-Style Titlebar & Tab Strip (Draggable) */}
          <div
            onPointerDown={startDrag}
            className={`flex items-center justify-between bg-[#141A24] border-b border-white/[0.07] select-none cursor-grab active:cursor-grabbing shrink-0 ${
              isCompactWin ? 'gap-1 px-1.5 pt-1' : 'gap-2 px-2.5 pt-2'
            }`}
          >
            {/* Tabs on left (Drag & Drop Reorderable) */}
            <div className="flex items-center gap-1 overflow-x-auto min-w-0 flex-1">
              {tabs.map((tab, idx) => {
                const isActive = tab.id === activeTab.id;
                const isBeingDragged = draggedTabIdx === idx;
                const isDropTarget =
                  dragOverTabIdx === idx && draggedTabIdx !== null && draggedTabIdx !== idx;
                return (
                  <div
                    key={tab.id}
                    data-tab-item="true"
                    draggable
                    onDragStart={(e) => {
                      draggedTabIdxRef.current = idx;
                      setDraggedTabIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', tab.id);
                    }}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      if (draggedTabIdxRef.current !== null && draggedTabIdxRef.current !== idx) {
                        setDragOverTabIdx(idx);
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (draggedTabIdxRef.current !== null && draggedTabIdxRef.current !== idx) {
                        setDragOverTabIdx(idx);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverTabIdx === idx) setDragOverTabIdx(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = draggedTabIdxRef.current;
                      if (from !== null && from !== idx) {
                        onReorderTabs(from, idx);
                      }
                      draggedTabIdxRef.current = null;
                      setDraggedTabIdx(null);
                      setDragOverTabIdx(null);
                    }}
                    onDragEnd={() => {
                      draggedTabIdxRef.current = null;
                      setDraggedTabIdx(null);
                      setDragOverTabIdx(null);
                    }}
                    onClick={() => onSelectTab(tab.id)}
                    role="button"
                    tabIndex={0}
                    title={`${tab.title || 'New Tab'} — Drag to reorder`}
                    onKeyDown={(e) => {
                      if (e.altKey && e.key === 'ArrowLeft' && idx > 0) {
                        e.preventDefault();
                        onReorderTabs(idx, idx - 1);
                      } else if (e.altKey && e.key === 'ArrowRight' && idx < tabs.length - 1) {
                        e.preventDefault();
                        onReorderTabs(idx, idx + 1);
                      } else if (e.key === 'Enter' || e.key === ' ') {
                        onSelectTab(tab.id);
                      }
                    }}
                    className={`flex items-center rounded-t-lg cursor-grab active:cursor-grabbing transition-all shrink-0 ${
                      isCompactWin
                        ? 'gap-1 px-2 py-1 text-[11px] max-w-[110px]'
                        : isNarrowWin
                          ? 'gap-1.5 px-2.5 py-1 text-xs max-w-[145px]'
                          : 'gap-2 px-3 py-1.5 text-xs max-w-[195px]'
                    } ${
                      isActive
                        ? 'bg-[#1D2533] text-slate-100 border-t border-x border-white/10'
                        : 'bg-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                    } ${isBeingDragged ? 'opacity-45 scale-[0.97]' : ''} ${
                      isDropTarget ? 'border-l-2 border-l-cyan-400 bg-cyan-500/15 pl-2.5' : ''
                    }`}
                  >
                    {tab.loading ? (
                      <Loader2 className="w-3.5 h-3.5 shrink-0 text-cyan-400 animate-spin pointer-events-none" />
                    ) : tab.faviconUrl && isSafeHttpUrl(tab.faviconUrl) && !brokenFavicons[tab.faviconUrl] ? (
                      <img
                        src={tab.faviconUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenFavicons((prev) => ({ ...prev, [tab.faviconUrl!]: true }))
                        }
                        className="w-3.5 h-3.5 rounded-xs shrink-0 pointer-events-none"
                      />
                    ) : (
                      <Globe className="w-3.5 h-3.5 shrink-0 text-cyan-400 pointer-events-none" />
                    )}
                    <span className="truncate font-medium pointer-events-none">
                      {tab.title || 'New Tab'}
                    </span>
                    {tabs.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCloseTab(tab.id);
                        }}
                        aria-label={`Close ${tab.title}`}
                        className="p-0.5 rounded-full hover:bg-white/15 text-slate-400 hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => onNewTab('home')}
                title="New Tab (Ctrl+T)"
                className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/[0.08] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Right: Live AI Voice Pill + Window Controls (- □ ✕) */}
            <div className={`flex items-center pb-1 shrink-0 ${isCompactWin ? 'gap-0.5' : 'gap-1.5'}`}>
              {!isNarrowWin && (
                <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0C121B] border border-cyan-500/25">
                  <button
                    type="button"
                    onClick={onToggleLive}
                    title={liveConnected ? 'Live Voice Active' : 'Start Live Voice'}
                    className={`flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded-full ${
                      liveConnected ? 'text-cyan-300' : 'text-slate-300 hover:text-cyan-200'
                    }`}
                  >
                    <AudioLines className="w-3 h-3 text-cyan-400" />
                    <span>
                      {persona.name}
                      {companionState === 'speaking'
                        ? ' · Speaking'
                        : liveConnected
                          ? ' · Live'
                          : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleMicMute}
                    title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
                    className={`p-1 rounded-full ${micMuted ? 'text-rose-400' : 'text-emerald-300'}`}
                  >
                    {micMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleCamera}
                    title={cameraAwareness ? 'Turn Camera Off' : 'Turn Camera On'}
                    className={`p-1 rounded-full ${
                      cameraAwareness ? 'text-emerald-300' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {cameraAwareness ? (
                      <Camera className="w-3 h-3" />
                    ) : (
                      <CameraOff className="w-3 h-3" />
                    )}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setWindowMode('minimized')}
                title="Minimize Browser"
                className={`${isCompactWin ? 'p-1' : 'p-1.5'} rounded hover:bg-white/10 text-slate-300 hover:text-white`}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWindowMode(maximized ? 'normal' : 'maximized')}
                title={maximized ? 'Restore Window' : 'Maximize Window'}
                className={`${isCompactWin ? 'p-1' : 'p-1.5'} rounded hover:bg-white/10 text-slate-300 hover:text-white`}
              >
                {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Square className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={onCloseBrowser}
                title="Close Browser Window"
                className={`${isCompactWin ? 'p-1' : 'p-1.5'} rounded hover:bg-rose-500/80 text-slate-300 hover:text-white`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 2. Chrome Address & Navigation Toolbar */}
          <div
            className={`bg-[#1D2533] border-b border-white/[0.07] flex items-center shrink-0 relative ${
              isCompactWin ? 'px-1.5 py-1 gap-1' : 'px-3 py-2 gap-2'
            }`}
          >
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={handleEngineBack}
                disabled={!canGoBack}
                title="Back (Alt+Left)"
                className={`${isCompactWin ? 'p-1' : 'p-1.5'} rounded-full hover:bg-white/10 disabled:opacity-30 text-slate-200`}
              >
                <ArrowLeft className={isCompactWin ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              </button>
              <button
                type="button"
                onClick={handleEngineForward}
                disabled={!canGoForward}
                title="Forward (Alt+Right)"
                className={`${isCompactWin ? 'p-1' : 'p-1.5'} rounded-full hover:bg-white/10 disabled:opacity-30 text-slate-200`}
              >
                <ArrowRight className={isCompactWin ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              </button>
              <button
                type="button"
                onClick={handleEngineReloadOrStop}
                title={activeTab.loading ? 'Stop loading' : 'Reload (Ctrl+R)'}
                className={`${isCompactWin ? 'p-1' : 'p-1.5'} rounded-full hover:bg-white/10 text-slate-200`}
              >
                {activeTab.loading && isLiveChromiumMode ? (
                  <X className="w-3.5 h-3.5 text-cyan-300" />
                ) : (
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${activeTab.loading ? 'animate-spin text-cyan-300' : ''}`}
                  />
                )}
              </button>
              {!isCompactWin && (
                <button
                  type="button"
                  onClick={() => onNavigate('nova://home')}
                  title="Browser Start Page"
                  className="p-1.5 rounded-full hover:bg-white/10 text-slate-200"
                >
                  <Home className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <form onSubmit={handleAddressSubmit} className="flex-1 min-w-0">
              <div
                className={`flex items-center bg-[#101622] border border-white/[0.08] rounded-full focus-within:border-cyan-400/50 ${
                  isCompactWin ? 'gap-1 px-2 py-1' : 'gap-2 px-3.5 py-1.5'
                }`}
              >
                {activeTab.url.startsWith('https://') ? (
                  <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <input
                  ref={addressInputRef}
                  type="text"
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                  placeholder={
                    isCompactWin
                      ? 'Search or URL...'
                      : 'Search web or enter any URL (youtube.com, web.whatsapp.com, wikipedia.org)...'
                  }
                  className={`flex-1 bg-transparent text-slate-100 placeholder:text-slate-500 focus:outline-none min-w-0 ${
                    isCompactWin ? 'text-[11px]' : 'text-xs'
                  }`}
                />
                {activeTab.zoomFactor && activeTab.zoomFactor !== 1 && (
                  <button
                    type="button"
                    onClick={() => handleZoomChange(1)}
                    title="Click to reset zoom to 100%"
                    className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-[10px] font-mono text-cyan-200 shrink-0"
                  >
                    {Math.round(activeTab.zoomFactor * 100)}%
                  </button>
                )}
                <button
                  type="submit"
                  title="Go / Search"
                  className="p-0.5 rounded-full text-slate-400 hover:text-cyan-300 shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={toggleBookmark}
                  disabled={!canBookmark}
                  title={isBookmarked ? 'Remove bookmark (Ctrl+D)' : 'Bookmark this page (Ctrl+D)'}
                  className="p-0.5 rounded-full disabled:opacity-30 text-slate-400 hover:text-amber-300 shrink-0"
                >
                  <Star
                    className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-amber-400 text-amber-400' : ''}`}
                  />
                </button>
              </div>
            </form>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleAskMayaLivePage()}
                title={`Ask ${persona.name} about this page`}
                className={`${isCompactWin ? 'p-1.5' : 'px-2 py-1.5'} rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[11px] font-medium text-cyan-200 flex items-center gap-1`}
              >
                <Sparkles className="w-3 h-3 text-cyan-300" />
                {!isNarrowWin && <span>Ask {persona.name}</span>}
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((prev) => (prev === 'downloads' ? 'none' : 'downloads'))
                }
                title="Downloads (Ctrl+J)"
                className={`relative ${isCompactWin ? 'p-1' : 'p-1.5'} rounded-full hover:bg-white/10 ${
                  activeDrawer === 'downloads' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-300'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                {downloads.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-bold flex items-center justify-center">
                    {downloads.length}
                  </span>
                )}
              </button>

              {!isCompactWin && (
                <button
                  type="button"
                  onClick={() => setActiveDrawer((prev) => (prev === 'history' ? 'none' : 'history'))}
                  title="History (Ctrl+H)"
                  className={`p-1.5 rounded-full hover:bg-white/10 ${
                    activeDrawer === 'history' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-300'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                </button>
              )}

              {!isCompactWin && (
                <button
                  type="button"
                  onClick={() => onSendToPc(externalLaunchUrl)}
                  title="Open in paired Windows PC browser"
                  className="px-2 py-1.5 rounded-full bg-white/[0.05] hover:bg-emerald-500/20 text-[11px] font-mono text-slate-200 flex items-center gap-1"
                >
                  <Monitor className="w-3.5 h-3.5 text-emerald-400" />
                  {containerWidth >= 900 && <span>PC</span>}
                </button>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((prev) => !prev)}
                  title="Customize and control Nova Browser"
                  className={`${isCompactWin ? 'p-1' : 'p-1.5'} rounded-full hover:bg-white/10 text-slate-300`}
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>

                {moreMenuOpen && (
                  <div className="absolute right-0 top-9 z-40 w-56 rounded-xl bg-[#111826] border border-white/15 shadow-2xl py-1.5 text-xs text-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onNewTab('home');
                      }}
                      className="w-full px-3 py-1.5 hover:bg-white/10 flex items-center justify-between text-left"
                    >
                      <span>New Tab</span>
                      <span className="text-[10px] text-slate-400 font-mono">Ctrl+T</span>
                    </button>

                    {isLiveChromiumMode && (
                      <div className="px-3 py-1.5 border-y border-white/[0.06] my-1 flex items-center justify-between">
                        <span className="text-slate-300">Zoom</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleZoomChange((activeTab.zoomFactor ?? 1) - 0.1)}
                            className="p-1 rounded hover:bg-white/10"
                            title="Zoom Out"
                          >
                            <ZoomOut className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleZoomChange(1)}
                            className="px-1.5 py-0.5 rounded bg-white/5 font-mono text-[11px]"
                            title="Reset Zoom"
                          >
                            {Math.round((activeTab.zoomFactor ?? 1) * 100)}%
                          </button>
                          <button
                            type="button"
                            onClick={() => handleZoomChange((activeTab.zoomFactor ?? 1) + 0.1)}
                            className="p-1 rounded hover:bg-white/10"
                            title="Zoom In"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setFindOpen(true);
                        window.setTimeout(() => findInputRef.current?.focus(), 20);
                      }}
                      disabled={!isLiveChromiumMode}
                      className="w-full px-3 py-1.5 hover:bg-white/10 disabled:opacity-40 flex items-center justify-between text-left"
                    >
                      <span>Find in Page</span>
                      <span className="text-[10px] text-slate-400 font-mono">Ctrl+F</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setActiveDrawer('history');
                      }}
                      className="w-full px-3 py-1.5 hover:bg-white/10 flex items-center justify-between text-left"
                    >
                      <span>History</span>
                      <span className="text-[10px] text-slate-400 font-mono">Ctrl+H</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setActiveDrawer('downloads');
                      }}
                      className="w-full px-3 py-1.5 hover:bg-white/10 flex items-center justify-between text-left"
                    >
                      <span>Downloads</span>
                      <span className="text-[10px] text-slate-400 font-mono">Ctrl+J</span>
                    </button>

                    <button
                      type="button"
                      onClick={triggerPdfExport}
                      disabled={!isLiveChromiumMode}
                      className="w-full px-3 py-1.5 hover:bg-white/10 disabled:opacity-40 flex items-center gap-2 text-left"
                    >
                      <FileDown className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Save Page as PDF</span>
                    </button>

                    <a
                      href={externalLaunchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMoreMenuOpen(false)}
                      className="w-full px-3 py-1.5 hover:bg-white/10 flex items-center gap-2 text-left"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Open in Host Tab</span>
                    </a>

                    <div className="border-t border-white/[0.06] mt-1 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          setMoreMenuOpen(false);
                          await fetch('/api/browser/clear-data', { method: 'POST' }).catch(
                            () => undefined
                          );
                          setHistoryEntries([]);
                          showNotice('Cleared Chromium cookies & browsing history');
                        }}
                        className="w-full px-3 py-1.5 hover:bg-rose-500/20 text-rose-300 flex items-center gap-2 text-left"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear Browsing Data</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2b. Chrome-Style Bookmarks Bar */}
          <div
            className={`bg-[#161D2A] border-b border-white/[0.06] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0 ${
              isCompactWin ? 'px-1.5 py-0.5' : 'px-3 py-1'
            }`}
          >
            {bookmarks.map((bm) => {
              const activeBm = normalizeBookmarkUrl(bm.url) === normalizeBookmarkUrl(activeTab.url);
              return (
                <div
                  key={bm.url}
                  className={`group flex items-center gap-1 rounded-md shrink-0 transition-colors ${
                    isCompactWin ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
                  } ${
                    activeBm
                      ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/30'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06] border border-transparent'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setWebViewMode('live');
                      onNavigate(bm.url);
                    }}
                    title={bm.url}
                    className="flex items-center gap-1.5 max-w-[130px]"
                  >
                    <Globe className="w-3 h-3 text-cyan-400/80 shrink-0" />
                    <span className="truncate">{bm.label}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBookmark(bm.url)}
                    aria-label={`Remove ${bm.label}`}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white transition-opacity"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Loading Progress Bar */}
          {activeTab.loading && (
            <div className="h-[2px] w-full bg-cyan-500/15 overflow-hidden shrink-0">
              <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-cyan-400 to-transparent animate-[pulse_1.1s_ease-in-out_infinite]" />
            </div>
          )}

          {/* 3. Main Content + Optional Side Drawers (History / Downloads) */}
          <div className="flex-1 flex min-h-0 relative bg-[#0B1019]">
            <div
              ref={scrollBodyRef}
              className={
                isLiveChromiumMode
                  ? 'flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden relative'
                  : 'flex-1 overflow-y-auto p-4 space-y-4 min-w-0 relative'
              }
            >
              {/* Find-in-Page Floating Bar (Ctrl+F) */}
              {findOpen && isLiveChromiumMode && (
                <div className="absolute top-2 right-4 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141C29]/95 border border-cyan-400/35 shadow-xl backdrop-blur-md">
                  <input
                    ref={findInputRef}
                    type="text"
                    value={findQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFindQuery(val);
                      setFindNotFound(false);
                      if (activeTab?.id) {
                        sendBrowserWs({ type: 'find', tabId: activeTab.id, query: val, forward: true });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && activeTab?.id) {
                        e.preventDefault();
                        sendBrowserWs({
                          type: 'find',
                          tabId: activeTab.id,
                          query: findQuery,
                          forward: !e.shiftKey,
                        });
                      } else if (e.key === 'Escape') {
                        setFindOpen(false);
                      }
                    }}
                    placeholder="Find in page..."
                    className="w-40 bg-[#0A0F18] border border-white/10 rounded px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
                  />
                  {findNotFound && (
                    <span className="text-[10px] font-mono text-rose-400 px-1">0</span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      activeTab?.id &&
                      sendBrowserWs({ type: 'find', tabId: activeTab.id, query: findQuery, forward: false })
                    }
                    title="Previous match"
                    className="p-1 rounded hover:bg-white/10 text-slate-300"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      activeTab?.id &&
                      sendBrowserWs({ type: 'find', tabId: activeTab.id, query: findQuery, forward: true })
                    }
                    title="Next match"
                    className="p-1 rounded hover:bg-white/10 text-slate-300"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFindOpen(false);
                      if (activeTab?.id) sendBrowserWs({ type: 'find', tabId: activeTab.id, query: '' });
                    }}
                    className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Toast Notice */}
              {toastNote && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-full bg-[#111A28]/95 border border-cyan-400/35 text-[11px] text-cyan-200 shadow-lg pointer-events-none">
                  {toastNote}
                </div>
              )}

              {/* HOME LAUNCHPAD */}
              {activeTab.siteMode === 'home' && (
                <div className={isCompactWin ? 'space-y-2.5' : 'space-y-4'}>
                  <div className={`${isCompactWin ? 'p-3' : 'p-5'} rounded-xl bg-[#101826] border border-white/[0.08]`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className={`${isCompactWin ? 'text-xs' : 'text-sm'} font-display font-semibold text-slate-100`}>
                          {persona.name} Chromium Desktop Browser
                        </div>
                        <p className={`${isCompactWin ? 'text-[11px]' : 'text-xs'} text-slate-400 mt-0.5`}>
                          Full real Chromium engine: visit any website, sign in, upload/download files, open multiple tabs, and stream media.
                        </p>
                      </div>
                      <div className="flex items-center gap-1 bg-[#090F18] border border-white/10 rounded-full p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setHomeSearchTarget('web')}
                          className={`px-2.5 py-1 rounded-full transition-colors ${
                            homeSearchTarget === 'web'
                              ? 'bg-cyan-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Web Search
                        </button>
                        <button
                          type="button"
                          onClick={() => setHomeSearchTarget('youtube')}
                          className={`px-2.5 py-1 rounded-full transition-colors ${
                            homeSearchTarget === 'youtube'
                              ? 'bg-rose-500 text-white font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          YouTube
                        </button>
                      </div>
                    </div>
                    <form onSubmit={handleHomeSearchSubmit} className={`mt-3 flex ${isCompactWin ? 'flex-col gap-1.5' : 'gap-2'}`}>
                      <div className={`flex-1 flex items-center gap-2 bg-[#070B12] border border-white/10 rounded-xl focus-within:border-cyan-400/50 ${isCompactWin ? 'px-2.5 py-1.5' : 'px-3 py-2'}`}>
                        <Search className="w-4 h-4 text-cyan-400 shrink-0" />
                        <input
                          type="text"
                          value={homeSearchInput}
                          onChange={(e) => setHomeSearchInput(e.target.value)}
                          placeholder={
                            homeSearchTarget === 'youtube'
                              ? 'Search any song or video on YouTube...'
                              : 'Search the web or enter any website URL (youtube.com, web.whatsapp.com, wikipedia.org)...'
                          }
                          className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none min-w-0"
                        />
                      </div>
                      <button
                        type="submit"
                        className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                          homeSearchTarget === 'youtube'
                            ? 'bg-rose-500 hover:bg-rose-400 text-white'
                            : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                        }`}
                      >
                        {homeSearchTarget === 'youtube' ? (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>Play YouTube</span>
                          </>
                        ) : (
                          <>
                            <Globe className="w-3.5 h-3.5" />
                            <span>Browse Web</span>
                          </>
                        )}
                      </button>
                    </form>
                  </div>

                  <div
                    className={`grid gap-2 ${
                      isCompactWin
                        ? 'grid-cols-2'
                        : isNarrowWin
                          ? 'grid-cols-3'
                          : 'grid-cols-3 md:grid-cols-5'
                    }`}
                  >
                    {bookmarks.map((bm) => (
                      <button
                        key={bm.url}
                        type="button"
                        onClick={() => {
                          setWebViewMode('live');
                          onNavigate(bm.url);
                        }}
                        className="p-3 rounded-xl bg-[#101826] hover:bg-[#162133] border border-white/[0.07] hover:border-cyan-400/35 text-left transition-colors"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                          <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="truncate">{bm.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 truncate">
                          {bm.url.replace(/^https?:\/\//, '')}
                        </div>
                      </button>
                    ))}
                  </div>

                  {historyEntries.length > 0 && (
                    <div className="p-4 rounded-xl bg-[#101826]/70 border border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                        <span>Recently Visited</span>
                        <button
                          type="button"
                          onClick={() => setActiveDrawer('history')}
                          className="text-cyan-300 hover:underline normal-case"
                        >
                          Full History
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {historyEntries.slice(0, 6).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setWebViewMode('live');
                              onNavigate(item.url);
                            }}
                            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0A1019] hover:bg-[#131C2B] border border-white/[0.05] text-left"
                          >
                            <History className="w-3 h-3 text-cyan-400/70 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs text-slate-200 truncate">{item.title}</div>
                              <div className="text-[10px] text-slate-500 truncate">{item.url}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* YOUTUBE WIDGET MODE (with Live Chromium Toggle) */}
              {activeTab.siteMode === 'youtube' && isCompanionWidgetMode && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <form onSubmit={handleYouTubeSubmit} className="flex-1 min-w-[200px] flex gap-2">
                      <div className="flex-1 flex items-center gap-2 bg-[#141B27] border border-white/10 rounded-full px-3.5 py-1.5 focus-within:border-rose-400/50">
                        <Tv className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <input
                          type="text"
                          value={ytSearchInput}
                          onChange={(e) => setYtSearchInput(e.target.value)}
                          placeholder="Search YouTube songs or videos..."
                          className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-xs font-medium text-rose-200 whitespace-nowrap shrink-0"
                      >
                        Search &amp; Play
                      </button>
                    </form>
                    <button
                      type="button"
                      onClick={() => {
                        setWebViewMode('live');
                        setCompanionWidgetTabs((prev) => ({ ...prev, [activeTab.id]: false }));
                      }}
                      className="px-3 py-1.5 rounded-full bg-[#141B27] hover:bg-cyan-500/20 border border-white/10 hover:border-cyan-400/35 text-[11px] text-cyan-200 flex items-center gap-1 shrink-0"
                    >
                      <Globe className="w-3 h-3" />
                      <span>Open Full YouTube Site</span>
                    </button>
                  </div>

                  {ytFallbackNote && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-200">
                      <span>{ytFallbackNote}</span>
                      <a
                        href={externalLaunchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-semibold whitespace-nowrap"
                      >
                        Watch Externally
                      </a>
                    </div>
                  )}

                  {activeVideo ? (
                    <div className="space-y-2.5">
                      <div className="aspect-video w-full rounded-xl overflow-hidden border border-white/15 bg-black">
                        <iframe
                          ref={ytIframeRef}
                          key={activeVideo.videoId}
                          src={`https://www.youtube.com/embed/${activeVideo.videoId}?autoplay=1&enablejsapi=1&rel=0&playsinline=1&origin=${encodeURIComponent(
                            typeof window !== 'undefined' ? window.location.origin : ''
                          )}`}
                          onLoad={() => {
                            ytIframeRef.current?.contentWindow?.postMessage(
                              JSON.stringify({ event: 'listening', id: activeVideo.videoId }),
                              '*'
                            );
                          }}
                          title={activeVideo.title}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="w-full h-full border-0"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#121A26] border border-white/[0.08]">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {activeVideo.title}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {activeVideo.channel} {activeVideo.duration ? `· ${activeVideo.duration}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => playAdjacentVideo(-1)}
                            title="Previous track"
                            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200"
                          >
                            <SkipBack className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={togglePlayPause}
                            title={isPaused ? 'Resume' : 'Pause'}
                            className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-medium flex items-center gap-1"
                          >
                            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                            <span>{isPaused ? 'Play' : 'Pause'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => playAdjacentVideo(1)}
                            title="Next track"
                            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200"
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={externalLaunchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open this video externally"
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-[11px] font-medium text-rose-200 flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span className="hidden sm:inline">YouTube Tab</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  ) : (
                    !activeTab.loading && (
                      <div className="p-6 rounded-xl bg-[#101826] border border-white/[0.07] text-center space-y-2">
                        <Music className="w-6 h-6 text-rose-400 mx-auto" />
                        <p className="text-xs text-slate-300">
                          Search above, ask {persona.name} to play a song, or click Open Full YouTube Site.
                        </p>
                      </div>
                    )
                  )}

                  {activeTab.youtubeResults && activeTab.youtubeResults.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                        Playlist Queue ({activeTab.youtubeResults.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {activeTab.youtubeResults.map((item) => {
                          const playing = item.videoId === activeVideo?.videoId;
                          const thumbBroken = brokenThumbs[item.videoId];
                          const isBlocked = item.embeddable === false || failedVideoIds[item.videoId];
                          return (
                            <button
                              key={item.videoId}
                              type="button"
                              onClick={() => onSelectYouTubeVideo(item.videoId, item.title)}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border text-left transition-colors ${
                                playing
                                  ? 'bg-rose-500/15 border-rose-400/40'
                                  : isBlocked
                                    ? 'bg-[#0C121B] border-white/[0.04] opacity-65 hover:opacity-100'
                                    : 'bg-[#101826] border-white/[0.06] hover:border-white/20'
                              }`}
                            >
                              <div className="w-20 h-12 rounded overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center">
                                {!thumbBroken ? (
                                  <img
                                    src={item.thumbnail}
                                    alt={item.title}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setBrokenThumbs((prev) => ({ ...prev, [item.videoId]: true }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Play className="w-4 h-4 text-rose-400" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium text-slate-100 line-clamp-2">
                                  {item.title}
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1.5 truncate">
                                  <span className="truncate">
                                    {item.channel} {item.duration ? `· ${item.duration}` : ''}
                                  </span>
                                  {isBlocked && (
                                    <span className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[9px] shrink-0">
                                      YT Only
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* WHATSAPP WIDGET MODE (with Live Chromium Web Toggle) */}
              {activeTab.siteMode === 'whatsapp' && isCompanionWidgetMode && (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-[#0D1815] border border-emerald-500/25 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-emerald-300">WhatsApp Web Console</div>
                        <div className="text-[11px] text-slate-400">
                          Prepare quick drafts or launch real WhatsApp Web inside Chromium to scan QR &amp; chat.
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setWebViewMode('live');
                            setCompanionWidgetTabs((prev) => ({
                              ...prev,
                              [activeTab.id]: false,
                            }));
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>Launch Real web.whatsapp.com</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={waRecipient}
                        onChange={(e) => setWaRecipient(e.target.value)}
                        placeholder="Contact or phone (+880...)"
                        className="bg-[#070D0B] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/50"
                      />
                      <input
                        type="text"
                        value={waBody}
                        onChange={(e) => setWaBody(e.target.value)}
                        placeholder="Write WhatsApp message..."
                        className="sm:col-span-2 bg-[#070D0B] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/50"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!waBody.trim()}
                        onClick={() => {
                          onQueueWhatsApp(waRecipient.trim() || 'Contact', waBody.trim());
                          setWaBody('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 disabled:opacity-40 text-xs font-medium text-emerald-200 flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Prepare Draft</span>
                      </button>
                      {waBody.trim() && (
                        <a
                          href={`https://wa.me/${waRecipient.replace(/[^\d]/g, '')}?text=${encodeURIComponent(waBody.trim())}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-200 flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-emerald-300" />
                          <span>Send via wa.me</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {quickMessages
                      .filter((m) => m.channel === 'WhatsApp')
                      .slice(0, 8)
                      .map((m) => (
                        <div
                          key={m.id}
                          className="p-2.5 rounded-lg bg-[#101826] border border-white/[0.07] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-emerald-300 truncate">
                              To: {m.recipient}
                            </div>
                            <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{m.body}</p>
                          </div>
                          <a
                            href={`https://wa.me/${m.recipient.replace(/[^\d]/g, '')}?text=${encodeURIComponent(m.body)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-400/35 text-[11px] font-mono text-emerald-200 shrink-0"
                          >
                            Send
                          </a>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* REAL CHROMIUM ENGINE VIEWPORT OR AI READER VIEW */}
              {activeTab.siteMode !== 'home' && !isCompanionWidgetMode && (
                <div className={isLiveChromiumMode ? 'flex-1 flex flex-col min-h-0' : 'space-y-3 flex flex-col'}>
                  {/* Compact Sub-bar with Live Chromium / AI Reader & Optional Companion Switcher */}
                  <div
                    className={
                      isLiveChromiumMode
                        ? `${isCompactWin ? 'px-2 py-0.5' : 'px-3 py-1'} bg-[#121926] border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0`
                        : 'flex flex-wrap items-center justify-between gap-2'
                    }
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          wsConnected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                        }`}
                        title={wsConnected ? 'Real Chromium Engine Active' : 'Connecting to Chromium Engine'}
                      />
                      {!isCompactWin && (
                        <span className="text-[10px] text-slate-400 truncate max-w-[320px]">
                          {activeTab.title || activeTab.url}
                        </span>
                      )}
                      {uploadingFiles && (
                        <span className="text-[10px] text-cyan-300 flex items-center gap-1">
                          <Upload className="w-3 h-3 animate-bounce" /> Uploading...
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      {isLiveChromiumMode && liveYoutubeVideoId && (
                        <div className="flex items-center gap-1 bg-[#141B27] border border-rose-400/25 rounded-full px-1.5 py-0.5 text-[10px]">
                          <button
                            type="button"
                            onClick={togglePlayPause}
                            title={isPaused ? 'Play video & audio' : 'Pause video & audio'}
                            className="p-0.5 rounded-full hover:bg-white/10 text-rose-300 hover:text-white"
                          >
                            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const nextMute = !ytAudioMuted;
                              setYtAudioMuted(nextMute);
                              ytLiveAudioRef.current?.contentWindow?.postMessage(
                                JSON.stringify({
                                  event: 'command',
                                  func: nextMute ? 'mute' : 'unMute',
                                  args: [],
                                }),
                                '*'
                              );
                            }}
                            title={ytAudioMuted ? 'Unmute YouTube stereo audio' : 'Mute YouTube stereo audio'}
                            className={`flex items-center gap-1 px-1.5 py-0.5 rounded-full transition-colors ${
                              ytAudioMuted
                                ? 'text-slate-400 hover:text-white'
                                : 'text-emerald-300 hover:text-emerald-200'
                            }`}
                          >
                            {ytAudioMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                            {!isCompactWin && <span>{ytAudioMuted ? 'Muted' : 'Audio'}</span>}
                          </button>
                          {activeTab.youtubeResults && activeTab.youtubeResults.length > 1 && (
                            <button
                              type="button"
                              onClick={() => playAdjacentVideo(1)}
                              title="Next track in queue"
                              className="p-0.5 rounded-full hover:bg-white/10 text-slate-300 hover:text-white"
                            >
                              <SkipForward className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}

                      {(activeTab.siteMode === 'youtube' || activeTab.siteMode === 'whatsapp') && (
                        <button
                          type="button"
                          onClick={() =>
                            setCompanionWidgetTabs((prev) => ({
                              ...prev,
                              [activeTab.id]: true,
                            }))
                          }
                          className="px-2 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[10px] text-slate-200"
                        >
                          {activeTab.siteMode === 'youtube' ? 'YT Player' : 'WA Drafts'}
                        </button>
                      )}

                      <div className="flex items-center gap-0.5 bg-[#141B27] border border-white/10 rounded-full p-0.5 text-[10px] shrink-0">
                        <button
                          type="button"
                          onClick={() => setWebViewMode('live')}
                          className={`px-2 py-0.5 rounded-full transition-colors ${
                            webViewMode === 'live'
                              ? 'bg-cyan-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {isCompactWin ? 'Live' : 'Live Chromium'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setWebViewMode('reader');
                            onRequestReaderSummary?.(
                              activeTab.id,
                              activeTab.url,
                              activeTab.siteMode,
                              activeTab.query
                            );
                          }}
                          className={`px-2 py-0.5 rounded-full transition-colors ${
                            webViewMode === 'reader'
                              ? 'bg-cyan-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {isCompactWin ? 'Reader' : 'AI Reader'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {isLiveChromiumMode ? (
                    <div
                      ref={chromiumViewportRef}
                      tabIndex={0}
                      style={{ cursor: viewportCursor }}
                      onPointerMove={handleViewportPointerMove}
                      onPointerDown={handleViewportPointerDown}
                      onPointerUp={handleViewportPointerUp}
                      onDoubleClick={handleViewportDoubleClick}
                      onWheel={handleViewportWheel}
                      onMouseLeave={() => {
                        setHoveredLinkUrl('');
                        setViewportCursor('default');
                      }}
                      onContextMenu={handleViewportContextMenu}
                      onKeyDown={handleViewportKeyDown}
                      onKeyUp={handleViewportKeyUp}
                      className="flex-1 min-h-0 relative bg-white outline-none select-none overflow-hidden flex items-center justify-center"
                    >
                      <textarea
                        ref={proxyInputRef}
                        aria-label="Chromium keyboard and IME input"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        onCompositionStart={handleProxyCompositionStart}
                        onCompositionEnd={handleProxyCompositionEnd}
                        onChange={handleProxyInput}
                        onPaste={handleProxyPaste}
                        onKeyDown={handleViewportKeyDown}
                        onKeyUp={handleViewportKeyUp}
                        className="absolute inset-0 w-full h-full opacity-0 resize-none pointer-events-none"
                      />

                      {liveYoutubeVideoId && (
                        <iframe
                          ref={ytLiveAudioRef}
                          key={`live-yt-audio-${liveYoutubeVideoId}`}
                          src={`https://www.youtube.com/embed/${liveYoutubeVideoId}?autoplay=1&enablejsapi=1&rel=0&playsinline=1&origin=${encodeURIComponent(
                            typeof window !== 'undefined' ? window.location.origin : ''
                          )}`}
                          onLoad={() => {
                            ytLiveAudioRef.current?.contentWindow?.postMessage(
                              JSON.stringify({ event: 'listening', id: liveYoutubeVideoId }),
                              '*'
                            );
                            if (ytAudioMuted) {
                              ytLiveAudioRef.current?.contentWindow?.postMessage(
                                JSON.stringify({ event: 'command', func: 'mute', args: [] }),
                                '*'
                              );
                            }
                          }}
                          title="YouTube Live Audio Sync"
                          allow="autoplay; encrypted-media"
                          className="w-px h-px opacity-0 pointer-events-none absolute -z-10"
                        />
                      )}

                      {activeFrame ? (
                        <img
                          src={activeFrame}
                          alt={activeTab.title || activeTab.url}
                          draggable={false}
                          className="w-full h-full object-fill pointer-events-none select-none"
                        />
                      ) : (
                        <div className="w-full h-full bg-[#0B1019] flex flex-col items-center justify-center gap-2 text-slate-300 text-xs">
                          <Loader2 className="w-6 h-6 text-cyan-400 animate-spin" />
                          <span>{wsError || `Loading ${activeTab.url} in Chromium...`}</span>
                        </div>
                      )}

                      {hoveredLinkUrl && (
                        <div className="absolute bottom-0 left-0 max-w-[75%] px-2.5 py-0.5 bg-[#151C28]/95 border-t border-r border-white/10 rounded-tr-md text-[11px] font-mono text-slate-300 truncate pointer-events-none z-20 shadow">
                          {hoveredLinkUrl}
                        </div>
                      )}

                      {activeTab.error && (
                        <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-rose-950/90 border border-rose-400/40 text-xs text-rose-200 shadow-lg">
                          {activeTab.error}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#101826] border border-white/[0.08] space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-100">{activeTab.title}</h3>
                          <div className="text-[11px] font-mono text-cyan-400 truncate max-w-md">
                            {activeTab.url}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAskMayaLivePage()}
                          className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[11px] font-medium text-cyan-200 flex items-center gap-1 shrink-0"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Ask {persona.name}</span>
                        </button>
                      </div>

                      {activeTab.loading ? (
                        <div className="flex items-center gap-2 text-xs text-cyan-300">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Extracting AI Reader view...</span>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {activeTab.webSummary ||
                            'Click Live Chromium above to browse and interact with this website directly.'}
                        </p>
                      )}

                      {activeTab.webLinks && activeTab.webLinks.length > 0 && (
                        <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                          <div className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                            Links ({activeTab.webLinks.length})
                          </div>
                          <div className="space-y-1.5">
                            {activeTab.webLinks
                              .filter((lnk) => isSafeHttpUrl(lnk.url))
                              .map((lnk, i) => (
                                <div
                                  key={`${lnk.url}-${i}`}
                                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#0A1019] border border-white/[0.06] hover:border-cyan-400/35"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setWebViewMode('live');
                                      onNavigate(lnk.url);
                                    }}
                                    className="text-left min-w-0 flex-1"
                                  >
                                    <div className="text-xs text-cyan-200 hover:underline truncate">
                                      {lnk.title}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate">{lnk.url}</div>
                                  </button>
                                  <a
                                    href={lnk.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open externally"
                                    className="p-1 text-slate-400 hover:text-white shrink-0"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* History / Downloads Side Drawer */}
            {activeDrawer !== 'none' && (
              <div
                className={`${
                  isNarrowWin
                    ? 'absolute inset-y-0 right-0 z-30 w-full max-w-[280px] shadow-2xl'
                    : 'w-72 sm:w-80 shrink-0'
                } bg-[#121926] border-l border-white/[0.08] flex flex-col`}
              >
                <div className="px-3 py-2.5 border-b border-white/[0.07] flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    {activeDrawer === 'history' ? (
                      <>
                        <History className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Browsing History</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Downloads</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveDrawer('none')}
                    className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {activeDrawer === 'history' ? (
                  <div className="flex-1 flex flex-col min-h-0 p-2.5 gap-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={historyFilter}
                        onChange={(e) => setHistoryFilter(e.target.value)}
                        placeholder="Search history..."
                        className="flex-1 bg-[#090F18] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
                      />
                      {historyEntries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setHistoryEntries([])}
                          title="Clear History"
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-1.5">
                      {filteredHistory.length === 0 ? (
                        <div className="text-xs text-slate-500 text-center py-8">
                          No matching history yet.
                        </div>
                      ) : (
                        filteredHistory.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setWebViewMode('live');
                              onNavigate(item.url);
                            }}
                            className="w-full p-2 rounded-lg bg-[#0A1019] hover:bg-[#162133] border border-white/[0.06] text-left"
                          >
                            <div className="text-xs text-slate-100 truncate">{item.title}</div>
                            <div className="text-[10px] text-cyan-400/80 truncate">{item.url}</div>
                            <div className="text-[9px] text-slate-500 mt-0.5">
                              {new Date(item.visitedAt).toLocaleTimeString()}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                    {downloads.length === 0 ? (
                      <div className="text-xs text-slate-500 text-center py-8">
                        Downloaded files appear here.
                      </div>
                    ) : (
                      downloads.map((dl) => (
                        <div
                          key={dl.id}
                          className="p-2.5 rounded-lg bg-[#0A1019] border border-white/[0.07] space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-slate-100 truncate">
                                {dl.filename}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {dl.state === 'completed'
                                  ? `Completed · ${formatBytes(dl.totalBytes)}`
                                  : dl.state === 'in_progress'
                                    ? 'Downloading...'
                                    : dl.error || dl.state}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await fetch(`/api/browser/downloads/${encodeURIComponent(dl.id)}`, {
                                  method: 'DELETE',
                                }).catch(() => undefined);
                                setDownloads((prev) => prev.filter((item) => item.id !== dl.id));
                              }}
                              title="Remove download"
                              className="p-1 text-slate-400 hover:text-rose-300"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                          {dl.state === 'completed' && (
                            <a
                              href={`/api/browser/downloads/${encodeURIComponent(dl.id)}`}
                              download={dl.filename}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-[11px] text-cyan-200 font-medium"
                            >
                              <Download className="w-3 h-3" />
                              <span>Save to Device</span>
                            </a>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Chrome Bottom Downloads Shelf */}
          {showDownloadShelf && downloads.length > 0 && (
            <div className="px-3 py-1.5 bg-[#141C29] border-t border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 overflow-x-auto min-w-0">
                {downloads.slice(0, 4).map((dl) => (
                  <div
                    key={dl.id}
                    className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#0B111C] border border-white/10 text-[11px] shrink-0"
                  >
                    {dl.state === 'in_progress' ? (
                      <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" />
                    ) : (
                      <Download className="w-3 h-3 text-emerald-400" />
                    )}
                    <span className="truncate max-w-[140px] text-slate-200">{dl.filename}</span>
                    {dl.state === 'completed' && (
                      <a
                        href={`/api/browser/downloads/${encodeURIComponent(dl.id)}`}
                        download={dl.filename}
                        className="text-cyan-300 hover:underline font-medium"
                      >
                        Save
                      </a>
                    )}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowDownloadShelf(false)}
                className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Chrome Right-Click Context Menu */}
          {contextMenu && (
            <div
              style={{
                left: `${Math.min(contextMenu.clientX, window.innerWidth - 220)}px`,
                top: `${Math.min(contextMenu.clientY, window.innerHeight - 280)}px`,
              }}
              className="fixed z-50 w-52 rounded-xl bg-[#111826]/98 border border-white/15 shadow-2xl py-1.5 text-xs text-slate-200 backdrop-blur-md"
            >
              {contextMenu.linkUrl && isSafeHttpUrl(contextMenu.linkUrl) && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const u = contextMenu.linkUrl!;
                      setContextMenu(null);
                      onNewTab(u);
                    }}
                    className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                  >
                    <Plus className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Open link in new tab</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(contextMenu.linkUrl!).catch(() => undefined);
                      setContextMenu(null);
                      showNotice('Copied link address');
                    }}
                    className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                    <span>Copy link address</span>
                  </button>
                </>
              )}

              {contextMenu.selectionText && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(contextMenu.selectionText!)
                        .catch(() => undefined);
                      setContextMenu(null);
                      showNotice('Copied selected text');
                    }}
                    className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                    <span>Copy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const q = contextMenu.selectionText!;
                      setContextMenu(null);
                      onNewTab(`https://www.bing.com/search?q=${encodeURIComponent(q)}`);
                    }}
                    className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                  >
                    <Search className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="truncate">Search "{contextMenu.selectionText.slice(0, 18)}"</span>
                  </button>
                </>
              )}

              {contextMenu.imageUrl && isSafeHttpUrl(contextMenu.imageUrl) && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const u = contextMenu.imageUrl!;
                      setContextMenu(null);
                      onNewTab(u);
                    }}
                    className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Open image in new tab</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const u = contextMenu.imageUrl!;
                      setContextMenu(null);
                      triggerDownloadUrl(u);
                    }}
                    className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Download image</span>
                  </button>
                </>
              )}

              {contextMenu.mediaUrl && isSafeHttpUrl(contextMenu.mediaUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    const u = contextMenu.mediaUrl!;
                    setContextMenu(null);
                    triggerDownloadUrl(u);
                  }}
                  className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Download media</span>
                </button>
              )}

              {contextMenu.isEditable && (
                <button
                  type="button"
                  onClick={async () => {
                    const txt = await navigator.clipboard?.readText().catch(() => '');
                    setContextMenu(null);
                    if (txt && activeTab?.id) {
                      sendBrowserWs({
                        type: 'key',
                        tabId: activeTab.id,
                        action: 'clipboard_paste',
                        text: txt,
                      });
                    }
                  }}
                  className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                >
                  <Clipboard className="w-3.5 h-3.5 text-slate-400" />
                  <span>Paste</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  if (activeTab?.id) {
                    sendBrowserWs({
                      type: 'key',
                      tabId: activeTab.id,
                      action: 'down',
                      key: 'a',
                      code: 'KeyA',
                      modifiers: 2,
                    });
                  }
                }}
                className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Select all</span>
              </button>

              {contextMenu.pageUrl && isSafeHttpUrl(contextMenu.pageUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(contextMenu.pageUrl!).catch(() => undefined);
                    setContextMenu(null);
                    showNotice('Copied page address');
                  }}
                  className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy page address</span>
                </button>
              )}

              <div className="border-t border-white/[0.06] my-1" />

              <button
                type="button"
                disabled={!canGoBack}
                onClick={() => {
                  setContextMenu(null);
                  handleEngineBack();
                }}
                className="w-full px-3 py-1.5 hover:bg-white/10 disabled:opacity-40 text-left flex items-center gap-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={() => {
                  setContextMenu(null);
                  handleEngineForward();
                }}
                className="w-full px-3 py-1.5 hover:bg-white/10 disabled:opacity-40 text-left flex items-center gap-2"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Forward</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  handleEngineReloadOrStop();
                }}
                className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload</span>
              </button>
              <button
                type="button"
                onClick={triggerPdfExport}
                className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2"
              >
                <FileDown className="w-3.5 h-3.5 text-cyan-300" />
                <span>Save Page as PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  void handleAskMayaLivePage();
                }}
                className="w-full px-3 py-1.5 hover:bg-white/10 text-left flex items-center gap-2 text-cyan-200"
              >
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                <span>Ask {persona.name} about page</span>
              </button>
            </div>
          )}

          {/* In-App JavaScript Dialog Modal (alert / confirm / prompt / beforeunload) */}
          {activeDialog && (
            <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="w-full max-w-sm rounded-xl bg-[#131C2B] border border-cyan-400/35 shadow-2xl p-4 space-y-3">
                <div className="text-xs font-semibold text-cyan-300 uppercase tracking-wider">
                  Page Notice ({activeDialog.dialogType})
                </div>
                <p className="text-xs text-slate-200 whitespace-pre-wrap break-words">
                  {activeDialog.message}
                </p>
                {activeDialog.dialogType === 'prompt' && (
                  <input
                    type="text"
                    value={dialogPromptInput}
                    onChange={(e) => setDialogPromptInput(e.target.value)}
                    autoFocus
                    className="w-full bg-[#090E17] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/50"
                  />
                )}
                <div className="flex items-center justify-end gap-2 pt-1">
                  {activeDialog.dialogType !== 'alert' && (
                    <button
                      type="button"
                      onClick={() => {
                        sendBrowserWs({
                          type: 'dialog_response',
                          dialogId: activeDialog.dialogId,
                          accept: false,
                        });
                        setActiveDialog(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-slate-200"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      sendBrowserWs({
                        type: 'dialog_response',
                        dialogId: activeDialog.dialogId,
                        accept: true,
                        promptText: dialogPromptInput,
                      });
                      setActiveDialog(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          )}

          {!maximized && <FloatingEdgeHandles onStartResize={startResize} />}
        </div>
      </div>
    </div>
  );
}
