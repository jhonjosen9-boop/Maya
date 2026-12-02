import { MemoryCategory, MemoryItem } from '../types/stonic';

export interface MemoryTopicItem {
  word: string;
  normalized: string;
  count: number;
  memoryCount: number;
  pinnedHits: number;
  score: number;
  weightRatio: number;
  fontSizePx: number;
  dominantCategory: MemoryCategory;
  memoryIds: string[];
  offsetY: number;
}

export interface MemoryInsightsData {
  topics: MemoryTopicItem[];
  totalMemories: number;
  pinnedCount: number;
  uniqueTopicCount: number;
  topTopic: MemoryTopicItem | null;
  categoryCounts: Record<MemoryCategory, number>;
}

const STOPWORDS = new Set([
  // English stopwords
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'by', 'can', 'could',
  'did', 'do', 'does', 'doing', 'done', 'during', 'each', 'for', 'from', 'get', 'gets',
  'got', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'him', 'his',
  'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'like', 'likes', 'liked',
  'love', 'loves', 'made', 'make', 'makes', 'may', 'me', 'more', 'most', 'my', 'near',
  'need', 'needs', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'one', 'only', 'or',
  'other', 'our', 'out', 'over', 'own', 'prefer', 'prefers', 'preferred', 'really',
  'said', 'say', 'says', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the',
  'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to',
  'too', 'under', 'up', 'us', 'use', 'used', 'user', 'users', 'using', 'very', 'want',
  'wants', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'why',
  'will', 'with', 'would', 'you', 'your', 'yours', 'often', 'always', 'usually', 'also',
  // Bangla stopwords
  'আমি', 'তুমি', 'আমার', 'তোমার', 'আমাদের', 'তোমাদের', 'সে', 'তার', 'তাদের', 'এই', 'সেই',
  'ওই', 'এবং', 'আর', 'অথবা', 'কিন্তু', 'যদি', 'তবে', 'তাই', 'কারণ', 'জন্য', 'থেকে', 'সাথে',
  'সঙ্গে', 'দিয়ে', 'দিয়ে', 'করে', 'করা', 'হয়', 'হয়', 'হয়ে', 'হয়ে', 'ছিল', 'আছে', 'নেই',
  'না', 'নয়', 'নয়', 'খুব', 'অনেক', 'কিছু', 'একটা', 'একটি', 'সব', 'কোনো', 'কখনো', 'যে',
  'যা', 'যাকে', 'কি', 'কী', 'কেন', 'কেমন', 'কোথায়', 'কোথায়', 'পছন্দ', 'ভালো', 'ভালোবাসে',
  // Banglish filler words
  'ami', 'tumi', 'amar', 'tomar', 'kore', 'koro', 'korbo', 'ache', 'nai', 'khub', 'ektu',
  'aro', 'kintu', 'ar', 'ba', 'oi', 'ei', 'eta', 'ota', 'jodi', 'tobe', 'kotha', 'bolche',
]);

export const CATEGORY_STYLE: Record<
  MemoryCategory,
  { label: string; textClass: string; chipClass: string; barColor: string }
> = {
  profile: {
    label: 'Profile',
    textClass: 'text-sky-300',
    chipClass: 'text-sky-300 hover:text-sky-200 hover:bg-sky-500/12',
    barColor: '#38bdf8',
  },
  preference: {
    label: 'Preference',
    textClass: 'text-rose-300',
    chipClass: 'text-rose-300 hover:text-rose-200 hover:bg-rose-500/12',
    barColor: '#fb7185',
  },
  routine: {
    label: 'Routine',
    textClass: 'text-emerald-300',
    chipClass: 'text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/12',
    barColor: '#34d399',
  },
  project: {
    label: 'Project',
    textClass: 'text-cyan-300',
    chipClass: 'text-cyan-300 hover:text-cyan-200 hover:bg-cyan-500/12',
    barColor: '#22d3ee',
  },
  note: {
    label: 'Note',
    textClass: 'text-amber-300',
    chipClass: 'text-amber-300 hover:text-amber-200 hover:bg-amber-500/12',
    barColor: '#fbbf24',
  },
};

