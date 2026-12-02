import { useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Camera,
  Hand,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Pin,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { VisualDiagram, WindowState } from '../types/stonic';

interface VisualHubProps {
  assistantName: string;
  diagram: VisualDiagram | null;
  loading: boolean;
  cameraAwareness: boolean;
  windowState?: WindowState;
  onWindowStateChange?: (next: WindowState) => void;
  isDetached?: boolean;
  onDockWindow?: () => void;
  onHeaderPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onRequestVisual: (topic: string, category?: string) => void;
  onClearVisual: () => void;
  onToggleCamera: () => void;
  onAnalyzeGesture: () => void;
}

const VISUAL_MODES = ['Blueprint', 'Diagram', 'Physics', 'Architecture', 'Flowchart', 'Explain'];

const SAMPLE_PROMPTS = [
  { num: '01', text: 'Draw a SpaceX Starship blueprint' },
  { num: '02', text: 'Show how a black hole bends light' },
  { num: '03', text: 'Look inside a fusion reactor' },
  { num: '04', text: 'Plan a crewed mission to Mars' },
];

export function VisualHub({
  assistantName,
  diagram,
  loading,
  cameraAwareness,
  windowState,
  onWindowStateChange,
  isDetached = false,
  onDockWindow,
  onHeaderPointerDown,
  onRequestVisual,
  onClearVisual,
  onToggleCamera,
  onAnalyzeGesture,
}: VisualHubProps) {
  const [subTab, setSubTab] = useState<'visual' | 'gesture'>('visual');
  const [selectedMode, setSelectedMode] = useState('Explain');
  const [explainInput, setExplainInput] = useState('');
  const [internalWindowState, setInternalWindowState] = useState<WindowState>('normal');

  const currentWindowState = windowState ?? internalWindowState;
  const setWindowState = (next: WindowState) => {
    if (onWindowStateChange) onWindowStateChange(next);
    else setInternalWindowState(next);
  };
  const expanded = currentWindowState === 'maximized';
  const minimized = currentWindowState === 'minimized';

  const handleExplainSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!explainInput.trim() || loading) return;
    onRequestVisual(explainInput.trim(), selectedMode);
    setExplainInput('');
  };

  return (
    <section
      style={
        expanded || minimized
          ? undefined
          : {
              clipPath:
                'polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 12px)',
            }
      }
      className={`bg-[#070D14]/95 border border-cyan-500/20 flex flex-col overflow-hidden transition-all ${
        expanded
          ? 'fixed inset-6 z-40 rounded-xl shadow-2xl'
          : minimized
            ? 'rounded-xl shrink-0'
            : 'rounded-sm h-full min-h-0 flex-1'
      }`}
    >
      {/* Header Bar */}
      <div
        onPointerDown={onHeaderPointerDown}
        className={`flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.06] gap-2 ${
          onHeaderPointerDown ? 'cursor-grab active:cursor-grabbing select-none' : ''
        }`}
      >
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              loading ? 'bg-amber-400 animate-pulse' : 'bg-cyan-400'
            }`}
          />
          <span className="font-mono font-semibold tracking-wider text-slate-200 whitespace-nowrap">
            VISUAL HUB
          </span>
          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="text-slate-400 truncate hidden sm:inline">
            {loading ? 'Drawing...' : diagram ? diagram.title : 'Ready'}
          </span>
        </div>

        {/* Center Switcher: Visual Hub | Gesture */}
        {!minimized && (
          <div className="flex items-center bg-[#0A131C] border border-white/10 rounded-full p-0.5 text-[10px] shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('visual')}
              className={`px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors ${
                subTab === 'visual'
                  ? 'bg-cyan-500/15 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>Visual Hub</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('gesture')}
              className={`px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors ${
                subTab === 'gesture'
                  ? 'bg-cyan-500/15 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Hand className="w-3 h-3" />
              <span>Gesture</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {diagram && subTab === 'visual' && !minimized && (
            <button
              type="button"
              onClick={onClearVisual}
              title="Reset Visual Hub"
              className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          {isDetached && onDockWindow && (
            <button
              type="button"
              onClick={onDockWindow}
              title="Dock back into Workspace Grid"
              className="p-1 rounded-md text-cyan-300 hover:text-white hover:bg-cyan-500/15"
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setWindowState(minimized ? 'normal' : 'minimized')}
            title={minimized ? 'Restore Visual Hub' : 'Minimize Visual Hub'}
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/5"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setWindowState(expanded ? 'normal' : 'maximized')}
            title={expanded ? 'Restore size' : 'Maximize Visual Hub'}
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/5"
          >
            {expanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Body */}
      {!minimized && (
      <div className="flex-1 min-h-0 p-3 flex flex-col justify-between gap-2.5 overflow-y-auto">
        {subTab === 'visual' ? (
          loading ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2 py-8">
              <Sparkles className="w-6 h-6 text-cyan-400 animate-pulse" />
              <p className="text-xs font-mono text-cyan-200">
                Visualizing &amp; preparing detailed breakdown...
              </p>
            </div>
          ) : diagram ? (
            <div className="space-y-3">
              <div
                className="w-full bg-[#05090F] border border-cyan-500/20 rounded-xl p-2 flex items-center justify-center overflow-hidden [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-[210px]"
                dangerouslySetInnerHTML={{ __html: diagram.svgMarkup }}
              />
              <div>
                <div className="text-[10px] font-mono text-cyan-400">
                  {diagram.category || 'Visual Explain'} · {diagram.subtitle}
                </div>
                <h3 className="text-sm font-display font-semibold text-slate-100 mt-0.5">
                  {diagram.title}
                </h3>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                  {diagram.explanation}
                </p>
              </div>

              {diagram.steps && diagram.steps.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                  <div className="text-[10px] font-mono text-slate-400">
                    STEP-BY-STEP VISUAL EXPLANATION
                  </div>
                  {diagram.steps.map((step, idx) => (
                    <div key={idx} className="text-xs text-slate-300 flex gap-2">
                      <span className="font-mono text-cyan-400">0{idx + 1}</span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              )}

              {diagram.callouts.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-white/[0.06]">
                  {diagram.callouts.map((c, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded bg-[#0A131C] border border-white/[0.06] text-[11px] text-slate-300"
                    >
                      {c}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* Isometric 3-layer Hologram */}
                <div className="sm:col-span-5 flex items-center justify-center">
                  <svg
                    viewBox="0 0 240 210"
                    className="w-40 h-32"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <polygon
                      points="120,130 205,165 120,200 35,165"
                      stroke="#22D3EE"
                      strokeOpacity="0.28"
                      strokeDasharray="3 3"
                      fill="#0C1B26"
                      fillOpacity="0.35"
                    />
                    <ellipse
                      cx="120"
                      cy="165"
                      rx="32"
                      ry="14"
                      stroke="#22D3EE"
                      strokeOpacity="0.4"
                    />
                    <polygon
                      points="120,76 205,111 120,146 35,111"
                      stroke="#22D3EE"
                      strokeOpacity="0.45"
                      fill="#0E2230"
                      fillOpacity="0.45"
                    />
                    <polyline
                      points="65,114 95,104 115,118 145,100 175,112"
                      stroke="#38BDF8"
                      strokeWidth="1.5"
                    />
                    <polygon
                      points="120,22 205,57 120,92 35,57"
                      stroke="#38BDF8"
                      strokeOpacity="0.7"
                      fill="#10293B"
                      fillOpacity="0.55"
                    />
                    <path d="M98 62 L98 40 L108 36 L108 58 Z" fill="#22D3EE" fillOpacity="0.35" stroke="#67E8F9" strokeWidth="0.9" />
                    <path d="M116 68 L116 32 L126 28 L126 64 Z" fill="#22D3EE" fillOpacity="0.45" stroke="#67E8F9" strokeWidth="0.9" />
                    <path d="M134 60 L134 44 L144 40 L144 56 Z" fill="#22D3EE" fillOpacity="0.3" stroke="#67E8F9" strokeWidth="0.9" />
                  </svg>
                </div>

                {/* Right: Prompt list */}
                <div className="sm:col-span-7 space-y-2">
                  <div>
                    <h3 className="text-sm font-display font-semibold text-slate-100">
                      VISUAL INTELLIGENCE HUB
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Ask to explain anything. {assistantName} draws &amp; explains it in detail here.
                    </p>
                  </div>

                  <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                    {SAMPLE_PROMPTS.map((item) => (
                      <button
                        key={item.num}
                        type="button"
                        onClick={() => onRequestVisual(item.text, selectedMode)}
                        className="w-full py-1.5 flex items-center gap-2.5 text-left text-[11px] text-slate-300 hover:text-cyan-300 transition-colors cursor-pointer"
                      >
                        <span className="font-mono text-[10px] text-cyan-400/80">{item.num}</span>
                        <span className="truncate">{item.text}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Category Mode Chips (from new screenshot) */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {VISUAL_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSelectedMode(mode)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                      selectedMode === mode
                        ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                        : 'bg-white/[0.02] border-white/[0.07] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          )
        ) : (
          /* Gesture Vision Tab */
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-6 aspect-video rounded-xl overflow-hidden bg-[#05090F] border border-white/10 flex items-center justify-center">
              {cameraAwareness ? (
                <div className="text-center px-3 space-y-2">
                  <Camera className="w-6 h-6 text-emerald-400 mx-auto animate-pulse" />
                  <p className="text-[11px] text-emerald-300 font-mono">
                    Webcam Active (Top-Left Feed)
                  </p>
                  <button
                    type="button"
                    onClick={onToggleCamera}
                    className="px-3 py-1 rounded bg-white/10 hover:bg-rose-500/20 text-slate-200 text-[11px]"
                  >
                    Turn Off Camera
                  </button>
                </div>
              ) : (
                <div className="text-center px-3 space-y-2">
                  <Camera className="w-6 h-6 text-slate-600 mx-auto" />
                  <p className="text-[11px] text-slate-400">
                    Turn on camera to read gestures.
                  </p>
                  <button
                    type="button"
                    onClick={onToggleCamera}
                    className="px-3 py-1 rounded bg-cyan-500 text-slate-950 text-[11px] font-semibold"
                  >
                    Turn On Camera
                  </button>
                </div>
              )}
            </div>

            <div className="sm:col-span-6 space-y-2">
              <h3 className="text-sm font-display font-semibold text-slate-100">
                Gesture Vision
              </h3>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Hold an object, sketch, or hand sign to your webcam for instant visual understanding.
              </p>
              <button
                type="button"
                disabled={!cameraAwareness}
                onClick={onAnalyzeGesture}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold"
              >
                Read My Gesture Now
              </button>
            </div>
          </div>
        )}

        {/* Quick Visual Explain Input Bar */}
        {subTab === 'visual' && (
          <form onSubmit={handleExplainSubmit} className="flex gap-2 pt-2 border-t border-white/[0.06]">
            <input
              type="text"
              value={explainInput}
              onChange={(e) => setExplainInput(e.target.value)}
              placeholder={`Ask to explain anything visually (${selectedMode})...`}
              className="flex-1 bg-[#05090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
            />
            <button
              type="submit"
              disabled={loading || !explainInput.trim()}
              className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold shrink-0"
            >
              Explain
            </button>
          </form>
        )}
      </div>
      )}
    </section>
  );
}
