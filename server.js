// server.ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import multer from "multer";
import crypto3 from "node:crypto";
import fs2 from "node:fs";
import path3 from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "gen-lang-client-0467728951",
  appId: "1:58029408843:web:6a29005282530f614a03ce",
  apiKey: "AIzaSyC9AP9yoiKvJw0KEXqyUbgSk9mj7z2GYgg",
  authDomain: "gen-lang-client-0467728951.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-f822a25f-8380-4d56-b455-45da2f87aca2",
  storageBucket: "gen-lang-client-0467728951.firebasestorage.app",
  messagingSenderId: "58029408843",
  measurementId: "",
  oAuthClientId: "58029408843-3uecsccr6ssdbdc64sdcla74r9mela3l.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// server/security.ts
import crypto from "node:crypto";
import path from "node:path";
function evaluateDeviceLogin(params) {
  const max = Math.max(1, Math.min(20, Math.floor(params.maxDevices || 1)));
  const devices = params.existingDevices.map((d) => ({ ...d }));
  const existing = devices.find((d) => d.deviceHash === params.deviceHash);
  if (existing) {
    if (existing.blocked) {
      return {
        allowed: false,
        reason: "This device has been blocked by the administrator. Sign in from an approved device.",
        blockedDeviceIds: [],
        updatedDevices: devices,
        registeredNew: false
      };
    }
    existing.lastSeenAt = params.nowIso;
    if (params.deviceLabel) existing.label = params.deviceLabel;
    return {
      allowed: true,
      blockedDeviceIds: [],
      updatedDevices: devices,
      registeredNew: false
    };
  }
  const activeDevices = devices.filter((d) => !d.blocked).sort((a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt));
  if (activeDevices.length < max) {
    devices.push({
      id: params.newDeviceId,
      deviceHash: params.deviceHash,
      label: params.deviceLabel || "Unknown device",
      firstSeenAt: params.nowIso,
      lastSeenAt: params.nowIso,
      blocked: false
    });
    return {
      allowed: true,
      blockedDeviceIds: [],
      updatedDevices: devices,
      registeredNew: true
    };
  }
  if (params.policy === "block_new") {
    return {
      allowed: false,
      reason: `Device limit reached (${max}). This account is locked to its existing device${max > 1 ? "s" : ""}.`,
      blockedDeviceIds: [],
      updatedDevices: devices,
      registeredNew: false
    };
  }
  const toBlockCount = activeDevices.length - max + 1;
  const blockedDeviceIds = [];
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
    label: params.deviceLabel || "Unknown device",
    firstSeenAt: params.nowIso,
    lastSeenAt: params.nowIso,
    blocked: false
  });
  return {
    allowed: true,
    blockedDeviceIds,
    updatedDevices: devices,
    registeredNew: true
  };
}
var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}
function isValidEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized || normalized.length > 254) return false;
  return EMAIL_REGEX.test(normalized);
}
function hashPassword(password, existingSalt) {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash: derived, salt };
}
function verifyPassword(password, expectedHash, salt) {
  if (!password || !expectedHash || !salt) return false;
  try {
    const { hash } = hashPassword(password, salt);
    const a = Buffer.from(hash, "hex");
    const b = Buffer.from(expectedHash, "hex");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
function timingSafeStringEqual(a, b) {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
function sha256Hex(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}
function generateToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}
function signPlaybackToken(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}
function verifyPlaybackToken(token, secret, nowMs = Date.now()) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;
  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  const sigA = Buffer.from(providedSig, "utf8");
  const sigB = Buffer.from(expectedSig, "utf8");
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.videoId !== "string" || typeof parsed.clientId !== "string" || typeof parsed.email !== "string" || typeof parsed.sessionId !== "string" || typeof parsed.deviceHash !== "string" || typeof parsed.accessVersion !== "number" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp <= nowMs) return null;
    return parsed;
  } catch {
    return null;
  }
}
function canClientAccessVideo(client, videoId, grants) {
  if (!client) return false;
  if (client.isGloballyUnlocked) return true;
  const match = grants.find((g) => g.clientId === client.id && g.videoId === videoId);
  return Boolean(match && match.isUnlocked);
}
function isPathInsideDir(targetPath, baseDir) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget === resolvedBase) return false;
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}
function isSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  if (rawUrl.startsWith("/")) {
    return !rawUrl.startsWith("//") && !rawUrl.includes("..");
  }
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "::1" || host === "169.254.169.254" || host.startsWith("10.") || host.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
var RateLimiter = class {
  constructor(maxAttempts, windowMs) {
    this.buckets = /* @__PURE__ */ new Map();
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }
  prune(key, nowMs) {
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
  isBlocked(key, nowMs = Date.now()) {
    const entries = this.prune(key, nowMs);
    return entries.length >= this.maxAttempts;
  }
  recordFailure(key, nowMs = Date.now()) {
    const entries = this.prune(key, nowMs);
    entries.push(nowMs);
    this.buckets.set(key, entries);
    const remaining = Math.max(0, this.maxAttempts - entries.length);
    const oldest = entries[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1e3));
    return {
      blocked: entries.length >= this.maxAttempts,
      remaining,
      retryAfterSeconds
    };
  }
  reset(key) {
    this.buckets.delete(key);
  }
};

