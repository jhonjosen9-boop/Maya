import { useEffect, useState } from 'react';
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
  gfLabel?: string;
}

export function EtherealCompanion({
  persona,
  state,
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
  gfLabel = 'Maya',
}: EtherealCompanionProps) {
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [persona.avatarUrl, visualMode]);

  const voiceLabel =
    liveConnecting && !liveConnected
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

  const isActiveVoice =
    liveConnected || liveConnecting || state === 'speaking' || state === 'listening';

  const portraitSrc =
    visualMode === 'new'
      ? '/assets/aistudio/Screenshot_2026-11-24_203643_32c3f899.png'
      : persona.id === 'jarvis'
        ? '/assets/aistudio/Neon_Orbital_Particle_Sphere_bb5579a9.png'
        : persona.avatarUrl;

  return (
    <div className="relative shrink-0 flex flex-col items-center z-30">
      {/* Compact Top Switcher Bar: Maya | JARVIS + settings */}
      <div className="flex items-center justify-center gap-1.5 mb-1.5 z-10">
        <div className="flex items-center bg-[#081018] border border-cyan-500/20 rounded-md p-0.5 text-[10px] font-mono">
          {(
            [
              { id: 'new', label: gfLabel },
              { id: 'classic', label: 'JARVIS' },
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

      {/* Clean Static Chamfered AI Card (Zero Background Animation) */}
      <div
        className={`relative w-[210px] sm:w-[248px] h-[156px] sm:h-[176px] overflow-hidden border ${
          visualMode === 'classic'
            ? 'border-cyan-400/35 bg-[#0F233D]'
            : 'border-cyan-500/30 bg-[#050B12]'
        }`}
        style={{
          clipPath:
            'polygon(14px 0, calc(100% - 14px) 0, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0 calc(100% - 14px), 0 14px)',
        }}
      >
        {visualMode === 'new' ? (
          <>
            {!imgErr ? (
              <img
                src={portraitSrc}
                alt={persona.name}
                referrerPolicy="no-referrer"
                onError={() => setImgErr(true)}
                className="absolute inset-0 w-full h-full object-cover object-[center_20%] pointer-events-none select-none"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-lg font-display text-cyan-200">
                {persona.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#050B12]/90 via-[#050B12]/35 to-transparent" />
          </>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none pb-6">
            <div className="w-20 h-20 rounded-full overflow-hidden border border-cyan-400/45 bg-[#0A131E] shadow-lg">
              {!imgErr ? (
                <img
                  src={portraitSrc}
                  alt={persona.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgErr(true)}
                  className="w-full h-full object-cover select-none"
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
                liveConnected || state !== 'standby'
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
