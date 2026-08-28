const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  load, update, makeProfile, nextXnId, normalizeStats, mergeStats, calculateScore, rankForXp,
  id, now, writeEvidenceFile, evidenceAbsolutePath,
} = require('./store');

const app = express();
app.use(express.json({ limit: '12mb' }));
// Basic HTTP hardening
app.use(helmet());
app.use(express.static(path.join(__dirname, 'public')));
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) { console.error('Missing JWT_SECRET env var. Set it before starting the server.'); process.exit(1); }
const TOKEN_TTL = '12h';
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const loginAttempts = new Map();
function pruneLoginAttempts() {
  const t = Date.now();
  for (const [k, v] of loginAttempts.entries()) if (!v || v.reset < t) loginAttempts.delete(k);
}
const pruneTimer = setInterval(pruneLoginAttempts, 10 * 60 * 1000);
if (pruneTimer.unref) pruneTimer.unref();

// Rate limiter for authentication and sensitive endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // limit each IP to 20 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

const dummyHash = bcrypt.hashSync('xn-academy-invalid-login', 10);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const fail = (res, status, error) => res.status(status).json({ error });
const clean = (value, max = 120) => String(value ?? '').trim().slice(0, max);
function secretsEqual(provided, expected) {
  const left = crypto.createHash('sha256').update(String(provided || '')).digest();
  const right = crypto.createHash('sha256').update(String(expected || '')).digest();
  return crypto.timingSafeEqual(left, right);
}
function tokenFor(payload) {
  const jti = crypto.randomUUID();
  return jwt.sign({ ...payload, jti }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}
function parseCookies(header = '') {
  const cookies = {};
  for (const pair of String(header).split(';')) {
    const [key, ...v] = pair.trim().split('=');
    if (key) cookies[key] = decodeURIComponent(v.join('='));
  }
  return cookies;
}
function bearer(req) {
  const value = req.headers.authorization || '';
  if (value.startsWith('Bearer ')) return value.slice(7);
  const cookies = parseCookies(req.headers.cookie);
  return cookies.player_token || cookies.admin_token || null;
}
function setAuthCookie(res, name, token) {
  const opts = { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 12 * 60 * 60 * 1000 };
  if (process.env.NODE_ENV === 'production') opts.secure = true;
  res.cookie(name, token, opts);
}
function clearAuthCookie(res, name) {
  res.clearCookie(name, { path: '/' });
}
function currentVersion(record) { return Number.isInteger(record?.tokenVersion) ? record.tokenVersion : 0; }
function bumpVersion(record) { record.tokenVersion = currentVersion(record) + 1; }
function playerToken(user) { return tokenFor({ sub: user.id, type: 'player', ver: currentVersion(user) }); }
function adminToken(admin) { return tokenFor({ sub: admin.id, type: 'admin', role: admin.role, ver: currentVersion(admin) }); }


function authenticate(type) {
  return (req, res, next) => {
    const token = bearer(req);
    if (!token) return fail(res, 401, 'Authentication required');
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      const data = load();
      if (decoded.type !== type || data.revokedTokens[decoded.jti]) return fail(res, 401, 'Invalid or expired authentication');
      if (type === 'player') {
        const user = data.users[decoded.sub];
        const profile = user && Object.values(data.playerProfiles).find((p) => p.userId === user.id);
        if (!user || !profile) return fail(res, 401, 'Player account not found');
        if ((decoded.ver ?? 0) !== currentVersion(user)) return fail(res, 401, 'Invalid or expired authentication');
        if (user.accountStatus !== 'ACTIVE' || profile.activityStatus === 'Suspended' || profile.archived) {
          return fail(res, 403, 'This player account is not active');
        }
        req.user = user;
        req.profile = profile;
      } else {
        const admin = data.admins[decoded.sub];
        if (!admin || admin.disabled) return fail(res, 403, 'Administrator account is disabled');
        if ((decoded.ver ?? 0) !== currentVersion(admin)) return fail(res, 401, 'Invalid or expired authentication');
        req.admin = admin;
      }
      req.auth = decoded;
      next();
    } catch {
      return fail(res, 401, 'Invalid or expired authentication');
    }
  };
}
const requirePlayer = authenticate('player');
const requireAdmin = authenticate('admin');
function requireRole(...roles) {
  return (req, res, next) => roles.includes(req.admin.role) ? next() : fail(res, 403, 'Insufficient administrator permissions');
}
function audit(data, action, actor, actorType, target, metadata = {}) {
  data.auditLog.push({ id: id('audit'), action, actor, actorType, target, metadata, timestamp: now() });
}
function rankProgress(xp, config) {
  const sorted = [...config].sort((a, b) => a.minXp - b.minXp);
  const current = [...sorted].reverse().find((r) => xp >= r.minXp) || sorted[0];
  const next = sorted.find((r) => r.minXp > current.minXp);
  return {
    current: current.id, next: next?.id || null, currentMinXp: current.minXp, nextMinXp: next?.minXp ?? current.minXp,
    percent: next ? Math.min(100, Math.round(((xp - current.minXp) / (next.minXp - current.minXp)) * 100)) : 100,
    remaining: next ? Math.max(0, next.minXp - xp) : 0,
  };
}
function publicProfile(profile, data) {
  const stats = normalizeStats(profile.lifetimeStats);
  return {
    id: profile.id, xnId: profile.xnId, ign: profile.ign, displayName: profile.displayName, avatar: profile.avatar,
    role: profile.role, bio: profile.bio, country: profile.country, academyStatus: profile.academyStatus,
    activityStatus: profile.activityStatus, verificationStatus: profile.verificationStatus, joinedAt: profile.joinedAt,
    peakRank: profile.peakRank, currentRank: profile.currentRank, totalXp: profile.totalXp, lifetimeStats: stats,
    seasonStats: profile.seasonStats, badges: profile.badges, achievements: profile.achievements,
    recentPerformance: profile.recentPerformance, score: calculateScore(stats, data.weights),
    rankProgress: rankProgress(profile.totalXp, data.rankConfig),
  };
}
function scoreBreakdown(stats, weights) {
  const s = normalizeStats(stats);
  return { kills: s.kills * weights.kills, wins: s.wins * weights.wins, kd: s.kd * weights.kd, winRate: s.winRate * weights.winRate, matches: s.matches * weights.matches, total: calculateScore(s, weights) };
}
function validateStats(stats) {
  const s = normalizeStats(stats);
  const flags = [];
  if (s.wins > s.matches && s.matches > 0) flags.push('wins-exceed-matches');
  if (s.winRate > 100) flags.push('win-rate-over-100');
  if (s.matches > 0 && Math.abs(s.winRate - (s.wins / s.matches) * 100) > 12) flags.push('win-rate-mismatch');
  if (s.kills > Math.max(10000, s.matches * 250)) flags.push('kills-suspicious-for-matches');
  if (s.kd > 1000) flags.push('kd-suspicious');
  return { stats: s, flags };
}
function publicSubmission(s) {
  const { evidenceDataUrl, evidenceFile, ...safe } = s;
  return { ...safe, hasEvidence: Boolean(evidenceFile) };
}
function findProfile(data, xnId) {
  return Object.values(data.playerProfiles).find((p) => p.xnId.toUpperCase() === clean(xnId).toUpperCase() && !p.archived);
}
function loginAllowed(key) {
  const entry = loginAttempts.get(key);
  if (!entry || entry.reset < Date.now()) return true;
  return entry.count < 8;
}
function failedLogin(key) {
  const e = loginAttempts.get(key);
  if (!e || e.reset < Date.now()) loginAttempts.set(key, { count: 1, reset: Date.now() + LOGIN_WINDOW_MS });
  else e.count += 1;
}
function clearLogin(key) { loginAttempts.delete(key); }
function accountActive(user, profile) {
  if (!user || !profile) return false;
  if (user.accountStatus !== 'ACTIVE') return false;
  if (profile.activityStatus === 'Suspended' || profile.archived) return false;
  return true;
}
async function applyUpdate(res, work) {
  try {
    return await update(work);
  } catch (error) {
    if (error instanceof HttpError) {
      fail(res, error.status, error.message);
      return null;
    }
    throw error;
  }
}

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.post('/api/auth/register', authLimiter, async (req, res) => {
  const body = req.body || {};
  const email = clean(body.email, 180).toLowerCase();
  const username = clean(body.username, 40).toLowerCase();
  const password = String(body.password || '');
  const ign = clean(body.ign, 40);
  const displayName = clean(body.displayName, 80);
  if (!/^\S+@\S+\.\S+$/.test(email) || !/^[a-z0-9_.-]{3,40}$/.test(username) || password.length < 8 || password !== String(body.confirmPassword || '') || ign.length < 2 || !displayName) {
    return fail(res, 400, 'Provide a valid email, username, password (8+ characters), matching confirmation, IGN, and display name');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await applyUpdate(res, (data) => {
    if (Object.values(data.users).some((u) => u.email === email)) throw new HttpError(409, 'That email is already registered');
    if (Object.values(data.users).some((u) => u.username === username)) throw new HttpError(409, 'That username is already registered');
    if (Object.values(data.playerProfiles).some((p) => p.ign.toLowerCase() === ign.toLowerCase())) throw new HttpError(409, 'That IGN is already registered');
    const role = clean(body.role, 40);
    const user = { id: id('user'), email, username, passwordHash, accountType: 'PLAYER', accountStatus: 'ACTIVE', emailVerified: false, tokenVersion: 0, createdAt: now(), updatedAt: now(), lastLoginAt: null };
    const extra = { displayName, avatar: body.avatar, role: data.roles.includes(role) ? role : (role || null), bio: body.bio, country: body.country };
    const profile = makeProfile({ userId: user.id, ign, extra });
    profile.xnId = nextXnId(data.playerProfiles);
    data.users[user.id] = user;
    data.playerProfiles[profile.id] = profile;
    audit(data, 'PLAYER_REGISTERED', user.id, 'PLAYER', profile.id, { xnId: profile.xnId });
    return { user, profile, data };
  });
  if (!result) return;
  const token = playerToken(result.user);
  setAuthCookie(res, 'player_token', token);
  res.status(201).json({ user: { id: result.user.id, username: result.user.username, email: result.user.email }, player: publicProfile(result.profile, result.data), token });
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const identity = clean(req.body?.identity, 180).toLowerCase();
  const key = `player:${identity}`;
  if (!loginAllowed(key)) return fail(res, 429, 'Too many login attempts. Try again later.');
  const password = String(req.body?.password || '');
  try {
    const result = await update(async (data) => {
      const user = Object.values(data.users).find((u) => u.email === identity || u.username === identity);
      const ok = await bcrypt.compare(password, user?.passwordHash || dummyHash);
      if (!user || !ok) throw new HttpError(401, 'Invalid email/username or password');
      const profile = Object.values(data.playerProfiles).find((p) => p.userId === user.id);
      if (!accountActive(user, profile)) throw new HttpError(403, 'This player account is not active');
      user.lastLoginAt = now();
      user.updatedAt = user.lastLoginAt;
      return { user, profile, data };
    });
    clearLogin(key);
    const token = playerToken(result.user);
    setAuthCookie(res, 'player_token', token);
    res.json({ token, user: { id: result.user.id, username: result.user.username, email: result.user.email }, player: publicProfile(result.profile, result.data) });
  } catch (error) {
    if (error instanceof HttpError) {
      if (error.status === 401) failedLogin(key);
      return fail(res, error.status, error.message);
    }
    throw error;
  }
});

app.post('/api/auth/logout', requirePlayer, async (req, res) => {
  const result = await applyUpdate(res, (data) => { data.revokedTokens[req.auth.jti] = Date.now(); return true; });
  if (!result) return;
  clearAuthCookie(res, 'player_token');
  res.json({ ok: true });
});

app.get('/api/auth/me', requirePlayer, (req, res) => res.json({ user: { id: req.user.id, username: req.user.username, email: req.user.email, accountStatus: req.user.accountStatus }, player: publicProfile(req.profile, load()) }));

app.post('/api/auth/change-password', requirePlayer, async (req, res) => {
  if (String(req.body?.newPassword || '').length < 8) return fail(res, 400, 'New password must be at least 8 characters');
  const result = await applyUpdate(res, async (data) => {
    const user = data.users[req.user.id];
    if (!(await bcrypt.compare(String(req.body?.currentPassword || ''), user.passwordHash))) throw new HttpError(401, 'Current password is incorrect');
    user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    bumpVersion(user);
    user.updatedAt = now();
    audit(data, 'PASSWORD_CHANGED', user.id, 'PLAYER', req.profile.id);
    return user;
  });
  if (!result) return;
  const token = playerToken(result);
  setAuthCookie(res, 'player_token', token);
  res.json({ ok: true, token });
});

app.get('/api/player/me', requirePlayer, (req, res) => {
  const data = load();
  const submissions = Object.values(data.submissions).filter((s) => s.playerId === req.profile.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(publicSubmission);
  res.json({ player: publicProfile(req.profile, data), submissions });
});

app.put('/api/player/me', requirePlayer, async (req, res) => {
  const result = await applyUpdate(res, (data) => {
    const p = data.playerProfiles[req.profile.id];
    const fields = ['displayName', 'avatar', 'bio', 'role', 'country', 'ign'];
    for (const field of fields) if (req.body[field] !== undefined) p[field] = clean(req.body[field], field === 'bio' ? 500 : 120);
    if (p.role && !data.roles.includes(p.role)) p.role = req.profile.role || null;
    if (!p.ign) throw new HttpError(400, 'IGN is required');
    if (Object.values(data.playerProfiles).some((x) => x.id !== p.id && x.ign.toLowerCase() === p.ign.toLowerCase())) throw new HttpError(409, 'That IGN is already registered');
    p.updatedAt = now();
    audit(data, 'PROFILE_MODIFIED', req.user.id, 'PLAYER', p.id, { fields });
    return p;
  });
  if (!result) return;
  res.json({ player: publicProfile(result, load()) });
});

app.get('/api/player/me/submissions', requirePlayer, (req, res) => res.json({ submissions: Object.values(load().submissions).filter((s) => s.playerId === req.profile.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(publicSubmission) }));
app.get('/api/player/me/stats', requirePlayer, (req, res) => res.json({ player: publicProfile(req.profile, load()) }));

app.post('/api/submissions', requirePlayer, async (req, res) => {
  const checked = validateStats(req.body?.stats);
  const evidence = typeof req.body?.evidenceDataUrl === 'string' ? req.body.evidenceDataUrl : '';
  const submissionId = id('submission');
  let evidenceFile;
  try {
    evidenceFile = writeEvidenceFile(submissionId, evidence);
  } catch (error) {
    return fail(res, error.status || 400, error.message || 'A screenshot is required as evidence.');
  }
  const hash = crypto.createHash('sha256').update(fsReadEvidence(evidenceFile)).digest('hex');
  const result = await applyUpdate(res, (data) => {
    const prior = Object.values(data.submissions).filter((s) => s.evidenceHash === hash || (s.playerId === req.profile.id && JSON.stringify(s.stats) === JSON.stringify(checked.stats)));
    const fraudFlags = [...checked.flags];
    if (prior.length) fraudFlags.push('duplicate-evidence');
    const submission = {
      id: submissionId, playerId: req.profile.id, xnId: req.profile.xnId, evidenceFile, evidenceHash: hash,
      extractedStats: req.body.extractedStats ? normalizeStats(req.body.extractedStats) : null,
      stats: checked.stats, status: fraudFlags.length ? 'flagged' : 'pending', fraudFlags,
      ocrConfidence: Number(req.body.ocrConfidence) || null, scoreBreakdown: scoreBreakdown(checked.stats, data.weights),
      createdAt: now(), verifiedAt: null, verifiedBy: null, rejectionReason: null,
    };
    data.submissions[submission.id] = submission;
    audit(data, 'SUBMISSION_CREATED', req.user.id, 'PLAYER', submission.id, { xnId: req.profile.xnId });
    return submission;
  });
  if (!result) return;
  res.status(201).json({ submission: publicSubmission(result) });
});

function fsReadEvidence(filename) {
  const full = evidenceAbsolutePath(filename);
  if (!full) return Buffer.alloc(0);
  return fs.readFileSync(full);
}

app.get('/api/players/xn/:xnId', (req, res) => {
  const data = load();
  const p = findProfile(data, req.params.xnId);
  if (!p) return fail(res, 404, 'Player not found');
  res.json({ player: publicProfile(p, data) });
});
app.get('/api/players', (req, res) => {
  const data = load();
  const q = clean(req.query.search).toLowerCase();
  const players = Object.values(data.playerProfiles).filter((p) => !p.archived && (!q || [p.ign, p.xnId, p.displayName].some((v) => v.toLowerCase().includes(q)))).map((p) => publicProfile(p, data)).sort((a, b) => b.score - a.score);
  res.json({ players, roles: data.roles });
});
app.get('/api/leaderboard', (req, res) => {
  const data = load();
  const role = clean(req.query.role);
  const rank = clean(req.query.rank);
  const search = clean(req.query.search).toLowerCase();
  const players = Object.values(data.playerProfiles).filter((p) => !p.archived && (!role || role === 'Overall' || p.role === role) && (!rank || p.currentRank === rank) && (!search || [p.ign, p.xnId, p.displayName].some((v) => v.toLowerCase().includes(search)))).map((p) => publicProfile(p, data)).sort((a, b) => b.score - a.score).map((p, i) => ({ position: i + 1, ...p }));
  res.json({ players, weights: data.weights, roles: data.roles, ranks: data.rankConfig });
});

app.post('/api/admin/auth/login', authLimiter, async (req, res) => {
  const identity = clean(req.body?.identity, 180).toLowerCase();
  const key = `admin:${identity}`;
  if (!loginAllowed(key)) return fail(res, 429, 'Too many login attempts. Try again later.');
  const password = String(req.body?.password || '');
  try {
    const result = await update(async (data) => {
      const admin = Object.values(data.admins).find((a) => a.username === identity || a.email === identity);
      const ok = await bcrypt.compare(password, admin?.passwordHash || dummyHash);
      if (!admin || admin.disabled || !ok) throw new HttpError(401, 'Invalid administrator credentials');
      audit(data, 'ADMIN_LOGIN', admin.id, 'ADMIN', admin.id);
      return admin;
    });
    clearLogin(key);
    const token = adminToken(result);
    setAuthCookie(res, 'admin_token', token);
    res.json({ token, admin: { id: result.id, username: result.username, email: result.email, role: result.role } });
  } catch (error) {
    if (error instanceof HttpError) {
      if (error.status === 401) failedLogin(key);
      return fail(res, error.status, error.message);
    }
    throw error;
  }
});

app.post('/api/admin/setup', authLimiter, async (req, res) => {
  const secret = process.env.ADMIN_BOOTSTRAP_SECRET;
  if (!secret || !secretsEqual(req.headers['x-setup-secret'], secret)) return fail(res, 403, 'Bootstrap setup is disabled or unauthorized');
  const username = clean(req.body?.username, 40).toLowerCase();
  const password = String(req.body?.password || '');
  if (!username || password.length < 8) return fail(res, 400, 'Username and an 8+ character password are required');
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await applyUpdate(res, (data) => {
    if (Object.keys(data.admins).length) throw new HttpError(403, 'An administrator already exists');
    const admin = { id: id('admin'), username, email: clean(req.body?.email, 180).toLowerCase() || null, passwordHash, role: 'SUPER_ADMIN', disabled: false, tokenVersion: 0, createdAt: now(), updatedAt: now() };
    data.admins[admin.id] = admin;
    audit(data, 'ADMIN_CREATED', admin.id, 'ADMIN', admin.id, { role: admin.role });
    return admin;
  });
  if (!result) return;
  res.status(201).json({ ok: true });
});

app.get('/api/admin/me', requireAdmin, (req, res) => res.json({ admin: { id: req.admin.id, username: req.admin.username, email: req.admin.email, role: req.admin.role } }));
app.post('/api/admin/auth/logout', requireAdmin, async (req, res) => {
  const result = await applyUpdate(res, (data) => { data.revokedTokens[req.auth.jti] = Date.now(); return true; });
  if (!result) return;
  clearAuthCookie(res, 'admin_token');
  res.json({ ok: true });
});
app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
  const data = load();
  const subs = Object.values(data.submissions);
  res.json({
    stats: {
      totalPlayers: Object.values(data.playerProfiles).filter((p) => !p.archived).length,
      activePlayers: Object.values(data.playerProfiles).filter((p) => !p.archived && p.activityStatus === 'Active').length,
      pendingRegistrations: Object.values(data.users).filter((u) => u.accountStatus === 'PENDING').length,
      pendingSubmissions: subs.filter((s) => s.status === 'pending').length,
      flaggedSubmissions: subs.filter((s) => s.status === 'flagged').length,
      approvedSubmissions: subs.filter((s) => s.status === 'approved').length,
      rejectedSubmissions: subs.filter((s) => s.status === 'rejected').length,
      admins: Object.values(data.admins).filter((a) => !a.disabled).length,
      currentSeason: data.seasons.find((s) => s.status === 'active') || null,
    },
    recentActivity: data.auditLog.slice(-10).reverse(),
  });
});

function paginate(items, req) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const total = items.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const sliced = items.slice((page - 1) * limit, page * limit);
  return { items: sliced, pagination: { total, page, limit, totalPages } };
}

