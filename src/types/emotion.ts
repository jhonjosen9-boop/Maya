export type EmotionCategoryId =
  | 'happiness_positive'
  | 'love_affection'
  | 'sadness_negative'
  | 'anger_frustration'
  | 'fear_anxiety'
  | 'surprise_curiosity'
  | 'social_complex'
  | 'deep_states';

export type HumanEmotionId =
  // 1. Happiness & Positive Emotions
  | 'happiness'
  | 'joy'
  | 'excitement'
  | 'delight'
  | 'amusement'
  | 'cheerfulness'
  | 'satisfaction'
  | 'contentment'
  | 'gratitude'
  | 'pride'
  | 'confidence'
  | 'optimism'
  | 'hope'
  | 'relief'
  | 'inspiration'
  | 'admiration'
  | 'enthusiasm'
  | 'playfulness'
  // 2. Love & Affection
  | 'love'
  | 'affection'
  | 'romantic_feelings'
  | 'caring'
  | 'tenderness'
  | 'attachment'
  | 'emotional_closeness'
  | 'warmth'
  | 'compassion'
  | 'empathy'
  | 'missing_someone'
  | 'longing'
  | 'appreciation'
  | 'trust'
  | 'devotion'
  | 'reassurance'
  | 'feeling_special'
  // 3. Sadness & Negative Emotions
  | 'sadness'
  | 'sorrow'
  | 'grief'
  | 'disappointment'
  | 'heartbreak'
  | 'loneliness'
  | 'emptiness'
  | 'hopelessness'
  | 'melancholy'
  | 'emotional_pain'
  | 'feeling_ignored'
  | 'feeling_misunderstood'
  | 'regret'
  | 'nostalgia'
  | 'crying'
  | 'tearfulness'
  // 4. Anger & Frustration
  | 'anger'
  | 'irritation'
  | 'annoyance'
  | 'frustration'
  | 'resentment'
  | 'displeasure'
  | 'indignation'
  | 'impatience'
  | 'mild_anger'
  | 'strong_anger'
  // 5. Fear & Anxiety
  | 'fear'
  | 'anxiety'
  | 'nervousness'
  | 'worry'
  | 'panic'
  | 'insecurity'
  | 'uncertainty'
  | 'suspicion'
  | 'embarrassment'
  | 'shyness'
  | 'social_anxiety'
  | 'overthinking'
  // 6. Surprise & Curiosity
  | 'surprise'
  | 'amazement'
  | 'shock'
  | 'wonder'
  | 'curiosity'
  | 'interest'
  | 'confusion'
  | 'fascination'
  | 'discovery'
  // 7. Social & Complex Emotions
  | 'jealousy'
  | 'envy'
  | 'guilt'
  | 'shame'
  | 'sympathy'
  | 'forgiveness'
  | 'respect'
  | 'distrust'
  | 'humility'
  | 'feeling_accepted'
  | 'feeling_rejected'
  | 'feeling_appreciated'
  // 8. Deep Emotional States
  | 'emotional_overwhelm'
  | 'inner_peace'
  | 'determination'
  | 'motivation'
  | 'resilience'
  | 'vulnerability'
  | 'emotional_exhaustion'
  | 'boredom'
  | 'ambivalence'
  | 'mixed_emotions';

export type MayaMood =
  | 'happy'
  | 'cheerful'
  | 'excited'
  | 'romantic'
  | 'playful'
  | 'calm'
  | 'peaceful'
  | 'thoughtful'
  | 'curious'
  | 'shy'
  | 'sleepy'
  | 'quiet'
  | 'sad'
  | 'crying'
  | 'worried'
  | 'frustrated'
  | 'energetic'
  | 'motivated'
  | 'nostalgic'
  | 'affectionate'
  | 'serious';

export type EmotionIntensityBand =
  | 'very_subtle'
  | 'mild'
  | 'moderate'
  | 'strong'
  | 'very_intense';

export type VoiceEmotionTone =
  | 'happy'
  | 'sad'
  | 'crying'
  | 'excited'
  | 'calm'
  | 'romantic'
  | 'playful'
  | 'shy'
  | 'serious'
  | 'caring'
  | 'concerned'
  | 'curious';

export type MayaVoiceTimbre = 'deep_warm' | 'velvet_intimate' | 'soft_natural';

export type EmojiUsageLevel = 'none' | 'subtle' | 'expressive';

export interface EmotionDefinition {
  id: HumanEmotionId;
  label: string;
  banglaLabel: string;
  category: EmotionCategoryId;
  defaultVoiceTone: VoiceEmotionTone;
  valence: 'positive' | 'negative' | 'mixed' | 'neutral';
  arousal: 'low' | 'medium' | 'high';
}

export interface SecondaryEmotionEntry {
  emotion: HumanEmotionId;
  intensity: number; // 0 - 100
}

export interface DetectedUserEmotionCue {
  emotion: HumanEmotionId;
  confidence: number; // 0 - 1
  signalType:
    | 'explicit'
    | 'implicit_sadness'
    | 'sarcasm_or_irony'
    | 'humor_or_joke'
    | 'affection'
    | 'frustration'
    | 'excitement'
    | 'fatigue_or_stress';
}

export interface VoiceExpressionSettings {
  tone: VoiceEmotionTone;
  timbre: MayaVoiceTimbre;
  pitchMultiplier: number; // Applied gently to give deep, warm human sound
  speedMultiplier: number; // Conversational pacing
  pauseStyle: 'gentle_breathy' | 'measured_warm' | 'lively_flowing' | 'slow_tender' | 'clipped_firm';
  elevenLabsStability: number; // 0 - 1
  elevenLabsSimilarity: number; // 0 - 1
  elevenLabsStyle: number; // 0 - 1
  geminiSpeechStyle: string;
}

export interface EmotionalState {
  currentMood: MayaMood;
  primaryEmotion: HumanEmotionId;
  secondaryEmotions: SecondaryEmotionEntry[];
  intensity: number; // 0 - 100
  intensityBand: EmotionIntensityBand;
  confidence: number; // 0 - 1
  emotionalContext: string;
  conversationTone: string;
  detectedUserEmotions: DetectedUserEmotionCue[];
  userEmotionUncertainty: boolean;
  voiceExpression: VoiceExpressionSettings;
  updatedAt: string;
}

export interface EmotionEngineSettings {
  enabled: boolean;
  emotionIntensityLevel: number; // 0 - 100 baseline multiplier / sensitivity
  romanticBehaviorLevel: number; // 0 - 100
  playfulnessLevel: number; // 0 - 100
  affectionLevel: number; // 0 - 100
  humorLevel: number; // 0 - 100
  empathyLevel: number; // 0 - 100
  voiceEmotionEnabled: boolean;
  voiceTimbre: MayaVoiceTimbre;
  emojiUsage: EmojiUsageLevel;
  emotionalMemoryEnabled: boolean;
  moodAdaptationEnabled: boolean;
  personalityCustomization: string;
}

export type EmotionalMemoryKind =
  | 'conversation_moment'
  | 'happy_topic'
  | 'sensitive_topic'
  | 'affection_pref'
  | 'roleplay_context'
  | 'comm_style';

export interface EmotionalMemoryItem {
  id: string;
  kind: EmotionalMemoryKind;
  content: string;
  emotionTag: HumanEmotionId;
  moodTag?: MayaMood;
  importance: number; // 1 - 5
  source: 'user' | 'consented_inference';
  sessionScoped?: boolean;
  createdAt: string;
  updatedAt: string;
}
