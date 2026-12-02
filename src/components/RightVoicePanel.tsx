import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Activity,
  ArrowRight,
  AudioLines,
  Bot,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  CloudRain,
  Compass,
  Copy,
  Database,
  Droplets,
  Edit3,
  ExternalLink,
  FileAudio,
  Flame,
  Gauge,
  Heart,
  History,
  ImagePlus,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Moon,
  Paperclip,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChatMessage,
  ChatModelTier,
  CompanionState,
  EmotionEngineSettings,
  EmotionalState,
  ExecutedAction,
  JarvisTtsTelemetrySnapshot,
  PersonaProfile,
  SpeakerType,
  SubAgentTask,
  SystemLogEntry,
  VirtualFile,
  VoiceCommandEntry,
  WindowState,
} from '../types/stonic';
import { analyzeMayaEmotions, MAYA_MOODS, type MayaMoodId } from '../utils/emotionAnalyzer';
import { EMOTION_CATALOG, formatIntensityBandLabel } from '../utils/emotionEngine';

export type RightPanelTab =
  | 'chats'
  | 'emotions'
  | 'mood-graph'
  | 'logs'
  | 'notes'
  | 'tasks'
  | 'vox';

interface MoodChartPoint {
  index: number;
  timeLabel: string;
  fullTime: string;
  moodId: MayaMoodId;
  moodLabel: string;
  banglaLabel: string;
  dotColor: string;
  shifted: boolean;
  intensity: number;
  affection: number;
  care: number;
  playfulness: number;
  longing: number;
  anger: number;
  triggerText: string;
}

const SIGNAL_SERIES = [
  { key: 'affection', label: 'Affection', color: '#fb7185' },
  { key: 'care', label: 'Care', color: '#34d399' },
  { key: 'playfulness', label: 'Playfulness', color: '#fbbf24' },
  { key: 'longing', label: 'Obhiman', color: '#c084fc' },
  { key: 'anger', label: 'Rag / Anger', color: '#f87171' },
] as const;

type SignalKey = (typeof SIGNAL_SERIES)[number]['key'];

function MoodGraphTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: MoodChartPoint; name?: string; value?: number; color?: string }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  return (
    <div className="bg-[#050B12]/95 border border-white/15 rounded-xl px-3 py-2.5 shadow-xl text-[11px] max-w-[235px] space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-100 flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: point.dotColor }}
          />
          <span>{point.moodLabel}</span>
        </span>
        <span className="font-mono text-[10px] text-slate-400 tabular-nums">{point.fullTime}</span>
      </div>
      <div className="text-[10px] text-slate-400">
        {point.banglaLabel}
        <span aria-hidden="true"> · </span>
        <span className="font-mono text-slate-200 tabular-nums">{point.intensity}% intensity</span>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 pt-1 border-t border-white/[0.08] font-mono text-[10px] tabular-nums">
        <span className="text-rose-300">Affection: {point.affection}%</span>
        <span className="text-emerald-300">Care: {point.care}%</span>
        <span className="text-amber-300">Playful: {point.playfulness}%</span>
        <span className="text-violet-300">Obhiman: {point.longing}%</span>
        <span className="text-red-300">Rag: {point.anger}%</span>
      </div>
      {point.triggerText && (
        <div className="text-[10px] text-slate-400 truncate pt-1 border-t border-white/[0.06]">
          Trigger: <span className="text-slate-300">{point.triggerText}</span>
        </div>
      )}
    </div>
  );
}

function renderMoodIcon(moodId: MayaMoodId, className = 'w-3.5 h-3.5') {
  switch (moodId) {
    case 'affectionate':
    case 'romantic':
      return <Heart className={className} />;
    case 'playful':
    case 'cheerful':
    case 'happy':
      return <Smile className={className} />;
    case 'crying':
      return <Droplets className={className} />;
    case 'quiet':
    case 'sad':
    case 'nostalgic':
      return <CloudRain className={className} />;
    case 'frustrated':
    case 'serious':
      return <Zap className={className} />;
    case 'worried':
    case 'motivated':
    case 'curious':
      return <Sparkles className={className} />;
    case 'excited':
    case 'energetic':
      return <Flame className={className} />;
    case 'shy':
      return <Heart className={className} />;
    case 'calm':
    case 'peaceful':
    case 'thoughtful':
    case 'sleepy':
    default:
      return <Moon className={className} />;
  }
}

interface RightVoicePanelProps {
  persona: PersonaProfile;
  userName: string;
  chatModelTier: ChatModelTier;
  onChangeChatModelTier: (tier: ChatModelTier) => void;
  autoDelegateLargeTasks: boolean;
  targetAgent: 'main' | 'sub';
  messages: ChatMessage[];
  logs: SystemLogEntry[];
  subTasks: SubAgentTask[];
  files: VirtualFile[];
  voiceHistory: VoiceCommandEntry[];
  voiceModeLabel: string;
  isSending: boolean;
  pttActive: boolean;
  pttMode?: 'hold' | 'toggle';
  hasAwarenessStream: boolean;
  liveConnected: boolean;
  micMuted: boolean;
  cameraAwareness: boolean;
  companionState: CompanionState;
  liveInputTranscript: string;
  liveOutputTranscript: string;
  onChangeTargetAgent: (target: 'main' | 'sub') => void;
  onToggleAutoDelegate: () => void;
  onRenameMainAi: (name: string) => void;
  speechLang: 'en-US' | 'bn-BD';
  onToggleSpeechLang: () => void;
  onSendCommand: (text: string, withSnapshot?: boolean, uploadedImageBase64?: string) => void;
  onTranscribeAudioFile: (audioBase64: string, mimeType: string, fileName: string) => Promise<void>;
  onTogglePtt: () => void;
  onPttPressStart?: () => void;
  onPttPressEnd?: () => void;
  onToggleLive: () => void;
  onToggleMicMute: () => void;
  onToggleCamera: () => void;
  onStopSpeaking: () => void;
  onOpenInBrowser: (action: ExecutedAction) => void;
  onClearChat: () => void;
  onClearVoiceHistory?: () => void;
  onOpenSkills: () => void;
  onSaveNote: (name: string, content: string) => void;
  onSpeakMessage: (text: string) => void;
  onTriggerBriefing?: () => void;
  jarvisTelemetry?: JarvisTtsTelemetrySnapshot | null;
  onRefreshJarvisTelemetry?: () => void;
  windowState?: WindowState;
  onWindowStateChange?: (next: WindowState) => void;
  isDetached?: boolean;
  onDockWindow?: () => void;
  onHeaderPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  activeTab?: RightPanelTab;
  onTabChange?: (tab: RightPanelTab) => void;
  activeSpeaker?: { type: SpeakerType; name: string };
  onChangeActiveSpeaker?: (next: { type: SpeakerType; name: string }) => void;
  hasVoicePrint?: boolean;
  emotionalState?: EmotionalState | null;
  emotionSettings?: EmotionEngineSettings | null;
}

