import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Pin,
} from 'lucide-react';
import { SubAgentTask, WindowState } from '../types/stonic';

interface SubAgentsPanelProps {
  tasks: SubAgentTask[];
  windowState?: WindowState;
  onWindowStateChange?: (next: WindowState) => void;
  isDetached?: boolean;
  onDockWindow?: () => void;
  onHeaderPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
}

export function SubAgentsPanel({
  tasks,
  windowState,
  onWindowStateChange,
  isDetached = false,
  onDockWindow,
  onHeaderPointerDown,
}: SubAgentsPanelProps) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [internalWindowState, setInternalWindowState] = useState<WindowState>('normal');

  const currentWindowState = windowState ?? internalWindowState;
  const setWindowState = (next: WindowState) => {
    if (onWindowStateChange) onWindowStateChange(next);
    else setInternalWindowState(next);
  };
  const expanded = currentWindowState === 'maximized';
  const minimized = currentWindowState === 'minimized';

  const activeTask = tasks[0];

  return (
    <section
      style={
        expanded || minimized
          ? undefined
          : {
              clipPath:
                'polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px)',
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
      {/* Header */}
      <div
        onPointerDown={onHeaderPointerDown}
        className={`flex items-center justify-between px-4 py-2.5 border-b border-white/[0.06] gap-2 ${
          onHeaderPointerDown ? 'cursor-grab active:cursor-grabbing select-none' : ''
        }`}
      >
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              activeTask?.status === 'working' ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'
            }`}
          />
          <span className="font-mono font-semibold tracking-wider text-slate-200 whitespace-nowrap">
            BACKGROUND WORKER
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
            {tasks.filter((t) => t.status === 'working').length} active
          </span>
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
            title={minimized ? 'Restore Background Worker' : 'Minimize Background Worker'}
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/5"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setWindowState(expanded ? 'normal' : 'maximized')}
            title={expanded ? 'Restore size' : 'Maximize Background Worker'}
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/5"
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Body */}
      {!minimized && (
      <div className="flex-1 min-h-0 p-3 overflow-y-auto flex flex-col">
        {tasks.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-6">
            <div className="w-9 h-9 rounded-lg bg-white/[0.03] border border-white/10 flex items-center justify-center text-slate-500 mb-2.5">
              <Bot className="w-4 h-4" />
            </div>
            <div className="font-mono text-xs tracking-[0.18em] text-slate-300 font-semibold">
              STANDBY
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 max-w-[230px] leading-relaxed">
              Only heavy multi-step jobs are handled silently here and explained back to you by Main AI.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {tasks.slice(0, 4).map((task) => {
              const isExpanded = expandedTaskId === task.id || task.id === activeTask?.id;
              return (
                <div
                  key={task.id}
                  className="p-3 rounded-lg bg-[#0A131C] border border-white/[0.08] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono">
                        {task.status === 'working' ? (
                          <Loader2 className="w-3 h-3 text-amber-400 animate-spin shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                        )}
                        <span className="text-cyan-300">Worker</span>
                        <span className="text-slate-600">·</span>
                        <span className="uppercase text-slate-400">{task.status}</span>
                      </div>
                      <h4 className="text-xs font-display font-semibold text-slate-100 mt-0.5 truncate">
                        {task.title}
                      </h4>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedTaskId(isExpanded ? '__none__' : task.id)}
                      className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/5 shrink-0"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full h-1 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        task.status === 'completed' ? 'bg-emerald-400' : 'bg-cyan-400'
                      }`}
                      style={{ width: `${task.progress}%` }}
                    />
                  </div>

                  {isExpanded && (
                    <div className="pt-1 space-y-2 text-[11px]">
                      {task.steps.length > 0 && (
                        <div className="space-y-1">
                          {task.steps.map((step, i) => (
                            <div key={i} className="text-slate-400 flex items-start gap-1.5">
                              <span className="font-mono text-cyan-400">0{i + 1}</span>
                              <span>{step}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {task.deliverable && (
                        <div className="p-2.5 rounded bg-[#060B11] border border-white/[0.06] text-slate-200 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                          {task.deliverable}
                        </div>
                      )}
                      {task.sources && task.sources.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {task.sources.map((s, idx) => (
                            <a
                              key={`${s.uri}-${idx}`}
                              href={s.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
                            >
                              <span className="truncate max-w-[130px]">{s.title}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </section>
  );
}
