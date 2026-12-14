import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import ffmpegPath from 'ffmpeg-static';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

// Cloud configuration (Free tier: Supabase + Cloudinary)
const SUPABASE_URL = (process.env.SUPABASE_URL || '')
  .trim()
  .replace(/\/rest\/v1\/?$/i, '')
  .replace(/\/+$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

const CLOUDINARY_CLOUD = process.env.CLOUDINARY_CLOUD_NAME || '';
const CLOUDINARY_KEY = process.env.CLOUDINARY_API_KEY || '';
const CLOUDINARY_SECRET = process.env.CLOUDINARY_API_SECRET || '';
const USE_CLOUDINARY = Boolean(CLOUDINARY_CLOUD && CLOUDINARY_KEY && CLOUDINARY_SECRET);

const DEFAULT_LOCKET_API_KEY = (
  process.env.LOCKET_FIREBASE_API_KEY || 'AIzaSyCQngaaXQIfJaH0aS2l7REgIjD7nL431So'
).trim();
const LOCKET_IOS_GMPID = '1:641029076083:ios:cc8eb46290d69b234fa606';
const LOCKET_IOS_BUNDLE_ID = 'com.locket.Locket';
const LOCKET_IOS_UA = 'com.locket.Locket/2.68.0 iPhone/18.1.0 hw/iPhone16,1';
const LOCKET_FIREBASE_HEADERS = {
  'User-Agent': LOCKET_IOS_UA,
  Accept: '*/*',
  'x-ios-bundle-identifier': LOCKET_IOS_BUNDLE_ID,
};
const LOCKET_HEADERS_BASE = {
  'User-Agent': LOCKET_IOS_UA,
  'Content-Type': 'application/json; charset=utf-8',
  Accept: '*/*',
  'x-ios-bundle-identifier': LOCKET_IOS_BUNDLE_ID,
};

function buildLocketAnalytics(seed = '') {
  const instId = crypto
    .createHash('md5')
    .update(seed || 'locket-pwa-ios')
    .digest('hex')
    .slice(0, 22);
  return {
    ios_version: '2.68.0.2523',
    experiments: {
      flag_18: { '@type': 'type.googleapis.com/google.protobuf.Int64Value', value: '1203' },
      flag_7: { '@type': 'type.googleapis.com/google.protobuf.Int64Value', value: '800' },
      flag_10: { '@type': 'type.googleapis.com/google.protobuf.Int64Value', value: '505' },
    },
    installation_id: instId,
    platform: 'ios',
  };
}

function randomAlnum(length = 20) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += chars[bytes[i] % chars.length];
  return out;
}

if (!USE_CLOUDINARY) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ============================================================================
// Password & Helpers
// ============================================================================
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function sanitizeUser(u) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatarEmoji: u.avatarEmoji || '👑',
    goldBadge: true,
    inviteCode: u.inviteCode,
    widgetToken: u.widgetToken,
    friends: u.friends || [],
    createdAt: u.createdAt,
  };
}

function getBaseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}`;
}

function toAbsoluteMediaUrl(req, mediaUrl) {
  if (/^https?:\/\//i.test(mediaUrl)) return mediaUrl;
  return `${getBaseUrl(req)}${mediaUrl}`;
}

// ============================================================================
// Database Layer (Supabase Postgres REST when configured, else local db.json)
// ============================================================================
function loadLocalDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const init = { users: [], sessions: {}, moments: [] };
    saveLocalDb(init);
    return init;
  }
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  } catch {
    return { users: [], sessions: {}, moments: [] };
  }
}

function saveLocalDb(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, DB_PATH);
}

let localDb = USE_SUPABASE ? null : loadLocalDb();

async function sbFetch(table, query = '', options = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${table}${query}`;
  const authHeaders = SUPABASE_KEY.startsWith('eyJ')
    ? { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
    : { apikey: SUPABASE_KEY };
  const res = await fetch(url, {
    ...options,
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
      Prefer: options.prefer || 'return=representation',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Supabase ${table} error (${res.status}): ${errText}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function mapUserFromSb(r) {
  if (!r) return null;
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    avatarEmoji: r.avatar_emoji || '👑',
    passwordHash: r.password_hash,
    inviteCode: r.invite_code,
    widgetToken: r.widget_token,
    friends: Array.isArray(r.friends) ? r.friends : [],
    createdAt: r.created_at,
  };
}

function mapMomentFromSb(r) {
  if (!r) return null;
  return {
    id: r.id,
    authorId: r.author_id,
    mediaType: r.media_type,
    mediaUrl: r.media_url,
    storageId: r.storage_id || '',
    caption: r.caption || '',
    captionStyle: r.caption_style || 'gold',
    badgeType: r.badge_type || 'none',
    badgeText: r.badge_text || '',
    filter: r.filter || 'none',
    recipients: Array.isArray(r.recipients) ? r.recipients : ['all'],
    reactions: Array.isArray(r.reactions) ? r.reactions : [],
    createdAt: r.created_at,
  };
}

const store = {
  async getStats() {
    if (!USE_SUPABASE) {
      return { users: localDb.users.length, moments: localDb.moments.length };
    }
    const [u, m] = await Promise.all([
      sbFetch('locket_users', '?select=id'),
      sbFetch('locket_moments', '?select=id'),
    ]);
    return { users: u.length, moments: m.length };
  },

  async findUserById(id) {
    if (!USE_SUPABASE) return localDb.users.find((u) => u.id === id) || null;
    const rows = await sbFetch('locket_users', `?id=eq.${encodeURIComponent(id)}&limit=1`);
    return mapUserFromSb(rows[0]);
  },

  async findUserByUsername(username) {
    const clean = username.toLowerCase();
    if (!USE_SUPABASE) return localDb.users.find((u) => u.username === clean) || null;
    const rows = await sbFetch('locket_users', `?username=eq.${encodeURIComponent(clean)}&limit=1`);
    return mapUserFromSb(rows[0]);
  },

  async findUserByWidgetToken(token) {
    if (!USE_SUPABASE) return localDb.users.find((u) => u.widgetToken === token) || null;
    const rows = await sbFetch(
      'locket_users',
      `?widget_token=eq.${encodeURIComponent(token)}&limit=1`
    );
    return mapUserFromSb(rows[0]);
  },

  async findUserByUsernameOrInvite(query) {
    const lower = query.toLowerCase();
    const upper = query.toUpperCase();
    if (!USE_SUPABASE) {
      return (
        localDb.users.find(
          (u) => u.username.toLowerCase() === lower || u.inviteCode.toUpperCase() === upper
        ) || null
      );
    }
    const byName = await sbFetch(
      'locket_users',
      `?username=eq.${encodeURIComponent(lower)}&limit=1`
    );
    if (byName[0]) return mapUserFromSb(byName[0]);
    const byCode = await sbFetch(
      'locket_users',
      `?invite_code=eq.${encodeURIComponent(upper)}&limit=1`
    );
    return mapUserFromSb(byCode[0]);
  },

  async getUsersByIds(ids) {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) return [];
    if (!USE_SUPABASE) {
      const set = new Set(unique);
      return localDb.users.filter((u) => set.has(u.id));
    }
    const inList = unique.map((id) => encodeURIComponent(id)).join(',');
    const rows = await sbFetch('locket_users', `?id=in.(${inList})`);
    return rows.map(mapUserFromSb);
  },

  async createUser(user) {
    if (!USE_SUPABASE) {
      localDb.users.push(user);
      saveLocalDb(localDb);
      return user;
    }
    const [row] = await sbFetch('locket_users', '', {
      method: 'POST',
      body: JSON.stringify({
        id: user.id,
        username: user.username,
        display_name: user.displayName,
        avatar_emoji: user.avatarEmoji,
        password_hash: user.passwordHash,
        invite_code: user.inviteCode,
        widget_token: user.widgetToken,
        friends: user.friends,
        created_at: user.createdAt,
      }),
    });
    return mapUserFromSb(row);
  },

  async updateUser(id, patch) {
    if (!USE_SUPABASE) {
      const u = localDb.users.find((x) => x.id === id);
      if (!u) return null;
      Object.assign(u, patch);
      saveLocalDb(localDb);
      return u;
    }
    const body = {};
    if (patch.displayName !== undefined) body.display_name = patch.displayName;
    if (patch.avatarEmoji !== undefined) body.avatar_emoji = patch.avatarEmoji;
    if (patch.widgetToken !== undefined) body.widget_token = patch.widgetToken;
    if (patch.friends !== undefined) body.friends = patch.friends;
    const [row] = await sbFetch('locket_users', `?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return mapUserFromSb(row);
  },

  async createSession(token, userId) {
    if (!USE_SUPABASE) {
      localDb.sessions[token] = userId;
      saveLocalDb(localDb);
      return;
    }
    await sbFetch('locket_sessions', '', {
      method: 'POST',
      body: JSON.stringify({ token, user_id: userId }),
    });
  },

  async getSessionUserId(token) {
    if (!USE_SUPABASE) return localDb.sessions[token] || null;
    const rows = await sbFetch(
      'locket_sessions',
      `?token=eq.${encodeURIComponent(token)}&select=user_id&limit=1`
    );
    return rows[0]?.user_id || null;
  },

  async deleteSession(token) {
    if (!USE_SUPABASE) {
      delete localDb.sessions[token];
      saveLocalDb(localDb);
      return;
    }
    await sbFetch('locket_sessions', `?token=eq.${encodeURIComponent(token)}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
    });
  },

  async listVisibleMoments(user, authorIdFilter = '') {
    const allowedAuthors = [user.id, ...(user.friends || [])];
    let list;
    if (!USE_SUPABASE) {
      const set = new Set(allowedAuthors);
      list = localDb.moments
        .filter((m) => set.has(m.authorId))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else {
      const inList = allowedAuthors.map((id) => encodeURIComponent(id)).join(',');
      const rows = await sbFetch(
        'locket_moments',
        `?author_id=in.(${inList})&order=created_at.desc&limit=150`
      );
      list = rows.map(mapMomentFromSb);
    }

    return list.filter((m) => {
      if (authorIdFilter && authorIdFilter !== 'all' && m.authorId !== authorIdFilter) {
        return false;
      }
      if (m.authorId === user.id) return true;
      if (!m.recipients || m.recipients.length === 0 || m.recipients.includes('all')) return true;
      return m.recipients.includes(user.id);
    });
  },

  async createMoment(moment) {
    if (!USE_SUPABASE) {
      localDb.moments.unshift(moment);
      saveLocalDb(localDb);
      return moment;
    }
    const [row] = await sbFetch('locket_moments', '', {
      method: 'POST',
      body: JSON.stringify({
        id: moment.id,
        author_id: moment.authorId,
        media_type: moment.mediaType,
        media_url: moment.mediaUrl,
        storage_id: moment.storageId || '',
        caption: moment.caption,
        caption_style: moment.captionStyle,
        badge_type: moment.badgeType,
        badge_text: moment.badgeText,
        filter: moment.filter,
        recipients: moment.recipients,
        reactions: moment.reactions,
        created_at: moment.createdAt,
      }),
    });
    return mapMomentFromSb(row);
  },

  async findMomentById(id) {
    if (!USE_SUPABASE) return localDb.moments.find((m) => m.id === id) || null;
    const rows = await sbFetch('locket_moments', `?id=eq.${encodeURIComponent(id)}&limit=1`);
    return mapMomentFromSb(rows[0]);
  },

  async updateMomentReactions(id, reactions) {
    if (!USE_SUPABASE) {
      const m = localDb.moments.find((x) => x.id === id);
      if (!m) return null;
      m.reactions = reactions;
      saveLocalDb(localDb);
      return m;
    }
    const [row] = await sbFetch('locket_moments', `?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ reactions }),
    });
    return mapMomentFromSb(row);
  },

  async deleteMoment(id) {
    if (!USE_SUPABASE) {
      const idx = localDb.moments.findIndex((m) => m.id === id);
      if (idx === -1) return;
      localDb.moments.splice(idx, 1);
      saveLocalDb(localDb);
      return;
    }
    await sbFetch('locket_moments', `?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
    });
  },
};