export function RightVoicePanel({
  persona,
  userName,
  chatModelTier,
  onChangeChatModelTier,
  autoDelegateLargeTasks,
  targetAgent,
  messages,
  logs,
  subTasks,
  files,
  voiceHistory,
  voiceModeLabel,
  isSending,
  pttActive,
  pttMode = 'hold',
  hasAwarenessStream,
  liveConnected,
  micMuted,
  cameraAwareness,
  companionState,
  liveInputTranscript,
  liveOutputTranscript,
  onChangeTargetAgent,
  onToggleAutoDelegate,
  onRenameMainAi,
  speechLang,
  onToggleSpeechLang,
  onSendCommand,
  onTranscribeAudioFile,
  onTogglePtt,
  onPttPressStart,
  onPttPressEnd,
  onToggleLive,
  onToggleMicMute,
  onToggleCamera,
  onStopSpeaking,
  onOpenInBrowser,
  onClearChat,
  onClearVoiceHistory,
  onOpenSkills,
  onSaveNote,
  onSpeakMessage,
  onTriggerBriefing,
  jarvisTelemetry,
  onRefreshJarvisTelemetry,
  windowState,
  onWindowStateChange,
  isDetached = false,
  onDockWindow,
  onHeaderPointerDown,
  activeTab,
  onTabChange,
  activeSpeaker,
  onChangeActiveSpeaker,
  hasVoicePrint = false,
  emotionalState = null,
  emotionSettings = null,
}: RightVoicePanelProps) {
  const [internalTab, setInternalTab] = useState<RightPanelTab>('chats');
  const [internalWindowState, setInternalWindowState] = useState<WindowState>('normal');
  const tab = activeTab ?? internalTab;
  const setTab = (next: RightPanelTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const currentWindowState = windowState ?? internalWindowState;
  const setWindowState = (next: WindowState) => {
    setInternalWindowState(next);
    onWindowStateChange?.(next);
  };
  const expanded = currentWindowState === 'maximized';
  const minimized = currentWindowState === 'minimized';
  const [input, setInput] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [speakerFilter, setSpeakerFilter] = useState<'all' | 'owner' | 'guest'>('all');
  const [guestNameDraft, setGuestNameDraft] = useState('Guest');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingUploadImg, setPendingUploadImg] = useState<string | null>(null);
  const [transcribingAudio, setTranscribingAudio] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [editingMainName, setEditingMainName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [moodChartMode, setMoodChartMode] = useState<'signals' | 'intensity'>('signals');
  const [visibleSignals, setVisibleSignals] = useState<Record<SignalKey, boolean>>({
    affection: true,
    care: true,
    playfulness: true,
    longing: true,
    anger: true,
  });
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const lastMessage = messages[messages.length - 1];
  const lastMessageText = lastMessage?.text || '';
  const isLastMessageStreaming = Boolean(lastMessage?.isStreaming);

  useEffect(() => {
    if (activeSpeaker?.type === 'guest' && activeSpeaker.name) {
      setGuestNameDraft(activeSpeaker.name);
    }
  }, [activeSpeaker?.type, activeSpeaker?.name]);

  useEffect(() => {
    if (tab === 'chats' && !searchQuery.trim() && speakerFilter === 'all') {
      chatEndRef.current?.scrollIntoView({
        behavior: isLastMessageStreaming ? 'auto' : 'smooth',
        block: 'end',
      });
    }
  }, [tab, messages.length, lastMessageText, isLastMessageStreaming, liveInputTranscript, liveOutputTranscript, searchQuery, speakerFilter]);

  const hasGuestMessages = useMemo(
    () => messages.some((m) => m.speakerType === 'guest'),
    [messages]
  );

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (speakerFilter === 'owner' && m.speakerType === 'guest') return false;
      if (speakerFilter === 'guest' && m.speakerType !== 'guest') return false;
      if (q && !m.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [messages, searchQuery, speakerFilter]);

  const emotionSnapshot = useMemo(
    () => analyzeMayaEmotions(messages, emotionalState, emotionSettings),
    [messages, emotionalState, emotionSettings]
  );

  const moodChartData = useMemo<MoodChartPoint[]>(() => {
    return emotionSnapshot.chartLogs.map((entry, idx) => {
      const date = new Date(entry.timestamp);
      const timeLabel = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const fullTime = date.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      return {
        index: idx + 1,
        timeLabel: `${idx + 1}. ${timeLabel}`,
        fullTime,
        moodId: entry.mood.id,
        moodLabel: entry.mood.label,
        banglaLabel: entry.mood.banglaLabel,
        dotColor: entry.mood.dotColor,
        shifted: entry.shifted,
        intensity: entry.intensity,
        affection: entry.dimensions.affection,
        care: entry.dimensions.care,
        playfulness: entry.dimensions.playfulness,
        longing: entry.dimensions.longing,
        anger: entry.dimensions.anger,
        triggerText: entry.triggerText,
      };
    });
  }, [emotionSnapshot.chartLogs]);

  const moodDistribution = useMemo(() => {
    const counts: Partial<Record<MayaMoodId, number>> = {};
    for (const pt of moodChartData) {
      counts[pt.moodId] = (counts[pt.moodId] || 0) + 1;
    }
    const total = Math.max(1, moodChartData.length);
    return (Object.keys(MAYA_MOODS) as MayaMoodId[])
      .map((id) => ({
        meta: MAYA_MOODS[id],
        count: counts[id] || 0,
        pct: Math.round(((counts[id] || 0) / total) * 100),
      }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [moodChartData]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !pendingUploadImg) || isSending) return;
    onSendCommand(
      input.trim() || 'Look at this image and help me.',
      false,
      pendingUploadImg || undefined
    );
    setInput('');
    setPendingUploadImg(null);
  };

  const handleImagePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingUploadImg(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAudioPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTranscribingAudio(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        if (typeof reader.result === 'string') {
          const base64 = reader.result.split(',')[1] || '';
          if (base64) {
            await onTranscribeAudioFile(base64, file.type || 'audio/mp3', file.name);
          }
        }
      } finally {
        setTranscribingAudio(false);
      }
    };
    reader.onerror = () => setTranscribingAudio(false);
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveNote = () => {
    if (!noteTitle.trim() && !noteBody.trim()) return;
    const title =
      noteTitle.trim() ||
      `Note_${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.txt`;
    onSaveNote(title.endsWith('.txt') ? title : `${title}.txt`, noteBody.trim());
    setNoteTitle('');
    setNoteBody('');
  };

  const showStickyAiTopBar =
    liveConnected ||
    companionState === 'speaking' ||
    companionState === 'listening' ||
    companionState === 'observing' ||
    cameraAwareness ||
    expanded;

  return (
    <aside
      className={`bg-[#070D14]/95 border border-cyan-500/20 rounded-xl flex flex-col overflow-hidden ${
        expanded
          ? 'fixed inset-4 sm:inset-6 z-40 shadow-2xl'
          : minimized
            ? 'h-auto shrink-0'
            : 'h-full min-h-0'
      }`}
      style={
        expanded
          ? undefined
          : {
              clipPath:
                'polygon(12px 0, calc(100% - 12px) 0, 100% 12px, 100% calc(100% - 12px), calc(100% - 12px) 100%, 12px 100%, 0 calc(100% - 12px), 0 12px)',
            }
      }
    >
      {/* Top Panel Bar: CHATS | EMOTION LOG | LOGS | NOTES | TASKS | VOX */}
      <div
        onPointerDown={onHeaderPointerDown}
        className={`flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.06] gap-2 ${
          onHeaderPointerDown ? 'cursor-grab active:cursor-grabbing select-none' : ''
        }`}
      >
        <div className="flex items-center gap-2.5 text-[11px] font-mono overflow-x-auto">
          {(
            [
              { id: 'chats', label: 'CHATS' },
              { id: 'emotions', label: 'EMOTION LOG' },
              { id: 'mood-graph', label: 'MOOD GRAPH' },
              { id: 'logs', label: 'LOGS' },
              { id: 'notes', label: 'NOTES' },
              { id: 'tasks', label: 'TASKS' },
              { id: 'vox', label: 'VOX' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (minimized) setWindowState('normal');
              }}
              className={`pb-0.5 border-b-2 transition-colors tracking-wider whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                tab === t.id
                  ? 'text-cyan-300 border-cyan-400 font-semibold'
                  : 'text-slate-500 border-transparent hover:text-slate-200'
              }`}
            >
              {t.id === 'emotions' && (
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: emotionSnapshot.currentMood.dotColor }}
                />
              )}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-0.5 text-slate-400 shrink-0">
          {tab === 'chats' && (
            <button
              type="button"
              onClick={() => {
                setSearchOpen((s) => !s);
                if (minimized) setWindowState('normal');
              }}
              title="Search Chat History"
              className={`p-1 rounded hover:bg-white/5 ${
                searchOpen ? 'text-cyan-300' : 'hover:text-white'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClearChat}
            title="New Conversation"
            className="p-1 rounded hover:bg-white/5 hover:text-white"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('logs');
              if (minimized) setWindowState('normal');
            }}
            title="View Activity Logs"
            className="p-1 rounded hover:bg-white/5 hover:text-white"
          >
            <History className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenSkills}
            title="Open Skills & App Terminal"
            className="p-1 rounded hover:bg-white/5 hover:text-white"
          >
            <Terminal className="w-3.5 h-3.5" />
          </button>
          {isDetached && onDockWindow && (
            <button
              type="button"
              onClick={onDockWindow}
              title="Dock back into Workspace Grid"
              className="p-1 rounded text-cyan-300 hover:text-white hover:bg-cyan-500/15"
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setWindowState(minimized ? 'normal' : 'minimized')}
            title={minimized ? 'Restore Panel' : 'Minimize Panel'}
            className="p-1 rounded hover:bg-white/5 hover:text-white"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setWindowState(expanded ? 'normal' : 'maximized')}
            title={expanded ? 'Restore Panel' : 'Maximize Panel'}
            className="p-1 rounded hover:bg-white/5 hover:text-white"
          >
            {expanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClearChat}
            title="Clear Messages"
            className="p-1 rounded hover:bg-white/5 hover:text-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!minimized && (
        <>
      {/* Sticky Top AI Voice & Camera Status Strip (kotha bolar somoy AI part upore thakbe) */}
      {tab === 'chats' && showStickyAiTopBar && (
        <div className="px-3.5 py-2 bg-[#0A1522] border-b border-cyan-500/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={persona.avatarUrl}
              alt={persona.name}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full object-cover border border-cyan-400/50 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-100 truncate">
                {persona.name}
              </div>
              <div className="text-[10px] font-mono text-cyan-300 truncate">
                {micMuted
                  ? 'Mic Muted'
                  : companionState === 'speaking'
                    ? 'Speaking...'
                    : companionState === 'listening'
                      ? 'Listening...'
                      : cameraAwareness
                        ? 'Camera Watching'
                        : liveConnected
                          ? 'Live Active'
                          : 'Ready'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleLive}
              title={liveConnected ? 'Live ON' : 'Start Live'}
              className={`p-1.5 rounded-md border text-[10px] ${
                liveConnected
                  ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <AudioLines className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMicMute}
              title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
              className={`p-1.5 rounded-md border ${
                micMuted
                  ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                  : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
              }`}
            >
              {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              title={cameraAwareness ? 'Turn Camera Off' : 'Turn Camera On'}
              className={`p-1.5 rounded-md border ${
                cameraAwareness
                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300'
                  : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {cameraAwareness ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
            </button>
            {companionState === 'speaking' && (
              <button
                type="button"
                onClick={onStopSpeaking}
                title="Stop Speaking"
                className="p-1.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-200"
              >
                <Square className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Optional Chat Search Filter */}
      {tab === 'chats' && searchOpen && (
        <div className="px-3.5 py-2 border-b border-white/[0.06] bg-[#060C13] flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter conversation..."
            autoFocus
            className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Active Speaker & Owner Memory Lock Bar */}
      {tab === 'chats' && activeSpeaker && onChangeActiveSpeaker && (
        <div className="px-3.5 py-2 border-b border-white/[0.06] bg-[#060C14] flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-[#0A131E] border border-white/10 rounded-lg p-0.5 text-[10px] font-mono">
              <button
                type="button"
                onClick={() => onChangeActiveSpeaker({ type: 'owner', name: userName })}
                className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors ${
                  activeSpeaker.type === 'owner'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <UserCheck className="w-3 h-3" />
                <span>{userName}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeActiveSpeaker({
                    type: 'guest',
                    name: guestNameDraft.trim() || 'Guest',
                  })
                }
                className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors ${
                  activeSpeaker.type === 'guest'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <Users className="w-3 h-3" />
                <span>Other</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[10px] font-mono min-w-0">
              {activeSpeaker.type === 'guest' ? (
                <>
                  <input
                    type="text"
                    value={guestNameDraft}
                    onChange={(e) => {
                      const v = e.target.value;
                      setGuestNameDraft(v);
                      onChangeActiveSpeaker({
                        type: 'guest',
                        name: v.trim() || 'Guest',
                      });
                    }}
                    placeholder="Guest name"
                    className="w-20 bg-[#0A131E] border border-amber-400/30 rounded px-1.5 py-0.5 text-[10px] text-amber-200 focus:outline-none"
                  />
                  <span
                    title="Owner permanent memories are protected while answering this guest"
                    className="inline-flex items-center gap-1 text-emerald-300/90 whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span className="hidden sm:inline">Memory Locked</span>
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 text-cyan-300/80 whitespace-nowrap">
                  <ShieldCheck className="w-3 h-3" />
                  <span>{hasVoicePrint ? 'Voiceprint Ready' : 'Owner Recall Active'}</span>
                </span>
              )}
            </div>
          </div>

          {hasGuestMessages && (
            <div className="flex items-center justify-between gap-2 text-[9px] font-mono">
              <span className="text-slate-500 uppercase">Speaker History:</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'owner', label: userName },
                    { id: 'guest', label: 'Others' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSpeakerFilter(f.id)}
                    className={`px-1.5 py-0.5 rounded border transition-colors ${
                      speakerFilter === f.id
                        ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                        : 'bg-transparent border-white/[0.06] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab Body */}
      {tab === 'chats' && (
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-3">
          {filteredMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10">
              <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-slate-400 mb-3">
                <Bot className="w-5 h-5" />
              </div>
              <div className="font-mono text-xs tracking-[0.18em] text-slate-300 font-semibold">
                {searchQuery || speakerFilter !== 'all' ? 'NO MATCHES' : 'SYSTEM READY'}
              </div>
              <p className="mt-2 text-xs text-slate-400 leading-relaxed max-w-[230px]">
                {searchQuery
                  ? `No messages match "${searchQuery}".`
                  : speakerFilter !== 'all'
                    ? 'No messages for this speaker filter yet.'
                    : `${persona.name} is ready for ${userName}. Speak or type any command.`}
              </p>
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const isGuestTurn = msg.speakerType === 'guest';
              const speakerBadgeLabel =
                msg.role === 'user'
                  ? msg.speakerName || (isGuestTurn ? 'Guest' : userName)
                  : isGuestTurn
                    ? `${msg.senderName || persona.name} → ${msg.speakerName || 'Guest'}`
                    : msg.senderName ||
                      (msg.role === 'proactive' ? `${persona.name} · Proactive` : persona.name);

              return (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-500 mb-1 flex-wrap">
                  <span className={isGuestTurn ? 'text-amber-300/90' : undefined}>
                    {speakerBadgeLabel}
                  </span>
                  {msg.role === 'user' && (
                    <span
                      className={`px-1 py-0 rounded text-[8px] uppercase border ${
                        isGuestTurn
                          ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                          : 'bg-cyan-500/10 text-cyan-300/90 border-cyan-400/25'
                      }`}
                    >
                      {isGuestTurn ? 'Guest' : 'Mine'}
                    </span>
                  )}
                  <span>
                    ·{' '}
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {!msg.isStreaming && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(msg.id, msg.text)}
                      title="Copy message"
                      className="text-slate-500 hover:text-cyan-300 transition-colors"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  )}
                  {msg.role !== 'user' && !msg.isStreaming && (
                    <button
                      type="button"
                      onClick={() => onSpeakMessage(msg.text)}
                      title="Speak aloud"
                      className="text-slate-400 hover:text-cyan-300 transition-colors"
                    >
                      <Volume2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? isGuestTurn
                        ? 'bg-amber-500/15 border border-amber-400/30 text-slate-100'
                        : 'bg-cyan-500/15 border border-cyan-400/25 text-slate-100'
                      : isGuestTurn
                        ? 'bg-[#12131D] border border-amber-400/25 text-slate-200'
                        : 'bg-[#0C141F] border border-white/[0.07] text-slate-200'
                  }`}
                >
                  {msg.imagePreview && (
                    <img
                      src={msg.imagePreview}
                      alt="Attached preview"
                      className="w-full rounded-lg mb-2 border border-white/10"
                    />
                  )}
                  <p className="whitespace-pre-wrap">
                    {msg.text}
                    {msg.isStreaming && (
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-3.5 ml-1 align-middle rounded-[1px] bg-cyan-400 animate-pulse"
                      />
                    )}
                  </p>

                  {msg.actions && msg.actions.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-white/[0.08] space-y-1.5">
                      {msg.actions.map((act) => {
                        const isBrowserCapable =
                          act.type === 'browser_youtube' ||
                          act.type === 'browser_navigate' ||
                          act.type === 'play_media' ||
                          Boolean(act.url);
                        return (
                          <div
                            key={act.id}
                            className="flex items-center justify-between gap-2 text-[11px] text-emerald-300"
                          >
                            <span className="truncate">{act.label}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isBrowserCapable && (
                                <button
                                  type="button"
                                  onClick={() => onOpenInBrowser(act)}
                                  title="Open inside Nova Personal Browser"
                                  className="px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[10px] font-mono text-cyan-200 flex items-center gap-1"
                                >
                                  <Compass className="w-2.5 h-2.5" />
                                  <span>Browser</span>
                                </button>
                              )}
                              {act.url && (
                                <a
                                  href={act.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-cyan-400 hover:text-cyan-300 shrink-0"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-white/[0.08] flex flex-wrap gap-2">
                      {msg.sources.map((src, idx) => (
                        <a
                          key={`${src.uri}-${idx}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
                        >
                          <span className="truncate max-w-[140px]">{src.title}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              );
            })
          )}

          {(liveInputTranscript || liveOutputTranscript) && (
            <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-xs space-y-1">
              {liveInputTranscript && (
                <div className="text-slate-300">You: {liveInputTranscript}</div>
              )}
              {liveOutputTranscript && (
                <div className="text-cyan-200">{liveOutputTranscript}</div>
              )}
            </div>
          )}

          {isSending && !isLastMessageStreaming && (
            <div className="flex items-center gap-2 text-xs text-cyan-300 px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{persona.name} is thinking...</span>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>
      )}

      {tab === 'logs' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {(persona.id === 'jarvis' ||
            (jarvisTelemetry && jarvisTelemetry.summary.totalRequests > 0)) && (
            <div className="p-2.5 rounded-lg bg-[#08121D] border border-cyan-500/25 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="text-[11px] font-semibold text-cyan-200 truncate">
                    JARVIS · ElevenLabs TTS Telemetry
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {jarvisTelemetry ? (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase border ${
                        jarvisTelemetry.summary.healthStatus === 'nominal'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : jarvisTelemetry.summary.healthStatus === 'degraded' ||
                              jarvisTelemetry.summary.healthStatus === 'unconfigured'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : jarvisTelemetry.summary.healthStatus === 'cooldown'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                      }`}
                    >
                      {jarvisTelemetry.summary.healthStatus}
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-slate-500/15 text-slate-400 border border-slate-500/25">
                      IDLE
                    </span>
                  )}
                  {onRefreshJarvisTelemetry && (
                    <button
                      type="button"
                      onClick={onRefreshJarvisTelemetry}
                      title="Refresh JARVIS TTS Telemetry"
                      className="p-1 rounded bg-white/[0.04] hover:bg-cyan-500/15 text-slate-400 hover:text-cyan-300 transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {jarvisTelemetry ? (
                <>
                  {jarvisTelemetry.summary.voiceLabel && (
                    <div className="flex items-center justify-between gap-2 text-[9px] font-mono text-cyan-300/80 px-0.5">
                      <span className="truncate">{jarvisTelemetry.summary.voiceLabel}</span>
                      {jarvisTelemetry.summary.planNotice && (
                        <span className="text-amber-300/90 shrink-0">Free-tier fallback</span>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                    <div className="p-1.5 rounded bg-[#050B12] border border-white/[0.06]">
                      <div className="flex items-center gap-1 text-slate-400">
                        <Gauge className="w-2.5 h-2.5 text-cyan-400" />
                        <span>Latency</span>
                      </div>
                      <div className="mt-0.5 font-mono text-slate-100">
                        {jarvisTelemetry.summary.lastLatencyMs !== null
                          ? `${jarvisTelemetry.summary.lastLatencyMs}ms`
                          : '—'}
                      </div>
                      <div className="text-[9px] font-mono text-slate-500">
                        avg {jarvisTelemetry.summary.avgLatencyMs ?? '—'} · p95{' '}
                        {jarvisTelemetry.summary.p95LatencyMs ?? '—'}
                      </div>
                    </div>

                    <div className="p-1.5 rounded bg-[#050B12] border border-white/[0.06]">
                      <div className="flex items-center gap-1 text-slate-400">
                        <Database className="w-2.5 h-2.5 text-cyan-400" />
                        <span>LRU Cache</span>
                      </div>
                      <div className="mt-0.5 font-mono text-slate-100">
                        {jarvisTelemetry.summary.cacheSize}/{jarvisTelemetry.summary.cacheMax}
                      </div>
                      <div className="text-[9px] font-mono text-slate-500">
                        {jarvisTelemetry.summary.cacheEvictions} evicted
                      </div>
                    </div>

                    <div className="p-1.5 rounded bg-[#050B12] border border-white/[0.06]">
                      <div className="flex items-center gap-1 text-slate-400">
                        <Volume2 className="w-2.5 h-2.5 text-cyan-400" />
                        <span>Hit Rate</span>
                      </div>
                      <div className="mt-0.5 font-mono text-emerald-300">
                        {jarvisTelemetry.summary.cacheHitRatePercent}%
                      </div>
                      <div className="text-[9px] font-mono text-slate-500">
                        {jarvisTelemetry.summary.cacheHits}/{jarvisTelemetry.summary.totalRequests} reqs
                      </div>
                    </div>
                  </div>

                  {jarvisTelemetry.events.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between text-[9px] font-mono text-slate-500">
                        <span>RECENT BACKEND LATENCY</span>
                        <span>
                          Check{' '}
                          {new Date(jarvisTelemetry.summary.lastCheckAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {jarvisTelemetry.events.slice(0, 6).map((evt) => (
                          <div
                            key={evt.id}
                            className="flex items-center justify-between gap-2 px-1.5 py-1 rounded bg-[#050B12]/80 border border-white/[0.04] font-mono text-[10px]"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`px-1 rounded text-[9px] ${
                                  evt.cached
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : evt.status === 'ok'
                                      ? 'bg-cyan-500/15 text-cyan-300'
                                      : 'bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {evt.cached ? 'LRU HIT' : evt.status === 'ok' ? 'API' : evt.status.toUpperCase()}
                              </span>
                              <span className="text-slate-200">{evt.latencyMs}ms</span>
                              <span className="text-slate-500 truncate">{evt.textLength}ch</span>
                            </div>
                            <span className="text-slate-500 text-[9px] shrink-0">
                              {new Date(evt.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[10px] text-slate-400">
                  Automated latency monitor armed for JARVIS Mode. Speak or send a prompt in JARVIS mode to record metrics.
                </p>
              )}
            </div>
          )}

          {logs.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">No system events logged yet.</p>
          ) : (
            logs.map((entry) => (
              <div
                key={entry.id}
                className="p-2.5 rounded-lg bg-[#0A121C] border border-white/[0.06] text-[11px]"
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span
                    className={
                      entry.level === 'error'
                        ? 'text-rose-400'
                        : entry.level === 'agent'
                          ? 'text-emerald-400'
                          : entry.level === 'learn'
                            ? 'text-amber-300'
                            : 'text-cyan-400'
                    }
                  >
                    {entry.source}
                  </span>
                  <span className="text-slate-500">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 text-slate-300">{entry.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'notes' && (
        <div className="flex-1 flex flex-col p-3.5 gap-3 overflow-y-auto">
          <div className="space-y-2 pb-3 border-b border-white/[0.06]">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Quick note title..."
              className="w-full bg-[#060B12] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
            />
            <textarea
              rows={3}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Write a quick note to save in your local vault..."
              className="w-full bg-[#060B12] border border-white/10 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50 resize-none"
            />
            <button
              type="button"
              onClick={handleSaveNote}
              className="w-full py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
            >
              Save Note to Local Vault
            </button>
          </div>

          <div className="space-y-2 overflow-y-auto">
            {files
              .filter((f) => f.type === 'file')
              .map((file) => (
                <div
                  key={file.id}
                  className="p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.06]"
                >
                  <div className="text-xs font-medium text-cyan-300">{file.name}</div>
                  <p className="mt-1 text-xs text-slate-400 whitespace-pre-wrap">
                    {file.content || 'Empty note'}
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {subTasks.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">
              No delegated tasks yet. Give a large task or select Sub-Assistant below.
            </p>
          ) : (
            subTasks.map((t) => (
              <div
                key={t.id}
                className="p-3 rounded-lg bg-[#0A121C] border border-white/[0.08] space-y-1.5"
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-cyan-300 flex items-center gap-1">
                    {t.status === 'working' ? (
                      <Loader2 className="w-3 h-3 animate-spin text-amber-400" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    )}
                    <span>Worker</span>
                  </span>
                  <span className="uppercase text-slate-400">{t.status}</span>
                </div>
                <div className="text-xs font-semibold text-slate-100">{t.title}</div>
                {t.deliverable && (
                  <p className="text-[11px] text-slate-400 line-clamp-4 whitespace-pre-wrap">
                    {t.deliverable}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'vox' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          <div className="p-2.5 rounded-lg bg-[#0A121C] border border-cyan-500/20 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono text-cyan-300 uppercase">Voice Mode</div>
              <div className="text-xs font-medium text-slate-100">{voiceModeLabel}</div>
            </div>
            <div className="flex items-center gap-1.5">
              {onTriggerBriefing && (
                <button
                  type="button"
                  onClick={onTriggerBriefing}
                  className="px-2 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[10px] font-mono text-cyan-200 flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Briefing</span>
                </button>
              )}
              {voiceHistory.length > 0 && onClearVoiceHistory && (
                <button
                  type="button"
                  onClick={onClearVoiceHistory}
                  className="px-2 py-1 rounded bg-white/[0.04] hover:bg-rose-500/20 text-[10px] font-mono text-slate-400 hover:text-rose-200"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {voiceHistory.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">
              No voice commands recorded yet. Hold or tap the Mic to speak in English or Bangla.
            </p>
          ) : (
            <div className="space-y-2">
              {voiceHistory.map((vh) => (
                <div
                  key={vh.id}
                  className="p-2.5 rounded-lg bg-[#0A121C] border border-white/[0.06] space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                    <span className="text-cyan-400 uppercase flex items-center gap-1.5">
                      <span>
                        {vh.mode} · {vh.language === 'bn-BD' ? 'BN' : 'EN'}
                      </span>
                      {vh.speakerName && (
                        <span
                          className={
                            vh.speakerType === 'guest' ? 'text-amber-300' : 'text-emerald-300'
                          }
                        >
                          · {vh.speakerName}
                        </span>
                      )}
                    </span>
                    <span>
                      {new Date(vh.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-200">{vh.transcript}</p>
                  <button
                    type="button"
                    onClick={() => onSendCommand(vh.transcript)}
                    className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-300 hover:text-emerald-200"
                  >
                    <Play className="w-2.5 h-2.5" />
                    <span>Run Again</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'emotions' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* Maya Current Mood State Card */}
          <div
            className={`relative overflow-hidden p-3.5 rounded-xl bg-[#08121D] border ${emotionSnapshot.currentMood.borderClass}`}
          >
            <div
              className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${emotionSnapshot.currentMood.bgGlowClass}`}
            />
            <div className="relative space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    <span>Maya · Real-Time Emotional State</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${emotionSnapshot.currentMood.badgeClass}`}
                    >
                      {renderMoodIcon(emotionSnapshot.currentMood.id, 'w-3.5 h-3.5')}
                      <span>{emotionSnapshot.currentMood.label}</span>
                    </span>
                    <span className="text-[11px] text-slate-300 font-medium">
                      {emotionSnapshot.currentMood.banglaLabel}
                    </span>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className={`text-lg font-mono font-bold leading-none tabular-nums ${emotionSnapshot.currentMood.textClass}`}>
                    {emotionSnapshot.intensity}%
                  </div>
                  <div className="text-[9px] font-mono uppercase text-slate-500 mt-0.5">
                    {emotionalState ? formatIntensityBandLabel(emotionalState.intensityBand).split(' (')[0] : 'Intensity'}
                  </div>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-200">
                {emotionSnapshot.summary}
              </p>

              {/* Multi-Emotion Blended Layer */}
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="px-2 py-0.5 rounded-md bg-white/[0.07] border border-white/15 text-slate-100 font-medium">
                  Primary: {emotionSnapshot.primaryEmotionLabel}
                </span>
                {emotionSnapshot.secondaryEmotionLabels.map((sec) => (
                  <span
                    key={sec}
                    className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-slate-300"
                  >
                    + {sec}
                  </span>
                ))}
              </div>

              {/* Active Voice Expression & User Empathy Read */}
              {emotionalState && (
                <div className="p-2 rounded-lg bg-[#050B12]/70 border border-white/[0.05] text-[10px] text-slate-300 space-y-1">
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span className="text-slate-400">
                      Voice: <span className="text-cyan-300 capitalize">{emotionalState.voiceExpression.tone}</span> · {emotionalState.voiceExpression.timbre.replace('_', ' ')}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      Conf {Math.round(emotionalState.confidence * 100)}%
                    </span>
                  </div>
                  {emotionalState.detectedUserEmotions.length > 0 && (
                    <div className="text-slate-400">
                      Sensed from you:{' '}
                      <span className="text-slate-200">
                        {emotionalState.detectedUserEmotions
                          .map((c) => EMOTION_CATALOG[c.emotion]?.label || c.emotion)
                          .join(', ')}
                      </span>
                      {emotionalState.userEmotionUncertainty ? ' (checking gently)' : ''}
                    </div>
                  )}
                </div>
              )}

              {/* Intensity Meter */}
              <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${emotionSnapshot.currentMood.barClass}`}
                  style={{ width: `${emotionSnapshot.intensity}%` }}
                />
              </div>

              {/* 5 Emotional Resonance Bars */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {(
                  [
                    {
                      label: 'Affection',
                      value: emotionSnapshot.metrics.affection,
                      bar: 'bg-rose-400',
                    },
                    {
                      label: 'Care',
                      value: emotionSnapshot.metrics.care,
                      bar: 'bg-emerald-400',
                    },
                    {
                      label: 'Playfulness',
                      value: emotionSnapshot.metrics.playfulness,
                      bar: 'bg-amber-400',
                    },
                    {
                      label: 'Obhiman',
                      value: emotionSnapshot.metrics.longing,
                      bar: 'bg-violet-400',
                    },
                    {
                      label: 'Rag / Anger',
                      value: emotionSnapshot.metrics.anger,
                      bar: 'bg-red-400',
                    },
                  ] as const
                ).map((m, idx) => (
                  <div
                    key={m.label}
                    className={`p-2 rounded-lg bg-[#050B12]/80 border border-white/[0.05] space-y-1 ${
                      idx === 4 ? 'col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-slate-400">{m.label}</span>
                      <span className="text-slate-200">{m.value}%</span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${m.bar}`}
                        style={{ width: `${m.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Mood Shifts Over Time Strip */}
          <div className="p-3 rounded-xl bg-[#0A121C] border border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-cyan-300 uppercase flex items-center gap-1.5">
                <TrendingUp className="w-3 h-3" />
                <span>Mood Trajectory</span>
              </span>
              <span className="text-slate-500">
                {emotionSnapshot.shiftCount} shift{emotionSnapshot.shiftCount === 1 ? '' : 's'} · {emotionSnapshot.totalMayaTurns} turns
              </span>
            </div>

            {emotionSnapshot.trajectory.length === 0 ? (
              <p className="text-[11px] text-slate-500 py-2">
                Start chatting with Maya to track how her mood shifts over time.
              </p>
            ) : (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {emotionSnapshot.trajectory.map((step, idx) => (
                  <div key={step.id} className="flex items-center gap-1.5 shrink-0">
                    <div
                      title={`${step.mood.label} (${step.mood.banglaLabel}) — ${step.intensity}%`}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-mono flex items-center gap-1 ${step.mood.badgeClass}`}
                    >
                      {renderMoodIcon(step.mood.id, 'w-3 h-3')}
                      <span>{step.mood.label}</span>
                    </div>
                    {idx < emotionSnapshot.trajectory.length - 1 && (
                      <ArrowRight className="w-3 h-3 text-slate-600 shrink-0" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Chronological Emotional Shift Log */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 px-0.5">
              <span className="uppercase tracking-wider">Recent Emotional Shifts</span>
              {emotionSnapshot.lastUpdatedAt && (
                <span className="text-slate-500">
                  Updated{' '}
                  {new Date(emotionSnapshot.lastUpdatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            {emotionSnapshot.shifts.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#0A121C] border border-white/[0.05] text-center space-y-1">
                <p className="text-xs text-slate-300">No emotional shifts recorded yet</p>
                <p className="text-[11px] text-slate-500">
                  Maya&apos;s mood transitions and emotional cues from your conversation will appear here.
                </p>
              </div>
            ) : (
              emotionSnapshot.shifts.map((entry) => (
                <div
                  key={entry.id}
                  className="p-2.5 rounded-xl bg-[#0A121C] border border-white/[0.07] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {entry.shifted && entry.previousMood ? (
                        <div className="flex items-center gap-1 text-[10px] font-mono">
                          <span className={`px-1.5 py-0.5 rounded border opacity-75 ${entry.previousMood.badgeClass}`}>
                            {entry.previousMood.label}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold ${entry.mood.badgeClass}`}>
                            {renderMoodIcon(entry.mood.id, 'w-2.5 h-2.5')}
                            <span>{entry.mood.label}</span>
                          </span>
                        </div>
                      ) : (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border font-semibold ${entry.mood.badgeClass}`}>
                          {renderMoodIcon(entry.mood.id, 'w-2.5 h-2.5')}
                          <span>{entry.mood.label}</span>
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400">
                        {entry.mood.banglaLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500 shrink-0">
                      <span className={entry.mood.textClass}>{entry.intensity}%</span>
                      <span>
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="text-[10px] text-slate-400 font-mono truncate">
                    Trigger: <span className="text-slate-300">{entry.triggerText}</span>
                  </div>
                  <p className="text-[11px] text-slate-200 leading-snug">
                    &ldquo;{entry.responseSnippet}&rdquo;
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'mood-graph' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* Header & Graph Mode Toggle */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100">
                Maya · Mood Pattern Graph
              </div>
              <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                {moodChartData.length} logged turns
                <span aria-hidden="true"> · </span>
                {emotionSnapshot.shiftCount} shifts
              </div>
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#050B12] border border-white/10 text-[10px] font-mono shrink-0">
              <button
                type="button"
                onClick={() => setMoodChartMode('signals')}
                className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                  moodChartMode === 'signals'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Signals
              </button>
              <button
                type="button"
                onClick={() => setMoodChartMode('intensity')}
                className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                  moodChartMode === 'intensity'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Intensity
              </button>
            </div>
          </div>

          {moodChartData.length === 0 ? (
            <div className="p-6 rounded-xl bg-[#0A121C] border border-white/[0.06] text-center space-y-2.5">
              <p className="text-xs font-medium text-slate-200">
                No emotion log data to plot yet
              </p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Talk with Maya in the Chats tab to automatically track how her affection, care, playfulness, and mood intensity shift over time.
              </p>
              <button
                type="button"
                onClick={() => setTab('chats')}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
              >
                Open Chats
              </button>
            </div>
          ) : (
            <>
              {/* Recharts Line Graph Card */}
              <div className="p-3 rounded-xl bg-[#08121D] border border-white/[0.08] space-y-2.5">
                {moodChartMode === 'signals' ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SIGNAL_SERIES.map((series) => {
                      const active = visibleSignals[series.key];
                      return (
                        <button
                          key={series.key}
                          type="button"
                          onClick={() =>
                            setVisibleSignals((prev) => {
                              const next = { ...prev, [series.key]: !prev[series.key] };
                              // Keep at least one line visible
                              if (!Object.values(next).some(Boolean)) return prev;
                              return next;
                            })
                          }
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-white/[0.06] border-white/15 text-slate-100'
                              : 'bg-transparent border-white/[0.05] text-slate-500 hover:text-slate-300'
                          }`}
                        >
                          <span
                            className="w-2 h-0.5 rounded-full shrink-0"
                            style={{ backgroundColor: active ? series.color : '#475569' }}
                          />
                          <span>{series.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                    <span>Emotional intensity curve (dots show detected mood)</span>
                    <span className="text-cyan-300 tabular-nums">
                      Latest: {emotionSnapshot.intensity}%
                    </span>
                  </div>
                )}

                <div className="w-full h-[215px] min-w-0">
                  <ResponsiveContainer width="100%" height={215}>
                    <LineChart
                      data={moodChartData}
                      margin={{ top: 8, right: 10, left: -24, bottom: 2 }}
                    >
                      <CartesianGrid
                        stroke="rgba(148,163,184,0.1)"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="timeLabel"
                        tick={{
                          fill: '#64748b',
                          fontSize: 9,
                          fontFamily: 'JetBrains Mono, monospace',
                        }}
                        axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                        tickLine={false}
                        minTickGap={18}
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[25, 50, 75, 100]}
                        tick={{
                          fill: '#64748b',
                          fontSize: 9,
                          fontFamily: 'JetBrains Mono, monospace',
                        }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        content={<MoodGraphTooltip />}
                        cursor={{ stroke: 'rgba(56,189,248,0.28)', strokeWidth: 1 }}
                      />
                      {moodChartMode === 'signals' ? (
                        SIGNAL_SERIES.map((series) =>
                          visibleSignals[series.key] ? (
                            <Line
                              key={series.key}
                              type="monotone"
                              dataKey={series.key}
                              name={series.label}
                              stroke={series.color}
                              strokeWidth={2}
                              dot={{ r: 2.5, strokeWidth: 0, fill: series.color }}
                              activeDot={{ r: 4.5, stroke: '#08121D', strokeWidth: 1.5 }}
                              isAnimationActive={false}
                            />
                          ) : null
                        )
                      ) : (
                        <Line
                          type="monotone"
                          dataKey="intensity"
                          name="Mood Intensity"
                          stroke="#38bdf8"
                          strokeWidth={2.5}
                          dot={(dotProps) => {
                            const { cx, cy, payload } = dotProps as {
                              cx?: number;
                              cy?: number;
                              payload?: MoodChartPoint;
                            };
                            if (cx === undefined || cy === undefined || !payload) {
                              return <g key={`empty-${Math.random()}`} />;
                            }
                            return (
                              <circle
                                key={`mood-dot-${payload.index}`}
                                cx={cx}
                                cy={cy}
                                r={payload.shifted ? 4.5 : 3.5}
                                fill={payload.dotColor}
                                stroke="#08121D"
                                strokeWidth={1.5}
                              />
                            );
                          }}
                          activeDot={{ r: 5.5, stroke: '#08121D', strokeWidth: 2 }}
                          isAnimationActive={false}
                        />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {moodChartData.length === 1 && (
                  <p className="text-[10px] text-slate-400 text-center">
                    1 turn logged so far — send another message to see curves connect over time.
                  </p>
                )}
              </div>

              {/* Mood Summary Metrics */}
              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div className="p-2.5 rounded-lg bg-[#0A121C] border border-white/[0.06]">
                  <div className="text-[10px] font-mono text-slate-500">Current Mood</div>
                  <div className={`mt-0.5 text-xs font-semibold truncate ${emotionSnapshot.currentMood.textClass}`}>
                    {emotionSnapshot.currentMood.label}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0A121C] border border-white/[0.06]">
                  <div className="text-[10px] font-mono text-slate-500">Avg Intensity</div>
                  <div className="mt-0.5 text-xs font-mono font-semibold text-slate-100">
                    {Math.round(
                      moodChartData.reduce((sum, pt) => sum + pt.intensity, 0) /
                        moodChartData.length
                    )}
                    %
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0A121C] border border-white/[0.06]">
                  <div className="text-[10px] font-mono text-slate-500">Mood Shifts</div>
                  <div className="mt-0.5 text-xs font-mono font-semibold text-cyan-300">
                    {emotionSnapshot.shiftCount}
                  </div>
                </div>
              </div>

              {/* Mood Distribution Across Emotion Logs */}
              <div className="p-3 rounded-xl bg-[#0A121C] border border-white/[0.06] space-y-2.5">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-slate-300 uppercase tracking-wider">
                    Mood Distribution
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('emotions')}
                    className="text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
                  >
                    Open Emotion Log
                  </button>
                </div>

                <div className="space-y-2">
                  {moodDistribution.map((item) => (
                    <div key={item.meta.id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] tabular-nums">
                        <span className="text-slate-200 flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.meta.dotColor }}
                          />
                          <span>{item.meta.label}</span>
                          <span className="text-slate-500 text-[10px]">{item.meta.banglaLabel}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {item.count}× · {item.pct}%
                        </span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${item.pct}%`,
                            backgroundColor: item.meta.dotColor,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Image Attachment Preview + Bottom Input */}
      <div className="p-3 border-t border-white/[0.06] space-y-2">
        {pendingUploadImg && (
          <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-white/[0.04] border border-cyan-500/30">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={pendingUploadImg}
                alt="Pending upload"
                className="w-9 h-9 rounded object-cover"
              />
              <span className="text-[11px] text-cyan-200 truncate">Image attached for {persona.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setPendingUploadImg(null)}
              className="p-1 text-slate-400 hover:text-rose-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImagePick}
          className="hidden"
        />
        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*"
          onChange={handleAudioPick}
          className="hidden"
        />

        <form onSubmit={handleSubmit}>
          <div className="flex items-center gap-1.5 bg-[#0D1520] border border-white/10 rounded-xl px-3 py-2 focus-within:border-cyan-400/40">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                targetAgent === 'sub'
                  ? 'Assign large background job...'
                  : `Ask ${persona.name} or control browser...`
              }
              className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none min-w-0"
            />
            <button
              type="button"
              disabled={isSending || transcribingAudio}
              onClick={() => audioInputRef.current?.click()}
              title="Transcribe audio file (gemini-3.5-transcribe)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/5 shrink-0"
            >
              {transcribingAudio ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
              ) : (
                <FileAudio className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              disabled={isSending}
              onClick={() => fileInputRef.current?.click()}
              title="Attach image"
              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/5 shrink-0"
            >
              <ImagePlus className="w-3.5 h-3.5" />
            </button>
            {hasAwarenessStream && (
              <button
                type="button"
                disabled={isSending}
                onClick={() => {
                  onSendCommand(
                    input.trim() || 'Look at my active screen or camera and assist me.',
                    true
                  );
                  setInput('');
                }}
                title="Attach active Screen/Camera snapshot"
                className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/5 shrink-0"
              >
                <Paperclip className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleSpeechLang}
              title="Switch Speech-to-Text language (English / Bengali)"
              className="px-1.5 py-1 rounded bg-white/[0.04] hover:bg-cyan-500/15 border border-white/10 text-[10px] font-mono text-cyan-300 shrink-0"
            >
              {speechLang === 'bn-BD' ? 'BN' : 'EN'}
            </button>
            <button
              type="button"
              onClick={pttMode === 'toggle' ? onTogglePtt : undefined}
              onPointerDown={() => {
                if (pttMode === 'hold' && onPttPressStart) onPttPressStart();
              }}
              onPointerUp={() => {
                if (pttMode === 'hold' && onPttPressEnd) onPttPressEnd();
              }}
              onPointerCancel={() => {
                if (pttMode === 'hold' && onPttPressEnd) onPttPressEnd();
              }}
              title={
                micMuted
                  ? 'Microphone is muted (tap Mic icon above to unmute)'
                  : pttMode === 'hold'
                    ? 'Hold to Speak, Release to Send'
                    : pttActive
                      ? 'Listening... Click to send'
                      : 'Click to Speak'
              }
              className={`p-1.5 rounded-lg transition-colors select-none shrink-0 ${
                pttActive
                  ? 'bg-rose-500 text-white animate-pulse'
                  : micMuted
                    ? 'text-rose-400 hover:bg-white/5'
                    : 'text-slate-400 hover:text-cyan-300 hover:bg-white/5'
              }`}
            >
              {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
            <button
              type="submit"
              disabled={isSending || (!input.trim() && !pendingUploadImg)}
              title="Send Command"
              className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-cyan-500 hover:text-slate-950 disabled:opacity-40 text-slate-200 transition-colors shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>

        {/* Model Tier + Agent Selector + Auto-Delegate Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono">
          <div className="flex items-center gap-1">
            {editingMainName ? (
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                autoFocus
                onBlur={() => {
                  if (nameDraft.trim()) onRenameMainAi(nameDraft.trim());
                  setEditingMainName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (nameDraft.trim()) onRenameMainAi(nameDraft.trim());
                    setEditingMainName(false);
                  }
                }}
                className="w-20 bg-[#05090F] border border-cyan-400/50 rounded px-1.5 py-0.5 text-cyan-200 focus:outline-none"
              />
            ) : (
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => onChangeTargetAgent('main')}
                  className={`px-2 py-0.5 rounded-l border transition-colors ${
                    targetAgent === 'main'
                      ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                      : 'bg-white/[0.02] border-white/10 text-slate-400'
                  }`}
                >
                  {persona.name}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(persona.name);
                    setEditingMainName(true);
                  }}
                  title="Rename Main AI"
                  className="px-1 py-0.5 rounded-r border border-l-0 border-white/10 bg-white/[0.02] text-slate-400 hover:text-cyan-300"
                >
                  <Edit3 className="w-2.5 h-2.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => onChangeTargetAgent('sub')}
              className={`px-2 py-0.5 rounded border transition-colors ${
                targetAgent === 'sub'
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-white/[0.02] border-white/10 text-slate-400'
              }`}
            >
              Worker
            </button>
          </div>

          <div className="flex items-center gap-1">
            <select
              value={chatModelTier}
              onChange={(e) => onChangeChatModelTier(e.target.value as ChatModelTier)}
              title="Select AI Speed / Reasoning Tier"
              className="bg-[#05090F] border border-white/10 rounded px-1.5 py-0.5 text-[10px] text-cyan-200 focus:outline-none"
            >
              <option value="fast">Fast</option>
              <option value="general">Balanced</option>
              <option value="complex">Pro *</option>
              <option value="deep">Deep *</option>
            </select>

            <button
              type="button"
              onClick={onToggleAutoDelegate}
              title="Auto-delegate large background tasks"
              className={`px-1.5 py-0.5 rounded border transition-colors ${
                autoDelegateLargeTasks
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                  : 'bg-white/[0.02] border-white/10 text-slate-500'
              }`}
            >
              Auto: {autoDelegateLargeTasks ? 'On' : 'Off'}
            </button>
          </div>
        </div>
      </div>
        </>
      )}
    </aside>
  );
}

