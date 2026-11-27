import { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  BatteryCharging,
  Flashlight,
  Lock,
  Mic,
  Monitor,
  Navigation,
  Play,
  Send,
  Share2,
  SkipForward,
  Wifi,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallBanner';

interface MobileCompanionViewProps {
  appName: string;
  personaName: string;
  onExitMobileMode: () => void;
  onSendToAi: (text: string) => void;
}

export function MobileCompanionView({
  appName,
  personaName,
  onExitMobileMode,
  onSendToAi,
}: MobileCompanionViewProps) {
  const [pairingCode, setPairingCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('pair') || '').toUpperCase();
  });
  const [status, setStatus] = useState('Not paired');
  const [voiceInput, setVoiceInput] = useState('');
  const [torchOn, setTorchOn] = useState(false);
  const [batteryInfo, setBatteryInfo] = useState<{ pct: number; charging: boolean } | null>(null);
  const [navDest, setNavDest] = useState('');
  const [alarmText, setAlarmText] = useState('');
  const [alarmMins, setAlarmMins] = useState(10);

  const wsRef = useRef<WebSocket | null>(null);
  const torchStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const navAny = navigator as unknown as {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };
    if (navAny.getBattery) {
      navAny
        .getBattery()
        .then((b) => setBatteryInfo({ pct: Math.round(b.level * 100), charging: b.charging }))
        .catch(() => {});
    }
    return () => {
      wsRef.current?.close();
      torchStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const connectBridge = (code: string) => {
    if (!code.trim()) return;
    wsRef.current?.close();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/device-bridge`);
    wsRef.current = ws;
    setStatus('Pairing...');

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'register_agent',
          pairingCode: code.trim().toUpperCase(),
          deviceId: `pwa-${navigator.userAgent.slice(0, 12).replace(/\W/g, '')}`,
          name: 'Mobile PWA Remote',
          platform: 'mobile-pwa',
          capabilities: ['voice_relay', 'flashlight_toggle', 'open_navigation', 'set_alarm'],
          telemetry: {
            batteryPercent: batteryInfo?.pct ?? 100,
            batteryCharging: batteryInfo?.charging ?? false,
            networkOnline: navigator.onLine,
            networkType: navigator.onLine ? 'Online' : 'Offline',
          },
        })
      );
    };

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data) as { type?: string; error?: string };
      if (msg.type === 'registered') setStatus('Paired & Live');
      else if (msg.type === 'auth_error') setStatus(msg.error || 'Invalid Pairing Code');
      else if (msg.type === 'emergency_stop') setStatus('Emergency Stop Triggered');
    };

    ws.onclose = () => setStatus('Disconnected');
  };

  useEffect(() => {
    if (pairingCode) connectBridge(pairingCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleFlashlight = async () => {
    try {
      if (!torchOn) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        torchStreamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        await track.applyConstraints({
          advanced: [{ torch: true } as MediaTrackConstraintSet],
        });
        setTorchOn(true);
      } else {
        torchStreamRef.current?.getTracks().forEach((t) => t.stop());
        torchStreamRef.current = null;
        setTorchOn(false);
      }
    } catch {
      setStatus('Torch unavailable in this browser');
    }
  };

  const relayCommandToPc = (text: string) => {
    if (!text.trim()) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'voice_relay', name: 'Mobile Remote', text: text.trim() })
      );
    }
    onSendToAi(text.trim());
    setVoiceInput('');
  };

  const sendPcQuickAction = async (command: string, args: Record<string, unknown> = {}) => {
    await fetch('/api/device/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, args, targetPlatform: 'windows' }),
    });
  };

  const scheduleLocalReminder = () => {
    const label = alarmText.trim() || `${appName} Reminder`;
    window.setTimeout(() => {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(appName, { body: label });
      }
      onSendToAi(`Reminder triggered: ${label}`);
    }, Math.max(1, alarmMins) * 60 * 1000);
    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
    setAlarmText('');
    setStatus(`Reminder set for ${alarmMins} min`);
  };

  return (
    <div className="min-h-screen bg-[#04080D] text-slate-100 p-4 max-w-md mx-auto flex flex-col gap-4">
      <header className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <img src="/nova-icon.svg" alt={appName} className="w-8 h-8 rounded-lg" />
          <div>
            <div className="text-sm font-display font-semibold">{appName} Mobile</div>
            <div className="text-[11px] font-mono text-cyan-300">{status}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton appName={appName} />
          <button
            type="button"
            onClick={onExitMobileMode}
            className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-xs text-slate-200"
          >
            Full HUD
          </button>
        </div>
      </header>

      {/* Pairing */}
      <section className="p-3.5 rounded-2xl bg-[#0B121D] border border-white/10 space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Pair with Desktop / {personaName}</span>
          <span className="flex items-center gap-2 font-mono text-[11px] text-emerald-300">
            <BatteryCharging className="w-3.5 h-3.5" />
            {batteryInfo ? `${batteryInfo.pct}%` : 'Ready'}
            <Wifi className="w-3.5 h-3.5 text-cyan-400" />
          </span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={pairingCode}
            onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
            placeholder="NOVA-XXXXXX"
            className="flex-1 bg-[#050910] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-cyan-200"
          />
          <button
            type="button"
            onClick={() => connectBridge(pairingCode)}
            className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold"
          >
            Connect
          </button>
        </div>
      </section>

      {/* Voice / Command Relay */}
      <section className="p-3.5 rounded-2xl bg-[#0B121D] border border-white/10 space-y-2.5">
        <div className="text-xs font-medium text-slate-200">Voice &amp; Command to {personaName}</div>
        <div className="flex gap-2">
          <input
            type="text"
            value={voiceInput}
            onChange={(e) => setVoiceInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') relayCommandToPc(voiceInput);
            }}
            placeholder="Speak or type command for PC / AI..."
            className="flex-1 bg-[#050910] border border-white/10 rounded-xl px-3 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => relayCommandToPc(voiceInput)}
            className="px-3 py-2 rounded-xl bg-cyan-500 text-slate-950"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Quick Phone & PC Actions */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => void toggleFlashlight()}
          className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            torchOn
              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
              : 'bg-[#0B121D] border-white/10 text-slate-200'
          }`}
        >
          <Flashlight className="w-4 h-4 text-amber-300" />
          <span>Flashlight {torchOn ? 'ON' : 'OFF'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (navigator.share) {
              void navigator.share({ title: appName, text: `Connected to ${appName}`, url: window.location.href });
            }
          }}
          className="p-3 rounded-xl bg-[#0B121D] border border-white/10 text-xs font-medium flex items-center gap-2 text-slate-200"
        >
          <Share2 className="w-4 h-4 text-cyan-400" />
          <span>Share</span>
        </button>

        <button
          type="button"
          onClick={() => void sendPcQuickAction('screenshot')}
          className="p-3 rounded-xl bg-[#0B121D] border border-white/10 text-xs font-medium flex items-center gap-2 text-slate-200"
        >
          <Monitor className="w-4 h-4 text-sky-400" />
          <span>PC Screenshot</span>
        </button>

        <button
          type="button"
          onClick={() => void sendPcQuickAction('lock_windows')}
          className="p-3 rounded-xl bg-[#0B121D] border border-white/10 text-xs font-medium flex items-center gap-2 text-slate-200"
        >
          <Lock className="w-4 h-4 text-rose-400" />
          <span>Lock Windows</span>
        </button>

        <button
          type="button"
          onClick={() => void sendPcQuickAction('mute_toggle')}
          className="p-3 rounded-xl bg-[#0B121D] border border-white/10 text-xs font-medium flex items-center gap-2 text-slate-200"
        >
          <Play className="w-4 h-4 text-emerald-400" />
          <span>PC Mute/Play</span>
        </button>

        <button
          type="button"
          onClick={() => relayCommandToPc('Give me my daily briefing now')}
          className="p-3 rounded-xl bg-[#0B121D] border border-white/10 text-xs font-medium flex items-center gap-2 text-slate-200"
        >
          <SkipForward className="w-4 h-4 text-purple-400" />
          <span>Daily Briefing</span>
        </button>
      </section>

      {/* Navigation & Reminder */}
      <section className="p-3.5 rounded-2xl bg-[#0B121D] border border-white/10 space-y-3">
        <div className="flex gap-2">
          <input
            type="text"
            value={navDest}
            onChange={(e) => setNavDest(e.target.value)}
            placeholder="Navigate destination..."
            className="flex-1 bg-[#050910] border border-white/10 rounded-xl px-3 py-2 text-xs"
          />
          <a
            href={`https://maps.google.com/?q=${encodeURIComponent(navDest || 'Nearby')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-xl bg-white/10 text-xs flex items-center gap-1 text-cyan-300"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Go</span>
          </a>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={alarmText}
            onChange={(e) => setAlarmText(e.target.value)}
            placeholder="Reminder note..."
            className="flex-1 bg-[#050910] border border-white/10 rounded-xl px-3 py-2 text-xs"
          />
          <input
            type="number"
            min={1}
            max={180}
            value={alarmMins}
            onChange={(e) => setAlarmMins(Number(e.target.value) || 5)}
            className="w-16 bg-[#050910] border border-white/10 rounded-xl px-2 py-2 text-xs font-mono text-center"
          />
          <button
            type="button"
            onClick={scheduleLocalReminder}
            className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-semibold flex items-center gap-1"
          >
            <AlarmClock className="w-3.5 h-3.5" />
            <span>Set</span>
          </button>
        </div>
      </section>

      <div className="text-center text-[11px] text-slate-500 flex items-center justify-center gap-1 pt-2">
        <Mic className="w-3 h-3 text-cyan-400" />
        <span>Connected to {appName} Neural Bridge</span>
      </div>
    </div>
  );
}
