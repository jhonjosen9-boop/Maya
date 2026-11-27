import type { User } from 'firebase/auth';
import {
  Box,
  FileAudio,
  Film,
  Gamepad2,
  Image as ImageIcon,
  Map as MapIcon,
  Music,
  X,
} from 'lucide-react';
import type { StudioTab } from '../../types/stonic';
import { CreativeMediaStudio } from './CreativeMediaStudio';
import { MapsExplorerView } from './MapsExplorerView';
import { NovaArcadeGame } from './NovaArcadeGame';
import { ThreeSceneStudio } from './ThreeSceneStudio';

interface StudioModalProps {
  open: boolean;
  activeTab: StudioTab;
  authUser: User | null;
  onChangeTab: (tab: StudioTab) => void;
  onClose: () => void;
  onSendTranscriptToChat: (text: string) => void;
  onAskNovaWithMaps: (query: string, latLng?: { latitude: number; longitude: number }) => void;
}

export function StudioModal({
  open,
  activeTab,
  authUser,
  onChangeTab,
  onClose,
  onSendTranscriptToChat,
  onAskNovaWithMaps,
}: StudioModalProps) {
  if (!open) return null;

  const tabs: { id: StudioTab; label: string; icon: typeof ImageIcon }[] = [
    { id: 'image', label: 'Images', icon: ImageIcon },
    { id: 'video', label: 'Video & Animate', icon: Film },
    { id: 'music', label: 'Music', icon: Music },
    { id: 'scenes3d', label: '3D Studio', icon: Box },
    { id: 'maps', label: 'Google Maps', icon: MapIcon },
    { id: 'game', label: '2D Arcade', icon: Gamepad2 },
  ];

  return (
    <div className="fixed inset-0 z-[75] bg-black/80 flex items-center justify-center p-2 sm:p-5">
      <div className="w-full max-w-6xl h-[90vh] bg-[#070E18] border border-cyan-500/30 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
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

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Studio"
            className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 text-slate-300 hover:text-rose-200"
          >
            <X className="w-4 h-4" />
          </button>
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
