import { BookOpen, Cpu, Settings, Theater } from 'lucide-react';
import { CircuitPanelId } from '../types/stonic';

interface CircuitMenuProps {
  activePanel: CircuitPanelId;
  onSelectPanel: (panel: CircuitPanelId) => void;
}

export function CircuitMenu({ activePanel, onSelectPanel }: CircuitMenuProps) {
  const nodes: Array<{
    id: Exclude<CircuitPanelId, null>;
    label: string;
    color: string;
    border: string;
    bg: string;
    icon: typeof Cpu;
  }> = [
    {
      id: 'memory',
      label: 'MEMORY',
      color: 'text-cyan-300',
      border: 'border-cyan-400/35 hover:border-cyan-400/70',
      bg: 'bg-cyan-500/10',
      icon: Cpu,
    },
    {
      id: 'skills',
      label: 'SKILLS',
      color: 'text-emerald-300',
      border: 'border-emerald-400/35 hover:border-emerald-400/70',
      bg: 'bg-emerald-500/10',
      icon: BookOpen,
    },
    {
      id: 'character',
      label: 'CHARACTER',
      color: 'text-rose-300',
      border: 'border-rose-400/35 hover:border-rose-400/70',
      bg: 'bg-rose-500/10',
      icon: Theater,
    },
    {
      id: 'setting',
      label: 'SETTING',
      color: 'text-slate-300',
      border: 'border-slate-400/30 hover:border-slate-300/60',
      bg: 'bg-slate-500/10',
      icon: Settings,
    },
  ];

  return (
    <div className="relative flex items-center shrink-0 pt-5">
      <div className="flex flex-col gap-2 z-10 w-[148px]">
        {nodes.map((node) => {
          const Icon = node.icon;
          const isActive = activePanel === node.id;
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSelectPanel(isActive ? null : node.id)}
              className={`group relative flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg border bg-[#081018]/90 transition-all text-left cursor-pointer ${
                node.border
              } ${isActive ? 'ring-1 ring-white/25 bg-[#0D1A26]' : ''}`}
            >
              <div className={`p-1 rounded-md ${node.bg} ${node.color}`}>
                <Icon className="w-3.5 h-3.5" />
              </div>
              <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-slate-200 group-hover:text-white">
                {node.label}
              </span>
              <span
                className="ml-auto w-1.5 h-1.5 rounded-full"
                style={{
                  backgroundColor:
                    node.id === 'memory'
                      ? '#22D3EE'
                      : node.id === 'skills'
                        ? '#22C55E'
                        : node.id === 'character'
                          ? '#EF4444'
                          : '#94A3B8',
                }}
              />
            </button>
          );
        })}
      </div>

      {/* Circuit PCB Trace Lines linking the 4 nodes to the Character Frame */}
      <svg
        width="54"
        height="154"
        viewBox="0 0 54 154"
        fill="none"
        className="hidden sm:block -ml-0.5 pointer-events-none shrink-0"
      >
        <path d="M0 16 H20 L34 44 H54" stroke="#22D3EE" strokeWidth="1.3" strokeOpacity="0.7" />
        <circle cx="20" cy="16" r="2.2" fill="#22D3EE" />

        <path d="M0 56 H17 L32 68 H54" stroke="#22C55E" strokeWidth="1.3" strokeOpacity="0.7" />
        <circle cx="17" cy="56" r="2.2" fill="#22C55E" />

        <path d="M0 98 H17 L32 86 H54" stroke="#EF4444" strokeWidth="1.3" strokeOpacity="0.7" />
        <circle cx="17" cy="98" r="2.2" fill="#EF4444" />

        <path d="M0 138 H20 L34 106 H54" stroke="#94A3B8" strokeWidth="1.3" strokeOpacity="0.6" />
        <circle cx="20" cy="138" r="2.2" fill="#94A3B8" />
      </svg>
    </div>
  );
}
