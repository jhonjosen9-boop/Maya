import { useState, type FormEvent } from 'react';
import {
  Eye,
  Maximize2,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  Video,
} from 'lucide-react';
import { CompanionState, PersonaProfile } from '../types/stonic';

interface NotchBarProps {
  persona: PersonaProfile;
  state: CompanionState;
  inCallMode: boolean;
  screenAwareness: boolean;
  cameraAwareness: boolean;
  liveConnected: boolean;
  latestReply: string;
  onRestoreHud: () => void;
  onToggleLive: () => void;
  onSendCommand: (text: string) => void;
  onToggleInCall: () => void;
}

export function NotchBar({
  persona,
  state,
  inCallMode,
  screenAwareness,
  cameraAwareness,
  liveConnected,
  latestReply,
  onRestoreHud,
  onToggleLive,
  onSendCommand,
  onToggleInCall,
}: NotchBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSendCommand(input.trim());
    setInput('');
  };

  return (
    <div
      className={`fixed top-3 left-1/2 z-50 transition-all duration-300 ease-out ${
        inCallMode
          ? 'translate-x-28 opacity-75'
          : '-translate-x-1/2 opacity-100'
      }`}
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => {
        if (!input) setExpanded(false);
      }}
    >
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="flex items-center gap-3 px-4 py-2 rounded-full bg-black border border-white/15 shadow-2xl text-xs text-slate-200 hover:border-sky-400/40 transition-colors cursor-pointer"
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor:
                state !== 'standby' || liveConnected ? persona.accentColor : '#475569',
            }}
          />
          <span className="font-display font-medium whitespace-nowrap">{persona.name}</span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-slate-400 font-mono whitespace-nowrap">
            {inCallMode
              ? 'Stepped aside for call'
              : state === 'listening'
                ? 'Listening'
                : state === 'speaking'
                  ? 'Speaking'
                  : 'Hover or speak'}
          </span>
        </button>
      ) : (
        <div className="w-[460px] max-w-[92vw] rounded-2xl bg-[#070A10]/95 backdrop-blur-xl border border-white/15 shadow-2xl p-3.5">
          <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={persona.avatarUrl}
                alt={persona.name}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-white/15 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-display font-semibold text-slate-100 truncate">
                  {persona.name} · Floating Notch
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {inCallMode ? 'Auto-shifted aside during active call' : 'Desktop companion active'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {screenAwareness && (
                <span title="Screen Awareness Active" className="p-1.5 text-sky-400">
                  <Eye className="w-3.5 h-3.5" />
                </span>
              )}
              {cameraAwareness && (
                <span title="Camera Awareness Active" className="p-1.5 text-sky-400">
                  <Video className="w-3.5 h-3.5" />
                </span>
              )}
              <button
                type="button"
                onClick={onToggleInCall}
                title="Toggle Call Step-Aside Demo"
                className={`p-1.5 rounded-lg transition-colors ${
                  inCallMode
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/5'
                }`}
              >
                <PhoneCall className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleLive}
                title={liveConnected ? 'Stop Live Voice' : 'Start Live Voice'}
                className={`p-1.5 rounded-lg transition-colors ${
                  liveConnected
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/5'
                }`}
              >
                {liveConnected ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onRestoreHud}
                title="Expand Full HUD"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {latestReply && (
            <p className="mt-2.5 text-xs text-slate-300 leading-relaxed line-clamp-2">
              {latestReply}
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-2.5 flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask ${persona.name} anything...`}
              className="flex-1 bg-white/[0.04] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-medium transition-colors flex items-center gap-1 shrink-0"
            >
              <Send className="w-3 h-3" />
              <span>Send</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
