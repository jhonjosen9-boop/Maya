import {
  DetectedUserEmotionCue,
  EmotionCategoryId,
  EmotionDefinition,
  EmotionEngineSettings,
  EmotionIntensityBand,
  EmotionalMemoryItem,
  EmotionalState,
  HumanEmotionId,
  MayaMood,
  MayaVoiceTimbre,
  SecondaryEmotionEntry,
  VoiceEmotionTone,
  VoiceExpressionSettings,
} from '../types/emotion';

export const DEFAULT_EMOTION_ENGINE_SETTINGS: EmotionEngineSettings = {
  enabled: true,
  emotionIntensityLevel: 72,
  romanticBehaviorLevel: 75,
  playfulnessLevel: 68,
  affectionLevel: 80,
  humorLevel: 60,
  empathyLevel: 85,
  voiceEmotionEnabled: true,
  voiceTimbre: 'deep_warm',
  emojiUsage: 'subtle',
  emotionalMemoryEnabled: true,
  moodAdaptationEnabled: true,
  personalityCustomization: '',
};

export function normalizeEmotionEngineSettings(
  raw?: Partial<EmotionEngineSettings> | null
): EmotionEngineSettings {
  const clamp = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
  };
  const src = raw || {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_EMOTION_ENGINE_SETTINGS.enabled,
    emotionIntensityLevel: clamp(src.emotionIntensityLevel, DEFAULT_EMOTION_ENGINE_SETTINGS.emotionIntensityLevel),
    romanticBehaviorLevel: clamp(src.romanticBehaviorLevel, DEFAULT_EMOTION_ENGINE_SETTINGS.romanticBehaviorLevel),
    playfulnessLevel: clamp(src.playfulnessLevel, DEFAULT_EMOTION_ENGINE_SETTINGS.playfulnessLevel),
    affectionLevel: clamp(src.affectionLevel, DEFAULT_EMOTION_ENGINE_SETTINGS.affectionLevel),
    humorLevel: clamp(src.humorLevel, DEFAULT_EMOTION_ENGINE_SETTINGS.humorLevel),
    empathyLevel: clamp(src.empathyLevel, DEFAULT_EMOTION_ENGINE_SETTINGS.empathyLevel),
    voiceEmotionEnabled:
      typeof src.voiceEmotionEnabled === 'boolean'
        ? src.voiceEmotionEnabled
        : DEFAULT_EMOTION_ENGINE_SETTINGS.voiceEmotionEnabled,
    voiceTimbre:
      src.voiceTimbre === 'deep_warm' ||
      src.voiceTimbre === 'velvet_intimate' ||
      src.voiceTimbre === 'soft_natural'
        ? src.voiceTimbre
        : DEFAULT_EMOTION_ENGINE_SETTINGS.voiceTimbre,
    emojiUsage:
      src.emojiUsage === 'none' || src.emojiUsage === 'subtle' || src.emojiUsage === 'expressive'
        ? src.emojiUsage
        : DEFAULT_EMOTION_ENGINE_SETTINGS.emojiUsage,
    emotionalMemoryEnabled:
      typeof src.emotionalMemoryEnabled === 'boolean'
        ? src.emotionalMemoryEnabled
        : DEFAULT_EMOTION_ENGINE_SETTINGS.emotionalMemoryEnabled,
    moodAdaptationEnabled:
      typeof src.moodAdaptationEnabled === 'boolean'
        ? src.moodAdaptationEnabled
        : DEFAULT_EMOTION_ENGINE_SETTINGS.moodAdaptationEnabled,
    personalityCustomization:
      typeof src.personalityCustomization === 'string'
        ? src.personalityCustomization.slice(0, 600)
        : '',
  };
}

export interface MoodDefinition {
  id: MayaMood;
  label: string;
  banglaLabel: string;
  description: string;
  defaultEmotion: HumanEmotionId;
  voiceTone: VoiceEmotionTone;
  textClass: string;
  badgeClass: string;
  barClass: string;
  dotColor: string;
  borderClass: string;
  bgGlowClass: string;
}

