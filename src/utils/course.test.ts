import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDayVideoLabel,
  formatLessonBadge,
  buildDeviceLabel,
  sortVideosSequentially,
  calculateUnlockProgress,
  filterClientsByQueryAndStatus,
  formatPlaybackTime,
  isValidCourseEmail,
} from './course';

test('formatDayVideoLabel formats cleanly', () => {
  assert.equal(formatDayVideoLabel(1, 1), 'DAY 1 · VIDEO 1');
  assert.equal(formatDayVideoLabel(4, 12), 'DAY 4 · VIDEO 12');
});

test('formatLessonBadge differentiates daily and extra classes', () => {
  assert.equal(formatLessonBadge({ category: 'daily', dayNumber: 2, videoNumber: 3 }), 'DAY 2 · VIDEO 3');
  assert.equal(formatLessonBadge({ category: 'extra', customLabel: 'Demo Video', dayNumber: 1, videoNumber: 1 }), 'DEMO VIDEO');
  assert.equal(formatLessonBadge({ category: 'extra', customLabel: '  ', dayNumber: 1, videoNumber: 1 }), 'EXTRA CLASS');
});

test('buildDeviceLabel returns readable OS and browser names', () => {
  assert.equal(
    buildDeviceLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36'),
    'Android Phone · Chrome'
  );
  assert.equal(
    buildDeviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36'),
    'Windows PC · Chrome'
  );
  assert.equal(
    buildDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Version/17.5 Mobile Safari/604.1'),
    'iPhone · Safari'
  );
});

test('sortVideosSequentially respects sortOrder then day/video', () => {
  const items = [
    { id: 'c', sortOrder: 2, dayNumber: 3, videoNumber: 3 },
    { id: 'a', sortOrder: 0, dayNumber: 1, videoNumber: 1 },
    { id: 'b', sortOrder: 1, dayNumber: 2, videoNumber: 2 },
  ];
  assert.deepEqual(
    sortVideosSequentially(items).map((i) => i.id),
    ['a', 'b', 'c']
  );
});

test('calculateUnlockProgress handles empty and partial sets', () => {
  assert.deepEqual(calculateUnlockProgress([]), { unlocked: 0, total: 0, percent: 0 });
  assert.deepEqual(
    calculateUnlockProgress([{ isUnlocked: true }, { isUnlocked: false }, { isUnlocked: true }, { isUnlocked: false }]),
    { unlocked: 2, total: 4, percent: 50 }
  );
});

test('filterClientsByQueryAndStatus filters accurately', () => {
  const clients = [
    { email: 'alice@studio.com', isGloballyUnlocked: true, unlockedCount: 6, lastLoginAt: '2026-12-01T00:00:00Z' },
    { email: 'bob@studio.com', isGloballyUnlocked: false, unlockedCount: 2, lastLoginAt: null },
    { email: 'carol@domain.com', isGloballyUnlocked: false, unlockedCount: 0, lastLoginAt: '2026-12-02T00:00:00Z' },
  ];
  assert.equal(filterClientsByQueryAndStatus(clients, '', 'all').length, 3);
  assert.equal(filterClientsByQueryAndStatus(clients, '', 'unlocked').length, 2);
  assert.equal(filterClientsByQueryAndStatus(clients, '', 'locked').length, 1);
  assert.equal(filterClientsByQueryAndStatus(clients, '', 'active').length, 2);
  assert.equal(filterClientsByQueryAndStatus(clients, 'studio', 'unlocked').length, 2);
  assert.equal(filterClientsByQueryAndStatus(clients, 'carol', 'locked').length, 1);
});

test('formatPlaybackTime formats mm:ss safely', () => {
  assert.equal(formatPlaybackTime(0), '0:00');
  assert.equal(formatPlaybackTime(65), '1:05');
  assert.equal(formatPlaybackTime(Number.NaN), '0:00');
  assert.equal(formatPlaybackTime(-5), '0:00');
});

test('isValidCourseEmail checks format strictly', () => {
  assert.equal(isValidCourseEmail('member@vesper.tv'), true);
  assert.equal(isValidCourseEmail('bad-email'), false);
});
