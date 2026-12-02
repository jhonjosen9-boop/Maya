import { BookOpen, Cpu, Settings, Theater } from 'lucide-react';
import { CircuitPanelId } from '../types/stonic';

interface CircuitMenuProps {
  activePanel: CircuitPanelId;
  onSelectPanel: (panel: CircuitPanelId) => void;
  entranceKey?: number;
}

export function CircuitMenu({
  activePanel,
  onSelectPanel,
  entranceKey = 0,
}: CircuitMenuProps) {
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
    <div key={`circuit-enter-${entranceKey}`} className="relative flex items-center shrink-0 pt-2 sm:pt-6">
      <div className="flex flex-col gap-1.5 sm:gap-2 z-10 w-[106px] sm:w-[134px]">
        {nodes.map((node, index) => {
          const Icon = node.icon;
          const isActive = activePanel === node.id;
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSelectPanel(isActive ? null : node.id)}
              style={{
                clipPath:
                  'polygon(6px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 6px), calc(100% - 6px) 100%, 6px 100%, 0 calc(100% - 6px), 0 6px)',
                animationDelay: `${40 + index * 55}ms`,
              }}
              className={`animate-hud-node group relative flex items-center gap-1.5 sm:gap-2 px-1.5 sm:px-2.5 py-1 sm:py-1.5 border bg-gradient-to-r from-[#0A1520]/95 to-[#070E16]/95 transition-all text-left cursor-pointer ${
                node.border
              } ${isActive ? 'ring-1 ring-white/25 bg-[#0D1A26]' : ''}`}
            >
              <div className={`p-1 rounded shrink-0 ${node.bg} ${node.color}`}>
                <Icon className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </div>
              <span className="font-mono text-[9px] sm:text-[10px] font-semibold tracking-[0.07em] sm:tracking-[0.13em] text-slate-200 group-hover:text-white truncate">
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

      {/* Circuit PCB Trace Lines linking the 4 nodes cleanly to the compact AI frame */}
      <svg
        width="68"
        height="148"
        viewBox="0 0 68 148"
        fill="none"
        className="hidden sm:block -ml-0.5 pointer-events-none shrink-0"
      >
        <path
          d="M0 15 H24 L46 58 H68"
          stroke="#22D3EE"
          strokeWidth="1.25"
          strokeOpacity="0.8"
          className="animate-hud-trace"
          style={{ animationDelay: '120ms' }}
        />
        <circle
          cx="24"
          cy="15"
          r="2"
          fill="#22D3EE"
          className="animate-hud-node"
          style={{ animationDelay: '140ms' }}
        />

        <path
          d="M0 53 H18 L36 68 H68"
          stroke="#22C55E"
          strokeWidth="1.25"
          strokeOpacity="0.8"
          className="animate-hud-trace"
          style={{ animationDelay: '170ms' }}
        />
        <circle
          cx="18"
          cy="53"
          r="2"
          fill="#22C55E"
          className="animate-hud-node"
          style={{ animationDelay: '190ms' }}
        />

        <path
          d="M0 91 H18 L36 78 H68"
          stroke="#EF4444"
          strokeWidth="1.25"
          strokeOpacity="0.8"
          className="animate-hud-trace"
          style={{ animationDelay: '220ms' }}
        />
        <circle
          cx="18"
          cy="91"
          r="2"
          fill="#EF4444"
          className="animate-hud-node"
          style={{ animationDelay: '240ms' }}
        />

        <path
          d="M0 129 H24 L46 88 H68"
          stroke="#94A3B8"
          strokeWidth="1.25"
          strokeOpacity="0.7"
          className="animate-hud-trace"
          style={{ animationDelay: '270ms' }}
        />
        <circle
          cx="24"
          cy="129"
          r="2"
          fill="#94A3B8"
          className="animate-hud-node"
          style={{ animationDelay: '290ms' }}
        />
      </svg>
    </div>
  );
}
