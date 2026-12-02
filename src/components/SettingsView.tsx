import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Cloud,
  Cpu,
  Heart,
  Keyboard,
  Lock,
  LogIn,
  LogOut,
  Mic,
  RotateCcw,
  Shield,
  Sparkles,
  UserCheck,
  Volume2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { BRAND_CONFIG, resolveAppName } from '../config/brand';
import { DEFAULT_JARVIS_VOICE_ID, DEFAULT_MAYA_VOICE_ID } from '../data/defaults';
import {
  AvatarThemeId,
  CharacterVisualMode,
  EmotionEngineSettings,
  EmojiUsageLevel,
  MayaVoiceTimbre,
  NovaSettings,
  PttKeyOption,
} from '../types/stonic';
import {
  DEFAULT_EMOTION_ENGINE_SETTINGS,
  normalizeEmotionEngineSettings,
} from '../utils/emotionEngine';
import { downsampleFloat32To16k } from '../utils/audio';
import {
  extractVoicePrintFromSamples,
  mergeVoicePrints,
} from '../utils/speakerRecognition';

interface SettingsViewProps {
  settings: NovaSettings;
  authUser: User | null;
  authBusy?: boolean;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onUpdateSettings: (patch: Partial<NovaSettings>) => void;
  onOpenDevices?: () => void;
  onLockNow: () => void;
}

