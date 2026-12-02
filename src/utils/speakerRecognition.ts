import type { SpeakerType, VoicePrintProfile } from '../types/stonic';

const SAMPLE_RATE = 16000;
const VOCAL_BANDS_HZ = [160, 320, 620, 1150, 2100, 3400];

function goertzelEnergy(frame: Float32Array, targetHz: number, sampleRate: number): number {
  const omega = (2 * Math.PI * targetHz) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < frame.length; i += 1) {
    s0 = frame[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return Math.max(0, power / Math.max(1, frame.length));
}

function estimatePitchHz(frame: Float32Array, sampleRate: number): number | null {
  const minLag = Math.floor(sampleRate / 340); // ~340 Hz max fundamental
  const maxLag = Math.floor(sampleRate / 75);  // ~75 Hz min fundamental
  if (frame.length <= maxLag + 2) return null;

  let zeroLag = 0;
  for (let i = 0; i < frame.length; i += 1) {
    zeroLag += frame[i] * frame[i];
  }
  if (zeroLag < 1e-4) return null;

  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let corr = 0;
    const limit = frame.length - lag;
    for (let i = 0; i < limit; i += 1) {
      corr += frame[i] * frame[i + lag];
    }
    const norm = corr / zeroLag;
    if (norm > bestCorr) {
      bestCorr = norm;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestCorr < 0.28) return null;
  return sampleRate / bestLag;
}

export function extractVoicePrintFromSamples(samples16k: Float32Array): VoicePrintProfile | null {
  if (!samples16k || samples16k.length < 4800) {
    return null; // Need at least ~0.3s of audio
  }

  const frameSize = 512;
  const hopSize = 256;
  const bandSums = new Array<number>(VOCAL_BANDS_HZ.length).fill(0);
  let pitchSum = 0;
  let pitchFrames = 0;
  let zcrSum = 0;
  let voicedFrames = 0;

  for (let start = 0; start + frameSize <= samples16k.length; start += hopSize) {
    const frame = samples16k.subarray(start, start + frameSize);
    let energy = 0;
    let crossings = 0;
    for (let i = 0; i < frame.length; i += 1) {
      energy += frame[i] * frame[i];
      if (i > 0 && ((frame[i] >= 0 && frame[i - 1] < 0) || (frame[i] < 0 && frame[i - 1] >= 0))) {
        crossings += 1;
      }
    }
    const rms = Math.sqrt(energy / frame.length);
    if (rms < 0.018) continue; // skip silence / background hum

    voicedFrames += 1;
    zcrSum += crossings / frame.length;

    const pitch = estimatePitchHz(frame, SAMPLE_RATE);
    if (pitch !== null) {
      pitchSum += pitch;
      pitchFrames += 1;
    }

    for (let b = 0; b < VOCAL_BANDS_HZ.length; b += 1) {
      bandSums[b] += Math.sqrt(goertzelEnergy(frame, VOCAL_BANDS_HZ[b], SAMPLE_RATE));
    }
  }

  if (voicedFrames < 4) {
    return null;
  }

  const bandNorm = Math.sqrt(bandSums.reduce((acc, v) => acc + v * v, 0)) || 1;
  const bandRatios = bandSums.map((v) => Number((v / bandNorm).toFixed(4)));

  let centroidWeighted = 0;
  let bandTotal = 0;
  for (let b = 0; b < VOCAL_BANDS_HZ.length; b += 1) {
    centroidWeighted += VOCAL_BANDS_HZ[b] * bandRatios[b];
    bandTotal += bandRatios[b];
  }

  return {
    enrolledAt: new Date().toISOString(),
    sampleCount: voicedFrames,
    pitchHz: Number((pitchFrames > 0 ? pitchSum / pitchFrames : 155).toFixed(1)),
    zcr: Number((zcrSum / voicedFrames).toFixed(4)),
    spectralCentroid: Number((bandTotal > 0 ? centroidWeighted / bandTotal : 900).toFixed(1)),
    bandRatios,
  };
}

export function mergeVoicePrints(
  existing: VoicePrintProfile | null | undefined,
  next: VoicePrintProfile
): VoicePrintProfile {
  if (!existing || !existing.bandRatios?.length) return next;
  const total = existing.sampleCount + next.sampleCount;
  const wPrev = existing.sampleCount / total;
  const wNext = next.sampleCount / total;

  const bandRatios = next.bandRatios.map((v, i) =>
    Number(((existing.bandRatios[i] ?? v) * wPrev + v * wNext).toFixed(4))
  );

  return {
    enrolledAt: new Date().toISOString(),
    sampleCount: total,
    pitchHz: Number((existing.pitchHz * wPrev + next.pitchHz * wNext).toFixed(1)),
    zcr: Number((existing.zcr * wPrev + next.zcr * wNext).toFixed(4)),
    spectralCentroid: Number(
      (existing.spectralCentroid * wPrev + next.spectralCentroid * wNext).toFixed(1)
    ),
    bandRatios,
  };
}

export function matchVoicePrint(
  enrolled: VoicePrintProfile,
  candidate: VoicePrintProfile
): { isOwner: boolean; confidence: number; distance: number } {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < VOCAL_BANDS_HZ.length; i += 1) {
    const a = enrolled.bandRatios[i] ?? 0;
    const b = candidate.bandRatios[i] ?? 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  const cosineSim = normA > 0 && normB > 0 ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0.5;
  const bandDistance = 1 - Math.max(0, Math.min(1, cosineSim));

  const pitchDiffRatio =
    Math.abs(enrolled.pitchHz - candidate.pitchHz) / Math.max(85, enrolled.pitchHz);
  const centroidDiffRatio =
    Math.abs(enrolled.spectralCentroid - candidate.spectralCentroid) /
    Math.max(300, enrolled.spectralCentroid);
  const zcrDiff = Math.abs(enrolled.zcr - candidate.zcr) * 3.5;

  const distance = Number(
    (bandDistance * 1.45 + pitchDiffRatio * 0.65 + centroidDiffRatio * 0.45 + zcrDiff * 0.35).toFixed(
      3
    )
  );
  const isOwner = distance <= 0.34;
  const confidence = Math.max(10, Math.min(99, Math.round((1 - Math.min(0.9, distance)) * 100)));
  return { isOwner, confidence, distance };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectSpeakerFromText(
  rawText: string,
  ownerName: string,
  currentSpeaker: { type: SpeakerType; name: string }
): {
  speakerType: SpeakerType;
  speakerName: string;
  explicitlySwitched: boolean;
  reason?: string;
} {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const cleanOwner = (ownerName || 'Friend').trim() || 'Friend';
  const ownerLower = cleanOwner.toLowerCase();

  // 1. Explicit owner return cues (Bangla, Banglish, English)
  const ownerExplicitRegex = new RegExp(
    `\\b(ami\\s+nije|ami\\s+nize|it'?s\\s+me|this\\s+is\\s+me|back\\s+to\\s+me|owner\\s+speaking|amar\\s+kache\\s+dao|amr\\s+kache\\s+daw|amar\\s+sathe\\s+kotha\\s+bolo|ami\\s+ashchi|ami\\s+firsi|${escapeRegex(
      ownerLower
    )}\\s+(?:bolchi|speaking))\\b|আমি\\s*(?:নিজে|আবার|ফিরছি)|আমার\\s*কাছে\\s*দাও`,
    'i'
  );
  if (
    ownerExplicitRegex.test(text) ||
    new RegExp(`\\b(?:ami|this\\s+is|i\\s*am|i'm)\\s+${escapeRegex(ownerLower)}\\b`, 'i').test(lower)
  ) {
    return {
      speakerType: 'owner',
      speakerName: cleanOwner,
      explicitlySwitched: currentSpeaker.type !== 'owner',
      reason: 'Owner identity confirmed from speech',
    };
  }

  // 2. Named guest introduction ("Ami Rifat bolchi", "This is Rahim", "I'm Tania")
  const namedPatterns: RegExp[] = [
    /(?:^|[,.\s])ami\s+([A-Z][a-z]{1,18}|[a-z]{3,16})\s+(?:bolchi|boltesi|kotha\s+bolchi)/i,
    /(?:^|[,.\s])(?:this\s+is|i\s*am|i'm|my\s+name\s+is)\s+([A-Z][a-z]{1,18}|[a-z]{3,16})(?:\s+speaking|\s+here|[.,!?]|$)/i,
    /আমি\s+([\u0980-\u09FF]{2,18})\s+(?:বলছি|কথা\s+বলছি)/,
  ];
  const nonNameStopwords = new Set([
    'nije',
    'nize',
    'ekhon',
    'ekta',
    'kotha',
    'valobashi',
    'bhalobashi',
    'tired',
    'happy',
    'sad',
    'fine',
    'good',
    'okay',
    'ok',
    'here',
    'back',
    'home',
    'free',
    'busy',
    'sorry',
    'talking',
    'speaking',
    'asking',
    'নিজে',
    'এখন',
    'ভালো',
    'খারাপ',
  ]);

  for (const pat of namedPatterns) {
    const m = text.match(pat);
    if (m?.[1]) {
      const candidate = m[1].trim();
      const candLower = candidate.toLowerCase();
      if (candLower === ownerLower) {
        return {
          speakerType: 'owner',
          speakerName: cleanOwner,
          explicitlySwitched: currentSpeaker.type !== 'owner',
          reason: 'Owner name matched',
        };
      }
      if (!nonNameStopwords.has(candLower)) {
        const formatted = candidate.charAt(0).toUpperCase() + candidate.slice(1);
        return {
          speakerType: 'guest',
          speakerName: formatted,
          explicitlySwitched:
            currentSpeaker.type !== 'guest' || currentSpeaker.name !== formatted,
          reason: `Detected speaker "${formatted}"`,
        };
      }
    }
  }

  // 3. Relationship / third-party guest cues ("amar friend kotha bolche", "onno kew bolche")
  const relationMap: Array<{ re: RegExp; label: string }> = [
    { re: /\b(amar|amr|my)\s+(friend|bondhu|dost)\b|আমার\s+বন্ধু/i, label: `${cleanOwner}'s Friend` },
    { re: /\b(amar|amr|my)\s+(bhai|vai|brother|bro)\b|আমার\s+ভাই/i, label: `${cleanOwner}'s Brother` },
    { re: /\b(amar|amr|my)\s+(bon|apu|sister|sis)\b|আমার\s+(?:বোন|আপু)/i, label: `${cleanOwner}'s Sister` },
    { re: /\b(amar|amr|my)\s+(ammu|ma|mom|mother)\b|আমার\s+(?:মা|আম্মু)/i, label: `${cleanOwner}'s Mom` },
    { re: /\b(amar|amr|my)\s+(abbu|baba|dad|father)\b|আমার\s+(?:বাবা|আব্বু)/i, label: `${cleanOwner}'s Dad` },
    {
      re: /\b(onno\s+kew|onno\s+ekjon|someone\s+else|guest\s+speaking|another\s+person)\b|অন্য\s+কেউ/i,
      label: 'Guest',
    },
  ];
  for (const rel of relationMap) {
    if (rel.re.test(text)) {
      return {
        speakerType: 'guest',
        speakerName: rel.label,
        explicitlySwitched:
          currentSpeaker.type !== 'guest' || currentSpeaker.name !== rel.label,
        reason: `Detected guest (${rel.label})`,
      };
    }
  }

  return {
    speakerType: currentSpeaker.type,
    speakerName: currentSpeaker.type === 'owner' ? cleanOwner : currentSpeaker.name || 'Guest',
    explicitlySwitched: false,
  };
}
