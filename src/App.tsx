import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  Compass,
  CreditCard,
  HelpCircle,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  ShieldAlert,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  DEFAULT_APPS,
  DEFAULT_FILES,
  DEFAULT_JARVIS_VOICE_ID,
  DEFAULT_MAYA_VOICE_ID,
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
  EmotionEngineSettings,
  EmotionalMemoryItem,
  EmotionalMemoryKind,
  EmotionalState,
  ExecutedAction,
  FloatingWindowRect,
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
  SnapGuideState,
  SpeakerType,
  StudioTab,
  SubAgentTask,
  SystemLogEntry,
  VirtualFile,
  VisualDiagram,
  VoiceCommandEntry,
  VoiceName,
  VoicePrintProfile,
  WindowState,
  WorkspaceApp,
  WorkspaceLayoutState,
  WorkspaceWindowId,
  WorldHeadline,
  YouTubeVideoItem,
} from './types/stonic';
import {
  computeVoiceExpression,
  createInitialEmotionalState,
  DEFAULT_EMOTION_ENGINE_SETTINGS,
  evaluateEmotionalTurn,
  normalizeEmotionEngineSettings,
} from './utils/emotionEngine';
import {
  computeRmsLevel,
  createVoiceInputFilterChain,
  downsampleFloat32To16k,
  encodeFloatChunksTo16kWavAndPcm,
  floatTo16BitPcmBase64,
  getSharedTtsAmplitude,
  PcmPlaybackQueue,
  playLanguageSwitchPing,
  playWavBase64,
  resolveSpokenLanguage,
  stopSharedTtsPlayback,
  unlockAudioPlayback,
  type SpokenLanguage,
} from './utils/audio';
import {
  detectSpeakerFromText,
  extractVoicePrintFromSamples,
  matchVoicePrint,
} from './utils/speakerRecognition';
import { LiveSystemStats, readLiveSystemStats } from './utils/systemStats';
import { TopTitleBar, type HeaderModalId } from './components/TopTitleBar';
import { YourWorldPanel } from './components/YourWorldPanel';
import { CircuitMenu } from './components/CircuitMenu';
import { EtherealCompanion } from './components/EtherealCompanion';
import { VisualHub } from './components/VisualHub';
import { SubAgentsPanel } from './components/SubAgentsPanel';
import { RightVoicePanel, type RightPanelTab } from './components/RightVoicePanel';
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
import { MagneticGridOverlay } from './components/MagneticGridOverlay';
import { FloatingEdgeHandles, ResizeEdgeHandle } from './components/ResizeEdgeHandle';
import {
  DEFAULT_WORKSPACE_LAYOUT,
  MAGNETIC_GRID_SIZE,
  WORKSPACE_EDGE_INSET,
  WORKSPACE_TOP_INSET,
  computeMagneticDragRect,
  computeMagneticResizeRect,
  getNextZIndex,
  loadWorkspaceLayout,
  saveWorkspaceLayout,
  snapDockedPctToGrid,
  type ResizeDirection,
} from './utils/workspaceLayout';
import {
  auth,
  ensureUserProfileDoc,
  flushMemorySyncBatch,
  getFirestoreQuotaNotice,
  getKnownRemoteMemoryIds,
  isFirestoreQuotaError,
  isFirestoreWritePaused,
  loadChatsFromFirestore,
  loadMemoriesFromFirestore,
  onFirestoreWriteQuotaExceeded,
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
      ? `https://www.bing.com/search?q=${encodeURIComponent(query)}`
      : 'https://www.google.com';
  }
  if (/^https?:\/\//i.test(clean)) return clean;
  if (/^[a-z0-9.-]+\.[a-z]{2,}([:/].*)?$/i.test(clean)) return `https://${clean}`;
  return `https://www.bing.com/search?q=${encodeURIComponent(clean)}`;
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
  const jarvisName = '(?:jarvis|jarves|jarvish|jarviz|জারভিস|জার্ভিস|जार्विस)';
  const mayaName = '(?:gf|girlfriend|nova|maya|মায়া|মায়া|জিএফ|গার্লফ্রেন্ড|माया)';

  const jarvisSwitchRe = new RegExp(
    `(?:${jarvisName}.*(?:mode|switch|on|kore|koro|activate|er\\s+moto|change|talk\\s+like|become|personality|e\\s+jao|te\\s+jao|e\\s+aso|te\\s+aso|ke\\s+dao|ke\\s+ano|ke\\s+bolo|er\\s+sathe|bolbe|kotha\\s+bolo|banao|me\\s+aao|मोड|में\\s+आओ|बदलो|मो[ডদ]|সুইচ|অন|হও|যাও|আসো))|(?:(?:switch|change|turn|set|go|talk|back)\\b.*\\b${jarvisName}\\b)|(?:^${jarvisName}(?:\\s+(?:mode|plz|please|on|dao))?$)`,
    'i'
  );
  if (jarvisSwitchRe.test(t) || jarvisSwitchRe.test(text)) {
    return 'jarvis';
  }

  const mayaSwitchRe = new RegExp(
    `(?:${mayaName}.*(?:mode|switch|on|kore|koro|activate|er\\s+moto|change|talk\\s+like|become|personality|e\\s+jao|te\\s+jao|e\\s+aso|te\\s+aso|ke\\s+dao|ke\\s+ano|ke\\s+bolo|er\\s+sathe|bolbe|kotha\\s+bolo|banao|me\\s+aao|मोड|में\\s+आओ|बदलो|মোড|সুইচ|অন|হও|যাও|আসো))|(?:(?:switch|change|turn|set|go|talk|back)\\b.*\\b${mayaName}\\b)|(?:^${mayaName}(?:\\s+(?:mode|plz|please|on|dao))?$)`,
    'i'
  );
  if (mayaSwitchRe.test(t) || mayaSwitchRe.test(text)) {
    return 'gf';
  }
  return null;
}

type DirectBrowserIntent =
  | { kind: 'close' }
  | { kind: 'home' }
  | { kind: 'control'; action: string; target?: string }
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

  // 6. Browser playback & navigation control commands (only unambiguous media/browser phrases)
  if (
    /\b(pause|stop|hold|thamao|thamaw|bondho)\b.*\b(song|songs|music|track|video|gan|gaan|audio|playback|youtube)\b/i.test(lower) ||
    /\b(song|songs|music|track|video|gan|gaan|audio|youtube)\b.*\b(pause|stop|thamao|thamaw|bondho)\b/i.test(lower) ||
    /(?:গান|ভিডিও|মিউজিক).*(?:থামাও|পজ|বন্ধ|অফ)|(?:পজ|থামাও).*(?:গান|ভিডিও)/.test(clean)
  ) {
    return { kind: 'control', action: 'pause_media' };
  }
  if (
    /\b(resume|continue|unpause)\b.*\b(song|songs|music|track|video|gan|gaan|audio|playback|youtube)\b/i.test(lower) ||
    /\b(abaar|abar)\s+(chalao|bajao|play)\b/i.test(lower) ||
    /(?:গান|ভিডিও).*(?:আবার\s*চালাও|রিজিউম|চালু\s*করো)/.test(clean)
  ) {
    return { kind: 'control', action: 'resume_media' };
  }
  if (
    /\b(next|skip)\b.*\b(song|songs|track|music|video|gan|gaan)\b/i.test(lower) ||
    /\b(porer|next)\s+(gan|gaan|song|video|track)\b/i.test(lower) ||
    /(?:পরের\s*(?:গান|ভিডিও)|নেক্সট\s*(?:গান|সঙ|ভিডিও))/.test(clean)
  ) {
    return { kind: 'control', action: 'next_track' };
  }
  if (
    /\b(prev|previous|ager)\b.*\b(song|songs|track|music|video|gan|gaan)\b/i.test(lower) ||
    /(?:আগের\s*(?:গান|ভিডিও))/.test(clean)
  ) {
    return { kind: 'control', action: 'previous_track' };
  }
  if (/\b(skip\s+ad|skip\s+ads|ad\s+skip)\b/i.test(lower) || /অ্যাড\s*স্কিপ/.test(clean)) {
    return { kind: 'control', action: 'skip_ad' };
  }
  if (/\b(unmute)\b.*\b(browser|audio|sound|video|song|music|youtube)\b/i.test(lower)) {
    return { kind: 'control', action: 'unmute_media' };
  }
  if (/\b(mute)\b.*\b(browser|audio|sound|video|song|music|youtube)\b/i.test(lower)) {
    return { kind: 'control', action: 'mute_media' };
  }
  if (/\b(scroll\s+down|page\s+down|niche\s+namo|niche\s+jao)\b/i.test(lower) || /নিচে\s*(?:নামো|যাও|স্ক্রল)/.test(clean)) {
    return { kind: 'control', action: 'scroll_down' };
  }
  if (/\b(scroll\s+up|page\s+up|upore\s+utho|upore\s+jao)\b/i.test(lower) || /উপরে\s*(?:উঠো|যাও|স্ক্রল)/.test(clean)) {
    return { kind: 'control', action: 'scroll_up' };
  }
  if (/\b(go\s+back|browser\s+back|pichone\s+jao|back\s+jao)\b/i.test(lower) || /পেছনে\s*যাও|ব্যাক\s*করো/.test(clean)) {
    return { kind: 'control', action: 'back' };
  }
  if (/\b(go\s+forward|browser\s+forward|samne\s+jao)\b/i.test(lower)) {
    return { kind: 'control', action: 'forward' };
  }
  if (/\b(reload|refresh)\b.*\b(page|browser|tab|site)\b/i.test(lower) || /(?:পেজ|ব্রাউজার).*(?:রিলোড|রিফ্রেশ)/.test(clean)) {
    return { kind: 'control', action: 'reload' };
  }

  // 7. Generic open browser command
  if (
    (/\b(browser)\b|ব্রাউজার/i.test(clean)) &&
    /\b(open|kholo|khulo|chalu|show|start|dekhaw|dekhao)\b|খোলো|দেখাও|চালু/i.test(clean)
  ) {
    return { kind: 'home' };
  }

  return null;
}

