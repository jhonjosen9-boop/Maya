import { useEffect, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  ArrowUpRight,
  Brain,
  Camera,
  CameraOff,
  Check,
  Compass,
  Eye,
  Globe,
  Maximize2,
  Minimize2,
  Minus,
  Pin,
  Play,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { DailyPick, WindowState, WorldHeadline } from '../types/stonic';
import { DottedGlobe } from './DottedGlobe';

interface YourWorldPanelProps {
  dailyPicks: DailyPick[];
  headlines: WorldHeadline[];
  globalPulse: string;
  loadingWorld: boolean;
  mediaQuery: string | null;
  autoLearnFromWorld: boolean;
  cameraAwareness: boolean;
  cameraVideoRef: RefObject<HTMLVideoElement | null>;
  windowState?: WindowState;
  onWindowStateChange?: (next: WindowState) => void;
  isDetached?: boolean;
  onDockWindow?: () => void;
  onHeaderPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onToggleCamera: () => void;
  onObserveCamera: () => void;
  onToggleAutoLearn: () => void;
  onRefreshWorld: () => void;
  onOpenMemory: () => void;
  onOpenMediaSkill: () => void;
  onTalkAbout: (topic: string) => void;
  onLearnItem: (headlineId: string, fact: string) => void;
}

export function YourWorldPanel({
  dailyPicks,
  headlines,
  globalPulse,
  loadingWorld,
  mediaQuery,
  autoLearnFromWorld,
  cameraAwareness,
  cameraVideoRef,
  windowState,
  onWindowStateChange,
  isDetached = false,
  onDockWindow,
  onHeaderPointerDown,
  onToggleCamera,
  onObserveCamera,
  onToggleAutoLearn,
  onRefreshWorld,
  onOpenMemory,
  onOpenMediaSkill,
  onTalkAbout,
  onLearnItem,
}: YourWorldPanelProps) {
  const [now, setNow] = useState(() => new Date());
  const [categoryFilter, setCategoryFilter] = useState<'All' | WorldHeadline['category']>('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [internalWindowState, setInternalWindowState] = useState<WindowState>('normal');

  const currentWindowState = windowState ?? internalWindowState;
  const setWindowState = (next: WindowState) => {
    if (onWindowStateChange) onWindowStateChange(next);
    else setInternalWindowState(next);
  };
  const expanded = currentWindowState === 'maximized';
  const minimized = currentWindowState === 'minimized';

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);

  const filteredHeadlines =
    categoryFilter === 'All'
      ? headlines
      : headlines.filter((h) => h.category === categoryFilter);

  const localTimeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const utcTimeStr = now.toUTCString().slice(17, 22);
  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <section
      className={`bg-[#070D14]/95 border border-cyan-500/20 rounded-xl p-3 flex flex-col gap-2.5 transition-all ${
        expanded
          ? 'fixed inset-4 sm:inset-6 z-40 shadow-2xl overflow-y-auto'
          : minimized
            ? 'shrink-0 overflow-hidden'
            : 'h-full min-h-0 overflow-y-auto'
      }`}
      style={
        expanded || minimized
          ? undefined
          : {
              clipPath:
                'polygon(12px 0, calc(100% - 12px) 0, 100% 12px, 100% calc(100% - 12px), calc(100% - 12px) 100%, 12px 100%, 0 calc(100% - 12px), 0 12px)',
            }
      }
    >
      {/* Live Webcam Feed Positioned Top Above YOUR WORLD */}
      {cameraAwareness && (
        <div className="relative rounded-lg overflow-hidden border border-emerald-400/40 bg-black shrink-0">
          <video
            ref={cameraVideoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-24 object-cover scale-x-[-1]"
          />
          <div className="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/75 border border-emerald-400/30 text-[9px] font-mono text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>WEBCAM</span>
          </div>
          <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
            <button
              type="button"
              onClick={onObserveCamera}
              title="Analyze Webcam Frame"
              className="px-1.5 py-0.5 rounded bg-black/80 hover:bg-cyan-500/30 border border-cyan-400/40 text-[9px] font-mono text-cyan-200 flex items-center gap-1"
            >
              <Eye className="w-2.5 h-2.5" />
              <span>See</span>
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              title="Turn Webcam Off"
              className="p-1 rounded bg-black/80 hover:bg-rose-500/30 border border-white/15 text-rose-300"
            >
              <CameraOff className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>
      )}

      {/* Top Header + Dotted Globe */}
      <div className="space-y-1.5">
        <div
          onPointerDown={onHeaderPointerDown}
          className={`flex items-center justify-between text-[11px] font-mono ${
            onHeaderPointerDown ? 'cursor-grab active:cursor-grabbing select-none' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 text-cyan-300 tracking-wider font-semibold">
            <span>YOUR WORLD</span>
          </div>
          <div className="flex items-center gap-1 text-slate-400">
            <button
              type="button"
              onClick={onToggleCamera}
              title={cameraAwareness ? 'Turn Webcam Off' : 'Turn Webcam On'}
              className={`p-1 rounded hover:bg-white/5 ${
                cameraAwareness ? 'text-emerald-400' : 'hover:text-cyan-300'
              }`}
            >
              {cameraAwareness ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              disabled={loadingWorld}
              onClick={onRefreshWorld}
              title="Refresh live world details"
              className="p-1 rounded hover:bg-white/5 hover:text-cyan-300"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingWorld ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onOpenMemory}
              title="Open AI Learned Memory"
              className="p-1 rounded hover:bg-white/5 hover:text-cyan-300"
            >
              <Compass className="w-3.5 h-3.5" />
            </button>
            {isDetached && onDockWindow && (
              <button
                type="button"
                onClick={onDockWindow}
                title="Dock back into Workspace Grid"
                className="p-1 rounded text-cyan-300 hover:text-white hover:bg-cyan-500/15"
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setWindowState(minimized ? 'normal' : 'minimized')}
              title={minimized ? 'Restore Your World' : 'Minimize Your World'}
              className="p-1 rounded hover:bg-white/5 hover:text-white"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setWindowState(expanded ? 'normal' : 'maximized')}
              title={expanded ? 'Restore Panel' : 'Maximize Your World'}
              className="p-1 rounded hover:bg-white/5 hover:text-white"
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {!minimized && (
          <>
            <DottedGlobe />

            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 tabular-nums">
              <span>{formattedDate}</span>
              <span>{localTimeStr} · UTC {utcTimeStr}</span>
            </div>
          </>
        )}
      </div>

      {!minimized && (
      <>
      {/* Three things for you today (primary above-the-fold list like Screenshot 1) */}
      <div className="space-y-2">
        <div>
          <div className="text-xs font-display font-semibold text-slate-100">
            Three things for you today
          </div>
          <div className="text-[10px] text-slate-400">
            Picked from your memories, found on the web today.
          </div>
        </div>

        <div className="space-y-2">
          {dailyPicks.slice(0, 3).map((pick) => (
            <button
              key={pick.id}
              type="button"
              onClick={() => onTalkAbout(`${pick.title} — ${pick.summary}`)}
              className="w-full text-left p-2.5 rounded-lg bg-[#0A131C]/90 hover:bg-[#0F1B27] border border-white/[0.08] hover:border-cyan-500/35 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-100 leading-snug">
                  {pick.title}
                </span>
                <ArrowUpRight className="w-3 h-3 text-slate-500 shrink-0" />
              </div>
              <p className="mt-1 text-[11px] text-slate-400 line-clamp-3 leading-relaxed">
                {pick.summary}
              </p>
            </button>
          ))}
        </div>
        <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
          <Globe className="w-3 h-3 text-cyan-500/70" />
          <span>Tap one to talk about it</span>
        </div>
      </div>

      {/* Live Global Pulse & Headlines (scrollable underneath) */}
      <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-cyan-300">
            LIVE WORLD DETAILS
          </span>
          <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-300">
            <Brain className="w-3 h-3 text-cyan-400" />
            <span>Auto-Learn</span>
            <input
              type="checkbox"
              checked={autoLearnFromWorld}
              onChange={onToggleAutoLearn}
              className="w-3 h-3 accent-cyan-400"
            />
          </label>
        </div>

        {globalPulse && (
          <p className="text-[11px] text-slate-300 leading-relaxed bg-[#0A121C] border border-white/[0.06] rounded-lg p-2.5">
            {globalPulse}
          </p>
        )}

        <div className="flex flex-wrap gap-1">
          {(['All', 'World', 'Tech & AI', 'Economy', 'Science'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors ${
                categoryFilter === cat
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/30'
                  : 'bg-white/[0.03] text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {loadingWorld && headlines.length === 0 ? (
            [0, 1].map((i) => (
              <div
                key={i}
                className="p-2.5 rounded-lg bg-[#0A131C] border border-white/[0.06] animate-pulse space-y-1.5"
              >
                <div className="h-2.5 w-24 bg-white/10 rounded" />
                <div className="h-2.5 w-full bg-white/5 rounded" />
              </div>
            ))
          ) : (
            filteredHeadlines.map((hl) => {
              const isOpen = expandedId === hl.id;
              return (
                <div
                  key={hl.id}
                  className="p-2.5 rounded-lg bg-[#0A131C]/90 border border-white/[0.07] hover:border-cyan-500/30 transition-colors space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : hl.id)}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="text-[10px] font-mono text-cyan-400">
                        {hl.category} · {hl.timeAgo}
                      </div>
                      <h4 className="text-xs font-display font-semibold text-slate-100 leading-snug mt-0.5">
                        {hl.title}
                      </h4>
                    </button>
                    {hl.url && (
                      <a
                        href={hl.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open source"
                        className="text-slate-500 hover:text-cyan-300 shrink-0"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  <p
                    className={`text-[11px] text-slate-400 leading-relaxed ${
                      isOpen ? '' : 'line-clamp-2'
                    }`}
                  >
                    {hl.summary}
                  </p>

                  <div className="flex items-center justify-between pt-1 border-t border-white/[0.05] text-[10px]">
                    <button
                      type="button"
                      onClick={() => onTalkAbout(`${hl.title}: ${hl.summary}`)}
                      className="text-cyan-400 hover:text-cyan-300 font-medium"
                    >
                      Discuss
                    </button>

                    <button
                      type="button"
                      disabled={hl.learned}
                      onClick={() => onLearnItem(hl.id, `[${hl.category}] ${hl.title} — ${hl.summary}`)}
                      className={`inline-flex items-center gap-1 font-mono ${
                        hl.learned
                          ? 'text-emerald-400'
                          : 'text-slate-300 hover:text-emerald-300'
                      }`}
                    >
                      {hl.learned ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Learned</span>
                        </>
                      ) : (
                        <>
                          <Brain className="w-3 h-3" />
                          <span>Teach AI</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Media Link Compact Strip */}
      <button
        type="button"
        onClick={onOpenMediaSkill}
        className="w-full py-2 px-3 rounded-lg bg-[#0A121C] border border-white/[0.07] hover:border-cyan-500/30 flex items-center justify-between text-[11px] transition-colors shrink-0"
      >
        <span className="flex items-center gap-1.5 font-mono text-slate-300 truncate">
          <Radio className="w-3 h-3 text-cyan-400 shrink-0" />
          <span className="truncate">{mediaQuery ? `Playing: ${mediaQuery}` : 'MEDIA LINK · Ready'}</span>
        </span>
        <Play className="w-3 h-3 text-cyan-400 shrink-0" />
      </button>
      </>
      )}
    </section>
  );
}
