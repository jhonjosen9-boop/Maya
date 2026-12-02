import {
  ChatMessage,
  EmotionEngineSettings,
  EmotionalState,
  HumanEmotionId,
  MayaMood,
} from '../types/stonic';
import {
  createInitialEmotionalState,
  DEFAULT_EMOTION_ENGINE_SETTINGS,
  EMOTION_CATALOG,
  evaluateEmotionalTurn,
  MOOD_DEFINITIONS,
  type MoodDefinition,
} from './emotionEngine';

export type MayaMoodId = MayaMood;
export type MayaMoodMeta = MoodDefinition;

export interface EmotionMetrics {
  affection: number;
  care: number;
  playfulness: number;
  longing: number;
  anger: number;
}

export interface EmotionShiftEntry {
  id: string;
  timestamp: string;
  mood: MayaMoodMeta;
  previousMood: MayaMoodMeta | null;
  shifted: boolean;
  intensity: number;
  primaryEmotionLabel: string;
  secondaryEmotionLabels: string[];
  voiceTone: string;
  dimensions: EmotionMetrics;
  triggerText: string;
  responseSnippet: string;
}

export interface MayaEmotionSnapshot {
  currentMood: MayaMoodMeta;
  intensity: number;
  primaryEmotionLabel: string;
  secondaryEmotionLabels: string[];
  summary: string;
  conversationTone: string;
  voiceToneLabel: string;
  lastUpdatedAt: string | null;
  totalMayaTurns: number;
  shiftCount: number;
  metrics: EmotionMetrics;
  trajectory: EmotionShiftEntry[];
  chartLogs: EmotionShiftEntry[];
  shifts: EmotionShiftEntry[];
}

export const MAYA_MOODS: Record<MayaMoodId, MayaMoodMeta> = MOOD_DEFINITIONS;

