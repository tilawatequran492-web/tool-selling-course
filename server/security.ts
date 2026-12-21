import crypto from 'node:crypto';
import path from 'node:path';

export interface PlaybackTokenPayload {
  videoId: string;
  clientId: string;
  email: string;
  sessionId: string;
  deviceHash: string;
  accessVersion: number;
  quality: string;
  exp: number;
}

export type DevicePolicy = 'replace_old' | 'block_new';

export interface DeviceEntry {
  id: string;
  deviceHash: string;
  label: string;
  firstSeenAt: string;
  lastSeenAt: string;
  blocked: boolean;
}

export interface DeviceCheckResult {
  allowed: boolean;
  reason?: string;
  blockedDeviceIds: string[];
  updatedDevices: DeviceEntry[];
  registeredNew: boolean;
}

export function evaluateDeviceLogin(params: {
  existingDevices: DeviceEntry[];
  deviceHash: string;
  deviceLabel: string;
  maxDevices: number;
  policy: DevicePolicy;
  nowIso: string;
  newDeviceId: string;
}): DeviceCheckResult {
  const max = Math.max(1, Math.min(20, Math.floor(params.maxDevices || 1)));
  const devices = params.existingDevices.map((d) => ({ ...d }));
  const existing = devices.find((d) => d.deviceHash === params.deviceHash);

  if (existing) {
    if (existing.blocked) {
      return {
        allowed: false,
        reason: 'This device has been blocked by the administrator. Sign in from an approved device.',
        blockedDeviceIds: [],
        updatedDevices: devices,
        registeredNew: false,
      };
    }
    existing.lastSeenAt = params.nowIso;
    if (params.deviceLabel) existing.label = params.deviceLabel;
    return {
      allowed: true,
      blockedDeviceIds: [],
      updatedDevices: devices,
      registeredNew: false,
    };
  }

  const activeDevices = devices
    .filter((d) => !d.blocked)
    .sort((a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt));

  if (activeDevices.length < max) {
    devices.push({
      id: params.newDeviceId,
      deviceHash: params.deviceHash,
      label: params.deviceLabel || 'Unknown device',
      firstSeenAt: params.nowIso,
      lastSeenAt: params.nowIso,
      blocked: false,
    });
    return {
      allowed: true,
      blockedDeviceIds: [],
      updatedDevices: devices,
      registeredNew: true,
    };
  }

  // At or over maxDevices
  if (params.policy === 'block_new') {
    return {
      allowed: false,
      reason: `Device limit reached (${max}). This account is locked to its existing device${max > 1 ? 's' : ''}.`,
      blockedDeviceIds: [],
      updatedDevices: devices,
      registeredNew: false,
    };
  }

  // replace_old: block oldest active device(s) to make room for this new device
  const toBlockCount = activeDevices.length - max + 1;
  const blockedDeviceIds: string[] = [];
  for (let i = 0; i < toBlockCount; i++) {
    const target = devices.find((d) => d.id === activeDevices[i].id);
    if (target) {
      target.blocked = true;
      blockedDeviceIds.push(target.id);
    }
  }
  devices.push({
    id: params.newDeviceId,
    deviceHash: params.deviceHash,
    label: params.deviceLabel || 'Unknown device',
    firstSeenAt: params.nowIso,
    lastSeenAt: params.nowIso,
    blocked: false,
  });

  return {
    allowed: true,
    blockedDeviceIds,
    updatedDevices: devices,
    registeredNew: true,
  };
}

export interface ClientAccessRecord {
  id: string;
  email: string;
  isGloballyUnlocked: boolean;
  accessVersion: number;
}

export interface VideoAccessGrant {
  clientId: string;
  videoId: string;
  isUnlocked: boolean;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized || normalized.length > 254) return false;
  return EMAIL_REGEX.test(normalized);
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  if (!password || !expectedHash || !salt) return false;
  try {
    const { hash } = hashPassword(password, salt);
    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateOtpCode(): string {
  const num = crypto.randomInt(0, 1000000);
  return String(num).padStart(6, '0');
}

export function signPlaybackToken(payload: PlaybackTokenPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyPlaybackToken(
  token: string,
  secret: string,
  nowMs = Date.now()
): PlaybackTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');

  const sigA = Buffer.from(providedSig, 'utf8');
  const sigB = Buffer.from(expectedSig, 'utf8');
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as PlaybackTokenPayload;
    if (
      !parsed ||
      typeof parsed.videoId !== 'string' ||
      typeof parsed.clientId !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.sessionId !== 'string' ||
      typeof parsed.deviceHash !== 'string' ||
      typeof parsed.accessVersion !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= nowMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function canClientAccessVideo(
  client: ClientAccessRecord | null | undefined,
  videoId: string,
  grants: VideoAccessGrant[]
): boolean {
  if (!client) return false;
  if (client.isGloballyUnlocked) return true;
  const match = grants.find((g) => g.clientId === client.id && g.videoId === videoId);
  return Boolean(match && match.isUnlocked);
}

export function isPathInsideDir(targetPath: string, baseDir: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget === resolvedBase) return false;
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  if (rawUrl.startsWith('/')) {
    return !rawUrl.startsWith('//') && !rawUrl.includes('..');
  }
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const host = url.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class RateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;

  constructor(maxAttempts: number, windowMs: number) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  private prune(key: string, nowMs: number): number[] {
    const entries = this.buckets.get(key) || [];
    const cutoff = nowMs - this.windowMs;
    const valid = entries.filter((ts) => ts > cutoff);
    if (valid.length === 0) {
      this.buckets.delete(key);
    } else {
      this.buckets.set(key, valid);
    }
    return valid;
  }

  isBlocked(key: string, nowMs = Date.now()): boolean {
    const entries = this.prune(key, nowMs);
    return entries.length >= this.maxAttempts;
  }

  recordFailure(key: string, nowMs = Date.now()): { blocked: boolean; remaining: number; retryAfterSeconds: number } {
    const entries = this.prune(key, nowMs);
    entries.push(nowMs);
    this.buckets.set(key, entries);
    const remaining = Math.max(0, this.maxAttempts - entries.length);
    const oldest = entries[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
    return {
      blocked: entries.length >= this.maxAttempts,
      remaining,
      retryAfterSeconds,
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}