function normalizeLiveTranscript(raw: string): string {
  return raw
    .replace(/\s+(['’](?:m|s|re|ve|ll|d|t)\b)/gi, '$1')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const INITIAL_BROWSER_TABS: BrowserTab[] = [
  {
    id: 'tab-home',
    title: 'New Tab',
    url: 'nova://home',
    siteMode: 'home',
    history: ['nova://home'],
    historyIndex: 0,
  },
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
      jarvisVoiceId:
        raw.jarvisVoiceId &&
        raw.jarvisVoiceId.trim() &&
        raw.jarvisVoiceId.trim() !== 'wbOlq3nIga8HKqcDhASI'
          ? raw.jarvisVoiceId.trim()
          : DEFAULT_JARVIS_VOICE_ID,
      mayaVoiceId:
        raw.mayaVoiceId && raw.mayaVoiceId.trim()
          ? raw.mayaVoiceId.trim()
          : DEFAULT_MAYA_VOICE_ID,
      emotionEngine: normalizeEmotionEngineSettings(raw.emotionEngine),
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
  const [emotionalMemories, setEmotionalMemories] = useState<EmotionalMemoryItem[]>(() =>
    dedupeById(loadMigratedStorage<EmotionalMemoryItem[]>('emotional_memories', []))
  );
  const [emotionalState, setEmotionalState] = useState<EmotionalState>(() => {
    const engineSettings = normalizeEmotionEngineSettings(settings.emotionEngine);
    const saved = loadMigratedStorage<Partial<EmotionalState> | null>('maya_emotional_state', null);
    const base = createInitialEmotionalState(engineSettings);
    if (!saved || typeof saved !== 'object' || !saved.currentMood) {
      return base;
    }
    const mergedMood = saved.currentMood || base.currentMood;
    const mergedPrimary = saved.primaryEmotion || base.primaryEmotion;
    const mergedSecondary = Array.isArray(saved.secondaryEmotions)
      ? saved.secondaryEmotions
      : base.secondaryEmotions;
    const mergedIntensity =
      typeof saved.intensity === 'number' ? saved.intensity : base.intensity;
    return {
      ...base,
      ...saved,
      currentMood: mergedMood,
      primaryEmotion: mergedPrimary,
      secondaryEmotions: mergedSecondary,
      intensity: mergedIntensity,
      voiceExpression: computeVoiceExpression({
        mood: mergedMood,
        primaryEmotion: mergedPrimary,
        secondaryEmotions: mergedSecondary,
        intensity: mergedIntensity,
        settings: engineSettings,
      }),
    };
  });
  const emotionalStateRef = useRef<EmotionalState>(emotionalState);
  emotionalStateRef.current = emotionalState;
  const emotionSettingsRef = useRef<EmotionEngineSettings>(
    normalizeEmotionEngineSettings(settings.emotionEngine)
  );
  emotionSettingsRef.current = normalizeEmotionEngineSettings(settings.emotionEngine);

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
  const [activeBrowserTabId, setActiveBrowserTabId] = useState<string>('tab-home');
  const [browserCmdTrigger, setBrowserCmdTrigger] = useState<{
    action: string;
    target?: string;
    text?: string;
    ts: number;
  } | null>(null);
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
  const lastUserUtteranceRef = useRef<string>('');
  const personaContextFloorRef = useRef<number>(0);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const speechPulseRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const stopWavCaptureRef = useRef<(() => void) | null>(null);
  const pttHoldActiveRef = useRef(false);
  const continuousFailuresRef = useRef(0);
  const liveInAccRef = useRef<string>('');
  const liveOutAccRef = useRef<string>('');
  const liveJarvisSessionSeqRef = useRef<number>(0);
  const liveJarvisFlushedLenRef = useRef<number>(0);
  const liveJarvisPlayChainRef = useRef<Promise<void>>(Promise.resolve());
  const liveJarvisPendingSegmentsRef = useRef<number>(0);
  const liveJarvisAbortControllersRef = useRef<Set<AbortController>>(new Set());
  const lastSpokenLanguageRef = useRef<SpokenLanguage>(
    activePersonaId === 'jarvis' ? 'hi' : 'bn'
  );
  const shownJarvisPlanNoticeRef = useRef<string | null>(null);
  const jarvisVoiceIdRef = useRef<string>(settings.jarvisVoiceId || '');
  const lastLanguagePingAtRef = useRef<number>(0);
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
  const chatStreamAbortRef = useRef<AbortController | null>(null);
  const chatStreamTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      chatStreamAbortRef.current?.abort();
      if (chatStreamTimerRef.current !== null) {
        window.clearInterval(chatStreamTimerRef.current);
        chatStreamTimerRef.current = null;
      }
    };
  }, []);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('image');
  const [browserWindowState, setBrowserWindowState] = useState<WindowState>('normal');
  const [visualHubWindowState, setVisualHubWindowState] = useState<WindowState>('normal');
  const [chatPanelWindowState, setChatPanelWindowState] = useState<WindowState>('normal');
  const [chatPanelTab, setChatPanelTab] = useState<RightPanelTab>('chats');
  const [worldPanelWindowState, setWorldPanelWindowState] = useState<WindowState>('normal');
  const [tasksPanelWindowState, setTasksPanelWindowState] = useState<WindowState>('normal');
  const [circuitModalWindowState, setCircuitModalWindowState] = useState<WindowState>('normal');
  const [studioWindowState, setStudioWindowState] = useState<WindowState>('normal');
  const [workspaceLayout, setWorkspaceLayout] = useState<WorkspaceLayoutState>(loadWorkspaceLayout);
  const workspaceLayoutRef = useRef<WorkspaceLayoutState>(workspaceLayout);
  const [snapGuide, setSnapGuide] = useState<SnapGuideState>({
    active: false,
    gridSize: MAGNETIC_GRID_SIZE,
    verticalLines: [],
    horizontalLines: [],
  });
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [isTabletMd, setIsTabletMd] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );
  const mainWorkspaceRef = useRef<HTMLElement | null>(null);
  const centerColumnRef = useRef<HTMLElement | null>(null);
  const centerBottomRef = useRef<HTMLDivElement | null>(null);
  const dockedWorldRef = useRef<HTMLDivElement | null>(null);
  const dockedChatRef = useRef<HTMLDivElement | null>(null);
  const dockedVisualRef = useRef<HTMLDivElement | null>(null);
  const dockedTasksRef = useRef<HTMLDivElement | null>(null);
  const activeLayoutDragRef = useRef<
    | {
        kind: 'docked_resize';
        target: 'left' | 'right' | 'visual_split' | 'bottom_height';
        startX: number;
        startY: number;
        startPct: number;
        containerSpanPx: number;
        originPx: number;
      }
    | {
        kind: 'window_move';
        id: WorkspaceWindowId;
        startX: number;
        startY: number;
        startRect: { x: number; y: number; width: number; height: number };
        detachedYet: boolean;
      }
    | {
        kind: 'window_resize';
        id: WorkspaceWindowId;
        dir: ResizeDirection;
        startX: number;
        startY: number;
        startRect: { x: number; y: number; width: number; height: number };
      }
    | null
  >(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [userLatLng, setUserLatLng] = useState<{ latitude: number; longitude: number } | undefined>(
    undefined
  );
  const authUserRef = useRef<User | null>(null);
  const memoriesRef = useRef<MemoryItem[]>(memories);
  const [activeSpeaker, setActiveSpeaker] = useState<{ type: SpeakerType; name: string }>(() => ({
    type: 'owner',
    name: settings.userName || 'Friend',
  }));
  const activeSpeakerRef = useRef<{ type: SpeakerType; name: string }>(activeSpeaker);
  const voicePrintRef = useRef<VoicePrintProfile | null>(settings.voicePrint || null);
  const autoSpeakerDetectionRef = useRef<boolean>(settings.autoSpeakerDetection !== false);
  const userNameRef = useRef<string>(settings.userName || 'Friend');
  const liveVoiceBurstChunksRef = useRef<Float32Array[]>([]);
  const liveLastVoiceCheckAtRef = useRef<number>(0);

  const effectiveAppName = resolveAppName(settings.appName);

  // Effective persona: custom AI name applies ONLY to GF Mode so JARVIS never turns into Maya/Nova
  const activePersona = useMemo(() => {
    const base = personas.find((p) => p.id === activePersonaId) || personas[0];
    if (base.id === 'jarvis') return base;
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
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    activePersonaIdRef.current = activePersonaId;
  }, [activePersonaId]);

  useEffect(() => {
    liveConnectedRef.current = liveConnected;
  }, [liveConnected]);

  useEffect(() => {
    activeSpeakerRef.current = activeSpeaker;
  }, [activeSpeaker]);

  useEffect(() => {
    voicePrintRef.current = settings.voicePrint || null;
  }, [settings.voicePrint]);

  useEffect(() => {
    autoSpeakerDetectionRef.current = settings.autoSpeakerDetection !== false;
  }, [settings.autoSpeakerDetection]);

  useEffect(() => {
    const nextOwnerName = settings.userName || 'Friend';
    userNameRef.current = nextOwnerName;
    if (activeSpeakerRef.current.type === 'owner' && activeSpeakerRef.current.name !== nextOwnerName) {
      const updated = { type: 'owner' as const, name: nextOwnerName };
      activeSpeakerRef.current = updated;
      setActiveSpeaker(updated);
    }
  }, [settings.userName]);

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

  const notifyLanguageSwitchIfChanged = useCallback(
    (nextLang: SpokenLanguage, playPing = true) => {
      if (lastSpokenLanguageRef.current === nextLang) return;
      lastSpokenLanguageRef.current = nextLang;
      const label =
        nextLang === 'bn'
          ? 'Bangla (বাংলা)'
          : nextLang === 'hi'
            ? 'Hindi (हिन्दी)'
            : 'English';
      appendLog('info', 'Language Persona', `Active voice switched to ${label}`);
      if (playPing && settings.voiceOutputEnabled) {
        const now = Date.now();
        if (now - lastLanguagePingAtRef.current >= 320) {
          lastLanguagePingAtRef.current = now;
          playLanguageSwitchPing(nextLang);
        }
      }
    },
    [appendLog, settings.voiceOutputEnabled]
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
    const nextVoiceId = settings.jarvisVoiceId || '';
    if (jarvisVoiceIdRef.current !== nextVoiceId) {
      shownJarvisPlanNoticeRef.current = null;
      setErrorBanner((prev) =>
        prev && prev.includes('ElevenLabs blocked custom voice') ? null : prev
      );
    }
    jarvisVoiceIdRef.current = nextVoiceId;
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
  useEffect(() => {
    saveAppStorage('emotional_memories', emotionalMemories.slice(0, 120));
  }, [emotionalMemories]);
  useEffect(() => {
    saveAppStorage('maya_emotional_state', emotionalState);
  }, [emotionalState]);
  useEffect(() => {
    const engineSettings = normalizeEmotionEngineSettings(settings.emotionEngine);
    setEmotionalState((prev) => ({
      ...prev,
      voiceExpression: computeVoiceExpression({
        mood: prev.currentMood,
        primaryEmotion: prev.primaryEmotion,
        secondaryEmotions: prev.secondaryEmotions,
        intensity: prev.intensity,
        settings: engineSettings,
      }),
    }));
  }, [settings.emotionEngine]);
  useEffect(() => {
    workspaceLayoutRef.current = workspaceLayout;
    saveWorkspaceLayout(workspaceLayout);
  }, [workspaceLayout]);

  useEffect(() => {
    const onResize = () => {
      setIsDesktopLg(window.innerWidth >= 1024);
      setIsTabletMd(window.innerWidth >= 768);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onMove = (ev: globalThis.PointerEvent) => {
      const drag = activeLayoutDragRef.current;
      if (!drag) return;
      const layout = workspaceLayoutRef.current;
      const dx = ev.clientX - drag.startX;
      const dy = ev.clientY - drag.startY;
      const viewport = { width: window.innerWidth, height: window.innerHeight };

      if (drag.kind === 'docked_resize') {
        if (drag.target === 'left') {
          const rawPct = drag.startPct + (dx / Math.max(320, drag.containerSpanPx)) * 100;
          const snapped = snapDockedPctToGrid(
            rawPct,
            drag.containerSpanPx,
            16,
            38,
            layout.magneticSnapEnabled,
            layout.gridSize
          );
          setWorkspaceLayout((prev) => ({ ...prev, leftWidthPct: snapped.pct }));
          setSnapGuide({
            active: true,
            gridSize: layout.gridSize,
            verticalLines:
              snapped.snappedPx !== undefined
                ? [Math.round(drag.originPx + snapped.snappedPx)]
                : [],
            horizontalLines: [],
          });
        } else if (drag.target === 'right') {
          const rawPct = drag.startPct - (dx / Math.max(320, drag.containerSpanPx)) * 100;
          const snapped = snapDockedPctToGrid(
            rawPct,
            drag.containerSpanPx,
            18,
            44,
            layout.magneticSnapEnabled,
            layout.gridSize
          );
          setWorkspaceLayout((prev) => ({ ...prev, rightWidthPct: snapped.pct }));
          const snappedW = (snapped.pct / 100) * drag.containerSpanPx;
          setSnapGuide({
            active: true,
            gridSize: layout.gridSize,
            verticalLines:
              snapped.snappedPx !== undefined
                ? [Math.round(drag.originPx - snappedW)]
                : [],
            horizontalLines: [],
          });
        } else if (drag.target === 'visual_split') {
          const rawPct = drag.startPct + (dx / Math.max(280, drag.containerSpanPx)) * 100;
          const snapped = snapDockedPctToGrid(
            rawPct,
            drag.containerSpanPx,
            25,
            76,
            layout.magneticSnapEnabled,
            layout.gridSize
          );
          setWorkspaceLayout((prev) => ({ ...prev, visualSplitPct: snapped.pct }));
          setSnapGuide({
            active: true,
            gridSize: layout.gridSize,
            verticalLines:
              snapped.snappedPx !== undefined
                ? [Math.round(drag.originPx + snapped.snappedPx)]
                : [],
            horizontalLines: [],
          });
        } else if (drag.target === 'bottom_height') {
          const rawPct = drag.startPct - (dy / Math.max(300, drag.containerSpanPx)) * 100;
          const snapped = snapDockedPctToGrid(
            rawPct,
            drag.containerSpanPx,
            32,
            70,
            layout.magneticSnapEnabled,
            layout.gridSize
          );
          setWorkspaceLayout((prev) => ({ ...prev, bottomRowHeightPct: snapped.pct }));
          const snappedH = (snapped.pct / 100) * drag.containerSpanPx;
          setSnapGuide({
            active: true,
            gridSize: layout.gridSize,
            verticalLines: [],
            horizontalLines:
              snapped.snappedPx !== undefined
                ? [Math.round(drag.originPx - snappedH)]
                : [],
          });
        }
        return;
      }

      if (drag.kind === 'window_move') {
        if (!drag.detachedYet) {
          if (Math.hypot(dx, dy) < 8) return;
          drag.detachedYet = true;
        }
        const siblings = Object.entries(layout.detached)
          .filter(([k, r]) => k !== drag.id && Boolean(r))
          .map(([, r]) => r as FloatingWindowRect);
        const res = computeMagneticDragRect(
          {
            x: drag.startRect.x + dx,
            y: drag.startRect.y + dy,
            width: drag.startRect.width,
            height: drag.startRect.height,
          },
          viewport,
          siblings,
          layout.magneticSnapEnabled,
          layout.gridSize
        );
        setWorkspaceLayout((prev) => ({
          ...prev,
          detached: {
            ...prev.detached,
            [drag.id]: {
              ...res.rect,
              zIndex: prev.detached[drag.id]?.zIndex ?? getNextZIndex(prev.detached),
            },
          },
        }));
        setSnapGuide({
          active: true,
          gridSize: layout.gridSize,
          verticalLines: res.verticalLines,
          horizontalLines: res.horizontalLines,
          previewRect: res.rect,
          snapLabel: res.snapLabel,
        });
        return;
      }

      if (drag.kind === 'window_resize') {
        const res = computeMagneticResizeRect(
          drag.startRect,
          drag.dir,
          dx,
          dy,
          viewport,
          layout.magneticSnapEnabled,
          layout.gridSize,
          { width: 260, height: 180 }
        );
        setWorkspaceLayout((prev) => ({
          ...prev,
          detached: {
            ...prev.detached,
            [drag.id]: {
              ...res.rect,
              zIndex: prev.detached[drag.id]?.zIndex ?? getNextZIndex(prev.detached),
            },
          },
        }));
        setSnapGuide({
          active: true,
          gridSize: layout.gridSize,
          verticalLines: res.verticalLines,
          horizontalLines: res.horizontalLines,
          previewRect: res.rect,
          snapLabel: res.snapLabel,
        });
      }
    };

    const onUp = () => {
      if (activeLayoutDragRef.current) {
        activeLayoutDragRef.current = null;
        setSnapGuide((prev) =>
          prev.active ? { ...prev, active: false, verticalLines: [], horizontalLines: [], previewRect: undefined } : prev
        );
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const dockWindow = useCallback((id: WorkspaceWindowId) => {
    setWorkspaceLayout((prev) => {
      if (!prev.detached[id]) return prev;
      const nextDetached = { ...prev.detached };
      delete nextDetached[id];
      return { ...prev, detached: nextDetached };
    });
  }, []);

  const bringWindowToFront = useCallback((id: WorkspaceWindowId) => {
    setWorkspaceLayout((prev) => {
      const existing = prev.detached[id];
      if (!existing) return prev;
      const topZ = getNextZIndex(prev.detached);
      if (existing.zIndex >= topZ - 1) return prev;
      return {
        ...prev,
        detached: {
          ...prev.detached,
          [id]: { ...existing, zIndex: topZ },
        },
      };
    });
  }, []);

  const startDockedResize = useCallback(
    (
      target: 'left' | 'right' | 'visual_split' | 'bottom_height',
      e: ReactPointerEvent<HTMLDivElement>
    ) => {
      if (!isDesktopLg && (target === 'left' || target === 'right')) return;
      if (!isTabletMd && (target === 'visual_split' || target === 'bottom_height')) return;
      const layout = workspaceLayoutRef.current;
      if (target === 'left' || target === 'right') {
        const rect = mainWorkspaceRef.current?.getBoundingClientRect();
        if (!rect) return;
        activeLayoutDragRef.current = {
          kind: 'docked_resize',
          target,
          startX: e.clientX,
          startY: e.clientY,
          startPct: target === 'left' ? layout.leftWidthPct : layout.rightWidthPct,
          containerSpanPx: rect.width,
          originPx: target === 'left' ? rect.left : rect.right,
        };
      } else if (target === 'visual_split') {
        const rect = centerBottomRef.current?.getBoundingClientRect();
        if (!rect) return;
        activeLayoutDragRef.current = {
          kind: 'docked_resize',
          target,
          startX: e.clientX,
          startY: e.clientY,
          startPct: layout.visualSplitPct,
          containerSpanPx: rect.width,
          originPx: rect.left,
        };
      } else {
        const rect = centerColumnRef.current?.getBoundingClientRect();
        if (!rect) return;
        activeLayoutDragRef.current = {
          kind: 'docked_resize',
          target,
          startX: e.clientX,
          startY: e.clientY,
          startPct: layout.bottomRowHeightPct,
          containerSpanPx: rect.height,
          originPx: rect.bottom,
        };
      }
    },
    [isDesktopLg, isTabletMd]
  );

  const startPanelHeaderPointerDown = useCallback(
    (id: WorkspaceWindowId, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button, input, textarea, select, a, [data-no-drag="true"]')) {
        return;
      }
      if (!isDesktopLg) return;
      const layout = workspaceLayoutRef.current;
      const existing = layout.detached[id];
      if (existing) {
        bringWindowToFront(id);
        activeLayoutDragRef.current = {
          kind: 'window_move',
          id,
          startX: e.clientX,
          startY: e.clientY,
          startRect: {
            x: existing.x,
            y: existing.y,
            width: existing.width,
            height: existing.height,
          },
          detachedYet: true,
        };
        return;
      }

      const refMap: Record<WorkspaceWindowId, HTMLDivElement | null> = {
        world: dockedWorldRef.current,
        visual: dockedVisualRef.current,
        tasks: dockedTasksRef.current,
        chat: dockedChatRef.current,
      };
      const domRect = refMap[id]?.getBoundingClientRect();
      if (!domRect) return;
      const width = Math.max(280, Math.min(Math.round(domRect.width), window.innerWidth - 32));
      const height = Math.max(220, Math.min(Math.round(domRect.height), window.innerHeight - 76));
      activeLayoutDragRef.current = {
        kind: 'window_move',
        id,
        startX: e.clientX,
        startY: e.clientY,
        startRect: {
          x: Math.max(WORKSPACE_EDGE_INSET, Math.round(domRect.left)),
          y: Math.max(WORKSPACE_TOP_INSET, Math.round(domRect.top)),
          width,
          height,
        },
        detachedYet: false,
      };
    },
    [bringWindowToFront, isDesktopLg]
  );

  const startFloatingResize = useCallback(
    (id: WorkspaceWindowId, dir: ResizeDirection, e: ReactPointerEvent<HTMLDivElement>) => {
      const existing = workspaceLayoutRef.current.detached[id];
      if (!existing) return;
      bringWindowToFront(id);
      activeLayoutDragRef.current = {
        kind: 'window_resize',
        id,
        dir,
        startX: e.clientX,
        startY: e.clientY,
        startRect: {
          x: existing.x,
          y: existing.y,
          width: existing.width,
          height: existing.height,
        },
      };
    },
    [bringWindowToFront]
  );

  const updateActiveSpeaker = useCallback(
    (next: { type: SpeakerType; name: string }, reason?: string) => {
      const normalized = {
        type: next.type,
        name:
          next.type === 'owner'
            ? userNameRef.current || 'Friend'
            : next.name.trim() || 'Guest',
      };
      const prev = activeSpeakerRef.current;
      const changed = prev.type !== normalized.type || prev.name !== normalized.name;
      activeSpeakerRef.current = normalized;
      setActiveSpeaker(normalized);
      if (changed) {
        appendLog(
          'info',
          'Speaker ID',
          `${reason ? `${reason}: ` : ''}Active speaker -> ${normalized.name} (${normalized.type === 'guest' ? 'Guest · Owner memory locked' : 'Owner'})`
        );
        if (liveConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'speaker_context',
              speakerType: normalized.type,
              speakerName: normalized.name,
              spokenAt: new Date().toISOString(),
            })
          );
        }
      }
    },
    [appendLog]
  );

  const recordVoiceCommand = useCallback(
    (transcript: string, mode: VoiceCommandEntry['mode']) => {
      const clean = transcript.trim();
      if (!clean) return;
      const speaker = activeSpeakerRef.current;
      setVoiceHistory((prev) => [
        {
          id: makeUniqueId('vox'),
          transcript: clean,
          mode,
          language: settings.speechLang,
          timestamp: new Date().toISOString(),
          speakerType: speaker.type,
          speakerName: speaker.name,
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

  // Subscribe to Firestore quota exhaustion events so retries pause cleanly with one clear notice
  useEffect(() => {
    if (isFirestoreWritePaused()) {
      appendLog('info', 'Firestore Sync', getFirestoreQuotaNotice());
    }
    return onFirestoreWriteQuotaExceeded((notice) => {
      setErrorBanner(notice);
      appendLog('error', 'Firestore Quota', notice);
    });
  }, [appendLog]);

  // Firebase Auth listener & initial Firestore hydration for signed-in user
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setAuthUser(u);
      authUserRef.current = u;
      if (u && u.emailVerified) {
        try {
          const [remoteMemories, remoteChats] = await Promise.all([
            loadMemoriesFromFirestore(u.uid),
            loadChatsFromFirestore(u.uid),
          ]);
          if (remoteMemories.length > 0) {
            setMemories((prev) => dedupeById([...remoteMemories, ...prev]));
          }
          if (remoteChats.length > 0) {
            setMessages((prev) => dedupeById([...prev, ...remoteChats]).slice(-60));
          }
          if (!isFirestoreWritePaused()) {
            await ensureUserProfileDoc(u);
            const knownIds = getKnownRemoteMemoryIds(u.uid);
            const localOnly = memoriesRef.current.filter(
              (m) => m.content.trim() && !knownIds.has(sanitizeFirestoreId(m.id))
            );
            if (localOnly.length > 0 && !isFirestoreWritePaused()) {
              queueMemoryUpsertsBatch(u.uid, localOnly);
            }
          }
        } catch (err) {
          if (!isFirestoreQuotaError(err)) {
            console.error('Firestore sync error:', err);
          }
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

  const resetLiveJarvisPipeline = useCallback(() => {
    liveJarvisSessionSeqRef.current += 1;
    liveJarvisFlushedLenRef.current = 0;
    liveJarvisPendingSegmentsRef.current = 0;
    liveJarvisPlayChainRef.current = Promise.resolve();
    for (const ac of liveJarvisAbortControllersRef.current) {
      try {
        ac.abort();
      } catch {
        // ignore
      }
    }
    liveJarvisAbortControllersRef.current.clear();
  }, []);

  // Stop any ongoing TTS or SpeechSynthesis
  const stopSpeaking = useCallback(() => {
    ttsRequestIdRef.current += 1;
    resetLiveJarvisPipeline();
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
  }, [resetLiveJarvisPipeline]);

  // Reliable Browser SpeechSynthesis fallback locked by active persona language
  const speakWithBrowserFallback = useCallback(
    (text: string, overridePersonaId?: PersonaId) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setCompanionState('standby');
        return;
      }
      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
        const utterance = new SpeechSynthesisUtterance(text);
        const targetPersonaId: PersonaId = overridePersonaId || activePersonaIdRef.current;
        const isJarvis = targetPersonaId === 'jarvis';
        const resolvedLang = resolveSpokenLanguage(text, targetPersonaId);
        utterance.lang =
          resolvedLang === 'bn' ? 'bn-BD' : resolvedLang === 'hi' ? 'hi-IN' : isJarvis ? 'en-GB' : 'en-US';
        const voiceExpr = emotionalStateRef.current.voiceExpression;
        utterance.rate = isJarvis
          ? Math.min(1.6, Math.max(0.65, settings.voiceSpeed || 1))
          : Math.min(1.45, Math.max(0.72, (settings.voiceSpeed || 1) * voiceExpr.speedMultiplier));
        utterance.pitch = isJarvis
          ? Math.min(1.05, Math.max(0.75, (settings.voicePitch || 1) * 0.9))
          : Math.min(1.15, Math.max(0.8, (settings.voicePitch || 1) * voiceExpr.pitchMultiplier));

        const voices = window.speechSynthesis.getVoices();
        const isHindiOrIndianVoice = (v: SpeechSynthesisVoice) =>
          /^(hi|en-in)/i.test(v.lang) ||
          /(hindi|heera|ravi|rishi|veena|lekha|swara|madhur|india)/i.test(v.name);

        let preferred: SpeechSynthesisVoice | undefined;
        if (resolvedLang === 'bn') {
          preferred = voices.find((v) => v.lang.startsWith('bn'));
        } else if (resolvedLang === 'hi') {
          preferred = voices.find((v) => v.lang.startsWith('hi'));
        } else if (isJarvis) {
          const nonHindiEnglish = voices.filter(
            (v) => v.lang.startsWith('en') && !isHindiOrIndianVoice(v)
          );
          preferred =
            nonHindiEnglish.find((v) =>
              /(daniel|uk english male|george|ryan|arthur|oliver|guy|david|alex|aaron)/i.test(
                v.name
              )
            ) ||
            nonHindiEnglish.find((v) => /^en[-_]gb/i.test(v.lang)) ||
            nonHindiEnglish[0];
        } else {
          preferred =
            voices.find((v) => v.lang.startsWith('en') && !isHindiOrIndianVoice(v)) ||
            voices.find((v) => v.lang.startsWith('en'));
        }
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
      const resolvedLang = resolveSpokenLanguage(clean, targetPersonaId);
      notifyLanguageSwitchIfChanged(resolvedLang, true);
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
          let elevenLabsSucceeded = false;
          const activeJarvisVoiceId =
            settings.jarvisVoiceId?.trim() || DEFAULT_JARVIS_VOICE_ID;
          try {
            const res = await fetch('/api/tts/jarvis', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: clean,
                mode: 'jarvis',
                language: resolvedLang,
                voiceId: activeJarvisVoiceId,
              }),
            });
            if (ttsRequestIdRef.current !== reqId) return;
            const clientLatencyMs = Math.max(1, Math.round(performance.now() - ttsStart));
            const data = (await res.json()) as {
              audioBase64?: string;
              mimeType?: string;
              voiceLabel?: string;
              planNotice?: string | null;
              cached?: boolean;
              error?: string;
              telemetry?: {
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

            if (res.ok && data.audioBase64) {
              const backendLatency =
                data.telemetry?.event?.latencyMs ??
                data.telemetry?.summary?.lastLatencyMs ??
                clientLatencyMs;
              const cacheSummary = data.telemetry?.summary
                ? ` · Cache ${data.telemetry.summary.cacheSize}/${data.telemetry.summary.cacheMax} (${data.telemetry.summary.cacheHitRatePercent}% hit)`
                : '';
              const voiceTag = data.voiceLabel ? ` · ${data.voiceLabel}` : '';
              appendLog(
                'info',
                'JARVIS TTS · ElevenLabs',
                `Latency ${backendLatency}ms · ${data.cached ? 'LRU Cache HIT' : 'ElevenLabs API'}${voiceTag}${cacheSummary}`
              );
              if (data.planNotice && shownJarvisPlanNoticeRef.current !== data.planNotice) {
                shownJarvisPlanNoticeRef.current = data.planNotice;
                setErrorBanner(data.planNotice);
              }
              audioBase64 = data.audioBase64;
              audioMimeType = data.mimeType || 'audio/mpeg';
              isElevenLabsAudio = true;
              elevenLabsSucceeded = true;
            } else {
              const backendLatency =
                data.telemetry?.event?.latencyMs ??
                data.telemetry?.summary?.lastLatencyMs ??
                clientLatencyMs;
              appendLog(
                'error',
                'JARVIS TTS · ElevenLabs',
                `Fallback (${backendLatency}ms): ${data.error || 'ElevenLabs TTS unavailable'}`
              );
            }
          } catch {
            // Fall through to Gemini Charon voice before browser speechSynthesis
          }

          if (!elevenLabsSucceeded) {
            if (ttsRequestIdRef.current !== reqId) return;
            const geminiRes = await fetch('/api/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: clean,
                voiceName: 'Charon',
              }),
            });
            if (ttsRequestIdRef.current !== reqId) return;
            const geminiData = (await geminiRes.json()) as {
              audioBase64?: string;
              mimeType?: string;
              error?: string;
            };
            if (!geminiRes.ok || !geminiData.audioBase64) {
              throw new Error(geminiData.error || 'JARVIS fallback TTS unavailable');
            }
            audioBase64 = geminiData.audioBase64;
            audioMimeType = geminiData.mimeType || 'audio/wav';
            isElevenLabsAudio = false;
          }
        } else {
          audioBase64 = prebuiltWavBase64;
          const activeVoiceExpr = emotionalStateRef.current.voiceExpression;
          if (!audioBase64) {
            let mayaElevenLabsOk = false;
            const activeMayaVoiceId =
              settings.mayaVoiceId?.trim() || DEFAULT_MAYA_VOICE_ID;
            try {
              const mayaRes = await fetch('/api/tts/maya', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  text: clean,
                  language: resolvedLang,
                  voiceId: activeMayaVoiceId,
                  voiceExpression: activeVoiceExpr,
                }),
              });
              if (ttsRequestIdRef.current !== reqId) return;
              const mayaData = (await mayaRes.json()) as {
                audioBase64?: string;
                mimeType?: string;
                voiceUsed?: string;
              };
              if (mayaRes.ok && mayaData.audioBase64) {
                audioBase64 = mayaData.audioBase64;
                audioMimeType = mayaData.mimeType || 'audio/mpeg';
                isElevenLabsAudio = true;
                mayaElevenLabsOk = true;
              }
            } catch {
              // Fall back gracefully to Gemini deep Kore voice
            }

            if (!mayaElevenLabsOk) {
              if (ttsRequestIdRef.current !== reqId) return;
              const res = await fetch('/api/tts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  text: clean,
                  voiceName: overrideVoice || activePersona.voiceName,
                  personaId: targetPersonaId,
                  language: resolvedLang,
                  voiceExpression: activeVoiceExpr,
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
        }

        if (ttsRequestIdRef.current !== reqId || !audioBase64) return;

        setJarvisElevenLabsSpeaking(targetPersonaId === 'jarvis' && isElevenLabsAudio);
        startPulse(true);
        const voiceExpr = emotionalStateRef.current.voiceExpression;
        const targetPitch =
          targetPersonaId === 'gf'
            ? isElevenLabsAudio
              ? voiceExpr.timbre === 'velvet_intimate'
                ? 0.96
                : voiceExpr.timbre === 'deep_warm'
                  ? 0.98
                  : 1.0
              : Math.max(0.82, Math.min(1.12, (settings.voicePitch || 1) * voiceExpr.pitchMultiplier))
            : isElevenLabsAudio
              ? 1.0
              : settings.voicePitch;
        const targetSpeed =
          targetPersonaId === 'gf'
            ? isElevenLabsAudio
              ? Math.max(0.8, Math.min(1.35, (settings.voiceSpeed || 1) * (0.98 + (voiceExpr.speedMultiplier - 1) * 0.5)))
              : Math.max(0.75, Math.min(1.45, (settings.voiceSpeed || 1) * voiceExpr.speedMultiplier))
            : settings.voiceSpeed;
        const playedViaWebAudio = await playWavBase64(audioBase64, onFinished, {
          speed: targetSpeed,
          pitch: targetPitch,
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
        audio.playbackRate = Math.min(1.6, Math.max(0.65, targetSpeed || 1));
        ttsAudioRef.current = audio;
        audio.onended = onFinished;
        audio.onerror = () => {
          if (ttsRequestIdRef.current === reqId) {
            setJarvisElevenLabsSpeaking(false);
            speakWithBrowserFallback(clean, targetPersonaId);
          }
        };

        await audio.play();
      } catch {
        if (ttsRequestIdRef.current !== reqId) return;
        setJarvisElevenLabsSpeaking(false);
        // Graceful fallback keeps text chat & conversation flowing even if TTS fails or rate-limits
        speakWithBrowserFallback(clean, targetPersonaId);
      }
    },
    [
      activePersona.voiceName,
      appendLog,
      notifyLanguageSwitchIfChanged,
      settings.jarvisVoiceId,
      settings.mayaVoiceId,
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
          const best = videos.find((v) => v.embeddable !== false) || videos[0];
          const watchUrl = best ? `https://www.youtube.com/watch?v=${best.videoId}` : url;
          setBrowserTabs((prev) =>
            prev.map((t) => {
              if (t.id !== tabId) return t;
              const nextHistory =
                watchUrl && t.history[t.historyIndex] !== watchUrl
                  ? [...t.history.slice(0, t.historyIndex + 1), watchUrl]
                  : t.history;
              return {
                ...t,
                url: watchUrl,
                title: best?.title ? `YouTube: ${best.title}` : `YouTube: ${searchQ}`,
                query: searchQ,
                youtubeResults: videos,
                activeVideoId: best?.videoId,
                engineActive: true,
                history: nextHistory,
                historyIndex: nextHistory.length - 1,
                loading: false,
                error: videos.length === 0 ? 'No playable YouTube matches found.' : undefined,
              };
            })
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

      // For real Chromium web tabs, the Chromium engine streams live pixels and metadata over /ws/browser.
      setBrowserTabs((prev) =>
        prev.map((t) =>
          t.id === tabId
            ? {
                ...t,
                loading: false,
                proxySupported: true,
                engineActive: true,
                error: undefined,
              }
            : t
        )
      );
    },
    []
  );

  const loadReaderSummary = useCallback(
    async (tabId: string, url: string, siteMode: BrowserSiteMode, query?: string) => {
      if (!url.startsWith('http')) return;
      setBrowserTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, loading: true, error: undefined } : t))
      );
      try {
        const res = await fetch('/api/browser/web-browse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, query, site: siteMode }),
        });
        const data = (await res.json()) as {
          title?: string;
          summary?: string;
          links?: Array<{ title: string; url: string; snippet?: string }>;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'AI Reader failed');
        setBrowserTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  title: data.title || t.title,
                  webSummary: data.summary,
                  webLinks: data.links || [],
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
                  error: err instanceof Error ? err.message : 'AI Reader failed',
                }
              : t
          )
        );
      }
    },
    []
  );

  const syncEngineTabState = useCallback(
    (
      tabId: string,
      patch: Partial<
        Pick<
          BrowserTab,
          | 'url'
          | 'title'
          | 'faviconUrl'
          | 'loading'
          | 'canGoBack'
          | 'canGoForward'
          | 'zoomFactor'
          | 'error'
          | 'engineActive'
        >
      >
    ) => {
      setBrowserTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const nextUrl = patch.url ?? t.url;
          let nextHistory = t.history;
          let nextIdx = t.historyIndex;
          if (nextUrl && nextUrl !== 'about:blank' && nextUrl !== t.url) {
            nextHistory = [...t.history.slice(0, t.historyIndex + 1), nextUrl];
            nextIdx = nextHistory.length - 1;
          }
          return {
            ...t,
            ...patch,
            url: nextUrl,
            history: nextHistory,
            historyIndex: nextIdx,
          };
        })
      );
    },
    []
  );

  const openEnginePopupTab = useCallback(
    (payload: { tabId: string; openerTabId?: string; url: string; title?: string }) => {
      const nextUrl = payload.url && payload.url !== 'about:blank' ? payload.url : 'nova://home';
      const newTab: BrowserTab = {
        id: payload.tabId,
        title: payload.title || 'New Tab',
        url: nextUrl,
        siteMode: nextUrl === 'nova://home' ? 'home' : 'web',
        engineActive: true,
        history: [nextUrl],
        historyIndex: 0,
      };
      setBrowserTabs((prev) => {
        if (prev.some((t) => t.id === payload.tabId)) return prev;
        if (payload.openerTabId) {
          const openerIdx = prev.findIndex((t) => t.id === payload.openerTabId);
          if (openerIdx >= 0) {
            const copy = [...prev];
            copy.splice(openerIdx + 1, 0, newTab);
            return copy;
          }
        }
        return [...prev, newTab];
      });
      setActiveBrowserTabId(payload.tabId);
      setBrowserOpen(true);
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
      if (actLower === 'minimize') {
        setBrowserOpen(true);
        setBrowserWindowState('minimized');
        return;
      }
      if (actLower === 'maximize') {
        setBrowserOpen(true);
        setBrowserWindowState('maximized');
        return;
      }
      if (actLower === 'restore') {
        setBrowserOpen(true);
        setBrowserWindowState('normal');
        return;
      }

      if (actLower === 'close_tab') {
        setBrowserTabs((prev) => {
          const hint = target.trim().toLowerCase();
          const matchedTab = hint
            ? prev.find(
                (t) =>
                  t.id === target ||
                  t.siteMode.toLowerCase() === hint ||
                  t.title.toLowerCase().includes(hint) ||
                  t.url.toLowerCase().includes(hint)
              )
            : undefined;
          const closingId = matchedTab?.id || activeBrowserTabId || prev[0]?.id;
          if (!closingId) return prev;
          if (prev.length <= 1) {
            setBrowserOpen(false);
            return prev;
          }
          const filtered = prev.filter((t) => t.id !== closingId);
          if (activeBrowserTabId === closingId && filtered[0]) {
            setActiveBrowserTabId(filtered[0].id);
          }
          return filtered;
        });
        return;
      }

      if (actLower === 'switch_tab') {
        setBrowserOpen(true);
        setBrowserWindowState((prev) => (prev === 'minimized' ? 'normal' : prev));
        const hint = target.trim().toLowerCase();
        if (hint === 'next' && browserTabs.length > 1) {
          const curIdx = browserTabs.findIndex((t) => t.id === activeBrowserTabId);
          const nextTab = browserTabs[(curIdx + 1) % browserTabs.length];
          if (nextTab) setActiveBrowserTabId(nextTab.id);
          return;
        }
        if ((hint === 'prev' || hint === 'previous') && browserTabs.length > 1) {
          const curIdx = browserTabs.findIndex((t) => t.id === activeBrowserTabId);
          const prevTab = browserTabs[(curIdx - 1 + browserTabs.length) % browserTabs.length];
          if (prevTab) setActiveBrowserTabId(prevTab.id);
          return;
        }
        const numericIdx = /^\d+$/.test(hint) ? Number(hint) - 1 : -1;
        const matched =
          numericIdx >= 0 && numericIdx < browserTabs.length
            ? browserTabs[numericIdx]
            : browserTabs.find(
                (t) =>
                  t.id === target ||
                  t.siteMode.toLowerCase() === hint ||
                  t.title.toLowerCase().includes(hint) ||
                  t.url.toLowerCase().includes(hint)
              );
        if (matched) {
          setActiveBrowserTabId(matched.id);
        }
        return;
      }

      setBrowserOpen(true);
      setBrowserWindowState((prev) => (prev === 'minimized' ? 'normal' : prev));

      if (
        actLower === 'pause_media' ||
        actLower === 'resume_media' ||
        actLower === 'play_media' ||
        actLower === 'toggle_media' ||
        actLower === 'next_track' ||
        actLower === 'previous_track' ||
        actLower === 'mute_media' ||
        actLower === 'unmute_media' ||
        actLower === 'seek_forward' ||
        actLower === 'seek_backward' ||
        actLower === 'skip_ad' ||
        actLower === 'scroll_down' ||
        actLower === 'scroll_up' ||
        actLower === 'scroll_top' ||
        actLower === 'scroll_bottom' ||
        actLower === 'back' ||
        actLower === 'forward' ||
        actLower === 'reload' ||
        actLower === 'stop' ||
        actLower === 'zoom_in' ||
        actLower === 'zoom_out' ||
        actLower === 'zoom_reset' ||
        actLower === 'bookmark' ||
        actLower === 'history' ||
        actLower === 'downloads' ||
        actLower === 'save_pdf' ||
        actLower === 'find'
      ) {
        setBrowserCmdTrigger({ action: actLower, target: target || undefined, text: query, ts: Date.now() });
        return;
      }

      const isExplicitHttp = /^https?:\/\//i.test(target.trim());

      if (actLower === 'new_tab') {
        const newId = makeUniqueId('tab');
        const siteMode: BrowserSiteMode = isExplicitHttp ? 'web' : resolveSiteMode(target || 'home');
        const url = resolveCanonicalUrl(target || 'home', query);
        let tabTitle = siteMode === 'home' ? 'New Tab' : siteMode.toUpperCase();
        if (isExplicitHttp) {
          try {
            tabTitle = new URL(url).hostname.replace(/^www\./, '');
          } catch {
            tabTitle = 'New Tab';
          }
        }
        const newTab: BrowserTab = {
          id: newId,
          title: tabTitle,
          url,
          siteMode,
          query,
          engineActive: siteMode !== 'home',
          history: [url],
          historyIndex: 0,
        };
        setBrowserTabs((prev) => [...prev, newTab]);
        setActiveBrowserTabId(newId);
        void loadTabContent(newId, url, siteMode, query);
        return;
      }

      const siteMode: BrowserSiteMode = isExplicitHttp && !query ? 'web' : resolveSiteMode(target);
      const url = resolveCanonicalUrl(target, query);
      const existingSameSite =
        !isExplicitHttp && siteMode !== 'web' && siteMode !== 'home'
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
                    ? 'New Tab'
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
      const changed = activePersonaIdRef.current !== normalized;
      activePersonaIdRef.current = normalized;
      setActivePersonaId(normalized);
      if (changed) {
        // Set context boundary so prior persona's replies don't bleed into the new persona
        personaContextFloorRef.current = messagesRef.current.length;
        setJarvisElevenLabsSpeaking(false);
        notifyLanguageSwitchIfChanged(normalized === 'gf' ? 'bn' : 'hi', true);
      }
      setSettings((s) => ({
        ...s,
        characterVisualMode: normalized === 'jarvis' ? 'classic' : 'new',
      }));
      appendLog(
        'action',
        'Personality',
        normalized === 'jarvis'
          ? 'Switched to JARVIS Mode (Hindi · ElevenLabs)'
          : 'Switched to Maya GF Mode (Bangla · Deep Real Voice)'
      );
      if (changed && liveConnectedRef.current) {
        stopLiveVoiceRef.current();
        window.setTimeout(() => {
          void startLiveVoiceRef.current(normalized);
        }, 280);
      }
      return normalized === 'jarvis'
        ? 'जार्विस मोड सक्रिय है। बताइए, क्या आदेश है?'
        : 'হুম, আমি মায়া চলে এসেছি জান... তোমাকে খুব মিস করছিলাম। কেমন আছো?';
    },
    [appendLog, notifyLanguageSwitchIfChanged]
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
            label: `Playing "${query}" on YouTube`,
            detail: 'Opening video watch page with live stereo audio in Nova Browser',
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
        appendLog('action', 'Nova Browser', `${action}: ${canonical}`);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'browser_navigate',
            label: query ? `${target}: ${query}` : `Browser (${action}): ${target}`,
            detail: canonical,
            url: canonical.startsWith('http') ? canonical : undefined,
            timestamp: now,
          },
          toolResult: { status: 'navigated_in_nova_browser', target, url: canonical, action },
        };
      }

      if (name === 'browser_control') {
        const ctrlAction = String(args.action || '').toLowerCase().trim();
        const ctrlTarget = args.target ? String(args.target).trim() : '';
        const ctrlText = args.text ? String(args.text).trim() : undefined;
        const ctrlSubmit = Boolean(args.submit);

        if (ctrlAction === 'click' || ctrlAction === 'type' || ctrlAction === 'press_key' || ctrlAction === 'read_page') {
          if (ctrlAction !== 'read_page') {
            setBrowserOpen(true);
            setBrowserWindowState((prev) => (prev === 'minimized' ? 'normal' : prev));
          }
          try {
            const resp = await fetch('/api/browser/automate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tabId: activeBrowserTabId,
                action: ctrlAction,
                target: ctrlTarget || undefined,
                text: ctrlText,
                submit: ctrlSubmit,
              }),
            });
            const data = (await resp.json()) as Record<string, unknown>;
            appendLog('action', 'Nova Browser Control', `${ctrlAction} ${ctrlTarget || ctrlText || ''}`.trim());
            return {
              action: {
                id: makeUniqueId('act'),
                type: 'browser_navigate',
                label: `Browser ${ctrlAction}${ctrlTarget ? `: ${ctrlTarget}` : ''}`,
                detail: String(data.url || data.error || data.detail || 'Executed on active Chromium tab'),
                timestamp: now,
              },
              toolResult: data,
            };
          } catch (err) {
            return {
              action: {
                id: makeUniqueId('act'),
                type: 'browser_navigate',
                label: `Browser ${ctrlAction}`,
                detail: err instanceof Error ? err.message : 'Automation failed',
                timestamp: now,
              },
              toolResult: { ok: false, error: err instanceof Error ? err.message : 'Automation failed' },
            };
          }
        }

        openBrowserUrl(ctrlTarget || 'active', ctrlText, ctrlAction);
        appendLog('action', 'Nova Browser Control', `${ctrlAction}${ctrlTarget ? ` (${ctrlTarget})` : ''}`);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'browser_navigate',
            label: `Browser: ${ctrlAction.replace(/_/g, ' ')}`,
            detail: ctrlTarget || ctrlText || 'Applied to active browser window',
            timestamp: now,
          },
          toolResult: { ok: true, status: 'browser_control_executed', action: ctrlAction, target: ctrlTarget, text: ctrlText },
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
        const rawMode = String(args.mode || '').toLowerCase();
        const targetId: PersonaId =
          rawMode === 'jarvis' || rawMode === 'jarves' ? 'jarvis' : 'gf';
        const utterance = lastUserUtteranceRef.current.trim();
        const explicitIntent = detectPersonaSwitchCommand(utterance);
        const hasSwitchHint =
          !utterance ||
          /(jarvis|jarves|jarvish|maya|gf|girlfriend|nova|mode|switch|personality|বদল|হও|যাও|আসো|দাও|आओ|बदलो|मोड|জারভিস|জার্ভিস|মায়া|মায়া|জিএফ)/i.test(
            utterance
          );
        if (targetId !== activePersonaIdRef.current && explicitIntent !== targetId && !hasSwitchHint) {
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'switch_personality',
              label: `Kept ${activePersonaIdRef.current === 'jarvis' ? 'JARVIS' : 'Maya'} Mode`,
              detail: 'Ignored unrequested persona switch',
              timestamp: now,
            },
            toolResult: {
              status: 'ignored',
              mode: activePersonaIdRef.current,
              reason: 'User did not request switching modes.',
            },
          };
        }
        const msg = switchPersonality(targetId);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'switch_personality',
            label: targetId === 'jarvis' ? 'Switched to JARVIS Mode' : 'Switched to Maya GF Mode',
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

      if (name === 'create_vault_item') {
        const rawType = String(args.itemType || 'note').toLowerCase();
        const itemType = ['file', 'note', 'folder', 'task'].includes(rawType) ? rawType : 'note';
        const rawTitle = String(args.title || args.name || args.folderName || 'Untitled').trim();
        const content = String(args.content || '').trim();
        const parentFolder = String(args.parentFolder || '').trim().toLowerCase();

        if (itemType === 'task') {
          const newTask: SubAgentTask = {
            id: makeUniqueId('task'),
            agentName: activePersona.name,
            title: rawTitle,
            prompt: content || rawTitle,
            status: 'completed',
            progress: 100,
            steps: ['Created via assistant tool'],
            deliverable: content || `Task "${rawTitle}" created.`,
            createdAt: now,
            completedAt: now,
          };
          setSubTasks((prev) => [newTask, ...prev]);
          appendLog('action', 'Tasks', `Created task "${rawTitle}"`);
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'create_file',
              label: `Created task "${rawTitle}"`,
              detail: content || 'Added to Background Worker / Tasks',
              timestamp: now,
            },
            toolResult: { status: 'created', itemType: 'task', title: rawTitle },
          };
        }

        if (itemType === 'folder') {
          const newFolder: VirtualFile = {
            id: makeUniqueId('folder'),
            name: rawTitle,
            type: 'folder',
            parentId: null,
            updatedAt: now,
          };
          setFiles((prev) => [newFolder, ...prev]);
          appendLog('action', 'Vault', `Created folder "${rawTitle}"`);
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'create_folder',
              label: `Created folder "${rawTitle}"`,
              detail: 'Saved to Local File Vault',
              timestamp: now,
            },
            toolResult: { status: 'created', itemType: 'folder', title: rawTitle },
          };
        }

        const matchedParent = parentFolder
          ? files.find(
              (f) => f.type === 'folder' && f.name.toLowerCase().includes(parentFolder)
            )
          : undefined;
        const normalizedTitle =
          itemType === 'note' && !rawTitle.includes('.') ? `${rawTitle}.txt` : rawTitle;
        const newFile: VirtualFile = {
          id: makeUniqueId('file'),
          name: normalizedTitle,
          type: 'file',
          parentId: matchedParent ? matchedParent.id : null,
          content,
          updatedAt: now,
        };
        setFiles((prev) => [newFile, ...prev]);
        appendLog('action', 'Vault', `Created ${itemType} "${normalizedTitle}"`);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'create_file',
            label: `Created ${itemType} "${normalizedTitle}"`,
            detail: matchedParent
              ? `Inside folder "${matchedParent.name}"`
              : content
                ? content.slice(0, 80)
                : 'Saved to Vault & Notes',
            timestamp: now,
          },
          toolResult: {
            status: 'created',
            itemType,
            title: normalizedTitle,
            parentFolder: matchedParent?.name || null,
          },
        };
      }

      if (name === 'delete_vault_item') {
        const rawType = String(args.itemType || 'any').toLowerCase();
        const query = String(args.query || '').trim().toLowerCase();
        const deleteAll = Boolean(args.deleteAll) || query === 'all';
        let deletedCount = 0;
        let deletedSummary = '';

        if (rawType === 'visual' || (rawType === 'any' && (query === 'visual' || query === 'diagram'))) {
          setVisualDiagram(null);
          deletedCount = 1;
          deletedSummary = 'Cleared Visual Hub diagram';
        } else if (rawType === 'chat' || (rawType === 'any' && (query === 'chat' || query === 'messages'))) {
          deletedCount = messagesRef.current.length || 1;
          setMessages([]);
          deletedSummary = 'Cleared chat conversation';
        } else if (rawType === 'browser_tab') {
          const matches = deleteAll
            ? browserTabs
            : browserTabs.filter(
                (t) =>
                  t.title.toLowerCase().includes(query) ||
                  t.url.toLowerCase().includes(query) ||
                  t.siteMode.toLowerCase().includes(query)
              );
          if (matches.length > 0) {
            const matchIds = new Set(matches.map((t) => t.id));
            const remaining = browserTabs.filter((t) => !matchIds.has(t.id));
            if (remaining.length === 0) {
              setBrowserOpen(false);
              setBrowserTabs(INITIAL_BROWSER_TABS.slice(0, 1));
              setActiveBrowserTabId(INITIAL_BROWSER_TABS[0].id);
            } else {
              setBrowserTabs(remaining);
              if (matchIds.has(activeBrowserTabId)) {
                setActiveBrowserTabId(remaining[0].id);
              }
            }
            deletedCount = matches.length;
            deletedSummary = `Closed ${matches.length} browser tab(s)`;
          }
        } else if (rawType === 'task') {
          const matches = deleteAll
            ? subTasks
            : subTasks.filter(
                (t) =>
                  t.title.toLowerCase().includes(query) ||
                  t.prompt.toLowerCase().includes(query)
              );
          if (matches.length > 0) {
            const ids = new Set(matches.map((t) => t.id));
            setSubTasks((prev) => prev.filter((t) => !ids.has(t.id)));
            deletedCount = matches.length;
            deletedSummary = `Deleted ${matches.length} task(s)`;
          }
        } else if (rawType === 'memory') {
          const matches = deleteAll
            ? memoriesRef.current
            : memoriesRef.current.filter((m) => m.content.toLowerCase().includes(query));
          if (matches.length > 0) {
            const ids = new Set(matches.map((m) => m.id));
            setMemories((prev) => prev.filter((m) => !ids.has(m.id)));
            if (authUserRef.current?.emailVerified) {
              for (const m of matches) {
                queueMemoryDelete(authUserRef.current.uid, m.id);
              }
            }
            deletedCount = matches.length;
            deletedSummary = `Deleted ${matches.length} memory item(s)`;
          }
        } else {
          // file, folder, note, or any
          const matches = files.filter((f) => {
            if (rawType === 'folder' && f.type !== 'folder') return false;
            if ((rawType === 'file' || rawType === 'note') && f.type !== 'file') return false;
            if (deleteAll) return true;
            return (
              f.name.toLowerCase().includes(query) ||
              (f.content || '').toLowerCase().includes(query)
            );
          });
          if (matches.length > 0) {
            const ids = new Set(matches.map((f) => f.id));
            setFiles((prev) =>
              prev.filter((f) => !ids.has(f.id) && !(f.parentId && ids.has(f.parentId)))
            );
            deletedCount = matches.length;
            deletedSummary = `Deleted ${matches.map((m) => m.name).slice(0, 3).join(', ')}`;
          } else if (rawType === 'any') {
            const taskMatches = subTasks.filter(
              (t) =>
                deleteAll ||
                t.title.toLowerCase().includes(query) ||
                t.prompt.toLowerCase().includes(query)
            );
            if (taskMatches.length > 0) {
              const ids = new Set(taskMatches.map((t) => t.id));
              setSubTasks((prev) => prev.filter((t) => !ids.has(t.id)));
              deletedCount = taskMatches.length;
              deletedSummary = `Deleted ${taskMatches.length} task(s)`;
            } else {
              const memMatches = memoriesRef.current.filter(
                (m) => deleteAll || m.content.toLowerCase().includes(query)
              );
              if (memMatches.length > 0) {
                const ids = new Set(memMatches.map((m) => m.id));
                setMemories((prev) => prev.filter((m) => !ids.has(m.id)));
                if (authUserRef.current?.emailVerified) {
                  for (const m of memMatches) {
                    queueMemoryDelete(authUserRef.current.uid, m.id);
                  }
                }
                deletedCount = memMatches.length;
                deletedSummary = `Deleted ${memMatches.length} memory item(s)`;
              }
            }
          }
        }

        appendLog(
          'action',
          'Delete',
          deletedCount > 0 ? deletedSummary : `No matching ${rawType} found for "${args.query || ''}"`
        );
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'delete_item',
            label: deletedCount > 0 ? deletedSummary : `Nothing matched "${args.query || rawType}"`,
            detail:
              deletedCount > 0
                ? `Removed ${deletedCount} item(s) inside app`
                : 'No matching item found',
            timestamp: now,
          },
          toolResult: {
            status: deletedCount > 0 ? 'deleted' : 'not_found',
            deletedCount,
            itemType: rawType,
          },
        };
      }

      if (name === 'manage_app_window') {
        const target = String(args.target || 'browser').toLowerCase();
        const rawAction = String(args.action || 'open').toLowerCase();
        const winAction: 'maximize' | 'minimize' | 'restore' | 'open' | 'close' = [
          'maximize',
          'minimize',
          'restore',
          'open',
          'close',
        ].includes(rawAction)
          ? (rawAction as 'maximize' | 'minimize' | 'restore' | 'open' | 'close')
          : 'open';
        const tabArg = args.tab ? String(args.tab).toLowerCase() : '';
        const nextWinState: WindowState =
          winAction === 'maximize'
            ? 'maximized'
            : winAction === 'minimize'
              ? 'minimized'
              : 'normal';

        if (target === 'all') {
          if (winAction === 'close') {
            setBrowserOpen(false);
            setStudioOpen(false);
            setActiveCircuitPanel(null);
          } else {
            setWorldPanelWindowState(nextWinState);
            setVisualHubWindowState(nextWinState);
            setTasksPanelWindowState(nextWinState);
            setChatPanelWindowState(nextWinState);
            if (browserOpen) setBrowserWindowState(nextWinState);
            if (studioOpen) setStudioWindowState(nextWinState);
            if (activeCircuitPanel) setCircuitModalWindowState(nextWinState);
          }
        } else if (target === 'browser') {
          if (winAction === 'close') {
            setBrowserOpen(false);
          } else {
            setBrowserOpen(true);
            setBrowserWindowState(nextWinState);
          }
        } else if (target === 'visual_hub') {
          setVisualHubWindowState(winAction === 'close' ? 'minimized' : nextWinState);
        } else if (target === 'chat_panel') {
          setChatPanelWindowState(winAction === 'close' ? 'minimized' : nextWinState);
          if (['chats', 'logs', 'notes', 'tasks', 'vox', 'emotions', 'mood-graph'].includes(tabArg)) {
            setChatPanelTab(tabArg as RightPanelTab);
          }
        } else if (target === 'world_panel') {
          setWorldPanelWindowState(winAction === 'close' ? 'minimized' : nextWinState);
        } else if (target === 'tasks_panel') {
          setTasksPanelWindowState(winAction === 'close' ? 'minimized' : nextWinState);
        } else if (
          target === 'memory' ||
          target === 'skills' ||
          target === 'character' ||
          target === 'setting' ||
          target === 'devices'
        ) {
          if (winAction === 'close') {
            setActiveCircuitPanel(null);
          } else {
            setActiveCircuitPanel(target as CircuitPanelId);
            setCircuitModalWindowState(nextWinState);
          }
        } else if (target === 'studio') {
          if (winAction === 'close') {
            setStudioOpen(false);
          } else {
            setStudioOpen(true);
            setStudioWindowState(nextWinState);
            const normalizedStudioTab =
              tabArg === '3d' ? 'scenes3d' : tabArg === 'arcade' ? 'game' : tabArg;
            if (['image', 'video', 'music', 'scenes3d', 'maps', 'game'].includes(normalizedStudioTab)) {
              setStudioTab(normalizedStudioTab as StudioTab);
            }
          }
        } else if (target === 'notch') {
          setNotchMode(winAction === 'open' || winAction === 'minimize');
        } else if (target === 'app') {
          if (winAction === 'maximize') {
            setNotchMode(false);
            setWorldPanelWindowState('normal');
            setVisualHubWindowState('normal');
            setTasksPanelWindowState('normal');
            setChatPanelWindowState('normal');
            try {
              if (typeof document !== 'undefined' && !document.fullscreenElement) {
                void document.documentElement.requestFullscreen?.().catch(() => {});
              }
            } catch {
              // ignore fullscreen block in iframe
            }
          } else if (winAction === 'minimize') {
            setNotchMode(true);
            if (browserOpen) setBrowserWindowState('minimized');
            if (studioOpen) setStudioWindowState('minimized');
            if (activeCircuitPanel) setCircuitModalWindowState('minimized');
          } else {
            setNotchMode(false);
            setWorldPanelWindowState('normal');
            setVisualHubWindowState('normal');
            setTasksPanelWindowState('normal');
            setChatPanelWindowState('normal');
            if (browserOpen) setBrowserWindowState('normal');
            if (studioOpen) setStudioWindowState('normal');
            if (activeCircuitPanel) setCircuitModalWindowState('normal');
            try {
              if (typeof document !== 'undefined' && document.fullscreenElement) {
                void document.exitFullscreen?.().catch(() => {});
              }
            } catch {
              // ignore
            }
          }
        }

        const labelText = `${winAction.charAt(0).toUpperCase() + winAction.slice(1)}d ${target.replace('_', ' ')}`;
        appendLog('action', 'Window', labelText);
        return {
          action: {
            id: makeUniqueId('act'),
            type: 'window_control',
            label: labelText,
            detail: `Applied ${winAction} to ${target}`,
            timestamp: now,
          },
          toolResult: { status: 'updated', target, action: winAction },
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
        if (activeSpeakerRef.current.type === 'guest') {
          appendLog(
            'info',
            'Memory Shield',
            `Blocked memory write during ${activeSpeakerRef.current.name}'s guest turn.`
          );
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'save_memory',
              label: 'Owner memory protected',
              detail: `Skipped saving during ${activeSpeakerRef.current.name}'s guest conversation`,
              timestamp: now,
            },
            toolResult: { status: 'protected_guest_mode' },
          };
        }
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
        if (activeSpeakerRef.current.type === 'guest') {
          return {
            action: {
              id: makeUniqueId('act'),
              type: 'save_memory',
              label: 'Owner memory protected',
              detail: 'Guest cannot erase owner memories',
              timestamp: now,
            },
            toolResult: { status: 'protected_guest_mode' },
          };
        }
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
      activeBrowserTabId,
      activeCircuitPanel,
      activePersona.name,
      appendLog,
      browserOpen,
      browserTabs,
      files,
      generateVisualHubDiagram,
      refreshSystemStats,
      runSubAgentTask,
      saveLearnedMemory,
      settings.homeAssistantToken,
      settings.homeAssistantUrl,
      settings.memoryPaused,
      smartEntities,
      studioOpen,
      subTasks,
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

      let turnSpeaker = activeSpeakerRef.current;
      if (autoSpeakerDetectionRef.current && text) {
        const textSpeaker = detectSpeakerFromText(
          text,
          settings.userName || 'Friend',
          turnSpeaker
        );
        if (textSpeaker.explicitlySwitched) {
          turnSpeaker = { type: textSpeaker.speakerType, name: textSpeaker.speakerName };
          updateActiveSpeaker(turnSpeaker, textSpeaker.reason);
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
          speakerType: turnSpeaker.type,
          speakerName: turnSpeaker.name,
        };
        setMessages((prev) => [...prev, userMsg]);
        if (authUserRef.current?.emailVerified && turnSpeaker.type === 'owner') {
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
          else if (directIntent.kind === 'control')
            openBrowserUrl(directIntent.target || '', undefined, directIntent.action);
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

      const spokenAt = new Date().toISOString();
      const userMsg: ChatMessage = {
        id: makeUniqueId('usr'),
        role: 'user',
        text: text || 'Look at what is on my screen/camera right now.',
        timestamp: spokenAt,
        personaId: activePersonaIdRef.current,
        speakerType: turnSpeaker.type,
        speakerName: turnSpeaker.name,
        imagePreview: includeAwarenessSnapshot || uploadedImageBase64 ? attachedImg || undefined : undefined,
      };
      lastUserUtteranceRef.current = userMsg.text;
      setMessages((prev) => [...prev, userMsg]);
      if (authUserRef.current?.emailVerified && turnSpeaker.type === 'owner') {
        void saveChatToFirestore(authUserRef.current.uid, userMsg).catch(() => {});
      }

      chatStreamAbortRef.current?.abort();
      if (chatStreamTimerRef.current !== null) {
        window.clearInterval(chatStreamTimerRef.current);
        chatStreamTimerRef.current = null;
      }
      const streamAbortController = new AbortController();
      chatStreamAbortRef.current = streamAbortController;
      const streamingMsgId = makeUniqueId('ast');
      let placeholderInserted = false;

      try {
        const stats = systemStats || (await refreshSystemStats());
        const scopedSlice = messages
          .slice(personaContextFloorRef.current)
          .filter((m) => !m.personaId || m.personaId === activePersonaIdRef.current);
        const scopedHistory = scopedSlice
          .slice(-14)
          .map((m) => ({
            role: m.role === 'user' ? 'user' : 'assistant',
            text: m.text,
            speakerName: m.speakerName || (m.speakerType === 'guest' ? 'Guest' : settings.userName || 'Friend'),
            speakerType: m.speakerType || 'owner',
            timestamp: m.timestamp,
          }));
        const ownerRecentHistory = scopedSlice
          .filter((m) => m.speakerType !== 'guest')
          .slice(-8)
          .map((m) => ({
            role: m.role === 'user' ? 'user' : 'assistant',
            text: m.text,
            timestamp: m.timestamp,
          }));
        const speakerTimeline = [...scopedSlice.filter((m) => m.role === 'user'), userMsg]
          .slice(-12)
          .map((m) => ({
            speakerName:
              m.speakerName || (m.speakerType === 'guest' ? 'Guest' : settings.userName || 'Friend'),
            speakerType: (m.speakerType || 'owner') as SpeakerType,
            timestamp: m.timestamp,
            summary: m.text.slice(0, 120),
          }));
        const activeEmotionSettings = emotionSettingsRef.current;
        const preTurnEmotion =
          activePersonaIdRef.current === 'gf'
            ? evaluateEmotionalTurn({
                prevState: emotionalStateRef.current,
                userMessage: userMsg.text,
                settings: activeEmotionSettings,
                memories: emotionalMemories,
                speakerType: turnSpeaker.type,
              })
            : emotionalStateRef.current;
        if (activePersonaIdRef.current === 'gf') {
          emotionalStateRef.current = preTurnEmotion;
          setEmotionalState(preTurnEmotion);
        }

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          signal: streamAbortController.signal,
          body: JSON.stringify({
            appName: effectiveAppName,
            message: userMsg.text,
            history: scopedHistory,
            ownerRecentHistory,
            currentSpeaker: {
              type: turnSpeaker.type,
              name: turnSpeaker.name,
              spokenAt,
            },
            speakerTimeline,
            personaId: activePersonaIdRef.current,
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
            emotionalState: activePersonaIdRef.current === 'gf' ? preTurnEmotion : null,
            emotionSettings: activeEmotionSettings,
            emotionalMemories:
              activePersonaIdRef.current === 'gf' &&
              activeEmotionSettings.emotionalMemoryEnabled &&
              turnSpeaker.type === 'owner'
                ? emotionalMemories.slice(0, 12)
                : [],
            stream: true,
          }),
        });

        let data: {
          reply: string;
          toolCalls?: Array<{ name: string; args?: Record<string, unknown> }>;
          sources?: GroundingSource[];
          audioBase64?: string;
        };

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let sseFrameBuffer = '';
          let pendingTextBuffer = '';
          let revealedText = '';
          let donePayload: typeof data | null = null;
          let streamError: string | null = null;

          const ensureStreamingPlaceholder = () => {
            if (placeholderInserted) return;
            placeholderInserted = true;
            setMessages((prev) => [
              ...prev,
              {
                id: streamingMsgId,
                role: 'assistant',
                text: '',
                timestamp: new Date().toISOString(),
                personaId: activePersonaIdRef.current,
                isStreaming: true,
              },
            ]);
          };

          ensureStreamingPlaceholder();

          const flushBufferStep = () => {
            if (!pendingTextBuffer) return;
            const targetLen =
              pendingTextBuffer.length > 96
                ? Math.ceil(pendingTextBuffer.length / 4)
                : pendingTextBuffer.length > 32
                  ? 6
                  : pendingTextBuffer.length > 10
                    ? 3
                    : 2;
            let cut = Math.min(pendingTextBuffer.length, targetLen);
            // Avoid splitting UTF-16 surrogate pairs
            if (cut > 0 && cut < pendingTextBuffer.length) {
              const code = pendingTextBuffer.charCodeAt(cut - 1);
              if (code >= 0xd800 && code <= 0xdbff) {
                cut += 1;
              }
            }
            const nextSlice = pendingTextBuffer.slice(0, cut);
            pendingTextBuffer = pendingTextBuffer.slice(cut);
            revealedText += nextSlice;
            const snapshotText = revealedText;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamingMsgId ? { ...m, text: snapshotText, isStreaming: true } : m
              )
            );
          };

          chatStreamTimerRef.current = window.setInterval(flushBufferStep, 20);

          const processSseFrame = (rawFrame: string) => {
            const lines = rawFrame.split(/\r?\n/);
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trimStart());
              }
            }
            if (dataLines.length === 0) return;
            const rawJson = dataLines.join('\n');
            try {
              const parsed = JSON.parse(rawJson) as Record<string, unknown>;
              if (eventName === 'delta' && typeof parsed.text === 'string') {
                pendingTextBuffer += parsed.text;
              } else if (eventName === 'done') {
                donePayload = parsed as unknown as typeof data;
              } else if (eventName === 'error') {
                streamError =
                  typeof parsed.error === 'string' ? parsed.error : 'Streaming chat failed';
              }
            } catch {
              // ignore malformed SSE JSON frame
            }
          };

          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              sseFrameBuffer += decoder.decode(value, { stream: true });
              const frames = sseFrameBuffer.split(/\r?\n\r?\n/);
              sseFrameBuffer = frames.pop() || '';
              for (const frame of frames) {
                if (frame.trim()) processSseFrame(frame);
              }
              if (streamError) {
                throw new Error(streamError);
              }
            }
            sseFrameBuffer += decoder.decode();
            if (sseFrameBuffer.trim()) {
              processSseFrame(sseFrameBuffer);
            }
            if (streamError) {
              throw new Error(streamError);
            }
          } finally {
            if (chatStreamTimerRef.current !== null) {
              window.clearInterval(chatStreamTimerRef.current);
              chatStreamTimerRef.current = null;
            }
          }

          if (pendingTextBuffer) {
            revealedText += pendingTextBuffer;
            pendingTextBuffer = '';
          }

          data = donePayload || {
            reply: revealedText.trim() || (activePersonaIdRef.current === 'jarvis' ? 'Ready.' : 'বলো, শুনছি।'),
            toolCalls: [],
            sources: [],
          };
        } else {
          const jsonPayload = await res.json();
          if (!res.ok) throw new Error(jsonPayload.error || 'Chat request failed');
          data = jsonPayload;
        }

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
            } else if (directIntent.kind === 'control') {
              openBrowserUrl(directIntent.target || '', undefined, directIntent.action);
              executedActions.push({
                id: makeUniqueId('act'),
                type: 'browser_navigate',
                label: `Browser: ${directIntent.action.replace(/_/g, ' ')}`,
                detail: 'Applied to active browser tab',
                timestamp: new Date().toISOString(),
              });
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

        if (activePersonaIdRef.current === 'gf') {
          const postTurnEmotion = evaluateEmotionalTurn({
            prevState: emotionalStateRef.current,
            userMessage: userMsg.text,
            assistantReply: data.reply,
            settings: emotionSettingsRef.current,
            memories: emotionalMemories,
            speakerType: turnSpeaker.type,
          });
          emotionalStateRef.current = postTurnEmotion;
          setEmotionalState(postTurnEmotion);
        }

        const assistantMsg: ChatMessage = {
          id: streamingMsgId,
          role: 'assistant',
          text: data.reply,
          timestamp: new Date().toISOString(),
          personaId: activePersonaIdRef.current,
          speakerType: turnSpeaker.type,
          speakerName: turnSpeaker.name,
          sources: data.sources || [],
          actions: executedActions,
          isStreaming: false,
        };
        setMessages((prev) =>
          placeholderInserted
            ? prev.map((m) => (m.id === streamingMsgId ? assistantMsg : m))
            : [...prev, assistantMsg]
        );
        if (authUserRef.current?.emailVerified && turnSpeaker.type === 'owner') {
          void saveChatToFirestore(authUserRef.current.uid, assistantMsg).catch(() => {});
        }

        if (settings.voiceOutputEnabled) {
          const switched = executedActions.find(
            (a) =>
              a.type === 'switch_personality' &&
              a.label.startsWith('Switched to ')
          );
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
          setIsSending(false);
          void speakText(data.reply, overrideVoice, data.audioBase64, switchedMode);
        } else {
          setCompanionState('standby');
        }
      } catch (err) {
        if (chatStreamTimerRef.current !== null) {
          window.clearInterval(chatStreamTimerRef.current);
          chatStreamTimerRef.current = null;
        }
        if (err instanceof DOMException && err.name === 'AbortError') {
          setMessages((prev) =>
            prev
              .map((m) => (m.id === streamingMsgId ? { ...m, isStreaming: false } : m))
              .filter((m) => !(m.id === streamingMsgId && !m.text.trim()))
          );
          return;
        }
        const msg = err instanceof Error ? err.message : `Unable to reach ${effectiveAppName} server.`;
        setErrorBanner(msg);
        appendLog('error', activePersona.name, msg);
        setMessages((prev) => {
          const cleaned = placeholderInserted
            ? prev.filter((m) => !(m.id === streamingMsgId && !m.text.trim()))
            : prev;
          return [
            ...cleaned.map((m) => (m.id === streamingMsgId ? { ...m, isStreaming: false } : m)),
            {
              id: makeUniqueId('err'),
              role: 'assistant',
              text: msg,
              timestamp: new Date().toISOString(),
            },
          ];
        });
        if (settings.voiceOutputEnabled) {
          setIsSending(false);
          void speakText(msg);
        } else {
          setCompanionState('standby');
        }
      } finally {
        if (chatStreamAbortRef.current === streamAbortController) {
          chatStreamAbortRef.current = null;
        }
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
    resetLiveJarvisPipeline();
    // Commit any unfinished live transcripts into permanent chat history before closing
    const remIn = normalizeLiveTranscript(liveInAccRef.current);
    const remOut = normalizeLiveTranscript(liveOutAccRef.current);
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
  }, [resetLiveJarvisPipeline]);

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
          // Acoustic voiceprint check before transcription when owner voiceprint is enrolled
          if (voicePrintRef.current && autoSpeakerDetectionRef.current) {
            let totalLen = 0;
            for (const c of chunks) totalLen += c.length;
            const merged = new Float32Array(totalLen);
            let off = 0;
            for (const c of chunks) {
              merged.set(c, off);
              off += c.length;
            }
            const resampled16k = downsampleFloat32To16k(merged, ctx.sampleRate);
            const candidatePrint = extractVoicePrintFromSamples(resampled16k);
            if (candidatePrint) {
              const match = matchVoicePrint(voicePrintRef.current, candidatePrint);
              if (!match.isOwner && match.confidence >= 56) {
                updateActiveSpeaker(
                  {
                    type: 'guest',
                    name:
                      activeSpeakerRef.current.type === 'guest'
                        ? activeSpeakerRef.current.name
                        : 'Guest',
                  },
                  `Voiceprint mismatch (${match.confidence}% other speaker)`
                );
              } else if (match.isOwner && match.confidence >= 62 && activeSpeakerRef.current.type === 'guest') {
                updateActiveSpeaker(
                  { type: 'owner', name: userNameRef.current || 'Friend' },
                  `Voiceprint matched owner (${match.confidence}%)`
                );
              }
            }
          }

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
                void speakText(
                  activePersonaIdRef.current === 'gf'
                    ? 'হ্যাঁ, বলো? আমি শুনছি।'
                    : `Yes ${settings.userName}? I am listening.`
                );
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

    const chosenId = overridePersonaId || activePersonaIdRef.current;
    const basePersona = personas.find((p) => p.id === chosenId) || activePersona;
    const customName = chosenId === 'gf' ? settings.mainAiCustomName.trim() : '';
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
      resetLiveJarvisPipeline();

      const enqueueJarvisLiveSegment = (rawSegment: string) => {
        const cleanSeg = normalizeLiveTranscript(rawSegment);
        if (!cleanSeg) return;

        const segLang = resolveSpokenLanguage(cleanSeg, 'jarvis');
        const seq = liveJarvisSessionSeqRef.current;
        const ac = new AbortController();
        liveJarvisAbortControllersRef.current.add(ac);
        liveJarvisPendingSegmentsRef.current += 1;

        const ttsStart = performance.now();
        const fetchPromise = fetch('/api/tts/jarvis', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleanSeg,
            mode: 'jarvis',
            language: segLang,
            voiceId: jarvisVoiceIdRef.current.trim() || DEFAULT_JARVIS_VOICE_ID,
          }),
          signal: ac.signal,
        })
          .then(async (res) => {
            const clientLatencyMs = Math.max(1, Math.round(performance.now() - ttsStart));
            const data = (await res.json()) as {
              audioBase64?: string;
              mimeType?: string;
              voiceLabel?: string;
              cached?: boolean;
              telemetry?: {
                event?: JarvisTtsTelemetryEvent;
                summary?: JarvisTtsTelemetrySummary;
              };
            };
            return { ok: res.ok, clientLatencyMs, data };
          })
          .catch(() => null)
          .finally(() => {
            liveJarvisAbortControllersRef.current.delete(ac);
          });

        liveJarvisPlayChainRef.current = liveJarvisPlayChainRef.current.then(async () => {
          try {
            const fetched = await fetchPromise;
            if (liveJarvisSessionSeqRef.current !== seq || wsRef.current !== ws) {
              return;
            }
            if (fetched?.data?.telemetry?.summary) {
              const telSummary = fetched.data.telemetry.summary;
              const telEvent = fetched.data.telemetry.event;
              setJarvisTelemetry((prev) => ({
                summary: telSummary,
                events: telEvent
                  ? [telEvent, ...(prev?.events || []).filter((e) => e.id !== telEvent.id)].slice(0, 25)
                  : prev?.events || [],
              }));
            }

            if (fetched?.ok && fetched.data.audioBase64) {
              const backendLatency =
                fetched.data.telemetry?.event?.latencyMs ??
                fetched.data.telemetry?.summary?.lastLatencyMs ??
                fetched.clientLatencyMs;
              notifyLanguageSwitchIfChanged(segLang, true);
              appendLog(
                'info',
                'JARVIS TTS · ElevenLabs',
                `Live ${backendLatency}ms · ${fetched.data.cached ? 'LRU Cache HIT' : 'Flash Stream'}`
              );
              setCompanionState('speaking');
              setJarvisElevenLabsSpeaking(true);
              if (speechPulseRef.current) {
                window.clearInterval(speechPulseRef.current);
              }
              speechPulseRef.current = window.setInterval(() => {
                const amp = getSharedTtsAmplitude();
                setAudioLevel(amp > 0.02 ? amp : 0.16);
              }, 55);

              await new Promise<void>((resolvePlay) => {
                let done = false;
                const finish = () => {
                  if (done) return;
                  done = true;
                  resolvePlay();
                };
                void playWavBase64(fetched.data.audioBase64!, finish, {
                  speed: settings.voiceSpeed,
                  pitch: 1.0,
                }).then((played) => {
                  if (!played) {
                    if (speechPulseRef.current) {
                      window.clearInterval(speechPulseRef.current);
                      speechPulseRef.current = null;
                    }
                    const audio = new Audio(
                      `data:${fetched.data.mimeType || 'audio/mpeg'};base64,${fetched.data.audioBase64}`
                    );
                    audio.playbackRate = Math.min(1.6, Math.max(0.65, settings.voiceSpeed || 1));
                    ttsAudioRef.current = audio;
                    audio.onended = finish;
                    audio.onerror = finish;
                    void audio.play().catch(finish);
                  }
                });
              });
            } else {
              notifyLanguageSwitchIfChanged(segLang, true);
              speakWithBrowserFallback(cleanSeg, 'jarvis');
            }
          } finally {
            liveJarvisPendingSegmentsRef.current = Math.max(
              0,
              liveJarvisPendingSegmentsRef.current - 1
            );
            if (
              liveJarvisPendingSegmentsRef.current === 0 &&
              liveJarvisSessionSeqRef.current === seq
            ) {
              if (speechPulseRef.current) {
                window.clearInterval(speechPulseRef.current);
                speechPulseRef.current = null;
              }
              setJarvisElevenLabsSpeaking(false);
              setAudioLevel(0);
              setCompanionState(
                liveConnectedRef.current ? (micMutedRef.current ? 'standby' : 'listening') : 'standby'
              );
            }
          }
        });
      };

      const commitUserTranscriptIfAny = () => {
        const cleanIn = normalizeLiveTranscript(liveInAccRef.current);
        if (!cleanIn) return;
        liveInAccRef.current = '';
        setLiveInputTranscript('');
        if (autoSpeakerDetectionRef.current) {
          const detected = detectSpeakerFromText(
            cleanIn,
            userNameRef.current || 'Friend',
            activeSpeakerRef.current
          );
          if (detected.explicitlySwitched) {
            updateActiveSpeaker(
              { type: detected.speakerType, name: detected.speakerName },
              detected.reason
            );
          }
        }
        const turnSpeaker = activeSpeakerRef.current;
        recordVoiceCommand(cleanIn, 'live');
        if (Date.now() - lastLiveBrowserToolAtRef.current > 3500) {
          const directIntent = detectDirectBrowserIntent(cleanIn);
          if (directIntent) {
            lastLiveBrowserToolAtRef.current = Date.now();
            if (directIntent.kind === 'close') setBrowserOpen(false);
            else if (directIntent.kind === 'control')
              openBrowserUrl(directIntent.target || '', undefined, directIntent.action);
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
            speakerType: turnSpeaker.type,
            speakerName: turnSpeaker.name,
          },
        ]);
      };

      ws.onopen = () => {
        if (wsRef.current !== ws || liveAttemptIdRef.current !== attemptId) {
          ws.close(1000, 'stale_attempt');
          return;
        }
        const liveScoped = messages
          .slice(personaContextFloorRef.current)
          .filter((m) => !m.personaId || m.personaId === chosenId);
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
            currentSpeaker: {
              type: activeSpeakerRef.current.type,
              name: activeSpeakerRef.current.name,
              spokenAt: new Date().toISOString(),
            },
            ownerRecentHistory: liveScoped
              .filter((m) => m.speakerType !== 'guest')
              .slice(-8)
              .map((m) => ({
                role: m.role === 'user' ? 'user' : 'assistant',
                text: String(m.text || '').slice(0, 300),
                timestamp: m.timestamp,
              })),
            speakerTimeline: liveScoped
              .filter((m) => m.role === 'user')
              .slice(-12)
              .map((m) => ({
                speakerName:
                  m.speakerName || (m.speakerType === 'guest' ? 'Guest' : settings.userName || 'Friend'),
                speakerType: (m.speakerType || 'owner') as SpeakerType,
                timestamp: m.timestamp,
                summary: String(m.text || '').slice(0, 120),
              })),
            recentHistory: liveScoped
              .slice(-8)
              .map((m) => ({
                role: m.role === 'user' ? 'user' : 'assistant',
                text: String(m.text || '').slice(0, 300),
                speakerName:
                  m.speakerName || (m.speakerType === 'guest' ? 'Guest' : settings.userName || 'Friend'),
                speakerType: (m.speakerType || 'owner') as SpeakerType,
                timestamp: m.timestamp,
              })),
            emotionalState: chosenId === 'gf' ? emotionalStateRef.current : null,
            emotionSettings: emotionSettingsRef.current,
            emotionalMemories:
              chosenId === 'gf' &&
              emotionSettingsRef.current.emotionalMemoryEnabled &&
              activeSpeakerRef.current.type === 'owner'
                ? emotionalMemories.slice(0, 12)
                : [],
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

                // Real-time continuous acoustic voiceprint check during Live Voice
                if (voicePrintRef.current && autoSpeakerDetectionRef.current && level > 0.045) {
                  liveVoiceBurstChunksRef.current.push(new Float32Array(resampled));
                  const now = Date.now();
                  let sampleCount = 0;
                  for (const chunk of liveVoiceBurstChunksRef.current) sampleCount += chunk.length;
                  if (sampleCount >= 22000 && now - liveLastVoiceCheckAtRef.current > 3500) {
                    liveLastVoiceCheckAtRef.current = now;
                    const burst = new Float32Array(sampleCount);
                    let pos = 0;
                    for (const chunk of liveVoiceBurstChunksRef.current) {
                      burst.set(chunk, pos);
                      pos += chunk.length;
                    }
                    liveVoiceBurstChunksRef.current = [];
                    const candidate = extractVoicePrintFromSamples(burst);
                    if (candidate) {
                      const match = matchVoicePrint(voicePrintRef.current, candidate);
                      if (!match.isOwner && match.confidence >= 58 && activeSpeakerRef.current.type !== 'guest') {
                        updateActiveSpeaker(
                          { type: 'guest', name: 'Guest' },
                          `Live voiceprint mismatch (${match.confidence}%)`
                        );
                      } else if (match.isOwner && match.confidence >= 65 && activeSpeakerRef.current.type === 'guest') {
                        updateActiveSpeaker(
                          { type: 'owner', name: userNameRef.current || 'Friend' },
                          `Live voiceprint matched owner (${match.confidence}%)`
                        );
                      }
                    }
                  }
                }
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
          lastUserUtteranceRef.current = normalizeLiveTranscript(liveInAccRef.current);
          setLiveInputTranscript(lastUserUtteranceRef.current);
          const hw = detectHardwareVoiceCommand(liveInAccRef.current);
          if (hw && lastHardwareTranscriptRef.current !== liveInAccRef.current.trim()) {
            lastHardwareTranscriptRef.current = liveInAccRef.current.trim();
            void applyHardwareControlRef.current(hw);
          }
          const sw = detectPersonaSwitchCommand(liveInAccRef.current);
          if (
            sw &&
            sw !== activePersonaIdRef.current &&
            lastPersonaTranscriptRef.current !== liveInAccRef.current.trim()
          ) {
            lastPersonaTranscriptRef.current = liveInAccRef.current.trim();
            switchPersonality(sw);
          }
        } else if (msg.type === 'output_transcript' && msg.text) {
          commitUserTranscriptIfAny();
          lastInteractionAtRef.current = Date.now();
          liveOutAccRef.current += msg.text;
          setLiveOutputTranscript(normalizeLiveTranscript(liveOutAccRef.current));

          if (liveElevenLabsJarvisRef.current) {
            while (true) {
              const tail = liveOutAccRef.current.slice(liveJarvisFlushedLenRef.current);
              const sentenceMatch = tail.match(/^([\s\S]{14,}?[.!?।\u0964]+)\s+/);
              if (!sentenceMatch) break;
              const sentence = sentenceMatch[1];
              liveJarvisFlushedLenRef.current += sentenceMatch[0].length;
              enqueueJarvisLiveSegment(sentence);
            }
          } else {
            const outLang = resolveSpokenLanguage(liveOutAccRef.current, chosenId);
            notifyLanguageSwitchIfChanged(outLang, true);
          }
        } else if (msg.type === 'turn_complete') {
          commitUserTranscriptIfAny();
          lastInteractionAtRef.current = Date.now();
          const finalized = normalizeLiveTranscript(liveOutAccRef.current);
          const unqueuedTail = liveOutAccRef.current
            .slice(liveJarvisFlushedLenRef.current)
            .trim();
          if (finalized) {
            const turnSpeaker = activeSpeakerRef.current;
            if (chosenId === 'gf') {
              const liveEmotion = evaluateEmotionalTurn({
                prevState: emotionalStateRef.current,
                userMessage: lastUserUtteranceRef.current,
                assistantReply: finalized,
                settings: emotionSettingsRef.current,
                memories: emotionalMemories,
                speakerType: turnSpeaker.type,
              });
              emotionalStateRef.current = liveEmotion;
              setEmotionalState(liveEmotion);
            }
            setMessages((prev) => [
              ...prev,
              {
                id: makeUniqueId('live'),
                role: 'assistant',
                text: finalized,
                timestamp: new Date().toISOString(),
                personaId: chosenId,
                speakerType: turnSpeaker.type,
                speakerName: turnSpeaker.name,
              },
            ]);
            if (liveElevenLabsJarvisRef.current) {
              if (unqueuedTail) {
                enqueueJarvisLiveSegment(unqueuedTail);
              } else if (liveJarvisPendingSegmentsRef.current === 0) {
                setCompanionState(micMutedRef.current ? 'standby' : 'listening');
              }
            }
          } else if (liveElevenLabsJarvisRef.current && liveJarvisPendingSegmentsRef.current === 0) {
            setCompanionState(micMutedRef.current ? 'standby' : 'listening');
          }
          liveOutAccRef.current = '';
          liveJarvisFlushedLenRef.current = 0;
          setLiveOutputTranscript('');
        } else if (msg.type === 'tool_call' && msg.id && msg.name) {
          if (
            msg.name === 'browser_youtube_play' ||
            msg.name === 'browser_navigate' ||
            msg.name === 'browser_control' ||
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
    settings.voiceSpeed,
    notifyLanguageSwitchIfChanged,
    resetLiveJarvisPipeline,
    speakText,
    speakWithBrowserFallback,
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
          text:
            activePersonaId === 'gf'
              ? snap
                ? `[Live Camera Check-In] Briefly and naturally react to what you see on the camera in 1 warm Bangla (বাংলা) sentence only (never English or Hindi, no repetitive greetings).`
                : `[Live Check-In] Offer 1 warm, natural check-in sentence strictly in Bangla (বাংলা) without repeating greetings or forcing a question.`
              : snap
                ? `[Live Camera Check-In] Briefly and naturally react to what you see on the camera in 1 concise sentence matching our current language (Bangla, English, or Hindi; no repetitive greetings).`
                : `[Live Check-In] Offer 1 concise check-in sentence matching our current language (Bangla, English, or Hindi) without repeating greetings.`,
        })
      );
    }, 8000);

    return () => window.clearInterval(timer);
  }, [
    activePersonaId,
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
            persona: {
              id: activePersona.id,
              name: activePersona.name,
              systemPrompt: activePersona.systemPrompt,
            },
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
    <div className="min-h-[100dvh] lg:h-screen lg:max-h-screen lg:overflow-hidden overflow-y-auto bg-[#04080D] text-[#F1F5F9] flex flex-col relative overflow-x-hidden">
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
          setWorkspaceLayout(DEFAULT_WORKSPACE_LAYOUT);
        }}
        onLockApp={() => setIsLocked(true)}
      />

      <MagneticGridOverlay guide={snapGuide} />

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

      {/* Main 3-Column Sci-Fi HUD Workspace (Magnetic Grid Snapping + Dynamic Edge Resizing) */}
      {!notchMode ? (
        (() => {
          const detachedMap = isDesktopLg ? workspaceLayout.detached : {};
          const worldDetachedRect = worldPanelWindowState !== 'maximized' ? detachedMap.world : undefined;
          const visualDetachedRect = visualHubWindowState !== 'maximized' ? detachedMap.visual : undefined;
          const tasksDetachedRect = tasksPanelWindowState !== 'maximized' ? detachedMap.tasks : undefined;
          const chatDetachedRect = chatPanelWindowState !== 'maximized' ? detachedMap.chat : undefined;

          const isWorldDetached = Boolean(worldDetachedRect);
          const isVisualDetached = Boolean(visualDetachedRect);
          const isTasksDetached = Boolean(tasksDetachedRect);
          const isChatDetached = Boolean(chatDetachedRect);
          const bothBottomDetached = isVisualDetached && isTasksDetached;

          const mainColsStyle = isDesktopLg
            ? {
                gridTemplateColumns: [
                  !isWorldDetached ? `${workspaceLayout.leftWidthPct}%` : null,
                  'minmax(0, 1fr)',
                  !isChatDetached ? `${workspaceLayout.rightWidthPct}%` : null,
                ]
                  .filter(Boolean)
                  .join(' '),
              }
            : undefined;

          const bottomRowStyle = isTabletMd
            ? {
                height: `${workspaceLayout.bottomRowHeightPct}%`,
                flexShrink: 0,
                gridTemplateColumns:
                  !isVisualDetached && !isTasksDetached
                    ? `${workspaceLayout.visualSplitPct}% minmax(0, 1fr)`
                    : 'minmax(0, 1fr)',
              }
            : undefined;

          const renderWorldPanel = (detached: boolean) => (
            <YourWorldPanel
              dailyPicks={dailyPicks}
              headlines={worldHeadlines}
              globalPulse={globalPulse}
              loadingWorld={loadingWorld || loadingPicks}
              mediaQuery={mediaQuery}
              autoLearnFromWorld={settings.autoLearnFromWorld}
              cameraAwareness={settings.cameraAwareness}
              cameraVideoRef={cameraVideoRef}
              windowState={worldPanelWindowState}
              onWindowStateChange={setWorldPanelWindowState}
              isDetached={detached}
              onDockWindow={() => dockWindow('world')}
              onHeaderPointerDown={(e) => startPanelHeaderPointerDown('world', e)}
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
              onOpenMemory={() => {
                setCircuitModalWindowState('normal');
                setActiveCircuitPanel('memory');
              }}
              onOpenMediaSkill={() => {
                setCircuitModalWindowState('normal');
                setActiveCircuitPanel('skills');
              }}
              onTalkAbout={(topic) => void sendCommand(`Tell me more about: ${topic}`)}
              onLearnItem={(id, fact) => saveLearnedMemory('note', fact, id)}
            />
          );

          const renderVisualPanel = (detached: boolean) => (
            <VisualHub
              assistantName={activePersona.name}
              diagram={visualDiagram}
              loading={loadingVisual}
              cameraAwareness={settings.cameraAwareness}
              windowState={visualHubWindowState}
              onWindowStateChange={setVisualHubWindowState}
              isDetached={detached}
              onDockWindow={() => dockWindow('visual')}
              onHeaderPointerDown={(e) => startPanelHeaderPointerDown('visual', e)}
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
          );

          const renderTasksPanel = (detached: boolean) => (
            <SubAgentsPanel
              tasks={subTasks}
              windowState={tasksPanelWindowState}
              onWindowStateChange={setTasksPanelWindowState}
              isDetached={detached}
              onDockWindow={() => dockWindow('tasks')}
              onHeaderPointerDown={(e) => startPanelHeaderPointerDown('tasks', e)}
            />
          );

          const renderChatPanel = (detached: boolean) => (
            <RightVoicePanel
              persona={activePersona}
              userName={settings.userName}
              windowState={chatPanelWindowState}
              onWindowStateChange={setChatPanelWindowState}
              isDetached={detached}
              onDockWindow={() => dockWindow('chat')}
              onHeaderPointerDown={(e) => startPanelHeaderPointerDown('chat', e)}
              activeTab={chatPanelTab}
              onTabChange={setChatPanelTab}
              emotionalState={emotionalState}
              emotionSettings={settings.emotionEngine || DEFAULT_EMOTION_ENGINE_SETTINGS}
              activeSpeaker={activeSpeaker}
              onChangeActiveSpeaker={(next) =>
                updateActiveSpeaker(next, 'Manual speaker selection')
              }
              hasVoicePrint={Boolean(settings.voicePrint)}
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
          );

          const renderTopAiStage = (compactMobile = false) => (
            <div
              className={
                compactMobile
                  ? 'shrink-0 flex flex-row items-center justify-center gap-1.5 sm:gap-1 px-0.5 py-0.5 relative z-30'
                  : 'flex-1 min-h-[190px] flex flex-row items-center justify-center gap-0 px-1 relative z-30'
              }
            >
              <CircuitMenu
                activePanel={activeCircuitPanel}
                onSelectPanel={(panel) => {
                  setCircuitModalWindowState('normal');
                  setActiveCircuitPanel(panel);
                }}
                entranceKey={hudEntranceEpoch}
              />
              <EtherealCompanion
                persona={activePersona}
                gfLabel={settings.mainAiCustomName.trim() || 'Maya'}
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
                      ? `जार्विस ऑनलाइन है, ${settings.userName}। बताइए, क्या आदेश है?`
                      : `জান, তোমাকে অনেক মিস করছিলাম... মনটা কেমন আছে তোমার এখন?`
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
          );

          const detachedRenderers: Array<{
            id: WorkspaceWindowId;
            rect: FloatingWindowRect | undefined;
            render: () => ReactNode;
          }> = [
            { id: 'world', rect: worldDetachedRect, render: () => renderWorldPanel(true) },
            { id: 'visual', rect: visualDetachedRect, render: () => renderVisualPanel(true) },
            { id: 'tasks', rect: tasksDetachedRect, render: () => renderTasksPanel(true) },
            { id: 'chat', rect: chatDetachedRect, render: () => renderChatPanel(true) },
          ];

          if (!isDesktopLg) {
            return (
              <main
                ref={mainWorkspaceRef}
                className="relative z-10 flex-1 p-2.5 flex flex-col gap-2.5"
              >
                {/* 1. AI Card Stage pinned cleanly at the top on small screens */}
                {renderTopAiStage(true)}

                {/* 2. Chat Panel directly below the AI Card */}
                <div
                  ref={dockedChatRef}
                  className={`relative flex flex-col overflow-hidden shrink-0 ${
                    chatPanelWindowState === 'minimized'
                      ? 'h-auto'
                      : 'h-[calc(100dvh-285px)] min-h-[340px] max-h-[560px]'
                  }`}
                >
                  {renderChatPanel(false)}
                </div>

                {/* 3. Visual Hub & Tasks below Chat */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div
                    ref={dockedVisualRef}
                    className={`relative flex flex-col overflow-hidden ${
                      visualHubWindowState === 'minimized' ? 'h-auto' : 'h-[320px] min-h-0'
                    }`}
                  >
                    {renderVisualPanel(false)}
                  </div>
                  <div
                    ref={dockedTasksRef}
                    className={`relative flex flex-col overflow-hidden ${
                      tasksPanelWindowState === 'minimized' ? 'h-auto' : 'h-[320px] min-h-0'
                    }`}
                  >
                    {renderTasksPanel(false)}
                  </div>
                </div>

                {/* 4. Your World at the bottom */}
                <div
                  ref={dockedWorldRef}
                  className={`relative flex flex-col overflow-hidden ${
                    worldPanelWindowState === 'minimized' ? 'h-auto' : 'h-[380px] min-h-0'
                  }`}
                >
                  {renderWorldPanel(false)}
                </div>
              </main>
            );
          }

          return (
            <>
              <main
                ref={mainWorkspaceRef}
                style={mainColsStyle}
                className="relative z-10 flex-1 min-h-0 p-2.5 grid grid-cols-1 gap-2.5 lg:overflow-hidden items-stretch"
              >
                {/* LEFT COLUMN: YOUR WORLD */}
                {!isWorldDetached && (
                  <div
                    ref={dockedWorldRef}
                    className="relative h-full min-h-0 flex flex-col order-3 lg:order-none overflow-hidden"
                  >
                    {renderWorldPanel(false)}
                    <ResizeEdgeHandle
                      direction="e"
                      title="Resize Your World panel width"
                      onStartResize={(_, e) => startDockedResize('left', e)}
                    />
                  </div>
                )}

                {/* CENTER COLUMN: Top-Pinned Compact Animation Stage + Bottom Visual Hub / Tasks */}
                <section
                  ref={centerColumnRef}
                  className="h-full min-h-0 order-1 lg:order-none flex flex-col gap-2.5 overflow-hidden"
                >
                  {/* Top Stage: 4 Circuit Nodes + Compact Ethereal Companion Frame */}
                  {renderTopAiStage(false)}

                  {/* Bottom Stage: VISUAL HUB + TASKS side-by-side */}
                  {!bothBottomDetached && (
                    <div
                      ref={centerBottomRef}
                      style={bottomRowStyle}
                      className={`grid grid-cols-1 gap-2.5 ${isTabletMd ? 'flex-none' : 'flex-1'} min-h-0 overflow-hidden`}
                    >
                      {!isVisualDetached && (
                        <div
                          ref={dockedVisualRef}
                          className="relative h-full min-h-0 flex flex-col overflow-hidden"
                        >
                          {renderVisualPanel(false)}
                          {isTabletMd && (
                            <>
                              <ResizeEdgeHandle
                                direction="n"
                                title="Resize Visual Hub height"
                                onStartResize={(_, e) => startDockedResize('bottom_height', e)}
                              />
                              {!isTasksDetached && (
                                <ResizeEdgeHandle
                                  direction="e"
                                  title="Resize Visual Hub / Tasks split"
                                  onStartResize={(_, e) => startDockedResize('visual_split', e)}
                                />
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {!isTasksDetached && (
                        <div
                          ref={dockedTasksRef}
                          className="relative h-full min-h-0 flex flex-col overflow-hidden"
                        >
                          {renderTasksPanel(false)}
                          {isTabletMd && (
                            <>
                              <ResizeEdgeHandle
                                direction="n"
                                title="Resize Tasks height"
                                onStartResize={(_, e) => startDockedResize('bottom_height', e)}
                              />
                              {!isVisualDetached && (
                                <ResizeEdgeHandle
                                  direction="w"
                                  title="Resize Tasks / Visual Hub split"
                                  onStartResize={(_, e) => startDockedResize('visual_split', e)}
                                />
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* RIGHT COLUMN: CHATS | LOGS | NOTES | TASKS + Target Switcher */}
                {!isChatDetached && (
                  <div
                    ref={dockedChatRef}
                    className="relative h-full min-h-0 flex flex-col order-2 lg:order-none overflow-hidden"
                  >
                    {renderChatPanel(false)}
                    <ResizeEdgeHandle
                      direction="w"
                      title="Resize Chat panel width"
                      onStartResize={(_, e) => startDockedResize('right', e)}
                    />
                  </div>
                )}
              </main>

              {/* Detached Floating Windows (Magnetic Grid Snap + 8-Edge/Corner Resize Handles) */}
              {detachedRenderers.map(({ id, rect, render }) =>
                rect ? (
                  <div
                    key={id}
                    onPointerDownCapture={() => bringWindowToFront(id)}
                    style={{
                      left: `${rect.x}px`,
                      top: `${rect.y}px`,
                      width: `${rect.width}px`,
                      height: `${rect.height}px`,
                      zIndex: rect.zIndex,
                    }}
                    className="fixed flex flex-col shadow-[0_24px_64px_rgba(0,0,0,0.82)] rounded-xl"
                  >
                    {render()}
                    <FloatingEdgeHandles
                      onStartResize={(dir, e) => startFloatingResize(id, dir, e)}
                    />
                  </div>
                ) : null
              )}
            </>
          );
        })()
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
      {activeCircuitPanel && circuitModalWindowState === 'minimized' && (
        <div className="fixed bottom-4 left-64 z-40 flex items-center gap-2 px-3 py-2 rounded-xl bg-[#080F17]/95 border border-cyan-400/35 shadow-[0_12px_36px_rgba(0,0,0,0.75)] backdrop-blur-md text-xs text-slate-100">
          <button
            type="button"
            onClick={() => setCircuitModalWindowState('normal')}
            className="font-mono text-[11px] text-cyan-300 hover:text-white uppercase tracking-wider"
            title="Restore Panel"
          >
            {activeCircuitPanel}
          </button>
          <button
            type="button"
            onClick={() => setCircuitModalWindowState('maximized')}
            title="Maximize Panel"
            className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setActiveCircuitPanel(null)}
            title="Close Panel"
            className="p-1 rounded hover:bg-rose-500/80 text-slate-300 hover:text-white"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {activeCircuitPanel && circuitModalWindowState !== 'minimized' && (
        <div
          className={`fixed inset-0 z-40 bg-black/75 backdrop-blur-md flex items-center justify-center ${
            circuitModalWindowState === 'maximized' ? 'p-2' : 'p-4 sm:p-6'
          }`}
          onClick={() => setActiveCircuitPanel(null)}
        >
          <div
            className={`bg-[#080F17] border border-cyan-500/25 flex flex-col shadow-2xl overflow-hidden ${
              circuitModalWindowState === 'maximized'
                ? 'w-[calc(100vw-1rem)] h-[calc(100vh-1rem)] rounded-xl'
                : 'w-full max-w-6xl max-h-[88vh] rounded-2xl'
            }`}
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
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCircuitModalWindowState('minimized')}
                  title="Minimize"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCircuitModalWindowState((w) => (w === 'maximized' ? 'normal' : 'maximized'))
                  }
                  title={circuitModalWindowState === 'maximized' ? 'Restore' : 'Maximize'}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
                >
                  {circuitModalWindowState === 'maximized' ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCircuitPanel(null)}
                  title="Close"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {activeCircuitPanel === 'memory' && (
                <MemoryView
                  appName={effectiveAppName}
                  memories={memories}
                  memoryPaused={settings.memoryPaused}
                  emotionalMemories={emotionalMemories}
                  emotionalMemoryEnabled={
                    settings.emotionEngine?.emotionalMemoryEnabled ?? true
                  }
                  onToggleEmotionalMemory={() =>
                    setSettings((s) => ({
                      ...s,
                      emotionEngine: {
                        ...normalizeEmotionEngineSettings(s.emotionEngine),
                        emotionalMemoryEnabled: !(
                          s.emotionEngine?.emotionalMemoryEnabled ?? true
                        ),
                      },
                    }))
                  }
                  onAddEmotionalMemory={(
                    kind: EmotionalMemoryKind,
                    content: string,
                    emotionTag = 'affection' as const
                  ) => {
                    const nowIso = new Date().toISOString();
                    setEmotionalMemories((prev) => [
                      {
                        id: makeUniqueId('emem'),
                        kind,
                        content,
                        emotionTag,
                        moodTag: emotionalStateRef.current.currentMood,
                        importance: 4,
                        source: 'user',
                        createdAt: nowIso,
                        updatedAt: nowIso,
                      },
                      ...prev,
                    ]);
                  }}
                  onEditEmotionalMemory={(id: string, content: string) => {
                    const nowIso = new Date().toISOString();
                    setEmotionalMemories((prev) =>
                      prev.map((m) =>
                        m.id === id ? { ...m, content, updatedAt: nowIso } : m
                      )
                    );
                  }}
                  onDeleteEmotionalMemory={(id: string) => {
                    setEmotionalMemories((prev) => prev.filter((m) => m.id !== id));
                  }}
                  onClearSessionEmotionalContext={() => {
                    setEmotionalMemories((prev) => prev.filter((m) => !m.sessionScoped));
                    const reset = createInitialEmotionalState(emotionSettingsRef.current);
                    emotionalStateRef.current = reset;
                    setEmotionalState(reset);
                  }}
                  onClearAllEmotionalMemories={() => setEmotionalMemories([])}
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
        windowMode={browserWindowState}
        onWindowModeChange={setBrowserWindowState}
        magneticSnapEnabled={workspaceLayout.magneticSnapEnabled}
        onMagneticGuideChange={setSnapGuide}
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
          onSyncEngineTab={syncEngineTabState}
          onOpenEnginePopupTab={openEnginePopupTab}
          onRequestReaderSummary={(tabId, url, siteMode, q) => void loadReaderSummary(tabId, url, siteMode, q)}
          onSearchYouTube={(q) => playYouTubeInNovaBrowser(q)}
          onSelectYouTubeVideo={(videoId, title) => {
            const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
            setBrowserTabs((prev) =>
              prev.map((t) => {
                if (t.id !== activeBrowserTabId) return t;
                const nextHistory =
                  t.history[t.historyIndex] !== watchUrl
                    ? [...t.history.slice(0, t.historyIndex + 1), watchUrl]
                    : t.history;
                return {
                  ...t,
                  url: watchUrl,
                  activeVideoId: videoId,
                  engineActive: true,
                  title: title ? `YouTube: ${title}` : t.title,
                  history: nextHistory,
                  historyIndex: nextHistory.length - 1,
                };
              })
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
        windowState={studioWindowState}
        onWindowStateChange={setStudioWindowState}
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
