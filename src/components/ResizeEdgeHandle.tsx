import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ResizeDirection } from '../utils/workspaceLayout';

interface ResizeEdgeHandleProps {
  direction: ResizeDirection;
  onStartResize: (direction: ResizeDirection, e: ReactPointerEvent<HTMLDivElement>) => void;
  title?: string;
}

const POSITION_CLASSES: Record<ResizeDirection, string> = {
  n: 'top-0 left-3 right-3 h-1.5 -translate-y-1/2 cursor-ns-resize',
  s: 'bottom-0 left-3 right-3 h-1.5 translate-y-1/2 cursor-ns-resize',
  e: 'right-0 top-3 bottom-3 w-1.5 translate-x-1/2 cursor-ew-resize',
  w: 'left-0 top-3 bottom-3 w-1.5 -translate-x-1/2 cursor-ew-resize',
  nw: 'top-0 left-0 w-3.5 h-3.5 -translate-x-1/3 -translate-y-1/3 cursor-nwse-resize',
  ne: 'top-0 right-0 w-3.5 h-3.5 translate-x-1/3 -translate-y-1/3 cursor-nesw-resize',
  sw: 'bottom-0 left-0 w-3.5 h-3.5 -translate-x-1/3 translate-y-1/3 cursor-nesw-resize',
  se: 'bottom-0 right-0 w-3.5 h-3.5 translate-x-1/3 translate-y-1/3 cursor-nwse-resize',
};

export function ResizeEdgeHandle({ direction, onStartResize, title }: ResizeEdgeHandleProps) {
  const isCorner = direction.length === 2;
  const isHorizontalBar = direction === 'n' || direction === 's';

  return (
    <div
      role="separator"
      aria-label={title || `Resize ${direction}`}
      title={title || 'Drag edge to resize (magnetic grid)'}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onStartResize(direction, e);
      }}
      className={`group/resize absolute z-30 select-none touch-none ${POSITION_CLASSES[direction]}`}
    >
      {isCorner ? (
        <span className="block w-full h-full rounded-sm border border-transparent group-hover/resize:border-cyan-400/70 group-hover/resize:bg-cyan-400/25 transition-colors" />
      ) : isHorizontalBar ? (
        <span className="block mx-auto mt-[2px] h-[2px] w-14 max-w-[60%] rounded-full bg-white/10 group-hover/resize:w-24 group-hover/resize:bg-cyan-400/80 transition-all" />
      ) : (
        <span className="block my-auto ml-[2px] w-[2px] h-14 max-h-[60%] rounded-full bg-white/10 group-hover/resize:h-24 group-hover/resize:bg-cyan-400/80 transition-all" />
      )}
    </div>
  );
}

interface FloatingEdgeHandlesProps {
  onStartResize: (direction: ResizeDirection, e: ReactPointerEvent<HTMLDivElement>) => void;
}

export function FloatingEdgeHandles({ onStartResize }: FloatingEdgeHandlesProps) {
  const dirs: ResizeDirection[] = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'];
  return (
    <>
      {dirs.map((d) => (
        <ResizeEdgeHandle key={d} direction={d} onStartResize={onStartResize} />
      ))}
    </>
  );
}
