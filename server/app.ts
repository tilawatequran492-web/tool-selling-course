import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeEmail,
  isValidEmail,
  hashPassword,
  verifyPassword,
  timingSafeStringEqual,
  sha256Hex,
  generateToken,
  generateOtpCode,
  signPlaybackToken,
  verifyPlaybackToken,
  canClientAccessVideo,
  evaluateDeviceLogin,
  isPathInsideDir,
  isSafeHttpUrl,
  RateLimiter,
} from './security.ts';
import {
  loadDatabase,
  saveDatabase,
  pruneExpiredAuthRecords,
  VIDEOS_DIR,
  UPLOADS_DIR,
  type AppDatabase,
  type AuthSessionRecord,
  type ClientRecord,
  type VideoRecord,
} from './store.ts';

const ADMIN_COOKIE = 'va_admin_session';
const CLIENT_COOKIE = 'va_client_session';
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const CLIENT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const PLAYBACK_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes

const adminLoginLimiter = new RateLimiter(5, 15 * 60 * 1000);
const otpRequestLimiter = new RateLimiter(5, 15 * 60 * 1000);
const otpVerifyLimiter = new RateLimiter(8, 15 * 60 * 1000);

async function sendOtpEmail(email: string, code: string): Promise<{ delivered: boolean; mode: 'email' | 'preview' }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || '').trim();
  if (!apiKey || !from) {
    return { delivered: false, mode: 'preview' };
  }

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: 'Your Tool Selling Courses Login Code',
        html: `<div style="font-family:Inter,sans-serif;background:#070512;color:#ffffff;padding:32px;border-radius:16px;max-width:480px">
          <h2 style="margin:0 0 12px;color:#ffffff">Tool Selling Courses</h2>
          <p style="margin:0 0 20px;color:#A39CB8;font-size:14px">Use this 6-digit verification code to sign in. It expires in 10 minutes.</p>
          <div style="background:#100B22;border:1px solid #231A40;padding:18px;border-radius:12px;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:#9B82FF">${code}</div>
        </div>`,
      }),
    });
    if (!resp.ok) {
      console.error('Resend email delivery failed with status:', resp.status);
      return { delivered: false, mode: 'preview' };
    }
    return { delivered: true, mode: 'email' };
  } catch (err) {
    console.error('Resend email error:', err);
    return { delivered: false, mode: 'preview' };
  }
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

function setSessionCookie(req: Request, res: Response, name: string, token: string, maxAgeMs: number): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response, name: string): void {
  const secure = isHttpsRequest(req);
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function extractToken(req: Request, cookieName: string): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieVal = req.cookies?.[cookieName];
  if (typeof cookieVal === 'string' && cookieVal.trim()) {
    return cookieVal.trim();
  }
  return null;
}

function verifyCsrfProtection(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (req.headers['x-requested-with'] === 'VesperApp') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (typeof origin === 'string' && typeof host === 'string') {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) {
        next();
        return;
      }
    } catch {
      // deny below
    }
  }
  res.status(403).json({ error: 'Request origin check failed.' });
}

function findActiveSession(db: AppDatabase, token: string | null, userType: 'admin' | 'client'): AuthSessionRecord | null {
  if (!token) return null;
  const hash = sha256Hex(token);
  const nowMs = Date.now();
  return (
    db.authSessions.find(
      (s) => s.userType === userType && s.tokenHash === hash && Date.parse(s.expiresAt) > nowMs
    ) || null
  );
}

function getClientRecordByEmail(db: AppDatabase, email: string): ClientRecord | null {
  const norm = normalizeEmail(email);
  if (!norm) return null;
  return db.clients.find((c) => c.email === norm) || null;
}

function isSessionDeviceAllowed(client: ClientRecord | null, session: AuthSessionRecord | null): boolean {
  if (!session) return false;
  if (!client) return true;
  if (!session.deviceHash) return false;
  const device = client.devices.find((d) => d.deviceHash === session.deviceHash);
  return Boolean(device && !device.blocked);
}

function hasVideoAsset(video: VideoRecord): boolean {
  if (!video.videoAssetId) return false;
  if (video.videoAssetType === 'external') return isSafeHttpUrl(video.videoAssetId);
  const safeName = path.basename(video.videoAssetId);
  const filePath = path.resolve(VIDEOS_DIR, safeName);
  return isPathInsideDir(filePath, VIDEOS_DIR) && fs.existsSync(filePath);
}

function toPublicCourse(video: VideoRecord, client: ClientRecord | null, db: AppDatabase) {
  return {
    id: video.id,
    category: video.category === 'extra' ? 'extra' : 'daily',
    customLabel: video.customLabel || '',
    dayNumber: video.dayNumber,
    videoNumber: video.videoNumber,
    title: video.title,
    description: video.description,
    thumbnailUrl: video.thumbnailUrl,
    duration: video.duration,
    resolutionLabel: video.resolutionLabel,
    qualities: video.qualities,
    sortOrder: video.sortOrder,
    isPublished: video.isPublished,
    hasVideo: hasVideoAsset(video),
    isUnlocked: canClientAccessVideo(client, video.id, db.clientVideoAccess),
  };
}