// server/store.ts
import fs from "node:fs";
import path2 from "node:path";
import crypto2 from "node:crypto";
var DATA_DIR = path2.resolve(process.cwd(), ".data");
var VIDEOS_DIR = path2.join(DATA_DIR, "videos");
var UPLOADS_DIR = path2.join(DATA_DIR, "uploads");
var STORE_PATH = path2.join(DATA_DIR, "store.json");
function ensureDataDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 448 });
  fs.mkdirSync(VIDEOS_DIR, { recursive: true, mode: 448 });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true, mode: 448 });
}
function createEmptyDatabase() {
  return {
    admins: [],
    videos: [],
    clients: [],
    clientVideoAccess: [],
    authSessions: [],
    signingSecret: process.env.SESSION_SECRET || crypto2.randomBytes(32).toString("hex")
  };
}
var cachedDb = null;
function loadDatabase() {
  if (cachedDb) return cachedDb;
  ensureDataDirs();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      cachedDb = {
        admins: Array.isArray(parsed.admins) ? parsed.admins : [],
        videos: Array.isArray(parsed.videos) ? parsed.videos.map((v) => ({
          ...v,
          category: v.category === "extra" ? "extra" : "daily",
          customLabel: typeof v.customLabel === "string" ? v.customLabel : ""
        })) : [],
        clients: Array.isArray(parsed.clients) ? parsed.clients.map((c) => ({
          ...c,
          email: normalizeEmail(c.email),
          maxDevices: Math.max(1, Math.min(20, Number(c.maxDevices) || 1)),
          devicePolicy: c.devicePolicy === "block_new" ? "block_new" : "replace_old",
          devices: Array.isArray(c.devices) ? c.devices : [],
          accessVersion: c.accessVersion || 1
        })) : [],
        clientVideoAccess: Array.isArray(parsed.clientVideoAccess) ? parsed.clientVideoAccess : [],
        authSessions: Array.isArray(parsed.authSessions) ? parsed.authSessions : [],
        signingSecret: process.env.SESSION_SECRET || (typeof parsed.signingSecret === "string" && parsed.signingSecret.length >= 32 ? parsed.signingSecret : crypto2.randomBytes(32).toString("hex"))
      };
      return cachedDb;
    } catch (err) {
      console.error("Failed to read existing store, initializing clean store:", err);
    }
  }
  cachedDb = createEmptyDatabase();
  saveDatabase(cachedDb);
  return cachedDb;
}
function saveDatabase(db) {
  ensureDataDirs();
  cachedDb = db;
  const tmpPath = `${STORE_PATH}.${crypto2.randomBytes(6).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), { encoding: "utf8", mode: 384 });
  fs.renameSync(tmpPath, STORE_PATH);
}
function pruneExpiredAuthRecords(db) {
  const nowMs = Date.now();
  db.authSessions = db.authSessions.filter((s) => Date.parse(s.expiresAt) > nowMs);
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path3.dirname(__filename);
var ADMIN_COOKIE = "va_admin_session";
var CLIENT_COOKIE = "va_client_session";
var ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1e3;
var CLIENT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var PLAYBACK_TOKEN_TTL_MS = 10 * 60 * 1e3;
var adminLoginLimiter = new RateLimiter(5, 15 * 60 * 1e3);
function getFirebaseAdminAuth() {
  if (!firebase_applet_config_default?.projectId || firebase_applet_config_default.projectId === "remixed-project-id") {
    return null;
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId: firebase_applet_config_default.projectId });
  return getAuth(app);
}
function getClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}
function isHttpsRequest(req) {
  const proto = req.headers["x-forwarded-proto"];
  if (typeof proto === "string" && proto.split(",")[0].trim() === "https") {
    return true;
  }
  return req.secure;
}
function setSessionCookie(req, res, name, token, maxAgeMs) {
  const secure = isHttpsRequest(req);
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${Math.floor(maxAgeMs / 1e3)}`
  ];
  if (secure) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(req, res, name) {
  const secure = isHttpsRequest(req);
  const parts = [`${name}=`, "Path=/", "HttpOnly", "Max-Age=0"];
  if (secure) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function extractToken(req, cookieName) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieVal = req.cookies?.[cookieName];
  if (typeof cookieVal === "string" && cookieVal.trim()) {
    return cookieVal.trim();
  }
  return null;
}
function verifyCsrfProtection(req, res, next) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    next();
    return;
  }
  if (req.headers["x-requested-with"] === "VesperApp") {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (typeof origin === "string" && typeof host === "string") {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(",")[0].trim()) {
        next();
        return;
      }
    } catch {
    }
  }
  res.status(403).json({ error: "Request origin check failed." });
}
function findActiveSession(db, token, userType) {
  if (!token) return null;
  const hash = sha256Hex(token);
  const nowMs = Date.now();
  return db.authSessions.find(
    (s) => s.userType === userType && s.tokenHash === hash && Date.parse(s.expiresAt) > nowMs
  ) || null;
}
function getClientRecordByEmail(db, email) {
  const norm = normalizeEmail(email);
  if (!norm) return null;
  return db.clients.find((c) => c.email === norm) || null;
}
function isSessionDeviceAllowed(client, session) {
  if (!session) return false;
  if (!client) return true;
  if (!session.deviceHash) return false;
  const device = client.devices.find((d) => d.deviceHash === session.deviceHash);
  return Boolean(device && !device.blocked);
}
function hasVideoAsset(video) {
  if (!video.videoAssetId) return false;
  if (video.videoAssetType === "external") return isSafeHttpUrl(video.videoAssetId);
  const safeName = path3.basename(video.videoAssetId);
  const filePath = path3.resolve(VIDEOS_DIR, safeName);
  return isPathInsideDir(filePath, VIDEOS_DIR) && fs2.existsSync(filePath);
}
function toPublicCourse(video, client, db) {
  return {
    id: video.id,
    category: video.category === "extra" ? "extra" : "daily",
    customLabel: video.customLabel || "",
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
    isUnlocked: canClientAccessVideo(client, video.id, db.clientVideoAccess)
  };
}
function getEnvAdminPassword() {
  const raw = process.env.ADMIN_PASSWORD;
  return typeof raw === "string" ? raw.trim() : "";
}
function verifyAdminPassword(db, password) {
  const envPass = getEnvAdminPassword();
  if (envPass) {
    return timingSafeStringEqual(password, envPass);
  }
  const admin = db.admins[0];
  if (!admin) return false;
  return verifyPassword(password, admin.passwordHash, admin.salt);
}
var THUMB_EXT_MAP = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
};
var VIDEO_EXT_MAP = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov"
};
var thumbUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = THUMB_EXT_MAP[file.mimetype] || ".jpg";
      cb(null, `thumb_${crypto3.randomUUID()}${ext}`);
    }
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!THUMB_EXT_MAP[file.mimetype]) {
      cb(new Error("Only JPG, PNG, or WebP thumbnails are allowed."));
      return;
    }
    cb(null, true);
  }
});
var videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, VIDEOS_DIR),
    filename: (_req, file, cb) => {
      const ext = VIDEO_EXT_MAP[file.mimetype] || ".mp4";
      cb(null, `video_${crypto3.randomUUID()}${ext}`);
    }
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!VIDEO_EXT_MAP[file.mimetype]) {
      cb(new Error("Only MP4, WebM, or MOV video files are allowed."));
      return;
    }
    cb(null, true);
  }
});
function requireAdmin(req, res, next) {
  const db = loadDatabase();
  const token = extractToken(req, ADMIN_COOKIE);
  const session = findActiveSession(db, token, "admin");
  if (!session) {
    res.status(401).json({ error: "Admin login required." });
    return;
  }
  req.adminSession = session;
  next();
}
function getAuthenticatedClientSession(req, db) {
  const token = extractToken(req, CLIENT_COOKIE);
  const session = findActiveSession(db, token, "client");
  if (!session?.email) return null;
  const client = getClientRecordByEmail(db, session.email);
  if (client && !isSessionDeviceAllowed(client, session)) {
    return null;
  }
  return session;
}
async function createServer() {
  const app = express();
  app.set("trust proxy", 1);
  loadDatabase();
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use("/api", verifyCsrfProtection);
  app.get("/api/courses", (req, res) => {
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    const clientSession = getAuthenticatedClientSession(req, db);
    const client = clientSession?.email ? getClientRecordByEmail(db, clientSession.email) : null;
    const published = db.videos.filter((v) => v.isPublished).sort((a, b) => a.sortOrder - b.sortOrder || a.dayNumber - b.dayNumber || a.videoNumber - b.videoNumber).map((v) => toPublicCourse(v, client, db));
    res.json({
      videos: published,
      client: clientSession?.email ? {
        email: clientSession.email,
        isApproved: Boolean(
          client && (client.isGloballyUnlocked || db.clientVideoAccess.some((g) => g.clientId === client.id && g.isUnlocked))
        ),
        isGloballyUnlocked: Boolean(client?.isGloballyUnlocked),
        maxDevices: client?.maxDevices || 1,
        activeDeviceCount: client ? client.devices.filter((d) => !d.blocked).length : 1
      } : null
    });
  });
  app.get("/api/auth/me", (req, res) => {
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
        activeDeviceCount: client ? client.devices.filter((d) => !d.blocked).length : 1
      }
    });
  });
  app.post("/api/auth/firebase-login", async (req, res) => {
    const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
    const rawDeviceId = typeof req.body?.deviceId === "string" ? req.body.deviceId.trim() : "";
    const deviceLabel = typeof req.body?.deviceLabel === "string" && req.body.deviceLabel.trim() ? req.body.deviceLabel.trim().slice(0, 80) : "Browser Device";
    if (!idToken) {
      res.status(400).json({ error: "Missing Google sign-in token." });
      return;
    }
    if (!rawDeviceId || rawDeviceId.length < 8 || rawDeviceId.length > 128) {
      res.status(400).json({ error: "Missing valid device identifier. Please refresh and try again." });
      return;
    }
    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      res.status(503).json({ error: "Google sign-in verification is not configured." });
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      if (!decoded.email || decoded.email_verified !== true) {
        res.status(403).json({ error: "A verified Google email address is required." });
        return;
      }
      const email = normalizeEmail(decoded.email);
      const db = loadDatabase();
      pruneExpiredAuthRecords(db);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const deviceHash = sha256Hex(`${rawDeviceId}:${db.signingSecret}`);
      const client = getClientRecordByEmail(db, email);
      if (client) {
        const deviceCheck = evaluateDeviceLogin({
          existingDevices: client.devices || [],
          deviceHash,
          deviceLabel,
          maxDevices: client.maxDevices || 1,
          policy: client.devicePolicy || "replace_old",
          nowIso,
          newDeviceId: `dev_${crypto3.randomUUID().slice(0, 8)}`
        });
        if (!deviceCheck.allowed) {
          res.status(403).json({ error: deviceCheck.reason || "This device is blocked for this email." });
          return;
        }
        if (deviceCheck.blockedDeviceIds.length > 0) {
          const blockedHashes = new Set(
            deviceCheck.updatedDevices.filter((d) => deviceCheck.blockedDeviceIds.includes(d.id)).map((d) => d.deviceHash)
          );
          db.authSessions = db.authSessions.filter(
            (s) => !(s.userType === "client" && s.email === email && s.deviceHash && blockedHashes.has(s.deviceHash))
          );
          client.accessVersion = (client.accessVersion || 1) + 1;
        }
        client.devices = deviceCheck.updatedDevices;
        client.lastLoginAt = nowIso;
      }
      const rawToken = generateToken(32);
      const session = {
        id: `sess_${crypto3.randomUUID()}`,
        userType: "client",
        userId: client?.id || `guest_${sha256Hex(email).slice(0, 12)}`,
        email,
        deviceHash,
        tokenHash: sha256Hex(rawToken),
        expiresAt: new Date(Date.now() + CLIENT_SESSION_TTL_MS).toISOString(),
        createdAt: nowIso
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
          isGloballyUnlocked: Boolean(client?.isGloballyUnlocked),
          unlockedCount,
          totalPublished: db.videos.filter((v) => v.isPublished).length,
          maxDevices: client?.maxDevices || 1,
          activeDeviceCount: client ? client.devices.filter((d) => !d.blocked).length : 1
        }
      });
    } catch {
      res.status(401).json({ error: "Could not verify your Google account. Please try again." });
    }
  });
  app.post("/api/auth/logout", (req, res) => {
    const db = loadDatabase();
    const token = extractToken(req, CLIENT_COOKIE);
    if (token) {
      const hash = sha256Hex(token);
      db.authSessions = db.authSessions.filter((s) => !(s.userType === "client" && s.tokenHash === hash));
      saveDatabase(db);
    }
    clearSessionCookie(req, res, CLIENT_COOKIE);
    res.json({ loggedOut: true });
  });
  app.post("/api/videos/:id/playback-token", (req, res) => {
    const videoId = String(req.params.id || "");
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    const session = getAuthenticatedClientSession(req, db);
    if (!session?.email || !session.deviceHash) {
      res.status(401).json({ error: "Please log in with Google using an approved email address." });
      return;
    }
    const video = db.videos.find((v) => v.id === videoId && v.isPublished);
    if (!video) {
      res.status(404).json({ error: "Video not found." });
      return;
    }
    const client = getClientRecordByEmail(db, session.email);
    if (!client || !isSessionDeviceAllowed(client, session)) {
      res.status(403).json({ error: "This device is blocked or no longer authorized for this email." });
      return;
    }
    if (!canClientAccessVideo(client, video.id, db.clientVideoAccess)) {
      res.status(403).json({
        error: "This video is locked. Only approved email accounts can watch it."
      });
      return;
    }
    if (!hasVideoAsset(video)) {
      res.status(404).json({ error: "No video file has been uploaded for this lesson yet." });
      return;
    }
    const requestedQuality = typeof req.body?.quality === "string" ? req.body.quality : "Auto";
    const quality = video.qualities.includes(requestedQuality) ? requestedQuality : "Auto";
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
        exp: expMs
      },
      db.signingSecret
    );
    const publishedSorted = db.videos.filter((v) => v.isPublished).sort((a, b) => a.sortOrder - b.sortOrder || a.dayNumber - b.dayNumber || a.videoNumber - b.videoNumber);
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
      isExternalStream: video.videoAssetType === "external",
      externalUrl: video.videoAssetType === "external" ? video.videoAssetId : null,
      video: toPublicCourse(video, client, db),
      prevVideo: prevLesson ? toPublicCourse(prevLesson, client, db) : null,
      nextVideo: nextLesson ? toPublicCourse(nextLesson, client, db) : null
    });
  });
  app.get("/api/stream/:videoId", (req, res) => {
    const videoId = String(req.params.videoId || "");
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    const payload = verifyPlaybackToken(token, db.signingSecret);
    if (!payload || payload.videoId !== videoId) {
      res.status(403).json({ error: "Invalid or expired streaming token." });
      return;
    }
    const session = db.authSessions.find((s) => s.id === payload.sessionId && s.userType === "client");
    if (!session || Date.parse(session.expiresAt) <= Date.now() || session.deviceHash !== payload.deviceHash) {
      res.status(403).json({ error: "Session is no longer active on this device." });
      return;
    }
    const client = db.clients.find((c) => c.id === payload.clientId && c.email === payload.email);
    if (!client || client.accessVersion !== payload.accessVersion) {
      res.status(403).json({ error: "Access was changed or revoked. Please refresh." });
      return;
    }
    const device = client.devices.find((d) => d.deviceHash === payload.deviceHash);
    if (!device || device.blocked) {
      res.status(403).json({ error: "This device has been blocked." });
      return;
    }
    if (!canClientAccessVideo(client, videoId, db.clientVideoAccess)) {
      res.status(403).json({ error: "Access denied for this video." });
      return;
    }
    const video = db.videos.find((v) => v.id === videoId && v.isPublished);
    if (!video || video.videoAssetType !== "local" || !video.videoAssetId) {
      res.status(404).json({ error: "Video asset unavailable." });
      return;
    }
    const safeFileName = path3.basename(video.videoAssetId);
    const filePath = path3.resolve(VIDEOS_DIR, safeFileName);
    if (!isPathInsideDir(filePath, VIDEOS_DIR) || !fs2.existsSync(filePath)) {
      res.status(404).json({ error: "Video stream file not found." });
      return;
    }
    const stat = fs2.statSync(filePath);
    const fileSize = stat.size;
    const ext = path3.extname(filePath).toLowerCase();
    const contentType = ext === ".webm" ? "video/webm" : ext === ".mov" ? "video/quicktime" : "video/mp4";
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Accept-Ranges", "bytes");
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!match) {
        res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
        return;
      }
      const start = Number.parseInt(match[1], 10);
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
      if (start >= fileSize || start > end) {
        res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
      res.setHeader("Content-Length", chunkSize);
      res.setHeader("Content-Type", contentType);
      fs2.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
    res.status(200);
    res.setHeader("Content-Length", fileSize);
    res.setHeader("Content-Type", contentType);
    fs2.createReadStream(filePath).pipe(res);
  });
  app.get("/api/media/thumb/:filename", (req, res) => {
    const safeName = path3.basename(String(req.params.filename || ""));
    const filePath = path3.resolve(UPLOADS_DIR, safeName);
    if (!isPathInsideDir(filePath, UPLOADS_DIR) || !fs2.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    const ext = path3.extname(filePath).toLowerCase();
    const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    res.setHeader("Content-Type", mime);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("X-Content-Type-Options", "nosniff");
    fs2.createReadStream(filePath).pipe(res);
  });
  app.get("/api/admin/status", (req, res) => {
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    const envOverride = Boolean(getEnvAdminPassword());
    const hasSavedAdmin = db.admins.length > 0;
    const token = extractToken(req, ADMIN_COOKIE);
    const session = findActiveSession(db, token, "admin");
    res.json({
      needsSetup: !envOverride && !hasSavedAdmin,
      envOverride,
      authenticated: Boolean(session),
      updatedAt: db.admins[0]?.updatedAt || null
    });
  });
  app.post("/api/admin/setup", (req, res) => {
    const db = loadDatabase();
    if (getEnvAdminPassword() || db.admins.length > 0) {
      res.status(403).json({ error: "Admin password has already been configured." });
      return;
    }
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const confirmPassword = typeof req.body?.confirmPassword === "string" ? req.body.confirmPassword : "";
    if (password.length < 8) {
      res.status(400).json({ error: "Admin password must be at least 8 characters long." });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: "Passwords do not match." });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const admin = {
      id: `admin_${crypto3.randomUUID()}`,
      passwordHash: hash,
      salt,
      updatedAt: nowIso
    };
    db.admins = [admin];
    const rawToken = generateToken(32);
    db.authSessions.push({
      id: `asess_${crypto3.randomUUID()}`,
      userType: "admin",
      userId: admin.id,
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
      createdAt: nowIso
    });
    saveDatabase(db);
    setSessionCookie(req, res, ADMIN_COOKIE, rawToken, ADMIN_SESSION_TTL_MS);
    res.status(201).json({ configured: true, authenticated: true, sessionToken: rawToken });
  });
  app.post("/api/admin/login", (req, res) => {
    const ip = getClientIp(req);
    const rateKey = `admin_login:${ip}`;
    if (adminLoginLimiter.isBlocked(rateKey)) {
      res.status(429).json({ error: "Too many failed attempts. Try again in 15 minutes." });
      return;
    }
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    if (!getEnvAdminPassword() && db.admins.length === 0) {
      res.status(409).json({ error: "Initial setup required." });
      return;
    }
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!verifyAdminPassword(db, password)) {
      const result = adminLoginLimiter.recordFailure(rateKey);
      res.status(result.blocked ? 429 : 401).json({
        error: result.blocked ? "Too many failed attempts. Account locked for 15 minutes." : "Wrong admin password."
      });
      return;
    }
    adminLoginLimiter.reset(rateKey);
    const rawToken = generateToken(32);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.authSessions.push({
      id: `asess_${crypto3.randomUUID()}`,
      userType: "admin",
      userId: db.admins[0]?.id || "env_admin",
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
      createdAt: nowIso
    });
    saveDatabase(db);
    setSessionCookie(req, res, ADMIN_COOKIE, rawToken, ADMIN_SESSION_TTL_MS);
    res.json({ authenticated: true, sessionToken: rawToken });
  });
  app.post("/api/admin/logout", (req, res) => {
    const db = loadDatabase();
    const token = extractToken(req, ADMIN_COOKIE);
    if (token) {
      const hash = sha256Hex(token);
      db.authSessions = db.authSessions.filter((s) => !(s.userType === "admin" && s.tokenHash === hash));
      saveDatabase(db);
    }
    clearSessionCookie(req, res, ADMIN_COOKIE);
    res.json({ loggedOut: true });
  });
  app.post("/api/admin/password", requireAdmin, (req, res) => {
    const db = loadDatabase();
    if (getEnvAdminPassword()) {
      res.status(400).json({ error: "Password is managed by the ADMIN_PASSWORD environment secret." });
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    const confirmPassword = typeof req.body?.confirmPassword === "string" ? req.body.confirmPassword : "";
    if (!verifyAdminPassword(db, currentPassword)) {
      res.status(401).json({ error: "Current password is wrong." });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: "New password must be at least 8 characters long." });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: "New password and confirmation do not match." });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (db.admins.length === 0) {
      db.admins.push({ id: `admin_${crypto3.randomUUID()}`, passwordHash: hash, salt, updatedAt: nowIso });
    } else {
      db.admins[0].passwordHash = hash;
      db.admins[0].salt = salt;
      db.admins[0].updatedAt = nowIso;
    }
    db.authSessions = db.authSessions.filter((s) => s.userType !== "admin");
    const rawToken = generateToken(32);
    db.authSessions.push({
      id: `asess_${crypto3.randomUUID()}`,
      userType: "admin",
      userId: db.admins[0].id,
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
      createdAt: nowIso
    });
    saveDatabase(db);
    setSessionCookie(req, res, ADMIN_COOKIE, rawToken, ADMIN_SESSION_TTL_MS);
    res.json({ updated: true, updatedAt: nowIso, sessionToken: rawToken });
  });
  app.get("/api/admin/overview", requireAdmin, (_req, res) => {
    const db = loadDatabase();
    pruneExpiredAuthRecords(db);
    const videos = [...db.videos].sort((a, b) => a.sortOrder - b.sortOrder || a.dayNumber - b.dayNumber || a.videoNumber - b.videoNumber).map((v) => ({
      id: v.id,
      category: v.category === "extra" ? "extra" : "daily",
      customLabel: v.customLabel || "",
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
      updatedAt: v.updatedAt
    }));
    const clients = db.clients.map((c) => {
      const grants = db.clientVideoAccess.filter((g) => g.clientId === c.id && g.isUnlocked);
      const activeSessionCount = db.authSessions.filter(
        (s) => s.userType === "client" && s.email === c.email && Date.parse(s.expiresAt) > Date.now()
      ).length;
      return {
        id: c.id,
        email: c.email,
        isGloballyUnlocked: c.isGloballyUnlocked,
        maxDevices: c.maxDevices || 1,
        devicePolicy: c.devicePolicy || "replace_old",
        devices: (c.devices || []).map((d) => ({
          id: d.id,
          label: d.label,
          firstSeenAt: d.firstSeenAt,
          lastSeenAt: d.lastSeenAt,
          blocked: d.blocked
        })),
        unlockedVideoIds: grants.map((g) => g.videoId),
        unlockedCount: c.isGloballyUnlocked ? videos.length : grants.length,
        activeSessionCount,
        createdAt: c.createdAt,
        lastLoginAt: c.lastLoginAt
      };
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({
      videos,
      clients,
      envOverride: Boolean(getEnvAdminPassword()),
      adminUpdatedAt: db.admins[0]?.updatedAt || null,
      activeClientSessions: db.authSessions.filter(
        (s) => s.userType === "client" && Date.parse(s.expiresAt) > Date.now()
      ).length
    });
  });
  app.post("/api/admin/videos", requireAdmin, (req, res) => {
    const db = loadDatabase();
    const category = req.body?.category === "extra" ? "extra" : "daily";
    const customLabel = typeof req.body?.customLabel === "string" ? req.body.customLabel.trim().slice(0, 40) : "";
    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    const dayNumber = Math.max(1, Math.min(365, Number.parseInt(String(req.body?.dayNumber || "1"), 10) || 1));
    const videoNumber = Math.max(1, Math.min(999, Number.parseInt(String(req.body?.videoNumber || "1"), 10) || 1));
    const duration = typeof req.body?.duration === "string" && req.body.duration.trim() ? req.body.duration.trim().slice(0, 24) : "00:00";
    const resolutionLabel = req.body?.resolutionLabel === "1080p HD" ? "1080p HD" : "4K UHD";
    const thumbnailUrl = typeof req.body?.thumbnailUrl === "string" ? req.body.thumbnailUrl.trim() : "";
    const externalUrl = typeof req.body?.externalUrl === "string" ? req.body.externalUrl.trim() : "";
    if (!title) {
      res.status(400).json({ error: "Video title is required." });
      return;
    }
    if (thumbnailUrl && !isSafeHttpUrl(thumbnailUrl)) {
      res.status(400).json({ error: "Invalid thumbnail URL." });
      return;
    }
    if (externalUrl && !isSafeHttpUrl(externalUrl)) {
      res.status(400).json({ error: "Invalid external video URL." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const maxSort = db.videos.reduce((max, v) => Math.max(max, v.sortOrder), -1);
    const video = {
      id: `lesson_${crypto3.randomUUID().slice(0, 8)}`,
      category,
      customLabel: category === "extra" ? customLabel || "Extra Class" : "",
      dayNumber,
      videoNumber,
      title: title.slice(0, 160),
      description: description.slice(0, 1e3),
      thumbnailUrl,
      videoAssetType: externalUrl ? "external" : "local",
      videoAssetId: externalUrl || "",
      duration,
      resolutionLabel,
      qualities: resolutionLabel === "4K UHD" ? ["Auto", "1080p HD", "4K UHD"] : ["Auto", "1080p HD"],
      sortOrder: maxSort + 1,
      isPublished: req.body?.isPublished !== false,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    db.videos.push(video);
    saveDatabase(db);
    res.status(201).json({ video: { ...video, hasVideo: hasVideoAsset(video) } });
  });
  app.put("/api/admin/videos/:id", requireAdmin, (req, res) => {
    const db = loadDatabase();
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) {
      res.status(404).json({ error: "Video not found." });
      return;
    }
    if (req.body?.category === "extra" || req.body?.category === "daily") {
      video.category = req.body.category;
    }
    if (typeof req.body?.customLabel === "string") {
      video.customLabel = video.category === "extra" ? req.body.customLabel.trim().slice(0, 40) || "Extra Class" : "";
    }
    if (typeof req.body?.title === "string" && req.body.title.trim()) {
      video.title = req.body.title.trim().slice(0, 160);
    }
    if (typeof req.body?.description === "string") {
      video.description = req.body.description.trim().slice(0, 1e3);
    }
    if (req.body?.dayNumber !== void 0) {
      video.dayNumber = Math.max(1, Math.min(365, Number.parseInt(String(req.body.dayNumber), 10) || video.dayNumber));
    }
    if (req.body?.videoNumber !== void 0) {
      video.videoNumber = Math.max(1, Math.min(999, Number.parseInt(String(req.body.videoNumber), 10) || video.videoNumber));
    }
    if (typeof req.body?.duration === "string" && req.body.duration.trim()) {
      video.duration = req.body.duration.trim().slice(0, 24);
    }
    if (req.body?.resolutionLabel === "1080p HD" || req.body?.resolutionLabel === "4K UHD") {
      video.resolutionLabel = req.body.resolutionLabel;
      video.qualities = video.resolutionLabel === "4K UHD" ? ["Auto", "1080p HD", "4K UHD"] : ["Auto", "1080p HD"];
    }
    if (typeof req.body?.isPublished === "boolean") {
      video.isPublished = req.body.isPublished;
    }
    if (typeof req.body?.thumbnailUrl === "string") {
      const url = req.body.thumbnailUrl.trim();
      if (url && !isSafeHttpUrl(url)) {
        res.status(400).json({ error: "Invalid thumbnail URL." });
        return;
      }
      video.thumbnailUrl = url;
    }
    if (typeof req.body?.externalUrl === "string") {
      const ext = req.body.externalUrl.trim();
      if (ext) {
        if (!isSafeHttpUrl(ext)) {
          res.status(400).json({ error: "Invalid external video URL." });
          return;
        }
        video.videoAssetType = "external";
        video.videoAssetId = ext;
      } else if (video.videoAssetType === "external") {
        video.videoAssetType = "local";
        video.videoAssetId = "";
      }
    }
    video.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDatabase(db);
    res.json({ video: { ...video, hasVideo: hasVideoAsset(video) } });
  });
  app.post("/api/admin/videos/reorder", requireAdmin, (req, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    const db = loadDatabase();
    orderedIds.forEach((id, idx) => {
      if (typeof id === "string") {
        const video = db.videos.find((v) => v.id === id);
        if (video) {
          video.sortOrder = idx;
          video.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        }
      }
    });
    saveDatabase(db);
    res.json({ reordered: true });
  });
  app.delete("/api/admin/videos/:id", requireAdmin, (req, res) => {
    const db = loadDatabase();
    const target = db.videos.find((v) => v.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: "Video not found." });
      return;
    }
    if (target.videoAssetType === "local" && target.videoAssetId) {
      const safeName = path3.basename(target.videoAssetId);
      const filePath = path3.resolve(VIDEOS_DIR, safeName);
      if (isPathInsideDir(filePath, VIDEOS_DIR) && fs2.existsSync(filePath)) {
        fs2.unlinkSync(filePath);
      }
    }
    db.videos = db.videos.filter((v) => v.id !== req.params.id);
    db.clientVideoAccess = db.clientVideoAccess.filter((g) => g.videoId !== req.params.id);
    saveDatabase(db);
    res.json({ deleted: true });
  });
  app.post("/api/admin/videos/:id/upload-thumbnail", requireAdmin, (req, res) => {
    thumbUpload.single("thumbnail")(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || "Thumbnail upload failed." });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: "No thumbnail image provided." });
        return;
      }
      const db = loadDatabase();
      const video = db.videos.find((v) => v.id === req.params.id);
      if (!video) {
        res.status(404).json({ error: "Video not found." });
        return;
      }
      video.thumbnailUrl = `/api/media/thumb/${encodeURIComponent(req.file.filename)}`;
      video.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      saveDatabase(db);
      res.json({ thumbnailUrl: video.thumbnailUrl, video });
    });
  });
  app.post("/api/admin/videos/:id/upload-video", requireAdmin, (req, res) => {
    videoUpload.single("video")(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || "Video upload failed." });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: "No video file provided." });
        return;
      }
      const db = loadDatabase();
      const video = db.videos.find((v) => v.id === req.params.id);
      if (!video) {
        res.status(404).json({ error: "Video not found." });
        return;
      }
      video.videoAssetType = "local";
      video.videoAssetId = req.file.filename;
      video.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      saveDatabase(db);
      res.json({ uploaded: true, hasVideo: true, video });
    });
  });
  app.post("/api/admin/clients", requireAdmin, (req, res) => {
    const email = normalizeEmail(typeof req.body?.email === "string" ? req.body.email : "");
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Please enter a valid client email address." });
      return;
    }
    const db = loadDatabase();
    if (getClientRecordByEmail(db, email)) {
      res.status(409).json({ error: "This email address is already added." });
      return;
    }
    const maxDevices = Math.max(1, Math.min(20, Number.parseInt(String(req.body?.maxDevices || "1"), 10) || 1));
    const devicePolicy = req.body?.devicePolicy === "block_new" ? "block_new" : "replace_old";
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const client = {
      id: `cli_${crypto3.randomUUID().slice(0, 8)}`,
      email,
      isGloballyUnlocked: Boolean(req.body?.isGloballyUnlocked),
      maxDevices,
      devicePolicy,
      devices: [],
      accessVersion: 1,
      createdAt: nowIso,
      lastLoginAt: null
    };
    db.clients.push(client);
    saveDatabase(db);
    res.status(201).json({ client });
  });
  app.patch("/api/admin/clients/:id", requireAdmin, (req, res) => {
    const db = loadDatabase();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: "Client not found." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    let accessChanged = false;
    if (typeof req.body?.isGloballyUnlocked === "boolean" && client.isGloballyUnlocked !== req.body.isGloballyUnlocked) {
      client.isGloballyUnlocked = req.body.isGloballyUnlocked;
      accessChanged = true;
    }
    if (req.body?.maxDevices !== void 0) {
      const parsed = Math.max(1, Math.min(20, Number.parseInt(String(req.body.maxDevices), 10) || 1));
      client.maxDevices = parsed;
    }
    if (req.body?.devicePolicy === "replace_old" || req.body?.devicePolicy === "block_new") {
      client.devicePolicy = req.body.devicePolicy;
    }
    if (req.body?.resetDevices === true) {
      client.devices = [];
      db.authSessions = db.authSessions.filter((s) => !(s.userType === "client" && s.email === client.email));
      accessChanged = true;
    }
    if (req.body?.deviceToggle && typeof req.body.deviceToggle.deviceId === "string") {
      const targetDevice = client.devices.find((d) => d.id === req.body.deviceToggle.deviceId);
      if (targetDevice) {
        const shouldBlock = Boolean(req.body.deviceToggle.blocked);
        targetDevice.blocked = shouldBlock;
        if (shouldBlock) {
          db.authSessions = db.authSessions.filter(
            (s) => !(s.userType === "client" && s.email === client.email && s.deviceHash === targetDevice.deviceHash)
          );
        }
        accessChanged = true;
      }
    }
    if (req.body?.videoToggle && typeof req.body.videoToggle.videoId === "string") {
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
          updatedAt: nowIso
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
          blocked: d.blocked
        })),
        unlockedVideoIds: grants.map((g) => g.videoId),
        unlockedCount: client.isGloballyUnlocked ? db.videos.length : grants.length
      }
    });
  });
  app.delete("/api/admin/clients/:id", requireAdmin, (req, res) => {
    const db = loadDatabase();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: "Client not found." });
      return;
    }
    db.clients = db.clients.filter((c) => c.id !== client.id);
    db.clientVideoAccess = db.clientVideoAccess.filter((g) => g.clientId !== client.id);
    db.authSessions = db.authSessions.filter((s) => !(s.userType === "client" && s.email === client.email));
    saveDatabase(db);
    res.json({ deleted: true });
  });
  const isProduction = process.env.NODE_ENV === "production";
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.sendFile(path3.join(distDir, "index.html"));
    });
  }
  const port = Number.parseInt(process.env.PORT || "3000", 10);
  app.listen(port, "0.0.0.0", () => {
    console.log(`Tool Selling Courses server listening on http://localhost:${port}`);
  });
}
createServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});
