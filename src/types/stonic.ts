export type {
  DetectedUserEmotionCue,
  EmotionCategoryId,
  EmotionDefinition,
  EmotionEngineSettings,
  EmotionIntensityBand,
  EmotionalMemoryItem,
  EmotionalMemoryKind,
  EmotionalState,
  EmojiUsageLevel,
  HumanEmotionId,
  MayaMood,
  MayaVoiceTimbre,
  SecondaryEmotionEntry,
  VoiceEmotionTone,
  VoiceExpressionSettings,
} from './emotion';
import type { EmotionEngineSettings } from './emotion';

export type NavTab = 'hud' | 'workspace' | 'memory' | 'settings';

export type PersonaId = 'gf' | 'jarvis';

export type ChatModelTier = 'fast' | 'general' | 'complex' | 'deep';

export type StudioTab = 'image' | 'video' | 'music' | 'scenes3d' | 'maps' | 'game';

export type WindowState = 'normal' | 'maximized' | 'minimized';

export interface MapsPlaceResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  userRatingCount?: number;
  mapsUri?: string;
}

export type VoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export type HairStyle = 'sleek-silver' | 'executive-crop' | 'tousled-wave' | 'minimal-orbit';

export interface PersonaProfile {
  id: PersonaId;
  name: string;
  role: string;
  description: string;
  systemPrompt: string;
  voiceName: VoiceName;
  voiceStyle: string;
  hairStyle: HairStyle;
  avatarUrl: string;
  accentColor: string;
}

export type MemoryCategory = 'profile' | 'preference' | 'routine' | 'project' | 'note';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  content: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ExecutedAction {
  id: string;
  type:
    | 'open_app'
    | 'close_app'
    | 'play_media'
    | 'create_folder'
    | 'create_file'
    | 'delete_item'
    | 'window_control'
    | 'find_file'
    | 'send_message'
    | 'save_memory'
    | 'get_pc_stats'
    | 'open_url'
    | 'draw_visual_hub'
    | 'delegate_to_sub_assistant'
    | 'device_control'
    | 'smart_home'
    | 'browser_navigate'
    | 'browser_youtube'
    | 'hardware_control'
    | 'switch_personality';
  label: string;
  detail: string;
  timestamp: string;
  url?: string;
}

export interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channel: string;
  duration?: string;
  thumbnail: string;
  url: string;
  embeddable?: boolean;
}

export type BrowserSiteMode = 'home' | 'youtube' | 'facebook' | 'whatsapp' | 'instagram' | 'spotify' | 'web';

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  siteMode: BrowserSiteMode;
  query?: string;
  activeVideoId?: string;
  youtubeResults?: YouTubeVideoItem[];
  webSummary?: string;
  webLinks?: Array<{ title: string; url: string; snippet?: string }>;
  proxySupported?: boolean;
  loading?: boolean;
  error?: string;
  history: string[];
  historyIndex: number;
  canGoBack?: boolean;
  canGoForward?: boolean;
  zoomFactor?: number;
  engineActive?: boolean;
  lastSavedAt?: string;
  faviconUrl?: string;
}

export interface BrowserDownloadItem {
  id: string;
  tabId: string;
  filename: string;
  url: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'in_progress' | 'completed' | 'failed' | 'canceled';
  createdAt: string;
  error?: string;
}

export interface BrowserHistoryEntry {
  id: string;
  url: string;
  title: string;
  visitedAt: string;
  faviconUrl?: string;
}

export interface BrowserContextMenuInfo {
  tabId: string;
  x: number;
  y: number;
  clientX: number;
  clientY: number;
  linkUrl?: string;
  imageUrl?: string;
  mediaUrl?: string;
  selectionText?: string;
  isEditable?: boolean;
  pageUrl?: string;
  pageTitle?: string;
}

export interface BrowserDialogRequest {
  dialogId: string;
  tabId: string;
  dialogType: 'alert' | 'confirm' | 'prompt' | 'beforeunload';
  message: string;
  defaultValue?: string;
}