export function SettingsView({
  settings,
  authUser,
  authBusy = false,
  onSignInGoogle,
  onSignOutGoogle,
  onUpdateSettings,
  onOpenDevices,
  onLockNow,
}: SettingsViewProps) {
  const enrollVideoRef = useRef<HTMLVideoElement | null>(null);
  const enrollStreamRef = useRef<MediaStream | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollStatus, setEnrollStatus] = useState('');
  const [voiceEnrolling, setVoiceEnrolling] = useState(false);
  const [voiceEnrollStatus, setVoiceEnrollStatus] = useState('');
  const [pinDraft, setPinDraft] = useState(settings.pinCode);
  const [pinSaved, setPinSaved] = useState(false);

  useEffect(() => {
    return () => {
      enrollStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const enrollVoicePrint = async () => {
    if (voiceEnrolling) return;
    setVoiceEnrollStatus('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceEnrollStatus('Microphone access is not available in this browser.');
      return;
    }

    setVoiceEnrolling(true);
    setVoiceEnrollStatus('Listening for 3.5 seconds... Speak naturally in your own voice.');

    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const muteGain = ctx.createGain();
      muteGain.gain.value = 0;
      const chunks: Float32Array[] = [];

      source.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(ctx.destination);

      processor.onaudioprocess = (ev) => {
        chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      };

      await new Promise((resolve) => window.setTimeout(resolve, 3500));

      processor.disconnect();
      source.disconnect();
      muteGain.disconnect();

      let total = 0;
      for (const c of chunks) total += c.length;
      const merged = new Float32Array(total);
      let off = 0;
      for (const c of chunks) {
        merged.set(c, off);
        off += c.length;
      }

      const samples16k = downsampleFloat32To16k(merged, ctx.sampleRate);
      const profile = extractVoicePrintFromSamples(samples16k);
      if (!profile) {
        setVoiceEnrollStatus('Voice was too quiet. Please speak clearly for 3 seconds and try again.');
      } else {
        const mergedProfile = mergeVoicePrints(settings.voicePrint, profile);
        onUpdateSettings({
          voicePrint: mergedProfile,
          autoSpeakerDetection: true,
        });
        setVoiceEnrollStatus(
          `Voiceprint saved (${mergedProfile.pitchHz} Hz · ${mergedProfile.sampleCount} frames). Maya & JARVIS will now recognize you vs other speakers.`
        );
      }
    } catch {
      setVoiceEnrollStatus('Microphone permission denied or unavailable.');
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
      setVoiceEnrolling(false);
    }
  };

  const startFaceEnrollment = async () => {
    setEnrollStatus('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 480, height: 360 },
      });
      enrollStreamRef.current = stream;
      setEnrolling(true);
      setTimeout(() => {
        if (enrollVideoRef.current) {
          enrollVideoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setEnrollStatus('Unable to access webcam. Check browser camera permission.');
    }
  };

  const captureFacePrint = () => {
    if (!enrollVideoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(enrollVideoRef.current, 0, 0, canvas.width, canvas.height);
    const snapshot = canvas.toDataURL('image/jpeg', 0.85);

    onUpdateSettings({
      faceReferenceImage: snapshot,
      faceLockEnabled: true,
    });
    enrollStreamRef.current?.getTracks().forEach((t) => t.stop());
    enrollStreamRef.current = null;
    setEnrolling(false);
    setEnrollStatus('Face Print enrolled locally and Face Lock enabled.');
  };

  const savePin = () => {
    if (!/^\d{6}$/.test(pinDraft)) {
      setEnrollStatus('Passcode must be exactly 6 digits.');
      return;
    }
    onUpdateSettings({ pinCode: pinDraft });
    setPinSaved(true);
    setTimeout(() => setPinSaved(false), 1800);
  };

  const effectiveAppName = resolveAppName(settings.appName);

  return (
    <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
      {/* Application Identity & Branding */}
      <section className="bg-[#0D131F] border border-cyan-500/20 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <img src="/nova-icon.svg" alt={effectiveAppName} className="w-8 h-8 rounded-lg" />
            <div>
              <h2 className="text-base font-display font-semibold text-slate-100">
                Application Identity &amp; Branding
              </h2>
              <p className="text-xs text-slate-400">
                Renaming updates window title, top bar, greetings, splash screen, and AI self-introductions dynamically.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 px-2.5 py-1 rounded-md">
            {effectiveAppName} · {BRAND_CONFIG.version}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-6">
            <label className="block text-xs text-slate-400 mb-1">
              Application Name (Default: {BRAND_CONFIG.defaultAppName})
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={settings.appName}
                onChange={(e) => onUpdateSettings({ appName: e.target.value })}
                placeholder={BRAND_CONFIG.defaultAppName}
                className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/50"
              />
              <button
                type="button"
                onClick={() => onUpdateSettings({ appName: BRAND_CONFIG.defaultAppName })}
                title="Reset to Nova AI"
                className="px-3 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-300 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-6">
            <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#06090F] border border-white/[0.08] cursor-pointer">
              <div>
                <div className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Show Launch Splash Screen</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  Display animated {effectiveAppName} emblem on startup
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showSplashOnLaunch}
                onChange={(e) => onUpdateSettings({ showSplashOnLaunch: e.target.checked })}
                className="w-4 h-4 accent-cyan-500"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Google Account & Cloud Persistence */}
      <section className="bg-[#0D131F] border border-cyan-500/20 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {authUser?.photoURL ? (
            <img
              src={authUser.photoURL}
              alt={authUser.displayName || 'User'}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full border border-cyan-400/40 object-cover shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-base font-display font-semibold text-slate-100 truncate">
              {authUser ? authUser.displayName || 'Signed In' : 'Google Account & Cloud Sync'}
            </h2>
            <p className="text-xs text-slate-400 truncate">
              {authUser
                ? `${authUser.email} · Syncing memories, chats & arcade high scores securely`
                : 'Sign in with Google to save memories, chats, and arcade high scores to your private cloud vault.'}
            </p>
          </div>
        </div>

        {authUser ? (
          <button
            type="button"
            disabled={authBusy}
            onClick={onSignOutGoogle}
            className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 border border-white/10 text-xs font-medium text-slate-200 hover:text-rose-200 flex items-center gap-2 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={authBusy}
            onClick={onSignInGoogle}
            className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-2 shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{authBusy ? 'Connecting...' : 'Sign in with Google'}</span>
          </button>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile, Shortcuts & Awareness Preferences */}
        <section className="bg-[#0D131F] border border-white/[0.08] rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-white/[0.08]">
            <Keyboard className="w-4 h-4 text-sky-400" />
            <h2 className="text-base font-display font-semibold text-slate-100">
              Profile, Push-to-Talk & Awareness
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Your Name</label>
              <input
                type="text"
                value={settings.userName}
                onChange={(e) => onUpdateSettings({ userName: e.target.value })}
                className="w-full bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-400/50"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Main AI Name</label>
              <input
                type="text"
                value={settings.mainAiCustomName}
                placeholder="Default"
                onChange={(e) => onUpdateSettings({ mainAiCustomName: e.target.value })}
                className="w-full bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
              <span className="text-slate-300">Auto-delegate large tasks</span>
              <input
                type="checkbox"
                checked={settings.autoDelegateLargeTasks}
                onChange={(e) => onUpdateSettings({ autoDelegateLargeTasks: e.target.checked })}
                className="w-4 h-4 accent-sky-500"
              />
            </label>
            <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
              <span className="text-slate-300">Auto-learn from Your World</span>
              <input
                type="checkbox"
                checked={settings.autoLearnFromWorld}
                onChange={(e) => onUpdateSettings({ autoLearnFromWorld: e.target.checked })}
                className="w-4 h-4 accent-sky-500"
              />
            </label>
          </div>

          {/* AI Visual Mode & Theme */}
          <div className="pt-2 border-t border-white/[0.06] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                <span>AI Visual &amp; Theme</span>
              </div>
              <div className="flex items-center gap-1 bg-[#06090F] border border-white/10 rounded-lg p-0.5 text-[11px] font-mono">
                {([
                  { id: 'new', label: 'Maya' },
                  { id: 'classic', label: 'JARVIS' },
                ] as Array<{ id: CharacterVisualMode; label: string }>).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onUpdateSettings({ characterVisualMode: mode.id })}
                    className={`px-2.5 py-0.5 rounded uppercase ${
                      settings.characterVisualMode === mode.id
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'celestial-cyan', label: 'Celestial Cyan', dot: '#22d3ee' },
                  { id: 'sakura-rose', label: 'Sakura Rose', dot: '#fb7185' },
                  { id: 'obsidian-gold', label: 'Obsidian Gold', dot: '#f59e0b' },
                  { id: 'emerald-aurora', label: 'Emerald Aurora', dot: '#34d399' },
                ] as { id: AvatarThemeId; label: string; dot: string }[]
              ).map((th) => (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => onUpdateSettings({ avatarTheme: th.id })}
                  className={`px-2.5 py-2 rounded-lg border text-[11px] flex items-center gap-1.5 transition-colors ${
                    settings.avatarTheme === th.id
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-white'
                      : 'bg-[#06090F] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: th.dot }}
                  />
                  <span className="truncate">{th.label}</span>
                </button>
              ))}
            </div>

            {/* JARVIS ElevenLabs Voice ID Override */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="jarvis-voice-id-input"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-200"
                >
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>JARVIS ElevenLabs Voice ID</span>
                </label>
                <span className="text-[10px] font-mono text-slate-400">
                  {settings.jarvisVoiceId?.trim() &&
                  settings.jarvisVoiceId.trim() !== DEFAULT_JARVIS_VOICE_ID
                    ? 'Custom Override'
                    : `Default (${DEFAULT_JARVIS_VOICE_ID.slice(0, 6)}…)`}
                </span>
              </div>
              {(() => {
                const presets = [
                  { label: 'Jarvis Default', id: DEFAULT_JARVIS_VOICE_ID },
                  { label: 'Professional (Daniel · British)', id: 'onwK4e9ZLuTAKqWW03F9' },
                  { label: 'Friendly (Josh · Warm)', id: 'TxGEqnHWrfWFTfGW9XjX' },
                  { label: 'Deep Tactical (Adam)', id: 'pNInz6obpgDQGcFmaJgB' },
                  { label: 'Smooth (Callum)', id: 'N2lVS1w4EtoT3dr4eOWO' },
                  { label: 'Crisp (Arnold)', id: 'VR6AewLTigWG4xSOukaG' },
                ];
                const currentVal = (settings.jarvisVoiceId ?? DEFAULT_JARVIS_VOICE_ID).trim();
                const isPreset = presets.some((p) => p.id === currentVal);
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      aria-label="JARVIS Voice Preset"
                      value={isPreset ? currentVal : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          onUpdateSettings({ jarvisVoiceId: e.target.value });
                        }
                      }}
                      className="sm:col-span-5 bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/50"
                    >
                      {presets.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[#0B1019] text-slate-100">
                          {p.label}
                        </option>
                      ))}
                      {!isPreset && (
                        <option value="__custom__" className="bg-[#0B1019] text-cyan-300">
                          Custom Voice ID
                        </option>
                      )}
                    </select>
                    <div className="sm:col-span-7 flex gap-2">
                      <input
                        id="jarvis-voice-id-input"
                        type="text"
                        value={settings.jarvisVoiceId ?? DEFAULT_JARVIS_VOICE_ID}
                        onChange={(e) =>
                          onUpdateSettings({ jarvisVoiceId: e.target.value.replace(/\s+/g, '') })
                        }
                        placeholder={DEFAULT_JARVIS_VOICE_ID}
                        className="flex-1 min-w-0 bg-[#06090F] border border-white/10 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ jarvisVoiceId: DEFAULT_JARVIS_VOICE_ID })}
                        title={`Reset to default (${DEFAULT_JARVIS_VOICE_ID})`}
                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] text-slate-300 flex items-center gap-1 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Default</span>
                      </button>
                    </div>
                  </div>
                );
              })()}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Pick a preset voice from the dropdown or enter any ElevenLabs Voice ID manually (default: <span className="font-mono text-slate-400">{DEFAULT_JARVIS_VOICE_ID}</span>).
              </p>
            </div>

            {/* Maya Deep Real Voice (ElevenLabs Voice ID) */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="maya-voice-id-input"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-200"
                >
                  <Volume2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>Maya Real Voice (ElevenLabs ID)</span>
                </label>
                <span className="text-[10px] font-mono text-slate-400">
                  {settings.mayaVoiceId?.trim() &&
                  settings.mayaVoiceId.trim() !== DEFAULT_MAYA_VOICE_ID
                    ? 'Custom Override'
                    : 'Sarah · Warm & Deep'}
                </span>
              </div>
              {(() => {
                const mayaPresets = [
                  { label: 'Sarah (Warm & Deep · Default)', id: DEFAULT_MAYA_VOICE_ID },
                  { label: 'Charlotte (Deep & Velvety)', id: 'XB0fDUnXU5powFXDhCwa' },
                  { label: 'Rachel (Deep & Calm)', id: '21m00Tcm4TlvDq8ikWAM' },
                  { label: 'Aria (Expressive & Emotional)', id: '9BWtsMINqrJLrRacOk9x' },
                  { label: 'Matilda (Affectionate & Natural)', id: 'XrExE9yKIg1WjnnlVkGX' },
                ];
                const currentMayaVal = (settings.mayaVoiceId ?? DEFAULT_MAYA_VOICE_ID).trim();
                const isMayaPreset = mayaPresets.some((p) => p.id === currentMayaVal);
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      aria-label="Maya Voice Preset"
                      value={isMayaPreset ? currentMayaVal : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          onUpdateSettings({ mayaVoiceId: e.target.value });
                        }
                      }}
                      className="sm:col-span-5 bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-rose-400/50"
                    >
                      {mayaPresets.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[#0B1019] text-slate-100">
                          {p.label}
                        </option>
                      ))}
                      {!isMayaPreset && (
                        <option value="__custom__" className="bg-[#0B1019] text-rose-300">
                          Custom Voice ID
                        </option>
                      )}
                    </select>
                    <div className="sm:col-span-7 flex gap-2">
                      <input
                        id="maya-voice-id-input"
                        type="text"
                        value={settings.mayaVoiceId ?? DEFAULT_MAYA_VOICE_ID}
                        onChange={(e) =>
                          onUpdateSettings({ mayaVoiceId: e.target.value.replace(/\s+/g, '') })
                        }
                        placeholder={DEFAULT_MAYA_VOICE_ID}
                        className="flex-1 min-w-0 bg-[#06090F] border border-white/10 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-400/50"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ mayaVoiceId: DEFAULT_MAYA_VOICE_ID })}
                        title={`Reset to default (${DEFAULT_MAYA_VOICE_ID})`}
                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] text-slate-300 flex items-center gap-1 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Default</span>
                      </button>
                    </div>
                  </div>
                );
              })()}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Select Maya&apos;s deep human-like ElevenLabs voice or enter a custom Voice ID (default: <span className="font-mono text-slate-400">{DEFAULT_MAYA_VOICE_ID}</span>).
              </p>
            </div>
          </div>

          {/* Advanced Voice Speed, Pitch, Hold/Toggle PTT & Wake Word */}
          <div className="pt-2 border-t border-white/[0.06] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Voice Speed</span>
                  <span className="font-mono text-cyan-300">{settings.voiceSpeed.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.5}
                  step={0.05}
                  value={settings.voiceSpeed}
                  onChange={(e) => onUpdateSettings({ voiceSpeed: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Voice Pitch</span>
                  <span className="font-mono text-cyan-300">{settings.voicePitch.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.25}
                  step={0.05}
                  value={settings.voicePitch}
                  onChange={(e) => onUpdateSettings({ voicePitch: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
                <span className="text-slate-300">Enable Push-to-Talk</span>
                <input
                  type="checkbox"
                  checked={settings.pttEnabled}
                  onChange={(e) => onUpdateSettings({ pttEnabled: e.target.checked })}
                  className="w-4 h-4 accent-sky-500"
                />
              </label>
              <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-[#06090F] border border-white/[0.06] text-xs">
                <span className="text-slate-400 pl-1.5">PTT Mode</span>
                <div className="flex gap-1">
                  {(['hold', 'toggle'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateSettings({ pttMode: m })}
                      className={`px-2.5 py-1 rounded text-[11px] capitalize ${
                        settings.pttMode === m
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Push-to-Talk Shortcut</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {(['Ctrl+Space', 'Space', 'Backquote', 'Alt+V', 'F2'] as PttKeyOption[]).map(
                  (opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onUpdateSettings({ pttKey: opt })}
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-mono transition-colors ${
                        settings.pttKey === opt
                          ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                          : 'bg-white/[0.02] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt === 'Backquote' ? '`' : opt}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
                <span className="text-slate-300">Continuous Listening</span>
                <input
                  type="checkbox"
                  checked={settings.continuousListening}
                  onChange={(e) =>
                    onUpdateSettings({ continuousListening: e.target.checked })
                  }
                  className="w-4 h-4 accent-sky-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
                <span className="text-slate-300">Wake-Word Trigger</span>
                <input
                  type="checkbox"
                  checked={settings.wakeWordEnabled}
                  onChange={(e) => onUpdateSettings({ wakeWordEnabled: e.target.checked })}
                  className="w-4 h-4 accent-sky-500"
                />
              </label>
            </div>

            {settings.wakeWordEnabled && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Wake Word Phrase</label>
                <input
                  type="text"
                  value={settings.wakeWord}
                  onChange={(e) => onUpdateSettings({ wakeWord: e.target.value })}
                  placeholder="Hey Nova"
                  className="w-full bg-[#06090F] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm text-slate-200">Spoken Voice Replies (Gemini TTS)</div>
                <div className="text-xs text-slate-500">Speak answers aloud even in text chat mode</div>
              </div>
              <input
                type="checkbox"
                checked={settings.voiceOutputEnabled}
                onChange={(e) => onUpdateSettings({ voiceOutputEnabled: e.target.checked })}
                className="w-4 h-4 accent-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm text-slate-200">Proactive Awareness Speaking</div>
                <div className="text-xs text-slate-500">Allow {effectiveAppName} to observe screen/cam and speak first</div>
              </div>
              <input
                type="checkbox"
                checked={settings.proactiveSpeak}
                onChange={(e) => onUpdateSettings({ proactiveSpeak: e.target.checked })}
                className="w-4 h-4 accent-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm text-slate-200">Auto-Camera with Live Voice</div>
                <div className="text-xs text-slate-500">Automatically enable webcam when Live mode opens so {effectiveAppName} sees you</div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoCameraWithLive}
                onChange={(e) => onUpdateSettings({ autoCameraWithLive: e.target.checked })}
                className="w-4 h-4 accent-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm text-slate-200">Always-Ask Proactive Questions</div>
                <div className="text-xs text-slate-500">Keep live companion engaged by asking fresh questions during idle pauses</div>
              </div>
              <input
                type="checkbox"
                checked={settings.alwaysAskQuestions}
                onChange={(e) => onUpdateSettings({ alwaysAskQuestions: e.target.checked })}
                className="w-4 h-4 accent-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm text-slate-200">Call Step-Aside Mode</div>
                <div className="text-xs text-slate-500">Automatically shift Notch aside when on a call</div>
              </div>
              <input
                type="checkbox"
                checked={settings.inCallMode}
                onChange={(e) => onUpdateSettings({ inCallMode: e.target.checked })}
                className="w-4 h-4 accent-sky-500"
              />
            </label>

            {onOpenDevices && (
              <button
                type="button"
                onClick={onOpenDevices}
                className="w-full py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-semibold text-cyan-200 flex items-center justify-center gap-2"
              >
                <Cpu className="w-4 h-4" />
                <span>Open Multi-Device, Windows/Android &amp; Smart Home Hub</span>
              </button>
            )}
          </div>
        </section>

        {/* Emotion & Personality Engine */}
        {(() => {
          const emo = normalizeEmotionEngineSettings(settings.emotionEngine);
          const updateEmotion = (patch: Partial<EmotionEngineSettings>) => {
            onUpdateSettings({
              emotionEngine: {
                ...emo,
                ...patch,
              },
            });
          };
          const sliders: Array<{
            key: keyof Pick<
              EmotionEngineSettings,
              | 'emotionIntensityLevel'
              | 'romanticBehaviorLevel'
              | 'playfulnessLevel'
              | 'affectionLevel'
              | 'humorLevel'
              | 'empathyLevel'
            >;
            label: string;
            accent: string;
          }> = [
            { key: 'emotionIntensityLevel', label: 'Emotion Intensity', accent: 'accent-rose-400' },
            { key: 'romanticBehaviorLevel', label: 'Romantic Behavior (GF Mode)', accent: 'accent-pink-400' },
            { key: 'affectionLevel', label: 'Affection Level', accent: 'accent-rose-400' },
            { key: 'playfulnessLevel', label: 'Playfulness Level', accent: 'accent-amber-400' },
            { key: 'humorLevel', label: 'Humor Level', accent: 'accent-cyan-400' },
            { key: 'empathyLevel', label: 'Empathy Level', accent: 'accent-emerald-400' },
          ];
          return (
            <section className="lg:col-span-2 bg-[#0D131F] border border-white/[0.08] rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <Heart className="w-4 h-4 text-rose-400" />
                  <div>
                    <h2 className="font-display font-semibold text-slate-100">
                      Emotion &amp; Personality Engine
                    </h2>
                    <p className="text-xs text-slate-400">
                      Tune Maya&apos;s emotional depth, deep human voice delivery, romantic warmth, and consented memory behavior
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ emotionEngine: DEFAULT_EMOTION_ENGINE_SETTINGS })}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-300 flex items-center gap-1.5 shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Defaults</span>
                </button>
              </div>

              {/* Core Engine & Mode Switches */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
                  <div>
                    <div className="font-medium text-slate-200">Emotion Engine</div>
                    <div className="text-[11px] text-slate-500">Multi-emotion &amp; mood intelligence</div>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Enable Emotion Engine"
                    checked={emo.enabled}
                    onChange={(e) => updateEmotion({ enabled: e.target.checked })}
                    className="w-4 h-4 accent-rose-500"
                  />
                </label>

                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#06090F] border border-white/[0.06] text-xs">
                  <div>
                    <div className="font-medium text-slate-200">Persona Mode</div>
                    <div className="text-[11px] text-slate-500">GF Mode or JARVIS</div>
                  </div>
                  <div className="flex gap-1 bg-white/[0.04] p-0.5 rounded-lg border border-white/10">
                    {(
                      [
                        { id: 'new', label: 'GF' },
                        { id: 'classic', label: 'JARVIS' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateSettings({ characterVisualMode: m.id })}
                        className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                          settings.characterVisualMode === m.id
                            ? 'bg-rose-500/20 text-rose-200'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
                  <div>
                    <div className="font-medium text-slate-200">Voice Emotion</div>
                    <div className="text-[11px] text-slate-500">Emotional prosody &amp; pacing</div>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Enable Voice Emotion"
                    checked={emo.voiceEmotionEnabled}
                    onChange={(e) => updateEmotion({ voiceEmotionEnabled: e.target.checked })}
                    className="w-4 h-4 accent-rose-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
                  <div>
                    <div className="font-medium text-slate-200">Mood Adaptation</div>
                    <div className="text-[11px] text-slate-500">Natural dynamic mood shifts</div>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Enable Mood Adaptation"
                    checked={emo.moodAdaptationEnabled}
                    onChange={(e) => updateEmotion({ moodAdaptationEnabled: e.target.checked })}
                    className="w-4 h-4 accent-cyan-500"
                  />
                </label>
              </div>

              {/* Calibration Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                {sliders.map((slider) => (
                  <div
                    key={slider.key}
                    className="p-3 rounded-xl bg-[#06090F] border border-white/[0.06] space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-medium">{slider.label}</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {emo[slider.key]}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={slider.label}
                      min={0}
                      max={100}
                      step={1}
                      value={emo[slider.key]}
                      onChange={(e) =>
                        updateEmotion({ [slider.key]: Number(e.target.value) })
                      }
                      className={`w-full ${slider.accent}`}
                    />
                  </div>
                ))}
              </div>

              {/* Deep Voice Timbre, Emoji Usage & Emotional Memory Consent */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-[#06090F] border border-white/[0.06] space-y-2">
                  <label className="block text-xs font-medium text-slate-200">
                    Maya Deep Human Voice Timbre
                  </label>
                  <select
                    aria-label="Maya Deep Voice Timbre"
                    value={emo.voiceTimbre}
                    onChange={(e) =>
                      updateEmotion({ voiceTimbre: e.target.value as MayaVoiceTimbre })
                    }
                    className="w-full bg-[#0D131F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-rose-400/50"
                  >
                    <option value="deep_warm">Deep &amp; Warm (Human Female)</option>
                    <option value="velvet_intimate">Deep Velvety Intimate</option>
                    <option value="soft_natural">Soft Natural Conversational</option>
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-[#06090F] border border-white/[0.06] space-y-2">
                  <span className="block text-xs font-medium text-slate-200">Emoji Usage</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['none', 'subtle', 'expressive'] as EmojiUsageLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => updateEmotion({ emojiUsage: lvl })}
                        className={`py-1.5 rounded-lg text-[11px] capitalize border transition-colors ${
                          emo.emojiUsage === lvl
                            ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200 font-medium'
                            : 'bg-white/[0.02] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#06090F] border border-white/[0.06] cursor-pointer text-xs">
                  <div>
                    <div className="font-medium text-slate-200">Emotional Memory</div>
                    <div className="text-[11px] text-slate-500">
                      Remember consented feelings &amp; comforting moments
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Enable Emotional Memory"
                    checked={emo.emotionalMemoryEnabled}
                    onChange={(e) =>
                      updateEmotion({ emotionalMemoryEnabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-emerald-500"
                  />
                </label>
              </div>

              {/* Personality Customization */}
              <div className="space-y-1.5">
                <label
                  htmlFor="maya-personality-custom-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Personality Customization Notes
                </label>
                <textarea
                  id="maya-personality-custom-input"
                  rows={2}
                  value={emo.personalityCustomization}
                  onChange={(e) =>
                    updateEmotion({ personalityCustomization: e.target.value })
                  }
                  placeholder="Optional custom nuances (e.g., extra shy when praised, playful late-night banter, speaks softly when I'm tired)..."
                  className="w-full bg-[#06090F] border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-400/50 resize-none"
                />
              </div>
            </section>
          );
        })()}

        {/* Face Lock & Local Security */}
        <section className="bg-[#0D131F] border border-white/[0.08] rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-400" />
              <h2 className="text-base font-display font-semibold text-slate-100">
                Face Lock & Local Passcode
              </h2>
            </div>
            <button
              type="button"
              onClick={onLockNow}
              className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-slate-100 flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Now</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm text-slate-200">Enable Face Lock</div>
              <div className="text-xs text-slate-500">Off by default. Verifies face via webcam before opening.</div>
            </div>
            <input
              type="checkbox"
              checked={settings.faceLockEnabled}
              onChange={(e) => onUpdateSettings({ faceLockEnabled: e.target.checked })}
              className="w-4 h-4 accent-sky-500"
            />
          </div>

          <div className="p-4 rounded-xl bg-[#06090F] border border-white/[0.06] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300 font-medium">
                {settings.faceReferenceImage ? 'Local Face Print Enrolled' : 'No Face Print Enrolled'}
              </span>
              {!enrolling ? (
                <button
                  type="button"
                  onClick={startFaceEnrollment}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{settings.faceReferenceImage ? 'Re-enroll Face' : 'Enroll Face'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={captureFacePrint}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold"
                >
                  Capture Snapshot
                </button>
              )}
            </div>

            {enrolling && (
              <div className="aspect-[4/3] max-w-xs rounded-lg overflow-hidden border border-white/10">
                <video
                  ref={enrollVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover scale-x-[-1]"
                />
              </div>
            )}

            {settings.faceReferenceImage && !enrolling && (
              <div className="flex items-center gap-3">
                <img
                  src={settings.faceReferenceImage}
                  alt="Enrolled face print preview"
                  className="w-14 h-14 rounded-lg object-cover border border-white/10"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ faceReferenceImage: null, faceLockEnabled: false })
                  }
                  className="text-xs text-rose-400 hover:text-rose-300"
                >
                  Remove Face Print
                </button>
              </div>
            )}

            {enrollStatus && <p className="text-xs text-sky-300">{enrollStatus}</p>}
          </div>

          {/* Owner Voiceprint & Multi-Speaker Recognition */}
          <div className="p-4 rounded-xl bg-[#06090F] border border-cyan-500/20 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <UserCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 truncate">
                    {settings.voicePrint
                      ? `Owner Voiceprint Active (${settings.voicePrint.pitchHz} Hz)`
                      : 'Owner Voiceprint Recognition'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Detects when you vs someone else speaks and protects your memories
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={voiceEnrolling}
                onClick={enrollVoicePrint}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>
                  {voiceEnrolling
                    ? 'Listening...'
                    : settings.voicePrint
                      ? 'Calibrate Voice'
                      : 'Enroll My Voice'}
                </span>
              </button>
            </div>

            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer text-xs">
              <span className="text-slate-300">Auto-detect Owner vs Other Speaker (Voice + Text)</span>
              <input
                type="checkbox"
                checked={settings.autoSpeakerDetection !== false}
                onChange={(e) => onUpdateSettings({ autoSpeakerDetection: e.target.checked })}
                className="w-4 h-4 accent-cyan-500"
              />
            </label>

            {settings.voicePrint && (
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                <span>
                  Trained on {settings.voicePrint.sampleCount} vocal frames · Updated{' '}
                  {new Date(settings.voicePrint.enrolledAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ voicePrint: null });
                    setVoiceEnrollStatus('Voiceprint cleared.');
                  }}
                  className="text-rose-400 hover:text-rose-300"
                >
                  Remove
                </button>
              </div>
            )}

            {voiceEnrollStatus && (
              <p className="text-xs text-cyan-300 leading-relaxed">{voiceEnrollStatus}</p>
            )}
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">6-Digit Backup PIN</label>
            <div className="flex gap-2">
              <input
                type="password"
                maxLength={6}
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-sky-400/50"
              />
              <button
                type="button"
                onClick={savePin}
                className="px-4 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-slate-100 flex items-center gap-1"
              >
                {pinSaved ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : null}
                <span>{pinSaved ? 'Saved' : 'Save PIN'}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