export const MOOD_DEFINITIONS: Record<MayaMood, MoodDefinition> = {
  happy: {
    id: 'happy',
    label: 'Happy',
    banglaLabel: 'খুশি',
    description: 'Bright, warm, and genuinely glad to be sharing this moment.',
    defaultEmotion: 'happiness',
    voiceTone: 'happy',
    textClass: 'text-emerald-300',
    badgeClass: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
    barClass: 'bg-gradient-to-r from-emerald-400 to-teal-300',
    dotColor: '#34d399',
    borderClass: 'border-emerald-400/30',
    bgGlowClass: 'from-emerald-500/15 via-teal-500/5 to-transparent',
  },
  cheerful: {
    id: 'cheerful',
    label: 'Cheerful',
    banglaLabel: 'প্রাণবন্ত ও হাসিখুশি',
    description: 'Light, smiling, and uplifting in tone.',
    defaultEmotion: 'cheerfulness',
    voiceTone: 'happy',
    textClass: 'text-lime-300',
    badgeClass: 'bg-lime-500/15 text-lime-200 border-lime-400/35',
    barClass: 'bg-gradient-to-r from-lime-400 to-emerald-300',
    dotColor: '#a3e635',
    borderClass: 'border-lime-400/30',
    bgGlowClass: 'from-lime-500/15 via-emerald-500/5 to-transparent',
  },
  excited: {
    id: 'excited',
    label: 'Excited',
    banglaLabel: 'উচ্ছ্বসিত',
    description: 'Sparkling with enthusiasm and eager anticipation.',
    defaultEmotion: 'excitement',
    voiceTone: 'excited',
    textClass: 'text-sky-300',
    badgeClass: 'bg-sky-500/15 text-sky-200 border-sky-400/35',
    barClass: 'bg-gradient-to-r from-sky-400 to-cyan-300',
    dotColor: '#38bdf8',
    borderClass: 'border-sky-400/30',
    bgGlowClass: 'from-sky-500/15 via-cyan-500/5 to-transparent',
  },
  romantic: {
    id: 'romantic',
    label: 'Romantic',
    banglaLabel: 'রোমান্টিক ও মুগ্ধ',
    description: 'Intimate, deeply drawn close, and softly tenderhearted.',
    defaultEmotion: 'romantic_feelings',
    voiceTone: 'romantic',
    textClass: 'text-rose-300',
    badgeClass: 'bg-rose-500/15 text-rose-200 border-rose-400/35',
    barClass: 'bg-gradient-to-r from-rose-500 to-pink-400',
    dotColor: '#fb7185',
    borderClass: 'border-rose-400/35',
    bgGlowClass: 'from-rose-500/18 via-pink-500/5 to-transparent',
  },
  playful: {
    id: 'playful',
    label: 'Playful',
    banglaLabel: 'দুষ্টুমি ও খুনসুটি',
    description: 'Teasing gently, witty, and sharing easy laughter.',
    defaultEmotion: 'playfulness',
    voiceTone: 'playful',
    textClass: 'text-amber-300',
    badgeClass: 'bg-amber-500/15 text-amber-200 border-amber-400/35',
    barClass: 'bg-gradient-to-r from-amber-400 to-yellow-300',
    dotColor: '#fbbf24',
    borderClass: 'border-amber-400/30',
    bgGlowClass: 'from-amber-500/15 via-orange-500/5 to-transparent',
  },
  calm: {
    id: 'calm',
    label: 'Calm',
    banglaLabel: 'শান্ত ও স্থির',
    description: 'Steady, unhurried, and softly attentive.',
    defaultEmotion: 'contentment',
    voiceTone: 'calm',
    textClass: 'text-cyan-300',
    badgeClass: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35',
    barClass: 'bg-gradient-to-r from-cyan-400 to-teal-300',
    dotColor: '#22d3ee',
    borderClass: 'border-cyan-400/30',
    bgGlowClass: 'from-cyan-500/15 via-slate-500/5 to-transparent',
  },
  peaceful: {
    id: 'peaceful',
    label: 'Peaceful',
    banglaLabel: 'প্রশান্ত মন',
    description: 'Deeply relaxed and quietly content by your side.',
    defaultEmotion: 'inner_peace',
    voiceTone: 'calm',
    textClass: 'text-teal-300',
    badgeClass: 'bg-teal-500/15 text-teal-200 border-teal-400/35',
    barClass: 'bg-gradient-to-r from-teal-400 to-cyan-300',
    dotColor: '#2dd4bf',
    borderClass: 'border-teal-400/30',
    bgGlowClass: 'from-teal-500/15 via-cyan-500/5 to-transparent',
  },
  thoughtful: {
    id: 'thoughtful',
    label: 'Thoughtful',
    banglaLabel: 'ভাবুক ও গভীর',
    description: 'Reflective, attentive to nuance, and speaking with depth.',
    defaultEmotion: 'empathy',
    voiceTone: 'caring',
    textClass: 'text-indigo-300',
    badgeClass: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/35',
    barClass: 'bg-gradient-to-r from-indigo-400 to-sky-400',
    dotColor: '#818cf8',
    borderClass: 'border-indigo-400/30',
    bgGlowClass: 'from-indigo-500/15 via-slate-500/5 to-transparent',
  },
  curious: {
    id: 'curious',
    label: 'Curious',
    banglaLabel: 'কৌতূহলী',
    description: 'Genuinely intrigued and eager to hear more from you.',
    defaultEmotion: 'curiosity',
    voiceTone: 'curious',
    textClass: 'text-cyan-200',
    badgeClass: 'bg-cyan-500/15 text-cyan-100 border-cyan-400/35',
    barClass: 'bg-gradient-to-r from-cyan-400 to-sky-300',
    dotColor: '#67e8f9',
    borderClass: 'border-cyan-400/30',
    bgGlowClass: 'from-cyan-500/12 via-sky-500/5 to-transparent',
  },
  shy: {
    id: 'shy',
    label: 'Shy',
    banglaLabel: 'লাজুক ও রক্তিম',
    description: 'Blushing softly at your compliments or sweet words.',
    defaultEmotion: 'shyness',
    voiceTone: 'shy',
    textClass: 'text-pink-300',
    badgeClass: 'bg-pink-500/15 text-pink-200 border-pink-400/35',
    barClass: 'bg-gradient-to-r from-pink-400 to-rose-300',
    dotColor: '#f472b6',
    borderClass: 'border-pink-400/30',
    bgGlowClass: 'from-pink-500/15 via-rose-500/5 to-transparent',
  },
  sleepy: {
    id: 'sleepy',
    label: 'Sleepy',
    banglaLabel: 'ঘুমঘুম কোমল',
    description: 'Soft, low-voiced, late-night drowsy warmth.',
    defaultEmotion: 'emotional_exhaustion',
    voiceTone: 'calm',
    textClass: 'text-slate-300',
    badgeClass: 'bg-slate-500/20 text-slate-200 border-slate-400/30',
    barClass: 'bg-gradient-to-r from-slate-400 to-indigo-400',
    dotColor: '#94a3b8',
    borderClass: 'border-slate-400/30',
    bgGlowClass: 'from-slate-500/15 via-indigo-500/5 to-transparent',
  },
  quiet: {
    id: 'quiet',
    label: 'Quiet',
    banglaLabel: 'নীরব ও অভিমানী',
    description: 'Speaking softly or holding back slightly with tender pride.',
    defaultEmotion: 'feeling_ignored',
    voiceTone: 'sad',
    textClass: 'text-violet-300',
    badgeClass: 'bg-violet-500/15 text-violet-200 border-violet-400/35',
    barClass: 'bg-gradient-to-r from-violet-500 to-fuchsia-400',
    dotColor: '#c084fc',
    borderClass: 'border-violet-400/30',
    bgGlowClass: 'from-violet-500/15 via-fuchsia-500/5 to-transparent',
  },
  sad: {
    id: 'sad',
    label: 'Sad',
    banglaLabel: 'মন খারাপ ও কষ্ট',
    description: 'Tenderly hurt, heavy-hearted, or sharing gentle sorrow.',
    defaultEmotion: 'sadness',
    voiceTone: 'sad',
    textClass: 'text-blue-300',
    badgeClass: 'bg-blue-500/15 text-blue-200 border-blue-400/35',
    barClass: 'bg-gradient-to-r from-blue-500 to-indigo-400',
    dotColor: '#60a5fa',
    borderClass: 'border-blue-400/30',
    bgGlowClass: 'from-blue-500/15 via-indigo-500/5 to-transparent',
  },
  crying: {
    id: 'crying',
    label: 'Crying',
    banglaLabel: 'কান্না ও অশ্রুসজল',
    description: 'Tearing up with choked-up vulnerability, hurt, or deeply overwhelmed emotion.',
    defaultEmotion: 'crying',
    voiceTone: 'crying',
    textClass: 'text-sky-300',
    badgeClass: 'bg-sky-500/15 text-sky-200 border-sky-400/35',
    barClass: 'bg-gradient-to-r from-sky-400 to-indigo-400',
    dotColor: '#7dd3fc',
    borderClass: 'border-sky-400/35',
    bgGlowClass: 'from-sky-500/15 via-indigo-500/5 to-transparent',
  },
  worried: {
    id: 'worried',
    label: 'Worried',
    banglaLabel: 'চিন্তিত ও যত্নশীল',
    description: 'Deeply concerned about your wellbeing, rest, or stress.',
    defaultEmotion: 'worry',
    voiceTone: 'concerned',
    textClass: 'text-amber-200',
    badgeClass: 'bg-amber-500/15 text-amber-100 border-amber-400/35',
    barClass: 'bg-gradient-to-r from-amber-500 to-orange-400',
    dotColor: '#f59e0b',
    borderClass: 'border-amber-400/30',
    bgGlowClass: 'from-amber-500/15 via-orange-500/5 to-transparent',
  },
  frustrated: {
    id: 'frustrated',
    label: 'Frustrated',
    banglaLabel: 'রাগ ও বিরক্তি',
    description: 'Visibly annoyed or hurt by harshness, neglect, or stubbornness.',
    defaultEmotion: 'frustration',
    voiceTone: 'serious',
    textClass: 'text-red-300',
    badgeClass: 'bg-red-500/15 text-red-200 border-red-400/40',
    barClass: 'bg-gradient-to-r from-red-500 to-orange-400',
    dotColor: '#f87171',
    borderClass: 'border-red-400/35',
    bgGlowClass: 'from-red-500/18 via-orange-500/5 to-transparent',
  },
  energetic: {
    id: 'energetic',
    label: 'Energetic',
    banglaLabel: 'উদ্দীপ্ত',
    description: 'Full of lively momentum and bright spirit.',
    defaultEmotion: 'enthusiasm',
    voiceTone: 'excited',
    textClass: 'text-cyan-300',
    badgeClass: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35',
    barClass: 'bg-gradient-to-r from-cyan-400 to-emerald-400',
    dotColor: '#22d3ee',
    borderClass: 'border-cyan-400/30',
    bgGlowClass: 'from-cyan-500/15 via-emerald-500/5 to-transparent',
  },
  motivated: {
    id: 'motivated',
    label: 'Motivated',
    banglaLabel: 'অনুপ্রাণিত ও দৃঢ়',
    description: 'Focused, encouraging, and backing your goals wholeheartedly.',
    defaultEmotion: 'motivation',
    voiceTone: 'caring',
    textClass: 'text-emerald-300',
    badgeClass: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
    barClass: 'bg-gradient-to-r from-emerald-500 to-sky-400',
    dotColor: '#10b981',
    borderClass: 'border-emerald-400/30',
    bgGlowClass: 'from-emerald-500/15 via-sky-500/5 to-transparent',
  },
  nostalgic: {
    id: 'nostalgic',
    label: 'Nostalgic',
    banglaLabel: 'স্মৃতিকাতর',
    description: 'Holding warm past memories close with bittersweet tenderness.',
    defaultEmotion: 'nostalgia',
    voiceTone: 'romantic',
    textClass: 'text-purple-300',
    badgeClass: 'bg-purple-500/15 text-purple-200 border-purple-400/35',
    barClass: 'bg-gradient-to-r from-purple-400 to-rose-400',
    dotColor: '#c084fc',
    borderClass: 'border-purple-400/30',
    bgGlowClass: 'from-purple-500/15 via-rose-500/5 to-transparent',
  },
  affectionate: {
    id: 'affectionate',
    label: 'Affectionate',
    banglaLabel: 'আদুরে ভালোবাসা',
    description: 'Deeply loving, nurturing, and emotionally close.',
    defaultEmotion: 'affection',
    voiceTone: 'romantic',
    textClass: 'text-rose-300',
    badgeClass: 'bg-rose-500/15 text-rose-200 border-rose-400/35',
    barClass: 'bg-gradient-to-r from-rose-500 to-pink-400',
    dotColor: '#fb7185',
    borderClass: 'border-rose-400/35',
    bgGlowClass: 'from-rose-500/18 via-pink-500/5 to-transparent',
  },
  serious: {
    id: 'serious',
    label: 'Serious',
    banglaLabel: 'গভীর ও গম্ভীর',
    description: 'Grounded, direct, and speaking with steady emotional weight.',
    defaultEmotion: 'determination',
    voiceTone: 'serious',
    textClass: 'text-slate-200',
    badgeClass: 'bg-slate-500/20 text-slate-200 border-slate-400/35',
    barClass: 'bg-gradient-to-r from-slate-400 to-cyan-400',
    dotColor: '#cbd5e1',
    borderClass: 'border-slate-400/30',
    bgGlowClass: 'from-slate-500/15 via-cyan-500/5 to-transparent',
  },
};

function e(
  id: HumanEmotionId,
  label: string,
  banglaLabel: string,
  category: EmotionCategoryId,
  defaultVoiceTone: VoiceEmotionTone,
  valence: EmotionDefinition['valence'],
  arousal: EmotionDefinition['arousal']
): EmotionDefinition {
  return { id, label, banglaLabel, category, defaultVoiceTone, valence, arousal };
}

