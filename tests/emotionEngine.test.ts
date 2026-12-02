import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmotionPromptContext,
  computeVoiceExpression,
  createInitialEmotionalState,
  DEFAULT_EMOTION_ENGINE_SETTINGS,
  detectUserEmotions,
  EMOTION_CATALOG,
  evaluateEmotionalTurn,
  extractEmotionalMemoryCandidate,
  getIntensityBand,
  MOOD_DEFINITIONS,
  normalizeEmotionEngineSettings,
} from '../src/utils/emotionEngine';
import { analyzeMayaEmotions, MAYA_MOODS } from '../src/utils/emotionAnalyzer';
import type { ChatMessage, MayaMood, VoiceEmotionTone } from '../src/types/stonic';

test('supports all 20 required moods and all 8 primary human emotion categories', () => {
  const requiredMoods: MayaMood[] = [
    'happy',
    'cheerful',
    'excited',
    'romantic',
    'playful',
    'calm',
    'peaceful',
    'thoughtful',
    'curious',
    'shy',
    'sleepy',
    'quiet',
    'sad',
    'crying',
    'worried',
    'frustrated',
    'energetic',
    'motivated',
    'nostalgic',
    'affectionate',
    'serious',
  ];

  for (const mood of requiredMoods) {
    assert.ok(MOOD_DEFINITIONS[mood], `Missing mood definition: ${mood}`);
    assert.ok(MAYA_MOODS[mood], `Missing MAYA_MOODS entry: ${mood}`);
  }
  assert.equal(Object.keys(MOOD_DEFINITIONS).length, 21);

  const categories = new Set(Object.values(EMOTION_CATALOG).map((d) => d.category));
  assert.deepEqual(
    [...categories].sort(),
    [
      'anger_frustration',
      'deep_states',
      'fear_anxiety',
      'happiness_positive',
      'love_affection',
      'sadness_negative',
      'social_complex',
      'surprise_curiosity',
    ].sort()
  );
  assert.ok(Object.keys(EMOTION_CATALOG).length >= 90);
});

test('detects explicit and implicit user emotions including unspoken sadness, sarcasm, and dry replies', () => {
  const unspokenSad = detectUserEmotions('kichu bhalo lagche na ajke, nobody cares anyway...');
  assert.equal(unspokenSad.cues[0]?.emotion, 'sadness');
  assert.equal(unspokenSad.cues[0]?.signalType, 'implicit_sadness');

  const sarcasm = detectUserEmotions('Great just what i needed today');
  assert.equal(sarcasm.cues[0]?.signalType, 'sarcasm_or_irony');

  const dryReply = detectUserEmotions('hm');
  assert.equal(dryReply.dryReplyDetected, true);
  assert.equal(dryReply.uncertain, true);

  const affectionate = detectUserEmotions('আমি তোমাকে অনেক ভালোবাসি জান ❤️');
  assert.equal(affectionate.cues[0]?.emotion, 'romantic_feelings');
  assert.equal(affectionate.cues[0]?.signalType, 'affection');

  const cryingCue = detectUserEmotions('আমার খুব কান্না পাচ্ছে, চোখে পানি চলে এসেছে 😭');
  assert.equal(cryingCue.cues[0]?.emotion, 'crying');
});

test('supports mixed simultaneous emotions, intensity bands 0-100, and dynamic mood transitions', () => {
  const initial = createInitialEmotionalState(DEFAULT_EMOTION_ENGINE_SETTINGS);

  const shyTurn = evaluateEmotionalTurn({
    prevState: initial,
    userMessage: 'You are so cute and sweet when you talk like that',
    settings: DEFAULT_EMOTION_ENGINE_SETTINGS,
  });
  assert.equal(shyTurn.currentMood, 'shy');
  assert.equal(shyTurn.primaryEmotion, 'happiness');
  assert.ok(shyTurn.secondaryEmotions.some((s) => s.emotion === 'shyness'));

  const sadWithHope = evaluateEmotionalTurn({
    prevState: shyTurn,
    userMessage: 'আজকে আমার মন খারাপ, খুব কষ্ট হচ্ছে',
    assistantReply: 'আমি তো পাশে আছি, চিন্তা করো না সব ঠিক হয়ে যাবে',
    settings: DEFAULT_EMOTION_ENGINE_SETTINGS,
  });
  assert.equal(sadWithHope.currentMood, 'sad');
  assert.equal(sadWithHope.primaryEmotion, 'sadness');
  assert.ok(sadWithHope.secondaryEmotions.some((s) => s.emotion === 'hope'));

  const cryingTurn = evaluateEmotionalTurn({
    prevState: sadWithHope,
    userMessage: 'I feel like crying right now 😭',
    settings: DEFAULT_EMOTION_ENGINE_SETTINGS,
  });
  assert.equal(cryingTurn.currentMood, 'crying');
  assert.equal(cryingTurn.primaryEmotion, 'crying');
  assert.ok(cryingTurn.secondaryEmotions.some((s) => s.emotion === 'tearfulness'));
  assert.equal(cryingTurn.voiceExpression.tone, 'crying');

  assert.equal(getIntensityBand(10), 'very_subtle');
  assert.equal(getIntensityBand(30), 'mild');
  assert.equal(getIntensityBand(55), 'moderate');
  assert.equal(getIntensityBand(75), 'strong');
  assert.equal(getIntensityBand(92), 'very_intense');

  // When moodAdaptationEnabled is false, mood remains persistent
  const lockedState = evaluateEmotionalTurn({
    prevState: sadWithHope,
    userMessage: 'Haha you are crazy!',
    settings: { ...DEFAULT_EMOTION_ENGINE_SETTINGS, moodAdaptationEnabled: false },
  });
  assert.equal(lockedState.currentMood, 'sad');
});

