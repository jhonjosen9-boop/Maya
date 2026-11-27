import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Camera,
  CameraOff,
  ExternalLink,
  Globe,
  Home,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Monitor,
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
  Tv,
  X,
} from 'lucide-react';
import { BrowserSiteMode, BrowserTab, CompanionState, PersonaProfile, QuickMessageDraft } from '../types/stonic';

interface NovaBrowserProps {
  isOpen: boolean;
  tabs: BrowserTab[];
  activeTabId: string;
  commandTrigger?: { action: string; ts: number } | null;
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
  onSearchYouTube: (query: string) => void;
  onSelectYouTubeVideo: (videoId: string, title?: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onQueueWhatsApp: (recipient: string, body: string) => void;
  onSendToPc: (url: string) => void;
  onAskNovaAboutPage: (prompt: string) => void;
}

const BOOKMARKS: Array<{ id: BrowserSiteMode; label: string; url: string }> = [
  { id: 'youtube', label: 'YouTube', url: 'https://www.youtube.com' },
  { id: 'facebook', label: 'Facebook', url: 'https://www.facebook.com' },
  { id: 'whatsapp', label: 'WhatsApp', url: 'https://web.whatsapp.com' },
  { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com' },
  { id: 'spotify', label: 'Spotify', url: 'https://open.spotify.com' },
  { id: 'web', label: 'Google', url: 'https://www.google.com' },
];

export function NovaBrowser({
  isOpen,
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
  const [ytSearchInput, setYtSearchInput] = useState(activeTab?.query || '');
  const [siteSearchInput, setSiteSearchInput] = useState(activeTab?.query || '');
  const [waRecipient, setWaRecipient] = useState('');
  const [waBody, setWaBody] = useState('');
  const [isPaused, setIsPaused] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [failedVideoIds, setFailedVideoIds] = useState<Record<string, boolean>>({});
  const [ytFallbackNote, setYtFallbackNote] = useState<string | null>(null);
  const [webViewMode, setWebViewMode] = useState<'live' | 'reader'>('live');
  const [maximized, setMaximized] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [visible, setVisible] = useState(false);
  const [draggedTabIdx, setDraggedTabIdx] = useState<number | null>(null);
  const [dragOverTabIdx, setDragOverTabIdx] = useState<number | null>(null);

  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const draggedTabIdxRef = useRef<number | null>(null);
  const dragStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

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
    if (activeTab) {
      setAddressInput(activeTab.url || 'nova://home');
      setYtSearchInput(activeTab.query || '');
      setSiteSearchInput(activeTab.query || '');
      setIsPaused(false);
      setYtFallbackNote(null);
      if (
        activeTab.siteMode === 'facebook' ||
        activeTab.siteMode === 'instagram' ||
        activeTab.siteMode === 'spotify' ||
        activeTab.proxySupported === false
      ) {
        setWebViewMode('reader');
      } else {
        setWebViewMode('live');
      }
    }
  }, [activeTab?.id, activeTab?.url, activeTab?.query, activeTab?.siteMode, activeTab?.proxySupported, activeTab]);

  // Listen for sandboxed web-proxy navigation events & YouTube IFrame embed errors
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (data && typeof data === 'object' && data.type === 'nova_proxy_navigate') {
        const nextUrl = String(data.url || '').trim();
        if (/^https?:\/\//i.test(nextUrl)) {
          onNavigate(nextUrl);
        }
        return;
      }

      if (
        typeof ev.origin === 'string' &&
        (ev.origin.includes('youtube.com') || ev.origin.includes('youtube-nocookie.com'))
      ) {
        try {
          const parsed = typeof data === 'string' ? JSON.parse(data) : data;
          const isError =
            parsed?.event === 'onError' ||
            (parsed?.event === 'infoDelivery' && typeof parsed?.info?.errorCode === 'number');
          if (isError && activeTab?.siteMode === 'youtube' && activeTab.activeVideoId) {
            const badId = activeTab.activeVideoId;
            setFailedVideoIds((prev) => ({ ...prev, [badId]: true }));
            const candidates = activeTab.youtubeResults || [];
            const nextPlayable = candidates.find(
              (v) => v.videoId !== badId && !failedVideoIds[v.videoId] && v.embeddable !== false
            ) || candidates.find((v) => v.videoId !== badId && !failedVideoIds[v.videoId]);
            if (nextPlayable) {
              setYtFallbackNote(`Owner disabled embedding on previous track — switched to "${nextPlayable.title}".`);
              onSelectYouTubeVideo(nextPlayable.videoId, nextPlayable.title);
            } else {
              setYtFallbackNote('Video owner disabled external embeds — click "Watch in Real Browser" to play on YouTube.');
            }
          }
        } catch {
          // ignore non-JSON YouTube telemetry
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTab?.siteMode, activeTab?.activeVideoId, activeTab?.youtubeResults, failedVideoIds, onNavigate, onSelectYouTubeVideo]);

  // Execute voice/tool triggered playback & scroll controls inside floating Browser popup
  useEffect(() => {
    if (!commandTrigger) return;
    const act = commandTrigger.action;
    if (act === 'scroll_down' && scrollBodyRef.current) {
      scrollBodyRef.current.scrollBy({ top: 320, behavior: 'smooth' });
    } else if (act === 'scroll_up' && scrollBodyRef.current) {
      scrollBodyRef.current.scrollBy({ top: -320, behavior: 'smooth' });
    } else if (act === 'pause_media' && ytIframeRef.current?.contentWindow) {
      ytIframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
        '*'
      );
      setIsPaused(true);
    } else if (act === 'resume_media' && ytIframeRef.current?.contentWindow) {
      ytIframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
        '*'
      );
      setIsPaused(false);
    } else if (act === 'next_track' && activeTab?.youtubeResults?.length) {
      const idx = activeTab.youtubeResults.findIndex((v) => v.videoId === activeTab.activeVideoId);
      const next = activeTab.youtubeResults[(idx + 1) % activeTab.youtubeResults.length];
      if (next) onSelectYouTubeVideo(next.videoId, next.title);
    }
  }, [commandTrigger, activeTab?.youtubeResults, activeTab?.activeVideoId, onSelectYouTubeVideo]);

  useEffect(() => {
    const onMove = (ev: globalThis.PointerEvent) => {
      if (!dragStateRef.current) return;
      const dx = ev.clientX - dragStateRef.current.startX;
      const dy = ev.clientY - dragStateRef.current.startY;
      setDragOffset({
        x: dragStateRef.current.origX + dx,
        y: dragStateRef.current.origY + dy,
      });
    };
    const onUp = () => {
      dragStateRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (!shouldRender || !activeTab) return null;

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (maximized) return;
    if ((e.target as HTMLElement).closest('button, input, a, [data-tab-item="true"]')) return;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: dragOffset.x,
      origY: dragOffset.y,
    };
  };

  const handleAddressSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!addressInput.trim()) return;
    onNavigate(addressInput.trim());
  };

  const handleYouTubeSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!ytSearchInput.trim()) return;
    onSearchYouTube(ytSearchInput.trim());
  };

  const handleSiteSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!siteSearchInput.trim()) return;
    onNavigate(activeTab.url || activeTab.siteMode, siteSearchInput.trim());
  };

  const togglePlayPause = () => {
    if (!ytIframeRef.current?.contentWindow) return;
    const func = isPaused ? 'playVideo' : 'pauseVideo';
    ytIframeRef.current.contentWindow.postMessage(
      JSON.stringify({ event: 'command', func, args: [] }),
      '*'
    );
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

  const activeVideo =
    activeTab.youtubeResults?.find((v) => v.videoId === activeTab.activeVideoId) ||
    activeTab.youtubeResults?.[0];

  const externalLaunchUrl =
    activeTab.siteMode === 'youtube' && activeTab.activeVideoId
      ? `https://www.youtube.com/watch?v=${activeVideo?.videoId || activeTab.activeVideoId}`
      : activeTab.url.startsWith('http')
        ? activeTab.url
        : 'https://www.google.com';

  return (
    <div
      className={`fixed inset-0 z-50 pointer-events-none flex items-center justify-center p-3 pt-14 sm:p-6 sm:pt-16 transition-opacity duration-300 ease-out ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Subtle sci-fi atmospheric backdrop during open */}
      <div
        className={`fixed inset-0 bg-[#02070F]/45 backdrop-blur-[2px] transition-opacity duration-300 pointer-events-none ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Outer transition wrapper (slide-in on open, subtle scale/fade-out on close) */}
      <div
        className={`relative transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          maximized ? 'w-full h-full' : ''
        } ${
          visible
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 translate-y-5 scale-[0.97]'
        }`}
      >
        {/* Draggable Desktop Browser Frame */}
        <div
          className={`${
            isOpen ? 'pointer-events-auto' : 'pointer-events-none'
          } bg-[#0D131E] border rounded-xl flex flex-col overflow-hidden transition-[width,height,border-color,box-shadow] duration-200 ${
            visible
              ? 'border-cyan-400/35 shadow-[0_28px_80px_rgba(0,0,0,0.85),0_0_32px_rgba(34,211,238,0.12)]'
              : 'border-[#2D3A4F] shadow-[0_20px_50px_rgba(0,0,0,0.75)]'
          } ${
            maximized
              ? 'w-full h-full'
              : 'w-[min(94vw,880px)] h-[min(84vh,640px)]'
          }`}
          style={
            maximized
              ? undefined
              : { transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)` }
          }
        >
          {/* 1. Chrome-Style Titlebar & Tab Strip (Draggable) */}
          <div
            onPointerDown={startDrag}
            className="flex items-center justify-between gap-2 px-2.5 pt-2 bg-[#141A24] border-b border-white/[0.07] select-none cursor-grab active:cursor-grabbing"
          >
          {/* Tabs on left (Drag & Drop Reorderable) */}
          <div className="flex items-center gap-1 overflow-x-auto min-w-0 flex-1">
            {tabs.map((tab, idx) => {
              const isActive = tab.id === activeTab.id;
              const isBeingDragged = draggedTabIdx === idx;
              const isDropTarget = dragOverTabIdx === idx && draggedTabIdx !== null && draggedTabIdx !== idx;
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
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-t-lg text-xs cursor-grab active:cursor-grabbing transition-all shrink-0 max-w-[190px] ${
                    isActive
                      ? 'bg-[#1D2533] text-slate-100 border-t border-x border-white/10'
                      : 'bg-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                  } ${isBeingDragged ? 'opacity-45 scale-[0.97]' : ''} ${
                    isDropTarget ? 'border-l-2 border-l-cyan-400 bg-cyan-500/15 pl-2.5' : ''
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 shrink-0 text-cyan-400 pointer-events-none" />
                  <span className="truncate font-medium pointer-events-none">{tab.title || 'New Tab'}</span>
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
              title="New Tab"
              className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/[0.08] shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Right: Live AI Voice Pill + Window Controls (- □ ✕) */}
          <div className="flex items-center gap-1.5 pb-1 shrink-0">
            <div className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0C121B] border border-cyan-500/25">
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
                className={`p-1 rounded-full ${
                  micMuted ? 'text-rose-400' : 'text-emerald-300'
                }`}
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

            <button
              type="button"
              onClick={onCloseBrowser}
              title="Minimize / Hide Browser"
              className="p-1.5 rounded hover:bg-white/10 text-slate-300 hover:text-white"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              title={maximized ? 'Restore Window' : 'Maximize Window'}
              className="p-1.5 rounded hover:bg-white/10 text-slate-300 hover:text-white"
            >
              {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Square className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onCloseBrowser}
              title="Close Browser Window"
              className="p-1.5 rounded hover:bg-rose-500/80 text-slate-300 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 2. Chrome Address & Navigation Toolbar */}
        <div className="px-3 py-2 bg-[#1D2533] border-b border-white/[0.07] flex items-center gap-2">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={onBack}
              disabled={activeTab.historyIndex <= 0}
              title="Back"
              className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-30 text-slate-200"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onForward}
              disabled={activeTab.historyIndex >= activeTab.history.length - 1}
              title="Forward"
              className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-30 text-slate-200"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onReload}
              title="Reload"
              className="p-1.5 rounded-full hover:bg-white/10 text-slate-200"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${activeTab.loading ? 'animate-spin text-cyan-300' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('nova://home')}
              title="Browser Start Page"
              className="p-1.5 rounded-full hover:bg-white/10 text-slate-200"
            >
              <Home className="w-3.5 h-3.5" />
            </button>
          </div>

          <form onSubmit={handleAddressSubmit} className="flex-1 min-w-0">
            <div className="flex items-center gap-2 bg-[#101622] border border-white/[0.08] rounded-full px-3.5 py-1.5 focus-within:border-cyan-400/50">
              <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="Search web or enter URL (youtube.com, facebook.com, web.whatsapp.com)..."
                className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none min-w-0"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <Star className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            </div>
          </form>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSendToPc(externalLaunchUrl)}
              title="Open in paired Windows PC browser"
              className="px-2 py-1.5 rounded-full bg-white/[0.05] hover:bg-emerald-500/20 text-[11px] font-mono text-slate-200 flex items-center gap-1"
            >
              <Monitor className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden md:inline">PC</span>
            </button>
            <a
              href={externalLaunchUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open externally in new tab"
              className="p-1.5 rounded-full hover:bg-white/10 text-slate-300"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* 3. Scrollable Content Area */}
        <div ref={scrollBodyRef} className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#0B1019]">
          {activeTab.loading && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-cyan-500/10 border border-cyan-500/25 text-xs text-cyan-200">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading {activeTab.title || activeTab.url}...</span>
            </div>
          )}

          {activeTab.error && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              {activeTab.error}
            </div>
          )}

          {/* HOME LAUNCHPAD */}
          {activeTab.siteMode === 'home' && (
            <div className="space-y-4">
              <div className="p-5 rounded-xl bg-[#101826] border border-white/[0.08]">
                <div className="text-sm font-display font-semibold text-slate-100">
                  {persona.name} Personal Browser
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Search &amp; play YouTube music, open Facebook, send WhatsApp messages, or browse the web directly inside this window.
                </p>
                <form onSubmit={handleYouTubeSubmit} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={ytSearchInput}
                    onChange={(e) => setYtSearchInput(e.target.value)}
                    placeholder="Search any song or video on YouTube..."
                    className="flex-1 bg-[#070B12] border border-white/10 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Play YouTube</span>
                  </button>
                </form>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {BOOKMARKS.map((bm) => (
                  <button
                    key={bm.label}
                    type="button"
                    onClick={() => onNavigate(bm.url)}
                    className="p-3 rounded-xl bg-[#101826] hover:bg-[#162133] border border-white/[0.07] hover:border-cyan-400/35 text-left transition-colors"
                  >
                    <div className="text-xs font-semibold text-slate-100">{bm.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {bm.url.replace('https://', '')}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* YOUTUBE ENGINE */}
          {activeTab.siteMode === 'youtube' && (
            <div className="space-y-3">
              <form onSubmit={handleYouTubeSubmit} className="flex gap-2">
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

              {ytFallbackNote && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-200">
                  <span>{ytFallbackNote}</span>
                  <a
                    href={externalLaunchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-semibold whitespace-nowrap"
                  >
                    Watch in Real Browser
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
                        title="Open this video in Chrome / Firefox"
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
                      Search above or ask {persona.name} to play any song or video on YouTube.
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

          {/* WHATSAPP COMPANION ENGINE */}
          {activeTab.siteMode === 'whatsapp' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-[#0D1815] border border-emerald-500/25 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-emerald-300">WhatsApp Web Console</div>
                    <div className="text-[11px] text-slate-400">
                      Compose &amp; launch WhatsApp chats directly or relay to paired devices.
                    </div>
                  </div>
                  <a
                    href="https://web.whatsapp.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open web.whatsapp.com</span>
                  </a>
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

          {/* FACEBOOK / INSTAGRAM / SPOTIFY / LIVE WEB BROWSER ENGINE */}
          {(activeTab.siteMode === 'facebook' ||
            activeTab.siteMode === 'instagram' ||
            activeTab.siteMode === 'spotify' ||
            activeTab.siteMode === 'web') && (
            <div className="space-y-3 h-full flex flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <form onSubmit={handleSiteSearchSubmit} className="flex-1 min-w-[200px] flex gap-2">
                  <input
                    type="text"
                    value={siteSearchInput}
                    onChange={(e) => setSiteSearchInput(e.target.value)}
                    placeholder={
                      activeTab.siteMode === 'facebook'
                        ? 'Search Facebook pages, videos, or posts...'
                        : activeTab.siteMode === 'instagram'
                          ? 'Search Instagram accounts or reels...'
                          : 'Search Google, Wikipedia, or enter query...'
                    }
                    className="flex-1 bg-[#141B27] border border-white/10 rounded-full px-3.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
                  />
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-full bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/35 text-xs font-medium text-cyan-200 whitespace-nowrap shrink-0"
                  >
                    Browse
                  </button>
                </form>

                {/* Chrome / Firefox Mode Toggle: Live Web vs AI Reader + Real Browser Launch */}
                <div className="flex items-center gap-1 bg-[#141B27] border border-white/10 rounded-full p-0.5 text-[11px] shrink-0">
                  <button
                    type="button"
                    onClick={() => setWebViewMode('live')}
                    className={`px-2.5 py-1 rounded-full transition-colors ${
                      webViewMode === 'live'
                        ? 'bg-cyan-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Live Browser
                  </button>
                  <button
                    type="button"
                    onClick={() => setWebViewMode('reader')}
                    className={`px-2.5 py-1 rounded-full transition-colors ${
                      webViewMode === 'reader'
                        ? 'bg-cyan-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    AI Reader
                  </button>
                </div>

                <a
                  href={externalLaunchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Real Browser</span>
                </a>
              </div>

              {activeTab.siteMode === 'facebook' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: 'Feed', url: 'https://www.facebook.com' },
                    { label: 'Watch / Reels', url: 'https://www.facebook.com/watch' },
                    { label: 'Marketplace', url: 'https://www.facebook.com/marketplace' },
                    { label: 'Groups', url: 'https://www.facebook.com/groups' },
                  ].map((fb) => (
                    <button
                      key={fb.label}
                      type="button"
                      onClick={() => onNavigate(fb.url, `Facebook ${fb.label}`)}
                      className="px-2.5 py-1 rounded-md bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/30 text-[11px] font-mono text-sky-200"
                    >
                      {fb.label}
                    </button>
                  ))}
                </div>
              )}

              {webViewMode === 'live' && activeTab.url.startsWith('http') ? (
                <div className="flex-1 min-h-[380px] rounded-xl overflow-hidden border border-cyan-500/25 bg-white">
                  <iframe
                    key={activeTab.url}
                    src={`/api/browser/proxy?url=${encodeURIComponent(activeTab.url)}`}
                    sandbox="allow-scripts allow-forms allow-popups"
                    title={activeTab.title || activeTab.url}
                    className="w-full h-full min-h-[380px] border-0"
                  />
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
                      onClick={() =>
                        onAskNovaAboutPage(
                          `Summarize this page (${activeTab.title} - ${activeTab.url}): ${activeTab.webSummary || ''}`
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[11px] font-medium text-cyan-200 flex items-center gap-1 shrink-0"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Ask {persona.name}</span>
                    </button>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {activeTab.webSummary ||
                      'Switch to Live Browser above or click Open Real Browser to use this site with your Chrome/Firefox logins.'}
                  </p>

                {activeTab.webLinks && activeTab.webLinks.length > 0 && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                    <div className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                      Links ({activeTab.webLinks.length})
                    </div>
                    <div className="space-y-1.5">
                      {activeTab.webLinks.map((lnk, i) => (
                        <div
                          key={`${lnk.url}-${i}`}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#0A1019] border border-white/[0.06] hover:border-cyan-400/35"
                        >
                          <button
                            type="button"
                            onClick={() => onNavigate(lnk.url)}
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
      </div>
    </div>
  </div>
  );
}