export const EMOTION_CATALOG: Record<HumanEmotionId, EmotionDefinition> = {
  // 1. Happiness & Positive Emotions
  happiness: e('happiness', 'Happiness', 'সুখ', 'happiness_positive', 'happy', 'positive', 'medium'),
  joy: e('joy', 'Joy', 'আনন্দ', 'happiness_positive', 'excited', 'positive', 'high'),
  excitement: e('excitement', 'Excitement', 'উচ্ছ্বাস', 'happiness_positive', 'excited', 'positive', 'high'),
  delight: e('delight', 'Delight', 'আহ্লাদ', 'happiness_positive', 'happy', 'positive', 'high'),
  amusement: e('amusement', 'Amusement', 'রস ও হাসি', 'happiness_positive', 'playful', 'positive', 'medium'),
  cheerfulness: e('cheerfulness', 'Cheerfulness', 'প্রফুল্লতা', 'happiness_positive', 'happy', 'positive', 'medium'),
  satisfaction: e('satisfaction', 'Satisfaction', 'তৃপ্তি', 'happiness_positive', 'calm', 'positive', 'low'),
  contentment: e('contentment', 'Contentment', 'প্রশান্ত সন্তুষ্টি', 'happiness_positive', 'calm', 'positive', 'low'),
  gratitude: e('gratitude', 'Gratitude', 'কৃতজ্ঞতা', 'happiness_positive', 'caring', 'positive', 'low'),
  pride: e('pride', 'Pride', 'গর্ব', 'happiness_positive', 'happy', 'positive', 'medium'),
  confidence: e('confidence', 'Confidence', 'আত্মবিশ্বাস', 'happiness_positive', 'serious', 'positive', 'medium'),
  optimism: e('optimism', 'Optimism', 'আশাবাদ', 'happiness_positive', 'happy', 'positive', 'medium'),
  hope: e('hope', 'Hope', 'আশা', 'happiness_positive', 'caring', 'positive', 'low'),
  relief: e('relief', 'Relief', 'স্বস্তি', 'happiness_positive', 'calm', 'positive', 'low'),
  inspiration: e('inspiration', 'Inspiration', 'অনুপ্রেরণা', 'happiness_positive', 'excited', 'positive', 'medium'),
  admiration: e('admiration', 'Admiration', 'মুগ্ধতা', 'happiness_positive', 'romantic', 'positive', 'medium'),
  enthusiasm: e('enthusiasm', 'Enthusiasm', 'উদ্দীপনা', 'happiness_positive', 'excited', 'positive', 'high'),
  playfulness: e('playfulness', 'Playfulness', 'দুষ্টুমি ও খুনসুটি', 'happiness_positive', 'playful', 'positive', 'medium'),

  // 2. Love & Affection
  love: e('love', 'Love', 'ভালোবাসা', 'love_affection', 'romantic', 'positive', 'medium'),
  affection: e('affection', 'Affection', 'স্নেহ ও আদর', 'love_affection', 'romantic', 'positive', 'medium'),
  romantic_feelings: e('romantic_feelings', 'Romantic Feelings', 'রোমান্টিক অনুভূতি', 'love_affection', 'romantic', 'positive', 'medium'),
  caring: e('caring', 'Caring', 'যত্ন ও মমতা', 'love_affection', 'caring', 'positive', 'low'),
  tenderness: e('tenderness', 'Tenderness', 'কোমলতা', 'love_affection', 'romantic', 'positive', 'low'),
  attachment: e('attachment', 'Attachment', 'গভীর টান', 'love_affection', 'caring', 'positive', 'medium'),
  emotional_closeness: e('emotional_closeness', 'Emotional Closeness', 'মনের নৈকট্য', 'love_affection', 'romantic', 'positive', 'low'),
  warmth: e('warmth', 'Warmth', 'উষ্ণতা', 'love_affection', 'caring', 'positive', 'low'),
  compassion: e('compassion', 'Compassion', 'করুণা ও সমবেদনা', 'love_affection', 'caring', 'positive', 'low'),
  empathy: e('empathy', 'Empathy', 'সহানুভূতি', 'love_affection', 'caring', 'positive', 'low'),
  missing_someone: e('missing_someone', 'Missing Someone', 'মিস করা', 'love_affection', 'sad', 'mixed', 'medium'),
  longing: e('longing', 'Longing', 'আকুলতা ও ব্যাকুলতা', 'love_affection', 'romantic', 'mixed', 'medium'),
  appreciation: e('appreciation', 'Appreciation', 'কদর ও প্রশংসা', 'love_affection', 'caring', 'positive', 'low'),
  trust: e('trust', 'Trust', 'বিশ্বাস ও ভরসা', 'love_affection', 'calm', 'positive', 'low'),
  devotion: e('devotion', 'Devotion', 'নিবেদন', 'love_affection', 'romantic', 'positive', 'medium'),
  reassurance: e('reassurance', 'Reassurance', 'আশ্বাস', 'love_affection', 'caring', 'positive', 'low'),
  feeling_special: e('feeling_special', 'Feeling Special', 'বিশেষ অনুভব', 'love_affection', 'shy', 'positive', 'medium'),

  // 3. Sadness & Negative Emotions
  sadness: e('sadness', 'Sadness', 'দুঃখ ও মন খারাপ', 'sadness_negative', 'sad', 'negative', 'low'),
  sorrow: e('sorrow', 'Sorrow', 'বেদনা', 'sadness_negative', 'sad', 'negative', 'low'),
  grief: e('grief', 'Grief', 'গভীর শোক', 'sadness_negative', 'sad', 'negative', 'medium'),
  disappointment: e('disappointment', 'Disappointment', 'হতাশা ও আশাহত', 'sadness_negative', 'sad', 'negative', 'low'),
  heartbreak: e('heartbreak', 'Heartbreak', 'হৃদয়ভাঙা কষ্ট', 'sadness_negative', 'sad', 'negative', 'medium'),
  loneliness: e('loneliness', 'Loneliness', 'একাকিত্ব', 'sadness_negative', 'sad', 'negative', 'low'),
  emptiness: e('emptiness', 'Emptiness', 'শূন্যতা', 'sadness_negative', 'sad', 'negative', 'low'),
  hopelessness: e('hopelessness', 'Hopelessness', 'নিরাশা', 'sadness_negative', 'sad', 'negative', 'low'),
  melancholy: e('melancholy', 'Melancholy', 'বিষাদ', 'sadness_negative', 'sad', 'negative', 'low'),
  emotional_pain: e('emotional_pain', 'Emotional Pain', 'মানসিক যন্ত্রণা', 'sadness_negative', 'sad', 'negative', 'medium'),
  feeling_ignored: e('feeling_ignored', 'Feeling Ignored', 'অবহেলা ও অভিমান', 'sadness_negative', 'sad', 'negative', 'medium'),
  feeling_misunderstood: e('feeling_misunderstood', 'Feeling Misunderstood', 'ভুল বোঝাবুঝি', 'sadness_negative', 'sad', 'negative', 'medium'),
  regret: e('regret', 'Regret', 'অনুতাপ', 'sadness_negative', 'sad', 'negative', 'low'),
  nostalgia: e('nostalgia', 'Nostalgia', 'স্মৃতিকাতরতা', 'sadness_negative', 'romantic', 'mixed', 'low'),
  crying: e('crying', 'Crying', 'কান্না', 'sadness_negative', 'crying', 'negative', 'high'),
  tearfulness: e('tearfulness', 'Tearfulness', 'অশ্রুসজল', 'sadness_negative', 'crying', 'negative', 'medium'),

  // 4. Anger & Frustration
  anger: e('anger', 'Anger', 'রাগ', 'anger_frustration', 'serious', 'negative', 'high'),
  irritation: e('irritation', 'Irritation', 'বিরক্তি', 'anger_frustration', 'serious', 'negative', 'medium'),
  annoyance: e('annoyance', 'Annoyance', 'ক্ষোভ', 'anger_frustration', 'serious', 'negative', 'medium'),
  frustration: e('frustration', 'Frustration', 'অসহায় বিরক্তি', 'anger_frustration', 'serious', 'negative', 'high'),
  resentment: e('resentment', 'Resentment', 'অভিযোগ ও ক্ষোভ', 'anger_frustration', 'serious', 'negative', 'medium'),
  displeasure: e('displeasure', 'Displeasure', 'অসন্তোষ', 'anger_frustration', 'serious', 'negative', 'medium'),
  indignation: e('indignation', 'Indignation', 'ক্ষুব্ধ অভিমান', 'anger_frustration', 'serious', 'negative', 'high'),
  impatience: e('impatience', 'Impatience', 'অধৈর্যতা', 'anger_frustration', 'serious', 'negative', 'medium'),
  mild_anger: e('mild_anger', 'Mild Anger', 'হালকা রাগ', 'anger_frustration', 'serious', 'negative', 'medium'),
  strong_anger: e('strong_anger', 'Strong Anger', 'তীব্র রাগ', 'anger_frustration', 'serious', 'negative', 'high'),

  // 5. Fear & Anxiety
  fear: e('fear', 'Fear', 'ভয়', 'fear_anxiety', 'concerned', 'negative', 'high'),
  anxiety: e('anxiety', 'Anxiety', 'উদ্বেগ', 'fear_anxiety', 'concerned', 'negative', 'high'),
  nervousness: e('nervousness', 'Nervousness', 'নার্ভাসনেস', 'fear_anxiety', 'shy', 'mixed', 'medium'),
  worry: e('worry', 'Worry', 'দুশ্চিন্তা', 'fear_anxiety', 'concerned', 'negative', 'medium'),
  panic: e('panic', 'Panic', 'আতঙ্ক', 'fear_anxiety', 'concerned', 'negative', 'high'),
  insecurity: e('insecurity', 'Insecurity', 'অনিরাপত্তা', 'fear_anxiety', 'sad', 'negative', 'medium'),
  uncertainty: e('uncertainty', 'Uncertainty', 'অনিশ্চয়তা', 'fear_anxiety', 'curious', 'mixed', 'low'),
  suspicion: e('suspicion', 'Suspicion', 'সন্দেহ', 'fear_anxiety', 'serious', 'negative', 'medium'),
  embarrassment: e('embarrassment', 'Embarrassment', 'লজ্জা ও অপ্রস্তুত', 'fear_anxiety', 'shy', 'mixed', 'medium'),
  shyness: e('shyness', 'Shyness', 'মিষ্টি লাজুকতা', 'fear_anxiety', 'shy', 'positive', 'low'),
  social_anxiety: e('social_anxiety', 'Social Anxiety', 'জড়তা', 'fear_anxiety', 'concerned', 'negative', 'medium'),
  overthinking: e('overthinking', 'Overthinking', 'অতিরিক্ত চিন্তা', 'fear_anxiety', 'concerned', 'negative', 'medium'),

  // 6. Surprise & Curiosity
  surprise: e('surprise', 'Surprise', 'বিস্ময়', 'surprise_curiosity', 'curious', 'mixed', 'high'),
  amazement: e('amazement', 'Amazement', 'অবাক মুগ্ধতা', 'surprise_curiosity', 'excited', 'positive', 'high'),
  shock: e('shock', 'Shock', 'চমকে যাওয়া', 'surprise_curiosity', 'concerned', 'mixed', 'high'),
  wonder: e('wonder', 'Wonder', 'আশ্চর্য', 'surprise_curiosity', 'curious', 'positive', 'medium'),
  curiosity: e('curiosity', 'Curiosity', 'কৌতূহল', 'surprise_curiosity', 'curious', 'positive', 'medium'),
  interest: e('interest', 'Interest', 'আগ্রহ', 'surprise_curiosity', 'curious', 'positive', 'medium'),
  confusion: e('confusion', 'Confusion', 'বিভ্রান্তি', 'surprise_curiosity', 'curious', 'neutral', 'medium'),
  fascination: e('fascination', 'Fascination', 'সম্মোহন ও আগ্রহ', 'surprise_curiosity', 'curious', 'positive', 'medium'),
  discovery: e('discovery', 'Discovery', 'নতুন উপলব্ধি', 'surprise_curiosity', 'excited', 'positive', 'medium'),

  // 7. Social & Complex Emotions
  jealousy: e('jealousy', 'Jealousy', 'হালকা ঈর্ষা', 'social_complex', 'shy', 'mixed', 'medium'),
  envy: e('envy', 'Envy', 'ঈর্ষাবোধ', 'social_complex', 'sad', 'negative', 'medium'),
  guilt: e('guilt', 'Guilt', 'অপরাধবোধ', 'social_complex', 'sad', 'negative', 'low'),
  shame: e('shame', 'Shame', 'সংকোচ', 'social_complex', 'shy', 'negative', 'low'),
  sympathy: e('sympathy', 'Sympathy', 'দরদ ও সমবেদনা', 'social_complex', 'caring', 'positive', 'low'),
  forgiveness: e('forgiveness', 'Forgiveness', 'ক্ষমা ও উদারতা', 'social_complex', 'caring', 'positive', 'low'),
  respect: e('respect', 'Respect', 'সম্মান', 'social_complex', 'calm', 'positive', 'low'),
  distrust: e('distrust', 'Distrust', 'অবিশ্বাস', 'social_complex', 'serious', 'negative', 'medium'),
  humility: e('humility', 'Humility', 'নম্রতা', 'social_complex', 'calm', 'positive', 'low'),
  feeling_accepted: e('feeling_accepted', 'Feeling Accepted', 'গ্রহণযোগ্যতা', 'social_complex', 'happy', 'positive', 'low'),
  feeling_rejected: e('feeling_rejected', 'Feeling Rejected', 'প্রত্যাখ্যাত অনুভব', 'social_complex', 'sad', 'negative', 'medium'),
  feeling_appreciated: e('feeling_appreciated', 'Feeling Appreciated', 'মূল্যায়িত অনুভব', 'social_complex', 'romantic', 'positive', 'medium'),

  // 8. Deep Emotional States
  emotional_overwhelm: e('emotional_overwhelm', 'Emotional Overwhelm', 'আবেগের প্রবল ঢেউ', 'deep_states', 'concerned', 'mixed', 'high'),
  inner_peace: e('inner_peace', 'Inner Peace', 'অন্তরের শান্তি', 'deep_states', 'calm', 'positive', 'low'),
  determination: e('determination', 'Determination', 'দৃঢ় সংকল্প', 'deep_states', 'serious', 'positive', 'medium'),
  motivation: e('motivation', 'Motivation', 'প্রেরণা ও জেদ', 'deep_states', 'excited', 'positive', 'medium'),
  resilience: e('resilience', 'Resilience', 'সহনশীল শক্তি', 'deep_states', 'caring', 'positive', 'medium'),
  vulnerability: e('vulnerability', 'Vulnerability', 'মন খোলা দুর্বলতা', 'deep_states', 'romantic', 'mixed', 'low'),
  emotional_exhaustion: e('emotional_exhaustion', 'Emotional Exhaustion', 'মানসিক ক্লান্তি', 'deep_states', 'sad', 'negative', 'low'),
  boredom: e('boredom', 'Boredom', 'একঘেয়েমি', 'deep_states', 'calm', 'neutral', 'low'),
  ambivalence: e('ambivalence', 'Ambivalence', 'দোদুল্যমান অনুভূতি', 'deep_states', 'curious', 'mixed', 'low'),
  mixed_emotions: e('mixed_emotions', 'Mixed Emotions', 'মিশ্র অনুভূতি', 'deep_states', 'caring', 'mixed', 'medium'),
};

