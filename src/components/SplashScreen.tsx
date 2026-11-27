import { useEffect } from 'react';

interface SplashScreenProps {
  appName: string;
  personaName: string;
  onComplete: () => void;
}

export function SplashScreen({ appName, personaName, onComplete }: SplashScreenProps) {
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 1100);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <div
      onClick={onComplete}
      role="status"
      aria-label={`Starting ${appName}`}
      className="fixed inset-0 z-[60] bg-[#04080D] flex flex-col items-center justify-center px-6 cursor-pointer select-none"
    >
      <div className="relative flex flex-col items-center text-center">
        {/* Ambient radial halo */}
        <div
          aria-hidden="true"
          className="absolute -inset-12 rounded-full bg-cyan-500/15 blur-3xl animate-pulse"
        />

        {/* Custom Nova AI Emblem */}
        <div className="relative w-20 h-20 rounded-2xl border border-cyan-400/35 bg-[#071019] p-3 shadow-2xl shadow-cyan-500/15 flex items-center justify-center">
          <img src="/nova-icon.svg" alt={`${appName} emblem`} className="w-full h-full" />
        </div>

        <h1 className="relative mt-5 text-2xl font-display font-semibold tracking-tight text-slate-100">
          {appName}
        </h1>
        <p className="relative mt-1.5 text-xs font-mono tracking-[0.2em] text-cyan-300/90 uppercase">
          Initializing {personaName} Neural Core
        </p>

        <div className="relative mt-5 w-44 h-1 rounded-full bg-white/[0.08] overflow-hidden">
          <div className="h-full bg-gradient-to-r from-cyan-400 to-sky-500 animate-[pulse_0.9s_ease-in-out_infinite] w-full" />
        </div>

        <span className="relative mt-3 text-[11px] text-slate-500">
          Click anywhere to enter immediately
        </span>
      </div>
    </div>
  );
}
