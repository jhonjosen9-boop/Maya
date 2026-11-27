import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Camera,
  CameraOff,
  Mic,
  MicOff,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CharacterVisualMode,
  CompanionState,
  PersonaProfile,
} from '../types/stonic';

interface EtherealCompanionProps {
  persona: PersonaProfile;
  state: CompanionState;
  audioLevel: number;
  liveConnected: boolean;
  micMuted: boolean;
  cameraAwareness: boolean;
  voiceOutputEnabled: boolean;
  visualMode: CharacterVisualMode;
  onChangeVisualMode: (mode: CharacterVisualMode) => void;
  onToggleLive: () => void;
  onToggleMicMute: () => void;
  onToggleCamera: () => void;
  onToggleVoiceOutput: () => void;
  onSpeakGreeting: () => void;
  onInterruptOrStop: () => void;
  onOpenCharacterPanel: () => void;
}

export function EtherealCompanion({
  persona,
  state,
  audioLevel,
  liveConnected,
  micMuted,
  cameraAwareness,
  voiceOutputEnabled,
  visualMode,
  onChangeVisualMode,
  onToggleLive,
  onToggleMicMute,
  onToggleCamera,
  onToggleVoiceOutput,
  onSpeakGreeting,
  onInterruptOrStop,
  onOpenCharacterPanel,
}: EtherealCompanionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgErr, setImgErr] = useState(false);

  const levelRef = useRef(audioLevel);
  const stateRef = useRef(state);
  const modeRef = useRef(visualMode);
  const accentRef = useRef(persona.accentColor);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    modeRef.current = visualMode;
  }, [visualMode]);
  useEffect(() => {
    accentRef.current = persona.accentColor;
  }, [persona.accentColor]);
  useEffect(() => {
    setImgErr(false);
  }, [persona.avatarUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let t = 0;
    let smoothAmp = 0;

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
      const cx = w * 0.5;
      const cy = h * 0.44;
      const s = Math.max(0.5, Math.min(1, h / 240));

      ctx.clearRect(0, 0, w, h);

      const targetAmp =
        stateRef.current === 'speaking'
          ? Math.max(0.35, levelRef.current)
          : stateRef.current === 'listening'
            ? Math.max(0.22, levelRef.current)
            : stateRef.current === 'thinking'
              ? 0.25
              : stateRef.current === 'observing'
                ? 0.18
                : 0.06;

      smoothAmp += (targetAmp - smoothAmp) * 0.14;
      t += 0.025 + smoothAmp * 0.045;

      if (modeRef.current === 'new') {
        const halo = ctx.createRadialGradient(cx, cy - 10 * s, 6 * s, cx, cy, 110 * s);
        halo.addColorStop(0, 'rgba(186, 230, 253, 0.34)');
        halo.addColorStop(0.38, 'rgba(56, 189, 248, 0.14)');
        halo.addColorStop(0.75, 'rgba(14, 116, 144, 0.04)');
        halo.addColorStop(1, 'rgba(6, 11, 18, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, w, h);

        const ribbonCount = 14;
        const yTop = Math.max(6, cy - 66 * s);
        const yBot = h - 8;
        const span = Math.max(1, yBot - yTop);
        for (let i = 0; i < ribbonCount; i++) {
          const offsetNorm = (i / (ribbonCount - 1)) * 2 - 1;
          ctx.beginPath();
          for (let y = yTop; y <= yBot; y += 4) {
            const dy = (y - yTop) / span;
            const shoulderSpread = Math.pow(dy, 1.35) * 76 * s;
            const headCurve = Math.sin(Math.min(1, dy * 2.1) * Math.PI) * 28 * s;
            const sway =
              Math.sin(t + dy * 4.2 + i * 0.45) * (3.5 + smoothAmp * 14) * s +
              Math.cos(t * 0.7 - i * 0.3) * 2.5 * s;
            const x = cx + offsetNorm * (11 * s + headCurve + shoulderSpread) + sway;
            if (y === yTop) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          const alpha = (1 - Math.abs(offsetNorm) * 0.65) * (0.16 + smoothAmp * 0.22);
          ctx.strokeStyle = `rgba(186, 230, 253, ${alpha})`;
          ctx.lineWidth = 1.2 + (1 - Math.abs(offsetNorm)) * 0.9;
          ctx.stroke();
        }

        const faceGrad = ctx.createRadialGradient(cx + 6 * s, cy - 22 * s, 3 * s, cx, cy - 18 * s, 36 * s);
        faceGrad.addColorStop(0, `rgba(240, 249, 255, ${0.75 + smoothAmp * 0.25})`);
        faceGrad.addColorStop(0.45, 'rgba(125, 211, 252, 0.36)');
        faceGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = faceGrad;
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy - 18 * s,
          (24 + smoothAmp * 4) * s,
          (30 + smoothAmp * 4) * s,
          -0.08,
          0,
          Math.PI * 2
        );
        ctx.fill();

        for (let r = 0; r < 4; r++) {
          ctx.beginPath();
          const yBase = cy + (24 + r * 11) * s;
          const halfW = 74 * s;
          for (let x = cx - halfW; x <= cx + halfW; x += 5) {
            const nx = (x - cx) / halfW;
            const arch = (1 - nx * nx) * 18 * s;
            const ripple = Math.sin(x * 0.06 + t * 1.4 + r) * (2.5 + smoothAmp * 9) * s;
            const y = yBase + arch + ripple;
            if (x === cx - halfW) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(165, 243, 252, ${0.24 - r * 0.03 + smoothAmp * 0.16})`;
          ctx.lineWidth = 1.15;
          ctx.stroke();
        }
      } else {
        const accent = accentRef.current || '#22D3EE';
        for (let wIdx = 0; wIdx < 3; wIdx++) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 4) {
            const dist = Math.abs(x - cx) / (w * 0.5);
            const env = Math.max(0, 1 - Math.pow(dist, 1.7));
            const y =
              cy +
              Math.sin(x * (0.02 + wIdx * 0.007) + t * (1 + wIdx * 0.35)) *
                (9 + smoothAmp * 26) *
                env;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = accent;
          ctx.globalAlpha = 0.5 - wIdx * 0.12;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [visualMode]);

  const voiceLabel = micMuted
    ? 'Mic muted'
    : state === 'listening'
      ? 'Listening...'
      : state === 'speaking'
        ? `${persona.name} speaking...`
        : state === 'thinking'
          ? 'Thinking...'
          : state === 'observing'
            ? 'Seeing...'
            : liveConnected
              ? 'Live Active'
              : 'Start Live Voice';

  return (
    <div className="relative flex-1 flex flex-col items-center w-full z-30">
      {/* Compact Top Control Bar: new | classic + settings */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 mb-1.5 z-10">
        <div className="flex items-center bg-[#091119] border border-cyan-500/20 rounded-md p-0.5 text-[10px] font-mono">
          {(
            [
              { id: 'new', label: 'new' },
              { id: 'classic', label: 'classic' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onChangeVisualMode(mode.id)}
              className={`px-2.5 py-0.5 rounded transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 ${
                visualMode === mode.id
                  ? 'bg-cyan-500/15 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  visualMode === mode.id ? 'bg-cyan-400' : 'bg-slate-600'
                }`}
              />
              <span>{mode.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenCharacterPanel}
          title="Voice & Settings"
          className="p-1 rounded-md bg-[#091119] border border-cyan-500/20 text-cyan-300 hover:bg-cyan-500/10 transition-colors shrink-0"
        >
          <SlidersHorizontal className="w-3 h-3" />
        </button>
      </div>

      {/* Compact Chamfered Holographic Viewport (Pinned Top) */}
      <div
        className="group relative w-full h-[148px] sm:h-[160px] overflow-hidden border border-cyan-500/25 bg-gradient-to-b from-[#08121A]/95 via-[#070E15]/95 to-[#05090F]"
        style={{
          clipPath:
            'polygon(14px 0, calc(100% - 14px) 0, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0 calc(100% - 14px), 0 14px)',
          boxShadow: 'inset 0 0 36px rgba(34, 211, 238, 0.06)',
        }}
      >
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

        {visualMode === 'classic' && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none pb-5">
            <div className="w-16 h-16 rounded-full overflow-hidden border border-cyan-400/45 bg-[#0A131E] shadow-xl">
              {!imgErr ? (
                <img
                  src={persona.avatarUrl}
                  alt={persona.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgErr(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-base font-display text-cyan-200">
                  {persona.name.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>
          </div>
        )}


        {/* Bottom Floating Voice Channel Pill */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center bg-[#060B11]/95 border border-white/15 rounded-full px-2.5 py-1 gap-1.5 shadow-lg max-w-[96%] overflow-x-auto">
          <button
            type="button"
            onClick={onToggleLive}
            className="flex items-center gap-1.5 text-[11px] text-slate-200 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
          >
            <AudioLines
              className={`w-3.5 h-3.5 ${
                liveConnected || state !== 'standby' ? 'text-cyan-400' : 'text-slate-400'
              }`}
            />
            <span>{voiceLabel}</span>
          </button>

          <span className="h-3 w-px bg-white/15 shrink-0" />

          <button
            type="button"
            onClick={onToggleMicMute}
            title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`p-1 rounded-full transition-colors shrink-0 ${
              micMuted
                ? 'text-rose-400 bg-rose-500/15 hover:bg-rose-500/25'
                : 'text-emerald-300 hover:bg-white/10'
            }`}
          >
            {micMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={onToggleCamera}
            title={cameraAwareness ? 'Turn camera off' : 'Turn camera on'}
            className={`p-1 rounded-full transition-colors shrink-0 ${
              cameraAwareness
                ? 'text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25'
                : 'text-slate-400 hover:text-cyan-300 hover:bg-white/10'
            }`}
          >
            {cameraAwareness ? <Camera className="w-3 h-3" /> : <CameraOff className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={onSpeakGreeting}
            title={`Make ${persona.name} speak`}
            className="text-[10px] font-mono text-cyan-300 hover:text-cyan-200 whitespace-nowrap shrink-0 px-1"
          >
            Speak
          </button>

          <button
            type="button"
            onClick={onToggleVoiceOutput}
            title={voiceOutputEnabled ? 'Voice output ON' : 'Voice output MUTED'}
            className={`p-1 rounded-full transition-colors shrink-0 ${
              voiceOutputEnabled
                ? 'text-emerald-300 hover:bg-white/10'
                : 'text-rose-400 hover:bg-white/10'
            }`}
          >
            {voiceOutputEnabled ? (
              <Volume2 className="w-3 h-3" />
            ) : (
              <VolumeX className="w-3 h-3" />
            )}
          </button>

          {(liveConnected || state === 'speaking' || state === 'listening') && (
            <button
              type="button"
              onClick={onInterruptOrStop}
              aria-label="Stop speaking or close voice channel"
              className="p-0.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
