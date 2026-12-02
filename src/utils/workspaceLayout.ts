import { loadMigratedStorage, saveAppStorage } from '../config/brand';
import { FloatingWindowRect, WorkspaceLayoutState, WorkspaceWindowId } from '../types/stonic';

export const MAGNETIC_GRID_SIZE = 24;
export const MAGNETIC_SNAP_THRESHOLD = 14;
export const WORKSPACE_TOP_INSET = 52;
export const WORKSPACE_EDGE_INSET = 10;

export const DEFAULT_WORKSPACE_LAYOUT: WorkspaceLayoutState = {
  magneticSnapEnabled: true,
  gridSize: MAGNETIC_GRID_SIZE,
  leftWidthPct: 25,
  rightWidthPct: 25,
  visualSplitPct: 58,
  bottomRowHeightPct: 54,
  detached: {},
};

export function loadWorkspaceLayout(): WorkspaceLayoutState {
  const saved = loadMigratedStorage<Partial<WorkspaceLayoutState>>('workspace_layout', {});
  return {
    magneticSnapEnabled: saved.magneticSnapEnabled !== false,
    gridSize:
      typeof saved.gridSize === 'number' && saved.gridSize >= 12 && saved.gridSize <= 48
        ? saved.gridSize
        : MAGNETIC_GRID_SIZE,
    leftWidthPct: clampPct(saved.leftWidthPct, 16, 38, DEFAULT_WORKSPACE_LAYOUT.leftWidthPct),
    rightWidthPct: clampPct(saved.rightWidthPct, 18, 44, DEFAULT_WORKSPACE_LAYOUT.rightWidthPct),
    visualSplitPct: clampPct(saved.visualSplitPct, 25, 76, DEFAULT_WORKSPACE_LAYOUT.visualSplitPct),
    bottomRowHeightPct: clampPct(
      saved.bottomRowHeightPct,
      30,
      74,
      DEFAULT_WORKSPACE_LAYOUT.bottomRowHeightPct
    ),
    detached: saved.detached && typeof saved.detached === 'object' ? saved.detached : {},
  };
}

export function saveWorkspaceLayout(layout: WorkspaceLayoutState): void {
  saveAppStorage('workspace_layout', layout);
}