// ============================================================================
// Media Storage (Cloudinary Signed Upload when configured, else local disk)
// ============================================================================
function signCloudinary(params) {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto
    .createHash('sha1')
    .update(`${sorted}${CLOUDINARY_SECRET}`)
    .digest('hex');
}

async function saveMediaFile(file) {
  const isVideo = file.mimetype.startsWith('video/');
  if (USE_CLOUDINARY) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'locket-gold';
    const signature = signCloudinary({ folder, timestamp });
    const resourceType = isVideo ? 'video' : 'image';

    const form = new FormData();
    const blob = new Blob([file.buffer], { type: file.mimetype });
    form.append('file', blob, file.originalname || (isVideo ? 'clip.mp4' : 'photo.jpg'));
    form.append('api_key', CLOUDINARY_KEY);
    form.append('timestamp', String(timestamp));
    form.append('folder', folder);
    form.append('signature', signature);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/${resourceType}/upload`,
      { method: 'POST', body: form }
    );
    const data = await res.json();
    if (!res.ok || !data.secure_url) {
      throw new Error(data.error?.message || 'Cloudinary upload failed');
    }
    return {
      mediaType: isVideo ? 'video' : 'image',
      mediaUrl: data.secure_url,
      storageId: data.public_id,
    };
  }

  // Local disk fallback
  const ext = path.extname(file.originalname || '').toLowerCase() || (isVideo ? '.mp4' : '.jpg');
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.mov', '.webm'].includes(ext)
    ? ext
    : isVideo
      ? '.mp4'
      : '.jpg';
  const filename = `${Date.now()}_${uuidv4().slice(0, 8)}${safeExt}`;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), file.buffer);
  return {
    mediaType: isVideo ? 'video' : 'image',
    mediaUrl: `/uploads/${filename}`,
    storageId: filename,
  };
}

async function deleteMediaFile(moment) {
  if (!moment.storageId) return;
  if (USE_CLOUDINARY && !moment.mediaUrl.startsWith('/uploads/')) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinary({ public_id: moment.storageId, timestamp });
    const resourceType = moment.mediaType === 'video' ? 'video' : 'image';
    const form = new FormData();
    form.append('public_id', moment.storageId);
    form.append('api_key', CLOUDINARY_KEY);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
    await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/${resourceType}/destroy`,
      { method: 'POST', body: form }
    ).catch(() => {});
    return;
  }

  const filePath = path.join(UPLOAD_DIR, moment.storageId);
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // ignore
    }
  }
}

// ============================================================================
// Express App
// ============================================================================
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ hỗ trợ ảnh hoặc video.'));
    }
  },
});

