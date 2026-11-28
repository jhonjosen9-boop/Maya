import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Power,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CharacterVisualMode,
  CompanionState,
  PersonaProfile,
} from '../types/stonic';
import { sampleSharedTtsSpectrum } from '../utils/audio';

interface EtherealCompanionProps {
  persona: PersonaProfile;
  state: CompanionState;
  audioLevel: number;
  elevenLabsActive?: boolean;
  liveConnected: boolean;
  liveConnecting?: boolean;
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
  entranceKey?: number;
}

export function EtherealCompanion({
  persona,
  state,
  audioLevel,
  elevenLabsActive = false,
  liveConnected,
  liveConnecting = false,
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
  entranceKey = 0,
}: EtherealCompanionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgErr, setImgErr] = useState(false);
  const [isEntering, setIsEntering] = useState(true);

  const levelRef = useRef(audioLevel);
  const stateRef = useRef(state);
  const modeRef = useRef(visualMode);
  const accentRef = useRef(persona.accentColor);
  const personaIdRef = useRef(persona.id);
  const elevenLabsRef = useRef(elevenLabsActive);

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
    personaIdRef.current = persona.id;
  }, [persona.id]);
  useEffect(() => {
    elevenLabsRef.current = elevenLabsActive;
  }, [elevenLabsActive]);
  useEffect(() => {
    setImgErr(false);
  }, [persona.avatarUrl]);

  useEffect(() => {
    if (entranceKey === 0) return;
    setIsEntering(false);
    const raf = window.requestAnimationFrame(() => {
      setIsEntering(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [entranceKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let t = 0;
    let smoothAmp = 0;
    const bandCount = 32;
    const rawBands = new Float32Array(bandCount);
    const smoothBands = new Float32Array(bandCount);

    const particles = Array.from({ length: 14 }, (_, idx) => ({
      x: ((idx * 37) % 100) / 100,
      y: ((idx * 53 + 19) % 100) / 100,
      r: 0.7 + (idx % 3) * 0.45,
      speed: 0.4 + (idx % 4) * 0.2,
      phase: idx * 0.9,
    }));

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
      const cx = w * 0.52;
      const cy = h * 0.46;
      const s = Math.max(0.58, Math.min(1, h / 190));

      ctx.clearRect(0, 0, w, h);

      const isJarvisElevenLabs =
        personaIdRef.current === 'jarvis' &&
        elevenLabsRef.current &&
        stateRef.current === 'speaking';

      let fftMean = 0;
      if (modeRef.current === 'classic' && isJarvisElevenLabs) {
        fftMean = sampleSharedTtsSpectrum(rawBands);
      } else {
        rawBands.fill(0);
      }

      const activeLevel =
        fftMean > 0.005 ? Math.max(fftMean, levelRef.current * 0.85) : levelRef.current;

      const targetAmp =
        stateRef.current === 'speaking'
          ? Math.max(isJarvisElevenLabs ? 0.22 : 0.36, activeLevel)
          : stateRef.current === 'listening'
            ? Math.max(0.24, levelRef.current)
            : stateRef.current === 'thinking'
              ? 0.26
              : stateRef.current === 'observing'
                ? 0.18
                : 0.08;

      smoothAmp += (targetAmp - smoothAmp) * (isJarvisElevenLabs ? 0.24 : 0.14);
      t += 0.022 + smoothAmp * (isJarvisElevenLabs ? 0.068 : 0.042);

      if (modeRef.current === 'new') {
        // Ambient radiant silhouette halo
        const outerHalo = ctx.createRadialGradient(cx, cy - 8 * s, 4 * s, cx, cy + 4 * s, 98 * s);
        outerHalo.addColorStop(0, 'rgba(207, 250, 254, 0.38)');
        outerHalo.addColorStop(0.35, 'rgba(56, 189, 248, 0.18)');
        outerHalo.addColorStop(0.7, 'rgba(14, 116, 144, 0.06)');
        outerHalo.addColorStop(1, 'rgba(5, 10, 18, 0)');
        ctx.fillStyle = outerHalo;
        ctx.fillRect(0, 0, w, h);

        // Delicate ambient stardust
        for (const p of particles) {
          const px = p.x * w + Math.sin(t * p.speed + p.phase) * 4;
          const py = p.y * h + Math.cos(t * p.speed + p.phase) * 3;
          const pa = 0.12 + 0.18 * (0.5 + 0.5 * Math.sin(t * 1.4 + p.phase));
          ctx.fillStyle = `rgba(186, 230, 253, ${pa})`;
          ctx.beginPath();
          ctx.arc(px, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Flowing translucent hair & shoulder mist waves
        const ribbonCount = 16;
        const yTop = Math.max(6, cy - 62 * s);
        const yBot = h - 4;
        const span = Math.max(1, yBot - yTop);
        for (let i = 0; i < ribbonCount; i++) {
          const offsetNorm = (i / (ribbonCount - 1)) * 2 - 1;
          ctx.beginPath();
          for (let y = yTop; y <= yBot; y += 3) {
            const dy = (y - yTop) / span;
            const crown = Math.sin(Math.min(1, dy * 2.2) * Math.PI) * 29 * s;
            const drape = Math.pow(dy, 1.38) * 78 * s;
            const wave =
              Math.sin(t + dy * 4.4 + i * 0.42) * (3 + smoothAmp * 12) * s +
              Math.cos(t * 0.65 - i * 0.35) * 2.4 * s;
            const x = cx + offsetNorm * (10 * s + crown + drape) + wave;
            if (y === yTop) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          const alpha = (1 - Math.abs(offsetNorm) * 0.6) * (0.14 + smoothAmp * 0.24);
          ctx.strokeStyle = `rgba(186, 230, 253, ${alpha})`;
          ctx.lineWidth = 1.15 + (1 - Math.abs(offsetNorm)) * 1.05;
          ctx.stroke();
        }

        // Luminous face & temple glow (offset highlight on right cheek like ethereal portrait)
        const faceGrad = ctx.createRadialGradient(
          cx + 10 * s,
          cy - 20 * s,
          2 * s,
          cx + 2 * s,
          cy - 18 * s,
          36 * s
        );
        faceGrad.addColorStop(0, `rgba(240, 249, 255, ${0.88 + smoothAmp * 0.12})`);
        faceGrad.addColorStop(0.42, 'rgba(125, 211, 252, 0.42)');
        faceGrad.addColorStop(0.8, 'rgba(56, 189, 248, 0.1)');
        faceGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = faceGrad;
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy - 18 * s,
          (23 + smoothAmp * 3.5) * s,
          (29 + smoothAmp * 3.5) * s,
          -0.12,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Draped silky collarbone / shoulder contours
        for (let r = 0; r < 5; r++) {
          ctx.beginPath();
          const yBase = cy + (20 + r * 9.5) * s;
          const halfW = (62 + r * 6) * s;
          for (let x = cx - halfW; x <= cx + halfW; x += 4) {
            const nx = (x - cx) / halfW;
            const arch = (1 - nx * nx) * (16 - r * 1.5) * s;
            const ripple = Math.sin(x * 0.065 + t * 1.3 + r * 0.7) * (2.2 + smoothAmp * 7.5) * s;
            const y = yBase + arch + ripple;
            if (x === cx - halfW) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(165, 243, 252, ${0.26 - r * 0.035 + smoothAmp * 0.15})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      } else {
        const ringCx = w * 0.5;
        const ringCy = h * 0.5 - 12;
        const accent = accentRef.current || '#22D3EE';

        // Update smoothed frequency spectrum bands (real FFT when WebAudio active; volume-shaped vocal envelope on HTMLAudio fallback)
        for (let i = 0; i < bandCount; i++) {
          let targetBand = 0;
          if (isJarvisElevenLabs) {
            if (fftMean > 0.005) {
              targetBand = rawBands[i];
            } else {
              const norm = i / bandCount;
              const formant =
                0.55 +
                0.45 * Math.sin(t * 3.2 + norm * Math.PI * 5) * Math.cos(t * 1.7 - i * 0.35);
              targetBand = Math.max(0.08, Math.min(1, smoothAmp * (0.65 + formant * 0.75)));
            }
          } else {
            targetBand = 0.05 + smoothAmp * 0.25 * (0.5 + 0.5 * Math.sin(t * 1.6 + i * 0.45));
          }
          smoothBands[i] += (targetBand - smoothBands[i]) * (isJarvisElevenLabs ? 0.34 : 0.14);
        }

        // 1. Reactive radial energy halo behind JARVIS avatar
        const haloRadius = (56 + smoothAmp * (isJarvisElevenLabs ? 44 : 18)) * s;
        const halo = ctx.createRadialGradient(
          ringCx,
          ringCy,
          24 * s,
          ringCx,
          ringCy,
          haloRadius
        );
        halo.addColorStop(
          0,
          isJarvisElevenLabs
            ? `rgba(34, 211, 238, ${0.22 + smoothAmp * 0.34})`
            : `rgba(34, 211, 238, ${0.08 + smoothAmp * 0.14})`
        );
        halo.addColorStop(0.55, `rgba(14, 165, 233, ${isJarvisElevenLabs ? 0.14 : 0.05})`);
        halo.addColorStop(1, 'rgba(5, 11, 18, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, w, h);

        // 2. Counter-rotating HUD telemetry ring arcs
        const innerRingR = 35 * s;
        const outerRingR = (41 + (isJarvisElevenLabs ? smoothAmp * 5.5 : 1.5)) * s;

        ctx.save();
        ctx.strokeStyle = isJarvisElevenLabs ? 'rgba(103, 232, 249, 0.75)' : 'rgba(34, 211, 238, 0.28)';
        ctx.lineWidth = isJarvisElevenLabs ? 1.5 : 1;
        for (let seg = 0; seg < 4; seg++) {
          const a0 = t * 0.8 + (seg * Math.PI) / 2;
          ctx.beginPath();
          ctx.arc(ringCx, ringCy, innerRingR, a0, a0 + Math.PI * 0.34);
          ctx.stroke();
        }

        ctx.strokeStyle = isJarvisElevenLabs ? 'rgba(56, 189, 248, 0.48)' : 'rgba(34, 211, 238, 0.16)';
        ctx.lineWidth = 1;
        for (let seg = 0; seg < 3; seg++) {
          const a0 = -t * 0.55 + (seg * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(ringCx, ringCy, outerRingR, a0, a0 + Math.PI * 0.44);
          ctx.stroke();
        }
        ctx.restore();

        // 3. 32 Radial ElevenLabs Frequency Spectrum Bars
        const barBaseR = 37 * s;
        for (let i = 0; i < bandCount; i++) {
          const angle = (i / bandCount) * Math.PI * 2 - Math.PI / 2 + t * 0.18;
          // Mirror spectrum smoothly around circumference for balanced JARVIS symmetry
          const symIdx = i < bandCount / 2 ? i * 2 : (bandCount - 1 - i) * 2;
          const val = smoothBands[Math.min(bandCount - 1, symIdx)];
          const barLen = isJarvisElevenLabs
            ? (3.5 + val * 26 * (0.7 + smoothAmp * 0.65)) * s
            : (2 + val * 7) * s;

          const x1 = ringCx + Math.cos(angle) * barBaseR;
          const y1 = ringCy + Math.sin(angle) * barBaseR;
          const x2 = ringCx + Math.cos(angle) * (barBaseR + barLen);
          const y2 = ringCy + Math.sin(angle) * (barBaseR + barLen);

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = isJarvisElevenLabs
            ? `rgba(125, 211, 252, ${0.42 + val * 0.58})`
            : `rgba(34, 211, 238, ${0.18 + val * 0.25})`;
          ctx.lineWidth = isJarvisElevenLabs ? 2.1 : 1.3;
          ctx.lineCap = 'round';
          ctx.stroke();

          if (isJarvisElevenLabs && val > 0.22) {
            ctx.fillStyle = `rgba(224, 242, 254, ${0.55 + val * 0.45})`;
            ctx.beginPath();
            ctx.arc(x2, y2, 1.25 * s, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 4. Symmetric side harmonic frequency ribbons reactive to ElevenLabs voice spectrum
        const ribbonLayers = isJarvisElevenLabs ? 3 : 2;
        for (let wIdx = 0; wIdx < ribbonLayers; wIdx++) {
          ctx.beginPath();
          const bandBase = wIdx * 8;
          const layerEnergy = isJarvisElevenLabs
            ? (smoothBands[bandBase] + smoothBands[bandBase + 3] + smoothBands[bandBase + 6]) / 3
            : smoothAmp * 0.45;
          for (let x = 0; x <= w; x += 4) {
            const distFromCenter = Math.abs(x - ringCx);
            // Attenuate right over the circular avatar center so face stays crisp
            const ringMask = Math.min(1, Math.max(0.18, (distFromCenter - 26 * s) / (28 * s)));
            const edgeEnv = Math.max(0, 1 - Math.pow(distFromCenter / (w * 0.52), 1.8));
            const amp = (isJarvisElevenLabs ? 6 + (smoothAmp * 16 + layerEnergy * 24) : 4 + smoothAmp * 14) * s;
            const y =
              ringCy +
              Math.sin(x * (0.032 + wIdx * 0.011) + t * (1.4 + wIdx * 0.45)) *
                amp *
                ringMask *
                edgeEnv;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = accent;
          ctx.globalAlpha = isJarvisElevenLabs ? 0.65 - wIdx * 0.16 : 0.36 - wIdx * 0.12;
          ctx.lineWidth = isJarvisElevenLabs ? 1.65 : 1.15;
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

  const voiceLabel = liveConnecting && !liveConnected
    ? 'Connecting...'
    : micMuted
      ? 'Mic muted'
      : state === 'listening'
        ? 'Listening...'
        : state === 'speaking'
          ? `${persona.name} is speaking`
          : state === 'thinking'
            ? 'Thinking...'
            : state === 'observing'
              ? 'Seeing...'
              : liveConnected
                ? `${persona.name} live`
                : 'Start Live';

  const isActiveVoice = liveConnected || liveConnecting || state === 'speaking' || state === 'listening';

  return (
    <div className="relative shrink-0 flex flex-col items-center z-30">
      {/* Compact Top Switcher Bar: new | classic + settings */}
      <div
        className={`flex items-center justify-center gap-1.5 mb-1.5 z-10 ${
          isEntering ? 'animate-hud-stage' : ''
        }`}
        style={isEntering ? { animationDelay: '90ms' } : undefined}
      >
        <div className="flex items-center bg-[#081018] border border-cyan-500/20 rounded-md p-0.5 text-[10px] font-mono">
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
          title="Settings"
          className="p-1 rounded-md bg-[#081018] border border-cyan-500/25 text-cyan-300 hover:bg-cyan-500/10 transition-colors shrink-0"
        >
          <Settings className="w-3 h-3" />
        </button>
      </div>

      {/* Compact Chamfered Square-Proportion Ethereal AI Card */}
      <div
        className={`group relative w-[224px] sm:w-[248px] h-[162px] sm:h-[176px] overflow-hidden border border-cyan-500/30 bg-[#050B12] ${
          isEntering ? 'animate-hud-stage' : ''
        }`}
        style={{
          clipPath:
            'polygon(14px 0, calc(100% - 14px) 0, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0 calc(100% - 14px), 0 14px)',
          boxShadow: 'inset 0 0 38px rgba(34, 211, 238, 0.08)',
          ...(isEntering ? { animationDelay: '150ms' } : {}),
        }}
      >
        {/* Left PCB Terminal Dot */}
        <span
          aria-hidden="true"
          className={`hidden sm:block absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)] z-10 pointer-events-none ${
            isEntering ? 'animate-hud-terminal' : ''
          }`}
          style={isEntering ? { animationDelay: '260ms' } : undefined}
        />

        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

        {visualMode === 'classic' && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none pb-6">
            <div
              className={`w-16 h-16 rounded-full overflow-hidden border bg-[#0A131E] shadow-xl transition-all duration-150 ${
                elevenLabsActive && state === 'speaking' && persona.id === 'jarvis'
                  ? 'border-cyan-300/90 shadow-[0_0_24px_rgba(34,211,238,0.55)] scale-[1.03]'
                  : 'border-cyan-400/50'
              }`}
            >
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

        {/* Streamlined Bottom Voice Capsule */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center bg-[#060B11]/90 backdrop-blur-sm border border-white/15 rounded-full px-2 py-1 gap-1 shadow-lg max-w-[92%]">
          <button
            type="button"
            onClick={onToggleMicMute}
            title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`p-1 rounded-full transition-colors shrink-0 ${
              micMuted
                ? 'text-rose-400 bg-rose-500/15 hover:bg-rose-500/25'
                : 'text-slate-300 hover:text-emerald-300 hover:bg-white/10'
            }`}
          >
            {micMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={onToggleLive}
            onContextMenu={(e) => {
              e.preventDefault();
              onSpeakGreeting();
            }}
            title="Toggle Live Voice (right-click to test voice)"
            className="flex items-center gap-1 text-[10px] text-slate-100 hover:text-cyan-300 transition-colors whitespace-nowrap min-w-0 px-0.5"
          >
            <AudioLines
              className={`w-3 h-3 shrink-0 ${
                liveConnecting && !liveConnected
                  ? 'text-cyan-400 animate-pulse'
                  : liveConnected || state !== 'standby'
                    ? 'text-cyan-400'
                    : 'text-cyan-300/80'
              }`}
            />
            <span className="truncate max-w-[96px]">{voiceLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleCamera}
            title={cameraAwareness ? 'Turn camera off' : 'Turn camera on'}
            className={`p-1 rounded-full transition-colors shrink-0 ${
              cameraAwareness
                ? 'text-emerald-300 bg-emerald-500/15'
                : 'text-slate-400 hover:text-cyan-300 hover:bg-white/10'
            }`}
          >
            {cameraAwareness ? <Camera className="w-3 h-3" /> : <CameraOff className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={onToggleVoiceOutput}
            title={voiceOutputEnabled ? 'Mute AI voice' : 'Unmute AI voice'}
            className={`p-1 rounded-full transition-colors shrink-0 ${
              voiceOutputEnabled
                ? 'text-slate-300 hover:text-emerald-300 hover:bg-white/10'
                : 'text-rose-400 hover:bg-white/10'
            }`}
          >
            {voiceOutputEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={isActiveVoice ? onInterruptOrStop : onSpeakGreeting}
            title={isActiveVoice ? 'Stop voice' : `Say hello (${persona.name})`}
            className={`p-1 rounded-full transition-colors shrink-0 ${
              isActiveVoice
                ? 'text-rose-300 hover:text-white hover:bg-rose-500/20'
                : 'text-slate-400 hover:text-cyan-300 hover:bg-white/10'
            }`}
          >
            <Power className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
