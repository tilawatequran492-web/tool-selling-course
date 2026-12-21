import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  normalizeEmail,
  isValidEmail,
  hashPassword,
  verifyPassword,
  signPlaybackToken,
  verifyPlaybackToken,
  canClientAccessVideo,
  isPathInsideDir,
  isSafeHttpUrl,
  RateLimiter,
  evaluateDeviceLogin,
} from './security';

test('normalizeEmail trims and lowercases strictly', () => {
  assert.equal(normalizeEmail('  Alice.Smith@Example.COM  '), 'alice.smith@example.com');
  assert.equal(normalizeEmail(''), '');
});

test('isValidEmail validates format properly', () => {
  assert.equal(isValidEmail('student@example.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidEmail(''), false);
});

test('scrypt password hashing verifies correct password and rejects wrong password', () => {
  const { hash, salt } = hashPassword('StrongPass!2026');
  assert.equal(verifyPassword('StrongPass!2026', hash, salt), true);
  assert.equal(verifyPassword('WrongPass!2026', hash, salt), false);
});

test('HMAC playback tokens validate deviceHash, expire, and reject tampering', () => {
  const secret = 'test-signing-secret-key-12345';
  const now = 1_700_000_000_000;
  const token = signPlaybackToken(
    {
      videoId: 'vid_1',
      clientId: 'cli_1',
      email: 'student@example.com',
      sessionId: 'sess_1',
      deviceHash: 'devhash_abc',
      accessVersion: 2,
      quality: '1080p',
      exp: now + 60_000,
    },
    secret
  );

  const valid = verifyPlaybackToken(token, secret, now + 10_000);
  assert.ok(valid);
  assert.equal(valid.deviceHash, 'devhash_abc');
  assert.equal(verifyPlaybackToken(token, secret, now + 60_001), null);
  assert.equal(verifyPlaybackToken(token, 'other-secret', now + 10_000), null);
});

test('evaluateDeviceLogin enforces single-device replace_old policy', () => {
  const t1 = '2026-12-21T10:00:00.000Z';
  const t2 = '2026-12-21T10:05:00.000Z';
  const first = evaluateDeviceLogin({
    existingDevices: [],
    deviceHash: 'hash_phone1',
    deviceLabel: 'Android · Chrome',
    maxDevices: 1,
    policy: 'replace_old',
    nowIso: t1,
    newDeviceId: 'd1',
  });
  assert.equal(first.allowed, true);
  assert.equal(first.registeredNew, true);
  assert.equal(first.blockedDeviceIds.length, 0);

  // New phone logs in -> old phone gets blocked automatically
  const second = evaluateDeviceLogin({
    existingDevices: first.updatedDevices,
    deviceHash: 'hash_phone2',
    deviceLabel: 'iPhone · Safari',
    maxDevices: 1,
    policy: 'replace_old',
    nowIso: t2,
    newDeviceId: 'd2',
  });
  assert.equal(second.allowed, true);
  assert.deepEqual(second.blockedDeviceIds, ['d1']);
  assert.equal(second.updatedDevices.find((d) => d.id === 'd1')?.blocked, true);
  assert.equal(second.updatedDevices.find((d) => d.id === 'd2')?.blocked, false);

  // Blocked old phone cannot log back in
  const retryOld = evaluateDeviceLogin({
    existingDevices: second.updatedDevices,
    deviceHash: 'hash_phone1',
    deviceLabel: 'Android · Chrome',
    maxDevices: 1,
    policy: 'replace_old',
    nowIso: '2026-12-21T10:06:00.000Z',
    newDeviceId: 'd3',
  });
  assert.equal(retryOld.allowed, false);
});

test('evaluateDeviceLogin enforces block_new policy and maxDevices limit', () => {
  const step1 = evaluateDeviceLogin({
    existingDevices: [],
    deviceHash: 'h1',
    deviceLabel: 'Laptop',
    maxDevices: 2,
    policy: 'block_new',
    nowIso: '2026-12-21T10:00:00.000Z',
    newDeviceId: 'd1',
  });
  assert.equal(step1.allowed, true);

  const step2 = evaluateDeviceLogin({
    existingDevices: step1.updatedDevices,
    deviceHash: 'h2',
    deviceLabel: 'Phone',
    maxDevices: 2,
    policy: 'block_new',
    nowIso: '2026-12-21T10:01:00.000Z',
    newDeviceId: 'd2',
  });
  assert.equal(step2.allowed, true);

  const step3 = evaluateDeviceLogin({
    existingDevices: step2.updatedDevices,
    deviceHash: 'h3',
    deviceLabel: 'Tablet',
    maxDevices: 2,
    policy: 'block_new',
    nowIso: '2026-12-21T10:02:00.000Z',
    newDeviceId: 'd3',
  });
  assert.equal(step3.allowed, false);
});

test('canClientAccessVideo enforces strict global and per-video locks', () => {
  const grants = [{ clientId: 'c1', videoId: 'v1', isUnlocked: true }];
  assert.equal(canClientAccessVideo(null, 'v1', grants), false);
  const partial = { id: 'c1', email: 'a@b.com', isGloballyUnlocked: false, accessVersion: 1 };
  assert.equal(canClientAccessVideo(partial, 'v1', grants), true);
  assert.equal(canClientAccessVideo(partial, 'v2', grants), false);
});

test('isPathInsideDir and isSafeHttpUrl guard boundaries', () => {
  const base = path.resolve('/tmp/uploads');
  assert.equal(isPathInsideDir(path.join(base, 'a.jpg'), base), true);
  assert.equal(isPathInsideDir(path.join(base, '../x'), base), false);
  assert.equal(isSafeHttpUrl('https://cdn.example.com/v.mp4'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('http://127.0.0.1/internal'), false);
});

test('RateLimiter blocks after maxAttempts', () => {
  const limiter = new RateLimiter(2, 1000);
  assert.equal(limiter.recordFailure('k', 100).blocked, false);
  assert.equal(limiter.recordFailure('k', 200).blocked, true);
  assert.equal(limiter.isBlocked('k', 300), true);
});
