import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_LOGO_URL,
  FREE_PREVIEW_SECONDS,
  INITIAL_CATALOG,
  type VideoItem,
} from './src/data/catalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HARAKAPAY_BASE_URL = 'https://harakapay.net';
const DATA_DIR = path.resolve(__dirname, 'data');
const VIDEOS_DB_PATH = path.join(DATA_DIR, 'videos.json');
const SETTINGS_DB_PATH = path.join(DATA_DIR, 'settings.json');
const ANALYTICS_DB_PATH = path.join(DATA_DIR, 'analytics.json');
const ORDERS_DB_PATH = path.join(DATA_DIR, 'orders.json');
const MANUAL_REQUESTS_DB_PATH = path.join(DATA_DIR, 'manual_requests.json');
const UPLOADS_DIR = path.resolve(__dirname, 'public', 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

interface LocalOrderRecord {
  orderId: string;
  pageId: number;
  slug: string;
  videoTitle: string;
  phone: string;
  amount: number;
  status: 'pending' | 'completed' | 'failed';
  createdAt: number;
  completedAt?: number;
  sandbox: boolean;
}

interface AdminSettings {
  pinHash: string;
  freePreviewEnabled: boolean;
  freePreviewSeconds: number;
  unlockMode: 'all' | 'single';
  allAccessPrice: number;
  manualKeyPath: string;
  logoUrl: string;
  categories: string[];
}

interface VisitorRecord {
  visitorId: string;
  ip: string;
  device: string;
  userAgent: string;
  action: string;
  pagePath: string;
  videoTitle?: string;
  visitsCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
}

interface AnalyticsData {
  totalVisits: number;
  dailyVisits: Record<string, number>;
  uniqueVisitors: string[];
  visitors: VisitorRecord[];
}

interface ManualRequestRecord {
  id: string;
  requestToken: string;
  name: string;
  phone: string;
  visitorId: string;
  ip: string;
  device: string;
  status: 'pending' | 'approved' | 'rejected';
  grantType: 'all' | 'limited';
  videoLimit: number | null;
  watchedVideoIds: number[];
  createdAt: number;
  updatedAt: number;
}

const adminSessions = new Set<string>();
const driveSizeCache = new Map<string, number>();

function hashPin(pin: string): string {
  return crypto.createHash('sha256').update(`wakubwatu:${pin}`).digest('hex');
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  let raw = '';
  if (typeof xff === 'string' && xff.trim()) {
    raw = xff.split(',')[0].trim();
  } else if (Array.isArray(xff) && xff.length > 0) {
    raw = String(xff[0]).split(',')[0].trim();
  } else {
    raw = String(req.ip || req.socket?.remoteAddress || 'unknown');
  }
  return raw.replace(/^::ffff:/, '') || 'unknown';
}

function parseUserDevice(uaRaw: string): string {
  const ua = uaRaw || '';
  let os = 'Desktop / Unknown';
  if (/android/i.test(ua)) {
    const m = ua.match(/Android\s*([\d.]+)/i);
    os = m?.[1] ? `Android ${m[1]}` : 'Android';
  } else if (/iphone/i.test(ua)) {
    os = 'iPhone (iOS)';
  } else if (/ipad/i.test(ua)) {
    os = 'iPad (iPadOS)';
  } else if (/windows/i.test(ua)) {
    os = 'Windows PC';
  } else if (/macintosh|mac os x/i.test(ua)) {
    os = 'Mac';
  } else if (/linux/i.test(ua)) {
    os = 'Linux';
  }

  let browser = 'Browser';
  if (/samsungbrowser/i.test(ua)) browser = 'Samsung Browser';
  else if (/edg/i.test(ua)) browser = 'Edge';
  else if (/opr|opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';
  else if (/curl/i.test(ua)) browser = 'curl';

  return `${os} · ${browser}`;
}

function normalizeManualKeyPath(raw: string): string {
  let clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, '')
    .replace(/\/+/g, '/');
  if (!clean.startsWith('/')) clean = '/' + clean;
  clean = clean.replace(/\/+$/, '');
  if (!clean || clean === '/' || clean === '/utamu' || clean.startsWith('/video')) {
    return '/key';
  }
  return clean;
}

function readSettingsFromDisk(): AdminSettings {
  try {
    if (fs.existsSync(SETTINGS_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_DB_PATH, 'utf-8'));
      if (parsed && typeof parsed.pinHash === 'string') {
        return {
          pinHash: parsed.pinHash,
          freePreviewEnabled:
            typeof parsed.freePreviewEnabled === 'boolean' ? parsed.freePreviewEnabled : true,
          freePreviewSeconds:
            typeof parsed.freePreviewSeconds === 'number' && parsed.freePreviewSeconds > 0
              ? parsed.freePreviewSeconds
              : FREE_PREVIEW_SECONDS,
          unlockMode: parsed.unlockMode === 'single' ? 'single' : 'all',
          allAccessPrice:
            typeof parsed.allAccessPrice === 'number' && parsed.allAccessPrice >= 100
              ? Math.round(parsed.allAccessPrice)
              : 1000,
          manualKeyPath:
            typeof parsed.manualKeyPath === 'string' && parsed.manualKeyPath.trim()
              ? normalizeManualKeyPath(parsed.manualKeyPath)
              : '/key',
          logoUrl:
            typeof parsed.logoUrl === 'string' && parsed.logoUrl.trim()
              ? parsed.logoUrl
              : DEFAULT_LOGO_URL,
          categories:
            Array.isArray(parsed.categories) && parsed.categories.length > 0
              ? parsed.categories
              : [...DEFAULT_CATEGORIES],
        };
      }
    }
  } catch {
    // fallback to defaults
  }
  const initial: AdminSettings = {
    pinHash: hashPin('rahatupu'),
    freePreviewEnabled: true,
    freePreviewSeconds: FREE_PREVIEW_SECONDS,
    unlockMode: 'all',
    allAccessPrice: 1000,
    manualKeyPath: '/key',
    logoUrl: DEFAULT_LOGO_URL,
    categories: [...DEFAULT_CATEGORIES],
  };
  fs.writeFileSync(SETTINGS_DB_PATH, JSON.stringify(initial, null, 2));
  return initial;
}