export interface BrowserFileChooserRequest {
  chooserId: string;
  tabId: string;
  multiple: boolean;
}

export interface VisualDiagram {
  id: string;
  title: string;
  subtitle: string;
  category?: string;
  svgMarkup: string;
  callouts: string[];
  steps?: string[];
  explanation: string;
}

export interface WorldHeadline {
  id: string;
  category: 'World' | 'Tech & AI' | 'Economy' | 'Science' | 'Local';
  title: string;
  summary: string;
  timeAgo: string;
  url?: string;
  learned?: boolean;
}

export interface SubAgentTask {
  id: string;
  agentName: string;
  title: string;
  prompt: string;
  status: 'queued' | 'working' | 'completed' | 'failed';
  progress: number;
  steps: string[];
  deliverable?: string;
  sources?: GroundingSource[];
  createdAt: string;
  completedAt?: string;
}

export interface SystemLogEntry {
  id: string;
  level: 'info' | 'action' | 'agent' | 'learn' | 'error';
  source: string;
  message: string;
  timestamp: string;
}

export interface JarvisTtsTelemetryEvent {
  id: string;
  timestamp: string;
  latencyMs: number;
  cached: boolean;
  status: 'ok' | 'rate_limited' | 'not_configured' | 'error';
  textLength: number;
  audioBytes?: number;
}

export interface JarvisTtsTelemetrySummary {
  healthStatus: 'nominal' | 'degraded' | 'cooldown' | 'unconfigured' | 'idle';
  totalRequests: number;
  cacheHits: number;
  upstreamRequests: number;
  errorCount: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  cacheSize: number;
  cacheMax: number;
  cacheEvictions: number;
  cacheHitRatePercent: number;
  lastCheckAt: string;
  voiceLabel?: string;
  planNotice?: string | null;
}

export interface JarvisTtsTelemetrySnapshot {
  summary: JarvisTtsTelemetrySummary;
  events: JarvisTtsTelemetryEvent[];
}

export type CharacterVisualMode = 'new' | 'classic';

export type AvatarThemeId = 'celestial-cyan' | 'sakura-rose' | 'obsidian-gold' | 'emerald-aurora';

export type AvatarExpression = 'neutral' | 'happy' | 'confused' | 'listening' | 'thinking' | 'speaking';

export type CircuitPanelId = 'memory' | 'skills' | 'character' | 'setting' | 'devices' | null;

export type SpeakerType = 'owner' | 'guest';