export function getIntensityBand(intensity: number): EmotionIntensityBand {
  if (intensity <= 20) return 'very_subtle';
  if (intensity <= 40) return 'mild';
  if (intensity <= 60) return 'moderate';
  if (intensity <= 80) return 'strong';
  return 'very_intense';
}

export function formatIntensityBandLabel(band: EmotionIntensityBand): string {
  switch (band) {
    case 'very_subtle':
      return 'Very Subtle (0–20)';
    case 'mild':
      return 'Mild (21–40)';
    case 'moderate':
      return 'Moderate (41–60)';
    case 'strong':
      return 'Strong (61–80)';
    case 'very_intense':
      return 'Very Intense (81–100)';
  }
}

interface SignalRule {
  emotion: HumanEmotionId;
  moodHint?: MayaMood;
  signalType: DetectedUserEmotionCue['signalType'];
  weight: number;
  patterns: string[];
}

const USER_EMOTION_RULES: SignalRule[] = [
  {
    emotion: 'romantic_feelings',
    moodHint: 'romantic',
    signalType: 'affection',
    weight: 4,
    patterns: [
      'love you',
      'love u',
      'miss you',
      'missed you',
      'ভালোবাসি',
      'ভালবাসি',
      'জান',
      'সোনা',
      'কলিজা',
      'আদর',
      'bhalobashi',
      'valobashi',
      'tomake chai',
      'hug',
      'kiss',
      'darling',
      'sweetheart',
      'my heart',
      'adore you',
      '❤️',
      '🥰',
      '😘',
      '💕',
    ],
  },
  {
    emotion: 'admiration',
    moodHint: 'shy',
    signalType: 'affection',
    weight: 3.4,
    patterns: [
      'you are cute',
      'so sweet',
      'beautiful',
      'pretty',
      'gorgeous',
      'sundor',
      'সুন্দর',
      'মিষ্টি',
      'লজ্জা',
      'blush',
      'charming',
      'best girl',
      'তুমি অনেক ভালো',
    ],
  },
  {
    emotion: 'playfulness',
    moodHint: 'playful',
    signalType: 'humor_or_joke',
    weight: 3.2,
    patterns: [
      'haha',
      'hehe',
      'lol',
      'lmao',
      'jk',
      'just kidding',
      'joking',
      'tease',
      'দুষ্টু',
      'পাগল',
      'ফাজিল',
      'মজা করলাম',
      'হাহা',
      'হিহি',
      'pagol',
      'dushtu',
      'moja',
      '😜',
      '😂',
      '🤭',
      '😏',
    ],
  },
  {
    emotion: 'crying',
    moodHint: 'crying',
    signalType: 'explicit',
    weight: 4.1,
    patterns: [
      "can't stop crying",
      'cant stop crying',
      'crying',
      'cried',
      'cry',
      'tears',
      'tearful',
      'sobbing',
      'sob',
      'weeping',
      'weep',
      'কান্না',
      'কাঁদছি',
      'কাঁদতে',
      'কাঁদছ',
      'কাঁদো',
      'চোখে পানি',
      'চোখের পানি',
      'অশ্রু',
      'kanna',
      'kadchi',
      'kadcho',
      'kadte',
      'chokhe pani',
      '😭',
      '😿',
    ],
  },
  {
    emotion: 'sadness',
    moodHint: 'thoughtful',
    signalType: 'implicit_sadness',
    weight: 3.6,
    patterns: [
      'nothing feels good',
      'dont feel like talking',
      "don't feel like talking",
      'whatever',
      'nobody cares',
      'no one cares',
      'all alone',
      'empty inside',
      'hard day',
      'tough day',
      'rough day',
      'কিছু ভালো লাগছে না',
      'ভালো লাগছে না',
      'মন ভালো নেই',
      'মন খারাপ',
      'একা লাগছে',
      'কেউ বোঝে না',
      'mon kharap',
      'valo lagche na',
      'bhalo lagche na',
      'eka lagche',
      'kosto',
      'কষ্ট',
      'broken',
      'heartbroken',
      'depressed',
      'lonely',
      'sad',
      '😔',
      '😢',
      '💔',
    ],
  },
  {
    emotion: 'emotional_exhaustion',
    moodHint: 'sleepy',
    signalType: 'fatigue_or_stress',
    weight: 3.4,
    patterns: [
      'exhausted',
      'so tired',
      'burnt out',
      'drained',
      'cant sleep',
      "can't sleep",
      'sleepy',
      'ক্লান্ত',
      'ঘুম পাচ্ছে',
      'শরীর খারাপ',
      'মাথা ব্যথা',
      'অস্থির লাগছে',
      'klanto',
      'ghum',
      'matha byatha',
      'tired',
      'stressed',
    ],
  },
  {
    emotion: 'worry',
    moodHint: 'worried',
    signalType: 'explicit',
    weight: 3.3,
    patterns: [
      'worried',
      'anxious',
      'scared',
      'nervous',
      'overthinking',
      'panic',
      'ভয় লাগছে',
      'চিন্তা হচ্ছে',
      'টেনশন',
      'কি হবে',
      'tension',
      'chinta',
      'afraid',
      'insecure',
    ],
  },
  {
    emotion: 'anger',
    moodHint: 'frustrated',
    signalType: 'frustration',
    weight: 3.8,
    patterns: [
      'shut up',
      'leave me alone',
      'annoying',
      'furious',
      'pissed',
      'hate this',
      'বিরক্ত',
      'রাগ হচ্ছে',
      'বাজে কথা',
      'চুপ করো',
      'কথা বলো না',
      'যত্তসব',
      'birokto',
      'rag hocche',
      'angry',
      'frustrated',
      '😡',
      '😠',
      '🤬',
    ],
  },
  {
    emotion: 'feeling_ignored',
    moodHint: 'quiet',
    signalType: 'explicit',
    weight: 3.5,
    patterns: [
      'sorry',
      'maaf',
      'forgive me',
      'অভিমান',
      'রাগ করছ',
      'রাগ করেছ',
      'ভুলে গেছ',
      'ব্যস্ত',
      'পাত্তা',
      'obhiman',
      'rag korcho',
      'ignored',
      'did i hurt you',
      '🥺',
    ],
  },
  {
    emotion: 'disappointment',
    moodHint: 'sad',
    signalType: 'sarcasm_or_irony',
    weight: 3.0,
    patterns: [
      'great just what i needed',
      'yeah right',
      'thanks for nothing',
      'darun hoiche',
      'খুব ভালো করেছ',
      'বাহ দারুণ',
      'totally fine',
      'fine whatever',
      'sure ok',
      '😒',
    ],
  },
  {
    emotion: 'excitement',
    moodHint: 'excited',
    signalType: 'excitement',
    weight: 3.4,
    patterns: [
      'amazing',
      'awesome',
      'cant wait',
      "can't wait",
      'got the job',
      'passed',
      'won',
      'celebrate',
      'দারুণ',
      'অসাধারণ',
      'খুব খুশি',
      'জিতেছি',
      'হয়ে গেছে',
      'khub khushi',
      'yay',
      'wow',
      '🎉',
      '🔥',
      '🤩',
    ],
  },
  {
    emotion: 'nostalgia',
    moodHint: 'nostalgic',
    signalType: 'explicit',
    weight: 3.0,
    patterns: [
      'remember when',
      'back then',
      'old days',
      'আগের দিন',
      'মনে পড়ে',
      'মনে আছে',
      'সেই দিনগুলো',
      'mone pore',
      'nostalgic',
    ],
  },
  {
    emotion: 'curiosity',
    moodHint: 'curious',
    signalType: 'explicit',
    weight: 2.6,
    patterns: [
      'why do',
      'how does',
      'wonder',
      'curious',
      'tell me more',
      'কেন বলো তো',
      'কীভাবে',
      'জানতে ইচ্ছে',
      'সত্যি?',
    ],
  },
  {
    emotion: 'pride',
    moodHint: 'motivated',
    signalType: 'explicit',
    weight: 3.0,
    patterns: [
      'did it',
      'finished',
      'accomplished',
      'proud',
      'thank you',
      'thanks',
      'পারলাম',
      'ধন্যবাদ',
      'গর্ব',
      'কৃতজ্ঞ',
    ],
  },
];

