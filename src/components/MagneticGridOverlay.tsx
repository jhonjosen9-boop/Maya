import { SnapGuideState } from '../types/stonic';

interface MagneticGridOverlayProps {
  guide: SnapGuideState;
}

export function MagneticGridOverlay({ guide }: MagneticGridOverlayProps) {
  if (!guide.active) return null;

  const grid = Math.max(12, guide.gridSize || 24);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[60] pointer-events-none select-none overflow-hidden"
    >
      {/* Subtle magnetic snap dot/line matrix */}
      <div
        className="absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(34, 211, 238, 0.38) 1px, transparent 1px), linear-gradient(to right, rgba(34, 211, 238, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(34, 211, 238, 0.06) 1px, transparent 1px)',
          backgroundSize: `${grid}px ${grid}px`,
        }}
      />

      {/* Active vertical alignment guide lines */}
      {guide.verticalLines.map((x, idx) => (
        <div
          key={`vx-${idx}-${x}`}
          className="absolute top-0 bottom-0 w-px bg-cyan-400/65 shadow-[0_0_8px_rgba(34,211,238,0.8)]"
          style={{ left: `${x}px` }}
        />
      ))}

      {/* Active horizontal alignment guide lines */}
      {guide.horizontalLines.map((y, idx) => (
        <div
          key={`hy-${idx}-${y}`}
          className="absolute left-0 right-0 h-px bg-cyan-400/65 shadow-[0_0_8px_rgba(34,211,238,0.8)]"
          style={{ top: `${y}px` }}
        />
      ))}

      {/* Magnetic snap target preview box */}
      {guide.previewRect && (
        <div
          className="absolute rounded-xl border border-dashed border-cyan-300/80 bg-cyan-400/[0.08] shadow-[0_0_24px_rgba(34,211,238,0.18)] transition-all duration-75"
          style={{
            left: `${guide.previewRect.x}px`,
            top: `${guide.previewRect.y}px`,
            width: `${guide.previewRect.width}px`,
            height: `${guide.previewRect.height}px`,
          }}
        >
          {guide.snapLabel && (
            <span className="absolute top-1.5 right-2 px-1.5 py-0.5 rounded bg-[#060C14]/90 border border-cyan-400/40 font-mono text-[10px] text-cyan-200">
              {guide.snapLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
