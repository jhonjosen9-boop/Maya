import { useEffect, useRef } from 'react';

interface GlobeDot {
  lat: number;
  lon: number;
  isLand: boolean;
}

// Lightweight deterministic continent mask for dotted globe silhouette
function isLandApprox(latDeg: number, lonDeg: number): boolean {
  const lat = latDeg;
  const lon = lonDeg;
  // North America
  if (lat > 18 && lat < 70 && lon > -140 && lon < -55) {
    if (lat > 50 && lon < -125) return true;
    if (lat > 28 && lat < 55 && lon > -125 && lon < -70) return true;
    if (lat <= 28 && lon > -108 && lon < -82) return true;
  }
  // South America
  if (lat > -52 && lat < 12 && lon > -80 && lon < -35) {
    if (lat > -22 && lon > -78 && lon < -36) return true;
    if (lat <= -22 && lon > -72 && lon < -54) return true;
  }
  // Europe
  if (lat > 36 && lat < 70 && lon > -10 && lon < 40) return true;
  // Africa
  if (lat > -35 && lat < 36 && lon > -18 && lon < 50) {
    if (lat > 5 && lon > -17 && lon < 45) return true;
    if (lat <= 5 && lon > 10 && lon < 40) return true;
  }
  // Asia
  if (lat > 10 && lat < 72 && lon >= 40 && lon < 145) {
    if (lat > 22 && lon < 135) return true;
    if (lat <= 22 && lon > 68 && lon < 110) return true;
  }
  // Australia
  if (lat > -38 && lat < -12 && lon > 114 && lon < 152) return true;
  return false;
}

export function DottedGlobe() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dots: GlobeDot[] = [];
    for (let lat = -80; lat <= 80; lat += 6) {
      const stepLon = Math.max(6, Math.round(6 / Math.cos((lat * Math.PI) / 180)));
      for (let lon = -180; lon < 180; lon += stepLon) {
        dots.push({
          lat: (lat * Math.PI) / 180,
          lon: (lon * Math.PI) / 180,
          isLand: isLandApprox(lat, lon),
        });
      }
    }

    let rotY = -0.85;
    let dragging = false;
    let lastX = 0;
    let rafId = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.008;
      lastX = e.clientX;
    };
    const onUp = () => {
      dragging = false;
    };

    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = 148;
      if (canvas.width !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const radius = 58;
      const tilt = 0.28;

      if (!dragging) rotY += 0.0045;

      // Soft outer atmosphere rim
      const glow = ctx.createRadialGradient(cx, cy, radius * 0.65, cx, cy, radius * 1.18);
      glow.addColorStop(0, 'rgba(34, 211, 238, 0.06)');
      glow.addColorStop(0.75, 'rgba(34, 211, 238, 0.12)');
      glow.addColorStop(1, 'rgba(6, 11, 18, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.18, 0, Math.PI * 2);
      ctx.fill();

      // Subtle sphere outline
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Project sphere dots
      for (const dot of dots) {
        const cosLat = Math.cos(dot.lat);
        const x0 = radius * cosLat * Math.sin(dot.lon + rotY);
        const y0 = radius * Math.sin(dot.lat);
        const z0 = radius * cosLat * Math.cos(dot.lon + rotY);

        // Apply X tilt
        const y1 = y0 * Math.cos(tilt) - z0 * Math.sin(tilt);
        const z1 = y0 * Math.sin(tilt) + z0 * Math.cos(tilt);

        if (z1 < -8) continue;

        const depth = (z1 + radius) / (2 * radius);
        const px = cx + x0;
        const py = cy - y1;

        if (dot.isLand) {
          ctx.fillStyle = `rgba(103, 232, 249, ${0.22 + depth * 0.72})`;
          ctx.fillRect(px - 0.9, py - 0.9, 1.85, 1.85);
        } else if (z1 > 10) {
          ctx.fillStyle = `rgba(34, 211, 238, ${0.06 + depth * 0.1})`;
          ctx.fillRect(px - 0.5, py - 0.5, 1, 1);
        }
      }

      // Highlighted location beacon
      const pinLat = (23.8 * Math.PI) / 180;
      const pinLon = (90.4 * Math.PI) / 180 + rotY;
      const px0 = radius * Math.cos(pinLat) * Math.sin(pinLon);
      const py0 = radius * Math.sin(pinLat);
      const pz0 = radius * Math.cos(pinLat) * Math.cos(pinLon);
      const py1 = py0 * Math.cos(tilt) - pz0 * Math.sin(tilt);
      const pz1 = py0 * Math.sin(tilt) + pz0 * Math.cos(tilt);

      if (pz1 > 0) {
        ctx.beginPath();
        ctx.arc(cx + px0, cy - py1, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + px0, cy - py1, 7, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <div className="flex items-center justify-center py-0.5">
      <canvas
        ref={canvasRef}
        className="w-[148px] h-[148px] cursor-grab active:cursor-grabbing"
        title="Drag to rotate Your World"
      />
    </div>
  );
}