function clampPct(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

export function snapToGrid(value: number, gridSize = MAGNETIC_GRID_SIZE): number {
  if (!gridSize || gridSize <= 1) return Math.round(value);
  return Math.round(value / gridSize) * gridSize;
}

export function snapDockedPctToGrid(
  pct: number,
  containerSpanPx: number,
  minPct: number,
  maxPct: number,
  magneticEnabled: boolean,
  gridSize = MAGNETIC_GRID_SIZE
): { pct: number; snappedPx?: number } {
  const clamped = Math.min(maxPct, Math.max(minPct, pct));
  if (!magneticEnabled || containerSpanPx <= 0) {
    return { pct: Number(clamped.toFixed(2)) };
  }
  const rawPx = (clamped / 100) * containerSpanPx;
  const gridPx = snapToGrid(rawPx, gridSize);
  const landmarks = [0.25, 0.3333, 0.5, 0.6667, 0.75].map((f) => f * containerSpanPx);
  let targetPx = gridPx;
  let guidePx: number | undefined;

  for (const lm of landmarks) {
    if (Math.abs(rawPx - lm) <= 10) {
      targetPx = lm;
      guidePx = lm;
      break;
    }
  }
  if (guidePx === undefined && Math.abs(rawPx - gridPx) <= 10) {
    guidePx = gridPx;
  }

  const nextPct = Math.min(maxPct, Math.max(minPct, (targetPx / containerSpanPx) * 100));
  return { pct: Number(nextPct.toFixed(2)), snappedPx: guidePx };
}

export interface MagneticSnapResult {
  rect: { x: number; y: number; width: number; height: number };
  verticalLines: number[];
  horizontalLines: number[];
  snapLabel?: string;
}

export function computeMagneticDragRect(
  raw: { x: number; y: number; width: number; height: number },
  viewport: { width: number; height: number },
  siblings: FloatingWindowRect[],
  magneticEnabled = true,
  gridSize = MAGNETIC_GRID_SIZE
): MagneticSnapResult {
  const minX = WORKSPACE_EDGE_INSET;
  const minY = WORKSPACE_TOP_INSET;
  const maxX = Math.max(minX, viewport.width - raw.width - WORKSPACE_EDGE_INSET);
  const maxY = Math.max(minY, viewport.height - raw.height - WORKSPACE_EDGE_INSET);

  let x = Math.min(maxX, Math.max(minX, raw.x));
  let y = Math.min(maxY, Math.max(minY, raw.y));

  if (!magneticEnabled) {
    return {
      rect: { x: Math.round(x), y: Math.round(y), width: raw.width, height: raw.height },
      verticalLines: [],
      horizontalLines: [],
    };
  }

  const verticalLines: number[] = [];
  const horizontalLines: number[] = [];
  let snapLabel: string | undefined;

  // Magnetic X anchors: workspace edges, center split, sibling edges
  const xAnchors: Array<{ pos: number; guide: number; label: string }> = [
    { pos: minX, guide: minX, label: 'Left Edge' },
    { pos: maxX, guide: maxX + raw.width, label: 'Right Edge' },
    { pos: Math.round(viewport.width / 2), guide: Math.round(viewport.width / 2), label: 'Center Split' },
    {
      pos: Math.round(viewport.width / 2 - raw.width),
      guide: Math.round(viewport.width / 2),
      label: 'Center Split',
    },
    {
      pos: Math.round((viewport.width - raw.width) / 2),
      guide: Math.round(viewport.width / 2),
      label: 'Centered',
    },
  ];

  for (const sib of siblings) {
    xAnchors.push(
      { pos: sib.x, guide: sib.x, label: 'Aligned Left' },
      { pos: sib.x + sib.width + 8, guide: sib.x + sib.width, label: 'Edge Dock' },
      { pos: sib.x - raw.width - 8, guide: sib.x, label: 'Edge Dock' },
      { pos: sib.x + sib.width - raw.width, guide: sib.x + sib.width, label: 'Aligned Right' }
    );
  }

  let snappedX = false;
  for (const anchor of xAnchors) {
    if (Math.abs(x - anchor.pos) <= MAGNETIC_SNAP_THRESHOLD) {
      x = Math.min(maxX, Math.max(minX, anchor.pos));
      verticalLines.push(anchor.guide);
      snapLabel = anchor.label;
      snappedX = true;
      break;
    }
  }
  if (!snappedX) {
    const gx = snapToGrid(x - minX, gridSize) + minX;
    x = Math.min(maxX, Math.max(minX, gx));
    verticalLines.push(x);
  }

  // Magnetic Y anchors: top inset, bottom edge, mid-height, sibling edges
  const yAnchors: Array<{ pos: number; guide: number; label: string }> = [
    { pos: minY, guide: minY, label: 'Top Grid' },
    { pos: maxY, guide: maxY + raw.height, label: 'Bottom Edge' },
    {
      pos: Math.round((viewport.height + minY) / 2 - raw.height / 2),
      guide: Math.round((viewport.height + minY) / 2),
      label: 'Midline',
    },
  ];

  for (const sib of siblings) {
    yAnchors.push(
      { pos: sib.y, guide: sib.y, label: 'Aligned Top' },
      { pos: sib.y + sib.height + 8, guide: sib.y + sib.height, label: 'Row Stack' },
      { pos: sib.y - raw.height - 8, guide: sib.y, label: 'Row Stack' }
    );
  }

  let snappedY = false;
  for (const anchor of yAnchors) {
    if (Math.abs(y - anchor.pos) <= MAGNETIC_SNAP_THRESHOLD) {
      y = Math.min(maxY, Math.max(minY, anchor.pos));
      horizontalLines.push(anchor.guide);
      if (!snapLabel) snapLabel = anchor.label;
      snappedY = true;
      break;
    }
  }
  if (!snappedY) {
    const gy = snapToGrid(y - minY, gridSize) + minY;
    y = Math.min(maxY, Math.max(minY, gy));
    horizontalLines.push(y);
  }

  return {
    rect: {
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(raw.width),
      height: Math.round(raw.height),
    },
    verticalLines,
    horizontalLines,
    snapLabel: snapLabel || `Grid ${gridSize}px`,
  };
}

export type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export function computeMagneticResizeRect(
  startRect: { x: number; y: number; width: number; height: number },
  dir: ResizeDirection,
  dx: number,
  dy: number,
  viewport: { width: number; height: number },
  magneticEnabled = true,
  gridSize = MAGNETIC_GRID_SIZE,
  minSize = { width: 260, height: 170 }
): MagneticSnapResult {
  let left = startRect.x;
  let top = startRect.y;
  let right = startRect.x + startRect.width;
  let bottom = startRect.y + startRect.height;

  const verticalLines: number[] = [];
  const horizontalLines: number[] = [];

  if (dir.includes('e')) {
    const rawR = Math.min(viewport.width - WORKSPACE_EDGE_INSET, startRect.x + startRect.width + dx);
    const targetR = magneticEnabled ? snapToGrid(rawR, gridSize) : rawR;
    right = Math.max(left + minSize.width, Math.min(viewport.width - WORKSPACE_EDGE_INSET, targetR));
    if (magneticEnabled) verticalLines.push(right);
  }
  if (dir.includes('s')) {
    const rawB = Math.min(viewport.height - WORKSPACE_EDGE_INSET, startRect.y + startRect.height + dy);
    const targetB = magneticEnabled ? snapToGrid(rawB, gridSize) : rawB;
    bottom = Math.max(top + minSize.height, Math.min(viewport.height - WORKSPACE_EDGE_INSET, targetB));
    if (magneticEnabled) horizontalLines.push(bottom);
  }
  if (dir.includes('w')) {
    const rawL = Math.max(WORKSPACE_EDGE_INSET, startRect.x + dx);
    const targetL = magneticEnabled ? snapToGrid(rawL, gridSize) : rawL;
    left = Math.min(right - minSize.width, Math.max(WORKSPACE_EDGE_INSET, targetL));
    if (magneticEnabled) verticalLines.push(left);
  }
  if (dir.includes('n')) {
    const rawT = Math.max(WORKSPACE_TOP_INSET, startRect.y + dy);
    const targetT = magneticEnabled ? snapToGrid(rawT, gridSize) : rawT;
    top = Math.min(bottom - minSize.height, Math.max(WORKSPACE_TOP_INSET, targetT));
    if (magneticEnabled) horizontalLines.push(top);
  }

  return {
    rect: {
      x: Math.round(left),
      y: Math.round(top),
      width: Math.round(right - left),
      height: Math.round(bottom - top),
    },
    verticalLines,
    horizontalLines,
    snapLabel: magneticEnabled ? `${Math.round(right - left)}×${Math.round(bottom - top)}` : undefined,
  };
}

export function getNextZIndex(
  detached: Partial<Record<WorkspaceWindowId, FloatingWindowRect>>,
  base = 35
): number {
  let maxZ = base;
  for (const rect of Object.values(detached)) {
    if (rect && rect.zIndex > maxZ) maxZ = rect.zIndex;
  }
  return maxZ + 1;
}