// Disk-backed multer for Locket uploads so large videos never spike 512MB Render Free RAM
const locketDiskUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, os.tmpdir()),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
      cb(null, `lk_up_${Date.now()}_${uuidv4().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 60 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ hỗ trợ ảnh hoặc video.'));
    }
  },
});

const recentLocketUploads = []; // Non-sensitive diagnostics ring buffer (max 5)
function recordUploadDiag(entry) {
  recentLocketUploads.unshift({ at: new Date().toISOString(), ...entry });
  if (recentLocketUploads.length > 5) recentLocketUploads.length = 5;
}

const recentFeedDiag = []; // Non-sensitive feed/history diagnostics (max 5)
function recordFeedDiag(entry) {
  recentFeedDiag.unshift({ at: new Date().toISOString(), ...entry });
  if (recentFeedDiag.length > 5) recentFeedDiag.length = 5;
}

const recentViewsDiag = []; // Non-sensitive moment views diagnostics (max 5)
function recordViewsDiag(entry) {
  recentViewsDiag.unshift({ at: new Date().toISOString(), ...entry });
  if (recentViewsDiag.length > 5) recentViewsDiag.length = 5;
}

const app = express();
app.use((_req, res, next) => {
  res.setHeader('X-Locket-App', '1');
  next();
});
app.use(cors());
app.use(express.json({ limit: '2mb' }));
if (!USE_CLOUDINARY) {
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d' }));
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const authMiddleware = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const userId = token ? await store.getSessionUserId(token) : null;
  if (!userId) return res.status(401).json({ error: 'Chưa đăng nhập.' });
  const user = await store.findUserById(userId);
  if (!user) return res.status(401).json({ error: 'Phiên không hợp lệ.' });
  req.user = user;
  req.sessionToken = token;
  next();
});

app.get(
  '/api/health',
  asyncHandler(async (_req, res) => {
    const stats = await store.getStats();
    res.json({
      ok: true,
      db: USE_SUPABASE ? 'supabase' : 'local',
      media: USE_CLOUDINARY ? 'cloudinary' : 'local',
      ...stats,
      recentLocketUploads,
      recentFeedDiag,
      recentViewsDiag,
    });
  })
);

app.post(
  '/api/auth/register',
  asyncHandler(async (req, res) => {
    const username = String(req.body.username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '');
    const displayName = String(req.body.displayName || username).trim();
    const password = String(req.body.password || '');
    const avatarEmoji = String(req.body.avatarEmoji || '👑').slice(0, 4);

    if (username.length < 2) {
      return res.status(400).json({ error: 'Username tối thiểu 2 ký tự (a-z, 0-9, _).' });
    }
    if (password.length < 3) {
      return res.status(400).json({ error: 'Mật khẩu tối thiểu 3 ký tự.' });
    }
    if (await store.findUserByUsername(username)) {
      return res.status(409).json({ error: 'Username đã tồn tại.' });
    }

    const user = await store.createUser({
      id: uuidv4(),
      username,
      displayName: displayName || username,
      avatarEmoji,
      passwordHash: hashPassword(password),
      inviteCode: crypto.randomBytes(3).toString('hex').toUpperCase(),
      widgetToken: crypto.randomBytes(18).toString('hex'),
      friends: [],
      createdAt: new Date().toISOString(),
    });

    const token = crypto.randomBytes(24).toString('hex');
    await store.createSession(token, user.id);
    res.status(201).json({ token, user: sanitizeUser(user) });
  })
);

app.post(
  '/api/auth/login',
  asyncHandler(async (req, res) => {
    const username = String(req.body.username || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const user = await store.findUserByUsername(username);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Sai username hoặc mật khẩu.' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    await store.createSession(token, user.id);
    res.json({ token, user: sanitizeUser(user) });
  })
);

app.post(
  '/api/auth/logout',
  authMiddleware,
  asyncHandler(async (req, res) => {
    await store.deleteSession(req.sessionToken);
    res.json({ ok: true });
  })
);

app.get(
  '/api/me',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const baseUrl = getBaseUrl(req);
    const friendList = await store.getUsersByIds(req.user.friends || []);
    res.json({
      user: sanitizeUser(req.user),
      friends: friendList.map((f) => ({
        id: f.id,
        username: f.username,
        displayName: f.displayName,
        avatarEmoji: f.avatarEmoji || '✨',
      })),
      widget: {
        jsonUrl: `${baseUrl}/api/widget/latest?token=${req.user.widgetToken}`,
        imageUrl: `${baseUrl}/api/widget/latest.jpg?token=${req.user.widgetToken}`,
        appUrl: baseUrl,
      },
    });
  })
);

app.post(
  '/api/me/profile',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const patch = {};
    if (req.body.displayName) patch.displayName = String(req.body.displayName).trim().slice(0, 32);
    if (req.body.avatarEmoji) patch.avatarEmoji = String(req.body.avatarEmoji).trim().slice(0, 4);
    if (req.body.rotateWidgetToken) patch.widgetToken = crypto.randomBytes(18).toString('hex');
    const updated = await store.updateUser(req.user.id, patch);
    res.json({ user: sanitizeUser(updated) });
  })
);

app.post(
  '/api/friends/add',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const query = String(req.body.query || '').trim();
    if (!query) return res.status(400).json({ error: 'Nhập username hoặc mã mời.' });

    const target = await store.findUserByUsernameOrInvite(query);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy người dùng này.' });
    if (target.id === req.user.id) {
      return res.status(400).json({ error: 'Không thể tự kết bạn với chính mình.' });
    }

    const myFriends = [...new Set([...(req.user.friends || []), target.id])];
    const theirFriends = [...new Set([...(target.friends || []), req.user.id])];
    await Promise.all([
      store.updateUser(req.user.id, { friends: myFriends }),
      store.updateUser(target.id, { friends: theirFriends }),
    ]);

    res.json({
      ok: true,
      friend: {
        id: target.id,
        username: target.username,
        displayName: target.displayName,
        avatarEmoji: target.avatarEmoji || '✨',
      },
    });
  })
);

app.get(
  '/api/moments',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const authorId = req.query.authorId ? String(req.query.authorId) : 'all';
    const list = await store.listVisibleMoments(req.user, authorId);
    const authors = await store.getUsersByIds(list.map((m) => m.authorId));
    const authorMap = new Map(authors.map((a) => [a.id, a]));

    const enriched = list.map((m) => {
      const author = authorMap.get(m.authorId);
      return {
        ...m,
        authorName: author?.displayName || 'Unknown',
        authorUsername: author?.username || 'unknown',
        authorAvatar: author?.avatarEmoji || '✨',
        isOwner: m.authorId === req.user.id,
      };
    });
    res.json({ moments: enriched });
  })
);

app.post(
  '/api/moments',
  authMiddleware,
  upload.single('media'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Chưa có file ảnh/video.' });

    let recipients = ['all'];
    if (req.body.recipients) {
      try {
        const parsed = JSON.parse(req.body.recipients);
        if (Array.isArray(parsed) && parsed.length > 0) recipients = parsed;
      } catch {
        recipients = ['all'];
      }
    }

    const saved = await saveMediaFile(req.file);
    const moment = await store.createMoment({
      id: uuidv4(),
      authorId: req.user.id,
      mediaType: saved.mediaType,
      mediaUrl: saved.mediaUrl,
      storageId: saved.storageId,
      caption: String(req.body.caption || '').trim().slice(0, 120),
      captionStyle: String(req.body.captionStyle || 'gold'),
      badgeType: String(req.body.badgeType || 'none'),
      badgeText: String(req.body.badgeText || '').trim().slice(0, 48),
      filter: String(req.body.filter || 'none'),
      recipients,
      reactions: [],
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({
      moment: {
        ...moment,
        authorName: req.user.displayName,
        authorUsername: req.user.username,
        authorAvatar: req.user.avatarEmoji || '✨',
        isOwner: true,
      },
    });
  })
);

app.post(
  '/api/moments/:id/react',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const emoji = String(req.body.emoji || '❤️').trim().slice(0, 4);
    const moment = await store.findMomentById(req.params.id);
    if (!moment) return res.status(404).json({ error: 'Không tìm thấy ảnh.' });

    const nextReactions = [
      ...(moment.reactions || []),
      {
        userId: req.user.id,
        userName: req.user.displayName,
        emoji,
        createdAt: new Date().toISOString(),
      },
    ].slice(-50);

    await store.updateMomentReactions(moment.id, nextReactions);
    res.json({ ok: true, reactions: nextReactions });
  })
);

app.delete(
  '/api/moments/:id',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const moment = await store.findMomentById(req.params.id);
    if (!moment) return res.status(404).json({ error: 'Không tìm thấy ảnh.' });
    if (moment.authorId !== req.user.id) {
      return res.status(403).json({ error: 'Chỉ xóa được bài của chính mình.' });
    }
    await store.deleteMoment(moment.id);
    await deleteMediaFile(moment);
    res.json({ ok: true });
  })
);

app.get(
  '/api/widget/latest',
  asyncHandler(async (req, res) => {
    const token = String(req.query.token || '').trim();
    const user = await store.findUserByWidgetToken(token);
    if (!user) return res.status(401).json({ error: 'Invalid widget token' });

    const visible = await store.listVisibleMoments(user);
    const latest = visible.find((m) => m.mediaType === 'image') || visible[0];
    const baseUrl = getBaseUrl(req);

    res.setHeader('Cache-Control', 'no-store');
    if (!latest) {
      return res.json({ empty: true, appUrl: baseUrl, message: 'Chưa có khoảnh khắc nào' });
    }

    const author = await store.findUserById(latest.authorId);
    res.json({
      empty: false,
      id: latest.id,
      mediaType: latest.mediaType,
      imageUrl: toAbsoluteMediaUrl(req, latest.mediaUrl),
      caption: latest.caption,
      captionStyle: latest.captionStyle,
      badgeText: latest.badgeText,
      authorName: author?.displayName || 'Friend',
      authorAvatar: author?.avatarEmoji || '✨',
      createdAt: latest.createdAt,
      appUrl: baseUrl,
    });
  })
);

app.get(
  '/api/widget/latest.jpg',
  asyncHandler(async (req, res) => {
    const token = String(req.query.token || '').trim();
    const user = await store.findUserByWidgetToken(token);
    if (!user) return res.status(401).send('Invalid widget token');

    const visible = await store.listVisibleMoments(user);
    const latestImg = visible.find((m) => m.mediaType === 'image');
    if (!latestImg) return res.status(404).send('No image yet');

    res.setHeader('Cache-Control', 'no-store');
    if (/^https?:\/\//i.test(latestImg.mediaUrl)) {
      return res.redirect(302, latestImg.mediaUrl);
    }

    const filePath = path.join(UPLOAD_DIR, latestImg.storageId);
    if (!fs.existsSync(filePath)) return res.status(404).send('File missing');
    res.sendFile(filePath);
  })
);

// ============================================================================
// Locket Original Bridge (Firebase Auth + Storage + postMomentV2 / getLatestMomentV2)
// ============================================================================
function resolveLocketApiKey(bodyKey) {
  const key = String(bodyKey || DEFAULT_LOCKET_API_KEY || '').trim();
  if (!key) {
    throw new Error(
      'Thiếu LOCKET_FIREBASE_API_KEY (điền trong ô API Key trên form hoặc biến env LOCKET_FIREBASE_API_KEY trên Render).'
    );
  }
  return key;
}

app.post(
  '/api/locket/login',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim();
    const password = String(req.body.password || '');
    const apiKey = resolveLocketApiKey(req.body.apiKey);

    if (!email || !password) {
      return res.status(400).json({ error: 'Nhập đủ email và mật khẩu Locket.' });
    }

    const fbRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...LOCKET_FIREBASE_HEADERS },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    );
    const data = await fbRes.json().catch(() => ({}));
    if (!fbRes.ok || !data.idToken) {
      return res
        .status(401)
        .json({ error: data.error?.message || 'Đăng nhập Locket thất bại (kiểm tra email/mật khẩu/API key).' });
    }

    res.json({
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      localId: data.localId,
      email: data.email,
      displayName: data.displayName || data.email.split('@')[0],
      expiresIn: Number(data.expiresIn || 3600),
    });
  })
);

// Unified Sign-In: Authenticates with Locket Firebase Auth (or direct idToken),
// then auto-provisions/links a local PWA user + session in one step.
app.post(
  '/api/auth/locket-signin',
  asyncHandler(async (req, res) => {
    const directIdToken = String(req.body.idToken || '').trim();
    const directLocalId = String(req.body.localId || '').trim();
    let locketAuth;

    if (directIdToken && directLocalId) {
      locketAuth = {
        idToken: directIdToken,
        refreshToken: String(req.body.refreshToken || '').trim(),
        localId: directLocalId,
        email: String(req.body.email || `${directLocalId.slice(0, 8)}@locket.user`).trim(),
        displayName: String(req.body.displayName || 'Locket User').trim(),
        expiresIn: 3600,
      };
    } else {
      const email = String(req.body.email || '').trim();
      const password = String(req.body.password || '');
      const apiKey = resolveLocketApiKey(req.body.apiKey);
      if (!email || !password) {
        return res.status(400).json({ error: 'Nhập đủ email và mật khẩu Locket.' });
      }

      const fbRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...LOCKET_FIREBASE_HEADERS },
          body: JSON.stringify({ email, password, returnSecureToken: true }),
        }
      );
      const data = await fbRes.json().catch(() => ({}));
      if (!fbRes.ok || !data.idToken) {
        const rawErr = data.error?.message || '';
        const friendly =
          rawErr === 'INVALID_LOGIN_CREDENTIALS' || rawErr === 'INVALID_PASSWORD' || rawErr === 'EMAIL_NOT_FOUND'
            ? 'Sai email hoặc mật khẩu Locket gốc (nếu acc đăng ký bằng SĐT/Apple thì dùng chế độ Token).'
            : rawErr.includes('API_KEY_INVALID')
              ? 'Firebase API Key không hợp lệ.'
              : rawErr || 'Đăng nhập Locket thất bại.';
        return res.status(401).json({ error: friendly });
      }

      locketAuth = {
        idToken: data.idToken,
        refreshToken: data.refreshToken,
        localId: data.localId,
        email: data.email,
        displayName: data.displayName || data.email.split('@')[0],
        expiresIn: Number(data.expiresIn || 3600),
      };
    }

    // Auto-provision or match PWA user by sanitized username derived from email/localId
    const baseHandle = (locketAuth.email.split('@')[0] || locketAuth.localId.slice(0, 10))
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '')
      .slice(0, 24);
    const username = baseHandle.length >= 2 ? baseHandle : `lk_${locketAuth.localId.slice(0, 8).toLowerCase()}`;

    let user = await store.findUserByUsername(username);
    if (!user) {
      user = await store.createUser({
        id: uuidv4(),
        username,
        displayName: locketAuth.displayName || username,
        avatarEmoji: '💛',
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        inviteCode: crypto.randomBytes(3).toString('hex').toUpperCase(),
        widgetToken: crypto.randomBytes(18).toString('hex'),
        friends: [],
        createdAt: new Date().toISOString(),
      });
    }

    const pwaToken = crypto.randomBytes(24).toString('hex');
    await store.createSession(pwaToken, user.id);

    res.json({
      token: pwaToken,
      user: sanitizeUser(user),
      locket: locketAuth,
      hasServerApiKey: Boolean(DEFAULT_LOCKET_API_KEY),
    });
  })
);

app.post(
  '/api/locket/refresh',
  asyncHandler(async (req, res) => {
    const refreshToken = String(req.body.refreshToken || '').trim();
    const apiKey = resolveLocketApiKey(req.body.apiKey);
    if (!refreshToken) return res.status(400).json({ error: 'Thiếu refreshToken.' });

    const fbRes = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...LOCKET_FIREBASE_HEADERS,
        },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
      }
    );
    const data = await fbRes.json().catch(() => ({}));
    if (!fbRes.ok || !data.id_token) {
      return res.status(401).json({ error: data.error?.message || 'Không làm mới được token Locket.' });
    }

    res.json({
      idToken: data.id_token,
      refreshToken: data.refresh_token || refreshToken,
      localId: data.user_id,
      expiresIn: Number(data.expires_in || 3600),
    });
  })
);

const locketUserCache = new Map(); // uid -> { data, ts }
const LOCKET_USER_CACHE_TTL = 10 * 60 * 1000;

async function fetchLocketUserProfile(uid, idToken, appCheckToken = '') {
  if (!uid) return null;
  const cached = locketUserCache.get(uid);
  if (cached && Date.now() - cached.ts < LOCKET_USER_CACHE_TTL) {
    return cached.data;
  }
  const headers = {
    ...LOCKET_HEADERS_BASE,
    Authorization: `Bearer ${idToken}`,
  };
  if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

  try {
    const res = await fetch('https://api.locketcamera.com/fetchUserV2', {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: { user_uid: uid, analytics: buildLocketAnalytics(uid) } }),
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => ({}));
    const raw = body?.result?.data || body?.result || null;
    if (!raw) return null;
    const first = raw.first_name || '';
    const last = raw.last_name || '';
    const profile = {
      uid: raw.uid || uid,
      firstName: first,
      lastName: last,
      displayName: `${first} ${last}`.trim() || raw.username || uid.slice(0, 8),
      username: raw.username || '',
      profilePictureUrl: raw.profile_picture_url || '',
      badge: raw.badge || null,
    };
    locketUserCache.set(uid, { data: profile, ts: Date.now() });
    return profile;
  } catch {
    return null;
  }
}

async function fetchLocketFriendUidsFromFirestore(localId, idToken) {
  const uids = [];
  let pageToken = '';
  for (let page = 0; page < 5; page++) {
    const qs = new URLSearchParams({ pageSize: '100' });
    if (pageToken) qs.set('pageToken', pageToken);
    const url = `https://firestore.googleapis.com/v1/projects/locket-4252a/databases/(default)/documents/users/${encodeURIComponent(localId)}/friends?${qs}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) break;
    const data = await res.json().catch(() => ({}));
    const docs = Array.isArray(data.documents) ? data.documents : [];
    for (const doc of docs) {
      const fUid =
        doc?.fields?.user?.stringValue ||
        String(doc?.name || '').split('/').pop() ||
        '';
      if (fUid && fUid !== localId) uids.push(fUid);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return [...new Set(uids)];
}

async function resolveLocketUsersBatch(uids, idToken, appCheckToken = '') {
  const unique = [...new Set(uids.filter(Boolean))];
  const result = new Map();
  const concurrency = 8;
  for (let i = 0; i < unique.length; i += concurrency) {
    const chunk = unique.slice(i, i + concurrency);
    const profiles = await Promise.all(
      chunk.map((uid) => fetchLocketUserProfile(uid, idToken, appCheckToken))
    );
    chunk.forEach((uid, idx) => {
      if (profiles[idx]) result.set(uid, profiles[idx]);
    });
  }
  return result;
}

function buildLocketOverlay(caption, captionStyle = 'gold', customOverlay = null) {
  if (customOverlay && typeof customOverlay === 'object') {
    const text = String(customOverlay.text ?? caption ?? '').trim();
    const icon = customOverlay.icon ? String(customOverlay.icon).trim() : '';
    const rawId = String(customOverlay.overlay_id || 'caption:standard').trim();
    const overlayId = rawId.startsWith('caption:') ? rawId : `caption:${rawId}`;
    const dataType = String(customOverlay.type || 'standard').trim();
    const colors = Array.isArray(customOverlay.colors)
      ? customOverlay.colors.filter((c) => typeof c === 'string' && c.startsWith('#'))
      : [];
    const textColor = String(customOverlay.text_color || '#FFFFFFE6').trim();

    if (!text && !icon) return [];
    const maxLinesVal =
      dataType === 'static_content' || ['streak', 'time', 'review'].includes(dataType) ? '1' : '4';

    const overlayData = {
      text,
      type: dataType,
      text_color: textColor,
      max_lines: {
        value: maxLinesVal,
        '@type': 'type.googleapis.com/google.protobuf.Int64Value',
      },
      background: {
        material_blur: colors.length === 0 ? 'ultra_thin' : 'regular',
        colors,
      },
    };
    if (icon) {
      overlayData.icon = { data: icon, type: 'emoji' };
    }
    return [
      {
        overlay_type: 'caption',
        overlay_id: overlayId,
        alt_text: icon ? `${icon} ${text}`.trim() : text,
        data: overlayData,
      },
    ];
  }

  const text = String(caption || '').trim();
  if (!text) return [];
  const paletteMap = {
    glass: { text_color: '#FFFFFFE6', colors: [] },
    gold: { text_color: '#141108FF', colors: ['#FFE066', '#FFB800'] },
    sunset: { text_color: '#FFFFFFFF', colors: ['#FF6B6B', '#FFB800'] },
    neon: { text_color: '#FFFFFFFF', colors: ['#7C3AED', '#EC4899'] },
    polaroid: { text_color: '#111111FF', colors: ['#FFFFFF', '#EBEBF0'] },
    minimal: { text_color: '#FFD166FF', colors: ['#18181D', '#050508'] },
  };
  const pal = paletteMap[captionStyle] || paletteMap.glass;
  return [
    {
      overlay_type: 'caption',
      overlay_id: 'caption:standard',
      alt_text: text,
      data: {
        text,
        text_color: pal.text_color,
        type: 'standard',
        max_lines: {
          value: '4',
          '@type': 'type.googleapis.com/google.protobuf.Int64Value',
        },
        background: {
          material_blur: pal.colors.length === 0 ? 'ultra_thin' : 'regular',
          colors: pal.colors,
        },
      },
    },
  ];
}

function extractOverlayStyleFromMoment(m) {
  const caption = extractCaptionFromMoment(m);
  if (Array.isArray(m.overlays) && m.overlays.length > 0) {
    const ov = m.overlays[0];
    const d = ov?.data || {};
    const icon = typeof d.icon === 'string' ? d.icon : d.icon?.data || '';
    const colors = Array.isArray(d.background?.colors) ? d.background.colors : [];
    const textColor = d.text_color || '#FFFFFF';
    return { caption: d.text || caption, icon, colors, textColor, overlayId: ov.overlay_id || '' };
  }
  return { caption, icon: '', colors: [], textColor: '#FFFFFF', overlayId: '' };
}

function extractCaptionFromMoment(m) {
  if (m.caption && String(m.caption).trim()) return String(m.caption).trim();
  if (Array.isArray(m.overlays)) {
    for (const ov of m.overlays) {
      const txt = ov?.data?.text || ov?.alt_text;
      if (txt && String(txt).trim()) return String(txt).trim();
    }
  }
  return '';
}

app.post(
  '/api/locket/friends',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const localId = String(req.body.localId || '').trim();
    const appCheckToken = String(req.body.appCheckToken || '').trim();
    if (!idToken || !localId) {
      return res.status(401).json({ error: 'Thiếu idToken hoặc localId của Locket.' });
    }

    const extraUids = Array.isArray(req.body.extraUids) ? req.body.extraUids : [];
    const fsUids = await fetchLocketFriendUidsFromFirestore(localId, idToken);
    const allUids = [...new Set([...fsUids, ...extraUids.filter((u) => u && u !== localId)])];

    const profileMap = await resolveLocketUsersBatch([localId, ...allUids], idToken, appCheckToken);
    const selfProfile = profileMap.get(localId) || null;
    const friends = allUids.map((uid) => {
      const p = profileMap.get(uid);
      return (
        p || {
          uid,
          firstName: '',
          lastName: '',
          displayName: `Friend ${uid.slice(0, 6)}`,
          username: '',
          profilePictureUrl: '',
          badge: null,
        }
      );
    });

    res.json({ self: selfProfile, friends, sourceCount: fsUids.length });
  })
);

function decodeFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) {
    const ms = Date.parse(val.timestampValue);
    return {
      iso: val.timestampValue,
      _seconds: Number.isFinite(ms) ? Math.floor(ms / 1000) : 0,
    };
  }
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeFirestoreDoc(doc) {
  if (!doc || !doc.fields) return null;
  const out = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  const docId = String(doc.name || '').split('/').pop() || '';
  if (!out.canonical_uid && !out.id && docId) out.id = docId;
  if (!out.canonical_uid && docId) out.canonical_uid = docId;
  return out;
}

function extractMomentTimestamp(m) {
  if (!m) return { sec: 0, iso: '' };
  const d = m.date;
  if (typeof d === 'string') {
    const ms = Date.parse(d);
    return Number.isFinite(ms) ? { sec: Math.floor(ms / 1000), iso: new Date(ms).toISOString() } : { sec: 0, iso: '' };
  }
  if (d && typeof d === 'object') {
    if (d.iso) {
      const ms = Date.parse(d.iso);
      return Number.isFinite(ms) ? { sec: Math.floor(ms / 1000), iso: d.iso } : { sec: 0, iso: '' };
    }
    const sec = Number(d._seconds ?? d.seconds ?? 0);
    if (sec > 0) return { sec, iso: new Date(sec * 1000).toISOString() };
  }
  if (typeof d === 'number' && d > 0) {
    const sec = d > 1e12 ? Math.floor(d / 1000) : Math.floor(d);
    return { sec, iso: new Date(sec * 1000).toISOString() };
  }
  return { sec: 0, iso: '' };
}

async function fetchHistoryEntriesFromFirestore({
  localId,
  idToken,
  targetUid = '',
  cursorDate = '',
  limit = 45,
}) {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/locket-4252a/databases/locket/documents/history/${encodeURIComponent(localId)}`;
  const authHeaders = {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
  };

  async function runQuery(withUserFilter, reqLimit) {
    const structuredQuery = {
      from: [{ collectionId: 'entries' }],
      orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }],
      limit: reqLimit,
    };
    if (withUserFilter && targetUid && targetUid !== 'all') {
      structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: 'user' },
          op: 'EQUAL',
          value: { stringValue: targetUid },
        },
      };
    }
    if (cursorDate) {
      structuredQuery.startAt = {
        values: [{ timestampValue: cursorDate }],
        before: false,
      };
    }
    const r = await fetch(`${baseUrl}:runQuery`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ structuredQuery }),
    });
    const text = await r.text().catch(() => '');
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return { ok: r.ok, status: r.status, parsed, text };
  }

  let qRes = await runQuery(Boolean(targetUid && targetUid !== 'all'), limit);

  // If composite index (user + date) is missing on Firestore, fall back to unfiltered query & filter in memory
  let filteredInMemory = false;
  if (!qRes.ok && targetUid && targetUid !== 'all') {
    qRes = await runQuery(false, Math.min(180, limit * 3));
    filteredInMemory = true;
  }

  if (qRes.ok && Array.isArray(qRes.parsed)) {
    const docs = [];
    let oldestIso = '';
    for (const row of qRes.parsed) {
      if (!row?.document) continue;
      const decoded = decodeFirestoreDoc(row.document);
      if (!decoded) continue;
      const { iso } = extractMomentTimestamp(decoded);
      if (iso) oldestIso = iso;
      if (filteredInMemory && targetUid && targetUid !== 'all' && decoded.user !== targetUid) {
        continue;
      }
      if (decoded.thumbnail_url || decoded.image_url || decoded.video_url) {
        docs.push(decoded);
      }
    }
    const rawCount = qRes.parsed.filter((row) => row?.document).length;
    return {
      ok: true,
      status: qRes.status,
      entries: docs,
      rawCount,
      oldestIso,
      hasMore: rawCount >= (filteredInMemory ? Math.min(180, limit * 3) : limit),
    };
  }

  // Fallback: direct REST documents.list on databases/locket/documents/history/{localId}/entries
  const qs = new URLSearchParams({ pageSize: String(Math.min(100, limit)), orderBy: 'date desc' });
  const listRes = await fetch(`${baseUrl}/entries?${qs}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const listText = await listRes.text().catch(() => '');
  let listData = {};
  try {
    listData = listText ? JSON.parse(listText) : {};
  } catch {
    listData = {};
  }
  if (listRes.ok && Array.isArray(listData.documents)) {
    const docs = [];
    let oldestIso = '';
    for (const d of listData.documents) {
      const decoded = decodeFirestoreDoc(d);
      if (!decoded) continue;
      const { iso } = extractMomentTimestamp(decoded);
      if (iso) oldestIso = iso;
      if (targetUid && targetUid !== 'all' && decoded.user !== targetUid) continue;
      if (decoded.thumbnail_url || decoded.image_url || decoded.video_url) {
        docs.push(decoded);
      }
    }
    return {
      ok: true,
      status: listRes.status,
      entries: docs,
      rawCount: listData.documents.length,
      oldestIso,
      hasMore: Boolean(listData.nextPageToken),
    };
  }

  return {
    ok: false,
    status: qRes.status || listRes.status,
    entries: [],
    rawCount: 0,
    oldestIso: '',
    hasMore: false,
    error: (qRes.text || listText || 'Firestore history query failed').slice(0, 180),
  };
}