function cleanSnippet(text: string, maxLen = 115): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1).trimEnd()}…`;
}

function computeDimensionsFromState(state: EmotionalState): EmotionMetrics {
  const clamp = (val: number) => Math.max(8, Math.min(99, Math.round(val)));
  const allEmotions: Array<{ id: HumanEmotionId; weight: number }> = [
    { id: state.primaryEmotion, weight: 1.0 },
    ...state.secondaryEmotions.map((s) => ({ id: s.emotion, weight: s.intensity / 100 })),
  ];

  let affection = 34;
  let care = 38;
  let playfulness = 22;
  let longing = 20;
  let anger = 10;

  if (state.currentMood === 'romantic' || state.currentMood === 'affectionate') affection += 38;
  if (state.currentMood === 'shy') {
    affection += 28;
    playfulness += 18;
  }
  if (state.currentMood === 'playful' || state.currentMood === 'cheerful' || state.currentMood === 'happy') {
    playfulness += 36;
    affection += 20;
  }
  if (state.currentMood === 'excited' || state.currentMood === 'energetic') {
    playfulness += 32;
    affection += 16;
  }
  if (state.currentMood === 'worried' || state.currentMood === 'thoughtful') {
    care += 36;
  }
  if (state.currentMood === 'quiet' || state.currentMood === 'sad' || state.currentMood === 'nostalgic') {
    longing += 42;
    care += 14;
  }
  if (state.currentMood === 'crying') {
    longing += 48;
    care += 20;
  }
  if (state.currentMood === 'frustrated') {
    anger += 52;
    longing += 20;
  }

  for (const item of allEmotions) {
    const def = EMOTION_CATALOG[item.id];
    const boost = Math.round(state.intensity * 0.28 * item.weight);
    if (!def) continue;
    if (def.category === 'love_affection') {
      affection += boost;
      care += Math.round(boost * 0.55);
    }
    if (item.id === 'crying' || item.id === 'tearfulness') {
      longing += boost;
      care += Math.round(boost * 0.4);
    }
    if (item.id === 'caring' || item.id === 'compassion' || item.id === 'empathy' || item.id === 'reassurance') {
      care += boost;
    }
    if (item.id === 'playfulness' || item.id === 'amusement' || item.id === 'excitement' || item.id === 'joy') {
      playfulness += boost;
    }
    if (
      item.id === 'longing' ||
      item.id === 'missing_someone' ||
      item.id === 'feeling_ignored' ||
      item.id === 'nostalgia' ||
      item.id === 'sadness'
    ) {
      longing += boost;
    }
    if (def.category === 'anger_frustration') {
      anger += Math.round(boost * 1.15);
    }
  }

  return {
    affection: clamp(affection),
    care: clamp(care),
    playfulness: clamp(playfulness),
    longing: clamp(longing),
    anger: clamp(anger),
  };
}

export function analyzeMayaEmotions(
  messages: ChatMessage[],
  liveEmotionalState?: EmotionalState | null,
  emotionSettings?: EmotionEngineSettings | null
): MayaEmotionSnapshot {
  const settings = emotionSettings || DEFAULT_EMOTION_ENGINE_SETTINGS;
  const mayaTurns: Array<{ msg: ChatMessage; triggerText: string }> = [];

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    const isMayaMessage =
      (msg.role === 'assistant' || msg.role === 'proactive') &&
      (!msg.personaId || msg.personaId === 'gf') &&
      msg.speakerType !== 'guest' &&
      Boolean(msg.text?.trim());

    if (!isMayaMessage) continue;

    let triggerText = '';
    for (let j = i - 1; j >= 0; j -= 1) {
      if (messages[j].role === 'user') {
        triggerText = messages[j].text || '';
        break;
      }
      if (messages[j].role === 'assistant') {
        break;
      }
    }

    mayaTurns.push({ msg, triggerText });
  }

  if (mayaTurns.length === 0) {
    const baseState = liveEmotionalState || createInitialEmotionalState(settings);
    const baseMood = MAYA_MOODS[baseState.currentMood];
    const basePrimary = EMOTION_CATALOG[baseState.primaryEmotion]?.label || baseState.primaryEmotion;
    const baseSecondary = baseState.secondaryEmotions.map(
      (s) => EMOTION_CATALOG[s.emotion]?.label || s.emotion
    );
    return {
      currentMood: baseMood,
      intensity: baseState.intensity,
      primaryEmotionLabel: basePrimary,
      secondaryEmotionLabels: baseSecondary,
      summary: baseState.emotionalContext,
      conversationTone: baseState.conversationTone,
      voiceToneLabel: baseState.voiceExpression.tone,
      lastUpdatedAt: null,
      totalMayaTurns: 0,
      shiftCount: 0,
      metrics: computeDimensionsFromState(baseState),
      trajectory: [],
      chartLogs: [],
      shifts: [],
    };
  }

  const recentTurns = mayaTurns.slice(-30);
  const chronologicalShifts: EmotionShiftEntry[] = [];
  let runningState = createInitialEmotionalState(settings);
  let prevMoodMeta: MayaMoodMeta | null = null;
  let shiftCount = 0;

  let accAffection = 0;
  let accCare = 0;
  let accPlayful = 0;
  let accLonging = 0;
  let accAnger = 0;
  let weightSum = 0;

  const clampMetric = (val: number) => Math.max(10, Math.min(99, Math.round(val)));

  recentTurns.forEach((turn, idx) => {
    runningState = evaluateEmotionalTurn({
      prevState: runningState,
      userMessage: turn.triggerText,
      assistantReply: turn.msg.text,
      settings,
      speakerType: turn.msg.speakerType === 'guest' ? 'guest' : 'owner',
    });

    const moodMeta = MAYA_MOODS[runningState.currentMood];
    const shifted = prevMoodMeta !== null && prevMoodMeta.id !== moodMeta.id;
    if (shifted) shiftCount += 1;

    const turnDimensions = computeDimensionsFromState(runningState);
    const recencyWeight = 1 + idx * 0.35;
    weightSum += recencyWeight;
    accAffection += turnDimensions.affection * recencyWeight;
    accCare += turnDimensions.care * recencyWeight;
    accPlayful += turnDimensions.playfulness * recencyWeight;
    accLonging += turnDimensions.longing * recencyWeight;
    accAnger += turnDimensions.anger * recencyWeight;

    const primaryEmotionLabel =
      EMOTION_CATALOG[runningState.primaryEmotion]?.label || runningState.primaryEmotion;
    const secondaryEmotionLabels = runningState.secondaryEmotions.map(
      (s) => EMOTION_CATALOG[s.emotion]?.label || s.emotion
    );

    chronologicalShifts.push({
      id: turn.msg.id,
      timestamp: turn.msg.timestamp,
      mood: moodMeta,
      previousMood: prevMoodMeta,
      shifted,
      intensity: runningState.intensity,
      primaryEmotionLabel,
      secondaryEmotionLabels,
      voiceTone: runningState.voiceExpression.tone,
      dimensions: turnDimensions,
      triggerText: turn.triggerText ? cleanSnippet(turn.triggerText, 90) : 'Proactive check-in',
      responseSnippet: cleanSnippet(turn.msg.text, 125),
    });

    prevMoodMeta = moodMeta;
  });

  const latest = chronologicalShifts[chronologicalShifts.length - 1];
  const activeState = liveEmotionalState || runningState;
  const activeMoodMeta = MAYA_MOODS[activeState.currentMood];

  return {
    currentMood: activeMoodMeta,
    intensity: activeState.intensity,
    primaryEmotionLabel:
      EMOTION_CATALOG[activeState.primaryEmotion]?.label || latest.primaryEmotionLabel,
    secondaryEmotionLabels:
      activeState.secondaryEmotions.length > 0
        ? activeState.secondaryEmotions.map((s) => EMOTION_CATALOG[s.emotion]?.label || s.emotion)
        : latest.secondaryEmotionLabels,
    summary: activeState.emotionalContext || `${activeMoodMeta.label} — ${activeMoodMeta.description}`,
    conversationTone: activeState.conversationTone,
    voiceToneLabel: activeState.voiceExpression.tone,
    lastUpdatedAt: activeState.updatedAt || latest.timestamp,
    totalMayaTurns: mayaTurns.length,
    shiftCount,
    metrics: {
      affection: clampMetric(accAffection / weightSum),
      care: clampMetric(accCare / weightSum),
      playfulness: clampMetric(accPlayful / weightSum),
      longing: clampMetric(accLonging / weightSum),
      anger: clampMetric(accAnger / weightSum),
    },
    trajectory: chronologicalShifts.slice(-8),
    chartLogs: chronologicalShifts,
    shifts: [...chronologicalShifts].reverse(),
  };
}