export interface VoicePrintProfile {
  enrolledAt: string;
  sampleCount: number;
  pitchHz: number;
  zcr: number;
  spectralCentroid: number;
  bandRatios: number[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'proactive';
  text: string;
  timestamp: string;
  sources?: GroundingSource[];
  actions?: ExecutedAction[];
  imagePreview?: string;
  senderName?: string;
  personaId?: PersonaId;
  isStreaming?: boolean;
  speakerType?: SpeakerType;
  speakerName?: string;
}

export interface DailyPick {
  id: string;
  title: string;
  summary: string;
  topic: string;
  url?: string;
}

export interface WorkspaceApp {
  id: string;
  name: string;
  category: 'browser' | 'media' | 'creative' | 'communication' | 'dev';
  webUrl: string;
  isOpen: boolean;
  lastUsed?: string;
}

export interface VirtualFile {
  id: string;
  name: string;
  type: 'folder' | 'file';
  parentId: string | null;
  content?: string;
  updatedAt: string;
}

export interface QuickMessageDraft {
  id: string;
  recipient: string;
  channel: 'WhatsApp' | 'Email';
  body: string;
  timestamp: string;
  sent: boolean;
}

export interface VoiceCommandEntry {
  id: string;
  transcript: string;
  mode: 'ptt-hold' | 'ptt-toggle' | 'continuous' | 'wake-word' | 'live';
  language: 'en-US' | 'bn-BD';
  timestamp: string;
  speakerType?: SpeakerType;
  speakerName?: string;
}

export type DevicePlatform = 'windows' | 'android' | 'mobile-pwa';

export interface ConnectedDeviceTelemetry {
  cpuPercent?: number;
  ramUsedGb?: number;
  ramTotalGb?: number;
  batteryPercent?: number;
  batteryCharging?: boolean;
  diskFreeGb?: number;
  diskTotalGb?: number;
  wifiSsid?: string;
  networkOnline?: boolean;
  networkType?: string;
  volume?: number;
  muted?: boolean;
  brightness?: number;
  keepAwake?: boolean;
  activeWindow?: string;
  runningApps?: string[];
  flashlightOn?: boolean;
  deviceModel?: string;
}

export interface ConnectedDeviceInfo {
  deviceId: string;
  name: string;
  platform: DevicePlatform;
  online: boolean;
  lastSeen: string;
  capabilities: string[];
  telemetry?: ConnectedDeviceTelemetry;
}

export interface PendingDeviceConfirmation {
  confirmationId: string;
  command: string;
  args: Record<string, unknown>;
  targetPlatform: DevicePlatform | 'any';
  reason: string;
  createdAt: string;
}

export interface AutomationAuditEntry {
  id: string;
  command: string;
  targetPlatform: string;
  status: 'executed' | 'pending_confirm' | 'rejected' | 'emergency_stopped' | 'error';
  detail: string;
  timestamp: string;
}

export interface SmartHomeEntity {
  entity_id: string;
  state: string;
  friendlyName: string;
  domain: string;
  attributes: Record<string, unknown>;
}

export type CompanionState = 'standby' | 'listening' | 'thinking' | 'speaking' | 'observing';

export type PttKeyOption = 'Ctrl+Space' | 'Space' | 'Backquote' | 'Alt+V' | 'F2';

export interface NovaSettings {
  appName: string;
  showSplashOnLaunch: boolean;
  userName: string;
  mainAiCustomName: string;
  chatModelTier?: ChatModelTier;
  autoDelegateLargeTasks: boolean;
  autoLearnFromWorld: boolean;
  screenAwareness: boolean;
  cameraAwareness: boolean;
  proactiveSpeak: boolean;
  proactiveIntervalSec: number;
  voiceOutputEnabled: boolean;
  voiceSpeed: number;
  voicePitch: number;
  speechLang: 'en-US' | 'bn-BD';
  pttEnabled: boolean;
  pttMode: 'hold' | 'toggle';
  pttKey: PttKeyOption;
  continuousListening: boolean;
  wakeWordEnabled: boolean;
  wakeWord: string;
  memoryPaused: boolean;
  faceLockEnabled: boolean;
  faceReferenceImage: string | null;
  pinCode: string;
  autoLockOnHide: boolean;
  inCallMode: boolean;
  characterVisualMode: CharacterVisualMode;
  avatarTheme: AvatarThemeId;
  keepAwakeEnabled: boolean;
  homeAssistantUrl: string;
  homeAssistantToken: string;
  autoCameraWithLive: boolean;
  alwaysAskQuestions: boolean;
  jarvisVoiceId?: string;
  mayaVoiceId?: string;
  voicePrint?: VoicePrintProfile | null;
  autoSpeakerDetection?: boolean;
  emotionEngine?: EmotionEngineSettings;
}

export type StonicSettings = NovaSettings;

export type WorkspaceWindowId = 'world' | 'visual' | 'tasks' | 'chat';

export interface FloatingWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export interface WorkspaceLayoutState {
  magneticSnapEnabled: boolean;
  gridSize: number;
  leftWidthPct: number;
  rightWidthPct: number;
  visualSplitPct: number;
  bottomRowHeightPct: number;
  detached: Partial<Record<WorkspaceWindowId, FloatingWindowRect>>;
}

export interface SnapGuideState {
  active: boolean;
  gridSize: number;
  previewRect?: { x: number; y: number; width: number; height: number } | null;
  verticalLines: number[];
  horizontalLines: number[];
  snapLabel?: string;
}

