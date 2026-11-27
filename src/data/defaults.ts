import {
  MemoryItem,
  NovaSettings,
  PersonaProfile,
  VirtualFile,
  WorkspaceApp,
} from '../types/stonic';
import { BRAND_CONFIG } from '../config/brand';

export const DEFAULT_PERSONAS: PersonaProfile[] = [
  {
    id: 'gf',
    name: 'Nova',
    role: 'GF Mode',
    description:
      'Warm, affectionate, attentive girlfriend-style companion. Speaks naturally in Bangla, Banglish, or English—concise and genuine without unnecessary chatter.',
    systemPrompt:
      'You are Nova in GF Mode: warm, affectionate, caring, and emotionally perceptive like a close girlfriend. Speak naturally in Bangla, Banglish, or English matching the user. Keep replies short (1-2 crisp sentences), genuine, and helpful. Never ramble, never ask unnecessary follow-up questions, and never repeat greetings like Salam/Assalamu Alaikum.',
    voiceName: 'Kore',
    voiceStyle: 'Warm, expressive female voice',
    hairStyle: 'sleek-silver',
    avatarUrl: '/src/assets/images/persona_assistant_1795526277532.jpg',
    accentColor: '#38BDF8',
  },
  {
    id: 'jarvis',
    name: 'JARVIS',
    role: 'JARVIS Mode',
    description:
      'Composed, razor-sharp tactical AI core inspired by JARVIS. Crisp, direct, efficient, and ready for instant commands.',
    systemPrompt:
      'You are running in JARVIS Mode: calm, sharp, intelligent, and ultra-efficient like an elite tactical AI system. Keep responses crisp, direct, and concise (1-2 sentences max). Execute desktop, browser, and device actions immediately without unnecessary small talk or repetitive greetings.',
    voiceName: 'Charon',
    voiceStyle: 'Composed, authoritative tactical voice',
    hairStyle: 'minimal-orbit',
    avatarUrl: '/src/assets/images/persona_mentor_1795526276958.jpg',
    accentColor: '#22D3EE',
  },
];

export const DEFAULT_APPS: WorkspaceApp[] = [
  { id: 'chrome', name: 'Google Chrome', category: 'browser', webUrl: 'https://www.google.com', isOpen: false },
  { id: 'spotify', name: 'Spotify', category: 'media', webUrl: 'https://open.spotify.com', isOpen: false },
  { id: 'youtube', name: 'YouTube', category: 'media', webUrl: 'https://www.youtube.com', isOpen: false },
  { id: 'facebook', name: 'Facebook', category: 'communication', webUrl: 'https://www.facebook.com', isOpen: false },
  { id: 'whatsapp', name: 'WhatsApp', category: 'communication', webUrl: 'https://web.whatsapp.com', isOpen: false },
  { id: 'instagram', name: 'Instagram', category: 'communication', webUrl: 'https://www.instagram.com', isOpen: false },
  { id: 'gmail', name: 'Gmail', category: 'communication', webUrl: 'https://mail.google.com', isOpen: false },
  { id: 'github', name: 'GitHub', category: 'dev', webUrl: 'https://github.com', isOpen: false },
  { id: 'vscode', name: 'VS Code', category: 'dev', webUrl: 'https://vscode.dev', isOpen: false },
  { id: 'premiere', name: 'Premiere Pro', category: 'creative', webUrl: 'https://www.adobe.com/products/premiere.html', isOpen: false },
  { id: 'photoshop', name: 'Photoshop', category: 'creative', webUrl: 'https://photoshop.adobe.com', isOpen: false },
  { id: 'obs', name: 'OBS Studio', category: 'creative', webUrl: 'https://obsproject.com', isOpen: false },
  { id: 'steam', name: 'Steam', category: 'media', webUrl: 'https://store.steampowered.com', isOpen: false },
  { id: 'terminal', name: 'Terminal', category: 'dev', webUrl: '#terminal', isOpen: false },
];

export const DEFAULT_FILES: VirtualFile[] = [
  {
    id: 'folder-projects',
    name: 'Projects',
    type: 'folder',
    parentId: null,
    updatedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: 'folder-media',
    name: 'Media & Streams',
    type: 'folder',
    parentId: null,
    updatedAt: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: 'file-brief',
    name: 'Morning_Focus_Notes.txt',
    type: 'file',
    parentId: 'folder-projects',
    content: '1. Review studio build pipeline\n2. Record demo clip in OBS\n3. Check GitHub pull requests before 4 PM',
    updatedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
  },
  {
    id: 'file-lofi',
    name: 'Work_Playlists.txt',
    type: 'file',
    parentId: 'folder-media',
    content: 'Lo-Fi Beats Radio · Deep Ambient Synth · Late Night Coding Focus',
    updatedAt: new Date(Date.now() - 3600000 * 12).toISOString(),
  },
];

export const DEFAULT_MEMORIES: MemoryItem[] = [
  {
    id: 'mem-1',
    category: 'routine',
    content: 'Prefers calm lo-fi or ambient focus music during morning deep-work sessions.',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  },
  {
    id: 'mem-2',
    category: 'preference',
    content: 'Likes warm, concise spoken answers in Bangla or English and quick workflow execution.',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: 'mem-3',
    category: 'project',
    content: 'Building and upgrading Nova AI personal assistant across desktop and mobile.',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 86400000).toISOString(),
  },
];

export const DEFAULT_SETTINGS: NovaSettings = {
  appName: BRAND_CONFIG.defaultAppName,
  showSplashOnLaunch: true,
  userName: 'Friend',
  mainAiCustomName: '',
  chatModelTier: 'fast',
  autoDelegateLargeTasks: true,
  autoLearnFromWorld: true,
  screenAwareness: false,
  cameraAwareness: false,
  proactiveSpeak: false,
  proactiveIntervalSec: 45,
  voiceOutputEnabled: true,
  voiceSpeed: 1.0,
  voicePitch: 1.0,
  speechLang: 'bn-BD',
  pttEnabled: true,
  pttMode: 'hold',
  pttKey: 'Ctrl+Space',
  continuousListening: false,
  wakeWordEnabled: false,
  wakeWord: 'Hey Nova',
  memoryPaused: false,
  faceLockEnabled: false,
  faceReferenceImage: null,
  pinCode: '123456',
  autoLockOnHide: false,
  inCallMode: false,
  characterVisualMode: 'new',
  avatarTheme: 'celestial-cyan',
  keepAwakeEnabled: false,
  homeAssistantUrl: '',
  homeAssistantToken: '',
  autoCameraWithLive: false,
  alwaysAskQuestions: false,
};
