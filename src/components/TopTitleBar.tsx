import {
  AlertOctagon,
  Compass,
  Cpu,
  CreditCard,
  Eye,
  HelpCircle,
  Layers,
  LogIn,
  MessageSquare,
  Minus,
  Smartphone,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { BRAND_CONFIG } from '../config/brand';
import { PersonaProfile } from '../types/stonic';
import { PWAInstallButton } from './PWAInstallBanner';

export type HeaderModalId = 'feedback' | 'billing' | 'support' | 'explore' | null;

interface TopTitleBarProps {
  appName: string;
  persona: PersonaProfile;
  authUser: User | null;
  awarenessOn: boolean;
  floatingMode: boolean;
  onlineDeviceCount?: number;
  pendingConfirmCount?: number;
  onToggleAwareness: () => void;
  onToggleFloating: () => void;
  onOpenModal: (modal: HeaderModalId) => void;
  onOpenStudio: () => void;
  onSignInGoogle: () => void;
  onOpenProfile: () => void;
  onOpenDevices?: () => void;
  onOpenMobileMode?: () => void;
  onEmergencyStop?: () => void;
  onResetLayout: () => void;
  onLockApp: () => void;
}

export function TopTitleBar({
  appName,
  persona,
  authUser,
  awarenessOn,
  floatingMode,
  onlineDeviceCount = 0,
  pendingConfirmCount = 0,
  onToggleAwareness,
  onToggleFloating,
  onOpenModal,
  onOpenStudio,
  onSignInGoogle,
  onOpenProfile,
  onOpenDevices,
  onOpenMobileMode,
  onEmergencyStop,
  onResetLayout,
  onLockApp,
}: TopTitleBarProps) {
  return (
    <header className="h-11 px-4 border-b border-white/[0.07] bg-[#060A10] flex items-center justify-between gap-4 select-none shrink-0">
      {/* Left: Brand + Quick Links */}
      <div className="flex items-center gap-5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <img
            src="/nova-icon.svg"
            alt={`${appName} icon`}
            className="w-5 h-5 rounded-md shrink-0"
          />
          <span className="font-display font-semibold text-sm text-slate-100 whitespace-nowrap">
            {appName}
          </span>
          <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
            {BRAND_CONFIG.version}
          </span>
        </div>

        <nav className="hidden xl:flex items-center gap-4 text-xs text-slate-400">
          <button
            type="button"
            onClick={() => onOpenModal('feedback')}
            className="flex items-center gap-1.5 hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Feedback</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenModal('billing')}
            className="flex items-center gap-1.5 hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Manage Billing</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenModal('support')}
            className="flex items-center gap-1.5 hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Support</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenModal('explore')}
            className="flex items-center gap-1.5 hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Explore</span>
          </button>
        </nav>
      </div>

      {/* Right: Studio, Devices, Mobile, PWA, Floating, Awareness Switch, Auth/Avatar, Window Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenStudio}
          title="Open Nova Studio (Images, Video, Music, 3D, Maps, 2D Arcade)"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-cyan-200 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 transition-colors whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
          <span>Studio</span>
        </button>

        <PWAInstallButton appName={appName} />

        {onOpenDevices && (
          <button
            type="button"
            onClick={onOpenDevices}
            title="Multi-Device Bridge, Windows/Android & Smart Home"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-slate-200 bg-white/[0.04] hover:bg-cyan-500/15 border border-white/10 transition-colors whitespace-nowrap"
          >
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Devices</span>
            {onlineDeviceCount > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px]">
                {onlineDeviceCount}
              </span>
            )}
            {pendingConfirmCount > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-200 font-mono text-[10px] animate-pulse">
                {pendingConfirmCount}!
              </span>
            )}
          </button>
        )}

        {onOpenMobileMode && (
          <button
            type="button"
            onClick={onOpenMobileMode}
            title="Open Mobile Companion Remote (/mobile)"
            className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-md text-xs text-slate-300 hover:bg-white/[0.06] transition-colors whitespace-nowrap"
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden md:inline">Mobile</span>
          </button>
        )}

        {onEmergencyStop && (onlineDeviceCount > 0 || pendingConfirmCount > 0) && (
          <button
            type="button"
            onClick={onEmergencyStop}
            title="Emergency Stop All Device Automation (Esc)"
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-semibold whitespace-nowrap"
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            <span className="hidden md:inline">E-Stop</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleFloating}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
            floatingMode
              ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
              : 'text-slate-300 hover:bg-white/[0.05]'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden md:inline">Floating</span>
        </button>

        {/* Awareness Toggle Switch */}
        <button
          type="button"
          onClick={onToggleAwareness}
          aria-pressed={awarenessOn}
          className="flex items-center gap-1.5 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap"
        >
          <Eye className={`w-3.5 h-3.5 ${awarenessOn ? 'text-emerald-400' : 'text-slate-500'}`} />
          <span className="hidden sm:inline">Awareness</span>
          <span
            className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${
              awarenessOn ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
            }`}
          >
            <span className="w-3 h-3 rounded-full bg-white shadow" />
          </span>
        </button>

        {/* Auth Sign-In or User Avatar */}
        {!authUser ? (
          <button
            type="button"
            onClick={onSignInGoogle}
            title="Sign in with Google to sync Memories, Chats & High Scores"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-200 bg-white/[0.06] hover:bg-cyan-500/20 border border-white/10 transition-colors shrink-0"
          >
            <LogIn className="w-3 h-3 text-cyan-400" />
            <span className="hidden lg:inline">Sign in</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onOpenProfile}
          title={authUser ? `${authUser.displayName || authUser.email} · Settings` : 'Profile & Settings'}
          className="w-6 h-6 rounded-full overflow-hidden border border-white/20 hover:border-cyan-400 transition-colors shrink-0"
        >
          <img
            src={authUser?.photoURL || persona.avatarUrl}
            alt="User profile"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </button>

        {/* Window Controls */}
        <div className="hidden sm:flex items-center gap-1 pl-2 border-l border-white/[0.08] text-slate-400">
          <button
            type="button"
            onClick={onToggleFloating}
            title="Minimize to Floating Notch"
            className="p-1 hover:text-white hover:bg-white/5 rounded"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onResetLayout}
            title="Reset HUD View"
            className="p-1 hover:text-white hover:bg-white/5 rounded"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onLockApp}
            title={`Lock ${appName}`}
            className="p-1 hover:text-rose-400 hover:bg-white/5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