app.post(
  '/api/locket/feed',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const localId = String(req.body.localId || '').trim();
    const appCheckToken = String(req.body.appCheckToken || '').trim();
    const cursorDate = req.body.cursorDate ? String(req.body.cursorDate).trim() : '';
    const targetUid = req.body.targetUid ? String(req.body.targetUid).trim() : '';
    const allFriendUids = Array.isArray(req.body.allFriendUids) ? req.body.allFriendUids : [];
    const limit = Math.max(12, Math.min(80, Number(req.body.limit || 45)));
    if (!idToken) return res.status(401).json({ error: 'Thiếu Locket idToken.' });

    const headers = {
      ...LOCKET_HEADERS_BASE,
      Authorization: `Bearer ${idToken}`,
    };
    if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

    let excludedUsers = Array.isArray(req.body.excludedUsers) ? req.body.excludedUsers : [];
    if (targetUid && targetUid !== 'all' && allFriendUids.length > 0 && excludedUsers.length === 0) {
      excludedUsers = allFriendUids.filter((u) => u && u !== targetUid);
    }

    // 1. Primary: real Locket full history archive from Firestore named DB "locket" -> history/{localId}/entries
    const historyPromise = localId
      ? fetchHistoryEntriesFromFirestore({ localId, idToken, targetUid, cursorDate, limit })
      : Promise.resolve({ ok: false, status: 0, entries: [], rawCount: 0, oldestIso: '', hasMore: false });

    // 2. Secondary (first page only): getLatestMomentV2 so brand-new moments appear immediately
    const latestPromise = !cursorDate
      ? (async () => {
          try {
            const lkRes = await fetch('https://api.locketcamera.com/getLatestMomentV2', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                data: {
                  excluded_users: excludedUsers,
                  should_count_missed_moments: true,
                  include_group_moments: true,
                  analytics: buildLocketAnalytics(localId),
                },
              }),
            });
            const data = await lkRes.json().catch(() => ({}));
            const batch = Array.isArray(data?.result?.data) ? data.result.data : [];
            return { ok: lkRes.ok, status: lkRes.status, items: batch };
          } catch {
            return { ok: false, status: 0, items: [] };
          }
        })()
      : Promise.resolve({ ok: true, status: 200, items: [] });

    const [histResult, latestResult] = await Promise.all([historyPromise, latestPromise]);

    const collectedRaw = [];
    const seenIds = new Set();

    const pushMoment = (m) => {
      if (!m) return;
      const mid = m.canonical_uid || m.id || '';
      if (mid && seenIds.has(mid)) return;
      if (targetUid && targetUid !== 'all' && m.user && m.user !== targetUid) return;
      if (!m.thumbnail_url && !m.image_url && !m.video_url) return;
      if (mid) seenIds.add(mid);
      collectedRaw.push(m);
    };

    for (const m of latestResult.items) pushMoment(m);
    for (const m of histResult.entries) pushMoment(m);

    // Sort newest first by timestamp
    collectedRaw.sort((a, b) => extractMomentTimestamp(b).sec - extractMomentTimestamp(a).sec);

    const authorUids = [...new Set(collectedRaw.map((m) => m.user).filter(Boolean))];
    const userMap = await resolveLocketUsersBatch(authorUids, idToken, appCheckToken);

    const moments = collectedRaw.map((m) => {
      const author = userMap.get(m.user);
      const { sec, iso } = extractMomentTimestamp(m);
      const ovStyle = extractOverlayStyleFromMoment(m);
      return {
        id: m.canonical_uid || m.id || uuidv4(),
        user: m.user || '',
        authorName: author?.displayName || (m.user === localId ? 'Bạn' : m.user?.slice(0, 8) || 'Locket'),
        authorUsername: author?.username || '',
        authorAvatarUrl: author?.profilePictureUrl || '',
        isOwner: Boolean(localId && m.user === localId),
        thumbnailUrl: m.thumbnail_url || m.image_url || '',
        videoUrl: m.video_url || '',
        caption: ovStyle.caption,
        overlayIcon: ovStyle.icon,
        overlayColors: ovStyle.colors,
        overlayTextColor: ovStyle.textColor,
        overlays: Array.isArray(m.overlays) ? m.overlays : [],
        createdAt: iso || (sec ? new Date(sec * 1000).toISOString() : new Date().toISOString()),
        timestampSec: sec,
      };
    });

    // Advance cursor strictly past the oldest entry returned so next page doesn't duplicate
    let nextCursor = '';
    if (histResult.oldestIso) {
      const ms = Date.parse(histResult.oldestIso);
      nextCursor = Number.isFinite(ms) ? new Date(ms - 1).toISOString() : histResult.oldestIso;
    }

    recordFeedDiag({
      dbOk: histResult.ok,
      dbStatus: histResult.status,
      dbRaw: histResult.rawCount,
      latestCount: latestResult.items.length,
      returned: moments.length,
      hasMore: histResult.hasMore,
      target: targetUid ? 'user' : 'all',
      paginated: Boolean(cursorDate),
      err: histResult.error || '',
    });

    res.json({
      moments,
      nextCursor,
      hasMore: Boolean(histResult.hasMore && nextCursor),
      source: histResult.ok ? 'firestore_locket_history' : 'latest_only',
    });
  })
);

function parseFlexibleTimestamp(raw) {
  if (!raw) return { sec: 0, iso: '' };
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return { sec: Math.floor(ms / 1000), iso: new Date(ms).toISOString() };
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) {
      const sec = n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
      return { sec, iso: new Date(sec * 1000).toISOString() };
    }
    return { sec: 0, iso: '' };
  }
  if (typeof raw === 'number' && raw > 0) {
    const sec = raw > 1e12 ? Math.floor(raw / 1000) : Math.floor(raw);
    return { sec, iso: new Date(sec * 1000).toISOString() };
  }
  if (typeof raw === 'object') {
    if (raw.iso) return parseFlexibleTimestamp(raw.iso);
    if (raw.timestampValue) return parseFlexibleTimestamp(raw.timestampValue);
    if (raw.value !== undefined) return parseFlexibleTimestamp(raw.value);
    const sec = Number(raw._seconds ?? raw.seconds ?? 0);
    if (Number.isFinite(sec) && sec > 0) {
      const ms = sec * 1000 + Math.floor(Number(raw._nanoseconds ?? raw.nanoseconds ?? 0) / 1e6);
      return { sec, iso: new Date(ms).toISOString() };
    }
  }
  return { sec: 0, iso: '' };
}

app.post(
  '/api/locket/views',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const localId = String(req.body.localId || '').trim();
    const momentUid = String(req.body.momentUid || '').trim();
    const appCheckToken = String(req.body.appCheckToken || '').trim();
    if (!idToken || !momentUid) {
      return res.status(400).json({ error: 'Thiếu idToken hoặc momentUid.' });
    }

    const headers = {
      ...LOCKET_HEADERS_BASE,
      Authorization: `Bearer ${idToken}`,
    };
    if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

    const viewsPromise = (async () => {
      const r = await fetch('https://api.locketcamera.com/getMomentViews', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          data: {
            moment_uid: momentUid,
            analytics: buildLocketAnalytics(localId),
          },
        }),
      });
      const data = await r.json().catch(() => ({}));
      return { ok: r.ok, http: r.status, data };
    })();

    const reactionsPromise = (async () => {
      const out = [];
      for (const dbName of ['(default)', 'locket']) {
        try {
          const url = `https://firestore.googleapis.com/v1/projects/locket-4252a/databases/${encodeURIComponent(dbName)}/documents/moments/${encodeURIComponent(momentUid)}/reactions?pageSize=100`;
          const r = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
          if (!r.ok) continue;
          const j = await r.json().catch(() => ({}));
          const docs = Array.isArray(j.documents) ? j.documents : [];
          for (const doc of docs) {
            const d = decodeFirestoreDoc(doc);
            if (!d) continue;
            const uid = d.user || '';
            const emoji = d.string || d.reaction || d.emoji || '';
            const ts = parseFlexibleTimestamp(d.created_at || d.date);
            if (uid && emoji) {
              out.push({ uid, emoji, createdAt: ts.iso, createdAtSec: ts.sec });
            }
          }
          if (out.length > 0) break;
        } catch {
          // ignore
        }
      }
      return out;
    })();

    const [viewsRes, reactionsRaw] = await Promise.all([viewsPromise, reactionsPromise]);
    const resultObj = viewsRes.data?.result || viewsRes.data || {};
    const innerStatus = Number(resultObj.status || viewsRes.http || 200);
    const innerErrors = Array.isArray(resultObj.errors) ? resultObj.errors : [];
    const payload = resultObj.data || resultObj || {};
    const rawViews = Array.isArray(payload.moment_views)
      ? payload.moment_views
      : Array.isArray(payload.views)
        ? payload.views
        : [];

    recordViewsDiag({
      http: viewsRes.http,
      inner: innerStatus,
      viewsCount: rawViews.length,
      totalCount: Number(payload.count ?? rawViews.length),
      reactCount: reactionsRaw.length,
      sampleKeys: rawViews[0] && typeof rawViews[0] === 'object' ? Object.keys(rawViews[0]) : [],
      err: innerErrors[0] || viewsRes.data?.error?.message || '',
    });

    if (!viewsRes.ok || innerStatus >= 400) {
      const msg =
        innerErrors[0] ||
        viewsRes.data?.error?.message ||
        `Không lấy được danh sách người xem (${innerStatus})`;
      return res.status(viewsRes.ok ? 400 : viewsRes.http).json({
        error: msg,
        reactions: reactionsRaw,
      });
    }

    // Group reactions by sender UID
    const reactByUser = new Map();
    for (const r of reactionsRaw) {
      const list = reactByUser.get(r.uid) || [];
      if (!list.includes(r.emoji)) list.push(r.emoji);
      reactByUser.set(r.uid, list);
    }

    const viewerEntries = new Map();
    for (const v of rawViews) {
      const uid = typeof v === 'string' ? v : String(v?.user || v?.uid || v?.user_uid || '').trim();
      if (!uid) continue;
      const ts =
        typeof v === 'object'
          ? parseFlexibleTimestamp(
              v.viewed_at ?? v.viewedAt ?? v.date ?? v.timestamp ?? v.created_at ?? v.updated_at
            )
          : { sec: 0, iso: '' };
      viewerEntries.set(uid, {
        uid,
        viewedAt: ts.iso,
        viewedAtSec: ts.sec,
      });
    }

    // Also include anyone who reacted even if missing from moment_views
    for (const r of reactionsRaw) {
      if (!viewerEntries.has(r.uid)) {
        viewerEntries.set(r.uid, {
          uid: r.uid,
          viewedAt: r.createdAt,
          viewedAtSec: r.createdAtSec,
        });
      }
    }

    const allUids = [...viewerEntries.keys()];
    const profileMap = await resolveLocketUsersBatch(allUids, idToken, appCheckToken);

    const viewers = allUids
      .map((uid) => {
        const entry = viewerEntries.get(uid);
        const p = profileMap.get(uid);
        return {
          uid,
          displayName: p?.displayName || (uid === localId ? 'Bạn' : uid.slice(0, 8)),
          username: p?.username || '',
          profilePictureUrl: p?.profilePictureUrl || '',
          viewedAt: entry.viewedAt,
          viewedAtSec: entry.viewedAtSec,
          reactions: reactByUser.get(uid) || [],
        };
      })
      .sort((a, b) => (b.viewedAtSec || 0) - (a.viewedAtSec || 0));

    res.json({
      count: Math.max(Number(payload.count ?? 0), viewers.length),
      viewers,
      reactionsCount: reactionsRaw.length,
    });
  })
);

