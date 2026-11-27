import { useEffect, useRef } from 'react';
import { AudioLines, Camera, CameraOff, Mic, MicOff, X } from 'lucide-react';
import { CompanionState, PersonaId, PersonaProfile } from '../types/stonic';

interface TopPinnedAiOrbProps {
  persona: PersonaProfile;
  activePersonaId: PersonaId;
  state: CompanionState;
  audioLevel: number;
  liveConnected: boolean;
  micMuted: boolean;
  cameraAwareness: boolean;
  onToggleLive: () => void;
  onToggleMicMute: () => void;
  onToggleCamera: () => void;
  onInterruptOrStop: () => void;
}

export function TopPinnedAiOrb({
  persona,
  activePersonaId,
  state,
  audioLevel,
  liveConnected,
  micMuted,
  cameraAwareness,
  onToggleLive,
  onToggleMicMute,
  onToggleCamera,
  onInterruptOrStop,
}: TopPinnedAiOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(audioLevel);
  const stateRef = useRef(state);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let t = 0;
    let smoothAmp = 0;

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      const cy = h * 0.5;
      ctx.clearRect(0, 0, w, h);

      const targetAmp =
        stateRef.current === 'speaking'
          ? Math.max(0.42, levelRef.current)
          : stateRef.current === 'listening'
            ? Math.max(0.24, levelRef.current)
            : stateRef.current === 'thinking'
              ? 0.26
              : 0.08;

      smoothAmp += (targetAmp - smoothAmp) * 0.16;
      t += 0.045 + smoothAmp * 0.06;

      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 3) {
          const env = Math.sin((x / w) * Math.PI);
          const y =
            cy +
            Math.sin(x * (0.09 + i * 0.04) + t * (1 + i * 0.35)) *
              (2 + smoothAmp * 8.5) *
              env;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle =
          activePersonaId === 'gf'
            ? i === 0
              ? 'rgba(251, 113, 133, 0.9)'
              : 'rgba(186, 230, 253, 0.55)'
            : i === 0
              ? 'rgba(34, 211, 238, 0.95)'
              : 'rgba(125, 211, 252, 0.55)';
        ctx.lineWidth = i === 0 ? 1.5 : 1;
        ctx.stroke();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [activePersonaId]);

  const statusText = micMuted
    ? 'Muted'
    : state === 'speaking'
      ? 'Speaking'
      : state === 'listening'
        ? 'Listening'
        : state === 'thinking'
          ? 'Thinking'
          : liveConnected
            ? 'Live'
            : 'Ready';

  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[70] pointer-events-auto max-w-[96vw]">
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#070E17]/95 border border-cyan-400/40 shadow-[0_8px_32px_rgba(0,0,0,0.8),0_0_24px_rgba(34,211,238,0.18)] backdrop-blur-md">
        <canvas ref={canvasRef} width={76} height={24} className="shrink-0" />

        <button
          type="button"
          onClick={onToggleLive}
          className="flex items-center gap-1.5 text-[11px] font-mono text-slate-100 hover:text-cyan-300 whitespace-nowrap"
          title={liveConnected ? 'Live Voice Active' : 'Start Live Voice'}
        >
          <AudioLines
            className={`w-3.5 h-3.5 ${
              liveConnected || state !== 'standby' ? 'text-cyan-400' : 'text-slate-400'
            }`}
          />
          <span className="font-semibold">{persona.name}</span>
          <span className="text-slate-400">· {statusText}</span>
        </button>

        <button
          type="button"
          onClick={onToggleMicMute}
          title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
          className={`p-1 rounded-full shrink-0 ${
            micMuted ? 'text-rose-400 bg-rose-500/15' : 'text-emerald-300 hover:bg-white/10'
          }`}
        >
          {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleCamera}
          title={cameraAwareness ? 'Turn Camera Off' : 'Turn Camera On'}
          className={`p-1 rounded-full shrink-0 ${
            cameraAwareness
              ? 'text-emerald-300 bg-emerald-500/15'
              : 'text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          {cameraAwareness ? (
            <Camera className="w-3.5 h-3.5" />
          ) : (
            <CameraOff className="w-3.5 h-3.5" />
          )}
        </button>

        {(liveConnected || state === 'speaking' || state === 'listening') && (
          <button
            type="button"
            onClick={onInterruptOrStop}
            title="Stop speaking / Close live voice"
            className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