function saveSettingsToDisk(settings: AdminSettings): void {
  fs.writeFileSync(SETTINGS_DB_PATH, JSON.stringify(settings, null, 2));
}

function readAnalyticsFromDisk(): AnalyticsData {
  try {
    if (fs.existsSync(ANALYTICS_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(ANALYTICS_DB_PATH, 'utf-8'));
      if (parsed && typeof parsed.totalVisits === 'number') {
        return {
          totalVisits: parsed.totalVisits,
          dailyVisits: parsed.dailyVisits || {},
          uniqueVisitors: Array.isArray(parsed.uniqueVisitors) ? parsed.uniqueVisitors : [],
          visitors: Array.isArray(parsed.visitors) ? parsed.visitors : [],
        };
      }
    }
  } catch {
    // ignore
  }
  const initial: AnalyticsData = {
    totalVisits: 0,
    dailyVisits: {},
    uniqueVisitors: [],
    visitors: [],
  };
  fs.writeFileSync(ANALYTICS_DB_PATH, JSON.stringify(initial, null, 2));
  return initial;
}

function saveAnalyticsToDisk(data: AnalyticsData): void {
  fs.writeFileSync(ANALYTICS_DB_PATH, JSON.stringify(data, null, 2));
}

function readManualRequestsFromDisk(): ManualRequestRecord[] {
  try {
    if (fs.existsSync(MANUAL_REQUESTS_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MANUAL_REQUESTS_DB_PATH, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveManualRequestsToDisk(list: ManualRequestRecord[]): void {
  fs.writeFileSync(MANUAL_REQUESTS_DB_PATH, JSON.stringify(list, null, 2));
}

function readOrdersFromDisk(): LocalOrderRecord[] {
  try {
    if (fs.existsSync(ORDERS_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(ORDERS_DB_PATH, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveOrdersToDisk(orders: LocalOrderRecord[]): void {
  fs.writeFileSync(ORDERS_DB_PATH, JSON.stringify(orders, null, 2));
}

function upsertOrder(record: LocalOrderRecord): void {
  const orders = readOrdersFromDisk();
  const idx = orders.findIndex((o) => o.orderId === record.orderId);
  if (idx >= 0) {
    orders[idx] = record;
  } else {
    orders.unshift(record);
  }
  saveOrdersToDisk(orders.slice(0, 500));
}

function findOrder(orderId: string): LocalOrderRecord | undefined {
  return readOrdersFromDisk().find((o) => o.orderId === orderId);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = String(req.headers['x-admin-token'] || '');
  if (!token || !adminSessions.has(token)) {
    res.status(401).json({ ok: false, error: 'Unauthorized. Ingia kwa PIN kwanza.' });
    return;
  }
  next();
}

function formatDurationLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s <= 0) return 'Auto';
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function readCatalogFromDisk(): VideoItem[] {
  try {
    if (fs.existsSync(VIDEOS_DB_PATH)) {
      const raw = fs.readFileSync(VIDEOS_DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback to seed catalog
  }
  fs.writeFileSync(VIDEOS_DB_PATH, JSON.stringify(INITIAL_CATALOG, null, 2));
  return INITIAL_CATALOG;
}

function saveCatalogToDisk(items: VideoItem[]): void {
  fs.writeFileSync(VIDEOS_DB_PATH, JSON.stringify(items, null, 2));
}

function extractGoogleDriveFileId(rawUrl: string): string | null {
  const url = String(rawUrl || '').trim();
  if (!url.includes('drive.google.com') && !url.includes('drive.usercontent.google.com')) {
    return null;
  }
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
    /\/d\/([a-zA-Z0-9_-]+)/,
  ];
  for (const re of patterns) {
    const match = url.match(re);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

function cleanTitleFromFilename(raw: string): string {
  let name = String(raw || '').trim();
  try {
    name = decodeURIComponent(name);
  } catch {
    // ignore decode error
  }
  name = name
    .replace(/\s*-\s*Google Drive$/i, '')
    .replace(/\.(mp4|m3u8|mov|webm|mkv|avi|ts)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return name || 'Video Mpya';
}

function extractTitleFromUrlPath(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const segments = u.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1] || '';
    if (
      last &&
      !last.toLowerCase().startsWith('index') &&
      !last.toLowerCase().startsWith('playlist')
    ) {
      return cleanTitleFromFilename(last);
    }
    if (segments.length >= 2) {
      return cleanTitleFromFilename(segments[segments.length - 2]);
    }
  } catch {
    // ignore invalid URL
  }
  return 'Video Mpya';
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function normalizeHarakaPhone(raw: string): string | null {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.startsWith('255') && digits.length === 12 && /^255[67]\d{8}$/.test(digits)) {
    return '0' + digits.slice(3);
  }
  if (digits.startsWith('0') && digits.length === 10 && /^0[67]\d{8}$/.test(digits)) {
    return digits;
  }
  if (/^[67]\d{8}$/.test(digits)) {
    return '0' + digits;
  }
  return null;
}

function getHarakaApiKey(): string | null {
  const key = (process.env.HARAKAPAY_API_KEY || '').trim();
  if (!key || key === 'hpk_your_api_key_here') {
    return null;
  }
  return key;
}

function buildWebhookUrl(req: Request): string | undefined {
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && appUrl !== 'MY_APP_URL' && appUrl.startsWith('http')) {
    return `${appUrl.replace(/\/+$/, '')}/api/harakapay-webhook`;
  }
  const host = req.get('host');
  if (host) {
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    return `${proto}://${host}/api/harakapay-webhook`;
  }
  return undefined;
}

async function getDriveFileTotalSize(fileId: string): Promise<number | null> {
  const cached = driveSizeCache.get(fileId);
  if (cached && cached > 0) return cached;

  const targetUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
    fileId
  )}&export=download&confirm=t`;
  const probeRes = await fetch(targetUrl, {
    headers: {
      Range: 'bytes=0-0',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
  });

  const contentType = probeRes.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    return null;
  }

  const cr = probeRes.headers.get('content-range') || '';
  const match = cr.match(/\/(\d+)$/);
  if (match?.[1]) {
    const total = Number(match[1]);
    if (Number.isFinite(total) && total > 0) {
      driveSizeCache.set(fileId, total);
      return total;
    }
  }

  const cl = Number(probeRes.headers.get('content-length') || 0);
  if (probeRes.status === 200 && cl > 1) {
    driveSizeCache.set(fileId, cl);
    return cl;
  }

  return null;
}

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
    const base = path
      .basename(file.originalname || 'media', ext)
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .slice(0, 40);
    cb(null, `${Date.now()}-${base || 'file'}${ext}`);
  },
});

const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
});

async function startServer() {
  readSettingsFromDisk();
  readAnalyticsFromDisk();

  // Ensure embedded Google Drive sample (id 5006) exists in catalog if not already saved
  const currentCatalog = readCatalogFromDisk();
  if (!currentCatalog.some((v) => v.id === 5006)) {
    saveCatalogToDisk([INITIAL_CATALOG[0], ...currentCatalog]);
  }

  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', true);
  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));

  app.use('/uploads', express.static(UPLOADS_DIR));

  // --- PUBLIC SITE CONFIG ---
  app.get('/api/site-config', (_req: Request, res: Response) => {
    const s = readSettingsFromDisk();
    res.json({
      ok: true,
      freePreviewEnabled: s.freePreviewEnabled,
      freePreviewSeconds: s.freePreviewSeconds,
      unlockMode: s.unlockMode,
      allAccessPrice: s.allAccessPrice,
      manualKeyPath: s.manualKeyPath,
      logoUrl: s.logoUrl,
      categories: s.categories,
    });
  });

  // --- VISIT & IP/DEVICE/ACTION TRACKING ---
  app.post('/api/track-visit', (req: Request, res: Response) => {
    const visitorId = String(req.body?.visitorId || '').trim().slice(0, 64) || 'anon';
    const videoId = Number(req.body?.videoId || 0);
    const action = String(req.body?.action || 'Amefungua Tovuti').trim().slice(0, 140);
    const pagePath = String(req.body?.pagePath || '/').trim().slice(0, 160);
    const videoTitle = req.body?.videoTitle ? String(req.body.videoTitle).slice(0, 140) : undefined;
    const countHit = req.body?.countHit !== false;

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '');
    const device = parseUserDevice(ua);
    const now = Date.now();

    const analytics = readAnalyticsFromDisk();
    const today = new Date().toISOString().slice(0, 10);

    if (countHit) {
      analytics.totalVisits += 1;
      analytics.dailyVisits[today] = (analytics.dailyVisits[today] || 0) + 1;
    }

    if (visitorId && !analytics.uniqueVisitors.includes(visitorId)) {
      analytics.uniqueVisitors.push(visitorId);
      if (analytics.uniqueVisitors.length > 10000) {
        analytics.uniqueVisitors = analytics.uniqueVisitors.slice(-10000);
      }
    }

    const existingIdx = analytics.visitors.findIndex(
      (v) => v.visitorId === visitorId || (v.ip === ip && v.device === device && visitorId === 'anon')
    );

    if (existingIdx >= 0) {
      const existing = analytics.visitors[existingIdx];
      const updated: VisitorRecord = {
        ...existing,
        ip,
        device,
        userAgent: ua.slice(0, 220),
        action,
        pagePath,
        videoTitle: videoTitle || existing.videoTitle,
        visitsCount: existing.visitsCount + (countHit ? 1 : 0),
        lastSeenAt: now,
      };
      analytics.visitors.splice(existingIdx, 1);
      analytics.visitors.unshift(updated);
    } else {
      analytics.visitors.unshift({
        visitorId,
        ip,
        device,
        userAgent: ua.slice(0, 220),
        action,
        pagePath,
        videoTitle,
        visitsCount: 1,
        firstSeenAt: now,
        lastSeenAt: now,
      });
    }

    if (analytics.visitors.length > 300) {
      analytics.visitors = analytics.visitors.slice(0, 300);
    }
    saveAnalyticsToDisk(analytics);

    if (videoId > 0) {
      const items = readCatalogFromDisk();
      const idx = items.findIndex((v) => v.id === videoId);
      if (idx >= 0) {
        items[idx].views = (items[idx].views || 0) + 1;
        saveCatalogToDisk(items);
      }
    }

    res.json({ ok: true });
  });

  // --- MANUAL KEY REQUESTS (PUBLIC + ADMIN APPROVAL) ---
  app.post('/api/manual-requests', (req: Request, res: Response) => {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const rawPhone = String(req.body?.phone || '').trim();
    const visitorId = String(req.body?.visitorId || '').trim().slice(0, 64);

    if (!name || name.length < 2) {
      res.status(400).json({ ok: false, error: 'Weka jina lako kamili.' });
      return;
    }
    const cleanPhone = rawPhone.replace(/[^\d+]/g, '');
    if (cleanPhone.length < 9) {
      res.status(400).json({ ok: false, error: 'Weka namba sahihi ya simu.' });
      return;
    }

    const ip = getClientIp(req);
    const device = parseUserDevice(String(req.headers['user-agent'] || ''));
    const now = Date.now();
    const requestToken = crypto.randomBytes(16).toString('hex');
    const id = `REQ${now.toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const record: ManualRequestRecord = {
      id,
      requestToken,
      name,
      phone: normalizeHarakaPhone(cleanPhone) || cleanPhone,
      visitorId,
      ip,
      device,
      status: 'pending',
      grantType: 'all',
      videoLimit: null,
      watchedVideoIds: [],
      createdAt: now,
      updatedAt: now,
    };

    const list = readManualRequestsFromDisk();
    list.unshift(record);
    saveManualRequestsToDisk(list.slice(0, 500));

    res.json({ ok: true, request: record });
  });

  app.get('/api/manual-requests/status', (req: Request, res: Response) => {
    const token = String(req.query?.token || '').trim();
    if (!token) {
      res.status(404).json({ ok: false, error: 'Token haipo.' });
      return;
    }
    const list = readManualRequestsFromDisk();
    const found = list.find((r) => r.requestToken === token);
    if (!found) {
      res.status(404).json({ ok: false, error: 'Ombi halikupatikana.' });
      return;
    }
    res.json({ ok: true, request: found });
  });

  app.post('/api/manual-requests/consume', (req: Request, res: Response) => {
    const token = String(req.body?.token || '').trim();
    const videoId = Number(req.body?.videoId || 0);
    if (!token || !videoId) {
      res.status(400).json({ ok: false, allowed: false });
      return;
    }

    const list = readManualRequestsFromDisk();
    const idx = list.findIndex((r) => r.requestToken === token);
    if (idx < 0) {
      res.status(404).json({ ok: false, allowed: false });
      return;
    }

    const rec = list[idx];
    if (rec.status !== 'approved') {
      res.json({ ok: true, allowed: false, request: rec });
      return;
    }

    if (rec.grantType === 'all' || !rec.videoLimit) {
      if (!rec.watchedVideoIds.includes(videoId)) {
        rec.watchedVideoIds.push(videoId);
        rec.updatedAt = Date.now();
        list[idx] = rec;
        saveManualRequestsToDisk(list);
      }
      res.json({ ok: true, allowed: true, request: rec });
      return;
    }

    if (rec.watchedVideoIds.includes(videoId)) {
      res.json({ ok: true, allowed: true, request: rec });
      return;
    }

    if (rec.watchedVideoIds.length < rec.videoLimit) {
      rec.watchedVideoIds.push(videoId);
      rec.updatedAt = Date.now();
      list[idx] = rec;
      saveManualRequestsToDisk(list);
      res.json({ ok: true, allowed: true, request: rec });
      return;
    }

    res.json({ ok: true, allowed: false, limitReached: true, request: rec });
  });

  // --- ADMIN AUTH & SETTINGS ---
  app.post('/api/admin/verify-pin', (req: Request, res: Response) => {
    const pin = String(req.body?.pin || '').trim();
    const settings = readSettingsFromDisk();
    if (!pin || hashPin(pin) !== settings.pinHash) {
      res.status(401).json({ ok: false, error: 'PIN si sahihi.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    adminSessions.add(token);
    res.json({ ok: true, token });
  });

  app.get('/api/admin/check-session', (req: Request, res: Response) => {
    const token = String(req.headers['x-admin-token'] || '');
    res.json({ ok: Boolean(token && adminSessions.has(token)) });
  });

  app.post('/api/admin/change-pin', requireAdmin, (req: Request, res: Response) => {
    const currentPin = String(req.body?.currentPin || '').trim();
    const newPin = String(req.body?.newPin || '').trim();
    const settings = readSettingsFromDisk();

    if (!currentPin || hashPin(currentPin) !== settings.pinHash) {
      res.status(400).json({ ok: false, error: 'PIN ya sasa si sahihi.' });
      return;
    }
    if (newPin.length < 4) {
      res.status(400).json({ ok: false, error: 'PIN mpya lazima iwe na angalau herufi/namba 4.' });
      return;
    }

    settings.pinHash = hashPin(newPin);
    saveSettingsToDisk(settings);
    res.json({ ok: true });
  });

  app.post('/api/admin/settings', requireAdmin, (req: Request, res: Response) => {
    const settings = readSettingsFromDisk();
    if (typeof req.body?.freePreviewEnabled === 'boolean') {
      settings.freePreviewEnabled = req.body.freePreviewEnabled;
    }
    if (req.body?.unlockMode === 'all' || req.body?.unlockMode === 'single') {
      settings.unlockMode = req.body.unlockMode;
    }
    if (req.body?.allAccessPrice !== undefined) {
      const nextPrice = Math.max(100, Math.round(Number(req.body.allAccessPrice) || 1000));
      settings.allAccessPrice = nextPrice;
    }
    if (typeof req.body?.manualKeyPath === 'string' && req.body.manualKeyPath.trim()) {
      settings.manualKeyPath = normalizeManualKeyPath(req.body.manualKeyPath);
    }
    if (typeof req.body?.logoUrl === 'string' && req.body.logoUrl.trim()) {
      settings.logoUrl = req.body.logoUrl.trim();
    }
    saveSettingsToDisk(settings);
    res.json({
      ok: true,
      freePreviewEnabled: settings.freePreviewEnabled,
      freePreviewSeconds: settings.freePreviewSeconds,
      unlockMode: settings.unlockMode,
      allAccessPrice: settings.allAccessPrice,
      manualKeyPath: settings.manualKeyPath,
      logoUrl: settings.logoUrl,
      categories: settings.categories,
    });
  });

  app.post('/api/admin/categories', requireAdmin, (req: Request, res: Response) => {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ ok: false, error: 'Weka jina la kategoria.' });
      return;
    }
    const settings = readSettingsFromDisk();
    if (!settings.categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      settings.categories.push(name);
      saveSettingsToDisk(settings);
    }
    res.json({ ok: true, categories: settings.categories });
  });

  app.delete('/api/admin/categories/:name', requireAdmin, (req: Request, res: Response) => {
    const name = decodeURIComponent(String(req.params.name || '')).trim();
    const settings = readSettingsFromDisk();
    if (settings.categories.length <= 1) {
      res.status(400).json({ ok: false, error: 'Lazima ubaki na angalau kategoria moja.' });
      return;
    }
    settings.categories = settings.categories.filter(
      (c) => c.toLowerCase() !== name.toLowerCase()
    );
    saveSettingsToDisk(settings);
    res.json({ ok: true, categories: settings.categories });
  });

  app.get('/api/admin/stats', requireAdmin, (_req: Request, res: Response) => {
    const analytics = readAnalyticsFromDisk();
    const orders = readOrdersFromDisk();
    const today = new Date().toISOString().slice(0, 10);
    const paidOrders = orders.filter((o) => o.status === 'completed');
    const totalRevenue = paidOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);

    res.json({
      ok: true,
      totalVisits: analytics.totalVisits,
      todayVisits: analytics.dailyVisits[today] || 0,
      uniqueVisitorsCount: analytics.uniqueVisitors.length,
      paidCount: paidOrders.length,
      pendingCount: orders.filter((o) => o.status === 'pending').length,
      totalRevenue,
      orders: orders.slice(0, 100),
      visitors: (analytics.visitors || []).slice(0, 200),
    });
  });

  app.get('/api/admin/manual-requests', requireAdmin, (_req: Request, res: Response) => {
    res.json({ ok: true, requests: readManualRequestsFromDisk() });
  });

  app.post('/api/admin/manual-requests/:id/approve', requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const grantType = req.body?.grantType === 'limited' ? 'limited' : 'all';
    const rawLimit = Number(req.body?.videoLimit || 0);
    const videoLimit = grantType === 'limited' ? Math.max(1, Math.round(rawLimit || 1)) : null;

    const list = readManualRequestsFromDisk();
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) {
      res.status(404).json({ ok: false, error: 'Ombi halikupatikana.' });
      return;
    }

    list[idx] = {
      ...list[idx],
      status: 'approved',
      grantType,
      videoLimit,
      updatedAt: Date.now(),
    };
    saveManualRequestsToDisk(list);
    res.json({ ok: true, request: list[idx], requests: list });
  });

  app.post('/api/admin/manual-requests/:id/reject', requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const list = readManualRequestsFromDisk();
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) {
      res.status(404).json({ ok: false, error: 'Ombi halikupatikana.' });
      return;
    }
    list[idx] = {
      ...list[idx],
      status: 'rejected',
      updatedAt: Date.now(),
    };
    saveManualRequestsToDisk(list);
    res.json({ ok: true, request: list[idx], requests: list });
  });

  app.delete('/api/admin/manual-requests/:id', requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const list = readManualRequestsFromDisk().filter((r) => r.id !== id);
    saveManualRequestsToDisk(list);
    res.json({ ok: true, requests: list });
  });

  // --- VIDEO CATALOG API ---
  app.get('/api/videos', (_req: Request, res: Response) => {
    const items = readCatalogFromDisk();
    res.json({ ok: true, videos: items });
  });

  app.post('/api/videos', requireAdmin, (req: Request, res: Response) => {
    const body = req.body || {};
    const title = String(body.title || '').trim();
    if (!title) {
      res.status(400).json({ ok: false, error: 'Jina la video linahitajika.' });
      return;
    }

    const items = readCatalogFromDisk();
    const maxId = items.reduce((max, item) => Math.max(max, item.id || 0), 5000);
    const newId = maxId + 1;
    const isFree = Boolean(body.isFree) || Number(body.price) === 0;
    const price = isFree ? 0 : Math.max(100, Number(body.price || 1000));
    const priceLabel = isFree ? 'BURE' : `TSh ${price.toLocaleString()}`;
    const rawDuration = Number(body.durationSec || 0);
    const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : 0;
    const durationLabel = formatDurationLabel(durationSec);

    const slugBase = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);

    const newItem: VideoItem = {
      id: newId,
      slug: `${slugBase || 'video'}-${newId}`,
      title,
      creator: String(body.creator || 'Wakubwa Tu').trim() || 'Wakubwa Tu',
      category: String(body.category || 'Wakubwa Tu').trim() || 'Wakubwa Tu',
      description: String(body.description || 'Video ya kipekee kwa wakubwa tu (18+).').trim(),
      isFree,
      price,
      currency: 'TZS',
      priceLabel,
      views: 1,
      durationSec,
      durationLabel,
      aspectRatio:
        body.aspectRatio === 'portrait' || body.aspectRatio === 'square'
          ? body.aspectRatio
          : 'landscape',
      sourceType: body.sourceType || 'mp4',
      videoUrl: body.videoUrl ? String(body.videoUrl) : undefined,
      originalUrl: body.originalUrl ? String(body.originalUrl) : undefined,
      thumbUrl: body.thumbUrl ? String(body.thumbUrl) : undefined,
      coverAccent: '#ff0000',
      coverSecondary: '#18181b',
    };

    const updated = [newItem, ...items];
    saveCatalogToDisk(updated);
    res.json({ ok: true, video: newItem, videos: updated });
  });

  app.put('/api/videos/:id', requireAdmin, (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const body = req.body || {};
    const items = readCatalogFromDisk();
    const idx = items.findIndex((v) => v.id === id);

    if (idx < 0) {
      res.status(404).json({ ok: false, error: 'Video haijapatikana.' });
      return;
    }

    const existing = items[idx];
    const nextIsFree =
      body.isFree !== undefined
        ? Boolean(body.isFree)
        : body.price !== undefined
        ? Number(body.price) === 0
        : Boolean(existing.isFree || existing.price === 0);

    const nextPrice = nextIsFree
      ? 0
      : body.price !== undefined
      ? Math.max(100, Number(body.price) || 1000)
      : Math.max(100, existing.price || 1000);
    const nextPriceLabel = nextIsFree ? 'BURE' : `TSh ${nextPrice.toLocaleString()}`;

    const rawDuration =
      body.durationSec !== undefined ? Number(body.durationSec) : existing.durationSec;
    const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : 0;

    const updatedItem: VideoItem = {
      ...existing,
      title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
      creator:
        body.creator !== undefined
          ? String(body.creator).trim() || existing.creator
          : existing.creator,
      category:
        body.category !== undefined
          ? String(body.category).trim() || existing.category
          : existing.category,
      description:
        body.description !== undefined ? String(body.description).trim() : existing.description,
      isFree: nextIsFree,
      price: nextPrice,
      priceLabel: nextPriceLabel,
      durationSec,
      durationLabel: formatDurationLabel(durationSec),
      aspectRatio:
        body.aspectRatio === 'portrait' ||
        body.aspectRatio === 'square' ||
        body.aspectRatio === 'landscape'
          ? body.aspectRatio
          : existing.aspectRatio,
      sourceType: body.sourceType || existing.sourceType,
      videoUrl: body.videoUrl !== undefined ? String(body.videoUrl) || undefined : existing.videoUrl,
      originalUrl:
        body.originalUrl !== undefined
          ? String(body.originalUrl) || undefined
          : existing.originalUrl,
      thumbUrl: body.thumbUrl !== undefined ? String(body.thumbUrl) || undefined : existing.thumbUrl,
    };

    items[idx] = updatedItem;
    saveCatalogToDisk(items);
    res.json({ ok: true, video: updatedItem, videos: items });
  });

  app.delete('/api/videos/:id', requireAdmin, (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const items = readCatalogFromDisk();
    const updated = items.filter((v) => v.id !== id);
    saveCatalogToDisk(updated);
    res.json({ ok: true, videos: updated });
  });

  // --- FILE UPLOAD (Video / Thumbnail / Logo) ---
  app.post(
    '/api/upload',
    requireAdmin,
    uploadMiddleware.single('file'),
    (req: Request, res: Response) => {
      if (!req.file) {
        res.status(400).json({ ok: false, error: 'Hakuna faili lililopakiwa.' });
        return;
      }
      const fileUrl = `/uploads/${req.file.filename}`;
      const suggestedTitle = cleanTitleFromFilename(req.file.originalname || req.file.filename);
      res.json({
        ok: true,
        url: fileUrl,
        filename: req.file.originalname,
        suggestedTitle,
        mimeType: req.file.mimetype,
        size: req.file.size,
      });
    }
  );

  app.post('/api/upload-thumbnail', requireAdmin, (req: Request, res: Response) => {
    const dataUrl = String(req.body?.dataUrl || '');
    const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
    if (!match) {
      res.status(400).json({ ok: false, error: 'Muundo wa picha si sahihi.' });
      return;
    }
    const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpg';
    const filename = `thumb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const targetPath = path.join(UPLOADS_DIR, filename);
    fs.writeFileSync(targetPath, Buffer.from(match[2], 'base64'));
    res.json({ ok: true, url: `/uploads/${filename}` });
  });

  app.post('/api/probe-link', requireAdmin, async (req: Request, res: Response) => {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      res
        .status(400)
        .json({ ok: false, error: 'Weka link sahihi inayoanza na http:// au https://' });
      return;
    }

    const driveId = extractGoogleDriveFileId(rawUrl);
    if (driveId) {
      let title = 'Google Drive Video';
      try {
        const pageRes = await fetch(`https://drive.google.com/file/d/${driveId}/view`, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        });
        const html = await pageRes.text();
        const ogMatch = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
        const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
        const rawTitle = ogMatch?.[1] || titleMatch?.[1] || '';
        if (rawTitle) {
          title = cleanTitleFromFilename(decodeHtmlEntities(rawTitle));
        }
      } catch {
        // ignore metadata fetch failure
      }

      res.json({
        ok: true,
        sourceType: 'gdrive',
        fileId: driveId,
        title,
        playableUrl: `/api/gdrive-stream/${driveId}`,
        fallbackThumbUrl: `/api/gdrive-thumb/${driveId}`,
      });
      return;
    }

    const lower = rawUrl.toLowerCase();
    if (lower.includes('.m3u8')) {
      res.json({
        ok: true,
        sourceType: 'm3u8',
        title: extractTitleFromUrlPath(rawUrl),
        playableUrl: rawUrl,
      });
      return;
    }

    let title = extractTitleFromUrlPath(rawUrl);
    try {
      const headRes = await fetch(rawUrl, { method: 'HEAD' });
      const disp = headRes.headers.get('content-disposition') || '';
      const fnMatch = disp.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
      if (fnMatch?.[1]) {
        title = cleanTitleFromFilename(fnMatch[1]);
      }
    } catch {
      // ignore HEAD errors
    }

    res.json({
      ok: true,
      sourceType: 'mp4',
      title,
      playableUrl: rawUrl,
    });
  });

  // --- GOOGLE DRIVE CHUNKED DIRECT VIDEO STREAM PROXY ---
  app.head('/api/gdrive-stream/:fileId', async (req: Request, res: Response) => {
    const fileId = String(req.params.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!fileId) {
      res.status(400).end();
      return;
    }
    const totalSize = await getDriveFileTotalSize(fileId);
    if (!totalSize) {
      res.status(502).end();
      return;
    }
    res.status(200);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(totalSize));
    res.end();
  });

  app.get('/api/gdrive-stream/:fileId', async (req: Request, res: Response) => {
    const fileId = String(req.params.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!fileId) {
      res.status(400).send('Invalid file ID');
      return;
    }

    const CHUNK_SIZE = 2 * 1024 * 1024; // 2MB fast chunks so moov & seek respond immediately
    const totalSize = await getDriveFileTotalSize(fileId);
    const rawRange = String(req.headers.range || '');

    let upstreamRangeHeader = rawRange;
    if (totalSize && totalSize > 0) {
      let start = 0;
      let end = Math.min(CHUNK_SIZE - 1, totalSize - 1);

      const m = rawRange.match(/bytes=(\d+)-(\d*)/);
      if (m) {
        start = Math.min(Number(m[1]), totalSize - 1);
        if (m[2]) {
          const reqEnd = Math.min(Number(m[2]), totalSize - 1);
          end = Math.min(reqEnd, start + CHUNK_SIZE * 2 - 1);
        } else {
          end = Math.min(start + CHUNK_SIZE - 1, totalSize - 1);
        }
      }
      upstreamRangeHeader = `bytes=${start}-${end}`;
    }

    const targetUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
      fileId
    )}&export=download&confirm=t`;

    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      const upstream = await fetch(targetUrl, {
        headers: {
          ...(upstreamRangeHeader ? { Range: upstreamRangeHeader } : {}),
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: controller.signal,
      });

      const contentType = upstream.headers.get('content-type') || 'video/mp4';
      if (contentType.includes('text/html')) {
        res.status(502).send('Google Drive file is not publicly accessible.');
        return;
      }

      const outContentType = contentType === 'application/octet-stream' ? 'video/mp4' : contentType;
      res.status(upstream.status);
      res.setHeader('Content-Type', outContentType);
      res.setHeader('Accept-Ranges', 'bytes');

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);

      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('stream/web').ReadableStream
      );
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).send('Failed to stream Google Drive video');
      }
    }
  });

  app.get('/api/gdrive-thumb/:fileId', async (req: Request, res: Response) => {
    const fileId = String(req.params.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!fileId) {
      res.status(404).end();
      return;
    }
    try {
      const thumbRes = await fetch(`https://drive.google.com/thumbnail?id=${fileId}&sz=w1280`);
      if (!thumbRes.ok || !thumbRes.body) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', thumbRes.headers.get('content-type') || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      const nodeStream = Readable.fromWeb(
        thumbRes.body as unknown as import('stream/web').ReadableStream
      );
      nodeStream.pipe(res);
    } catch {
      res.status(404).end();
    }
  });

  // --- HARAKAPAY API ---
  app.post('/api/create-payment', async (req: Request, res: Response) => {
    const phone = normalizeHarakaPhone(String(req.body?.phone || ''));
    const pageId = Number(req.body?.page_id || 0);
    const slug = String(req.body?.slug || '');
    const items = readCatalogFromDisk();
    const matchedVideo = items.find((v) => v.id === pageId);
    const settings = readSettingsFromDisk();
    const requestedType =
      req.body?.purchase_type === 'single'
        ? 'single'
        : req.body?.purchase_type === 'all'
        ? 'all'
        : settings.unlockMode;
    const baseAmount =
      requestedType === 'all'
        ? Math.max(100, settings.allAccessPrice || 1000)
        : Math.max(100, Number(matchedVideo?.price || req.body?.amount || 1000));
    // Fee margin (kama SilaFlix): tunaongeza tu kiasi HarakaPay anachotakiwa kukusanya;
    // entitlement ya mtumiaji inabaki kwenye baseAmount.
    const feeMarginPercent = Number(process.env.FEE_MARGIN_PERCENT || 6.4);
    const amount = baseAmount;
    const collectAmount = Math.round(baseAmount * (1 + feeMarginPercent / 100));
    const videoTitle =
      requestedType === 'all'
        ? 'Fungua Video Zote (WAKUBWA TU)'
        : matchedVideo?.title || String(req.body?.description || `Video ${pageId}`);

    if (!phone) {
      res.status(400).json({
        ok: false,
        error: 'Weka namba sahihi ya simu (mfano: 0712345678 au 0612345678).',
      });
      return;
    }

    if (!pageId) {
      res.status(400).json({
        ok: false,
        error: 'Video haijatambulika. Chagua video tena.',
      });
      return;
    }

    const apiKey = getHarakaApiKey();
    const webhookUrl = buildWebhookUrl(req);

    if (apiKey) {
      try {
        const hpResponse = await fetch(`${HARAKAPAY_BASE_URL}/api/v1/collect`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey,
          },
          body: JSON.stringify({
            phone,
            amount: collectAmount,
            description: videoTitle,
            ...(webhookUrl ? { webhook_url: webhookUrl } : {}),
          }),
        });

        const hpData = await hpResponse.json();
        if (!hpResponse.ok || !hpData?.success || !hpData?.order_id) {
          res.status(hpResponse.status >= 400 ? hpResponse.status : 400).json({
            ok: false,
            error:
              hpData?.error ||
              hpData?.message ||
              'HarakaPay imeshindwa kutuma ombi la USSD push. Jaribu tena.',
          });
          return;
        }

        const orderId = String(hpData.order_id);
        console.log('[WAKUBWA] HarakaPay collect:', JSON.stringify({ baseAmount, feeMarginPercent, collectAmount, orderId }));
        upsertOrder({
          orderId,
          pageId,
          slug,
          videoTitle,
          phone,
          amount: baseAmount, // entitlement inabaki base price
          status: 'pending',
          createdAt: Date.now(),
          sandbox: false,
        });

        res.json({
          ok: true,
          order_id: orderId,
          phone,
          phone_display: phone,
          amount: hpData.amount,
          net_amount: hpData.net_amount,
          fee: hpData.fee,
          message: hpData.message || 'USSD push sent to phone',
          sandbox: false,
        });
        return;
      } catch {
        res.status(502).json({
          ok: false,
          error: 'Imeshindwa kuwasiliana na HarakaPay API. Hakikisha mtandao upo sawa.',
        });
        return;
      }
    }

    const orderId = `HP${Date.now()}`;
    upsertOrder({
      orderId,
      pageId,
      slug,
      videoTitle,
      phone,
      amount,
      status: 'pending',
      createdAt: Date.now(),
      sandbox: true,
    });

    res.json({
      ok: true,
      order_id: orderId,
      phone,
      phone_display: phone,
      amount,
      message: 'USSD push sent to phone (Preview mode)',
      sandbox: true,
    });
  });

  app.get('/api/check-payment', async (req: Request, res: Response) => {
    const orderId = String(req.query?.order_id || '').trim();
    const forceConfirm = req.query?.confirm === '1';

    if (!orderId) {
      res.status(400).json({ ok: false, status: 'failed', error: 'Order ID haipo.' });
      return;
    }

    const cached = findOrder(orderId);
    if (cached && !cached.sandbox && (cached.status === 'completed' || cached.status === 'failed')) {
      res.json({
        ok: true,
        order_id: orderId,
        status: cached.status,
        sandbox: false,
      });
      return;
    }

    const apiKey = getHarakaApiKey();
    if (apiKey && (!cached || !cached.sandbox)) {
      try {
        const hpRes = await fetch(
          `${HARAKAPAY_BASE_URL}/api/v1/status/${encodeURIComponent(orderId)}`,
          {
            method: 'GET',
            headers: { 'X-API-Key': apiKey },
          }
        );

        const hpData = await hpRes.json();
        const paymentStatus = String(hpData?.payment?.status || 'pending').toLowerCase();

        if (cached && (paymentStatus === 'completed' || paymentStatus === 'failed')) {
          cached.status = paymentStatus === 'completed' ? 'completed' : 'failed';
          if (cached.status === 'completed') cached.completedAt = Date.now();
          upsertOrder(cached);
        }

        res.json({
          ok: Boolean(hpData?.success),
          order_id: orderId,
          status: paymentStatus,
          payment: hpData?.payment || null,
          sandbox: false,
        });
        return;
      } catch {
        res.status(502).json({ ok: false, order_id: orderId, status: 'pending' });
        return;
      }
    }

    if (!cached) {
      res.status(404).json({ ok: false, status: 'failed', error: 'Malipo hayakupatikana.' });
      return;
    }

    if (forceConfirm || Date.now() - cached.createdAt >= 5000) {
      cached.status = 'completed';
      cached.completedAt = Date.now();
      upsertOrder(cached);
    }

    res.json({
      ok: true,
      order_id: cached.orderId,
      status: cached.status,
      sandbox: true,
    });
  });

  app.post('/api/harakapay-webhook', (req: Request, res: Response) => {
    const orderId = String(req.body?.order_id || '').trim();
    const rawStatus = String(req.body?.status || '').toLowerCase();

    if (orderId && (rawStatus === 'completed' || rawStatus === 'failed')) {
      const existing = findOrder(orderId);
      if (existing) {
        existing.status = rawStatus === 'completed' ? 'completed' : 'failed';
        if (existing.status === 'completed') existing.completedAt = Date.now();
        upsertOrder(existing);
      } else {
        upsertOrder({
          orderId,
          pageId: 0,
          slug: '',
          videoTitle: 'Malipo',
          phone: '',
          amount: Number(req.body?.amount || 0),
          status: rawStatus === 'completed' ? 'completed' : 'failed',
          createdAt: Date.now(),
          completedAt: rawStatus === 'completed' ? Date.now() : undefined,
          sandbox: false,
        });
      }
    }

    res.status(200).json({ received: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`WAKUBWA TU server running on http://0.0.0.0:${port}`);
  });
}

startServer();