// === LOCKET CHAT: CONVERSATIONS, MESSAGES & PHOTO REPLIES ===
async function fetchLocketUserConversations(localId, idToken) {
  const url = `https://firestore.googleapis.com/v1/projects/locket-4252a/databases/(default)/documents/users/${encodeURIComponent(localId)}/conversations?pageSize=100`;
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!r.ok) return { ok: false, status: r.status, items: [] };
  const data = await r.json().catch(() => ({}));
  const docs = Array.isArray(data.documents) ? data.documents : [];
  const items = [];
  for (const doc of docs) {
    const d = decodeFirestoreDoc(doc);
    if (!d) continue;
    const cid = String(doc.name || '').split('/').pop() || '';
    const members = Array.isArray(d.members) ? d.members.filter(Boolean) : [];
    const peerUid = members.find((m) => m !== localId) || d.with_user || d.peer_uid || '';
    const latest = d.latest_message && typeof d.latest_message === 'object' ? d.latest_message : {};
    const latestTs = parseFlexibleTimestamp(latest.created_at || d.updated_at || d.last_message_at);
    const otherReadTs = parseFlexibleTimestamp(d.other_last_read_at);
    items.push({
      conversationId: cid,
      peerUid,
      members,
      unreadCount: Number(d.unread_count || 0),
      isRead: d.is_read !== undefined ? Boolean(d.is_read) : Number(d.unread_count || 0) === 0,
      otherLastReadAt: otherReadTs.iso,
      latestMessage: {
        text: String(latest.body || latest.text || ''),
        sender: String(latest.sender || ''),
        thumbnailUrl: String(latest.thumbnail_url || ''),
        replyMoment: String(latest.reply_moment || ''),
        createdAt: latestTs.iso,
        createdAtSec: latestTs.sec,
      },
    });
  }
  items.sort((a, b) => (b.latestMessage.createdAtSec || 0) - (a.latestMessage.createdAtSec || 0));
  return { ok: true, status: r.status, items };
}

app.post(
  '/api/locket/conversations',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const localId = String(req.body.localId || '').trim();
    const appCheckToken = String(req.body.appCheckToken || '').trim();
    if (!idToken || !localId) {
      return res.status(401).json({ error: 'Thiếu idToken hoặc localId.' });
    }

    const convRes = await fetchLocketUserConversations(localId, idToken);
    const peerUids = [...new Set(convRes.items.map((c) => c.peerUid).filter(Boolean))];
    const profileMap = await resolveLocketUsersBatch(peerUids, idToken, appCheckToken);

    const conversations = convRes.items.map((c) => {
      const p = profileMap.get(c.peerUid);
      return {
        ...c,
        peerName: p?.displayName || (c.peerUid ? c.peerUid.slice(0, 8) : 'Locket'),
        peerUsername: p?.username || '',
        peerAvatarUrl: p?.profilePictureUrl || '',
      };
    });

    res.json({ conversations });
  })
);