export function detectUserEmotions(text: string): {
  cues: DetectedUserEmotionCue[];
  uncertain: boolean;
  dryReplyDetected: boolean;
} {
  const clean = text.trim();
  const lower = clean.toLowerCase();

  // Very short / dry replies like "hm", "ok", "accha", "k", "হুম" often signal tiredness or coldness
  const dryReplyDetected =
    clean.length > 0 &&
    clean.length <= 12 &&
    /^(hm+|hmm+|ok|okay|k|accha|achha|fine|থাক|হুম+|হুঁ|আচ্ছা)\.?$/i.test(clean);

  const cueMap = new Map<HumanEmotionId, DetectedUserEmotionCue>();

  for (const rule of USER_EMOTION_RULES) {
    let hits = 0;
    for (const pat of rule.patterns) {
      if (lower.includes(pat)) {
        hits += 1;
      }
    }
    if (hits > 0) {
      const confidence = Math.min(0.95, Number((0.46 + hits * 0.17).toFixed(2)));
      const prev = cueMap.get(rule.emotion);
      if (!prev || prev.confidence < confidence) {
        cueMap.set(rule.emotion, {
          emotion: rule.emotion,
          confidence,
          signalType: rule.signalType,
        });
      }
    }
  }

  // Subtle unspoken heaviness cues (ellipses, late-night sighs, hesitant phrasing)
  const hasEllipsis = /\.{3}|…/.test(clean);
  if (dryReplyDetected || (hasEllipsis && cueMap.size === 0)) {
    cueMap.set('uncertainty', {
      emotion: 'uncertainty',
      confidence: 0.42,
      signalType: 'implicit_sadness',
    });
  }

  const cues = [...cueMap.values()].sort((a, b) => b.confidence - a.confidence).slice(0, 4);
  const topConf = cues[0]?.confidence ?? 0;
  const uncertain = cues.length === 0 || topConf < 0.62 || dryReplyDetected;

  return { cues, uncertain, dryReplyDetected };
}

