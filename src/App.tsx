import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  Compass,
  CreditCard,
  HelpCircle,
  MessageSquare,
  ShieldAlert,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  DEFAULT_APPS,
  DEFAULT_FILES,
  DEFAULT_MEMORIES,
  DEFAULT_PERSONAS,
  DEFAULT_SETTINGS,
} from './data/defaults';
import {
  BRAND_CONFIG,
  dedupeById,
  loadMigratedStorage,
  makeUniqueId,
  mergePersonasWithDefaults,
  migratePersonaId,
  resolveAppName,
  saveAppStorage,
} from './config/brand';
import {
  AutomationAuditEntry,
  BrowserSiteMode,
  BrowserTab,
  ChatMessage,
  ChatModelTier,
  CircuitPanelId,
  CompanionState,
  ConnectedDeviceInfo,
  DailyPick,
  DevicePlatform,
  ExecutedAction,
  GroundingSource,
  JarvisTtsTelemetryEvent,
  JarvisTtsTelemetrySnapshot,
  JarvisTtsTelemetrySummary,
  MemoryCategory,
  MemoryItem,
  NovaSettings,
  PendingDeviceConfirmation,
  PersonaId,
  PersonaProfile,
  QuickMessageDraft,
  SmartHomeEntity,
  StudioTab,
  SubAgentTask,
  SystemLogEntry,
  VirtualFile,
  VisualDiagram,
  VoiceCommandEntry,
  VoiceName,
  WorkspaceApp,
  WorldHeadline,
  YouTubeVideoItem,
} from './types/stonic';
import {
  computeRmsLevel,
  createVoiceInputFilterChain,
  downsampleFloat32To16k,
  encodeFloatChunksTo16kWavAndPcm,
  floatTo16BitPcmBase64,
  getSharedTtsAmplitude,
  PcmPlaybackQueue,
  playWavBase64,
  stopSharedTtsPlayback,
  unlockAudioPlayback,
} from './utils/audio';
import { LiveSystemStats, readLiveSystemStats } from './utils/systemStats';
import { TopTitleBar, type HeaderModalId } from './components/TopTitleBar';
import { YourWorldPanel } from './components/YourWorldPanel';
import { CircuitMenu } from './components/CircuitMenu';
import { EtherealCompanion } from './components/EtherealCompanion';
import { VisualHub } from './components/VisualHub';
import { SubAgentsPanel } from './components/SubAgentsPanel';
import { RightVoicePanel } from './components/RightVoicePanel';
import { NotchBar } from './components/NotchBar';
import { FaceLockOverlay } from './components/FaceLockOverlay';
import { SplashScreen } from './components/SplashScreen';
import { WorkspaceView } from './components/WorkspaceView';
import { MemoryView } from './components/MemoryView';
import { SettingsView } from './components/SettingsView';
import { DevicesDashboardView } from './components/DevicesDashboardView';
import { MobileCompanionView } from './components/MobileCompanionView';
import { NovaBrowser } from './components/NovaBrowser';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { TopPinnedAiOrb } from './components/TopPinnedAiOrb';
import { StudioModal } from './components/studio/StudioModal';
import {
  auth,
  ensureUserProfileDoc,
  flushMemorySyncBatch,
  getKnownRemoteMemoryIds,
  loadChatsFromFirestore,
  loadMemoriesFromFirestore,
  queueMemoryDelete,
  queueMemoryUpsert,
  queueMemoryUpsertsBatch,
  sanitizeFirestoreId,
  saveChatToFirestore,
  signInWithGooglePopup,
  signOutFirebase,
} from './lib/firebase';

type HardwareControlAction =
  | 'mic_off'
  | 'mic_on'
  | 'camera_off'
  | 'camera_on'
  | 'voice_off'
  | 'voice_on'
  | 'live_off'
  | 'live_on'
  | 'stop_speaking';

function resolveSiteMode(target: string): BrowserSiteMode {
  const lower = target.toLowerCase();
  if (!lower || lower === 'nova://home' || lower === 'home') return 'home';
  if (lower.includes('youtube') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('facebook') || lower.includes('fb.com')) return 'facebook';
  if (lower.includes('whatsapp') || lower.includes('wa.me')) return 'whatsapp';
  if (lower.includes('instagram')) return 'instagram';
  if (lower.includes('spotify')) return 'spotify';
  return 'web';
}

function resolveCanonicalUrl(target: string, query?: string): string {
  const clean = target.trim();
  const lower = clean.toLowerCase();
  if (!clean || lower === 'home' || lower === 'nova://home') return 'nova://home';
  if (lower === 'youtube' || lower === 'yt') {
    return query
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
      : 'https://www.youtube.com';
  }
  if (lower === 'facebook' || lower === 'fb') return 'https://www.facebook.com';
  if (lower === 'whatsapp' || lower === 'wa') return 'https://web.whatsapp.com';
  if (lower === 'instagram' || lower === 'ig') return 'https://www.instagram.com';
  if (lower === 'spotify') return 'https://open.spotify.com';
  if (lower === 'google') {
    return query
      ? `https://www.google.com/search?q=${encodeURIComponent(query)}`
      : 'https://www.google.com';
  }
  if (/^https?:\/\//i.test(clean)) return clean;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(clean)) return `https://${clean}`;
  return `https://www.google.com/search?q=${encodeURIComponent(clean)}`;
}

function detectHardwareVoiceCommand(text: string): HardwareControlAction | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (
    /\b(mic|microphone|মাইক)\b.*\b(off|mute|bondho|bandho|stop|disable)\b/i.test(t) ||
    /\b(off|mute|bondho)\b.*\b(mic|microphone|মাইক)\b/i.test(t)
  ) {
    return 'mic_off';
  }
  if (
    /\b(mic|microphone|মাইক)\b.*\b(on|unmute|chalu|start|enable|open)\b/i.test(t) ||
    /\b(on|unmute|chalu)\b.*\b(mic|microphone|মাইক)\b/i.test(t)
  ) {
    return 'mic_on';
  }
  if (
    /\b(cam|camera|webcam|ক্যামেরা)\b.*\b(off|bondho|bandho|stop|close|disable)\b/i.test(t) ||
    /\b(off|bondho|close)\b.*\b(cam|camera|ক্যামেরা)\b/i.test(t)
  ) {
    return 'camera_off';
  }
  if (
    /\b(cam|camera|webcam|ক্যামেরা)\b.*\b(on|chalu|start|enable|open|dekho)\b/i.test(t) ||
    /\b(on|chalu|open)\b.*\b(cam|camera|ক্যামেরা)\b/i.test(t)
  ) {
    return 'camera_on';
  }
  if (/\b(live|লাইভ)\b.*\b(off|bondho|stop|close)\b/i.test(t)) {
    return 'live_off';
  }
  if (/\b(live|লাইভ)\b.*\b(on|chalu|start|open)\b/i.test(t)) {
    return 'live_on';
  }
  if (/\b(chup|stop speaking|be quiet|kotha bondho)\b/i.test(t)) {
    return 'stop_speaking';
  }
  return null;
}

function detectPersonaSwitchCommand(text: string): PersonaId | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (
    /\b(jarvis)\b.*\b(mode|switch|on|kore|koro|activate|moto|er\s+moto|change|talk|become|be|voice|personality)\b/i.test(t) ||
    /\b(switch|change|turn|set)\b.*\b(to\s+)?jarvis\b/i.test(t) ||
    /^(?:jarvis|jarvis\s+mode)$/i.test(t) ||
    /জারভিস.*(?:মোড|মতো|সুইচ|অন|হও)/.test(text)
  ) {
    return 'jarvis';
  }
  if (
    /\b(gf|girlfriend|nova)\b.*\b(mode|switch|on|kore|koro|activate|moto|er\s+moto|change|talk|become|be|voice|personality)\b/i.test(t) ||
    /\b(switch|change|turn|set)\b.*\b(to\s+)?(gf|girlfriend|nova)\b/i.test(t) ||
    /^(?:gf|gf\s+mode|girlfriend\s+mode)$/i.test(t) ||
    /(?:জিএফ|গার্লফ্রেন্ড).*(?:মোড|মতো|সুইচ|অন|হও)/.test(text)
  ) {
    return 'gf';
  }
  return null;
}

type DirectBrowserIntent =
  | { kind: 'close' }
  | { kind: 'home' }
  | { kind: 'youtube'; target: 'youtube'; query?: string }
  | { kind: 'facebook'; target: 'facebook' }
  | { kind: 'whatsapp'; target: 'whatsapp' }
  | { kind: 'instagram'; target: 'instagram' }
  | { kind: 'spotify'; target: 'spotify'; query?: string }
  | { kind: 'web'; target: string; query?: string };

const BROWSER_NOISE_TOKENS = new Set([
  'a', 'an', 'the', 'my', 'your', 'me', 'for', 'to', 'on', 'in', 'at', 'of', 'from',
  'with', 'and', 'or', 'please', 'pls', 'plz', 'hey', 'hi', 'hello', 'ok', 'okay',
  'nova', 'stonic', 'ai', 'youtube', 'yt', 'spotify', 'google', 'browser', 'personal',
  'song', 'songs', 'music', 'track', 'video', 'videos', 'audio', 'play', 'open',
  'start', 'search', 'find', 'watch', 'listen', 'stream', 'called', 'named', 'titled',
  'amake', 'amar', 'amader', 'tomar', 'tumi', 'tui', 'apni', 'ki', 'ekta', 'akta',
  'ekti', 'er', 'ta', 'ti', 'te', 'e', 'tarpor', 'kore', 'koro', 'kor', 'korba',
  'korte', 'paro', 'parba', 'dao', 'daw', 'de', 'diyo', 'kholo', 'khulo', 'khule',
  'chalu', 'chalao', 'chalate', 'shunao', 'shonao', 'shunte', 'shuno', 'bajao',
  'dekhaw', 'dekhao', 'dekhbo', 'dekho', 'gaan', 'gan', 'gulo', 'nijer', 'nicher',
  'jonno', 'jonyo', 'theke', 'chai', 'chay', 'khujo', 'khuje',
  'ইউটিউব', 'ইউটিউবে', 'স্পটিফাই', 'গুগল', 'গুগলে', 'ব্রাউজার', 'ব্রাউজারে',
  'গান', 'গানটা', 'গানটি', 'ভিডিও', 'একটা', 'একটি', 'আমার', 'আমাকে', 'জন্য',
  'তুমি', 'কি', 'খোলো', 'খুলে', 'চালাও', 'বাজাও', 'শোনাও', 'দেখাও', 'প্লে', 'করো',
  'দাও', 'শুনতে', 'চাই', 'খুঁজে',
]);

function extractMediaQuery(
  raw: string,
  platformPattern: RegExp
): string | undefined {
  const clean = raw.trim();
  if (!clean) return undefined;

  // 1. Honor explicit quoted titles/queries first (preserves exact words like "In The End", "On My Way")
  const quoted = clean.match(/["'“”‘’«»]([^"'“”‘’«»]{2,120})["'“”‘’«»]/);
  if (quoted && quoted[1]) {
    const q = quoted[1].trim();
    if (q && !platformPattern.test(q)) {
      return q;
    }
  }

  let working = clean
    // Normalize common Bangla/Banglish platform + postposition tokens without touching inner English title words
    .replace(/\b(?:(?:on|in|from|at|to)\s+)?(?:youtube|yt)\s*(?:e|te|on|in)?\b/gi, ' ')
    .replace(/\b(?:(?:on|in|from|at|to)\s+)?(?:spotify|google)\s*(?:e|te|on|in)?\b/gi, ' ')
    .replace(/(?:ইউটিউবে|ইউটিউব|স্পটিফাইতে|স্পটিফাই|গুগলে|গুগল|ব্রাউজারে|ব্রাউজার)(?:\s*(?:এ|তে|থেকে))?/g, ' ')
    .replace(/\b(?:(?:on|in)\s+)?(?:nijer|amar|my)?\s*personal\s+browser(?:\s*(?:e|te|in|on))?\b/gi, ' ')
    // Strip structured conversational command prefixes (only at start)
    .replace(
      /^(?:(?:hey|hi|hello|yo|ok|okay|plz|pls|please|doya\s+kore|shuno|sun|nova|stonic|ai|tumi|tui|apni|ki|amake|amar\s+(?:jonno|jonyo|priyo)|ei|oi)\b[\s,:-]*)+/i,
      ''
    )
    .replace(
      /^(?:(?:search|find|look\s+up|watch|listen\s+to|stream|play|open|start|khujo|khuje\s+dao|khule|kholo|khulo|chalu\s+kore|chalu|chalao|shunao|shonao|bajao|dekhaw|dekhao|খোলো|খুলে|চালাও|বাজাও|শোনাও|দেখাও|প্লে\s+করো|খুঁজে\s+দাও)\b[\s,:-]*)+/i,
      ''
    )
    .replace(
      /^(?:(?:for|a|an|the|some|me|ekta|akta|ekti|কোনো|একটা|একটি)\s+)?(?:(?:song|track|music|video|gan|gaan|গানটা|গানটি|গান|ভিডিও)(?:s)?\s+(?:called|named|titled|by|nicher)?\s*)/i,
      ''
    )
    .replace(/^(?:for|to)\s+/i, '');

  // 2. Strip conversational Bangla/Banglish/English suffixes iteratively (only from end, preserving middle words)
  const suffixPatterns: RegExp[] = [
    /(?:\s*[?!।.,]+)+$/,
    /\s+(?:please|pls|plz|bro|bhai|babu|baby|jan|jaan|friend|dear|now|right\s+now|quickly|fast)$/i,
    /\s+(?:in\s+(?:your|my|the)?\s*(?:personal\s+)?browser|on\s+(?:youtube|yt|spotify|google)|in\s+(?:youtube|yt|spotify|google))$/i,
    /\s+(?:koro|kor|korba|korbe|korte\s+paro|korte\s+parba|dao|daw|de|diyo|kholo|khulo|chalu\s+koro|chalao|chalate\s+parba|shunao|shonao|shunte\s+chai|bajao|dekhaw|dekhao|play\s+koro|play|open|search|watch|listen)$/i,
    /\s+(?:চালাও|বাজাও|শোনাও|দেখাও|খোলো|প্লে\s+করো|দাও|করো|শুনতে\s+চাই|দেখব|খুঁজে\s+দাও)$/,
    /\s+(?:song|songs|track|music|video|videos|gan|gaan|গানটা|গানটি|গান|ভিডিও)(?:\s*(?:ta|ti|gulo|টা|টি))?$/i,
    /\s+(?:ta|ti|gulo|টা|টি)$/i,
  ];

  let prev = '';
  while (working !== prev) {
    prev = working;
    working = working.trim();
    for (const pat of suffixPatterns) {
      working = working.replace(pat, '').trim();
    }
  }

  // 3. Clean Banglish possessive connector ("Arijit Singh er Kesariya" -> "Arijit Singh Kesariya")
  //    and Bangla possessive/connector ("অরিজিৎ সিং এর কেশরিয়া" -> "অরিজিৎ সিং কেশরিয়া")
  working = working
    .replace(/\s+(?:er|এর)\s+/gi, ' ')
    .replace(/\b(?:er|এর)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!working) return undefined;

  // Reject if every remaining token is purely conversational noise
  const tokens = working.toLowerCase().split(/\s+/).filter(Boolean);
  const hasMeaningfulToken = tokens.some((tok) => !BROWSER_NOISE_TOKENS.has(tok));
  if (!hasMeaningfulToken) return undefined;

  return working;
}

function detectDirectBrowserIntent(text: string): DirectBrowserIntent | null {
  const clean = text.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();

  // 1. Close browser command
  if (
    /\b(close|hide|exit|quit|bondho|bandho|off)\b.*\b(browser|youtube|tab|window)\b/i.test(lower) ||
    /\b(browser|youtube)\b.*\b(close|hide|exit|bondho|bandho|off)\b/i.test(lower) ||
    /(?:ব্রাউজার|ইউটিউব).*(?:বন্ধ|হাইড|কেটে)|(?:বন্ধ|হাইড).*(?:ব্রাউজার|ইউটিউব)/.test(clean)
  ) {
    return { kind: 'close' };
  }

  // 2. Direct URL provided
  const urlMatch = clean.match(/https?:\/\/[^\s]+/i);
  if (
    urlMatch &&
    /\b(open|kholo|khulo|browse|visit|go to|chalu|show|dekhaw|dekhao)\b|খোলো|দেখাও/i.test(clean)
  ) {
    return { kind: 'web', target: urlMatch[0] };
  }

  // 3. Explicit site navigation before generic media rules (Spotify / Facebook / WhatsApp / Instagram)
  if (/\b(spotify)\b|স্পটিফাই/i.test(clean) && /\b(open|kholo|khulo|chalu|play|chalao|shunao|listen|search)\b|খোলো|চালাও|শোনাও/i.test(clean)) {
    const query = extractMediaQuery(clean, /^(?:spotify|স্পটিফাই)$/i);
    return { kind: 'spotify', target: 'spotify', query };
  }
  if (/\b(facebook|fb)\b|ফেসবুক/i.test(clean) && /\b(open|kholo|khulo|chalu|check|visit|go|dekhaw|dekhao)\b|খোলো|দেখাও|যাও/i.test(clean)) {
    return { kind: 'facebook', target: 'facebook' };
  }
  if (/\b(whatsapp|wa)\b|হোয়াটসঅ্যাপ|হোয়াটসঅ্যাপ/i.test(clean) && /\b(open|kholo|khulo|chalu|check|visit|go|dekhaw|dekhao)\b|খোলো|দেখাও|যাও/i.test(clean)) {
    return { kind: 'whatsapp', target: 'whatsapp' };
  }
  if (/\b(instagram|insta|ig)\b|ইনস্টাগ্রাম/i.test(clean) && /\b(open|kholo|khulo|chalu|check|visit|go|dekhaw|dekhao)\b|খোলো|দেখাও|যাও/i.test(clean)) {
    return { kind: 'instagram', target: 'instagram' };
  }

  // 4. YouTube / Media / Song commands (English + Banglish + Bangla)
  const mentionsYoutube = /\b(youtube|yt)\b|ইউটিউব/i.test(clean);
  const mentionsMediaAction =
    /\b(open|kholo|khulo|khule|chalu|start|play|chalao|chalate|shunao|shonao|shunte|bajao|listen|search|find|watch|dekhaw|dekhao|gan|gaan|song|songs|track|music|video)\b|খোলো|খুলে|চালাও|বাজাও|শোনাও|শুনতে|দেখাও|প্লে|গান|ভিডিও/i.test(
      clean
    );
  const mentionsYoutubeDirectQuery = /\b(?:youtube|yt)\s*(?:e|te|on|in|for)\s+\S+|ইউটিউবে\s+\S+/i.test(
    clean
  );

  if (mentionsYoutube && (mentionsMediaAction || mentionsYoutubeDirectQuery)) {
    const query = extractMediaQuery(clean, /^(?:youtube|yt|ইউটিউব|ইউটিউবে)$/i);
    return { kind: 'youtube', target: 'youtube', query };
  }

  // Song / music / video play requests without explicitly saying "YouTube"
  const explicitPlaySong =
    /\b(play|chalao|chalate|shunao|shonao|bajao|listen\s+to|stream)\b.*\b(song|songs|track|gaan|gan|music|video)\b/i.test(
      lower
    ) ||
    /\b(song|songs|track|gaan|gan|music|video)\b.*\b(play|chalao|chalate|shunao|shonao|bajao)\b/i.test(
      lower
    ) ||
    /\b(?:play|listen\s+to|chalao|shunao|shonao|bajao)\s+(?:the\s+song\s+|a\s+song\s+)?["'“]?[a-z0-9\u0980-\u09ff]{2,}/i.test(
      clean
    ) ||
    /(?:গান|ভিডিও).*(?:চালাও|বাজাও|শোনাও|প্লে)|(?:চালাও|বাজাও|শোনাও|প্লে).*(?:গান|ভিডিও)/.test(clean);

  if (explicitPlaySong) {
    const query = extractMediaQuery(clean, /^(?:youtube|yt|ইউটিউব)$/i);
    if (query) {
      return { kind: 'youtube', target: 'youtube', query };
    }
  }

  // 5. Google search / website domain
  const domainMatch = clean.match(/\b([a-z0-9-]+\.(?:com|org|net|io|dev|ai|bd|in|co|edu|gov))\b/i);
  if (
    domainMatch &&
    /\b(open|kholo|khulo|visit|go|browse|chalu|dekhaw|dekhao)\b|খোলো|দেখাও/i.test(clean)
  ) {
    return { kind: 'web', target: domainMatch[1] };
  }

  if (
    /\b(google)\b|গুগল/i.test(clean) &&
    /\b(open|kholo|khulo|search|find|khujo|chalu)\b|খোলো|সার্চ|খুঁজ/i.test(clean)
  ) {
    const query = extractMediaQuery(clean, /^(?:google|গুগল|গুগলে)$/i);
    return { kind: 'web', target: 'google', query };
  }

  // 6. Generic open browser command
  if (
    (/\b(browser)\b|ব্রাউজার/i.test(clean)) &&
    /\b(open|kholo|khulo|chalu|show|start|dekhaw|dekhao)\b|খোলো|দেখাও|চালু/i.test(clean)
  ) {
    return { kind: 'home' };
  }

  return null;
}