function getEnvAdminPassword(): string {
  const raw = process.env.ADMIN_PASSWORD;
  return typeof raw === 'string' ? raw.trim() : '';
}

function verifyAdminPassword(db: AppDatabase, password: string): boolean {
  const envPass = getEnvAdminPassword();
  if (envPass) {
    return timingSafeStringEqual(password, envPass);
  }
  const admin = db.admins[0];
  if (!admin) return false;
  return verifyPassword(password, admin.passwordHash, admin.salt);
}

const THUMB_EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const VIDEO_EXT_MAP: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const thumbUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true, mode: 0o700 });
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = THUMB_EXT_MAP[file.mimetype] || '.jpg';
      cb(null, `thumb_${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!THUMB_EXT_MAP[file.mimetype]) {
      cb(new Error('Only JPG, PNG, or WebP thumbnails are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(VIDEOS_DIR, { recursive: true, mode: 0o700 });
      cb(null, VIDEOS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = VIDEO_EXT_MAP[file.mimetype] || '.mp4';
      cb(null, `video_${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!VIDEO_EXT_MAP[file.mimetype]) {
      cb(new Error('Only MP4, WebM, or MOV video files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const db = loadDatabase();
  const token = extractToken(req, ADMIN_COOKIE);
  const session = findActiveSession(db, token, 'admin');
  if (!session) {
    res.status(401).json({ error: 'Admin login required.' });
    return;
  }
  (req as Request & { adminSession?: AuthSessionRecord }).adminSession = session;
  next();
}

function getAuthenticatedClientSession(req: Request, db: AppDatabase): AuthSessionRecord | null {
  const token = extractToken(req, CLIENT_COOKIE);
  const session = findActiveSession(db, token, 'client');
  if (!session?.email) return null;
  const client = getClientRecordByEmail(db, session.email);
  if (client && !isSessionDeviceAllowed(client, session)) {
    return null;
  }
  return session;
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  loadDatabase();

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', verifyCsrfProtection);

  // ── Public Course Catalog (NO video URLs ever returned) ──────────────
  app.get('/api/courses', (req, res) => {
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    const clientSession = getAuthenticatedClientSession(req, db);
    const client = clientSession?.email ? getClientRecordByEmail(db, clientSession.email) : null;

    const published = db.videos
      .filter((v) => v.isPublished)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.dayNumber - b.dayNumber || a.videoNumber - b.videoNumber)
      .map((v) => toPublicCourse(v, client, db));

    res.json({
      videos: published,
      client: clientSession?.email
        ? {
            email: clientSession.email,
            isApproved: Boolean(
              client && (client.isGloballyUnlocked || db.clientVideoAccess.some((g) => g.clientId === client.id && g.isUnlocked))
            ),
            isGloballyUnlocked: Boolean(client?.isGloballyUnlocked),
            maxDevices: client?.maxDevices || 1,
            activeDeviceCount: client ? client.devices.filter((d) => !d.blocked).length : 1,
          }
        : null,
    });
  });

  // ── Client Authentication (Admin-Gated Email OTP + Device Lock) ──────
  app.get('/api/auth/me', (req, res) => {
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    const session = getAuthenticatedClientSession(req, db);
    if (!session?.email) {
      res.json({ user: null });
      return;
    }
    const client = getClientRecordByEmail(db, session.email);
    const unlockedCount = db.videos.filter(
      (v) => v.isPublished && canClientAccessVideo(client, v.id, db.clientVideoAccess)
    ).length;

    res.json({
      user: {
        email: session.email,
        isApproved: unlockedCount > 0,
        isGloballyUnlocked: Boolean(client?.isGloballyUnlocked),
        unlockedCount,
        totalPublished: db.videos.filter((v) => v.isPublished).length,
        maxDevices: client?.maxDevices || 1,
        activeDeviceCount: client ? client.devices.filter((d) => !d.blocked).length : 1,
      },
    });
  });

  app.post('/api/auth/request-otp', async (req, res) => {
    const ip = getClientIp(req);
    const email = normalizeEmail(typeof req.body?.email === 'string' ? req.body.email : '');
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const rateKey = `otp_req:${ip}:${email}`;
    if (otpRequestLimiter.isBlocked(rateKey)) {
      res.status(429).json({ error: 'Too many code requests. Please wait 15 minutes and try again.' });
      return;
    }

    const db = loadDatabase();
    pruneExpiredAuthRecords(db);

    // STRICT: Only allow OTP code generation for emails already approved by the admin
    const client = getClientRecordByEmail(db, email);
    const hasGrant =
      client && (client.isGloballyUnlocked || db.clientVideoAccess.some((g) => g.clientId === client.id && g.isUnlocked));
    if (!client) {
      otpRequestLimiter.recordFailure(rateKey);
      res.status(403).json({
        error: 'This email does not have access yet. Ask the admin to approve your email first.',
      });
      return;
    }
    if (!hasGrant) {
      otpRequestLimiter.recordFailure(rateKey);
      res.status(403).json({
        error: 'Your email is added, but no videos are unlocked yet. Ask the admin to activate access.',
      });
      return;
    }

    const code = generateOtpCode();
    const nowIso = new Date().toISOString();
    const challenge = {
      id: `otp_${crypto.randomUUID()}`,
      email,
      codeHash: sha256Hex(`${email}:${code}:${db.signingSecret}`),
      attempts: 0,
      expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString(),
      createdAt: nowIso,
    };

    db.otpChallenges = db.otpChallenges.filter((c) => c.email !== email);
    db.otpChallenges.push(challenge);
    saveDatabase(db);

    const emailResult = await sendOtpEmail(email, code);
    res.json({
      sent: true,
      email,
      deliveryMode: emailResult.mode,
      ...(emailResult.delivered ? {} : { previewCode: code }),
    });
  });

  app.post('/api/auth/verify-otp', (req, res) => {
    const ip = getClientIp(req);
    const email = normalizeEmail(typeof req.body?.email === 'string' ? req.body.email : '');
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string' && req.body.deviceLabel.trim()
        ? req.body.deviceLabel.trim().slice(0, 80)
        : 'Browser Device';

    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter your email and the 6-digit verification code.' });
      return;
    }
    if (!rawDeviceId || rawDeviceId.length < 8 || rawDeviceId.length > 128) {
      res.status(400).json({ error: 'Missing valid device identifier. Please refresh and try again.' });
      return;
    }

    const rateKey = `otp_verify:${ip}:${email}`;
    if (otpVerifyLimiter.isBlocked(rateKey)) {
      res.status(429).json({ error: 'Too many invalid attempts. Please request a new code later.' });
      return;
    }

    const db = loadDatabase();
    pruneExpiredAuthRecords(db);

    const client = getClientRecordByEmail(db, email);
    if (!client) {
      res.status(403).json({ error: 'This email does not have access yet.' });
      return;
    }

    const challenge = db.otpChallenges.find((c) => c.email === email);
    if (!challenge) {
      res.status(400).json({ error: 'No active code found or it expired. Request a new code.' });
      return;
    }

    const expectedHash = sha256Hex(`${email}:${code}:${db.signingSecret}`);
    if (!timingSafeStringEqual(challenge.codeHash, expectedHash)) {
      challenge.attempts += 1;
      otpVerifyLimiter.recordFailure(rateKey);
      if (challenge.attempts >= 5) {
        db.otpChallenges = db.otpChallenges.filter((c) => c.id !== challenge.id);
      }
      saveDatabase(db);
      res.status(401).json({ error: 'Wrong verification code. Please check and try again.' });
      return;
    }

    // Check device lock limit before creating session
    const nowIso = new Date().toISOString();
    const deviceHash = sha256Hex(`${rawDeviceId}:${db.signingSecret}`);
    const deviceCheck = evaluateDeviceLogin({
      existingDevices: client.devices || [],
      deviceHash,
      deviceLabel,
      maxDevices: client.maxDevices || 1,
      policy: client.devicePolicy || 'replace_old',
      nowIso,
      newDeviceId: `dev_${crypto.randomUUID().slice(0, 8)}`,
    });

    if (!deviceCheck.allowed) {
      res.status(403).json({ error: deviceCheck.reason || 'This device is blocked for this email.' });
      return;
    }

    if (deviceCheck.blockedDeviceIds.length > 0) {
      const blockedHashes = new Set(
        deviceCheck.updatedDevices
          .filter((d) => deviceCheck.blockedDeviceIds.includes(d.id))
          .map((d) => d.deviceHash)
      );
      db.authSessions = db.authSessions.filter(
        (s) => !(s.userType === 'client' && s.email === email && s.deviceHash && blockedHashes.has(s.deviceHash))
      );
      client.accessVersion = (client.accessVersion || 1) + 1;
    }

    // Consume OTP & update client device
    db.otpChallenges = db.otpChallenges.filter((c) => c.id !== challenge.id);
    otpVerifyLimiter.reset(rateKey);
    client.devices = deviceCheck.updatedDevices;
    client.lastLoginAt = nowIso;

    const rawToken = generateToken(32);
    const session: AuthSessionRecord = {
      id: `sess_${crypto.randomUUID()}`,
      userType: 'client',
      userId: client.id,
      email,
      deviceHash,
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + CLIENT_SESSION_TTL_MS).toISOString(),
      createdAt: nowIso,
    };
    db.authSessions.push(session);
    saveDatabase(db);

    setSessionCookie(req, res, CLIENT_COOKIE, rawToken, CLIENT_SESSION_TTL_MS);

    const unlockedCount = db.videos.filter(
      (v) => v.isPublished && canClientAccessVideo(client, v.id, db.clientVideoAccess)
    ).length;

    res.json({
      authenticated: true,
      sessionToken: rawToken,
      user: {
        email,
        isApproved: unlockedCount > 0,
        isGloballyUnlocked: Boolean(client.isGloballyUnlocked),
        unlockedCount,
        totalPublished: db.videos.filter((v) => v.isPublished).length,
        maxDevices: client.maxDevices || 1,
        activeDeviceCount: client.devices.filter((d) => !d.blocked).length,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const db = loadDatabase();
    const token = extractToken(req, CLIENT_COOKIE);
    if (token) {
      const hash = sha256Hex(token);
      db.authSessions = db.authSessions.filter((s) => !(s.userType === 'client' && s.tokenHash === hash));
      saveDatabase(db);
    }
    clearSessionCookie(req, res, CLIENT_COOKIE);
    res.json({ loggedOut: true });
  });

  // ── Protected Video Playback Token & Streaming ───────────────────────
  app.post('/api/videos/:id/playback-token', (req, res) => {
    const videoId = String(req.params.id || '');
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);

    const session = getAuthenticatedClientSession(req, db);
    if (!session?.email || !session.deviceHash) {
      res.status(401).json({ error: 'Please log in with your approved email address.' });
      return;
    }

    const video = db.videos.find((v) => v.id === videoId && v.isPublished);
    if (!video) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    const client = getClientRecordByEmail(db, session.email);
    if (!client || !isSessionDeviceAllowed(client, session)) {
      res.status(403).json({ error: 'This device is blocked or no longer authorized for this email.' });
      return;
    }

    if (!canClientAccessVideo(client, video.id, db.clientVideoAccess)) {
      res.status(403).json({
        error: 'This video is locked. Only approved email accounts can watch it.',
      });
      return;
    }

    if (!hasVideoAsset(video)) {
      res.status(404).json({ error: 'No video file has been uploaded for this lesson yet.' });
      return;
    }

    const requestedQuality = typeof req.body?.quality === 'string' ? req.body.quality : 'Auto';
    const quality = video.qualities.includes(requestedQuality) ? requestedQuality : 'Auto';
    const expMs = Date.now() + PLAYBACK_TOKEN_TTL_MS;

    const playbackToken = signPlaybackToken(
      {
        videoId: video.id,
        clientId: client.id,
        email: client.email,
        sessionId: session.id,
        deviceHash: session.deviceHash,
        accessVersion: client.accessVersion,
        quality,
        exp: expMs,
      },
      db.signingSecret
    );

    const publishedSorted = db.videos
      .filter((v) => v.isPublished)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.dayNumber - b.dayNumber || a.videoNumber - b.videoNumber);
    const currentIndex = publishedSorted.findIndex((v) => v.id === video.id);
    const prevLesson = currentIndex > 0 ? publishedSorted[currentIndex - 1] : null;
    const nextLesson = currentIndex >= 0 && currentIndex < publishedSorted.length - 1 ? publishedSorted[currentIndex + 1] : null;

    res.json({
      streamUrl: `/api/stream/${encodeURIComponent(video.id)}?token=${encodeURIComponent(playbackToken)}`,
      expiresAt: new Date(expMs).toISOString(),
      watermarkEmail: client.email,
      watermarkDevice: session.deviceHash.slice(0, 6).toUpperCase(),
      qualities: video.qualities,
      activeQuality: quality,
      isExternalStream: video.videoAssetType === 'external',
      externalUrl: video.videoAssetType === 'external' ? video.videoAssetId : null,
      video: toPublicCourse(video, client, db),
      prevVideo: prevLesson ? toPublicCourse(prevLesson, client, db) : null,
      nextVideo: nextLesson ? toPublicCourse(nextLesson, client, db) : null,
    });
  });

  app.get('/api/stream/:videoId', (req, res) => {
    const videoId = String(req.params.videoId || '');
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);

    const payload = verifyPlaybackToken(token, db.signingSecret);
    if (!payload || payload.videoId !== videoId) {
      res.status(403).json({ error: 'Invalid or expired streaming token.' });
      return;
    }

    const session = db.authSessions.find((s) => s.id === payload.sessionId && s.userType === 'client');
    if (!session || Date.parse(session.expiresAt) <= Date.now() || session.deviceHash !== payload.deviceHash) {
      res.status(403).json({ error: 'Session is no longer active on this device.' });
      return;
    }

    const client = db.clients.find((c) => c.id === payload.clientId && c.email === payload.email);
    if (!client || client.accessVersion !== payload.accessVersion) {
      res.status(403).json({ error: 'Access was changed or revoked. Please refresh.' });
      return;
    }

    const device = client.devices.find((d) => d.deviceHash === payload.deviceHash);
    if (!device || device.blocked) {
      res.status(403).json({ error: 'This device has been blocked.' });
      return;
    }

    if (!canClientAccessVideo(client, videoId, db.clientVideoAccess)) {
      res.status(403).json({ error: 'Access denied for this video.' });
      return;
    }

    const video = db.videos.find((v) => v.id === videoId && v.isPublished);
    if (!video || video.videoAssetType !== 'local' || !video.videoAssetId) {
      res.status(404).json({ error: 'Video asset unavailable.' });
      return;
    }

    const safeFileName = path.basename(video.videoAssetId);
    const filePath = path.resolve(VIDEOS_DIR, safeFileName);
    if (!isPathInsideDir(filePath, VIDEOS_DIR) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Video stream file not found.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';

    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const start = Number.parseInt(match[1], 10);
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
      if (start >= fileSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', chunkSize);
      res.setHeader('Content-Type', contentType);
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.status(200);
    res.setHeader('Content-Length', fileSize);
    res.setHeader('Content-Type', contentType);
    fs.createReadStream(filePath).pipe(res);
  });

  app.get('/api/media/thumb/:filename', (req, res) => {
    const safeName = path.basename(String(req.params.filename || ''));
    const filePath = path.resolve(UPLOADS_DIR, safeName);
    if (!isPathInsideDir(filePath, UPLOADS_DIR) || !fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(filePath).pipe(res);
  });

  // ── Hidden Admin API (/@admin) ───────────────────────────────────────
  app.get('/api/admin/status', (req, res) => {
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    const envOverride = Boolean(getEnvAdminPassword());
    const hasSavedAdmin = db.admins.length > 0;
    const token = extractToken(req, ADMIN_COOKIE);
    const session = findActiveSession(db, token, 'admin');

    res.json({
      needsSetup: !envOverride && !hasSavedAdmin,
      envOverride,
      authenticated: Boolean(session),
      updatedAt: db.admins[0]?.updatedAt || null,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const db = loadDatabase();
    if (getEnvAdminPassword() || db.admins.length > 0) {
      res.status(403).json({ error: 'Admin password has already been configured.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters long.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const nowIso = new Date().toISOString();
    const admin = {
      id: `admin_${crypto.randomUUID()}`,
      passwordHash: hash,
      salt,
      updatedAt: nowIso,
    };
    db.admins = [admin];

    const rawToken = generateToken(32);
    db.authSessions.push({
      id: `asess_${crypto.randomUUID()}`,
      userType: 'admin',
      userId: admin.id,
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
      createdAt: nowIso,
    });
    saveDatabase(db);

    setSessionCookie(req, res, ADMIN_COOKIE, rawToken, ADMIN_SESSION_TTL_MS);
    res.status(201).json({ configured: true, authenticated: true, sessionToken: rawToken });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = getClientIp(req);
    const rateKey = `admin_login:${ip}`;
    if (adminLoginLimiter.isBlocked(rateKey)) {
      res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
      return;
    }

    const db = loadDatabase();
    pruneExpiredAuthRecords(db);

    if (!getEnvAdminPassword() && db.admins.length === 0) {
      res.status(409).json({ error: 'Initial setup required.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyAdminPassword(db, password)) {
      const result = adminLoginLimiter.recordFailure(rateKey);
      res.status(result.blocked ? 429 : 401).json({
        error: result.blocked
          ? 'Too many failed attempts. Account locked for 15 minutes.'
          : 'Wrong admin password.',
      });
      return;
    }

    adminLoginLimiter.reset(rateKey);

    const rawToken = generateToken(32);
    const nowIso = new Date().toISOString();
    db.authSessions.push({
      id: `asess_${crypto.randomUUID()}`,
      userType: 'admin',
      userId: db.admins[0]?.id || 'env_admin',
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
      createdAt: nowIso,
    });
    saveDatabase(db);

    setSessionCookie(req, res, ADMIN_COOKIE, rawToken, ADMIN_SESSION_TTL_MS);
    res.json({ authenticated: true, sessionToken: rawToken });
  });

  app.post('/api/admin/logout', (req, res) => {
    const db = loadDatabase();
    const token = extractToken(req, ADMIN_COOKIE);
    if (token) {
      const hash = sha256Hex(token);
      db.authSessions = db.authSessions.filter((s) => !(s.userType === 'admin' && s.tokenHash === hash));
      saveDatabase(db);
    }
    clearSessionCookie(req, res, ADMIN_COOKIE);
    res.json({ loggedOut: true });
  });

  app.post('/api/admin/password', requireAdmin, (req, res) => {
    const db = loadDatabase();
    if (getEnvAdminPassword()) {
      res.status(400).json({ error: 'Password is managed by the ADMIN_PASSWORD environment secret.' });
      return;
    }

    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!verifyAdminPassword(db, currentPassword)) {
      res.status(401).json({ error: 'Current password is wrong.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'New password and confirmation do not match.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    const nowIso = new Date().toISOString();
    if (db.admins.length === 0) {
      db.admins.push({ id: `admin_${crypto.randomUUID()}`, passwordHash: hash, salt, updatedAt: nowIso });
    } else {
      db.admins[0].passwordHash = hash;
      db.admins[0].salt = salt;
      db.admins[0].updatedAt = nowIso;
    }

    db.authSessions = db.authSessions.filter((s) => s.userType !== 'admin');
    const rawToken = generateToken(32);
    db.authSessions.push({
      id: `asess_${crypto.randomUUID()}`,
      userType: 'admin',
      userId: db.admins[0].id,
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
      createdAt: nowIso,
    });
    saveDatabase(db);

    setSessionCookie(req, res, ADMIN_COOKIE, rawToken, ADMIN_SESSION_TTL_MS);
    res.json({ updated: true, updatedAt: nowIso, sessionToken: rawToken });
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);

    const videos = [...db.videos]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.dayNumber - b.dayNumber || a.videoNumber - b.videoNumber)
      .map((v) => ({
        id: v.id,
        category: v.category === 'extra' ? 'extra' : 'daily',
        customLabel: v.customLabel || '',
        dayNumber: v.dayNumber,
        videoNumber: v.videoNumber,
        title: v.title,
        description: v.description,
        thumbnailUrl: v.thumbnailUrl,
        videoAssetType: v.videoAssetType,
        videoAssetId: v.videoAssetId,
        hasVideo: hasVideoAsset(v),
        duration: v.duration,
        resolutionLabel: v.resolutionLabel,
        qualities: v.qualities,
        sortOrder: v.sortOrder,
        isPublished: v.isPublished,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
      }));

    const clients = db.clients
      .map((c) => {
        const grants = db.clientVideoAccess.filter((g) => g.clientId === c.id && g.isUnlocked);
        const activeSessionCount = db.authSessions.filter(
          (s) => s.userType === 'client' && s.email === c.email && Date.parse(s.expiresAt) > Date.now()
        ).length;
        return {
          id: c.id,
          email: c.email,
          isGloballyUnlocked: c.isGloballyUnlocked,
          maxDevices: c.maxDevices || 1,
          devicePolicy: c.devicePolicy || 'replace_old',
          devices: (c.devices || []).map((d) => ({
            id: d.id,
            label: d.label,
            firstSeenAt: d.firstSeenAt,
            lastSeenAt: d.lastSeenAt,
            blocked: d.blocked,
          })),
          unlockedVideoIds: grants.map((g) => g.videoId),
          unlockedCount: c.isGloballyUnlocked ? videos.length : grants.length,
          activeSessionCount,
          createdAt: c.createdAt,
          lastLoginAt: c.lastLoginAt,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({
      videos,
      clients,
      envOverride: Boolean(getEnvAdminPassword()),
      adminUpdatedAt: db.admins[0]?.updatedAt || null,
      activeClientSessions: db.authSessions.filter(
        (s) => s.userType === 'client' && Date.parse(s.expiresAt) > Date.now()
      ).length,
    });
  });

  // Video CRUD
  app.post('/api/admin/videos', requireAdmin, (req, res) => {
    const db = loadDatabase();
    const category = req.body?.category === 'extra' ? 'extra' : 'daily';
    const customLabel = typeof req.body?.customLabel === 'string' ? req.body.customLabel.trim().slice(0, 40) : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const dayNumber = Math.max(1, Math.min(365, Number.parseInt(String(req.body?.dayNumber || '1'), 10) || 1));
    const videoNumber = Math.max(1, Math.min(999, Number.parseInt(String(req.body?.videoNumber || '1'), 10) || 1));
    const duration = typeof req.body?.duration === 'string' && req.body.duration.trim() ? req.body.duration.trim().slice(0, 24) : '00:00';
    const resolutionLabel = req.body?.resolutionLabel === '1080p HD' ? '1080p HD' : '4K UHD';
    const thumbnailUrl = typeof req.body?.thumbnailUrl === 'string' ? req.body.thumbnailUrl.trim() : '';
    const externalUrl = typeof req.body?.externalUrl === 'string' ? req.body.externalUrl.trim() : '';

    if (!title) {
      res.status(400).json({ error: 'Video title is required.' });
      return;
    }
    if (thumbnailUrl && !isSafeHttpUrl(thumbnailUrl)) {
      res.status(400).json({ error: 'Invalid thumbnail URL.' });
      return;
    }
    if (externalUrl && !isSafeHttpUrl(externalUrl)) {
      res.status(400).json({ error: 'Invalid external video URL.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const maxSort = db.videos.reduce((max, v) => Math.max(max, v.sortOrder), -1);

    const video: VideoRecord = {
      id: `lesson_${crypto.randomUUID().slice(0, 8)}`,
      category,
      customLabel: category === 'extra' ? (customLabel || 'Extra Class') : '',
      dayNumber,
      videoNumber,
      title: title.slice(0, 160),
      description: description.slice(0, 1000),
      thumbnailUrl,
      videoAssetType: externalUrl ? 'external' : 'local',
      videoAssetId: externalUrl || '',
      duration,
      resolutionLabel,
      qualities: resolutionLabel === '4K UHD' ? ['Auto', '1080p HD', '4K UHD'] : ['Auto', '1080p HD'],
      sortOrder: maxSort + 1,
      isPublished: req.body?.isPublished !== false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.videos.push(video);
    saveDatabase(db);
    res.status(201).json({ video: { ...video, hasVideo: hasVideoAsset(video) } });
  });

  app.put('/api/admin/videos/:id', requireAdmin, (req, res) => {
    const db = loadDatabase();
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    if (req.body?.category === 'extra' || req.body?.category === 'daily') {
      video.category = req.body.category;
    }
    if (typeof req.body?.customLabel === 'string') {
      video.customLabel = video.category === 'extra' ? req.body.customLabel.trim().slice(0, 40) || 'Extra Class' : '';
    }
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      video.title = req.body.title.trim().slice(0, 160);
    }
    if (typeof req.body?.description === 'string') {
      video.description = req.body.description.trim().slice(0, 1000);
    }
    if (req.body?.dayNumber !== undefined) {
      video.dayNumber = Math.max(1, Math.min(365, Number.parseInt(String(req.body.dayNumber), 10) || video.dayNumber));
    }
    if (req.body?.videoNumber !== undefined) {
      video.videoNumber = Math.max(1, Math.min(999, Number.parseInt(String(req.body.videoNumber), 10) || video.videoNumber));
    }
    if (typeof req.body?.duration === 'string' && req.body.duration.trim()) {
      video.duration = req.body.duration.trim().slice(0, 24);
    }
    if (req.body?.resolutionLabel === '1080p HD' || req.body?.resolutionLabel === '4K UHD') {
      video.resolutionLabel = req.body.resolutionLabel;
      video.qualities = video.resolutionLabel === '4K UHD' ? ['Auto', '1080p HD', '4K UHD'] : ['Auto', '1080p HD'];
    }
    if (typeof req.body?.isPublished === 'boolean') {
      video.isPublished = req.body.isPublished;
    }
    if (typeof req.body?.thumbnailUrl === 'string') {
      const url = req.body.thumbnailUrl.trim();
      if (url && !isSafeHttpUrl(url)) {
        res.status(400).json({ error: 'Invalid thumbnail URL.' });
        return;
      }
      video.thumbnailUrl = url;
    }
    if (typeof req.body?.externalUrl === 'string') {
      const ext = req.body.externalUrl.trim();
      if (ext) {
        if (!isSafeHttpUrl(ext)) {
          res.status(400).json({ error: 'Invalid external video URL.' });
          return;
        }
        video.videoAssetType = 'external';
        video.videoAssetId = ext;
      } else if (video.videoAssetType === 'external') {
        video.videoAssetType = 'local';
        video.videoAssetId = '';
      }
    }
    video.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ video: { ...video, hasVideo: hasVideoAsset(video) } });
  });

  app.post('/api/admin/videos/reorder', requireAdmin, (req, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    const db = loadDatabase();
    orderedIds.forEach((id: unknown, idx: number) => {
      if (typeof id === 'string') {
        const video = db.videos.find((v) => v.id === id);
        if (video) {
          video.sortOrder = idx;
          video.updatedAt = new Date().toISOString();
        }
      }
    });
    saveDatabase(db);
    res.json({ reordered: true });
  });

  app.delete('/api/admin/videos/:id', requireAdmin, (req, res) => {
    const db = loadDatabase();
    const target = db.videos.find((v) => v.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }
    if (target.videoAssetType === 'local' && target.videoAssetId) {
      const safeName = path.basename(target.videoAssetId);
      const filePath = path.resolve(VIDEOS_DIR, safeName);
      if (isPathInsideDir(filePath, VIDEOS_DIR) && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    db.videos = db.videos.filter((v) => v.id !== req.params.id);
    db.clientVideoAccess = db.clientVideoAccess.filter((g) => g.videoId !== req.params.id);
    saveDatabase(db);
    res.json({ deleted: true });
  });

  app.post('/api/admin/videos/:id/upload-thumbnail', requireAdmin, (req, res) => {
    thumbUpload.single('thumbnail')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Thumbnail upload failed.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No thumbnail image provided.' });
        return;
      }
      const db = loadDatabase();
      const video = db.videos.find((v) => v.id === req.params.id);
      if (!video) {
        try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      video.thumbnailUrl = `/api/media/thumb/${encodeURIComponent(req.file.filename)}`;
      video.updatedAt = new Date().toISOString();
      saveDatabase(db);
      res.json({ thumbnailUrl: video.thumbnailUrl, video });
    });
  });

  app.post('/api/admin/videos/:id/upload-video', requireAdmin, (req, res) => {
    videoUpload.single('video')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Video upload failed.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No video file provided.' });
        return;
      }
      const db = loadDatabase();
      const video = db.videos.find((v) => v.id === req.params.id);
      if (!video) {
        try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      video.videoAssetType = 'local';
      video.videoAssetId = req.file.filename;
      video.updatedAt = new Date().toISOString();
      saveDatabase(db);
      res.json({ uploaded: true, hasVideo: true, video });
    });
  });

  // Client Access & Device Limit Management
  app.post('/api/admin/clients', requireAdmin, (req, res) => {
    const email = normalizeEmail(typeof req.body?.email === 'string' ? req.body.email : '');
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid client email address.' });
      return;
    }

    const db = loadDatabase();
    if (getClientRecordByEmail(db, email)) {
      res.status(409).json({ error: 'This email address is already added.' });
      return;
    }

    const maxDevices = Math.max(1, Math.min(20, Number.parseInt(String(req.body?.maxDevices || '1'), 10) || 1));
    const devicePolicy = req.body?.devicePolicy === 'block_new' ? 'block_new' : 'replace_old';
    const nowIso = new Date().toISOString();

    const client: ClientRecord = {
      id: `cli_${crypto.randomUUID().slice(0, 8)}`,
      email,
      isGloballyUnlocked: Boolean(req.body?.isGloballyUnlocked),
      maxDevices,
      devicePolicy,
      devices: [],
      accessVersion: 1,
      createdAt: nowIso,
      lastLoginAt: null,
    };
    db.clients.push(client);
    saveDatabase(db);

    res.status(201).json({ client });
  });

  app.patch('/api/admin/clients/:id', requireAdmin, (req, res) => {
    const db = loadDatabase();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    let accessChanged = false;

    if (typeof req.body?.isGloballyUnlocked === 'boolean' && client.isGloballyUnlocked !== req.body.isGloballyUnlocked) {
      client.isGloballyUnlocked = req.body.isGloballyUnlocked;
      accessChanged = true;
    }

    if (req.body?.maxDevices !== undefined) {
      const parsed = Math.max(1, Math.min(20, Number.parseInt(String(req.body.maxDevices), 10) || 1));
      client.maxDevices = parsed;
    }

    if (req.body?.devicePolicy === 'replace_old' || req.body?.devicePolicy === 'block_new') {
      client.devicePolicy = req.body.devicePolicy;
    }

    if (req.body?.resetDevices === true) {
      client.devices = [];
      db.authSessions = db.authSessions.filter((s) => !(s.userType === 'client' && s.email === client.email));
      accessChanged = true;
    }

    if (req.body?.deviceToggle && typeof req.body.deviceToggle.deviceId === 'string') {
      const targetDevice = client.devices.find((d) => d.id === req.body.deviceToggle.deviceId);
      if (targetDevice) {
        const shouldBlock = Boolean(req.body.deviceToggle.blocked);
        targetDevice.blocked = shouldBlock;
        if (shouldBlock) {
          db.authSessions = db.authSessions.filter(
            (s) => !(s.userType === 'client' && s.email === client.email && s.deviceHash === targetDevice.deviceHash)
          );
        }
        accessChanged = true;
      }
    }

    if (req.body?.videoToggle && typeof req.body.videoToggle.videoId === 'string') {
      const targetVideoId = req.body.videoToggle.videoId;
      const shouldUnlock = Boolean(req.body.videoToggle.isUnlocked);
      const existingGrant = db.clientVideoAccess.find(
        (g) => g.clientId === client.id && g.videoId === targetVideoId
      );
      if (existingGrant) {
        existingGrant.isUnlocked = shouldUnlock;
        existingGrant.updatedAt = nowIso;
      } else {
        db.clientVideoAccess.push({
          clientId: client.id,
          videoId: targetVideoId,
          isUnlocked: shouldUnlock,
          updatedAt: nowIso,
        });
      }
      accessChanged = true;
    }

    if (accessChanged) {
      client.accessVersion = (client.accessVersion || 1) + 1;
    }

    saveDatabase(db);

    const grants = db.clientVideoAccess.filter((g) => g.clientId === client.id && g.isUnlocked);
    res.json({
      client: {
        id: client.id,
        email: client.email,
        isGloballyUnlocked: client.isGloballyUnlocked,
        maxDevices: client.maxDevices,
        devicePolicy: client.devicePolicy,
        devices: client.devices.map((d) => ({
          id: d.id,
          label: d.label,
          firstSeenAt: d.firstSeenAt,
          lastSeenAt: d.lastSeenAt,
          blocked: d.blocked,
        })),
        unlockedVideoIds: grants.map((g) => g.videoId),
        unlockedCount: client.isGloballyUnlocked ? db.videos.length : grants.length,
      },
    });
  });

  app.delete('/api/admin/clients/:id', requireAdmin, (req, res) => {
    const db = loadDatabase();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    db.clients = db.clients.filter((c) => c.id !== client.id);
    db.clientVideoAccess = db.clientVideoAccess.filter((g) => g.clientId !== client.id);
    db.authSessions = db.authSessions.filter((s) => !(s.userType === 'client' && s.email === client.email));
    saveDatabase(db);
    res.json({ deleted: true });
  });

  return app;
}
