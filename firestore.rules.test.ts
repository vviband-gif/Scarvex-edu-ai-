/**
 * SCARVEX EDU AI — Firestore Rules Security Test Specification
 * Verifies that all 12 Dirty Dozen adversarial payloads defined in security_spec.md
 * are rejected by firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actorUid: string;
  emailVerified: boolean;
  operation: 'get' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-User Profile Read',
    actorUid: 'userB',
    emailVerified: true,
    operation: 'get',
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Note',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/notes/note_1',
    payload: {
      ownerId: 'userA',
      title: 'Test',
      subject: 'Physics',
      folder: 'Core',
      content: 'Body',
      tags: [],
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    actorUid: 'userA',
    emailVerified: false,
    operation: 'create',
    path: '/users/userA/notes/note_2',
    payload: {
      ownerId: 'userA',
      title: 'Unverified',
      subject: 'Math',
      folder: 'Core',
      content: 'Body',
      tags: [],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity Spoofing',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/notes/note_3',
    payload: {
      ownerId: 'userB',
      title: 'Spoof',
      subject: 'Math',
      folder: 'Core',
      content: 'Body',
      tags: [],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'ID Poisoning',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/notes/bad$id!!',
    payload: {
      ownerId: 'userA',
      title: 'Poison',
      subject: 'Math',
      folder: 'Core',
      content: 'Body',
      tags: [],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Oversized Content Exhaustion',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/notes/note_big',
    payload: {
      ownerId: 'userA',
      title: 'Huge',
      subject: 'Math',
      folder: 'Core',
      content: 'x'.repeat(45000),
      tags: [],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unbounded Array Injection',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/notes/note_tags',
    payload: {
      ownerId: 'userA',
      title: 'Many Tags',
      subject: 'Math',
      folder: 'Core',
      content: 'Body',
      tags: Array.from({ length: 20 }, (_, i) => `tag_${i}`),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned Flashcard Write',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/decks/missing_deck/cards/card_1',
    payload: {
      ownerId: 'userA',
      deckId: 'missing_deck',
      front: 'Q',
      back: 'A',
      hint: '',
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextDueAt: 1700000000000,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable createdAt Tampering',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: '/users/userA/notes/note_1',
    payload: {
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/studyEvents/evt_1',
    payload: {
      ownerId: 'userA',
      title: 'Block',
      subject: 'Math',
      date: '2026-12-09',
      startTime: '10:00',
      durationMin: 30,
      completed: false,
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning on Leaderboard XP',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: '/leaderboard/userA',
    payload: {
      xp: -500,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-User Leaderboard Write',
    actorUid: 'userB',
    emailVerified: true,
    operation: 'update',
    path: '/leaderboard/userA',
    payload: {
      xp: 999999,
    },
    expected: 'PERMISSION_DENIED',
  },
];
