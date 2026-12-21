import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeEmail, type DeviceEntry, type DevicePolicy } from './security.ts';

export interface AdminRecord {
  id: string;
  passwordHash: string;
  salt: string;
  updatedAt: string;
}

export type VideoCategory = 'daily' | 'extra';

export interface VideoRecord {
  id: string;
  category: VideoCategory;
  customLabel: string; // e.g., "Extra Class", "Demo", "Bonus" (used when category === 'extra')
  dayNumber: number;
  videoNumber: number;
  title: string;
  description: string;
  thumbnailUrl: string;
  videoAssetType: 'local' | 'external';
  videoAssetId: string; // filename in .data/videos or private HTTPS origin URL (NEVER sent to public API)
  duration: string;
  resolutionLabel: '1080p HD' | '4K UHD';
  qualities: string[];
  sortOrder: number;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientRecord {
  id: string;
  email: string; // normalized lowercase unique
  isGloballyUnlocked: boolean;
  maxDevices: number; // default 1
  devicePolicy: DevicePolicy; // 'replace_old' or 'block_new'
  devices: DeviceEntry[];
  accessVersion: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface ClientVideoAccessRecord {
  clientId: string;
  videoId: string;
  isUnlocked: boolean;
  updatedAt: string;
}

export interface AuthSessionRecord {
  id: string;
  userType: 'admin' | 'client';
  userId: string;
  email?: string;
  deviceHash?: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface OtpChallengeRecord {
  id: string;
  email: string;
  codeHash: string;
  attempts: number;
  expiresAt: string;
  createdAt: string;
}

export interface AppDatabase {
  admins: AdminRecord[];
  videos: VideoRecord[];
  clients: ClientRecord[];
  clientVideoAccess: ClientVideoAccessRecord[];
  authSessions: AuthSessionRecord[];
  otpChallenges: OtpChallengeRecord[];
  signingSecret: string;
}

function resolveDataDir(): string {
  if (process.env.DATA_DIR && process.env.DATA_DIR.trim()) {
    return path.resolve(process.env.DATA_DIR.trim());
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'tool-selling-courses-data');
  }
  return path.resolve(process.cwd(), '.data');
}

export const DATA_DIR = resolveDataDir();
export const VIDEOS_DIR = path.join(DATA_DIR, 'videos');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

export function ensureDataDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(VIDEOS_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true, mode: 0o700 });
}

function createEmptyDatabase(): AppDatabase {
  return {
    admins: [],
    videos: [],
    clients: [],
    clientVideoAccess: [],
    authSessions: [],
    otpChallenges: [],
    signingSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  };
}

let cachedDb: AppDatabase | null = null;

export function loadDatabase(): AppDatabase {
  if (cachedDb) return cachedDb;
  ensureDataDirs();

  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AppDatabase>;
      cachedDb = {
        admins: Array.isArray(parsed.admins) ? parsed.admins : [],
        videos: Array.isArray(parsed.videos)
          ? parsed.videos.map((v) => ({
              ...v,
              category: v.category === 'extra' ? 'extra' : 'daily',
              customLabel: typeof v.customLabel === 'string' ? v.customLabel : '',
            }))
          : [],
        clients: Array.isArray(parsed.clients)
          ? parsed.clients.map((c) => ({
              ...c,
              email: normalizeEmail(c.email),
              maxDevices: Math.max(1, Math.min(20, Number(c.maxDevices) || 1)),
              devicePolicy: c.devicePolicy === 'block_new' ? 'block_new' : 'replace_old',
              devices: Array.isArray(c.devices) ? c.devices : [],
              accessVersion: c.accessVersion || 1,
            }))
          : [],
        clientVideoAccess: Array.isArray(parsed.clientVideoAccess) ? parsed.clientVideoAccess : [],
        authSessions: Array.isArray(parsed.authSessions) ? parsed.authSessions : [],
        otpChallenges: Array.isArray(parsed.otpChallenges) ? parsed.otpChallenges : [],
        signingSecret:
          process.env.SESSION_SECRET ||
          (typeof parsed.signingSecret === 'string' && parsed.signingSecret.length >= 32
            ? parsed.signingSecret
            : crypto.randomBytes(32).toString('hex')),
      };
      return cachedDb;
    } catch (err) {
      console.error('Failed to read existing store, initializing clean store:', err);
    }
  }

  cachedDb = createEmptyDatabase();
  saveDatabase(cachedDb);
  return cachedDb;
}

export function saveDatabase(db: AppDatabase): void {
  ensureDataDirs();
  cachedDb = db;
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

export function pruneExpiredAuthRecords(db: AppDatabase): void {
  const nowMs = Date.now();
  db.authSessions = db.authSessions.filter((s) => Date.parse(s.expiresAt) > nowMs);
  db.otpChallenges = db.otpChallenges.filter((o) => Date.parse(o.expiresAt) > nowMs);
}