const INITIAL_BROWSER_TABS: BrowserTab[] = [
  {
    id: 'tab-yt',
    title: 'YouTube',
    url: 'https://www.youtube.com',
    siteMode: 'youtube',
    history: ['https://www.youtube.com'],
    historyIndex: 0,
  },
  {
    id: 'tab-fb',
    title: 'Facebook',
    url: 'https://www.facebook.com',
    siteMode: 'facebook',
    history: ['https://www.facebook.com'],
    historyIndex: 0,
  },
  {
    id: 'tab-wa',
    title: 'WhatsApp',
    url: 'https://web.whatsapp.com',
    siteMode: 'whatsapp',
    history: ['https://web.whatsapp.com'],
    historyIndex: 0,
  },
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function App() {
  const [mobileMode, setMobileMode] = useState<boolean>(
    () => typeof window !== 'undefined' && window.location.pathname === '/mobile'
  );
  const [notchMode, setNotchMode] = useState(false);
  const [activeCircuitPanel, setActiveCircuitPanel] = useState<CircuitPanelId>(null);
  const [headerModal, setHeaderModal] = useState<HeaderModalId>(null);

  const [personas] = useState<PersonaProfile[]>(() =>
    mergePersonasWithDefaults(
      loadMigratedStorage('personas', DEFAULT_PERSONAS),
      DEFAULT_PERSONAS
    )
  );
  const [settings, setSettings] = useState<NovaSettings>(() => {
    const raw = loadMigratedStorage<Partial<NovaSettings>>('settings', {});
    const merged: NovaSettings = {
      ...DEFAULT_SETTINGS,
      ...raw,
      characterVisualMode: raw.characterVisualMode === 'classic' ? 'classic' : 'new',
      chatModelTier: raw.chatModelTier || 'fast',
    };
    if (typeof window !== 'undefined' && !window.localStorage.getItem('nova_v41_migrated')) {
      window.localStorage.setItem('nova_v41_migrated', '1');
      merged.proactiveSpeak = false;
      merged.alwaysAskQuestions = false;
      merged.autoCameraWithLive = false;
      if (merged.mainAiCustomName === 'Stonic' || merged.mainAiCustomName === 'Nova') {
        merged.mainAiCustomName = '';
      }
    }
    return merged;
  });
  const [activePersonaId, setActivePersonaId] = useState<PersonaId>(() =>
    settings.characterVisualMode === 'classic'
      ? 'jarvis'
      : migratePersonaId(loadMigratedStorage<unknown>('active_persona', 'gf'))
  );
  const [memories, setMemories] = useState<MemoryItem[]>(() =>
    dedupeById(loadMigratedStorage('memories', DEFAULT_MEMORIES))
  );
  const [apps, setApps] = useState<WorkspaceApp[]>(() =>
    dedupeById(loadMigratedStorage('apps', DEFAULT_APPS))
  );
  const [files, setFiles] = useState<VirtualFile[]>(() =>
    dedupeById(loadMigratedStorage('files', DEFAULT_FILES))
  );
  const [quickMessages, setQuickMessages] = useState<QuickMessageDraft[]>(() =>
    dedupeById(loadMigratedStorage('quick_messages', []))
  );
  const [dailyPicks, setDailyPicks] = useState<DailyPick[]>(() =>
    dedupeById(loadMigratedStorage('daily_picks', []))
  );
  const [worldHeadlines, setWorldHeadlines] = useState<WorldHeadline[]>(() =>
    dedupeById(loadMigratedStorage('world_headlines', []))
  );
  const [globalPulse, setGlobalPulse] = useState<string>(() =>
    loadMigratedStorage('global_pulse', '')
  );
  const [subTasks, setSubTasks] = useState<SubAgentTask[]>(() =>
    dedupeById(loadMigratedStorage('sub_tasks', []))
  );
  const [systemLogs, setSystemLogs] = useState<SystemLogEntry[]>(() =>
    dedupeById(loadMigratedStorage('logs', []))
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    dedupeById(loadMigratedStorage('chat_history', []))
  );
  const [voiceHistory, setVoiceHistory] = useState<VoiceCommandEntry[]>(() =>
    dedupeById(loadMigratedStorage('voice_history', []))
  );

  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/mobile') return false;
    const saved = loadMigratedStorage<Partial<NovaSettings>>('settings', DEFAULT_SETTINGS);
    return saved.showSplashOnLaunch !== false;
  });

  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const saved = loadMigratedStorage<Partial<NovaSettings>>('settings', DEFAULT_SETTINGS);
    return Boolean(saved.faceLockEnabled);
  });

  const [hudEntranceEpoch, setHudEntranceEpoch] = useState(0);
  const prevHudGateRef = useRef({ splash: showSplash, locked: isLocked });
  useEffect(() => {
    const prev = prevHudGateRef.current;
    if ((prev.splash && !showSplash) || (prev.locked && !isLocked)) {
      setHudEntranceEpoch((e) => e + 1);
    }
    prevHudGateRef.current = { splash: showSplash, locked: isLocked };
  }, [showSplash, isLocked]);

  const [targetAgent, setTargetAgent] = useState<'main' | 'sub'>('main');
  const [companionState, setCompanionState] = useState<CompanionState>('standby');
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [liveInputTranscript, setLiveInputTranscript] = useState('');
  const [liveOutputTranscript, setLiveOutputTranscript] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [pttActive, setPttActive] = useState(false);
  const [loadingPicks, setLoadingPicks] = useState(false);
  const [dailyBriefing, setDailyBriefing] = useState('');
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [loadingWorld, setLoadingWorld] = useState(false);
  const [mediaQuery, setMediaQuery] = useState<string | null>(null);
  const [systemStats, setSystemStats] = useState<LiveSystemStats | null>(null);
  const [visualDiagram, setVisualDiagram] = useState<VisualDiagram | null>(null);
  const [loadingVisual, setLoadingVisual] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [jarvisElevenLabsSpeaking, setJarvisElevenLabsSpeaking] = useState(false);
  const [jarvisTelemetry, setJarvisTelemetry] = useState<JarvisTtsTelemetrySnapshot | null>(null);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  // Multi-Device Bridge, Security & Smart Home State
  const [pairingCode, setPairingCode] = useState('');
  const [devices, setDevices] = useState<ConnectedDeviceInfo[]>([]);
  const [pendingConfirmations, setPendingConfirmations] = useState<PendingDeviceConfirmation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AutomationAuditEntry[]>([]);
  const [lastScreenshot, setLastScreenshot] = useState<string | null>(null);
  const [smartEntities, setSmartEntities] = useState<SmartHomeEntity[]>([]);
  const [loadingSmartHome, setLoadingSmartHome] = useState(false);

  // Nova Personal Browser (hidden until invoked) + Hardware Mute State
  const [browserOpen, setBrowserOpen] = useState<boolean>(false);
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>(INITIAL_BROWSER_TABS);
  const [activeBrowserTabId, setActiveBrowserTabId] = useState<string>('tab-yt');
  const [browserCmdTrigger, setBrowserCmdTrigger] = useState<{ action: string; ts: number } | null>(
    null
  );
  const [micMuted, setMicMuted] = useState(false);

  // Refs for hardware streams, WebSocket, and audio loops
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const bridgeWsRef = useRef<WebSocket | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const liveConnectingRef = useRef(false);
  const liveConnectedRef = useRef(false);
  const liveAttemptIdRef = useRef(0);
  const liveElevenLabsJarvisRef = useRef(false);
  const micMutedRef = useRef(false);
  const lastInteractionAtRef = useRef<number>(Date.now());
  const lastHardwareTranscriptRef = useRef<string>('');
  const lastPersonaTranscriptRef = useRef<string>('');
  const lastLiveBrowserToolAtRef = useRef<number>(0);
  const pcmQueueRef = useRef<PcmPlaybackQueue>(new PcmPlaybackQueue());
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsRequestIdRef = useRef(0);
  const activePersonaIdRef = useRef<PersonaId>(activePersonaId);
  const speechPulseRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const stopWavCaptureRef = useRef<(() => void) | null>(null);
  const pttHoldActiveRef = useRef(false);
  const continuousFailuresRef = useRef(0);
  const liveInAccRef = useRef<string>('');
  const liveOutAccRef = useRef<string>('');
  const autoPicksFetchedRef = useRef(false);
  const autoWorldFetchedRef = useRef(false);
  const sendCommandRef = useRef<
    (rawText: string, includeAwarenessSnapshot?: boolean, uploadedImageBase64?: string) => Promise<void>
  >(async () => {});
  const applyHardwareControlRef = useRef<(action: HardwareControlAction) => Promise<string>>(
    async () => ''
  );
  const startLiveVoiceRef = useRef<(overridePersonaId?: PersonaId) => Promise<void>>(async () => {});
  const stopLiveVoiceRef = useRef<() => void>(() => {});

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('image');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [userLatLng, setUserLatLng] = useState<{ latitude: number; longitude: number } | undefined>(
    undefined
  );
  const authUserRef = useRef<User | null>(null);
  const memoriesRef = useRef<MemoryItem[]>(memories);

  const effectiveAppName = resolveAppName(settings.appName);

  // Effective persona with user's custom AI name applied!
  const activePersona = useMemo(() => {
    const base = personas.find((p) => p.id === activePersonaId) || personas[0];
    const customName = settings.mainAiCustomName.trim();
    return customName ? { ...base, name: customName } : base;
  }, [personas, activePersonaId, settings.mainAiCustomName]);

  useEffect(() => {
    authUserRef.current = authUser;
  }, [authUser]);

  useEffect(() => {
    memoriesRef.current = memories;
  }, [memories]);

  useEffect(() => {
    activePersonaIdRef.current = activePersonaId;
  }, [activePersonaId]);

  useEffect(() => {
    liveConnectedRef.current = liveConnected;
  }, [liveConnected]);

  useEffect(() => {
    document.title = `${effectiveAppName} — ${BRAND_CONFIG.tagline}`;
  }, [effectiveAppName]);

  const appendLog = useCallback(
    (level: SystemLogEntry['level'], source: string, message: string) => {
      setSystemLogs((prev) => [
        {
          id: makeUniqueId('log'),
          level,
          source,
          message,
          timestamp: new Date().toISOString(),
        },
        ...prev.slice(0, 79),
      ]);
    },
    []
  );

  const refreshJarvisTelemetry = useCallback(async () => {
    try {
      const res = await fetch('/api/tts/jarvis/telemetry');
      if (!res.ok) return;
      const data = (await res.json()) as JarvisTtsTelemetrySnapshot;
      if (data && data.summary) {
        setJarvisTelemetry(data);
      }
    } catch {
      // ignore telemetry poll errors
    }
  }, []);

  useEffect(() => {
    if (activePersonaId !== 'jarvis') return;
    void refreshJarvisTelemetry();
    const timer = window.setInterval(() => {
      void refreshJarvisTelemetry();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [activePersonaId, refreshJarvisTelemetry]);

  // Persist local state under centralized nova_* storage keys
  useEffect(() => {
    saveAppStorage('personas', personas);
  }, [personas]);
  useEffect(() => {
    saveAppStorage('active_persona', activePersonaId);
  }, [activePersonaId]);
  useEffect(() => {
    saveAppStorage('settings', settings);
  }, [settings]);
  useEffect(() => {
    saveAppStorage('memories', memories);
  }, [memories]);
  useEffect(() => {
    saveAppStorage('apps', apps);
  }, [apps]);
  useEffect(() => {
    saveAppStorage('files', files);
  }, [files]);
  useEffect(() => {
    saveAppStorage('quick_messages', quickMessages);
  }, [quickMessages]);
  useEffect(() => {
    saveAppStorage('daily_picks', dailyPicks);
  }, [dailyPicks]);
  useEffect(() => {
    saveAppStorage('world_headlines', worldHeadlines);
  }, [worldHeadlines]);
  useEffect(() => {
    saveAppStorage('global_pulse', globalPulse);
  }, [globalPulse]);
  useEffect(() => {
    saveAppStorage('sub_tasks', subTasks.slice(0, 20));
  }, [subTasks]);
  useEffect(() => {
    saveAppStorage('logs', systemLogs.slice(0, 60));
  }, [systemLogs]);
  useEffect(() => {
    saveAppStorage('chat_history', messages.slice(-40));
  }, [messages]);
  useEffect(() => {
    saveAppStorage('voice_history', voiceHistory.slice(0, 60));
  }, [voiceHistory]);

  const recordVoiceCommand = useCallback(
    (transcript: string, mode: VoiceCommandEntry['mode']) => {
      const clean = transcript.trim();
      if (!clean) return;
      setVoiceHistory((prev) => [
        {
          id: makeUniqueId('vox'),
          transcript: clean,
          mode,
          language: settings.speechLang,
          timestamp: new Date().toISOString(),
        },
        ...prev.slice(0, 59),
      ]);
    },
    [settings.speechLang]
  );

  const refreshSystemStats = useCallback(async () => {
    const stats = await readLiveSystemStats();
    setSystemStats(stats);
    return stats;
  }, []);

  useEffect(() => {
    void refreshSystemStats();
  }, [refreshSystemStats]);

  // Unlock browser AudioContext & SpeechSynthesis on first user interaction
  useEffect(() => {
    const unlock = () => unlockAudioPlayback();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Listen for Google Maps Demo Key quota exceeded + optional geolocation
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserLatLng({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
        },
        () => {
          // ignore declined/unavailable location
        },
        { timeout: 5000, maximumAge: 300000 }
      );
    }
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Firebase Auth listener & initial Firestore hydration for signed-in user
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setAuthUser(u);
      authUserRef.current = u;
      if (u && u.emailVerified) {
        try {
          await ensureUserProfileDoc(u);
          const [remoteMemories, remoteChats] = await Promise.all([
            loadMemoriesFromFirestore(u.uid),
            loadChatsFromFirestore(u.uid),
          ]);
          if (remoteMemories.length > 0) {
            setMemories((prev) => dedupeById([...remoteMemories, ...prev]));
          }
          const knownIds = getKnownRemoteMemoryIds(u.uid);
          const localOnly = memoriesRef.current.filter(
            (m) => m.content.trim() && !knownIds.has(sanitizeFirestoreId(m.id))
          );
          if (localOnly.length > 0) {
            queueMemoryUpsertsBatch(u.uid, localOnly);
          }
          if (remoteChats.length > 0) {
            setMessages((prev) => dedupeById([...prev, ...remoteChats]).slice(-60));
          }
        } catch (err) {
          console.error('Firestore sync error:', err);
        }
      }
    });
    return () => unsub();
  }, []);

  // Keep top-left YourWorld webcam video srcObject attached across UI mode switches
  useEffect(() => {
    if (settings.cameraAwareness && cameraVideoRef.current && cameraStreamRef.current) {
      if (cameraVideoRef.current.srcObject !== cameraStreamRef.current) {
        cameraVideoRef.current.srcObject = cameraStreamRef.current;
      }
    }
  }, [settings.cameraAwareness, notchMode]);

  // Capture JPEG snapshot from active Screen or Camera stream
  const captureAwarenessFrame = useCallback(
    (preferred?: 'screen' | 'camera'): { base64: string; source: 'screen' | 'camera' } | null => {
      const tryCapture = (video: HTMLVideoElement | null, source: 'screen' | 'camera') => {
        if (!video || video.readyState < 2 || video.videoWidth === 0) return null;
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 960 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        return { base64: canvas.toDataURL('image/jpeg', 0.72), source };
      };

      if (preferred === 'camera' && settings.cameraAwareness) {
        return tryCapture(cameraVideoRef.current, 'camera');
      }
      if (settings.screenAwareness) {
        const res = tryCapture(screenVideoRef.current, 'screen');
        if (res) return res;
      }
      if (settings.cameraAwareness) {
        return tryCapture(cameraVideoRef.current, 'camera');
      }
      return null;
    },
    [settings.screenAwareness, settings.cameraAwareness]
  );

  const stopScreenAwareness = useCallback(() => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
    setSettings((s) => ({ ...s, screenAwareness: false }));
  }, []);

  const stopCameraAwareness = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null;
    setSettings((s) => ({ ...s, cameraAwareness: false }));
  }, []);

  const toggleScreenAwareness = useCallback(async () => {
    if (settings.screenAwareness) {
      stopScreenAwareness();
      appendLog('info', 'Awareness', 'Screen awareness turned off.');
      return;
    }
    try {
      setErrorBanner(null);
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 5 },
      });
      screenStreamRef.current = stream;
      stream.getVideoTracks()[0].onended = () => {
        stopScreenAwareness();
      };
      setSettings((s) => ({ ...s, screenAwareness: true }));
      appendLog('info', 'Awareness', 'Screen awareness activated.');
      setTimeout(() => {
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setErrorBanner('Screen capture permission was dismissed or blocked by the browser.');
    }
  }, [appendLog, settings.screenAwareness, stopScreenAwareness]);

  const toggleCameraAwareness = useCallback(async () => {
    if (settings.cameraAwareness) {
      stopCameraAwareness();
      appendLog('info', 'Camera', 'Camera awareness turned off.');
      return;
    }
    try {
      setErrorBanner(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 480, height: 360 },
      });
      cameraStreamRef.current = stream;
      setSettings((s) => ({ ...s, cameraAwareness: true }));
      appendLog('info', 'Camera', 'Camera awareness activated.');
      setTimeout(() => {
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setErrorBanner('Camera permission denied or no webcam detected.');
    }
  }, [appendLog, settings.cameraAwareness, stopCameraAwareness]);

  // Stop any ongoing TTS or SpeechSynthesis
  const stopSpeaking = useCallback(() => {
    ttsRequestIdRef.current += 1;
    if (speechPulseRef.current) {
      window.clearInterval(speechPulseRef.current);
      speechPulseRef.current = null;
    }
    stopSharedTtsPlayback();
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    pcmQueueRef.current.interrupt();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setJarvisElevenLabsSpeaking(false);
    setAudioLevel(0);
  }, []);

  // Reliable Browser SpeechSynthesis fallback so AI ALWAYS talks audibly
  const speakWithBrowserFallback = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setCompanionState('standby');
        return;
      }
      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
        const utterance = new SpeechSynthesisUtterance(text);
        const hasBengali = /[\u0980-\u09FF]/.test(text);
        utterance.lang = hasBengali ? 'bn-BD' : 'en-US';
        utterance.rate = Math.min(1.6, Math.max(0.65, settings.voiceSpeed || 1));
        utterance.pitch = Math.min(1.35, Math.max(0.75, settings.voicePitch || 1));

        const voices = window.speechSynthesis.getVoices();
        const preferred = voices.find((v) =>
          hasBengali ? v.lang.startsWith('bn') : v.lang.startsWith('en')
        );
        if (preferred) utterance.voice = preferred;

        setCompanionState('speaking');
        speechPulseRef.current = window.setInterval(() => {
          setAudioLevel(0.28 + Math.random() * 0.42);
        }, 85);

        utterance.onend = () => {
          if (speechPulseRef.current) {
            window.clearInterval(speechPulseRef.current);
            speechPulseRef.current = null;
          }
          setAudioLevel(0);
          setCompanionState(liveConnected ? 'listening' : 'standby');
        };
        utterance.onerror = () => {
          if (speechPulseRef.current) {
            window.clearInterval(speechPulseRef.current);
            speechPulseRef.current = null;
          }
          setAudioLevel(0);
          setCompanionState('standby');
        };

        window.setTimeout(() => {
          try {
            window.speechSynthesis.speak(utterance);
          } catch {
            setAudioLevel(0);
            setCompanionState('standby');
          }
        }, 50);
      } catch {
        setAudioLevel(0);
        setCompanionState('standby');
      }
    },
    [liveConnected, settings.voicePitch, settings.voiceSpeed]
  );

  // Speak text: JARVIS Mode uses exclusive ElevenLabs backend (/api/tts/jarvis); GF Mode uses Gemini TTS unchanged
  const speakText = useCallback(
    async (
      text: string,
      overrideVoice?: VoiceName,
      prebuiltWavBase64?: string,
      overridePersonaId?: PersonaId
    ) => {
      const clean = text.trim();
      const targetPersonaId: PersonaId = overridePersonaId || activePersonaIdRef.current;
      if (!clean && (!prebuiltWavBase64 || targetPersonaId === 'jarvis')) return;

      unlockAudioPlayback();
      stopSpeaking();
      const reqId = ttsRequestIdRef.current;
      setCompanionState('speaking');

      const onFinished = () => {
        if (ttsRequestIdRef.current !== reqId) return;
        if (speechPulseRef.current) {
          window.clearInterval(speechPulseRef.current);
          speechPulseRef.current = null;
        }
        setJarvisElevenLabsSpeaking(false);
        setAudioLevel(0);
        setCompanionState(
          liveConnectedRef.current ? (micMutedRef.current ? 'standby' : 'listening') : 'standby'
        );
      };

      const startPulse = (useAnalyser: boolean) => {
        speechPulseRef.current = window.setInterval(() => {
          if (useAnalyser) {
            const amp = getSharedTtsAmplitude();
            setAudioLevel(amp > 0.02 ? amp : 0.14);
          } else {
            setAudioLevel(0.32 + Math.random() * 0.42);
          }
        }, 55);
      };

      try {
        let audioBase64: string | undefined;
        let audioMimeType = 'audio/wav';
        let isElevenLabsAudio = false;

        if (targetPersonaId === 'jarvis') {
          const ttsStart = performance.now();
          const res = await fetch('/api/tts/jarvis', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: clean,
              mode: 'jarvis',
            }),
          });
          if (ttsRequestIdRef.current !== reqId) return;
          const clientLatencyMs = Math.max(1, Math.round(performance.now() - ttsStart));
          const data = (await res.json()) as {
            audioBase64?: string;
            mimeType?: string;
            cached?: boolean;
            error?: string;
            telemetry?: {
              latencyMs: number;
              cached: boolean;
              event?: JarvisTtsTelemetryEvent;
              summary?: JarvisTtsTelemetrySummary;
            };
          };

          if (data.telemetry?.summary) {
            const telSummary = data.telemetry.summary;
            const telEvent = data.telemetry.event;
            setJarvisTelemetry((prev) => ({
              summary: telSummary,
              events: telEvent
                ? [telEvent, ...(prev?.events || []).filter((e) => e.id !== telEvent.id)].slice(0, 25)
                : prev?.events || [],
            }));
          }

          if (!res.ok || !data.audioBase64) {
            const backendLatency = data.telemetry?.latencyMs ?? clientLatencyMs;
            appendLog(
              'error',
              'JARVIS TTS · ElevenLabs',
              `Fallback (${backendLatency}ms): ${data.error || 'ElevenLabs TTS unavailable'}`
            );
            throw new Error(data.error || 'JARVIS ElevenLabs TTS unavailable');
          }

          const backendLatency = data.telemetry?.latencyMs ?? clientLatencyMs;
          const cacheSummary = data.telemetry?.summary
            ? ` · Cache ${data.telemetry.summary.cacheSize}/${data.telemetry.summary.cacheMax} (${data.telemetry.summary.cacheHitRatePercent}% hit)`
            : '';
          appendLog(
            'info',
            'JARVIS TTS · ElevenLabs',
            `Latency ${backendLatency}ms · ${data.cached ? 'LRU Cache HIT' : 'ElevenLabs API'}${cacheSummary}`
          );

          audioBase64 = data.audioBase64;
          audioMimeType = data.mimeType || 'audio/mpeg';
          isElevenLabsAudio = true;
        } else {
          audioBase64 = prebuiltWavBase64;
          if (!audioBase64) {
            const res = await fetch('/api/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: clean,
                voiceName: overrideVoice || activePersona.voiceName,
              }),
            });
            if (ttsRequestIdRef.current !== reqId) return;
            const data = (await res.json()) as {
              audioBase64?: string;
              mimeType?: string;
              error?: string;
            };
            if (!res.ok || !data.audioBase64) {
              throw new Error(data.error || 'TTS failed');
            }
            audioBase64 = data.audioBase64;
            audioMimeType = data.mimeType || 'audio/wav';
          }
        }

        if (ttsRequestIdRef.current !== reqId || !audioBase64) return;

        setJarvisElevenLabsSpeaking(isElevenLabsAudio);
        startPulse(true);
        const playedViaWebAudio = await playWavBase64(audioBase64, onFinished, {
          speed: settings.voiceSpeed,
          pitch: settings.voicePitch,
        });
        if (ttsRequestIdRef.current !== reqId) return;
        if (playedViaWebAudio) {
          return;
        }

        if (speechPulseRef.current) {
          window.clearInterval(speechPulseRef.current);
          speechPulseRef.current = null;
        }
        startPulse(false);
        const audio = new Audio(`data:${audioMimeType};base64,${audioBase64}`);
        audio.playbackRate = Math.min(1.6, Math.max(0.65, settings.voiceSpeed || 1));
        ttsAudioRef.current = audio;
        audio.onended = onFinished;
        audio.onerror = () => {
          if (ttsRequestIdRef.current === reqId) {
            setJarvisElevenLabsSpeaking(false);
            speakWithBrowserFallback(clean);
          }
        };

        await audio.play();
      } catch {
        if (ttsRequestIdRef.current !== reqId) return;
        setJarvisElevenLabsSpeaking(false);
        // Graceful fallback keeps text chat & conversation flowing even if TTS fails or rate-limits
        speakWithBrowserFallback(clean);
      }
    },
    [
      activePersona.voiceName,
      appendLog,
      settings.voicePitch,
      settings.voiceSpeed,
      speakWithBrowserFallback,
      stopSpeaking,
    ]
  );

  const handleSignInGoogle = useCallback(async () => {
    setAuthBusy(true);
    setErrorBanner(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Google Sign-In failed or was cancelled.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOutGoogle = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOutFirebase();
      setAuthUser(null);
      authUserRef.current = null;
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleTranscribeAudioFile = useCallback(
    async (audioBase64: string, mimeType: string, fileName: string) => {
      setErrorBanner(null);
      setCompanionState('thinking');
      try {
        const res = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            mimeType,
            speechLang: settings.speechLang,
          }),
        });
        const data = (await res.json()) as { text?: string; error?: string };
        if (!res.ok) throw new Error(data.error || 'Audio transcription failed');
        const clean = String(data.text || '').trim();
        if (!clean) {
          setErrorBanner(`No clear speech detected in "${fileName}".`);
          setCompanionState('standby');
          return;
        }
        appendLog('info', 'Transcribe', `Transcribed "${fileName}": ${clean.slice(0, 80)}`);
        await sendCommandRef.current(clean);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Audio transcription failed.');
        setCompanionState('standby');
      }
    },
    [appendLog, settings.speechLang]
  );

  // Save a learned fact into local Memory Circuit + Firestore (when signed in)
  const saveLearnedMemory = useCallback(
    (category: MemoryCategory, content: string, headlineId?: string) => {
      const clean = content.trim();
      if (!clean) return;
      const now = new Date().toISOString();
      const newItem: MemoryItem = {
        id: makeUniqueId('mem'),
        category,
        content: clean,
        createdAt: now,
        updatedAt: now,
      };
      setMemories((prev) => {
        if (prev.some((m) => m.content.toLowerCase() === clean.toLowerCase())) {
          return prev;
        }
        if (authUserRef.current?.emailVerified) {
          queueMemoryUpsert(authUserRef.current.uid, newItem);
        }
        return [newItem, ...prev];
      });
      if (headlineId) {
        setWorldHeadlines((prev) =>
          prev.map((h) => (h.id === headlineId ? { ...h, learned: true } : h))
        );
      }
      appendLog('learn', activePersona.name, `Learned: ${clean}`);
    },
    [activePersona.name, appendLog]
  );

  // Render an interactive schematic & detailed explanation inside Visual Hub
  const generateVisualHubDiagram = useCallback(
    async (topic: string, category = 'Explain', speakExplanation = true) => {
      setLoadingVisual(true);
      setErrorBanner(null);
      appendLog('action', 'Visual Hub', `Generating visual explanation for "${topic}"`);
      try {
        const res = await fetch('/api/visual-hub', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topic, category }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not draw schematic');

        const diagram: VisualDiagram = {
          id: makeUniqueId('vis'),
          title: data.title,
          subtitle: data.subtitle,
          category: data.category,
          svgMarkup: data.svgMarkup,
          callouts: data.callouts || [],
          steps: data.steps || [],
          explanation: data.explanation || '',
        };
        setVisualDiagram(diagram);

        if (speakExplanation && diagram.explanation) {
          setMessages((prev) => [
            ...prev,
            {
              id: makeUniqueId('vismsg'),
              role: 'assistant',
              text: diagram.explanation,
              timestamp: new Date().toISOString(),
              actions: [
                {
                  id: makeUniqueId('act'),
                  type: 'draw_visual_hub',
                  label: `Visual Hub: ${diagram.title}`,
                  detail: 'Rendered diagram & step-by-step guide',
                  timestamp: new Date().toISOString(),
                },
              ],
            },
          ]);
          if (settings.voiceOutputEnabled && !liveConnected) {
            await speakText(diagram.explanation, undefined, data.audioBase64);
          }
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Visual Hub drawing failed.');
      } finally {
        setLoadingVisual(false);
      }
    },
    [appendLog, liveConnected, settings.voiceOutputEnabled, speakText]
  );

  // Execute a heavy background job via nameless, voiceless worker; Main AI explains result
  const runSubAgentTask = useCallback(
    async (taskTitle: string, taskPrompt: string) => {
      const taskId = makeUniqueId('task');
      const now = new Date().toISOString();

      const initialTask: SubAgentTask = {
        id: taskId,
        agentName: 'Worker',
        title: taskTitle,
        prompt: taskPrompt,
        status: 'working',
        progress: 28,
        steps: ['Running heavy job in background worker'],
        createdAt: now,
      };
      setSubTasks((prev) => [initialTask, ...prev]);
      appendLog('agent', 'Worker', `Started heavy job: ${taskTitle}`);

      const progressTimer = window.setInterval(() => {
        setSubTasks((prev) =>
          prev.map((t) =>
            t.id === taskId && t.status === 'working'
              ? { ...t, progress: Math.min(88, t.progress + 12) }
              : t
          )
        );
      }, 900);

      try {
        const res = await fetch('/api/sub-agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            taskTitle,
            taskPrompt,
            userName: settings.userName,
            memories: memories.map((m) => ({ category: m.category, content: m.content })),
          }),
        });
        const data = (await res.json()) as {
          steps?: string[];
          deliverable?: string;
          mainAiBrief?: string;
          sources?: GroundingSource[];
          error?: string;
        };
        window.clearInterval(progressTimer);
        if (!res.ok) throw new Error(data.error || 'Background worker failed');

        setSubTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'completed',
                  progress: 100,
                  steps: data.steps || t.steps,
                  deliverable: data.deliverable,
                  sources: data.sources || [],
                  completedAt: new Date().toISOString(),
                }
              : t
          )
        );

        appendLog('agent', 'Worker', `Completed heavy job: ${taskTitle}`);
        const mainBrief = data.mainAiBrief || `Finished "${taskTitle}". Here is the full breakdown.`;
        const explainedMsg: ChatMessage = {
          id: makeUniqueId('subdone'),
          role: 'assistant',
          senderName: activePersona.name,
          text: data.deliverable ? `${mainBrief}\n\n${data.deliverable}` : mainBrief,
          timestamp: new Date().toISOString(),
          sources: data.sources || [],
        };
        setMessages((prev) => [...prev, explainedMsg]);
        if (authUserRef.current?.emailVerified) {
          void saveChatToFirestore(authUserRef.current.uid, explainedMsg).catch(() => {});
        }

        if (settings.voiceOutputEnabled && !liveConnected && mainBrief) {
          await speakText(mainBrief);
        }
      } catch (err) {
        window.clearInterval(progressTimer);
        const msg = err instanceof Error ? err.message : 'Background worker task failed';
        setSubTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? { ...t, status: 'failed', progress: 100, deliverable: msg }
              : t
          )
        );
        appendLog('error', 'Worker', msg);
      }
    },
    [
      activePersona.name,
      appendLog,
      liveConnected,
      memories,
      settings.userName,
      settings.voiceOutputEnabled,
      speakText,
    ]
  );

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  // Nova Personal Browser Engine
  const loadTabContent = useCallback(
    async (tabId: string, url: string, siteMode: BrowserSiteMode, query?: string) => {
      if (siteMode === 'home' || siteMode === 'whatsapp') {
        setBrowserTabs((prev) =>
          prev.map((t) => (t.id === tabId ? { ...t, loading: false, error: undefined } : t))
        );
        return;
      }

      setBrowserTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, loading: true, error: undefined } : t))
      );

      if (siteMode === 'youtube') {
        const searchQ = (query || '').trim();
        if (!searchQ) {
          setBrowserTabs((prev) =>
            prev.map((t) => (t.id === tabId ? { ...t, loading: false } : t))
          );
          return;
        }
        try {
          const res = await fetch(
            `/api/browser/youtube-search?q=${encodeURIComponent(searchQ)}`
          );
          const data = (await res.json()) as {
            results?: YouTubeVideoItem[];
            error?: string;
          };
          if (!res.ok) throw new Error(data.error || 'YouTube search failed');
          const videos = data.results || [];
          setBrowserTabs((prev) =>
            prev.map((t) =>
              t.id === tabId
                ? {
                    ...t,
                    title: `YouTube: ${searchQ}`,
                    query: searchQ,
                    youtubeResults: videos,
                    activeVideoId: videos[0]?.videoId,
                    loading: false,
                    error: videos.length === 0 ? 'No playable YouTube matches found.' : undefined,
                  }
                : t
            )
          );
        } catch (err) {
          setBrowserTabs((prev) =>
            prev.map((t) =>
              t.id === tabId
                ? {
                    ...t,
                    loading: false,
                    error: err instanceof Error ? err.message : 'YouTube search failed',
                  }
                : t
            )
          );
        }
        return;
      }

      // For standard web pages/searches, let the Live Browser iframe (/api/browser/proxy) render immediately
      // and populate AI Reader metadata quietly in the background without blocking UI loading state.
      if (siteMode === 'web') {
        setBrowserTabs((prev) =>
          prev.map((t) =>
            t.id === tabId ? { ...t, loading: false, proxySupported: true, error: undefined } : t
          )
        );
      }

      try {
        const res = await fetch('/api/browser/web-browse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, query, site: siteMode }),
        });
        const data = (await res.json()) as {
          title?: string;
          url?: string;
          summary?: string;
          links?: Array<{ title: string; url: string; snippet?: string }>;
          proxySupported?: boolean;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Failed to load page');
        setBrowserTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  title: data.title || t.title,
                  url: siteMode === 'web' ? t.url : data.url || url,
                  webSummary: data.summary,
                  webLinks: data.links || [],
                  proxySupported: siteMode === 'web' ? true : data.proxySupported,
                  loading: false,
                  error: undefined,
                }
              : t
          )
        );
      } catch (err) {
        setBrowserTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  loading: false,
                  error:
                    siteMode === 'web'
                      ? undefined
                      : err instanceof Error
                        ? err.message
                        : 'Could not browse page',
                }
              : t
          )
        );
      }
    },
    []
  );

  const openBrowserUrl = useCallback(
    (target: string, query?: string, action?: string) => {
      const actLower = (action || '').toLowerCase();
      if (actLower === 'close_browser' || actLower === 'close') {
        setBrowserOpen(false);
        return;
      }

      setBrowserOpen(true);

      if (
        actLower === 'pause_media' ||
        actLower === 'resume_media' ||
        actLower === 'next_track' ||
        actLower === 'scroll_down' ||
        actLower === 'scroll_up'
      ) {
        setBrowserCmdTrigger({ action: actLower, ts: Date.now() });
        return;
      }

      if (actLower === 'new_tab') {
        const newId = makeUniqueId('tab');
        const siteMode = resolveSiteMode(target || 'home');
        const url = resolveCanonicalUrl(target || 'home', query);
        const newTab: BrowserTab = {
          id: newId,
          title: siteMode === 'home' ? 'Nova Home' : siteMode.toUpperCase(),
          url,
          siteMode,
          query,
          history: [url],
          historyIndex: 0,
        };
        setBrowserTabs((prev) => [...prev, newTab]);
        setActiveBrowserTabId(newId);
        void loadTabContent(newId, url, siteMode, query);
        return;
      }

      const siteMode = resolveSiteMode(target);
      const url = resolveCanonicalUrl(target, query);
      const existingSameSite =
        siteMode !== 'web' && siteMode !== 'home'
          ? browserTabs.find((t) => t.siteMode === siteMode)
          : undefined;
      const targetTabId = existingSameSite?.id || activeBrowserTabId || browserTabs[0]?.id;

      if (!targetTabId) return;

      const labelTitle =
        siteMode === 'youtube'
          ? query
            ? `YouTube: ${query}`
            : 'YouTube'
          : siteMode === 'facebook'
            ? 'Facebook'
            : siteMode === 'whatsapp'
              ? 'WhatsApp'
              : siteMode === 'instagram'
                ? 'Instagram'
                : siteMode === 'spotify'
                  ? 'Spotify'
                  : siteMode === 'home'
                    ? 'Nova Home'
                    : query || target.replace(/^https?:\/\//i, '').split('/')[0] || 'Nova Web';

      setBrowserTabs((prev) =>
        prev.map((t) => {
          if (t.id !== targetTabId) return t;
          const nextHistory = [...t.history.slice(0, t.historyIndex + 1), url];
          return {
            ...t,
            title: labelTitle,
            url,
            siteMode,
            query: query ?? t.query,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        })
      );
      setActiveBrowserTabId(targetTabId);
      void loadTabContent(targetTabId, url, siteMode, query);
    },
    [activeBrowserTabId, browserTabs, loadTabContent]
  );

  const playYouTubeInNovaBrowser = useCallback(
    (query: string) => {
      const cleanQ = query.trim() || 'trending music';
      setMediaQuery(cleanQ);
      openBrowserUrl('youtube', cleanQ, 'search');
      appendLog('action', 'Nova Browser', `Playing "${cleanQ}" on YouTube inside Nova Browser`);
    },
    [appendLog, openBrowserUrl]
  );

  const switchPersonality = useCallback(
    (targetId: PersonaId): string => {
      const normalized: PersonaId = targetId === 'jarvis' ? 'jarvis' : 'gf';
      activePersonaIdRef.current = normalized;
      setActivePersonaId(normalized);
      setSettings((s) => ({
        ...s,
        characterVisualMode: normalized === 'jarvis' ? 'classic' : 'new',
      }));
      appendLog(
        'action',
        'Personality',
        normalized === 'jarvis' ? 'Switched to JARVIS Mode (Classic · Charon)' : 'Switched to GF Mode (New · Kore)'
      );
      if (liveConnected) {
        stopLiveVoiceRef.current();
        window.setTimeout(() => {
          void startLiveVoiceRef.current(normalized);
        }, 280);
      }
      return normalized === 'jarvis'
        ? 'JARVIS mode online. Ready for your command.'
        : 'GF mode on. Bolo ki korte hobe?';
    },
    [appendLog, liveConnected]
  );

  // Execute client-side desktop/workspace actions returned by Gemini tools
  const executeDesktopTool = useCallback(
    async (
      name: string,
      args: Record<string, unknown>
    ): Promise<{ action: ExecutedAction; toolResult: Record<string, unknown> }> => {
      const now = new Date().toISOString();

      if (name === 'delegate_to_sub_assistant') {
        const taskTitle = String(args.taskTitle || 'Heavy Background Task').trim();
        const taskPrompt = String(args.taskPrompt || taskTitle).trim();
        void runSubAgentTask(taskTitle, taskPrompt);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'delegate_to_sub_assistant',
            label: `Background Worker: ${taskTitle}`,
            detail: 'Running silently; Main AI will explain results',
            timestamp: now,
          },
          toolResult: { status: 'delegated', taskTitle },
        };
      }

      if (name === 'draw_visual_hub') {
        const topic = String(args.topic || 'System Architecture').trim();
        const category = String(args.category || 'Explain').trim();
        void generateVisualHubDiagram(topic, category, false);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'draw_visual_hub',
            label: `Visual Hub: ${topic}`,
            detail: 'Drawing schematic & detailed explanation',
            timestamp: now,
          },
          toolResult: { status: 'rendering_in_visual_hub', topic },
        };
      }

      if (name === 'open_app') {
        const appName = String(args.appName || '').trim();
        const url = args.url ? String(args.url) : undefined;
        let matchedApp: WorkspaceApp | undefined;
        setApps((prev) =>
          prev.map((a) => {
            if (
              a.name.toLowerCase().includes(appName.toLowerCase()) ||
              a.id.toLowerCase() === appName.toLowerCase()
            ) {
              matchedApp = a;
              return { ...a, isOpen: true, lastUsed: now };
            }
            return a;
          })
        );
        appendLog('action', 'Skills', `Opened ${matchedApp?.name || appName}`);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'open_app',
            label: `Opened ${matchedApp?.name || appName}`,
            detail: url || matchedApp?.webUrl || 'Active in Skills',
            url: url || (matchedApp?.webUrl.startsWith('http') ? matchedApp.webUrl : undefined),
            timestamp: now,
          },
          toolResult: { status: 'opened', app: matchedApp?.name || appName },
        };
      }

      if (name === 'close_app') {
        const appName = String(args.appName || '').trim();
        setApps((prev) =>
          prev.map((a) =>
            appName.toLowerCase() === 'all' ||
            a.name.toLowerCase().includes(appName.toLowerCase()) ||
            a.id.toLowerCase() === appName.toLowerCase()
              ? { ...a, isOpen: false }
              : a
          )
        );
        appendLog('action', 'Skills', `Closed ${appName}`);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'close_app',
            label: `Closed ${appName}`,
            detail: 'Window closed',
            timestamp: now,
          },
          toolResult: { status: 'closed', app: appName },
        };
      }

      if (name === 'play_media' || name === 'browser_youtube_play') {
        const query = String(args.query || 'lofi chill beats').trim();
        playYouTubeInNovaBrowser(query);
        setApps((prev) =>
          prev.map((a) =>
            a.id === 'youtube' || a.id === 'spotify' ? { ...a, isOpen: true, lastUsed: now } : a
          )
        );
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'browser_youtube',
            label: `Playing "${query}" in Nova Browser`,
            detail: 'YouTube Player active inside Nova Personal Browser',
            url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
            timestamp: now,
          },
          toolResult: { status: 'playing_in_nova_browser', query },
        };
      }

      if (name === 'browser_navigate') {
        const target = String(args.target || 'google').trim();
        const query = args.query ? String(args.query).trim() : undefined;
        const action = args.action ? String(args.action).trim() : 'open';
        openBrowserUrl(target, query, action);
        const canonical = resolveCanonicalUrl(target, query);
        appendLog('action', 'Nova Browser', `Opened ${canonical}`);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'browser_navigate',
            label: query ? `${target}: ${query}` : `Opened ${target} in Nova Browser`,
            detail: canonical,
            url: canonical.startsWith('http') ? canonical : undefined,
            timestamp: now,
          },
          toolResult: { status: 'navigated_in_nova_browser', target, url: canonical, action },
        };
      }

      if (name === 'control_assistant_hardware') {
        const hwAct = String(args.action || 'mic_off').trim() as HardwareControlAction;
        const detail = await applyHardwareControlRef.current(hwAct);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'hardware_control',
            label: `Hardware: ${hwAct.replace('_', ' ')}`,
            detail,
            timestamp: now,
          },
          toolResult: { status: 'executed', action: hwAct, detail },
        };
      }

      if (name === 'switch_personality') {
        const targetId: PersonaId =
          String(args.mode || '').toLowerCase() === 'jarvis' ? 'jarvis' : 'gf';
        const msg = switchPersonality(targetId);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'switch_personality',
            label: targetId === 'jarvis' ? 'Switched to JARVIS Mode' : 'Switched to GF Mode',
            detail: msg,
            timestamp: now,
          },
          toolResult: { status: 'switched', mode: targetId, message: msg },
        };
      }

      if (name === 'create_folder') {
        const folderName = String(args.folderName || 'New Folder').trim();
        const newFolder: VirtualFile = {
          id: makeUniqueId('folder'),
          name: folderName,
          type: 'folder',
          parentId: null,
          updatedAt: now,
        };
        setFiles((prev) => [newFolder, ...prev]);
        appendLog('action', 'Vault', `Created folder "${folderName}"`);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'create_folder',
            label: `Created folder "${folderName}"`,
            detail: 'Saved to Local File Vault',
            timestamp: now,
          },
          toolResult: { status: 'created', folderName },
        };
      }

      if (name === 'find_file') {
        const query = String(args.query || '').toLowerCase();
        const matches = files.filter(
          (f) =>
            f.name.toLowerCase().includes(query) ||
            (f.content || '').toLowerCase().includes(query)
        );
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'find_file',
            label: `Searched Vault for "${args.query}"`,
            detail:
              matches.length > 0
                ? `Found: ${matches.map((m) => m.name).join(', ')}`
                : 'No matching files found',
            timestamp: now,
          },
          toolResult: { matches: matches.map((m) => m.name) },
        };
      }

      if (name === 'send_message') {
        const recipient = String(args.recipient || 'Contact');
        const body = String(args.message || '');
        const channel = String(args.channel || '').toLowerCase().includes('email')
          ? 'Email'
          : 'WhatsApp';
        const draft: QuickMessageDraft = {
          id: makeUniqueId('msg'),
          recipient,
          channel,
          body,
          timestamp: now,
          sent: false,
        };
        setQuickMessages((prev) => [draft, ...prev]);
        appendLog('action', 'Dispatch', `Prepared ${channel} to ${recipient}`);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'send_message',
            label: `Drafted ${channel} to ${recipient}`,
            detail: body,
            url:
              channel === 'WhatsApp'
                ? `https://wa.me/?text=${encodeURIComponent(`${recipient}: ${body}`)}`
                : `mailto:${encodeURIComponent(recipient)}?body=${encodeURIComponent(body)}`,
            timestamp: now,
          },
          toolResult: { status: 'draft_ready', recipient, channel },
        };
      }

      if (name === 'save_memory') {
        if (settings.memoryPaused) {
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'save_memory',
              label: 'Memory paused',
              detail: 'Skipped saving while Memory Circuit is paused',
              timestamp: now,
            },
            toolResult: { status: 'paused' },
          };
        }
        const category = (['profile', 'preference', 'routine', 'project', 'note'].includes(
          String(args.category)
        )
          ? String(args.category)
          : 'note') as MemoryCategory;
        const content = String(args.content || '').trim();
        if (content) {
          saveLearnedMemory(category, content);
        }
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'save_memory',
            label: 'Memory updated',
            detail: content,
            timestamp: now,
          },
          toolResult: { status: 'saved', category, content },
        };
      }

      if (name === 'delete_memory') {
        const q = String(args.query || '').trim().toLowerCase();
        if (!q) {
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'save_memory',
              label: 'Memory unchanged',
              detail: 'No target memory specified',
              timestamp: now,
            },
            toolResult: { status: 'noop' },
          };
        }
        const matched = memoriesRef.current.filter((m) =>
          m.content.toLowerCase().includes(q)
        );
        if (matched.length > 0) {
          const matchedIds = new Set(matched.map((m) => m.id));
          setMemories((prev) => prev.filter((m) => !matchedIds.has(m.id)));
          if (authUserRef.current?.emailVerified) {
            for (const item of matched) {
              queueMemoryDelete(authUserRef.current.uid, item.id);
            }
          }
          appendLog('action', 'Memory', `Removed ${matched.length} memory matching "${q}"`);
        }
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'save_memory',
            label: matched.length > 0 ? 'Memory forgotten' : 'No matching memory',
            detail:
              matched.length > 0
                ? `Removed ${matched.length} item(s) matching "${args.query}"`
                : `No saved memory matched "${args.query}"`,
            timestamp: now,
          },
          toolResult: { status: 'deleted', count: matched.length },
        };
      }

      if (name === 'device_control') {
        const command = String(args.command || '').trim();
        const targetPlatform = (['windows', 'android', 'mobile-pwa', 'any'].includes(
          String(args.targetPlatform)
        )
          ? String(args.targetPlatform)
          : 'windows') as DevicePlatform | 'any';
        const cmdArgs = args.value !== undefined ? { value: args.value } : args;
        try {
          const res = await fetch('/api/device/command', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command, args: cmdArgs, targetPlatform }),
          });
          const data = (await res.json()) as {
            status?: string;
            message?: string;
            confirmation?: PendingDeviceConfirmation;
          };
          appendLog(
            'action',
            'Device Bridge',
            data.message || `${command} (${data.status || 'sent'})`
          );
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'device_control',
              label:
                data.status === 'confirmation_required'
                  ? `Confirm ${command} on ${targetPlatform}`
                  : `Device: ${command}`,
              detail: data.message || data.confirmation?.reason || 'Dispatched',
              timestamp: now,
            },
            toolResult: { status: data.status || 'dispatched', message: data.message },
          };
        } catch (err) {
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'device_control',
              label: `Device ${command} failed`,
              detail: err instanceof Error ? err.message : 'Bridge error',
              timestamp: now,
            },
            toolResult: { status: 'error' },
          };
        }
      }

      if (name === 'control_smart_home') {
        const domain = String(args.domain || 'light').trim();
        const service = String(args.service || 'toggle').trim();
        const entityId = args.entityId
          ? String(args.entityId).trim()
          : smartEntities.find((e) => e.domain === domain)?.entity_id;

        if (!settings.homeAssistantUrl.trim() || !settings.homeAssistantToken.trim()) {
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'smart_home',
              label: `Smart Home not configured`,
              detail: 'Add Home Assistant URL & token in Devices',
              timestamp: now,
            },
            toolResult: { status: 'not_configured' },
          };
        }
        try {
          const res = await fetch('/api/smarthome/call-service', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: settings.homeAssistantUrl,
              token: settings.homeAssistantToken,
              domain,
              service,
              entityId,
            }),
          });
          appendLog('action', 'Smart Home', `${domain}.${service} -> ${entityId || domain}`);
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'smart_home',
              label: `Smart Home: ${domain}.${service}`,
              detail: entityId || domain,
              timestamp: now,
            },
            toolResult: { status: res.ok ? 'executed' : 'error', domain, service, entityId },
          };
        } catch {
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'smart_home',
              label: `Smart Home failed`,
              detail: `${domain}.${service}`,
              timestamp: now,
            },
            toolResult: { status: 'error' },
          };
        }
      }

      const freshStats = await refreshSystemStats();
      return {
        action: {
          id: makeUniqueId('act'),
          type: 'get_pc_stats',
          label: 'Checked PC Telemetry',
          detail: `${freshStats.cores} cores · ${freshStats.memoryGb} RAM · ${freshStats.batteryLevel} · ${freshStats.networkType}`,
          timestamp: now,
        },
        toolResult: { stats: freshStats },
      };
    },
    [
      appendLog,
      files,
      generateVisualHubDiagram,
      refreshSystemStats,
      runSubAgentTask,
      saveLearnedMemory,
      settings.homeAssistantToken,
      settings.homeAssistantUrl,
      settings.memoryPaused,
      smartEntities,
      openBrowserUrl,
      playYouTubeInNovaBrowser,
      switchPersonality,
    ]
  );

  // Standard / Push-to-Talk Chat Request
  const sendCommand = useCallback(
    async (
      rawText: string,
      includeAwarenessSnapshot = false,
      uploadedImageBase64?: string
    ) => {
      const text = rawText.trim();
      if (!text && !includeAwarenessSnapshot && !uploadedImageBase64) return;
      lastInteractionAtRef.current = Date.now();
      unlockAudioPlayback();

      // Instant deterministic hardware control & GF <-> JARVIS personality switching
      if (!includeAwarenessSnapshot && !uploadedImageBase64) {
        const personaSwitch = detectPersonaSwitchCommand(text);
        if (personaSwitch) {
          const confirmReply = switchPersonality(personaSwitch);
          const nextVoice: VoiceName = personaSwitch === 'jarvis' ? 'Charon' : 'Kore';
          setMessages((prev) => [
            ...prev,
            {
              id: makeUniqueId('usr'),
              role: 'user',
              text,
              timestamp: new Date().toISOString(),
            },
            {
              id: makeUniqueId('ast'),
              role: 'assistant',
              text: confirmReply,
              timestamp: new Date().toISOString(),
              actions: [
                {
                  id: makeUniqueId('act'),
                  type: 'switch_personality',
                  label:
                    personaSwitch === 'jarvis'
                      ? 'Switched to JARVIS Mode'
                      : 'Switched to GF Mode',
                  detail: confirmReply,
                  timestamp: new Date().toISOString(),
                },
              ],
            },
          ]);
          if (settings.voiceOutputEnabled && !liveConnected) {
            void speakText(confirmReply, nextVoice, undefined, personaSwitch);
          }
          return;
        }

        const hwCmd = detectHardwareVoiceCommand(text);
        if (hwCmd) {
          const confirmReply = await applyHardwareControlRef.current(hwCmd);
          const userMsg: ChatMessage = {
            id: makeUniqueId('usr'),
            role: 'user',
            text,
            timestamp: new Date().toISOString(),
          };
          const astMsg: ChatMessage = {
            id: makeUniqueId('ast'),
            role: 'assistant',
            text: confirmReply,
            timestamp: new Date().toISOString(),
            actions: [
              {
                id: makeUniqueId('act'),
                type: 'hardware_control',
                label: `Executed: ${hwCmd.replace('_', ' ')}`,
                detail: confirmReply,
                timestamp: new Date().toISOString(),
              },
            ],
          };
          setMessages((prev) => [...prev, userMsg, astMsg]);
          if (
            settings.voiceOutputEnabled &&
            hwCmd !== 'voice_off' &&
            hwCmd !== 'stop_speaking' &&
            !liveConnected
          ) {
            void speakText(confirmReply);
          }
          return;
        }

        const directBrowser = detectDirectBrowserIntent(text);
        if (directBrowser?.kind === 'close' || directBrowser?.kind === 'home') {
          const isClose = directBrowser.kind === 'close';
          setBrowserOpen(!isClose);
          if (!isClose) {
            openBrowserUrl('home');
          }
          const replyText = isClose
            ? 'Nova Browser closed.'
            : `${effectiveAppName} Personal Browser opened.`;
          setMessages((prev) => [
            ...prev,
            {
              id: makeUniqueId('usr'),
              role: 'user',
              text,
              timestamp: new Date().toISOString(),
            },
            {
              id: makeUniqueId('ast'),
              role: 'assistant',
              text: replyText,
              timestamp: new Date().toISOString(),
              actions: isClose
                ? undefined
                : [
                    {
                      id: makeUniqueId('act'),
                      type: 'browser_navigate',
                      label: 'Opened Nova Personal Browser',
                      detail: 'Floating desktop browser popup',
                      timestamp: new Date().toISOString(),
                    },
                  ],
            },
          ]);
          if (settings.voiceOutputEnabled && !liveConnected) {
            void speakText(replyText);
          }
          return;
        }
      }

      // If Live Voice is active and connected, route plain text commands through the live session!
      if (
        liveConnected &&
        wsRef.current?.readyState === WebSocket.OPEN &&
        !includeAwarenessSnapshot &&
        !uploadedImageBase64 &&
        targetAgent !== 'sub'
      ) {
        const userMsg: ChatMessage = {
          id: makeUniqueId('live-usr'),
          role: 'user',
          text,
          timestamp: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, userMsg]);
        if (authUserRef.current?.emailVerified) {
          void saveChatToFirestore(authUserRef.current.uid, userMsg).catch(() => {});
        }
        wsRef.current.send(JSON.stringify({ type: 'text', text }));
        return;
      }

      // Direct assignment to background worker if user toggled targetAgent === 'sub'
      if (targetAgent === 'sub' && !includeAwarenessSnapshot) {
        const userMsg: ChatMessage = {
          id: makeUniqueId('usr'),
          role: 'user',
          text,
          timestamp: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, userMsg]);
        if (authUserRef.current?.emailVerified) {
          void saveChatToFirestore(authUserRef.current.uid, userMsg).catch(() => {});
        }
        const title = text.length > 44 ? `${text.slice(0, 44)}...` : text;
        if (settings.voiceOutputEnabled) {
          void speakText('Running this in the background for you now.');
        }
        await runSubAgentTask(title, text);
        return;
      }

      if (
        liveConnected &&
        wsRef.current?.readyState === WebSocket.OPEN &&
        !includeAwarenessSnapshot &&
        !uploadedImageBase64
      ) {
        const directIntent = detectDirectBrowserIntent(text);
        if (directIntent) {
          lastLiveBrowserToolAtRef.current = Date.now();
          if (directIntent.kind === 'close') setBrowserOpen(false);
          else if (directIntent.kind === 'youtube') playYouTubeInNovaBrowser(directIntent.query || 'trending music');
          else if (directIntent.kind === 'home') openBrowserUrl('home');
          else openBrowserUrl(directIntent.target, 'query' in directIntent ? directIntent.query : undefined);
        }
        wsRef.current.send(JSON.stringify({ type: 'text', text }));
        setMessages((prev) => [
          ...prev,
          {
            id: makeUniqueId('usr'),
            role: 'user',
            text,
            timestamp: new Date().toISOString(),
          },
        ]);
        return;
      }

      stopSpeaking();
      setErrorBanner(null);
      setIsSending(true);
      setCompanionState(includeAwarenessSnapshot || uploadedImageBase64 ? 'observing' : 'thinking');

      const snapshot =
        includeAwarenessSnapshot || settings.screenAwareness || settings.cameraAwareness
          ? captureAwarenessFrame()
          : null;

      const attachedImg = uploadedImageBase64 || snapshot?.base64 || null;
      const attachedSrc = uploadedImageBase64 ? 'camera' : snapshot?.source || null;

      const userMsg: ChatMessage = {
        id: makeUniqueId('usr'),
        role: 'user',
        text: text || 'Look at what is on my screen/camera right now.',
        timestamp: new Date().toISOString(),
        imagePreview: includeAwarenessSnapshot || uploadedImageBase64 ? attachedImg || undefined : undefined,
      };
      setMessages((prev) => [...prev, userMsg]);
      if (authUserRef.current?.emailVerified) {
        void saveChatToFirestore(authUserRef.current.uid, userMsg).catch(() => {});
      }

      try {
        const stats = systemStats || (await refreshSystemStats());
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appName: effectiveAppName,
            message: userMsg.text,
            history: messages.slice(-14).map((m) => ({
              role: m.role === 'user' ? 'user' : 'assistant',
              text: m.text,
            })),
            persona: {
              name: activePersona.name,
              role: activePersona.role,
              systemPrompt: activePersona.systemPrompt,
              voiceName: activePersona.voiceName,
            },
            memories: memories.map((m) => ({ category: m.category, content: m.content })),
            memoryPaused: settings.memoryPaused,
            userName: settings.userName,
            chatModelTier: settings.chatModelTier || 'fast',
            userLatLng,
            autoDelegateLargeTasks: settings.autoDelegateLargeTasks,
            awarenessImageBase64: attachedImg,
            awarenessSource: attachedSrc,
            pcStats: stats as unknown as Record<string, string | number | boolean>,
            openApps: apps.filter((a) => a.isOpen).map((a) => a.name),
            workspaceFiles: files.map((f) => `${f.type === 'folder' ? '[Folder]' : '[File]'} ${f.name}`),
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Chat request failed');

        const executedActions: ExecutedAction[] = [];
        for (const call of data.toolCalls || []) {
          const { action } = await executeDesktopTool(call.name, call.args || {});
          executedActions.push(action);
        }

        // Guaranteed fallback if user explicitly asked to open YouTube / Facebook / WhatsApp / Browser
        const alreadyOpenedBrowser = executedActions.some(
          (a) =>
            a.type === 'browser_youtube' ||
            a.type === 'browser_navigate' ||
            a.type === 'play_media'
        );
        if (!alreadyOpenedBrowser && !includeAwarenessSnapshot) {
          const directIntent = detectDirectBrowserIntent(userMsg.text);
          if (directIntent) {
            if (directIntent.kind === 'close') {
              setBrowserOpen(false);
            } else if (directIntent.kind === 'youtube') {
              const q = directIntent.query || 'trending music';
              playYouTubeInNovaBrowser(q);
              executedActions.push({
                id: makeUniqueId('act'),
                type: 'browser_youtube',
                label: `Playing "${q}" in Nova Browser`,
                detail: 'YouTube Player active inside Nova Personal Browser',
                url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
                timestamp: new Date().toISOString(),
              });
            } else if (directIntent.kind === 'home') {
              openBrowserUrl('home');
              executedActions.push({
                id: makeUniqueId('act'),
                type: 'browser_navigate',
                label: 'Opened Nova Personal Browser',
                detail: 'nova://home',
                timestamp: new Date().toISOString(),
              });
            } else {
              const q = 'query' in directIntent ? directIntent.query : undefined;
              openBrowserUrl(directIntent.target, q);
              executedActions.push({
                id: makeUniqueId('act'),
                type: 'browser_navigate',
                label: `Opened ${directIntent.target} in Nova Browser`,
                detail: resolveCanonicalUrl(directIntent.target, q),
                timestamp: new Date().toISOString(),
              });
            }
          }
        }

        // Auto-open Visual Hub if user explicitly asked to explain/visualize and tool wasn't triggered
        const wantsExplain =
          /\b(explain|visualize|diagram|blueprint|flowchart|bujhai|bujhao|ki bhabe|dekhaw)\b/i.test(
            userMsg.text
          );
        const alreadyDrewVisual = executedActions.some((a) => a.type === 'draw_visual_hub');
        if (wantsExplain && !alreadyDrewVisual) {
          void generateVisualHubDiagram(userMsg.text, 'Explain', false);
        }

        const assistantMsg: ChatMessage = {
          id: makeUniqueId('ast'),
          role: 'assistant',
          text: data.reply,
          timestamp: new Date().toISOString(),
          sources: data.sources || [],
          actions: executedActions,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        if (authUserRef.current?.emailVerified) {
          void saveChatToFirestore(authUserRef.current.uid, assistantMsg).catch(() => {});
        }

        if (settings.voiceOutputEnabled) {
          const switched = executedActions.find((a) => a.type === 'switch_personality');
          const switchedMode: PersonaId | undefined = switched
            ? switched.label.toLowerCase().includes('jarvis')
              ? 'jarvis'
              : 'gf'
            : undefined;
          const overrideVoice: VoiceName | undefined = switchedMode
            ? switchedMode === 'jarvis'
              ? 'Charon'
              : 'Kore'
            : undefined;
          await speakText(data.reply, overrideVoice, data.audioBase64, switchedMode);
        } else {
          setCompanionState('standby');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : `Unable to reach ${effectiveAppName} server.`;
        setErrorBanner(msg);
        appendLog('error', activePersona.name, msg);
        setMessages((prev) => [
          ...prev,
          {
            id: makeUniqueId('err'),
            role: 'assistant',
            text: msg,
            timestamp: new Date().toISOString(),
          },
        ]);
        if (settings.voiceOutputEnabled) {
          await speakText(msg);
        } else {
          setCompanionState('standby');
        }
      } finally {
        setIsSending(false);
      }
    },
    [
      activePersona,
      appendLog,
      apps,
      captureAwarenessFrame,
      effectiveAppName,
      executeDesktopTool,
      files,
      generateVisualHubDiagram,
      liveConnected,
      memories,
      messages,
      openBrowserUrl,
      playYouTubeInNovaBrowser,
      refreshSystemStats,
      runSubAgentTask,
      settings.autoDelegateLargeTasks,
      settings.cameraAwareness,
      settings.chatModelTier,
      settings.memoryPaused,
      settings.screenAwareness,
      settings.userName,
      settings.voiceOutputEnabled,
      speakText,
      stopSpeaking,
      switchPersonality,
      systemStats,
      targetAgent,
      userLatLng,
    ]
  );

  useEffect(() => {
    sendCommandRef.current = sendCommand;
  }, [sendCommand]);

  // Stop Live Voice Session
  const stopLiveVoice = useCallback(() => {
    liveAttemptIdRef.current += 1;
    // Commit any unfinished live transcripts into permanent chat history before closing
    const remIn = liveInAccRef.current.trim();
    const remOut = liveOutAccRef.current.trim();
    if (remIn || remOut) {
      setMessages((prev) => {
        const additions: ChatMessage[] = [];
        if (remIn) {
          additions.push({
            id: makeUniqueId('live-usr'),
            role: 'user',
            text: remIn,
            timestamp: new Date().toISOString(),
          });
        }
        if (remOut) {
          additions.push({
            id: makeUniqueId('live-ast'),
            role: 'assistant',
            text: remOut,
            timestamp: new Date().toISOString(),
          });
        }
        return [...prev, ...additions];
      });
    }
    liveInAccRef.current = '';
    liveOutAccRef.current = '';

    const activeWs = wsRef.current;
    wsRef.current = null;
    if (activeWs) {
      try {
        if (activeWs.readyState === WebSocket.OPEN) {
          activeWs.send(JSON.stringify({ type: 'stop' }));
        }
        activeWs.close(1000, 'user_stop');
      } catch {
        // ignore
      }
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    if (stopWavCaptureRef.current) {
      stopWavCaptureRef.current();
      stopWavCaptureRef.current = null;
    }

    liveConnectingRef.current = false;
    setLiveConnecting(false);
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      micProcessorRef.current = null;
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (micCtxRef.current && micCtxRef.current.state !== 'closed') {
      void micCtxRef.current.close().catch(() => {});
    }
    micCtxRef.current = null;
    pcmQueueRef.current.interrupt();
    liveElevenLabsJarvisRef.current = false;
    liveConnectedRef.current = false;

    setPttActive(false);
    setLiveConnected(false);
    setLiveInputTranscript('');
    setLiveOutputTranscript('');
    setAudioLevel(0);
    setCompanionState('standby');
  }, []);

  // Universal WebAudio WAV Recorder -> Gemini Transcribe fallback (works in any browser / iframe)
  const startWavMicCapture = useCallback(async () => {
    try {
      unlockAudioPlayback();
      stopSpeaking();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });

      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const source = ctx.createMediaStreamSource(stream);
      const filteredSource = createVoiceInputFilterChain(ctx, source);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const muteGain = ctx.createGain();
      muteGain.gain.value = 0;
      filteredSource.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(ctx.destination);

      const chunks: Float32Array[] = [];
      let heardSpeech = false;
      let lastSpeechAt = Date.now();
      const startedAt = Date.now();
      let stopped = false;

      setPttActive(true);
      setCompanionState('listening');
      setLiveInputTranscript(
        settings.pttMode === 'hold'
          ? 'Listening... release to send'
          : 'Listening... speak now (click Mic again to send)'
      );

      const finishCapture = async () => {
        if (stopped) return;
        stopped = true;
        stopWavCaptureRef.current = null;
        try {
          processor.disconnect();
          filteredSource.disconnect();
          source.disconnect();
          muteGain.disconnect();
          stream.getTracks().forEach((t) => t.stop());
          if (ctx.state !== 'closed') await ctx.close();
        } catch {
          // ignore
        }

        setPttActive(false);
        setAudioLevel(0);

        if (chunks.length === 0) {
          setLiveInputTranscript('');
          setCompanionState('standby');
          return;
        }

        setCompanionState('thinking');
        setLiveInputTranscript('Transcribing your voice...');
        try {
          const { wavBase64, pcm16kBase64 } = encodeFloatChunksTo16kWavAndPcm(
            chunks,
            ctx.sampleRate
          );
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: wavBase64,
              mimeType: 'audio/wav',
              pcm16kBase64,
              speechLang: settings.speechLang,
            }),
          });
          const data = await res.json();
          setLiveInputTranscript('');
          const spoken = String(data.text || '').trim();
          if (res.ok && spoken) {
            recordVoiceCommand(
              spoken,
              settings.pttMode === 'hold' ? 'ptt-hold' : 'ptt-toggle'
            );
            await sendCommand(spoken);
          } else {
            setErrorBanner(
              data.error || 'Could not hear clearly. Please speak again or type below.'
            );
            setCompanionState('standby');
          }
        } catch (err) {
          setLiveInputTranscript('');
          setErrorBanner(
            err instanceof Error ? err.message : 'Voice transcription failed.'
          );
          setCompanionState('standby');
        }
      };

      stopWavCaptureRef.current = () => {
        void finishCapture();
      };

      processor.onaudioprocess = (ev) => {
        if (stopped) return;
        const ch = ev.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(ch));
        const rms = computeRmsLevel(ch);
        setAudioLevel(rms);
        const now = Date.now();
        if (rms > 0.06) {
          heardSpeech = true;
          lastSpeechAt = now;
        }
        // Auto-finish after 1.7s silence once user spoke (when not actively holding PTT), or max 12s
        if (
          (!pttHoldActiveRef.current && heardSpeech && now - lastSpeechAt > 1700) ||
          now - startedAt > 12000
        ) {
          void finishCapture();
        }
      };
      return true;
    } catch {
      setPttActive(false);
      setLiveInputTranscript('');
      setAudioLevel(0);
      setCompanionState('standby');
      setErrorBanner('Microphone permission was denied. Allow mic access or type below.');
      return false;
    }
  }, [recordVoiceCommand, sendCommand, settings.pttMode, settings.speechLang, stopSpeaking]);

  // Capture one spoken turn -> puts user speech in Chat -> gets AI reply -> puts in Chat & speaks!
  const startSpeechInput = useCallback(
    (keepAudio = false, wakeCheckOnly = false) => {
      const SpeechCtor =
        (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

      if (!SpeechCtor) {
        if (wakeCheckOnly) return false;
        void startWavMicCapture();
        return true;
      }

      unlockAudioPlayback();
      if (!keepAudio) {
        stopSpeaking();
      }
      const rec = new SpeechCtor();
      rec.lang = settings.speechLang || 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      recognitionRef.current = rec;

      let finalTranscript = '';
      let fellBackToWav = false;
      setPttActive(!wakeCheckOnly);
      if (!wakeCheckOnly) {
        setCompanionState('listening');
        setAudioLevel(0.35);
      }

      rec.onresult = (ev) => {
        let text = '';
        for (let i = 0; i < ev.results.length; i++) {
          text += ev.results[i][0].transcript;
        }
        finalTranscript = text;
        if (!wakeCheckOnly) {
          setLiveInputTranscript(text);
        }
      };

      rec.onerror = (ev) => {
        const errCode = ev?.error || '';
        recognitionRef.current = null;
        if (wakeCheckOnly) {
          continuousFailuresRef.current += 1;
          setPttActive(false);
          return;
        }
        if (
          errCode === 'network' ||
          errCode === 'service-not-allowed' ||
          errCode === 'language-not-supported' ||
          errCode === 'audio-capture' ||
          errCode === 'not-allowed'
        ) {
          fellBackToWav = true;
          void startWavMicCapture();
          return;
        }
        setPttActive(false);
        setAudioLevel(0);
        setCompanionState('standby');
      };

      rec.onend = () => {
        recognitionRef.current = null;
        if (fellBackToWav) return;
        setPttActive(false);
        setAudioLevel(0);
        const clean = finalTranscript.trim();
        setLiveInputTranscript('');

        if (clean) {
          continuousFailuresRef.current = 0;
          if (wakeCheckOnly) {
            const wake = (settings.wakeWord || 'Hey Nova').trim().toLowerCase();
            const lower = clean.toLowerCase();
            if (lower.includes(wake)) {
              const stripped = clean.replace(new RegExp(wake.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '').trim();
              recordVoiceCommand(stripped || clean, 'wake-word');
              if (stripped) {
                void sendCommand(stripped);
              } else {
                void speakText(`Yes ${settings.userName}? I am listening.`);
                window.setTimeout(() => startSpeechInput(false, false), 900);
              }
              return;
            }
            setCompanionState('standby');
            return;
          }

          recordVoiceCommand(
            clean,
            settings.continuousListening
              ? 'continuous'
              : settings.pttMode === 'hold'
                ? 'ptt-hold'
                : 'ptt-toggle'
          );
          void sendCommand(clean);
        } else {
          setCompanionState('standby');
        }
      };

      try {
        rec.start();
        return true;
      } catch {
        if (wakeCheckOnly) return false;
        fellBackToWav = true;
        void startWavMicCapture();
        return true;
      }
    },
    [
      recordVoiceCommand,
      sendCommand,
      settings.continuousListening,
      settings.pttMode,
      settings.speechLang,
      settings.userName,
      settings.wakeWord,
      speakText,
      startWavMicCapture,
      stopSpeaking,
    ]
  );

  // Start Real-Time Gemini Live Voice Session (quiet listening ready — no repeated Salam)
  const startLiveVoice = useCallback(async (overridePersonaId?: PersonaId) => {
    if (liveConnected && !overridePersonaId) {
      stopLiveVoice();
      return;
    }
    if (liveConnectingRef.current && !overridePersonaId) {
      return;
    }
    const attemptId = ++liveAttemptIdRef.current;
    liveConnectingRef.current = true;
    setLiveConnecting(true);

    // Stop any passive SpeechRecognition / PTT capture cleanly before starting Live so stale onend handlers cannot reset state
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (stopWavCaptureRef.current) {
      stopWavCaptureRef.current();
      stopWavCaptureRef.current = null;
    }
    setPttActive(false);

    if (wsRef.current) {
      const prevWs = wsRef.current;
      wsRef.current = null;
      try {
        prevWs.close(1000, 'restart_live');
      } catch {
        // ignore
      }
    }

    const chosenId = overridePersonaId || activePersonaId;
    const basePersona = personas.find((p) => p.id === chosenId) || activePersona;
    const customName = settings.mainAiCustomName.trim();
    const targetPersona = customName ? { ...basePersona, name: customName } : basePersona;

    // Warm up BOTH 24kHz playback and 16kHz capture AudioContexts synchronously inside the click gesture
    stopSpeaking();
    unlockAudioPlayback();
    try {
      pcmQueueRef.current.warmUp();
    } catch {
      // ignore if blocked
    }
    if (!micCtxRef.current || micCtxRef.current.state === 'closed') {
      try {
        micCtxRef.current = new AudioContext({ sampleRate: 16000 });
      } catch {
        try {
          micCtxRef.current = new AudioContext();
        } catch {
          micCtxRef.current = null;
        }
      }
    }
    if (micCtxRef.current && micCtxRef.current.state === 'suspended') {
      void micCtxRef.current.resume().catch(() => {});
    }

    setErrorBanner(null);
    setMicMuted(false);
    micMutedRef.current = false;
    lastInteractionAtRef.current = Date.now();
    setCompanionState('thinking');

    // Auto-enable webcam if Auto-Camera with Live is enabled
    if (settings.autoCameraWithLive && !settings.cameraAwareness) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: 480, height: 360 },
        });
        if (liveAttemptIdRef.current !== attemptId) {
          camStream.getTracks().forEach((t) => t.stop());
          return;
        }
        cameraStreamRef.current = camStream;
        setSettings((s) => ({ ...s, cameraAwareness: true }));
        setTimeout(() => {
          if (cameraVideoRef.current) {
            cameraVideoRef.current.srcObject = camStream;
          }
        }, 60);
      } catch {
        // Webcam optional or blocked; proceed cleanly with audio
      }
    }

    let micStream: MediaStream | null = null;
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
        } catch {
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      }
    } catch {
      micStream = null;
    }

    if (liveAttemptIdRef.current !== attemptId) {
      micStream?.getTracks().forEach((t) => t.stop());
      return;
    }

    if (micStream && micStream.getAudioTracks().length === 0) {
      micStream = null;
    }

    if (micStream) {
      micStreamRef.current = micStream;
    } else {
      setMicMuted(true);
      micMutedRef.current = true;
      setErrorBanner(
        'Microphone unavailable or blocked — Live Voice is listening in text mode (allow mic in browser to speak).'
      );
    }

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live`);
      wsRef.current = ws;
      let sessionReady = false;

      liveInAccRef.current = '';
      liveOutAccRef.current = '';

      const commitUserTranscriptIfAny = () => {
        const cleanIn = liveInAccRef.current.trim();
        if (!cleanIn) return;
        liveInAccRef.current = '';
        setLiveInputTranscript('');
        recordVoiceCommand(cleanIn, 'live');
        if (Date.now() - lastLiveBrowserToolAtRef.current > 3500) {
          const directIntent = detectDirectBrowserIntent(cleanIn);
          if (directIntent) {
            lastLiveBrowserToolAtRef.current = Date.now();
            if (directIntent.kind === 'close') setBrowserOpen(false);
            else if (directIntent.kind === 'youtube') playYouTubeInNovaBrowser(directIntent.query || 'trending music');
            else if (directIntent.kind === 'home') openBrowserUrl('home');
            else openBrowserUrl(directIntent.target, 'query' in directIntent ? directIntent.query : undefined);
          }
        }
        setMessages((prev) => [
          ...prev,
          {
            id: makeUniqueId('live-usr'),
            role: 'user',
            text: cleanIn,
            timestamp: new Date().toISOString(),
          },
        ]);
      };

      ws.onopen = () => {
        if (wsRef.current !== ws || liveAttemptIdRef.current !== attemptId) {
          ws.close(1000, 'stale_attempt');
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'start',
            appName: effectiveAppName,
            personaId: chosenId,
            voiceName: targetPersona.voiceName,
            personaName: targetPersona.name,
            personaRole: targetPersona.role,
            systemPrompt: targetPersona.systemPrompt,
            userName: settings.userName,
            autoDelegateLargeTasks: settings.autoDelegateLargeTasks,
            memories: memories.slice(0, 30).map((m) => ({ category: m.category, content: m.content })),
            memoryPaused: settings.memoryPaused,
            openApps: apps.filter((a) => a.isOpen).map((a) => a.name),
            workspaceFiles: files.map((f) => f.name),
            recentHistory: messages.slice(-8).map((m) => ({
              role: m.role === 'user' ? 'user' : 'assistant',
              text: String(m.text || '').slice(0, 300),
            })),
          })
        );
      };

      ws.onmessage = async (event) => {
        if (wsRef.current !== ws || liveAttemptIdRef.current !== attemptId) {
          return;
        }
        let msg: {
          type: string;
          data?: string;
          text?: string;
          id?: string;
          name?: string;
          args?: Record<string, unknown>;
          message?: string;
          elevenLabsJarvisActive?: boolean;
        };
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          sessionReady = true;
          liveConnectingRef.current = false;
          liveConnectedRef.current = true;
          liveElevenLabsJarvisRef.current =
            chosenId === 'jarvis' && Boolean(msg.elevenLabsJarvisActive);
          setLiveConnecting(false);
          setLiveConnected(true);
          setCompanionState(micStream ? 'listening' : 'standby');
          appendLog('info', 'Voice Channel', `${targetPersona.name} live voice listening.`);

          if (micStream) {
            try {
              let inputCtx = micCtxRef.current;
              if (!inputCtx || inputCtx.state === 'closed') {
                try {
                  inputCtx = new AudioContext({ sampleRate: 16000 });
                } catch {
                  inputCtx = new AudioContext();
                }
                micCtxRef.current = inputCtx;
              }
              if (inputCtx.state === 'suspended') {
                await inputCtx.resume().catch(() => {});
              }

              let source: MediaStreamAudioSourceNode;
              try {
                source = inputCtx.createMediaStreamSource(micStream);
              } catch {
                // Some browsers refuse connecting a 44.1/48kHz mic MediaStream into a 16kHz AudioContext.
                try {
                  await inputCtx.close();
                } catch {
                  // ignore
                }
                inputCtx = new AudioContext();
                micCtxRef.current = inputCtx;
                if (inputCtx.state === 'suspended') {
                  await inputCtx.resume().catch(() => {});
                }
                source = inputCtx.createMediaStreamSource(micStream);
              }

              const filteredSource = createVoiceInputFilterChain(inputCtx, source);
              const processor = inputCtx.createScriptProcessor(4096, 1, 1);
              micProcessorRef.current = processor;
              const muteGain = inputCtx.createGain();
              muteGain.gain.value = 0;
              filteredSource.connect(processor);
              processor.connect(muteGain);
              muteGain.connect(inputCtx.destination);

              processor.onaudioprocess = (e) => {
                if (ws.readyState !== WebSocket.OPEN || wsRef.current !== ws) return;
                const outAmp = pcmQueueRef.current.getAmplitude();
                if (micMutedRef.current) {
                  setAudioLevel(outAmp);
                  return;
                }
                const rawChannel = e.inputBuffer.getChannelData(0);
                const resampled = downsampleFloat32To16k(rawChannel, inputCtx!.sampleRate);
                if (resampled.length === 0) return;
                const level = computeRmsLevel(resampled);
                setAudioLevel(Math.max(level, outAmp));

                const base64Pcm = floatTo16BitPcmBase64(resampled);
                ws.send(JSON.stringify({ type: 'audio', audio: base64Pcm }));
              };
            } catch {
              setMicMuted(true);
              micMutedRef.current = true;
              setCompanionState('standby');
              setErrorBanner(
                'Mic audio stream could not attach — Live Voice stays active in text mode.'
              );
            }
          }
        } else if (msg.type === 'fallback_voice_mode') {
          liveConnectingRef.current = false;
          setLiveConnecting(false);
          stopLiveVoice();
          const note = msg.message || 'Live Voice unavailable right now — switched to Voice + TTS.';
          appendLog('info', 'Voice Channel', note);
          setErrorBanner(note);
          startSpeechInput(true);
        } else if (msg.type === 'audio' && msg.data) {
          commitUserTranscriptIfAny();
          lastInteractionAtRef.current = Date.now();
          setCompanionState('speaking');
          if (!liveElevenLabsJarvisRef.current) {
            pcmQueueRef.current.enqueueBase64Pcm(msg.data, () => {
              if (wsRef.current === ws) {
                setCompanionState(micMutedRef.current ? 'standby' : 'listening');
              }
            });
          }
        } else if (msg.type === 'interrupted') {
          pcmQueueRef.current.interrupt();
          if (liveElevenLabsJarvisRef.current) {
            stopSpeaking();
          }
          setCompanionState(micMutedRef.current ? 'standby' : 'listening');
        } else if (msg.type === 'input_transcript' && msg.text) {
          lastInteractionAtRef.current = Date.now();
          liveInAccRef.current += msg.text;
          setLiveInputTranscript(liveInAccRef.current);
          const hw = detectHardwareVoiceCommand(liveInAccRef.current);
          if (hw && lastHardwareTranscriptRef.current !== liveInAccRef.current.trim()) {
            lastHardwareTranscriptRef.current = liveInAccRef.current.trim();
            void applyHardwareControlRef.current(hw);
          }
          const sw = detectPersonaSwitchCommand(liveInAccRef.current);
          if (sw && sw !== activePersonaId && lastPersonaTranscriptRef.current !== liveInAccRef.current.trim()) {
            lastPersonaTranscriptRef.current = liveInAccRef.current.trim();
            switchPersonality(sw);
          }
        } else if (msg.type === 'output_transcript' && msg.text) {
          commitUserTranscriptIfAny();
          lastInteractionAtRef.current = Date.now();
          liveOutAccRef.current += msg.text;
          setLiveOutputTranscript(liveOutAccRef.current);
        } else if (msg.type === 'turn_complete') {
          commitUserTranscriptIfAny();
          lastInteractionAtRef.current = Date.now();
          const finalized = liveOutAccRef.current.trim();
          if (finalized) {
            setMessages((prev) => [
              ...prev,
              {
                id: makeUniqueId('live'),
                role: 'assistant',
                text: finalized,
                timestamp: new Date().toISOString(),
              },
            ]);
            if (liveElevenLabsJarvisRef.current) {
              void speakText(finalized, undefined, undefined, 'jarvis');
            }
          } else if (liveElevenLabsJarvisRef.current) {
            setCompanionState(micMutedRef.current ? 'standby' : 'listening');
          }
          liveOutAccRef.current = '';
          setLiveOutputTranscript('');
        } else if (msg.type === 'tool_call' && msg.id && msg.name) {
          if (
            msg.name === 'browser_youtube_play' ||
            msg.name === 'browser_navigate' ||
            msg.name === 'play_media'
          ) {
            lastLiveBrowserToolAtRef.current = Date.now();
          }
          commitUserTranscriptIfAny();
          const { action, toolResult } = await executeDesktopTool(msg.name, msg.args || {});
          setMessages((prev) => [
            ...prev,
            {
              id: makeUniqueId('actmsg'),
              role: 'assistant',
              text: action.label,
              timestamp: new Date().toISOString(),
              actions: [action],
            },
          ]);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'tool_result',
                toolResponse: { id: msg.id, name: msg.name, response: toolResult },
              })
            );
          }
        } else if (msg.type === 'error') {
          liveConnectingRef.current = false;
          setLiveConnecting(false);
          setErrorBanner(msg.message || 'Live voice session encountered an error.');
          stopLiveVoice();
        } else if (msg.type === 'closed') {
          liveConnectingRef.current = false;
          setLiveConnecting(false);
          const closeInfo =
            msg.message ||
            (!sessionReady
              ? 'Live voice connection closed before becoming ready — please try again.'
              : 'Live voice session ended.');
          if (!sessionReady || msg.message) {
            setErrorBanner(closeInfo);
          }
          appendLog('info', 'Voice Channel', closeInfo);
          stopLiveVoice();
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        liveConnectingRef.current = false;
        setLiveConnecting(false);
        setErrorBanner('WebSocket connection error during Live Voice.');
        stopLiveVoice();
      };

      ws.onclose = (ev) => {
        if (wsRef.current !== ws) return;
        liveConnectingRef.current = false;
        setLiveConnecting(false);
        if (!sessionReady) {
          setErrorBanner(
            `Live Voice WebSocket closed before ready (code ${ev.code || 'unknown'}). Please try again.`
          );
        } else if (ev.code !== 1000 && ev.code !== 1005) {
          setErrorBanner(`Live Voice disconnected (code ${ev.code}). Click Start Live to reconnect.`);
        }
        stopLiveVoice();
      };
    } catch {
      liveConnectingRef.current = false;
      setLiveConnecting(false);
      stopLiveVoice();
      setErrorBanner('Could not connect Live Voice — please try again or type below.');
    }
  }, [
    activePersona,
    activePersonaId,
    appendLog,
    apps,
    effectiveAppName,
    executeDesktopTool,
    files,
    liveConnected,
    memories,
    openBrowserUrl,
    personas,
    playYouTubeInNovaBrowser,
    recordVoiceCommand,
    settings.autoCameraWithLive,
    settings.autoDelegateLargeTasks,
    settings.cameraAwareness,
    settings.mainAiCustomName,
    settings.memoryPaused,
    settings.userName,
    settings.voiceOutputEnabled,
    speakText,
    startSpeechInput,
    stopLiveVoice,
    stopSpeaking,
    switchPersonality,
  ]);

  useEffect(() => {
    startLiveVoiceRef.current = startLiveVoice;
    stopLiveVoiceRef.current = stopLiveVoice;
  }, [startLiveVoice, stopLiveVoice]);

  // Autonomous Voice / UI Hardware Controller ("mic off koro", "camera on koro", etc.)
  const applyHardwareControl = useCallback(
    async (action: HardwareControlAction): Promise<string> => {
      if (action === 'mic_off') {
        setMicMuted(true);
        micMutedRef.current = true;
        pttHoldActiveRef.current = false;
        if (stopWavCaptureRef.current) stopWavCaptureRef.current();
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {
            // ignore
          }
        }
        setPttActive(false);
        setSettings((s) => ({ ...s, continuousListening: false }));
        if (!liveConnected) setCompanionState('standby');
        appendLog('action', 'Hardware', 'Microphone muted by command.');
        return 'Thik ache, ami microphone off kore diyechi. Abar on korte chaile "mic on koro" bolbe.';
      }
      if (action === 'mic_on') {
        setMicMuted(false);
        micMutedRef.current = false;
        if (liveConnected) setCompanionState('listening');
        appendLog('action', 'Hardware', 'Microphone unmuted by command.');
        return 'Microphone abar on korechi, ami shunchi!';
      }
      if (action === 'camera_on') {
        if (!settings.cameraAwareness) {
          await toggleCameraAwareness();
        }
        return 'Camera on korechi — ami ekhon tomake dekhte pacchi!';
      }
      if (action === 'camera_off') {
        if (settings.cameraAwareness) {
          stopCameraAwareness();
        }
        return 'Camera off kore diyechi.';
      }
      if (action === 'voice_off') {
        stopSpeaking();
        setSettings((s) => ({ ...s, voiceOutputEnabled: false }));
        return 'Voice output mute korechi.';
      }
      if (action === 'voice_on') {
        setSettings((s) => ({ ...s, voiceOutputEnabled: true }));
        return 'Voice output abar on korechi.';
      }
      if (action === 'live_off') {
        stopLiveVoice();
        return 'Live voice channel bondho korechi.';
      }
      if (action === 'live_on') {
        if (!liveConnected) {
          void startLiveVoice();
        }
        return 'Live voice mode chalu korchi.';
      }
      stopSpeaking();
      setCompanionState(liveConnected && !micMutedRef.current ? 'listening' : 'standby');
      return 'Thik ache, ami thamlam.';
    },
    [
      appendLog,
      liveConnected,
      settings.cameraAwareness,
      startLiveVoice,
      stopCameraAwareness,
      stopLiveVoice,
      stopSpeaking,
      toggleCameraAwareness,
    ]
  );

  useEffect(() => {
    applyHardwareControlRef.current = applyHardwareControl;
  }, [applyHardwareControl]);

  // Stream video frames at 1 FPS when Live Voice + Awareness are active
  useEffect(() => {
    if (!liveConnected || (!settings.screenAwareness && !settings.cameraAwareness)) {
      return;
    }
    const timer = window.setInterval(() => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      const snap = captureAwarenessFrame();
      if (snap) {
        const clean = snap.base64.replace(/^data:image\/\w+;base64,/, '');
        wsRef.current.send(JSON.stringify({ type: 'video', video: clean }));
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    liveConnected,
    settings.screenAwareness,
    settings.cameraAwareness,
    captureAwarenessFrame,
  ]);

  // Live Always-Ask Proactive Loop when Live Voice is active (so she stays engaged & asks questions)
  useEffect(() => {
    if (!liveConnected || !settings.alwaysAskQuestions || isLocked) {
      return;
    }
    const timer = window.setInterval(() => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      if (companionState === 'speaking' || isSending) return;
      const idleMs = Date.now() - lastInteractionAtRef.current;
      if (idleMs < 20000) return;

      lastInteractionAtRef.current = Date.now();
      const snap = captureAwarenessFrame('camera') || captureAwarenessFrame();
      if (snap) {
        const clean = snap.base64.replace(/^data:image\/\w+;base64,/, '');
        wsRef.current.send(JSON.stringify({ type: 'video', video: clean }));
      }
      wsRef.current.send(
        JSON.stringify({
          type: 'text',
          text: snap
            ? `[Live Camera Check-In] Briefly and naturally react to what you see on the camera in 1 warm sentence matching our current language (no repetitive greetings, no unnecessary name repetition, and only ask a question if it feels genuinely natural).`
            : `[Live Check-In] Offer 1 warm, natural check-in sentence matching our current language without repeating greetings or forcing a question.`,
        })
      );
    }, 8000);

    return () => window.clearInterval(timer);
  }, [
    captureAwarenessFrame,
    companionState,
    isLocked,
    isSending,
    liveConnected,
    settings.alwaysAskQuestions,
    settings.userName,
  ]);

  // Proactive Awareness & Always-Ask Loop when NOT in Live WS mode
  useEffect(() => {
    if (
      !settings.proactiveSpeak ||
      liveConnected ||
      isLocked ||
      (!settings.screenAwareness && !settings.cameraAwareness && !settings.alwaysAskQuestions)
    ) {
      return;
    }

    const timer = window.setInterval(async () => {
      if (isSending || companionState === 'speaking') return;
      if (Date.now() - lastInteractionAtRef.current < 16000) return;

      const snap = captureAwarenessFrame();
      if (!snap && !settings.alwaysAskQuestions) return;

      lastInteractionAtRef.current = Date.now();
      try {
        setCompanionState('observing');
        const res = await fetch('/api/awareness-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appName: effectiveAppName,
            imageBase64: snap?.base64 || undefined,
            source: snap?.source || undefined,
            persona: { name: activePersona.name, systemPrompt: activePersona.systemPrompt },
            userName: settings.userName,
            memories: memories.map((m) => ({ category: m.category, content: m.content })),
            recentMessages: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
            alwaysAskQuestions: settings.alwaysAskQuestions,
            speechLang: settings.speechLang,
          }),
        });
        const data = await res.json();
        if (data.shouldSpeak && data.comment) {
          setMessages((prev) => [
            ...prev,
            {
              id: makeUniqueId('pro'),
              role: 'proactive',
              text: data.comment,
              timestamp: new Date().toISOString(),
            },
          ]);
          if (settings.voiceOutputEnabled) {
            await speakText(data.comment);
          } else {
            setCompanionState('standby');
          }
        } else {
          setCompanionState('standby');
        }
      } catch {
        setCompanionState('standby');
      }
    }, settings.proactiveIntervalSec * 1000);

    return () => window.clearInterval(timer);
  }, [
    activePersona,
    captureAwarenessFrame,
    companionState,
    effectiveAppName,
    isLocked,
    isSending,
    liveConnected,
    memories,
    messages,
    settings.alwaysAskQuestions,
    settings.cameraAwareness,
    settings.proactiveIntervalSec,
    settings.proactiveSpeak,
    settings.screenAwareness,
    settings.speechLang,
    settings.userName,
    settings.voiceOutputEnabled,
    speakText,
  ]);

  // Multi-Device Bridge Actions, Emergency Stop, Keep-Awake, Smart Home & Daily Briefing
  const rotatePairingCode = useCallback(async () => {
    try {
      const res = await fetch('/api/device/pairing/rotate', { method: 'POST' });
      const data = await res.json();
      if (data.pairingCode) setPairingCode(data.pairingCode);
    } catch {
      // ignore
    }
  }, []);

  const sendDeviceCommand = useCallback(
    async (
      command: string,
      args: Record<string, unknown> = {},
      targetPlatform: DevicePlatform | 'any' = 'windows',
      deviceId?: string
    ) => {
      try {
        const res = await fetch('/api/device/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command, args, targetPlatform, deviceId }),
        });
        const data = (await res.json()) as { status?: string; message?: string };
        appendLog('action', 'Device Bridge', data.message || `${command}: ${data.status || 'sent'}`);
      } catch {
        setErrorBanner('Failed to reach device bridge.');
      }
    },
    [appendLog]
  );

  const resolveConfirmation = useCallback(
    async (confirmationId: string, approved: boolean) => {
      try {
        const res = await fetch('/api/device/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmationId, approved }),
        });
        const data = (await res.json()) as { status?: string; message?: string };
        setPendingConfirmations((prev) =>
          prev.filter((c) => c.confirmationId !== confirmationId)
        );
        appendLog(
          'action',
          'Security Gate',
          data.message || (approved ? 'Approved sensitive action' : 'Denied sensitive action')
        );
      } catch {
        setErrorBanner('Could not process confirmation.');
      }
    },
    [appendLog]
  );

  const triggerEmergencyStop = useCallback(async () => {
    pttHoldActiveRef.current = false;
    stopSpeaking();
    stopLiveVoice();
    setSettings((s) => ({ ...s, continuousListening: false }));
    try {
      await fetch('/api/device/emergency-stop', { method: 'POST' });
    } catch {
      // ignore
    }
    setPendingConfirmations([]);
    appendLog('error', 'Emergency Stop', 'Halted active speech and device automation.');
  }, [appendLog, stopLiveVoice, stopSpeaking]);

  const toggleKeepAwake = useCallback(async () => {
    const next = !settings.keepAwakeEnabled;
    setSettings((s) => ({ ...s, keepAwakeEnabled: next }));
    const navAny = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    try {
      if (next && navAny.wakeLock) {
        wakeLockRef.current = await navAny.wakeLock.request('screen');
      } else if (!next && wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      // WakeLock optional in unsupported browsers
    }
    if (devices.some((d) => d.platform === 'windows' && d.online)) {
      void sendDeviceCommand('keep_awake', { value: next }, 'windows');
    }
    appendLog('info', 'Power Shield', `Keep Awake ${next ? 'enabled' : 'disabled'}.`);
  }, [appendLog, devices, sendDeviceCommand, settings.keepAwakeEnabled]);

  const refreshSmartHome = useCallback(
    async (overrideUrl?: string, overrideToken?: string) => {
      const url = (overrideUrl ?? settings.homeAssistantUrl).trim();
      const token = (overrideToken ?? settings.homeAssistantToken).trim();
      if (!url || !token) return;
      setLoadingSmartHome(true);
      try {
        const res = await fetch('/api/smarthome/states', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, token }),
        });
        const data = (await res.json()) as { entities?: SmartHomeEntity[]; error?: string };
        if (!res.ok) throw new Error(data.error || 'Home Assistant sync failed');
        setSmartEntities(data.entities || []);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Smart Home connection error.');
      } finally {
        setLoadingSmartHome(false);
      }
    },
    [settings.homeAssistantToken, settings.homeAssistantUrl]
  );

  const callSmartHomeService = useCallback(
    async (entityId: string, domain: string, service: string) => {
      try {
        const res = await fetch('/api/smarthome/call-service', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: settings.homeAssistantUrl,
            token: settings.homeAssistantToken,
            entityId,
            domain,
            service,
          }),
        });
        if (res.ok) {
          void refreshSmartHome();
        }
      } catch {
        setErrorBanner('Smart Home command failed.');
      }
    },
    [refreshSmartHome, settings.homeAssistantToken, settings.homeAssistantUrl]
  );

  const generateDailyBriefing = useCallback(
    async (speakAfter = false) => {
      setLoadingBriefing(true);
      try {
        const res = await fetch('/api/daily-briefing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appName: effectiveAppName,
            personaName: activePersona.name,
            userName: settings.userName,
            memories: memories.map((m) => ({
              category: m.category,
              content: m.content,
              pinned: Boolean(m.pinned),
            })),
            headlines: worldHeadlines.map((h) => ({ title: h.title, category: h.category })),
            pendingTasks: subTasks.map((t) => ({ title: t.title, status: t.status })),
          }),
        });
        const data = (await res.json()) as { briefing?: string; error?: string };
        if (!res.ok) throw new Error(data.error || 'Could not generate daily briefing.');
        const text = data.briefing || '';
        setDailyBriefing(text);
        if (speakAfter && text && settings.voiceOutputEnabled) {
          void speakText(text);
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Daily Briefing failed.');
      } finally {
        setLoadingBriefing(false);
      }
    },
    [
      activePersona.name,
      effectiveAppName,
      memories,
      settings.userName,
      settings.voiceOutputEnabled,
      speakText,
      subTasks,
      worldHeadlines,
    ]
  );

  // Live WebSocket Connection to /ws/device-bridge (HUD Telemetry + Confirmations + Mobile Relay)
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connectHudBridge = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/device-bridge`);
      bridgeWsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'register_hud' }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as {
            type?: string;
            pairingCode?: string;
            devices?: ConnectedDeviceInfo[];
            pendingConfirmations?: PendingDeviceConfirmation[];
            auditLogs?: AutomationAuditEntry[];
            screenshotBase64?: string;
            command?: string;
            message?: string;
            text?: string;
            name?: string;
            app?: string;
            title?: string;
          };

          if (msg.type === 'bridge_state') {
            if (msg.pairingCode) setPairingCode(msg.pairingCode);
            if (Array.isArray(msg.devices)) setDevices(msg.devices);
            if (Array.isArray(msg.pendingConfirmations)) {
              setPendingConfirmations(msg.pendingConfirmations);
            }
            if (Array.isArray(msg.auditLogs)) setAuditLogs(msg.auditLogs);
          } else if (msg.type === 'command_result') {
            if (msg.screenshotBase64) {
              setLastScreenshot(msg.screenshotBase64);
            }
            if (msg.message) {
              appendLog('action', 'Device Agent', `${msg.command || 'cmd'}: ${msg.message}`);
            }
          } else if (msg.type === 'voice_relay' && msg.text) {
            appendLog('agent', msg.name || 'Mobile Remote', `Voice relay: ${msg.text}`);
            void sendCommandRef.current(msg.text);
          } else if (msg.type === 'notification_event') {
            appendLog(
              'info',
              msg.app || 'Android',
              `${msg.title || 'Alert'}: ${msg.text || ''}`
            );
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connectHudBridge, 5000);
        }
      };
    };

    connectHudBridge();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      bridgeWsRef.current?.close();
      bridgeWsRef.current = null;
    };
  }, [appendLog]);

  // Continuous Listening & Wake-Word Passive Loop
  useEffect(() => {
    if (
      mobileMode ||
      isLocked ||
      liveConnected ||
      micMuted ||
      isSending ||
      pttActive ||
      companionState !== 'standby' ||
      (!settings.continuousListening && !settings.wakeWordEnabled) ||
      continuousFailuresRef.current >= 2
    ) {
      return;
    }

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    if (!SpeechCtor) return;

    const timer = window.setTimeout(() => {
      startSpeechInput(true, !settings.continuousListening && settings.wakeWordEnabled);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    companionState,
    isLocked,
    isSending,
    liveConnected,
    mobileMode,
    pttActive,
    settings.continuousListening,
    settings.wakeWordEnabled,
    startSpeechInput,
  ]);

  // Push-to-Talk via SpeechRecognition or WAV Mic Capture
  const startHoldPtt = useCallback(() => {
    if (!settings.pttEnabled) return;
    if (pttActive || liveConnected) return;
    pttHoldActiveRef.current = true;
    const started = startSpeechInput();
    if (!started) {
      void startWavMicCapture();
    }
  }, [liveConnected, pttActive, settings.pttEnabled, startSpeechInput, startWavMicCapture]);

  const endHoldPtt = useCallback(() => {
    if (!pttHoldActiveRef.current) return;
    pttHoldActiveRef.current = false;
    if (stopWavCaptureRef.current) {
      stopWavCaptureRef.current();
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  const togglePushToTalk = useCallback(() => {
    if (liveConnected) {
      stopLiveVoice();
      return;
    }
    if (stopWavCaptureRef.current) {
      stopWavCaptureRef.current();
      return;
    }
    if (pttActive && recognitionRef.current) {
      recognitionRef.current.stop();
      setPttActive(false);
      return;
    }
    const started = startSpeechInput();
    if (!started) {
      void startWavMicCapture();
    }
  }, [liveConnected, pttActive, startSpeechInput, startWavMicCapture, stopLiveVoice]);

  // Global Push-to-Talk (Hold & Toggle, 5 Hotkeys) + Emergency Stop (Esc)
  useEffect(() => {
    const matchesShortcut = (e: KeyboardEvent, typing: boolean): boolean => {
      if (settings.pttKey === 'Ctrl+Space') return e.ctrlKey && e.code === 'Space';
      if (settings.pttKey === 'Space') return !typing && !e.ctrlKey && !e.altKey && e.code === 'Space';
      if (settings.pttKey === 'Backquote') return !typing && e.code === 'Backquote';
      if (settings.pttKey === 'Alt+V') return e.altKey && e.code === 'KeyV';
      if (settings.pttKey === 'F2') return e.code === 'F2';
      return false;
    };

    const matchesRelease = (e: KeyboardEvent): boolean => {
      if (settings.pttKey === 'Ctrl+Space') return e.code === 'Space' || e.key === 'Control';
      if (settings.pttKey === 'Space') return e.code === 'Space';
      if (settings.pttKey === 'Backquote') return e.code === 'Backquote';
      if (settings.pttKey === 'Alt+V') return e.code === 'KeyV' || e.key === 'Alt';
      if (settings.pttKey === 'F2') return e.code === 'F2';
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isLocked) return;
      if (e.code === 'Escape') {
        if (pendingConfirmations.length > 0 || devices.length > 0 || companionState === 'speaking') {
          void triggerEmergencyStop();
        }
        return;
      }
      if (!settings.pttEnabled) return;
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if (matchesShortcut(e, Boolean(typing))) {
        e.preventDefault();
        if (settings.pttMode === 'hold') {
          if (!e.repeat) startHoldPtt();
        } else if (!e.repeat) {
          togglePushToTalk();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (settings.pttEnabled && settings.pttMode === 'hold' && matchesRelease(e)) {
        endHoldPtt();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    companionState,
    devices.length,
    endHoldPtt,
    isLocked,
    pendingConfirmations.length,
    settings.pttEnabled,
    settings.pttKey,
    settings.pttMode,
    startHoldPtt,
    togglePushToTalk,
    triggerEmergencyStop,
  ]);

  // Refresh Daily Web Picks ("Three things for you today")
  const refreshDailyPicks = useCallback(async () => {
    setLoadingPicks(true);
    try {
      const res = await fetch('/api/daily-picks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memories: memories.map((m) => ({ category: m.category, content: m.content })),
          userName: settings.userName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not refresh daily picks.');
      if (Array.isArray(data.picks)) {
        setDailyPicks(data.picks);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load daily picks.');
    } finally {
      setLoadingPicks(false);
    }
  }, [memories, settings.userName]);

  // Refresh Live World Intel Feed & Auto-Learn new knowledge
  const refreshWorldIntel = useCallback(async () => {
    setLoadingWorld(true);
    try {
      const res = await fetch('/api/world-intel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName: settings.userName,
          memories: memories.map((m) => ({ category: m.category, content: m.content })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load world intel.');
      if (data.globalPulse) setGlobalPulse(data.globalPulse);
      if (Array.isArray(data.headlines)) setWorldHeadlines(data.headlines);

      if (
        settings.autoLearnFromWorld &&
        !settings.memoryPaused &&
        Array.isArray(data.learnedFacts)
      ) {
        for (const fact of data.learnedFacts) {
          saveLearnedMemory('note', `[World Intel] ${fact}`);
        }
      }
      appendLog('info', 'Your World', 'Synced live world headlines & global intel.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load live world details.');
    } finally {
      setLoadingWorld(false);
    }
  }, [
    appendLog,
    memories,
    saveLearnedMemory,
    settings.autoLearnFromWorld,
    settings.memoryPaused,
    settings.userName,
  ]);

  // Initial population if empty
  useEffect(() => {
    if (dailyPicks.length === 0 && !autoPicksFetchedRef.current) {
      autoPicksFetchedRef.current = true;
      void refreshDailyPicks();
    }
  }, [dailyPicks.length, refreshDailyPicks]);

  useEffect(() => {
    if (worldHeadlines.length === 0 && !autoWorldFetchedRef.current) {
      autoWorldFetchedRef.current = true;
      const timer = window.setTimeout(() => {
        void refreshWorldIntel();
      }, 1600);
      return () => window.clearTimeout(timer);
    }
  }, [worldHeadlines.length, refreshWorldIntel]);

  const latestAssistantReply =
    [...messages].reverse().find((m) => m.role !== 'user')?.text || '';

  const voiceModeLabel = settings.continuousListening
    ? 'Continuous Listening'
    : settings.wakeWordEnabled
      ? `Wake: "${settings.wakeWord || 'Hey Nova'}"`
      : settings.pttEnabled
        ? `PTT ${settings.pttMode === 'hold' ? 'Hold' : 'Toggle'} (${settings.pttKey})`
        : 'Manual Mic';

  if (mobileMode) {
    return (
      <>
        <OfflineIndicator />
        <MobileCompanionView
          appName={effectiveAppName}
          personaName={activePersona.name}
          onExitMobileMode={() => {
            setMobileMode(false);
            if (window.location.pathname === '/mobile') {
              window.history.replaceState({}, '', '/');
            }
          }}
          onSendToAi={(txt) => void sendCommand(txt)}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:max-h-screen lg:overflow-hidden bg-[#04080D] text-[#F1F5F9] flex flex-col relative overflow-x-hidden">
      <OfflineIndicator />

      {/* Subtle sci-fi ambient grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(rgba(34, 211, 238, 0.14) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Hidden video elements for Screen & Fallback Camera Awareness */}
      <video ref={screenVideoRef} autoPlay muted playsInline className="hidden" />
      {(!settings.cameraAwareness || notchMode) && (
        <video ref={cameraVideoRef} autoPlay muted playsInline className="hidden" />
      )}

      {/* Launch Splash Screen */}
      {showSplash && (
        <SplashScreen
          appName={effectiveAppName}
          personaName={activePersona.name}
          onComplete={() => setShowSplash(false)}
        />
      )}

      {/* Face Lock Gate */}
      {isLocked && (
        <FaceLockOverlay
          appName={effectiveAppName}
          faceLockEnabled={settings.faceLockEnabled}
          faceReferenceImage={settings.faceReferenceImage}
          pinCode={settings.pinCode}
          userName={settings.userName}
          onUnlock={() => setIsLocked(false)}
        />
      )}

      {/* Floating Desktop Notch Mode */}
      {notchMode && (
        <NotchBar
          persona={activePersona}
          state={companionState}
          inCallMode={settings.inCallMode}
          screenAwareness={settings.screenAwareness}
          cameraAwareness={settings.cameraAwareness}
          liveConnected={liveConnected}
          latestReply={latestAssistantReply}
          onRestoreHud={() => setNotchMode(false)}
          onToggleLive={() => void startLiveVoice()}
          onSendCommand={(txt) => void sendCommand(txt)}
          onToggleInCall={() =>
            setSettings((s) => ({ ...s, inCallMode: !s.inCallMode }))
          }
        />
      )}

      {/* Always-on-top Animated AI Bar whenever Browser or Modals are open */}
      {(browserOpen || studioOpen || activeCircuitPanel !== null || headerModal !== null) && !isLocked && (
        <TopPinnedAiOrb
          persona={activePersona}
          activePersonaId={activePersonaId}
          state={companionState}
          audioLevel={audioLevel}
          liveConnected={liveConnected}
          micMuted={micMuted}
          cameraAwareness={settings.cameraAwareness}
          onToggleLive={() => void startLiveVoice()}
          onToggleMicMute={() => void applyHardwareControl(micMuted ? 'mic_on' : 'mic_off')}
          onToggleCamera={() => void toggleCameraAwareness()}
          onInterruptOrStop={() => {
            if (liveConnected) stopLiveVoice();
            else {
              stopSpeaking();
              setCompanionState('standby');
            }
          }}
        />
      )}

      {/* Top Title Bar */}
      <TopTitleBar
        appName={effectiveAppName}
        persona={activePersona}
        authUser={authUser}
        awarenessOn={settings.screenAwareness || settings.cameraAwareness}
        floatingMode={notchMode}
        onlineDeviceCount={devices.filter((d) => d.online).length}
        pendingConfirmCount={pendingConfirmations.length}
        onToggleAwareness={() => void toggleScreenAwareness()}
        onToggleFloating={() => setNotchMode((v) => !v)}
        onOpenModal={(m) => setHeaderModal(m)}
        onOpenStudio={() => setStudioOpen(true)}
        onSignInGoogle={() => void handleSignInGoogle()}
        onOpenProfile={() => setActiveCircuitPanel('setting')}
        onOpenDevices={() => setActiveCircuitPanel('devices')}
        onOpenMobileMode={() => setMobileMode(true)}
        onEmergencyStop={() => void triggerEmergencyStop()}
        onResetLayout={() => {
          setNotchMode(false);
          setActiveCircuitPanel(null);
          setHeaderModal(null);
          setStudioOpen(false);
        }}
        onLockApp={() => setIsLocked(true)}
      />

      {/* Sticky Google Maps Demo Key Quota Exceeded Banner */}
      {mapsQuotaExceeded && (
        <div className="sticky top-0 z-50 w-full bg-amber-950/95 border-b border-amber-500/40 px-4 py-2 text-xs text-amber-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Google Maps Demo Key quota exceeded — map rendering and search are disabled for this session. To restore Maps, use your own Cloud project Maps API key.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="text-amber-300 hover:text-white underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Global Security Confirmation Banner */}
      {pendingConfirmations.length > 0 && activeCircuitPanel !== 'devices' && (
        <div className="relative z-20 px-4 pt-3">
          <div className="px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                Confirm <strong>{pendingConfirmations[0].command}</strong> ({pendingConfirmations[0].reason})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void resolveConfirmation(pendingConfirmations[0].confirmationId, true)}
                className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-semibold flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Approve</span>
              </button>
              <button
                type="button"
                onClick={() => void resolveConfirmation(pendingConfirmations[0].confirmationId, false)}
                className="px-2.5 py-1 rounded-lg bg-rose-500/25 border border-rose-400/40 text-rose-100 flex items-center gap-1"
              >
                <AlertOctagon className="w-3.5 h-3.5" />
                <span>Deny</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Error Notice */}
      {errorBanner && (
        <div className="relative z-20 px-4 pt-3">
          <div className="px-4 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-4">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-rose-300 hover:text-white underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Column Sci-Fi HUD Workspace (Strict 100vh Single-Screen Desktop Fit) */}
      {!notchMode ? (
        <main className="relative z-10 flex-1 min-h-0 p-2.5 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:overflow-hidden items-stretch">
          {/* LEFT COLUMN: YOUR WORLD */}
          <div className="lg:col-span-3 h-full min-h-0 flex flex-col order-3 lg:order-none overflow-hidden">
            <YourWorldPanel
              dailyPicks={dailyPicks}
              headlines={worldHeadlines}
              globalPulse={globalPulse}
              loadingWorld={loadingWorld || loadingPicks}
              mediaQuery={mediaQuery}
              autoLearnFromWorld={settings.autoLearnFromWorld}
              cameraAwareness={settings.cameraAwareness}
              cameraVideoRef={cameraVideoRef}
              onToggleCamera={() => void toggleCameraAwareness()}
              onObserveCamera={() =>
                void sendCommand(
                  'Look closely at what you see in my camera right now and respond.',
                  true
                )
              }
              onToggleAutoLearn={() =>
                setSettings((s) => ({
                  ...s,
                  autoLearnFromWorld: !s.autoLearnFromWorld,
                }))
              }
              onRefreshWorld={() => {
                void refreshWorldIntel();
                void refreshDailyPicks();
              }}
              onOpenMemory={() => setActiveCircuitPanel('memory')}
              onOpenMediaSkill={() => setActiveCircuitPanel('skills')}
              onTalkAbout={(topic) => void sendCommand(`Tell me more about: ${topic}`)}
              onLearnItem={(id, fact) => saveLearnedMemory('note', fact, id)}
            />
          </div>

          {/* CENTER COLUMN: Top-Pinned Compact Animation Stage + Bottom Visual Hub / Background Worker */}
          <section className="lg:col-span-6 h-full min-h-0 order-1 lg:order-none flex flex-col gap-2.5 overflow-hidden">
            {/* Top Stage: 4 Circuit Nodes + Compact Ethereal Companion Frame (Pinned at Very Top) */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-0 px-1 shrink-0 relative z-30">
              <CircuitMenu
                activePanel={activeCircuitPanel}
                onSelectPanel={(panel) => setActiveCircuitPanel(panel)}
                entranceKey={hudEntranceEpoch}
              />
              <EtherealCompanion
                persona={activePersona}
                state={companionState}
                audioLevel={audioLevel}
                elevenLabsActive={jarvisElevenLabsSpeaking && activePersonaId === 'jarvis'}
                liveConnected={liveConnected}
                liveConnecting={liveConnecting}
                micMuted={micMuted}
                cameraAwareness={settings.cameraAwareness}
                voiceOutputEnabled={settings.voiceOutputEnabled}
                visualMode={settings.characterVisualMode}
                onChangeVisualMode={(mode) => switchPersonality(mode === 'classic' ? 'jarvis' : 'gf')}
                onToggleLive={() => void startLiveVoice()}
                onToggleMicMute={() =>
                  void applyHardwareControl(micMuted ? 'mic_on' : 'mic_off')
                }
                onToggleCamera={() => void toggleCameraAwareness()}
                onToggleVoiceOutput={() => {
                  unlockAudioPlayback();
                  setSettings((s) => ({
                    ...s,
                    voiceOutputEnabled: !s.voiceOutputEnabled,
                  }));
                }}
                onSpeakGreeting={() => {
                  setSettings((s) => ({ ...s, voiceOutputEnabled: true }));
                  void speakText(
                    activePersonaId === 'jarvis'
                      ? `JARVIS online, ${settings.userName}. Ready for your command.`
                      : `Hey ${settings.userName}, bolo ki korte hobe?`
                  );
                }}
                onInterruptOrStop={() => {
                  if (liveConnected || liveConnectingRef.current) stopLiveVoice();
                  else {
                    stopSpeaking();
                    setCompanionState('standby');
                  }
                }}
                onOpenCharacterPanel={() => setActiveCircuitPanel('character')}
                entranceKey={hudEntranceEpoch}
              />
            </div>

            {/* Bottom Stage: VISUAL HUB + BACKGROUND WORKER side-by-side */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 flex-1 min-h-0 overflow-hidden">
              <div className="md:col-span-7 h-full min-h-0 flex flex-col overflow-hidden">
                <VisualHub
                  assistantName={activePersona.name}
                  diagram={visualDiagram}
                  loading={loadingVisual}
                  cameraAwareness={settings.cameraAwareness}
                  onRequestVisual={(topic, category) =>
                    void generateVisualHubDiagram(topic, category, true)
                  }
                  onClearVisual={() => setVisualDiagram(null)}
                  onToggleCamera={() => void toggleCameraAwareness()}
                  onAnalyzeGesture={() =>
                    void sendCommand(
                      'Look closely at my hand gesture or what I am holding in the camera right now and respond.',
                      true
                    )
                  }
                />
              </div>

              <div className="md:col-span-5 h-full min-h-0 flex flex-col overflow-hidden">
                <SubAgentsPanel tasks={subTasks} />
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN: CHATS | LOGS | NOTES | TASKS + Target Switcher */}
          <div className="lg:col-span-3 h-full min-h-0 flex flex-col order-2 lg:order-none overflow-hidden">
            <RightVoicePanel
              persona={activePersona}
              userName={settings.userName}
              chatModelTier={(settings.chatModelTier || 'fast') as ChatModelTier}
              onChangeChatModelTier={(tier) =>
                setSettings((s) => ({ ...s, chatModelTier: tier }))
              }
              autoDelegateLargeTasks={settings.autoDelegateLargeTasks}
              targetAgent={targetAgent}
              messages={messages}
              logs={systemLogs}
              subTasks={subTasks}
              files={files}
              voiceHistory={voiceHistory}
              voiceModeLabel={voiceModeLabel}
              isSending={isSending}
              pttActive={pttActive}
              pttMode={settings.pttMode}
              hasAwarenessStream={settings.screenAwareness || settings.cameraAwareness}
              liveConnected={liveConnected}
              micMuted={micMuted}
              cameraAwareness={settings.cameraAwareness}
              companionState={companionState}
              liveInputTranscript={liveInputTranscript}
              liveOutputTranscript={liveOutputTranscript}
              onChangeTargetAgent={(t) => setTargetAgent(t)}
              onToggleAutoDelegate={() =>
                setSettings((s) => ({
                  ...s,
                  autoDelegateLargeTasks: !s.autoDelegateLargeTasks,
                }))
              }
              onRenameMainAi={(name) =>
                setSettings((s) => ({ ...s, mainAiCustomName: name }))
              }
              speechLang={settings.speechLang}
              onToggleSpeechLang={() =>
                setSettings((s) => ({
                  ...s,
                  speechLang: s.speechLang === 'en-US' ? 'bn-BD' : 'en-US',
                }))
              }
              onSendCommand={(txt, snap, img) => void sendCommand(txt, snap, img)}
              onTranscribeAudioFile={handleTranscribeAudioFile}
              onTogglePtt={togglePushToTalk}
              onPttPressStart={startHoldPtt}
              onPttPressEnd={endHoldPtt}
              onToggleLive={() => void startLiveVoice()}
              onToggleMicMute={() =>
                void applyHardwareControl(micMuted ? 'mic_on' : 'mic_off')
              }
              onToggleCamera={() => void toggleCameraAwareness()}
              onStopSpeaking={() => {
                stopSpeaking();
                setCompanionState(liveConnected && !micMuted ? 'listening' : 'standby');
              }}
              onOpenInBrowser={(act) => {
                if (act.type === 'browser_youtube' || act.type === 'play_media') {
                  const q = act.label.replace(/^Playing\s+"|"$/g, '').replace(/\s+in Nova Browser$/i, '');
                  playYouTubeInNovaBrowser(q || 'music');
                } else if (act.url) {
                  openBrowserUrl(act.url);
                } else {
                  setBrowserOpen(true);
                }
              }}
              onClearChat={() => setMessages([])}
              onClearVoiceHistory={() => setVoiceHistory([])}
              onOpenSkills={() => setActiveCircuitPanel('skills')}
              onSpeakMessage={(txt) => void speakText(txt)}
              onTriggerBriefing={() => {
                setActiveCircuitPanel('memory');
                void generateDailyBriefing(true);
              }}
              jarvisTelemetry={jarvisTelemetry}
              onRefreshJarvisTelemetry={() => void refreshJarvisTelemetry()}
              onSaveNote={(name, content) => {
                setFiles((prev) => [
                  {
                    id: makeUniqueId('file'),
                    name,
                    type: 'file',
                    parentId: null,
                    content,
                    updatedAt: new Date().toISOString(),
                  },
                  ...prev,
                ]);
                appendLog('info', 'Notes', `Saved note "${name}" to Vault.`);
              }}
            />
          </div>
        </main>
      ) : (
        /* Floating Notch Active -> Workspace Desktop accessible underneath */
        <main className="relative z-10 flex-1 pt-10">
          <WorkspaceView
            appName={effectiveAppName}
            apps={apps}
            files={files}
            messages={quickMessages}
            mediaQuery={mediaQuery}
            systemStats={systemStats}
            onToggleApp={(appId, openState) => {
              setApps((prev) =>
                prev.map((a) =>
                  a.id === appId
                    ? { ...a, isOpen: openState !== undefined ? openState : !a.isOpen }
                    : a
                )
              );
            }}
            onCreateFolder={(name) => {
              setFiles((prev) => [
                {
                  id: makeUniqueId('folder'),
                  name,
                  type: 'folder',
                  parentId: null,
                  updatedAt: new Date().toISOString(),
                },
                ...prev,
              ]);
            }}
            onCreateFile={(name, content, parentId) => {
              setFiles((prev) => [
                {
                  id: makeUniqueId('file'),
                  name,
                  type: 'file',
                  parentId,
                  content,
                  updatedAt: new Date().toISOString(),
                },
                ...prev,
              ]);
            }}
            onDeleteFile={(id) => setFiles((prev) => prev.filter((f) => f.id !== id))}
            onSendQuickMessage={(recipient, channel, body) => {
              setQuickMessages((prev) => [
                {
                  id: makeUniqueId('msg'),
                  recipient,
                  channel,
                  body,
                  timestamp: new Date().toISOString(),
                  sent: false,
                },
                ...prev,
              ]);
            }}
            onPlayMedia={(q) => setMediaQuery(q)}
            onRefreshStats={() => void refreshSystemStats()}
            onAskStonic={(cmd) => void sendCommand(cmd)}
          />
        </main>
      )}

      {/* CIRCUIT NODE SUBSYSTEM MODAL (MEMORY / SKILLS / CHARACTER / SETTING) */}
      {activeCircuitPanel && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          onClick={() => setActiveCircuitPanel(null)}
        >
          <div
            className="w-full max-w-6xl max-h-[88vh] bg-[#080F17] border border-cyan-500/25 rounded-2xl overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-semibold tracking-[0.16em] text-cyan-300 uppercase">
                  {activeCircuitPanel === 'skills'
                    ? 'SKILLS · DESKTOP APPS & VAULT'
                    : activeCircuitPanel === 'memory'
                      ? 'MEMORY CIRCUIT & DAILY BRIEFING'
                      : activeCircuitPanel === 'character'
                        ? 'CHARACTER & VOICE STUDIO'
                        : activeCircuitPanel === 'devices'
                          ? 'DEVICES, AUTOMATION & SMART HOME HUB'
                          : 'SYSTEM SETTINGS & FACE LOCK'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveCircuitPanel(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {activeCircuitPanel === 'memory' && (
                <MemoryView
                  appName={effectiveAppName}
                  memories={memories}
                  memoryPaused={settings.memoryPaused}
                  dailyPicks={dailyPicks}
                  loadingPicks={loadingPicks}
                  dailyBriefing={dailyBriefing}
                  loadingBriefing={loadingBriefing}
                  onTogglePause={() =>
                    setSettings((s) => ({ ...s, memoryPaused: !s.memoryPaused }))
                  }
                  onAddMemory={(category, content) => saveLearnedMemory(category, content)}
                  onEditMemory={(id, content) => {
                    const now = new Date().toISOString();
                    setMemories((prev) =>
                      prev.map((m) => {
                        if (m.id !== id) return m;
                        const updated = { ...m, content, updatedAt: now };
                        if (authUserRef.current?.emailVerified) {
                          queueMemoryUpsert(authUserRef.current.uid, updated);
                        }
                        return updated;
                      })
                    );
                  }}
                  onTogglePin={(id) => {
                    const now = new Date().toISOString();
                    setMemories((prev) =>
                      prev.map((m) => {
                        if (m.id !== id) return m;
                        const updated = { ...m, pinned: !m.pinned, updatedAt: now };
                        if (authUserRef.current?.emailVerified) {
                          queueMemoryUpsert(authUserRef.current.uid, updated);
                        }
                        return updated;
                      })
                    );
                  }}
                  onDeleteMemory={(id) => {
                    setMemories((prev) => prev.filter((m) => m.id !== id));
                    if (authUserRef.current?.emailVerified) {
                      queueMemoryDelete(authUserRef.current.uid, id);
                    }
                  }}
                  onClearMemories={() => {
                    if (authUserRef.current?.emailVerified) {
                      const uid = authUserRef.current.uid;
                      for (const item of memoriesRef.current) {
                        queueMemoryDelete(uid, item.id);
                      }
                      void flushMemorySyncBatch(uid).catch(() => {});
                    }
                    setMemories([]);
                  }}
                  onImportMemories={(items) => {
                    setMemories((prev) => dedupeById([...items, ...prev]));
                    if (authUserRef.current?.emailVerified && items.length > 0) {
                      queueMemoryUpsertsBatch(authUserRef.current.uid, items);
                    }
                  }}
                  onRefreshPicks={() => void refreshDailyPicks()}
                  onGenerateBriefing={() => void generateDailyBriefing(false)}
                  onSpeakBriefing={(txt) => void speakText(txt)}
                />
              )}

              {activeCircuitPanel === 'skills' && (
                <WorkspaceView
                  appName={effectiveAppName}
                  apps={apps}
                  files={files}
                  messages={quickMessages}
                  mediaQuery={mediaQuery}
                  systemStats={systemStats}
                  onToggleApp={(appId, openState) => {
                    setApps((prev) =>
                      prev.map((a) =>
                        a.id === appId
                          ? { ...a, isOpen: openState !== undefined ? openState : !a.isOpen }
                          : a
                      )
                    );
                  }}
                  onCreateFolder={(name) => {
                    setFiles((prev) => [
                      {
                        id: makeUniqueId('folder'),
                        name,
                        type: 'folder',
                        parentId: null,
                        updatedAt: new Date().toISOString(),
                      },
                      ...prev,
                    ]);
                  }}
                  onCreateFile={(name, content, parentId) => {
                    setFiles((prev) => [
                      {
                        id: makeUniqueId('file'),
                        name,
                        type: 'file',
                        parentId,
                        content,
                        updatedAt: new Date().toISOString(),
                      },
                      ...prev,
                    ]);
                  }}
                  onDeleteFile={(id) => setFiles((prev) => prev.filter((f) => f.id !== id))}
                  onSendQuickMessage={(recipient, channel, body) => {
                    setQuickMessages((prev) => [
                      {
                        id: makeUniqueId('msg'),
                        recipient,
                        channel,
                        body,
                        timestamp: new Date().toISOString(),
                        sent: false,
                      },
                      ...prev,
                    ]);
                  }}
                  onPlayMedia={(q) => setMediaQuery(q)}
                  onRefreshStats={() => void refreshSystemStats()}
                  onAskStonic={(cmd) => {
                    setActiveCircuitPanel(null);
                    void sendCommand(cmd);
                  }}
                />
              )}

              {(activeCircuitPanel === 'character' || activeCircuitPanel === 'setting') && (
                <SettingsView
                  settings={settings}
                  authUser={authUser}
                  authBusy={authBusy}
                  onSignInGoogle={() => void handleSignInGoogle()}
                  onSignOutGoogle={() => void handleSignOutGoogle()}
                  onUpdateSettings={(patch) => {
                    setSettings((s) => ({ ...s, ...patch }));
                    if (patch.characterVisualMode) {
                      switchPersonality(patch.characterVisualMode === 'classic' ? 'jarvis' : 'gf');
                    }
                  }}
                  onOpenDevices={() => setActiveCircuitPanel('devices')}
                  onLockNow={() => {
                    setActiveCircuitPanel(null);
                    setIsLocked(true);
                  }}
                />
              )}

              {activeCircuitPanel === 'devices' && (
                <DevicesDashboardView
                  appName={effectiveAppName}
                  pairingCode={pairingCode}
                  devices={devices}
                  pendingConfirmations={pendingConfirmations}
                  auditLogs={auditLogs}
                  keepAwakeEnabled={settings.keepAwakeEnabled}
                  lastScreenshot={lastScreenshot}
                  homeAssistantUrl={settings.homeAssistantUrl}
                  homeAssistantToken={settings.homeAssistantToken}
                  smartEntities={smartEntities}
                  loadingSmartHome={loadingSmartHome}
                  onRotatePairing={() => void rotatePairingCode()}
                  onToggleKeepAwake={() => void toggleKeepAwake()}
                  onSendDeviceCommand={(cmd, args, platform, deviceId) =>
                    void sendDeviceCommand(cmd, args, platform, deviceId)
                  }
                  onResolveConfirmation={(id, ok) => void resolveConfirmation(id, ok)}
                  onEmergencyStop={() => void triggerEmergencyStop()}
                  onUpdateSmartConfig={(url, token) =>
                    setSettings((s) => ({
                      ...s,
                      homeAssistantUrl: url,
                      homeAssistantToken: token,
                    }))
                  }
                  onRefreshSmartHome={() => void refreshSmartHome()}
                  onCallSmartService={(entityId, domain, service) =>
                    void callSmartHomeService(entityId, domain, service)
                  }
                  onOpenMobileMode={() => {
                    setActiveCircuitPanel(null);
                    setMobileMode(true);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOP BAR UTILITY MODALS (Feedback, Billing, Support, Explore) */}
      {headerModal && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setHeaderModal(null)}
        >
          <div
            className="w-full max-w-lg bg-[#09111B] border border-cyan-500/25 rounded-2xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2 text-sm font-display font-semibold text-slate-100">
                {headerModal === 'feedback' && <MessageSquare className="w-4 h-4 text-cyan-400" />}
                {headerModal === 'billing' && <CreditCard className="w-4 h-4 text-cyan-400" />}
                {headerModal === 'support' && <HelpCircle className="w-4 h-4 text-cyan-400" />}
                {headerModal === 'explore' && <Compass className="w-4 h-4 text-cyan-400" />}
                <span className="capitalize">{headerModal}</span>
              </div>
              <button
                type="button"
                onClick={() => setHeaderModal(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {headerModal === 'feedback' && (
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  if (!feedbackText.trim()) return;
                  setFeedbackSent(true);
                  setFeedbackText('');
                  setTimeout(() => {
                    setFeedbackSent(false);
                    setHeaderModal(null);
                  }, 1200);
                }}
                className="space-y-3"
              >
                <p className="text-xs text-slate-400">
                  Share suggestions or report an issue with {effectiveAppName}.
                </p>
                <textarea
                  rows={4}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="Write your feedback..."
                  className="w-full bg-[#05090F] border border-white/10 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
                >
                  {feedbackSent ? 'Feedback Logged Locally' : 'Submit Feedback'}
                </button>
              </form>
            )}

            {headerModal === 'billing' && (
              <div className="space-y-3 text-xs text-slate-300">
                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                  <div className="text-cyan-300 font-semibold">Active Plan · Managed Server AI</div>
                  <p className="mt-1 text-slate-400">
                    Connected to your server-side Gemini key configured in Settings &gt; Secrets. Local memory, Face Lock, and Workspace files stay strictly in your browser.
                  </p>
                </div>
                <div className="flex justify-between py-2 border-b border-white/[0.06]">
                  <span className="text-slate-400">Saved Local Memories</span>
                  <span className="font-mono">{memories.length} items</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-400">Sub-Assistant Tasks Completed</span>
                  <span className="font-mono">
                    {subTasks.filter((t) => t.status === 'completed').length} tasks
                  </span>
                </div>
              </div>
            )}

            {headerModal === 'support' && (
              <div className="space-y-2.5 text-xs text-slate-300">
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <strong className="text-white">Push-to-Talk Shortcut:</strong>{' '}
                  <span className="font-mono text-cyan-300">{settings.pttKey}</span>
                </div>
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <strong className="text-white">Voice Commands:</strong> Ask to explain anything visually in Visual Hub, run heavy research/planning jobs in the background worker, open Studio (Images, Video, Music, 3D, Maps, Arcade), or learn from Your World.
                </div>
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <strong className="text-white">Default Face Lock Backup PIN:</strong>{' '}
                  <span className="font-mono text-cyan-300">123456</span> (editable in Setting).
                </div>
              </div>
            )}

            {headerModal === 'explore' && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-400 mb-2">
                  Try one of {effectiveAppName}&apos;s signature skills right now:
                </p>
                {[
                  { label: 'Explain how a neural network learns in Visual Hub', cmd: 'Explain how a neural network learns visually in detail' },
                  { label: 'Run a full 30-day AI startup launch plan in the background worker', cmd: 'Create a detailed 30-day launch roadmap, tech stack, and marketing strategy for an AI SaaS product' },
                  { label: 'Open Spotify & start lo-fi focus music', cmd: 'Open Spotify and play lo-fi beats' },
                  { label: 'Check live PC hardware & battery stats', cmd: 'Check my PC performance stats' },
                ].map((item) => (
                  <button
                    key={item.cmd}
                    type="button"
                    onClick={() => {
                      setHeaderModal(null);
                      void sendCommand(item.cmd);
                    }}
                    className="w-full text-left p-3 rounded-lg bg-white/[0.03] hover:bg-cyan-500/10 border border-white/[0.06] hover:border-cyan-500/30 text-slate-200 transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* HIDDEN-UNTIL-COMMAND FLOATING NOVA DESKTOP BROWSER POPUP */}
      <NovaBrowser
        isOpen={browserOpen}
        tabs={browserTabs}
        activeTabId={activeBrowserTabId}
        commandTrigger={browserCmdTrigger}
        quickMessages={quickMessages}
        persona={activePersona}
        companionState={companionState}
        liveConnected={liveConnected}
        micMuted={micMuted}
        cameraAwareness={settings.cameraAwareness}
          onToggleLive={() => void startLiveVoice()}
          onToggleMicMute={() => void applyHardwareControl(micMuted ? 'mic_on' : 'mic_off')}
          onToggleCamera={() => void toggleCameraAwareness()}
          onCloseBrowser={() => setBrowserOpen(false)}
          onSelectTab={(id) => setActiveBrowserTabId(id)}
          onNewTab={(target) => openBrowserUrl(target || 'home', undefined, 'new_tab')}
          onCloseTab={(tabId) => {
            setBrowserTabs((prev) => {
              if (prev.length <= 1) {
                setBrowserOpen(false);
                return prev;
              }
              const filtered = prev.filter((t) => t.id !== tabId);
              if (activeBrowserTabId === tabId && filtered[0]) {
                setActiveBrowserTabId(filtered[0].id);
              }
              return filtered;
            });
          }}
          onReorderTabs={(fromIndex, toIndex) => {
            setBrowserTabs((prev) => {
              if (
                fromIndex < 0 ||
                toIndex < 0 ||
                fromIndex >= prev.length ||
                toIndex >= prev.length ||
                fromIndex === toIndex
              ) {
                return prev;
              }
              const next = [...prev];
              const [moved] = next.splice(fromIndex, 1);
              next.splice(toIndex, 0, moved);
              return next;
            });
          }}
          onNavigate={(urlOrSite, q) => openBrowserUrl(urlOrSite, q)}
          onUpdateTabTitle={(tabId, title) => {
            const cleanTitle = title.trim();
            if (!cleanTitle) return;
            setBrowserTabs((prev) =>
              prev.map((t) => (t.id === tabId ? { ...t, title: cleanTitle.slice(0, 80) } : t))
            );
          }}
          onSearchYouTube={(q) => playYouTubeInNovaBrowser(q)}
          onSelectYouTubeVideo={(videoId, title) => {
            setBrowserTabs((prev) =>
              prev.map((t) =>
                t.id === activeBrowserTabId
                  ? {
                      ...t,
                      activeVideoId: videoId,
                      title: title ? `YouTube: ${title}` : t.title,
                    }
                  : t
              )
            );
          }}
          onBack={() => {
            const tab = browserTabs.find((t) => t.id === activeBrowserTabId);
            if (!tab || tab.historyIndex <= 0) return;
            const nextIdx = tab.historyIndex - 1;
            const url = tab.history[nextIdx];
            const mode = resolveSiteMode(url);
            setBrowserTabs((prev) =>
              prev.map((t) =>
                t.id === activeBrowserTabId
                  ? { ...t, historyIndex: nextIdx, url, siteMode: mode }
                  : t
              )
            );
            void loadTabContent(tab.id, url, mode, tab.query);
          }}
          onForward={() => {
            const tab = browserTabs.find((t) => t.id === activeBrowserTabId);
            if (!tab || tab.historyIndex >= tab.history.length - 1) return;
            const nextIdx = tab.historyIndex + 1;
            const url = tab.history[nextIdx];
            const mode = resolveSiteMode(url);
            setBrowserTabs((prev) =>
              prev.map((t) =>
                t.id === activeBrowserTabId
                  ? { ...t, historyIndex: nextIdx, url, siteMode: mode }
                  : t
              )
            );
            void loadTabContent(tab.id, url, mode, tab.query);
          }}
          onReload={() => {
            const tab = browserTabs.find((t) => t.id === activeBrowserTabId);
            if (tab) void loadTabContent(tab.id, tab.url, tab.siteMode, tab.query);
          }}
          onQueueWhatsApp={(recipient, body) => {
            setQuickMessages((prev) => [
              {
                id: makeUniqueId('msg'),
                recipient,
                channel: 'WhatsApp',
                body,
                timestamp: new Date().toISOString(),
                sent: false,
              },
              ...prev,
            ]);
            appendLog('action', 'WhatsApp', `Prepared WhatsApp draft to ${recipient}`);
          }}
          onSendToPc={(url) => void sendDeviceCommand('open_website', { url }, 'windows')}
          onAskNovaAboutPage={(prompt) => void sendCommand(prompt)}
        />

      {/* MULTI-CAPABILITY NOVA STUDIO MODAL */}
      <StudioModal
        open={studioOpen}
        activeTab={studioTab}
        authUser={authUser}
        onChangeTab={setStudioTab}
        onClose={() => setStudioOpen(false)}
        onSendTranscriptToChat={(txt) => {
          setStudioOpen(false);
          void sendCommand(txt);
        }}
        onAskNovaWithMaps={(q, coords) => {
          if (coords) setUserLatLng(coords);
          setStudioOpen(false);
          void sendCommand(q);
        }}
      />
    </div>
  );
}
