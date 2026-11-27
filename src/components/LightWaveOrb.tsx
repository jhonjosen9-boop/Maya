import { useEffect, useRef, useState } from 'react';
import { CompanionState, PersonaProfile } from '../types/stonic';

interface LightWaveOrbProps {
  persona: PersonaProfile;
  state: CompanionState;
  audioLevel: number;
  liveConnected: boolean;
  onOrbClick: () => void;
}

export function LightWaveOrb({
  persona,
  state,
  audioLevel,
  liveConnected,
  onOrbClick,
}: LightWaveOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgError, setImgError] = useState(false);
  const levelRef = useRef(audioLevel);
  const stateRef = useRef(state);
  const colorRef = useRef(persona.accentColor);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    colorRef.current = persona.accentColor;
  }, [persona.accentColor]);

  useEffect(() => {
    setImgError(false);
  }, [persona.avatarUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let smoothLevel = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2;

      ctx.clearRect(0, 0, w, h);

      const targetLevel =
        stateRef.current === 'speaking'
          ? Math.max(0.28, levelRef.current)
          : stateRef.current === 'listening'
            ? Math.max(0.18, levelRef.current)
            : stateRef.current === 'thinking'
              ? 0.22
              : stateRef.current === 'observing'
                ? 0.16
                : 0.04;

      smoothLevel += (targetLevel - smoothLevel) * 0.14;
      const speed =
        stateRef.current === 'thinking'
          ? 0.065
          : stateRef.current === 'speaking'
            ? 0.055
            : stateRef.current === 'listening'
              ? 0.045
              : 0.018;
      phase += speed;

      const accent = colorRef.current || '#38BDF8';

      // Ambient soft radial field
      const radial = ctx.createRadialGradient(cx, cy, 12, cx, cy, Math.min(w, h) * 0.44);
      radial.addColorStop(0, `${accent}26`);
      radial.addColorStop(0.55, `${accent}0D`);
      radial.addColorStop(1, 'rgba(6, 9, 15, 0)');
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, w, h);

      // Horizontal harmonic light waves across the HUD field
      const waveConfigs = [
        { amp: 14 + smoothLevel * 44, freq: 0.014, speedMult: 1.0, alpha: 0.55, width: 1.75 },
        { amp: 10 + smoothLevel * 34, freq: 0.021, speedMult: -1.35, alpha: 0.35, width: 1.25 },
        { amp: 7 + smoothLevel * 24, freq: 0.03, speedMult: 1.8, alpha: 0.2, width: 1 },
      ];

      for (const wave of waveConfigs) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 4) {
          const distFromCenter = Math.abs(x - cx) / (w * 0.5);
          const envelope = Math.max(0, 1 - Math.pow(distFromCenter, 1.8));
          const y =
            cy +
            Math.sin(x * wave.freq + phase * wave.speedMult) * wave.amp * envelope +
            Math.cos(x * wave.freq * 0.5 - phase) * (wave.amp * 0.25) * envelope;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = accent;
        ctx.globalAlpha = wave.alpha;
        ctx.lineWidth = wave.width;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Concentric living rings around the persona core
      const baseRadius = 66;
      for (let rIdx = 0; rIdx < 3; rIdx++) {
        const radius =
          baseRadius +
          rIdx * 16 +
          Math.sin(phase * 1.1 + rIdx * 1.4) * (3 + smoothLevel * 12);
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.28 - rIdx * 0.08 + smoothLevel * 0.2;
        ctx.lineWidth = rIdx === 0 ? 1.5 : 1;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const stateLabel =
    state === 'listening'
      ? 'Listening'
      : state === 'speaking'
        ? 'Speaking'
        : state === 'thinking'
          ? 'Thinking'
          : state === 'observing'
            ? 'Observing'
            : liveConnected
              ? 'Live Ready'
              : 'Standby';

  return (
    <div className="relative flex flex-col items-center justify-center w-full h-[290px] select-none">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      <button
        type="button"
        onClick={onOrbClick}
        aria-label={liveConnected ? 'Interrupt or toggle voice' : 'Activate voice command'}
        className="relative z-10 group focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-full"
      >
        <div
          className="relative w-28 h-28 rounded-full overflow-hidden border transition-transform duration-200 group-hover:scale-[1.03] bg-[#0D131F]"
          style={{
            borderColor: `${persona.accentColor}66`,
            boxShadow: `0 0 40px ${persona.accentColor}22`,
          }}
        >
          {!imgError ? (
            <img
              src={persona.avatarUrl}
              alt={`${persona.name} companion avatar`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-[#131B2B] text-2xl font-display font-semibold text-slate-100">
              {persona.name.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
      </button>

      <div className="relative z-10 mt-4 flex items-center gap-2 text-xs text-slate-400">
        <span className="font-display font-medium text-slate-100 text-sm">{persona.name}</span>
        <span aria-hidden="true">·</span>
        <span>{persona.role}</span>
        <span aria-hidden="true">·</span>
        <span
          className="font-mono"
          style={{
            color: state === 'standby' ? '#94A3B8' : persona.accentColor,
          }}
        >
          {stateLabel}
        </span>
      </div>
    </div>
  );
}