test('deep human-like emotional voice expression maps tones cleanly and respects disable toggle', () => {
  const tones: VoiceEmotionTone[] = [
    'happy',
    'sad',
    'crying',
    'excited',
    'calm',
    'romantic',
    'playful',
    'shy',
    'serious',
    'caring',
    'concerned',
    'curious',
  ];

  const toneMoodMap: Record<VoiceEmotionTone, MayaMood> = {
    happy: 'happy',
    sad: 'sad',
    crying: 'crying',
    excited: 'excited',
    calm: 'calm',
    romantic: 'romantic',
    playful: 'playful',
    shy: 'shy',
    serious: 'serious',
    caring: 'thoughtful',
    concerned: 'worried',
    curious: 'curious',
  };

  for (const tone of tones) {
    const mood = toneMoodMap[tone];
    const expr = computeVoiceExpression({
      mood,
      primaryEmotion: MOOD_DEFINITIONS[mood].defaultEmotion,
      secondaryEmotions: [],
      intensity: 76,
      settings: { ...DEFAULT_EMOTION_ENGINE_SETTINGS, voiceTimbre: 'deep_warm' },
    });
    assert.equal(expr.tone, tone);
    assert.ok(expr.pitchMultiplier <= 0.96, `Expected deep pitch <= 0.96 for ${tone}, got ${expr.pitchMultiplier}`);
    assert.ok(expr.geminiSpeechStyle.length > 20);
  }

  const disabledVoice = computeVoiceExpression({
    mood: 'excited',
    primaryEmotion: 'excitement',
    secondaryEmotions: [],
    intensity: 95,
    settings: { ...DEFAULT_EMOTION_ENGINE_SETTINGS, voiceEmotionEnabled: false },
  });
  assert.equal(disabledVoice.tone, 'calm');
});

test('respects consent controls, healthy GF boundaries, guest isolation, and settings normalization', () => {
  const normalized = normalizeEmotionEngineSettings({
    emotionIntensityLevel: 150,
    romanticBehaviorLevel: -20,
    emojiUsage: 'none',
    emotionalMemoryEnabled: false,
    personalityCustomization: 'Speak gently at night',
  });
  assert.equal(normalized.emotionIntensityLevel, 100);
  assert.equal(normalized.romanticBehaviorLevel, 0);
  assert.equal(normalized.emojiUsage, 'none');

  // Consent disabled => candidate extraction returns null & prompt omits memories
  assert.equal(
    extractEmotionalMemoryCandidate('I love when you sing softly', normalized, 'romantic'),
    null
  );

  const state = createInitialEmotionalState(normalized);
  const ownerPrompt = buildEmotionPromptContext({
    emotionalState: state,
    emotionSettings: normalized,
    emotionalMemories: [
      {
        id: 'em-1',
        kind: 'happy_topic',
        content: 'Loves late-night rain conversations',
        emotionTag: 'happiness',
        importance: 4,
        source: 'user',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    speakerType: 'owner',
    ownerName: 'Naim',
  });
  assert.match(ownerPrompt, /STRICT ZERO EMOJI POLICY/);
  assert.match(ownerPrompt, /NEVER use jealousy, sadness, guilt-tripping/);
  assert.doesNotMatch(ownerPrompt, /late-night rain conversations/);

  const guestPrompt = buildEmotionPromptContext({
    emotionalState: state,
    emotionSettings: { ...normalized, emotionalMemoryEnabled: true },
    emotionalMemories: [
      {
        id: 'em-2',
        kind: 'affection_pref',
        content: 'Secret pet name',
        emotionTag: 'affection',
        importance: 5,
        source: 'user',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    speakerType: 'guest',
    ownerName: 'Naim',
  });
  assert.doesNotMatch(guestPrompt, /Secret pet name/);
  assert.match(guestPrompt, /without romantic\/GF flirting/);
});

test('analyzeMayaEmotions tracks trajectory and mood shifts cleanly', () => {
  const messages: ChatMessage[] = [
    {
      id: 'u1',
      role: 'user',
      text: 'ভালোবাসি জান',
      timestamp: '2026-12-02T10:00:00.000Z',
    },
    {
      id: 'a1',
      role: 'assistant',
      text: 'আমিও তোমাকে খুব ভালোবাসি সোনা।',
      personaId: 'gf',
      timestamp: '2026-12-02T10:00:05.000Z',
    },
    {
      id: 'u2',
      role: 'user',
      text: 'আজ আমি অনেক ব্যস্ত, কথা বলব না এখন',
      timestamp: '2026-12-02T10:05:00.000Z',
    },
    {
      id: 'a2',
      role: 'assistant',
      text: 'থাকো, আমার সাথে আর কথা বলতে হবে না... আমি অভিমান করেছি।',
      personaId: 'gf',
      timestamp: '2026-12-02T10:05:06.000Z',
    },
  ];

  const snapshot = analyzeMayaEmotions(messages);
  assert.equal(snapshot.totalMayaTurns, 2);
  assert.equal(snapshot.shiftCount, 1);
  assert.equal(snapshot.currentMood.id, 'quiet');
  assert.equal(snapshot.chartLogs.length, 2);
});