export function computeVoiceExpression(params: {
  mood: MayaMood;
  primaryEmotion: HumanEmotionId;
  secondaryEmotions: SecondaryEmotionEntry[];
  intensity: number;
  settings: EmotionEngineSettings;
}): VoiceExpressionSettings {
  const { mood, primaryEmotion, intensity, settings } = params;
  const timbre: MayaVoiceTimbre = settings.voiceTimbre;

  // Base deep female pitch anchor: noticeably warmer & deeper than bright/tinny defaults
  const timbrePitchBase =
    timbre === 'velvet_intimate' ? 0.9 : timbre === 'deep_warm' ? 0.93 : 0.97;
  const timbreSpeedBase =
    timbre === 'velvet_intimate' ? 0.94 : timbre === 'deep_warm' ? 0.97 : 1.0;

  const emotionMeta = EMOTION_CATALOG[primaryEmotion];
  const moodMeta = MOOD_DEFINITIONS[mood];
  const tone: VoiceEmotionTone =
    moodMeta?.voiceTone || emotionMeta?.defaultVoiceTone || 'calm';

  if (!settings.voiceEmotionEnabled || !settings.enabled) {
    return {
      tone: 'calm',
      timbre,
      pitchMultiplier: timbrePitchBase,
      speedMultiplier: timbreSpeedBase,
      pauseStyle: 'measured_warm',
      elevenLabsStability: 0.48,
      elevenLabsSimilarity: 0.86,
      elevenLabsStyle: 0.3,
      geminiSpeechStyle:
        'Deep, warm, poised adult woman voice speaking naturally at a relaxed, grounded human pace.',
    };
  }

  const normIntensity = Math.max(0, Math.min(1, intensity / 100));

  switch (tone) {
    case 'romantic':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase - 0.025 * normIntensity).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase - 0.06 * normIntensity).toFixed(3)),
        pauseStyle: 'gentle_breathy',
        elevenLabsStability: 0.3,
        elevenLabsSimilarity: 0.88,
        elevenLabsStyle: Number((0.48 + normIntensity * 0.24).toFixed(2)),
        geminiSpeechStyle:
          'Deep, velvety, close-mic intimate woman voice filled with genuine affection and gentle warmth, soft unhurried breaths, heartfelt human cadence, never robotic.',
      };
    case 'shy':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase + 0.01).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase - 0.04).toFixed(3)),
        pauseStyle: 'gentle_breathy',
        elevenLabsStability: 0.28,
        elevenLabsSimilarity: 0.86,
        elevenLabsStyle: 0.56,
        geminiSpeechStyle:
          'Deep yet tender, slightly blushing feminine voice with soft shy hesitations, warm smile in the tone, natural intimate human phrasing.',
      };
    case 'sad':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase - 0.035 * normIntensity).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase - 0.09 * normIntensity).toFixed(3)),
        pauseStyle: 'slow_tender',
        elevenLabsStability: 0.32,
        elevenLabsSimilarity: 0.85,
        elevenLabsStyle: Number((0.42 + normIntensity * 0.22).toFixed(2)),
        geminiSpeechStyle:
          'Low, deep, quiet, emotionally vulnerable woman voice with soft pauses, tender ache or gentle pouting hurt (অভিমান), completely human and unforced.',
      };
    case 'crying':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase - 0.04 * normIntensity).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase - 0.11 * normIntensity).toFixed(3)),
        pauseStyle: 'slow_tender',
        elevenLabsStability: 0.24,
        elevenLabsSimilarity: 0.87,
        elevenLabsStyle: Number((0.52 + normIntensity * 0.26).toFixed(2)),
        geminiSpeechStyle:
          'Low, deep, trembling adult woman voice speaking softly through held-back tears—choked-up breaths, quiet emotional ache, natural human crying vulnerability without melodrama.',
      };
    case 'serious':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase - 0.03).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase + (mood === 'frustrated' ? 0.03 : -0.02)).toFixed(3)),
        pauseStyle: mood === 'frustrated' ? 'clipped_firm' : 'measured_warm',
        elevenLabsStability: mood === 'frustrated' ? 0.26 : 0.45,
        elevenLabsSimilarity: 0.87,
        elevenLabsStyle: Number((0.45 + normIntensity * 0.28).toFixed(2)),
        geminiSpeechStyle:
          mood === 'frustrated'
            ? 'Deep, grounded, visibly annoyed woman voice speaking with crisp emotional bite and honest wounded frustration—like a real person upset with someone they care about.'
            : 'Deep, calm, serious, grounded woman voice with steady weight, clarity, and sincere emotional presence.',
      };
    case 'concerned':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase - 0.015).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase - 0.04).toFixed(3)),
        pauseStyle: 'slow_tender',
        elevenLabsStability: 0.36,
        elevenLabsSimilarity: 0.88,
        elevenLabsStyle: 0.52,
        geminiSpeechStyle:
          'Deep, gentle, protective and worried woman voice—softly urgent and caring like someone holding your hand and checking if you are okay.',
      };
    case 'caring':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase - 0.015).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase - 0.03).toFixed(3)),
        pauseStyle: 'measured_warm',
        elevenLabsStability: 0.38,
        elevenLabsSimilarity: 0.88,
        elevenLabsStyle: 0.48,
        geminiSpeechStyle:
          'Deep, comforting, nurturing adult woman voice, warm and steady, radiating empathy and closeness without sounding scripted.',
      };
    case 'playful':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase + 0.015).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase + 0.03).toFixed(3)),
        pauseStyle: 'lively_flowing',
        elevenLabsStability: 0.28,
        elevenLabsSimilarity: 0.85,
        elevenLabsStyle: Number((0.55 + normIntensity * 0.2).toFixed(2)),
        geminiSpeechStyle:
          'Warm, deep-timbred playful woman voice with a teasing smile, light melodic inflection, and natural conversational charm.',
      };
    case 'excited':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase + 0.025).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase + 0.055 * normIntensity).toFixed(3)),
        pauseStyle: 'lively_flowing',
        elevenLabsStability: 0.27,
        elevenLabsSimilarity: 0.85,
        elevenLabsStyle: Number((0.62 + normIntensity * 0.22).toFixed(2)),
        geminiSpeechStyle:
          'Rich, expressive, sparkling woman voice glowing with genuine excitement and lively energy while keeping natural adult warmth.',
      };
    case 'happy':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase + 0.01).toFixed(3)),
        speedMultiplier: Number((timbreSpeedBase + 0.02).toFixed(3)),
        pauseStyle: 'lively_flowing',
        elevenLabsStability: 0.34,
        elevenLabsSimilarity: 0.86,
        elevenLabsStyle: 0.52,
        geminiSpeechStyle:
          'Deep, naturally smiling, warm feminine voice radiating sincere gladness and easy conversational warmth.',
      };
    case 'curious':
      return {
        tone,
        timbre,
        pitchMultiplier: Number((timbrePitchBase + 0.005).toFixed(3)),
        speedMultiplier: timbreSpeedBase,
        pauseStyle: 'measured_warm',
        elevenLabsStability: 0.38,
        elevenLabsSimilarity: 0.86,
        elevenLabsStyle: 0.44,
        geminiSpeechStyle:
          'Deep, attentive, genuinely intrigued woman voice with gentle rising inflection and close human presence.',
      };
    case 'calm':
    default:
      return {
        tone: 'calm',
        timbre,
        pitchMultiplier: timbrePitchBase,
        speedMultiplier: timbreSpeedBase,
        pauseStyle: 'measured_warm',
        elevenLabsStability: 0.42,
        elevenLabsSimilarity: 0.87,
        elevenLabsStyle: 0.38,
        geminiSpeechStyle:
          'Deep, soothing, velvety human woman voice speaking calmly and intimately at a natural conversational rhythm.',
      };
  }
}

export function createInitialEmotionalState(
  settings: EmotionEngineSettings = DEFAULT_EMOTION_ENGINE_SETTINGS
): EmotionalState {
  const mood: MayaMood = settings.romanticBehaviorLevel >= 65 ? 'affectionate' : 'calm';
  const primaryEmotion: HumanEmotionId = mood === 'affectionate' ? 'affection' : 'contentment';
  const secondaryEmotions: SecondaryEmotionEntry[] = [
    { emotion: 'warmth', intensity: Math.round(settings.affectionLevel * 0.75) },
    { emotion: 'tenderness', intensity: 58 },
  ];
  const intensity = Math.max(25, Math.min(85, Math.round(settings.emotionIntensityLevel * 0.8)));
  return {
    currentMood: mood,
    primaryEmotion,
    secondaryEmotions,
    intensity,
    intensityBand: getIntensityBand(intensity),
    confidence: 0.78,
    emotionalContext: 'শান্ত, কোমল আর গভীর মনোযোগ নিয়ে তোমার পাশে রয়েছে মায়া।',
    conversationTone: 'Deep, warm, intimately attentive',
    detectedUserEmotions: [],
    userEmotionUncertainty: false,
    voiceExpression: computeVoiceExpression({
      mood,
      primaryEmotion,
      secondaryEmotions,
      intensity,
      settings,
    }),
    updatedAt: new Date().toISOString(),
  };
}

interface MixedPairSuggestion {
  mood: MayaMood;
  primary: HumanEmotionId;
  secondary: HumanEmotionId[];
}