app.get('/api/admin/players', requireAdmin, (req, res) => {
  const data = load();
  const q = clean(req.query.search).toLowerCase();
  const all = Object.values(data.playerProfiles).filter((p) => {
    const user = data.users[p.userId];
    return !q || [p.xnId, p.ign, p.displayName, user?.username, user?.email].some((v) => String(v || '').toLowerCase().includes(q));
  }).map((p) => ({ ...publicProfile(p, data), username: data.users[p.userId]?.username || null, email: data.users[p.userId]?.email || null, accountStatus: data.users[p.userId]?.accountStatus || 'LEGACY', lastActiveAt: data.users[p.userId]?.lastLoginAt || null }));
  const paged = paginate(all, req);
  res.json({ players: paged.items, pagination: paged.pagination });
});
app.get('/api/admin/submissions', requireAdmin, (req, res) => {
  const data = load();
  const status = clean(req.query.status);
  const all = Object.values(data.submissions).filter((s) => !status || s.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((s) => ({
    ...publicSubmission(s), player: publicProfile(data.playerProfiles[s.playerId], data),
  }));
  const paged = paginate(all, req);
  res.json({ submissions: paged.items, pagination: paged.pagination });
});
app.get('/api/admin/submissions/:id', requireAdmin, (req, res) => {
  const data = load();
  const s = data.submissions[req.params.id];
  if (!s) return fail(res, 404, 'Submission not found');
  res.json({ submission: { ...publicSubmission(s), player: publicProfile(data.playerProfiles[s.playerId], data), related: Object.values(data.submissions).filter((x) => x.playerId === s.playerId && x.id !== s.id).map(publicSubmission) } });
});
app.get('/api/admin/submissions/:id/evidence', requireAdmin, (req, res) => {
  const data = load();
  const s = data.submissions[req.params.id];
  if (!s) return fail(res, 404, 'Submission not found');
  const file = evidenceAbsolutePath(s.evidenceFile);
  if (!file) return fail(res, 404, 'Evidence file not found');
  res.sendFile(file);
});

async function verify(req, res, action) {
  const result = await applyUpdate(res, (data) => {
    const s = data.submissions[req.params.id];
    if (!s) throw new HttpError(404, 'Submission not found');
    if (s.status === 'approved') throw new HttpError(409, 'This submission has already been approved');
    if (action === 'reject') {
      const reason = clean(req.body?.reason, 500);
      if (!reason) throw new HttpError(400, 'A rejection reason is required');
      s.status = 'rejected';
      s.rejectionReason = reason;
      audit(data, 'SUBMISSION_REJECTED', req.admin.id, 'ADMIN', s.id, { reason });
    } else if (action === 'flag') {
      s.status = 'flagged';
      audit(data, 'SUBMISSION_FLAGGED', req.admin.id, 'ADMIN', s.id);
    } else {
      const p = data.playerProfiles[s.playerId];
      if (!p) throw new HttpError(404, 'Player profile not found');
      p.lifetimeStats = mergeStats(p.lifetimeStats, s.stats);
      p.totalXp = calculateScore(p.lifetimeStats, data.weights);
      p.currentRank = rankForXp(p.totalXp, data.rankConfig);
      const order = data.rankConfig.slice().sort((a, b) => a.minXp - b.minXp).map((r) => r.id);
      if (order.indexOf(p.currentRank) > order.indexOf(p.peakRank)) p.peakRank = p.currentRank;
      p.recentPerformance = [{ xp: p.totalXp, submittedAt: s.createdAt }, ...(p.recentPerformance || [])].slice(0, 5);
      p.updatedAt = now();
      s.status = 'approved';
      s.verifiedAt = now();
      s.verifiedBy = req.admin.id;
      s.scoreBreakdown = scoreBreakdown(s.stats, data.weights);
      audit(data, 'SUBMISSION_APPROVED', req.admin.id, 'ADMIN', s.id, { xnId: p.xnId, xp: p.totalXp });
    }
    return s;
  });
  if (!result) return;
  res.json({ ok: true, submission: publicSubmission(result) });
}
app.post('/api/admin/submissions/:id/approve', requireAdmin, requireRole('SUPER_ADMIN', 'REVIEWER'), (req, res) => verify(req, res, 'approve'));
app.post('/api/admin/submissions/:id/reject', requireAdmin, requireRole('SUPER_ADMIN', 'REVIEWER'), (req, res) => verify(req, res, 'reject'));
app.post('/api/admin/submissions/:id/flag', requireAdmin, requireRole('SUPER_ADMIN', 'REVIEWER'), (req, res) => verify(req, res, 'flag'));

app.put('/api/admin/players/:id/status', requireAdmin, requireRole('SUPER_ADMIN'), async (req, res) => {
  const result = await applyUpdate(res, (data) => {
    const p = data.playerProfiles[req.params.id];
    const u = p && data.users[p.userId];
    if (!p || !u) throw new HttpError(404, 'Player account not found');
    const status = clean(req.body?.status).toUpperCase();
    if (!['ACTIVE', 'SUSPENDED', 'ARCHIVED'].includes(status)) throw new HttpError(400, 'Invalid account status');
    p.archived = status === 'ARCHIVED';
    u.accountStatus = status;
    p.activityStatus = status === 'SUSPENDED' ? 'Suspended' : (status === 'ARCHIVED' ? 'Archived' : 'Active');
    if (status !== 'ACTIVE') bumpVersion(u);
    audit(data, status === 'SUSPENDED' ? 'PLAYER_SUSPENDED' : status === 'ARCHIVED' ? 'PLAYER_ARCHIVED' : 'PLAYER_REACTIVATED', req.admin.id, 'ADMIN', p.id);
    return p;
  });
  if (!result) return;
  res.json({ player: publicProfile(result, load()) });
});

app.get('/api/admin/audit-log', requireAdmin, requireRole('SUPER_ADMIN'), (req, res) => {
  const paged = paginate(load().auditLog.slice().reverse(), req);
  res.json({ auditLog: paged.items, pagination: paged.pagination });
});
app.get('/api/admin/admins', requireAdmin, requireRole('SUPER_ADMIN'), (req, res) => {
  const data = load();
  res.json({ admins: Object.values(data.admins).map(({ passwordHash, ...a }) => a) });
});
app.post('/api/admin/admins', requireAdmin, requireRole('SUPER_ADMIN'), async (req, res) => {
  const username = clean(req.body?.username, 40).toLowerCase();
  const password = String(req.body?.password || '');
  const role = clean(req.body?.role).toUpperCase();
  if (!username || password.length < 8 || !['SUPER_ADMIN', 'REVIEWER'].includes(role)) return fail(res, 400, 'Username, 8+ character password, and valid role are required');
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await applyUpdate(res, (data) => {
    if (Object.values(data.admins).some((a) => a.username === username)) throw new HttpError(409, 'Administrator already exists');
    const admin = { id: id('admin'), username, email: clean(req.body?.email, 180).toLowerCase() || null, passwordHash, role, disabled: false, tokenVersion: 0, createdAt: now(), updatedAt: now() };
    data.admins[admin.id] = admin;
    audit(data, 'ADMIN_CREATED', req.admin.id, 'ADMIN', admin.id, { role });
    return true;
  });
  if (!result) return;
  res.status(201).json({ ok: true });
});
app.get('/api/ranks', (req, res) => res.json({ ranks: load().rankConfig }));
app.get('/api/scoring', (req, res) => res.json({ weights: load().weights }));
app.put('/api/scoring', requireAdmin, requireRole('SUPER_ADMIN'), async (req, res) => {
  const result = await applyUpdate(res, (data) => {
    for (const key of Object.keys(data.weights)) data.weights[key] = Math.max(0, Number(req.body?.[key]) || 0);
    audit(data, 'SCORING_CHANGED', req.admin.id, 'ADMIN', 'system', { weights: data.weights });
    return data.weights;
  });
  if (!result) return;
  res.json({ weights: result });
});
app.get('/api/stats', requireAdmin, (req, res) => {
  const data = load();
  const subs = Object.values(data.submissions);
  res.json({ totalPlayers: Object.values(data.playerProfiles).filter((p) => !p.archived).length, activePlayers: Object.values(data.playerProfiles).filter((p) => p.activityStatus === 'Active').length, pendingSubmissions: subs.filter((s) => s.status === 'pending').length, flaggedSubmissions: subs.filter((s) => s.status === 'flagged').length });
});

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'The server could not complete that request.' }); });
const PORT = process.env.PORT || 3000;
if (require.main === module) app.listen(PORT, () => console.log(`XN Academy server listening on ${PORT}`));
module.exports = app;