function tokenizeMemoryText(text: string): string[] {
  const matches = text.match(/[\u0980-\u09FF]+|[a-zA-Z][a-zA-Z0-9'-]*/g);
  if (!matches) return [];
  return matches
    .map((t) => t.replace(/^['-]+|['-]+$/g, ''))
    .filter((t) => {
      if (!t) return false;
      const isBangla = /[\u0980-\u09FF]/.test(t);
      const minLen = isBangla ? 2 : 3;
      if (t.length < minLen) return false;
      return !STOPWORDS.has(t.toLowerCase());
    });
}

function formatTopicDisplay(raw: string): string {
  if (/[\u0980-\u09FF]/.test(raw)) return raw;
  if (raw === raw.toUpperCase() && raw.length <= 5) return raw;
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function buildMemoryInsights(memories: MemoryItem[], maxTopics = 34): MemoryInsightsData {
  const categoryCounts: Record<MemoryCategory, number> = {
    profile: 0,
    preference: 0,
    routine: 0,
    project: 0,
    note: 0,
  };

  let pinnedCount = 0;

  type Accumulator = {
    displayCounts: Map<string, number>;
    count: number;
    memoryIds: Set<string>;
    pinnedHits: number;
    catHits: Record<MemoryCategory, number>;
  };

  const topicMap = new Map<string, Accumulator>();

  for (const item of memories) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
    if (item.pinned) pinnedCount += 1;

    const tokens = tokenizeMemoryText(item.content);
    for (const token of tokens) {
      const normalized = token.toLowerCase();
      let entry = topicMap.get(normalized);
      if (!entry) {
        entry = {
          displayCounts: new Map(),
          count: 0,
          memoryIds: new Set(),
          pinnedHits: 0,
          catHits: {
            profile: 0,
            preference: 0,
            routine: 0,
            project: 0,
            note: 0,
          },
        };
        topicMap.set(normalized, entry);
      }

      entry.count += 1;
      entry.displayCounts.set(token, (entry.displayCounts.get(token) || 0) + 1);
      if (!entry.memoryIds.has(item.id)) {
        entry.memoryIds.add(item.id);
        if (item.pinned) entry.pinnedHits += 1;
      }
      entry.catHits[item.category] += 1;
    }
  }

  const rawList: Omit<MemoryTopicItem, 'weightRatio' | 'fontSizePx' | 'offsetY'>[] = [];

  for (const [normalized, acc] of topicMap.entries()) {
    let bestDisplay = normalized;
    let bestDisplayHits = -1;
    for (const [form, hits] of acc.displayCounts.entries()) {
      if (hits > bestDisplayHits) {
        bestDisplayHits = hits;
        bestDisplay = form;
      }
    }

    let dominantCategory: MemoryCategory = 'note';
    let bestCatHits = -1;
    (Object.keys(acc.catHits) as MemoryCategory[]).forEach((cat) => {
      if (acc.catHits[cat] > bestCatHits) {
        bestCatHits = acc.catHits[cat];
        dominantCategory = cat;
      }
    });

    const memoryCount = acc.memoryIds.size;
    const score = acc.count + memoryCount * 0.8 + acc.pinnedHits * 0.75;

    rawList.push({
      word: formatTopicDisplay(bestDisplay),
      normalized,
      count: acc.count,
      memoryCount,
      pinnedHits: acc.pinnedHits,
      score,
      dominantCategory,
      memoryIds: Array.from(acc.memoryIds),
    });
  }

  rawList.sort((a, b) => b.score - a.score || b.count - a.count || a.word.localeCompare(b.word));

  const selected = rawList.slice(0, maxTopics);
  const maxScore = selected[0]?.score ?? 1;
  const minScore = selected[selected.length - 1]?.score ?? 1;
  const span = Math.max(0.001, maxScore - minScore);

  const scaled = selected.map((item, idx) => {
    const ratio = selected.length === 1 ? 1 : (item.score - minScore) / span;
    const fontSizePx = Math.round(13 + Math.pow(ratio, 0.78) * 18);
    // Gentle organic vertical stagger that never overlaps
    const offsetPattern = [0, -3, 2, -2, 3, -1];
    return {
      ...item,
      weightRatio: ratio,
      fontSizePx,
      offsetY: offsetPattern[idx % offsetPattern.length],
    };
  });

  // Arrange highest-weight words near center by alternating left/right insertion
  const cloudOrdered: MemoryTopicItem[] = [];
  scaled.forEach((item, idx) => {
    if (idx % 2 === 0) {
      cloudOrdered.push(item);
    } else {
      cloudOrdered.unshift(item);
    }
  });

  return {
    topics: cloudOrdered,
    totalMemories: memories.length,
    pinnedCount,
    uniqueTopicCount: rawList.length,
    topTopic: scaled[0] ?? null,
    categoryCounts,
  };
}
