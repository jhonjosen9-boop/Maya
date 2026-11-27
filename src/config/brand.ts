import { PersonaId, PersonaProfile } from '../types/stonic';

export const BRAND_CONFIG = {
  defaultAppName: 'Nova AI',
  defaultAssistantName: 'Nova',
  version: 'v4.0.0',
  tagline: 'Ultimate Personal AI Companion',
  storagePrefix: 'nova_',
  legacyStoragePrefix: 'stonic_',
} as const;

export function resolveAppName(customAppName?: string | null): string {
  const clean = (customAppName || '').trim();
  return clean || BRAND_CONFIG.defaultAppName;
}

export function loadMigratedStorage<T>(suffix: string, fallback: T): T {
  try {
    const newKey = `${BRAND_CONFIG.storagePrefix}${suffix}`;
    const existing = localStorage.getItem(newKey);
    if (existing !== null) {
      return JSON.parse(existing) as T;
    }
    const legacyKey = `${BRAND_CONFIG.legacyStoragePrefix}${suffix}`;
    const legacyRaw = localStorage.getItem(legacyKey);
    if (legacyRaw !== null) {
      localStorage.setItem(newKey, legacyRaw);
      return JSON.parse(legacyRaw) as T;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function saveAppStorage<T>(suffix: string, value: T): void {
  try {
    localStorage.setItem(`${BRAND_CONFIG.storagePrefix}${suffix}`, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function migratePersonaId(raw: unknown): PersonaId {
  const val = typeof raw === 'string' ? raw.toLowerCase().trim() : '';
  return val === 'jarvis' ? 'jarvis' : 'gf';
}

export function mergePersonasWithDefaults(
  _saved: PersonaProfile[],
  defaults: PersonaProfile[]
): PersonaProfile[] {
  return defaults.filter((p) => p.id === 'gf' || p.id === 'jarvis');
}

let uniqueIdSeq = 0;

export function makeUniqueId(prefix: string): string {
  uniqueIdSeq += 1;
  return `${prefix}-${Date.now()}-${uniqueIdSeq}-${Math.random().toString(36).slice(2, 6)}`;
}

export function dedupeById<T extends { id: string }>(items: T[]): T[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  return items.map((item, idx) => {
    const baseId = item?.id ? String(item.id) : makeUniqueId('item');
    if (!seen.has(baseId)) {
      seen.add(baseId);
      return item.id === baseId ? item : { ...item, id: baseId };
    }
    let candidate = `${baseId}-dup${idx}`;
    while (seen.has(candidate)) {
      uniqueIdSeq += 1;
      candidate = `${baseId}-dup${uniqueIdSeq}`;
    }
    seen.add(candidate);
    return { ...item, id: candidate };
  });
}