app.post(
  '/api/locket/messages',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const localId = String(req.body.localId || '').trim();
    let conversationId = String(req.body.conversationId || '').trim();
    const peerUid = String(req.body.peerUid || '').trim();
    const limit = Math.max(20, Math.min(120, Number(req.body.limit || 80)));
    if (!idToken || !localId) {
      return res.status(401).json({ error: 'Thiếu idToken hoặc localId.' });
    }

    if (!conversationId && peerUid) {
      const convRes = await fetchLocketUserConversations(localId, idToken);
      const found = convRes.items.find(
        (c) => c.peerUid === peerUid || (Array.isArray(c.members) && c.members.includes(peerUid))
      );
      if (found) conversationId = found.conversationId;
    }

    if (!conversationId) {
      return res.json({ conversationId: '', messages: [] });
    }

    const baseUrl = `https://firestore.googleapis.com/v1/projects/locket-4252a/databases/(default)/documents/conversations/${encodeURIComponent(conversationId)}`;
    let docs = [];

    // Try runQuery ordered newest-first (gets latest N messages even in long threads)
    try {
      const qr = await fetch(`${baseUrl}:runQuery`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'messages' }],
            orderBy: [{ field: { fieldPath: 'created_at' }, direction: 'DESCENDING' }],
            limit,
          },
        }),
      });
      if (qr.ok) {
        const rows = await qr.json().catch(() => []);
        if (Array.isArray(rows)) {
          docs = rows.map((row) => row?.document).filter(Boolean);
        }
      }
    } catch {
      // fallback below
    }

    if (docs.length === 0) {
      const lr = await fetch(`${baseUrl}/messages?pageSize=${limit}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (lr.ok) {
        const j = await lr.json().catch(() => ({}));
        docs = Array.isArray(j.documents) ? j.documents : [];
      }
    }

    const messages = docs
      .map((doc) => {
        const d = decodeFirestoreDoc(doc);
        if (!d) return null;
        const msgId = String(doc.name || '').split('/').pop() || uuidv4();
        const ts = parseFlexibleTimestamp(d.created_at || d.date);
        const rawReacts = Array.isArray(d.reactions) ? d.reactions : [];
        const reactions = rawReacts
          .map((r) =>
            r && typeof r === 'object'
              ? {
                  sender: String(r.sender || ''),
                  emoji: String(r.emoji || r.string || ''),
                }
              : null
          )
          .filter((r) => r && r.emoji);
        const body = String(d.body ?? d.text ?? d.msg ?? '').replace(/\u200b/g, '').trim();
        return {
          id: msgId,
          conversationId,
          sender: String(d.sender || ''),
          isMe: String(d.sender || '') === localId,
          text: body,
          thumbnailUrl: String(d.thumbnail_url || ''),
          replyMoment: String(d.reply_moment || d.moment_uid || ''),
          reactions,
          createdAt: ts.iso,
          createdAtSec: ts.sec,
        };
      })
      .filter((m) => m && (m.text || m.thumbnailUrl || m.replyMoment))
      .sort((a, b) => (a.createdAtSec || 0) - (b.createdAtSec || 0));

    res.json({ conversationId, messages });
  })
);

app.post(
  '/api/locket/chat/send',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const localId = String(req.body.localId || '').trim();
    const receiverUid = String(req.body.receiverUid || '').trim();
    const momentUid = req.body.momentUid ? String(req.body.momentUid).trim() : null;
    const rawText = String(req.body.text || '').trim();
    const appCheckToken = String(req.body.appCheckToken || '').trim();

    if (!idToken || !receiverUid) {
      return res.status(400).json({ error: 'Thiếu idToken hoặc receiverUid.' });
    }
    if (!rawText && !momentUid) {
      return res.status(400).json({ error: 'Tin nhắn trống.' });
    }

    const headers = {
      ...LOCKET_HEADERS_BASE,
      Authorization: `Bearer ${idToken}`,
    };
    if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

    const clientToken = uuidv4().toUpperCase();
    const payload = {
      receiver_uid: receiverUid,
      msg: rawText || '\u200b',
      moment_uid: momentUid,
      from_memory: false,
      intensity: {
        value: '0',
        '@type': 'type.googleapis.com/google.protobuf.Int64Value',
      },
      client_token: clientToken,
      analytics: buildLocketAnalytics(localId),
    };

    const lkRes = await fetch('https://api.locketcamera.com/sendChatMessageV2', {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: payload }),
    });
    const data = await lkRes.json().catch(() => ({}));
    const resultObj = data?.result || data || {};
    const innerStatus = Number(resultObj.status || lkRes.status || 200);
    const innerErrors = Array.isArray(resultObj.errors) ? resultObj.errors : [];

    if (!lkRes.ok || innerStatus >= 400 || innerErrors.length > 0) {
      return res.status(lkRes.ok ? 400 : lkRes.status).json({
        error: innerErrors[0] || data.error?.message || `Gửi tin nhắn thất bại (${innerStatus})`,
      });
    }

    const resData = resultObj.data || resultObj || {};
    res.json({
      ok: true,
      conversationId: resData.conversation_uid || '',
      messageId: resData.msg_id || clientToken,
      clientToken,
      createdAt: new Date().toISOString(),
    });
  })
);

app.post(
  '/api/locket/chat/read',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const conversationId = String(req.body.conversationId || '').trim();
    const peerUid = String(req.body.peerUid || '').trim();
    const appCheckToken = String(req.body.appCheckToken || '').trim();
    if (!idToken || (!conversationId && !peerUid)) {
      return res.json({ ok: false });
    }
    const headers = {
      ...LOCKET_HEADERS_BASE,
      Authorization: `Bearer ${idToken}`,
    };
    if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

    const payload = { send_read_receipt: true };
    if (conversationId) payload.conversation_uid = conversationId;
    if (peerUid) payload.other_user_id = peerUid;

    await fetch('https://api.locketcamera.com/markAsRead', {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: payload }),
    }).catch(() => {});

    res.json({ ok: true });
  })
);

app.post(
  '/api/locket/react',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const momentUid = String(req.body.momentUid || '').trim();
    const reaction = String(req.body.reaction || '❤️').trim();
    const appCheckToken = String(req.body.appCheckToken || '').trim();
    if (!idToken || !momentUid) {
      return res.status(400).json({ error: 'Thiếu idToken hoặc momentUid.' });
    }
    const headers = {
      ...LOCKET_HEADERS_BASE,
      Authorization: `Bearer ${idToken}`,
    };
    if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

    const lkRes = await fetch('https://api.locketcamera.com/reactToMoment', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data: {
          moment_uid: momentUid,
          reaction,
          intensity: 0,
          analytics: buildLocketAnalytics(momentUid),
        },
      }),
    });
    const data = await lkRes.json().catch(() => ({}));
    if (!lkRes.ok) {
      return res.status(lkRes.status).json({ error: data.error?.message || `Reaction lỗi (${lkRes.status})` });
    }
    res.json({ ok: true, result: data.result || data });
  })
);

app.post(
  '/api/locket/delete',
  asyncHandler(async (req, res) => {
    const idToken = String(req.body.idToken || '').trim();
    const momentUid = String(req.body.momentUid || '').trim();
    const appCheckToken = String(req.body.appCheckToken || '').trim();
    if (!idToken || !momentUid) {
      return res.status(400).json({ error: 'Thiếu idToken hoặc momentUid.' });
    }
    const headers = {
      ...LOCKET_HEADERS_BASE,
      Authorization: `Bearer ${idToken}`,
    };
    if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

    const ownerUid = String(req.body.ownerUid || '').trim();
    const lkRes = await fetch('https://api.locketcamera.com/deleteMomentV2', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data: {
          delete_globally: true,
          moment_uid: momentUid,
          ...(ownerUid ? { owner_uid: ownerUid } : {}),
          analytics: buildLocketAnalytics(ownerUid || momentUid),
        },
      }),
    });
    const data = await lkRes.json().catch(() => ({}));
    if (!lkRes.ok) {
      return res.status(lkRes.status).json({ error: data.error?.message || `Xóa ảnh Locket lỗi (${lkRes.status})` });
    }
    res.json({ ok: true });
  })
);

function inspectJwtPayload(jwt) {
  try {
    const parts = String(jwt || '').split('.');
    if (parts.length < 2) return null;
    const json = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

async function uploadToFirebaseStorage({ bucket, objectPath, buffer, contentType, idToken, localId, appCheckToken = '' }) {
  const encodedPath = encodeURIComponent(objectPath);
  const errors = [];

  // Exact locketlam (Dec 2026) iOS Firebase Storage resumable upload
  const variants = [
    {
      label: 'locketlam-ios12-firebase',
      url: `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?uploadType=resumable&name=${encodedPath}`,
      auth: `Firebase ${idToken}`,
    },
    {
      label: 'locketlam-ios12-bearer',
      url: `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?uploadType=resumable&name=${encodedPath}`,
      auth: `Bearer ${idToken}`,
    },
  ];

  for (const v of variants) {
    try {
      const headers = {
        'Content-Type': 'application/json; charset=UTF-8',
        Authorization: v.auth,
        'x-goog-upload-protocol': 'resumable',
        'x-goog-upload-command': 'start',
        'x-goog-upload-content-type': contentType,
        'x-goog-upload-content-length': String(buffer.length),
        'x-firebase-storage-version': 'ios/12.12.1',
        'x-firebase-gmpid': LOCKET_IOS_GMPID,
        'User-Agent': `${LOCKET_IOS_UA} (GTMSUF/1)`,
      };
      if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

      const initRes = await fetch(v.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          bucket: '',
          contentType,
          name: objectPath,
          metadata: {
            visibility: 'private',
            creator: localId,
          },
          cacheControl: 'public, max-age=604800',
        }),
      });

      const uploadUrl = initRes.headers.get('x-goog-upload-url');
      if (!initRes.ok || !uploadUrl) {
        const errText = await initRes.text().catch(() => '');
        errors.push(`${v.label} (${initRes.status}): ${errText.slice(0, 120)}`);
        continue;
      }

      const finRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-goog-upload-protocol': 'resumable',
          'x-goog-upload-command': 'upload, finalize',
          'x-goog-upload-offset': '0',
          'x-goog-upload-content-length': String(buffer.length),
        },
        body: buffer,
      });
      const finText = await finRes.text().catch(() => '');
      let finData = {};
      try {
        finData = finText ? JSON.parse(finText) : {};
      } catch {
        finData = {};
      }
      if (!finRes.ok) {
        errors.push(`${v.label}-put (${finRes.status}): ${finText.slice(0, 120)}`);
        continue;
      }

      let downloadTokens = finData.downloadTokens;
      if (!downloadTokens) {
        const metaRes = await fetch(
          `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}`,
          {
            headers: {
              Authorization: v.auth,
              'User-Agent': `${LOCKET_IOS_UA} (GTMSUF/1)`,
              'x-firebase-gmpid': LOCKET_IOS_GMPID,
            },
          }
        );
        const metaData = await metaRes.json().catch(() => ({}));
        downloadTokens = metaData.downloadTokens;
      }

      const token = downloadTokens ? String(downloadTokens).split(',')[0] : uuidv4();
      return {
        ok: true,
        bucket,
        variant: v.label,
        publicUrl: `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?alt=media&token=${encodeURIComponent(token)}`,
      };
    } catch (e) {
      errors.push(`${v.label} err: ${e.message}`);
    }
  }

  return { ok: false, error: errors.join(' ; ') };
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error('FFmpeg binary not available'));
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 16000) stderr = stderr.slice(-16000);
    });
    proc.on('error', reject);
    proc.on('close', (code) => resolve({ code, stderr }));
  });
}

function buildVideoFrameFilter({ dim, zoom = 1, panX = 0, panY = 0, fitMode = 'fill' }) {
  const z = Math.max(1, Math.min(3, Number(zoom) || 1));
  const px = Math.max(-1, Math.min(1, Number(panX) || 0));
  const py = Math.max(-1, Math.min(1, Number(panY) || 0));

  if (fitMode === 'fit') {
    // Ultra-low-RAM fit-blur: downscale ONCE to <=dim first, then split tiny buffer for blur backdrop (35x less RAM on 4K)
    return {
      isComplex: true,
      filter: `[0:v]scale=${dim}:${dim}:force_original_aspect_ratio=decrease:flags=fast_bilinear,split=2[fg][bgsrc];[bgsrc]scale=48:48:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=48:48,boxblur=3:2,scale=${dim}:${dim}:flags=fast_bilinear[bg];[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p[vout]`,
    };
  }

  const factorX = ((1 - px) / 2).toFixed(4);
  const factorY = ((1 - py) / 2).toFixed(4);
  const zStr = z.toFixed(3);
  return {
    isComplex: false,
    filter: `crop=w='min(iw,ih)/${zStr}':h='min(iw,ih)/${zStr}':x='(iw-min(iw,ih)/${zStr})*${factorX}':y='(ih-min(iw,ih)/${zStr})*${factorY}',scale=${dim}:${dim}:flags=fast_bilinear`,
  };
}

async function prepareVideoForLocketFromFile(
  inPath,
  originalName = 'clip.mp4',
  mimetype = 'video/mp4',
  options = {}
) {
  const LOCKET_MAX_VIDEO_BYTES = 6_200_000;
  const tmpId = `lkvid_${Date.now()}_${uuidv4().slice(0, 8)}`;
  const inExt = path.extname(originalName || '').toLowerCase() || '.mp4';
  const thumbPath = path.join(os.tmpdir(), `${tmpId}_thumb.webp`);
  const outPath = path.join(os.tmpdir(), `${tmpId}_out.mp4`);
  const inputSize = fs.statSync(inPath).size;

  try {
    // 1. Probe duration & audio
    const probe = await runFfmpeg(['-i', inPath]);
    const durMatch = probe.stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    let totalDuration = 8;
    if (durMatch) {
      totalDuration =
        Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
      if (!Number.isFinite(totalDuration) || totalDuration <= 0.2) totalDuration = 5;
    }
    const hasAudio = probe.stderr.includes('Audio:');

    const trimStart = Math.max(0, Math.min(totalDuration - 0.5, Number(options.trimStart) || 0));
    const rawEnd = Number(options.trimEnd);
    const trimEnd =
      Number.isFinite(rawEnd) && rawEnd > trimStart + 0.4
        ? Math.min(totalDuration, rawEnd)
        : totalDuration;
    const clipDuration = Math.max(0.5, trimEnd - trimStart);
    const isTrimmed = trimStart > 0.05 || trimEnd < totalDuration - 0.15;

    const zoom = Math.max(1, Math.min(3, Number(options.zoom) || 1));
    const panX = Math.max(-1, Math.min(1, Number(options.panX) || 0));
    const panY = Math.max(-1, Math.min(1, Number(options.panY) || 0));
    const fitMode = options.fitMode === 'fit' ? 'fit' : 'fill';
    const hasCustomFrame =
      zoom > 1.01 || Math.abs(panX) > 0.01 || Math.abs(panY) > 0.01 || fitMode === 'fit';

    // 2. Fast low-RAM 480x480 square WebP thumbnail at trimStart
    const thumbFilter = buildVideoFrameFilter({ dim: 480, zoom, panX, panY, fitMode });
    const thumbSeek = (trimStart + Math.min(0.2, clipDuration / 4)).toFixed(2);
    const thumbArgs = [
      '-y',
      '-threads',
      '1',
      '-probesize',
      '2M',
      '-analyzeduration',
      '2M',
      '-ss',
      thumbSeek,
      '-i',
      inPath,
      '-vframes',
      '1',
    ];
    if (thumbFilter.isComplex) {
      thumbArgs.push('-filter_complex', thumbFilter.filter, '-map', '[vout]');
    } else {
      thumbArgs.push('-vf', thumbFilter.filter);
    }
    thumbArgs.push('-c:v', 'libwebp', '-q:v', '80', thumbPath);
    await runFfmpeg(thumbArgs);
    const thumbBuffer = fs.existsSync(thumbPath) ? fs.readFileSync(thumbPath) : null;

    // 3. Fast paths:
    //    - If already MP4 < 5.6MB and NO trim & NO custom framing -> send directly (0ms!)
    //    - If already MP4 < 5.6MB and ONLY trimmed (no custom framing) -> stream copy (-c copy, ~0.2s!)
    const isMp4 = mimetype === 'video/mp4' && inExt === '.mp4';
    let videoBuffer = null;

    if (isMp4 && inputSize < 5_600_000 && !hasCustomFrame) {
      if (!isTrimmed) {
        videoBuffer = fs.readFileSync(inPath);
      } else {
        const copyRes = await runFfmpeg([
          '-y',
          '-ss',
          trimStart.toFixed(2),
          '-i',
          inPath,
          '-t',
          clipDuration.toFixed(2),
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          outPath,
        ]);
        if (copyRes.code === 0 && fs.existsSync(outPath)) {
          const copied = fs.readFileSync(outPath);
          if (copied.length > 1000 && copied.length < LOCKET_MAX_VIDEO_BYTES) {
            videoBuffer = copied;
          }
        }
      }
    }

    const encodePass = async (scaleDim, targetBytes, fpsCap, audioBitrate) => {
      const totalKbps = Math.floor((targetBytes * 8) / Math.max(clipDuration, 1) / 1000);
      const aKbps = hasAudio ? audioBitrate : 0;
      const vKbps = Math.max(120, Math.min(2000, Math.floor(totalKbps * 0.85 - aKbps)));
      const vf = buildVideoFrameFilter({ dim: scaleDim, zoom, panX, panY, fitMode });

      const args = ['-y', '-threads', '1', '-probesize', '2M', '-analyzeduration', '2M'];
      if (trimStart > 0.02) args.push('-ss', trimStart.toFixed(2));
      args.push('-i', inPath);
      if (isTrimmed) args.push('-t', clipDuration.toFixed(2));

      if (vf.isComplex) {
        args.push('-filter_complex', vf.filter, '-map', '[vout]');
        if (hasAudio) args.push('-map', '0:a?');
      } else {
        args.push('-vf', vf.filter);
      }

      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-x264-params',
        'rc-lookahead=10:ref=1:bframes=0:threads=1',
        '-pix_fmt',
        'yuv420p',
        '-b:v',
        `${vKbps}k`,
        '-maxrate',
        `${Math.floor(vKbps * 1.15)}k`,
        '-bufsize',
        `${vKbps * 2}k`,
        '-r',
        String(fpsCap),
        '-movflags',
        '+faststart'
      );
      if (hasAudio) {
        args.push('-c:a', 'aac', '-b:a', `${aKbps}k`, '-ac', aKbps <= 64 ? '1' : '2');
      } else {
        args.push('-an');
      }
      args.push(outPath);

      const enc = await runFfmpeg(args);
      if (enc.code === 0 && fs.existsSync(outPath)) {
        return fs.readFileSync(outPath);
      }
      throw new Error(`FFmpeg encode failed (code=${enc.code}): ${enc.stderr.slice(-220)}`);
    };

    if (!videoBuffer) {
      // 480x480 @ 24fps ultrafast: ~4x faster on Render Free 0.1 vCPU & crisp on Locket squircle
      videoBuffer = await encodePass(480, 4_600_000, 24, clipDuration > 30 ? 64 : 96);

      if (videoBuffer.length >= LOCKET_MAX_VIDEO_BYTES) {
        videoBuffer = await encodePass(360, 3_600_000, 20, 48);
      }
    }

    return { videoBuffer, thumbBuffer, duration: clipDuration, inputSize };
  } finally {
    for (const p of [thumbPath, outPath]) {
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
    }
  }
}

app.post(
  '/api/locket/upload',
  locketDiskUpload.fields([
    { name: 'media', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 },
  ]),
  asyncHandler(async (req, res) => {
    const mediaFile = req.files?.media?.[0];
    const thumbFile = req.files?.thumbnail?.[0] || null;
    const cleanupUploadedTmp = () => {
      for (const f of [mediaFile, thumbFile]) {
        if (f?.path && fs.existsSync(f.path)) {
          try {
            fs.unlinkSync(f.path);
          } catch {
            // ignore
          }
        }
      }
    };

    if (!mediaFile) {
      return res.status(400).json({ error: 'Thiếu file ảnh/video để đẩy lên Locket.' });
    }

    const t0 = Date.now();
    const isVideo = mediaFile.mimetype.startsWith('video/');
    const diag = {
      type: isVideo ? 'video' : 'image',
      mime: mediaFile.mimetype,
      rawBytes: mediaFile.size,
      fitMode: req.body.fitMode || 'fill',
      trim: isVideo ? `${req.body.trimStart || 0}-${req.body.trimEnd || 'end'}` : null,
      stage: 'init',
    };

    try {
      const idToken = String(req.body.idToken || '').trim();
      const localId = String(req.body.localId || '').trim();
      const caption = String(req.body.caption || '').trim().slice(0, 120);
      const captionStyle = String(req.body.captionStyle || 'gold').trim();
      const appCheckToken = String(req.body.appCheckToken || '').trim();
      const isPrivate = req.body.isPrivate === 'true' || req.body.isPrivate === true;
      if (!idToken || !localId) {
        diag.stage = 'auth_missing';
        recordUploadDiag({ ...diag, ok: false, ms: Date.now() - t0 });
        return res.status(401).json({ error: 'Thiếu idToken hoặc localId của tài khoản Locket.' });
      }

      let customOverlay = null;
      if (req.body.overlayJson) {
        try {
          customOverlay = JSON.parse(req.body.overlayJson);
        } catch {
          customOverlay = null;
        }
      }

      let recipients = [];
      if (req.body.recipients) {
        try {
          const parsed = JSON.parse(req.body.recipients);
          if (Array.isArray(parsed)) {
            recipients = parsed.filter((r) => r && r !== 'all');
          }
        } catch {
          recipients = [];
        }
      }

      let thumbnailPublicUrl = '';
      let videoPublicUrl = '';
      const bucketErrors = [];

      if (isVideo) {
        diag.stage = 'ffmpeg';
        let finalVideoBuf = null;
        let finalThumbBuf = thumbFile?.path && fs.existsSync(thumbFile.path) ? fs.readFileSync(thumbFile.path) : null;

        const prep = await prepareVideoForLocketFromFile(
          mediaFile.path,
          mediaFile.originalname,
          mediaFile.mimetype,
          {
            trimStart: req.body.trimStart,
            trimEnd: req.body.trimEnd,
            zoom: req.body.zoom,
            panX: req.body.panX,
            panY: req.body.panY,
            fitMode: req.body.fitMode,
          }
        );
        finalVideoBuf = prep.videoBuffer;
        if (prep.thumbBuffer) finalThumbBuf = prep.thumbBuffer;
        diag.outBytes = finalVideoBuf.length;
        diag.thumbBytes = finalThumbBuf?.length || 0;

        if (finalVideoBuf.length >= 6_291_456) {
          diag.stage = 'too_large';
          recordUploadDiag({ ...diag, ok: false, ms: Date.now() - t0 });
          return res.status(413).json({
            error: `Video sau khi nén vẫn còn ${(finalVideoBuf.length / 1024 / 1024).toFixed(2)} MB (vượt giới hạn 6 MB của Locket). Hãy cắt đoạn ngắn hơn.`,
          });
        }

        diag.stage = 'upload_video';
        const vidPath = `users/${localId}/moments/videos/${randomAlnum(20)}.mp4`;
        const vidAttempt = await uploadToFirebaseStorage({
          bucket: 'locket-video',
          objectPath: vidPath,
          buffer: finalVideoBuf,
          contentType: 'video/mp4',
          idToken,
          localId,
          appCheckToken,
        });
        if (!vidAttempt.ok) {
          bucketErrors.push(vidAttempt.error);
        } else {
          videoPublicUrl = vidAttempt.publicUrl;
        }

        if (finalThumbBuf && videoPublicUrl) {
          diag.stage = 'upload_thumb';
          const thumbPath = `users/${localId}/moments/thumbnails/${randomAlnum(20)}.webp`;
          const thumbAttempt = await uploadToFirebaseStorage({
            bucket: 'locket-img',
            objectPath: thumbPath,
            buffer: finalThumbBuf,
            contentType: 'image/webp',
            idToken,
            localId,
            appCheckToken,
          });
          if (thumbAttempt.ok) {
            thumbnailPublicUrl = thumbAttempt.publicUrl;
          } else {
            bucketErrors.push(thumbAttempt.error);
          }
        }
        if (!thumbnailPublicUrl && videoPublicUrl) {
          const err = `Không trích/đẩy được ảnh thumbnail WebP cho video: ${bucketErrors.join(' | ')}`;
          recordUploadDiag({ ...diag, ok: false, error: err.slice(0, 200), ms: Date.now() - t0 });
          return res.status(502).json({ error: err });
        }
      } else {
        diag.stage = 'upload_image';
        const imgBuf = fs.readFileSync(mediaFile.path);
        diag.outBytes = imgBuf.length;
        const imgPath = `users/${localId}/moments/thumbnails/${randomAlnum(20)}.webp`;
        const imgAttempt = await uploadToFirebaseStorage({
          bucket: 'locket-img',
          objectPath: imgPath,
          buffer: imgBuf,
          contentType: 'image/webp',
          idToken,
          localId,
          appCheckToken,
        });
        if (imgAttempt.ok) {
          thumbnailPublicUrl = imgAttempt.publicUrl;
        } else {
          bucketErrors.push(imgAttempt.error);
        }
      }

      if (!thumbnailPublicUrl) {
        const claims = inspectJwtPayload(idToken);
        const nowSec = Math.floor(Date.now() / 1000);
        const tokenDiag = claims
          ? ` [jwt aud=${claims.aud}, subMatch=${claims.sub === localId}, expIn=${(claims.exp || 0) - nowSec}s, hasAppCheck=${Boolean(appCheckToken)}]`
          : ' [jwt=unparseable]';
        const err = `Upload Firebase Storage thất bại: ${bucketErrors.join(' | ')}${tokenDiag}`;
        recordUploadDiag({ ...diag, ok: false, error: err.slice(0, 220), ms: Date.now() - t0 });
        return res.status(502).json({ error: err });
      }

      diag.stage = 'postMomentV2';
      const md5 = `${crypto.randomBytes(16).toString('hex')}_${Math.floor(Date.now() / 1000)}`;
      const postHeaders = {
        ...LOCKET_HEADERS_BASE,
        Authorization: `Bearer ${idToken}`,
      };
      if (appCheckToken) postHeaders['X-Firebase-AppCheck'] = appCheckToken;

      const sentToAll = !isPrivate && recipients.length === 0;
      const overlays = buildLocketOverlay(caption, captionStyle, customOverlay);

      const postDataBody = {
        thumbnail_url: thumbnailPublicUrl,
        overlays,
        sent_to_self_only: isPrivate,
        sent_to_all: sentToAll,
        recipients: isPrivate || sentToAll ? [] : recipients,
        md5,
        analytics: buildLocketAnalytics(localId),
      };
      if (caption && overlays.length === 0) {
        postDataBody.caption = caption;
      }
      if (videoPublicUrl) {
        postDataBody.video_url = videoPublicUrl;
      }

      const postRes = await fetch('https://api.locketcamera.com/postMomentV2', {
        method: 'POST',
        headers: postHeaders,
        body: JSON.stringify({ data: postDataBody }),
      });
      const postText = await postRes.text().catch(() => '');
      let postData = {};
      try {
        postData = postText ? JSON.parse(postText) : {};
      } catch {
        postData = {};
      }

      const innerStatus = postData?.result?.status;
      const innerErrors = postData?.result?.errors;
      const hasInnerErr =
        Boolean(postData?.error) ||
        (typeof innerStatus === 'number' && innerStatus >= 400) ||
        (Array.isArray(innerErrors) && innerErrors.length > 0);

      if (!postRes.ok || hasInnerErr) {
        const err = `postMomentV2 bị từ chối (http=${postRes.status}, inner=${innerStatus || 'err'}): ${postText.slice(0, 320)}`;
        recordUploadDiag({ ...diag, ok: false, error: err.slice(0, 220), ms: Date.now() - t0 });
        return res.status(postRes.ok ? 400 : postRes.status).json({ error: err });
      }

      recordUploadDiag({ ...diag, ok: true, http: postRes.status, ms: Date.now() - t0 });
      res.status(201).json({
        ok: true,
        bucket: isVideo ? 'locket-video' : 'locket-img',
        mediaUrl: videoPublicUrl || thumbnailPublicUrl,
        thumbnailUrl: thumbnailPublicUrl,
        locketResult: postData.result || postData,
      });
    } catch (err) {
      recordUploadDiag({ ...diag, ok: false, error: String(err.message || err).slice(0, 220), ms: Date.now() - t0 });
      throw err;
    } finally {
      cleanupUploadedTmp();
    }
  })
);

// Error handler
app.use((err, _req, res, _next) => {
  console.error('[locket-gold] error:', err.message);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[locket-gold] listening on http://0.0.0.0:${PORT} (db=${USE_SUPABASE ? 'supabase' : 'local'}, media=${USE_CLOUDINARY ? 'cloudinary' : 'local'})`
  );
});
