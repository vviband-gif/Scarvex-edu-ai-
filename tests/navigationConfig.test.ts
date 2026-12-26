import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ALL_NAV_ITEMS,
  NAV_CATEGORIES,
  findCategoryForSection,
  findNavItem,
  loadExpandedCategories,
  matchesNavQuery,
  normalizeNavSection,
} from '../src/lib/navigationConfig';

const rootDir = process.cwd();

function extractUnionMembers(source: string, typeName: string): string[] {
  const re = new RegExp(`export type ${typeName} =([\\s\\S]*?);`);
  const match = source.match(re);
  assert.ok(match, `Could not find union type ${typeName}`);
  return [...match[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
}

function extractValidSections(source: string): string[] {
  const match = source.match(/const VALID_SECTIONS: NavSection\[\] = \[([\s\S]*?)\];/);
  assert.ok(match, 'Could not find VALID_SECTIONS in src/App.tsx');
  return [...match[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
}

test('defines the 15 top-level categories in logical order including SCARVEX Communication Hub', () => {
  const expectedLabels = [
    'Dashboard',
    'Study Hub',
    'AI Learning',
    '3D Labs',
    'Notes & Documents',
    'Exams & Assessments',
    'Flashcards & Revision',
    'AI Media Studio',
    'Classroom',
    'Planner & Productivity',
    'Gamification',
    'Library',
    'AI Assistant',
    'SCARVEX Communication Hub',
    'Profile & Account',
  ];
  assert.deepEqual(
    NAV_CATEGORIES.map((c) => c.label),
    expectedLabels,
  );
  for (const cat of NAV_CATEGORIES) {
    assert.ok(cat.items.length > 0, `Category ${cat.label} must not be empty`);
  }
});

test('maps every single NavSection route to exactly one category with zero duplicates', () => {
  const studyTypes = fs.readFileSync(path.join(rootDir, 'src', 'types', 'study.ts'), 'utf8');
  const appTsx = fs.readFileSync(path.join(rootDir, 'src', 'App.tsx'), 'utf8');

  const unionMembers = extractUnionMembers(studyTypes, 'NavSection');
  const validSections = new Set(extractValidSections(appTsx));

  // Every NavSection must be valid for reload persistence (including ar_lab)
  for (const sec of unionMembers) {
    assert.ok(validSections.has(sec), `NavSection '${sec}' missing from VALID_SECTIONS in src/App.tsx`);
  }

  // Zero duplicate IDs inside ALL_NAV_ITEMS
  const seen = new Set<string>();
  for (const item of ALL_NAV_ITEMS) {
    assert.ok(!seen.has(item.id), `Duplicate navigation item id '${item.id}'`);
    seen.add(item.id);
    assert.ok(unionMembers.includes(item.id), `Unknown nav id '${item.id}' not in NavSection`);
  }

  // Every NavSection must map to a canonical item (only 'gamification' is an alias of 'achievements')
  for (const sec of unionMembers) {
    const normalized = normalizeNavSection(sec as never);
    assert.ok(
      seen.has(normalized),
      `NavSection '${sec}' (normalized '${normalized}') is not mapped to any category`,
    );
  }

  assert.equal(findNavItem('gamification').id, 'achievements');
  assert.equal(findCategoryForSection('lab3d').id, 'labs_3d');
  assert.equal(findCategoryForSection('ar_lab').id, 'labs_3d');
  assert.equal(findCategoryForSection('vr_lab').id, 'labs_3d');
  assert.equal(findCategoryForSection('legal').id, 'profile');
  assert.equal(findCategoryForSection('settings').id, 'profile');
});

test('search matches category labels, item labels, and integrated subfeature keywords', () => {
  const checks: Array<[string, string]> = [
    ['Physics Lab', 'lab3d'],
    ['Chemistry Lab', 'lab3d'],
    ['Biology Lab', 'lab3d'],
    ['Hand Gesture', 'ar_lab'],
    ['Mock Exams', 'quizzes'],
    ['Spaced Repetition', 'flashcards'],
    ['PDF to Video', 'story_video_studio'],
    ['Parent Consent', 'legal'],
    ['Nap Timer', 'nap_alarm'],
    ['Website Locker', 'study_locker'],
    ['Certificate History', 'certificates'],
    ['Voice Assistant', 'assistant'],
  ];

  for (const [query, expectedId] of checks) {
    const hits = NAV_CATEGORIES.flatMap((cat) =>
      cat.items.filter((item) => matchesNavQuery(item, cat, query)).map((item) => item.id),
    );
    assert.ok(hits.includes(expectedId as never), `Query '${query}' should match '${expectedId}', got [${hits.join(', ')}]`);
  }
});

test('loadExpandedCategories defaults to expanding only the active route category', () => {
  assert.deepEqual(loadExpandedCategories('quizzes'), ['exams']);
  assert.deepEqual(loadExpandedCategories('lab3d'), ['labs_3d']);
  assert.deepEqual(loadExpandedCategories('dashboard'), ['dashboard']);
});
