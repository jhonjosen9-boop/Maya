import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Box,
  FileAudio,
  Film,
  Gamepad2,
  Image as ImageIcon,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Minus,
  Music,
  X,
} from 'lucide-react';
import type { StudioTab, WindowState } from '../../types/stonic';
import { CreativeMediaStudio } from './CreativeMediaStudio';
import { MapsExplorerView } from './MapsExplorerView';
import { NovaArcadeGame } from './NovaArcadeGame';
import { ThreeSceneStudio } from './ThreeSceneStudio';

interface StudioModalProps {
  open: boolean;
  activeTab: StudioTab;
  authUser: User | null;
  windowState?: WindowState;
  onWindowStateChange?: (next: WindowState) => void;
  onChangeTab: (tab: StudioTab) => void;
  onClose: () => void;
  onSendTranscriptToChat: (text: string) => void;
  onAskNovaWithMaps: (query: string, latLng?: { latitude: number; longitude: number }) => void;
}

export function StudioModal({
  open,
  activeTab,
  authUser,
  windowState,
  onWindowStateChange,
  onChangeTab,
  onClose,
  onSendTranscriptToChat,
  onAskNovaWithMaps,
}: StudioModalProps) {
  const [internalWindowState, setInternalWindowState] = useState<WindowState>('normal');
  const currentWindowState = windowState ?? internalWindowState;
  const setWindowState = (next: WindowState) => {
    if (onWindowStateChange) onWindowStateChange(next);
    else setInternalWindowState(next);
  };

  if (!open) return null;

  const tabs: { id: StudioTab; label: string; icon: typeof ImageIcon }[] = [
    { id: 'image', label: 'Images', icon: ImageIcon },
    { id: 'video', label: 'Video & Animate', icon: Film },
    { id: 'music', label: 'Music', icon: Music },
    { id: 'scenes3d', label: '3D Studio', icon: Box },
    { id: 'maps', label: 'Google Maps', icon: MapIcon },
    { id: 'game', label: '2D Arcade', icon: Gamepad2 },
  ];

  const isMaximized = currentWindowState === 'maximized';
  const isMinimized = currentWindowState === 'minimized';

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 left-4 z-[75] bg-[#070E18]/95 border border-cyan-500/40 rounded-xl px-3.5 py-2 shadow-2xl flex items-center gap-3 backdrop-blur-md">
        <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
        <span className="text-xs font-mono text-cyan-200 uppercase tracking-wider">
          STUDIO · {activeTab}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setWindowState('normal')}
            title="Restore Studio"
            className="px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-[11px] font-mono text-cyan-200"
          >
            Restore
          </button>
          <button
            type="button"
            onClick={() => setWindowState('maximized')}
            title="Maximize Studio"
            className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Studio"
            className="p-1 rounded hover:bg-rose-500/20 text-slate-300 hover:text-rose-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-[75] bg-black/80 flex items-center justify-center ${
        isMaximized ? 'p-1 sm:p-2' : 'p-2 sm:p-5'
      }`}
    >
      <div
        className={`bg-[#070E18] border border-cyan-500/30 shadow-2xl flex flex-col overflow-hidden transition-all ${
          isMaximized ? 'w-full h-full rounded-xl' : 'w-full max-w-6xl h-[90vh] rounded-2xl'
        }`}
      >
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.08] bg-[#060B12] shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                    activeTab === t.id
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                      : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onChangeTab('image')}
              title="Audio Transcribe inside Media Hub"
              className="hidden"
            >
              <FileAudio className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setWindowState('minimized')}
              title="Minimize Studio"
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/10 text-slate-300 hover:text-white"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setWindowState(isMaximized ? 'normal' : 'maximized')}
              title={isMaximized ? 'Restore Studio' : 'Maximize Studio'}
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/10 text-slate-300 hover:text-white"
            >
              {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Studio"
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 text-slate-300 hover:text-rose-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 p-4 overflow-hidden">
          {(activeTab === 'image' || activeTab === 'video' || activeTab === 'music') && (
            <CreativeMediaStudio
              initialTab={activeTab}
              onSendTranscriptToChat={(text) => {
                onSendTranscriptToChat(text);
                onClose();
              }}
            />
          )}
          {activeTab === 'scenes3d' && <ThreeSceneStudio />}
          {activeTab === 'maps' && (
            <MapsExplorerView
              onAskNovaWithMaps={(q, ll) => {
                onAskNovaWithMaps(q, ll);
                onClose();
              }}
            />
          )}
          {activeTab === 'game' && <NovaArcadeGame authUser={authUser} />}
        </div>
      </div>
    </div>
  );
}
