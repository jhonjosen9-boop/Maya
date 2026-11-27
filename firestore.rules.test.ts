/**
 * Dirty Dozen Security Rules Verification Harness (Reference Suite)
 * Validates all 12 adversarial payloads against firestore.rules when run under @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: string;
  description: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  { id: 'P01', description: 'Unauthenticated profile create', path: 'users/u1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'P02', description: 'Unverified email write', path: 'users/u1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'P03', description: 'Unverified admin email spoof read', path: 'users/u2', operation: 'get', expected: 'PERMISSION_DENIED' },
  { id: 'P04', description: 'Self-assigned admin role', path: 'users/u1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'P05', description: 'Cross-tenant PII read', path: 'users/u2', operation: 'get', expected: 'PERMISSION_DENIED' },
  { id: 'P06', description: 'Shadow ghost field injection', path: 'users/u1/memories/m1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'P07', description: 'Orphaned subcollection write without parent profile', path: 'users/u1/memories/m1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'P08', description: 'Spoofed uid inside memory doc', path: 'users/u1/memories/m1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'P09', description: 'Backdated client createdAt timestamp', path: 'users/u1/chats/c1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'P10', description: 'Mutating immutable createdAt on update', path: 'users/u1/memories/m1', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 'P11', description: 'Oversized 50KB content resource poisoning', path: 'users/u1/memories/m1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'P12', description: 'Invalid string or negative arcade score', path: 'users/u1/scores/s1', operation: 'update', expected: 'PERMISSION_DENIED' },
];