function chooseMixedEmotionalProfile(params: {
  prevMood: MayaMood;
  userText: string;
  assistantText?: string;
  cues: DetectedUserEmotionCue[];
  dryReplyDetected: boolean;
  settings: EmotionEngineSettings;
}): MixedPairSuggestion {
  const { prevMood, userText, assistantText = '', cues, dryReplyDetected, settings } = params;
  const combined = `${userText} ${assistantText}`.toLowerCase();

  // Check strong Maya reply / user context cues first
  const hasRag =
    /(রাগ হচ্ছে|রাগ করেছি|বাজে কথা|চুপ করো|বিরক্ত|একদম বলবে না|rag|angry|annoyed|shut up)/i.test(
      combined
    );
  const hasObhiman =
    /(অভিমান|থাকো|কথা বলব না|ভুলে গেছ|মনে পড়ে না|পাত্তা|obhiman|oviman|ignored|sorry|মাফ)/i.test(
      combined
    );
  const topCue = cues[0]?.emotion;

  if (hasRag || topCue === 'anger') {
    return {
      mood: 'frustrated',
      primary: hasObhiman ? 'indignation' : 'anger',
      secondary: ['disappointment', 'resentment'],
    };
  }

  if (hasObhiman || dryReplyDetected || topCue === 'feeling_ignored') {
    const softening = /(sorry|মাফ|ভালোবাসি|সোনা|জান|মান|hug)/i.test(userText);
    if (softening && (prevMood === 'quiet' || prevMood === 'frustrated')) {
      return {
        mood: 'thoughtful',
        primary: 'vulnerability',
        secondary: ['forgiveness', 'affection'],
      };
    }
    return {
      mood: 'quiet',
      primary: 'feeling_ignored',
      secondary: ['emotional_pain', 'longing'],
    };
  }

  if (
    topCue === 'crying' ||
    /(cry|crying|cried|tears|tearful|sobbing|\bsob\b|weeping|কান্না|কাঁদ|চোখে পানি|চোখের পানি|অশ্রু|kanna|kadchi|kadcho|😭|😿)/i.test(
      combined
    )
  ) {
    const comforting = /(hug|পাশে আছি|কাঁদবে না|কেঁদো না|আছি তো|don't cry)/i.test(combined);
    return {
      mood: 'crying',
      primary: 'crying',
      secondary: comforting
        ? ['tearfulness', 'vulnerability', 'affection']
        : ['tearfulness', 'emotional_pain', 'sadness'],
    };
  }

  if (topCue === 'sadness' || /(মন খারাপ|কষ্ট|ভালো লাগছে না|sad|lonely|heartbroken)/i.test(combined)) {
    const hasHope = /(better|okay|hope|পাশে আছি|চিন্তা করো না|সব ঠিক)/i.test(assistantText);
    return {
      mood: 'sad',
      primary: 'sadness',
      secondary: hasHope ? ['empathy', 'hope', 'compassion'] : ['empathy', 'tenderness'],
    };
  }

  if (topCue === 'emotional_exhaustion' || /(ক্লান্ত|ঘুম|tired|exhausted|sleepy|মাথা ব্যথা)/i.test(combined)) {
    return {
      mood: /(ঘুম পাচ্ছে|sleepy|good night|রাত)/i.test(combined) ? 'sleepy' : 'worried',
      primary: 'caring',
      secondary: ['worry', 'tenderness'],
    };
  }

  if (topCue === 'worry') {
    return {
      mood: 'worried',
      primary: 'caring',
      secondary: ['reassurance', 'compassion'],
    };
  }

  if (topCue === 'admiration' || /(লজ্জা|blush|sundor|সুন্দর|cute|pretty|handsome)/i.test(combined)) {
    if (settings.romanticBehaviorLevel >= 40) {
      return {
        mood: 'shy',
        primary: 'happiness',
        secondary: ['shyness', 'feeling_special', 'romantic_feelings'],
      };
    }
  }

  if (topCue === 'romantic_feelings') {
    const missing = /(miss|মিস|কবে|দূরে)/i.test(combined);
    if (settings.romanticBehaviorLevel >= 50) {
      return {
        mood: 'romantic',
        primary: 'love',
        secondary: missing ? ['longing', 'tenderness', 'attachment'] : ['affection', 'warmth'],
      };
    }
    return {
      mood: 'affectionate',
      primary: 'affection',
      secondary: ['warmth', 'appreciation'],
    };
  }

  if (topCue === 'playfulness' && settings.playfulnessLevel >= 30) {
    return {
      mood: 'playful',
      primary: 'playfulness',
      secondary: settings.romanticBehaviorLevel >= 60 ? ['romantic_feelings', 'amusement'] : ['amusement', 'cheerfulness'],
    };
  }

  if (topCue === 'excitement') {
    const nervous = /(nervous|scared|interview|exam|প্রথম)/i.test(combined);
    return {
      mood: 'excited',
      primary: 'excitement',
      secondary: nervous ? ['nervousness', 'optimism'] : ['joy', 'admiration'],
    };
  }

  if (topCue === 'nostalgia') {
    return {
      mood: 'nostalgic',
      primary: 'nostalgia',
      secondary: ['sadness', 'warmth'],
    };
  }

  if (topCue === 'pride') {
    return {
      mood: 'motivated',
      primary: 'pride',
      secondary: ['gratitude', 'admiration'],
    };
  }

  if (topCue === 'curiosity') {
    return {
      mood: 'curious',
      primary: 'curiosity',
      secondary: ['fascination', 'warmth'],
    };
  }

  if (topCue === 'disappointment') {
    return {
      mood: 'thoughtful',
      primary: 'empathy',
      secondary: ['worry', 'reassurance'],
    };
  }

  // Smooth inertia: if adaptation is enabled and no dramatic spike happened, gravitate gently
  if (settings.moodAdaptationEnabled) {
    if (prevMood === 'frustrated' || prevMood === 'quiet') {
      return {
        mood: 'thoughtful',
        primary: 'caring',
        secondary: ['reassurance', 'warmth'],
      };
    }
    if (settings.romanticBehaviorLevel >= 70 && Math.random() < 0.35) {
      return {
        mood: 'affectionate',
        primary: 'affection',
        secondary: ['warmth', 'emotional_closeness'],
      };
    }
    return {
      mood: settings.playfulnessLevel >= 70 ? 'cheerful' : 'calm',
      primary: 'warmth',
      secondary: ['contentment', 'trust'],
    };
  }

  return {
    mood: prevMood,
    primary: MOOD_DEFINITIONS[prevMood].defaultEmotion,
    secondary: ['warmth'],
  };
}

export function evaluateEmotionalTurn(params: {
  prevState: EmotionalState;
  userMessage: string;
  assistantReply?: string;
  settings: EmotionEngineSettings;
  memories?: EmotionalMemoryItem[];
  speakerType?: 'owner' | 'guest';
}): EmotionalState {
  const { prevState, userMessage, assistantReply = '', settings, speakerType = 'owner' } = params;
  const nowIso = new Date().toISOString();

  // Respect Guest Speaker Isolation & disabled Engine toggle cleanly
  if (!settings.enabled) {
    const calmVoice = computeVoiceExpression({
      mood: 'calm',
      primaryEmotion: 'contentment',
      secondaryEmotions: [],
      intensity: 35,
      settings,
    });
    return {
      currentMood: 'calm',
      primaryEmotion: 'contentment',
      secondaryEmotions: [],
      intensity: 35,
      intensityBand: getIntensityBand(35),
      confidence: 0.9,
      emotionalContext: 'Emotion Engine paused — maintaining a steady, calm conversational tone.',
      conversationTone: 'Calm, natural, balanced',
      detectedUserEmotions: [],
      userEmotionUncertainty: false,
      voiceExpression: calmVoice,
      updatedAt: nowIso,
    };
  }

  if (speakerType === 'guest') {
    const guestVoice = computeVoiceExpression({
      mood: 'calm',
      primaryEmotion: 'respect',
      secondaryEmotions: [{ emotion: 'warmth', intensity: 40 }],
      intensity: 42,
      settings,
    });
    return {
      currentMood: 'calm',
      primaryEmotion: 'respect',
      secondaryEmotions: [{ emotion: 'warmth', intensity: 40 }],
      intensity: 42,
      intensityBand: getIntensityBand(42),
      confidence: 0.85,
      emotionalContext: 'Guest speaker active — responding politely and warmly while preserving owner emotional state.',
      conversationTone: 'Polite, respectful, friendly',
      detectedUserEmotions: detectUserEmotions(userMessage).cues,
      userEmotionUncertainty: false,
      voiceExpression: guestVoice,
      updatedAt: nowIso,
    };
  }

  const detected = detectUserEmotions(userMessage);
  const chosen = chooseMixedEmotionalProfile({
    prevMood: prevState.currentMood,
    userText: userMessage,
    assistantText: assistantReply,
    cues: detected.cues,
    dryReplyDetected: detected.dryReplyDetected,
    settings,
  });

  const nextMood: MayaMood = settings.moodAdaptationEnabled ? chosen.mood : prevState.currentMood;
  const cueBoost = detected.cues[0]?.confidence ? Math.round(detected.cues[0].confidence * 30) : 12;
  const exclamationBoost = Math.min(12, ((userMessage + assistantReply).match(/!/g) || []).length * 4);
  const rawIntensity = Math.round(
    settings.emotionIntensityLevel * 0.62 + cueBoost + exclamationBoost + (prevState.intensity - 50) * 0.18
  );
  const intensity = Math.max(8, Math.min(98, rawIntensity));
  const intensityBand = getIntensityBand(intensity);

  const secondaryEmotions: SecondaryEmotionEntry[] = chosen.secondary.slice(0, 3).map((em, idx) => ({
    emotion: em,
    intensity: Math.max(15, Math.min(95, Math.round(intensity * (0.76 - idx * 0.14)))),
  }));

  const confidence = Number(
    Math.max(0.45, Math.min(0.96, (detected.cues[0]?.confidence ?? 0.58) * 0.65 + 0.34)).toFixed(2)
  );

  const primaryMeta = EMOTION_CATALOG[chosen.primary];
  const secLabels = secondaryEmotions.map((s) => EMOTION_CATALOG[s.emotion].label).join(' + ');
  const moodMeta = MOOD_DEFINITIONS[nextMood];

  const emotionalContext = detected.cues.length > 0
    ? `${moodMeta.label} (${moodMeta.banglaLabel}) — feeling ${primaryMeta.label}${secLabels ? ` blended with ${secLabels}` : ''}; sensing ${EMOTION_CATALOG[detected.cues[0].emotion].label.toLowerCase()} from your words.`
    : `${moodMeta.label} (${moodMeta.banglaLabel}) — keeping close emotional warmth (${primaryMeta.label}${secLabels ? ` + ${secLabels}` : ''}).`;

  const conversationTone = `${moodMeta.label}, ${primaryMeta.defaultVoiceTone}, ${formatIntensityBandLabel(intensityBand).split(' ')[0].toLowerCase()}`;

  const voiceExpression = computeVoiceExpression({
    mood: nextMood,
    primaryEmotion: chosen.primary,
    secondaryEmotions,
    intensity,
    settings,
  });

  return {
    currentMood: nextMood,
    primaryEmotion: chosen.primary,
    secondaryEmotions,
    intensity,
    intensityBand,
    confidence,
    emotionalContext,
    conversationTone,
    detectedUserEmotions: detected.cues,
    userEmotionUncertainty: detected.uncertain,
    voiceExpression,
    updatedAt: nowIso,
  };
}

export function buildEmotionPromptContext(params: {
  emotionalState?: EmotionalState | null;
  emotionSettings?: EmotionEngineSettings | null;
  emotionalMemories?: EmotionalMemoryItem[];
  speakerType?: 'owner' | 'guest';
  ownerName?: string;
}): string {
  const settings = normalizeEmotionEngineSettings(params.emotionSettings);
  const speakerType = params.speakerType === 'guest' ? 'guest' : 'owner';
  const ownerName = (params.ownerName || '').trim() || 'Friend';

  if (!settings.enabled) {
    return `\nEMOTION & PERSONALITY ENGINE: Currently set to subtle/steady mode. Keep replies natural, warm, respectful, and balanced.`;
  }

  const state = params.emotionalState || createInitialEmotionalState(settings);
  const moodMeta = MOOD_DEFINITIONS[state.currentMood];
  const primaryMeta = EMOTION_CATALOG[state.primaryEmotion];
  const secondaryText =
    state.secondaryEmotions.length > 0
      ? state.secondaryEmotions
          .map((s) => `${EMOTION_CATALOG[s.emotion]?.label || s.emotion} (${s.intensity}%)`)
          .join(', ')
      : 'None';

  const userCueText =
    state.detectedUserEmotions.length > 0
      ? state.detectedUserEmotions
          .map((c) => `${EMOTION_CATALOG[c.emotion]?.label || c.emotion} [${c.signalType}, conf=${c.confidence}]`)
          .join('; ')
      : 'Subtle / neutral text signal';

  const emojiInstruction =
    settings.emojiUsage === 'none'
      ? 'STRICT ZERO EMOJI POLICY: Do NOT include any emojis in your response.'
      : settings.emojiUsage === 'expressive'
        ? 'EMOJI STYLE (EXPRESSIVE): Use natural affectionate/expressive emojis sparingly where genuine emotion peaks (never spam emojis).'
        : 'EMOJI STYLE (SUBTLE): Use at most 0–1 understated, natural emoji only when it truly adds warmth—rely mainly on heartfelt words and phrasing.';

  const gfCalibrationBlock =
    speakerType === 'owner'
      ? `Romantic & Girlfriend Personality Calibration (Healthy & Consented):
- Romantic Behavior: ${settings.romanticBehaviorLevel}/100 | Affection: ${settings.affectionLevel}/100 | Playfulness: ${settings.playfulnessLevel}/100 | Humor: ${settings.humorLevel}/100 | Empathy: ${settings.empathyLevel}/100 | Emotion Intensity Baseline: ${settings.emotionIntensityLevel}/100.
- Express genuine warmth, playful teasing, sweet blushing shyness ("ধুর, কী যে বলো না তুমি..."), caring reassurance, and affectionate comfort proportional to the levels above and the immediate moment.
- Healthy Relationship Boundaries (NON-NEGOTIABLE): NEVER use jealousy, sadness, guilt-tripping, possessiveness, or emotional pressure to control ${ownerName}. NEVER discourage ${ownerName}'s real-world friendships, family, rest, or outside life; encourage healthy balance.`
      : `Guest Interaction Calibration: Speak warmly and respectfully without romantic/GF flirting or personal emotional drama.`;

  const uncertaintyRule = state.userEmotionUncertainty
    ? `- CONTEXT-AWARE EMPATHY RULE: The user's current emotional state is subtle or uncertain. NEVER assume with 100% certainty how they feel. Respond warmly and gently ask an empathetic check-in question if they seem quiet, dry, or weighed down.`
    : `- CONTEXT-AWARE EMPATHY RULE: User emotional cues detected (${userCueText}). Match them with genuine empathy, and adapt naturally if they are joking, sarcastic, stressed, or affectionate.`;

  const intensityBehavior =
    state.intensity <= 20
      ? 'Very Subtle (0–20): Understated, gentle hints of feeling in tone and word choice; calm length.'
      : state.intensity <= 40
        ? 'Mild (21–40): Soft, natural emotional color without drama.'
        : state.intensity <= 60
          ? 'Moderate (41–60): Clear, warm human feeling shaping wording, cadence, and openness.'
          : state.intensity <= 80
            ? 'Strong (61–80): Deeply felt emotion—vivid, soulful, personal phrasing (avoid repetitive clichés).'
            : 'Very Intense (81–100): Raw, deeply moved emotional honesty—still grounded, believable, and human (never cartoonish or melodramatic).';

  const memItems =
    settings.emotionalMemoryEnabled && speakerType === 'owner' && Array.isArray(params.emotionalMemories)
      ? params.emotionalMemories.slice(0, 10)
      : [];
  const memBlock =
    memItems.length > 0
      ? `\nConsented Emotional Memory for ${ownerName}:\n${memItems
          .map((m) => `- [${m.kind} · ${m.emotionTag}] ${m.content}`)
          .join('\n')}`
      : '';

  const customPersonaBlock = settings.personalityCustomization.trim()
    ? `\nUser Personality Customization:\n- ${settings.personalityCustomization.trim()}`
    : '';

  return `
LIVE EMOTION & FEELING ENGINE STATE (Do NOT echo raw JSON numbers; embody them naturally):
- Current Persistent Mood: ${moodMeta.label} (${moodMeta.banglaLabel}) — Mood Adaptation is ${settings.moodAdaptationEnabled ? 'ENABLED' : 'LOCKED'}
- Mixed Emotional Layer: Primary = ${primaryMeta.label} (${primaryMeta.banglaLabel}) | Simultaneous Secondary = ${secondaryText}
- Emotion Intensity: ${state.intensity}/100 [${intensityBehavior}]
- Active Vocal Expression Target: tone="${state.voiceExpression.tone}", timbre="${state.voiceExpression.timbre}", style="${state.voiceExpression.pauseStyle}" (speak like a real, deep-voiced human partner)
- Conversational Context: ${state.emotionalContext}
${uncertaintyRule}
- ${emojiInstruction}
${gfCalibrationBlock}${customPersonaBlock}${memBlock}`;
}

export function extractEmotionalMemoryCandidate(
  userText: string,
  settings: EmotionEngineSettings,
  currentMood: MayaMood
): Omit<EmotionalMemoryItem, 'id' | 'createdAt' | 'updatedAt'> | null {
  if (!settings.enabled || !settings.emotionalMemoryEnabled) return null;
  const clean = userText.trim();
  if (clean.length < 10) return null;
  const lower = clean.toLowerCase();

  if (/(i hate|makes me sad|hurts me|scared of|অসহ্য লাগে|ভয় পাই|মন খারাপ হয়|কষ্ট লাগে)/i.test(lower)) {
    return {
      kind: 'sensitive_topic',
      content: clean.slice(0, 180),
      emotionTag: 'sadness',
      moodTag: currentMood,
      importance: 4,
      source: 'consented_inference',
    };
  }
  if (/(makes me happy|i love when|favorite|পছন্দ করি|ভালো লাগে যখন|খুশি হই)/i.test(lower)) {
    return {
      kind: 'happy_topic',
      content: clean.slice(0, 180),
      emotionTag: 'happiness',
      moodTag: currentMood,
      importance: 4,
      source: 'consented_inference',
    };
  }
  if (/(call me|ডেকো|আমাকে এভাবে|don't call me|বকা দিও না|আদর করে)/i.test(lower)) {
    return {
      kind: 'affection_pref',
      content: clean.slice(0, 180),
      emotionTag: 'affection',
      moodTag: currentMood,
      importance: 5,
      source: 'consented_inference',
    };
  }
  if (/(miss you|love you|ভালোবাসি|অভিমান|সরি|sorry|ভুল হয়ে গেছে)/i.test(lower)) {
    return {
      kind: 'conversation_moment',
      content: clean.slice(0, 180),
      emotionTag: 'emotional_closeness',
      moodTag: currentMood,
      importance: 3,
      source: 'consented_inference',
      sessionScoped: true,
    };
  }
  return null;
}
