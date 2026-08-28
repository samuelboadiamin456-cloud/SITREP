const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = path.join(__dirname, 'data.json');
const BACKUP_DIR = path.join(__dirname, 'data-backups');
const EVIDENCE_DIR = path.join(__dirname, 'uploads');
const MAX_BACKUPS = 25;
const MAX_EVIDENCE_BYTES = 8 * 1024 * 1024;
const DEFAULT_WEIGHTS = { kills: 1, wins: 3, kd: 20, winRate: 2, matches: 0.5 };
const DEFAULT_RANKS = [
  { id: 'D', minXp: 0 }, { id: 'C', minXp: 100 }, { id: 'B', minXp: 250 },
  { id: 'A', minXp: 500 }, { id: 'S', minXp: 900 },
];
const DEFAULTS = {
  schemaVersion: 4, users: {}, playerProfiles: {}, admins: {}, submissions: {},
  revokedTokens: {}, weights: DEFAULT_WEIGHTS, rankConfig: DEFAULT_RANKS,
  roles: ['Rusher', 'Sniper', 'Support', 'IGL', 'Flex'], seasons: [], achievements: [],
  awards: [], matches: [], auditLog: [], members: {},
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function id(prefix) { return `${prefix}_${crypto.randomUUID()}`; }
function now() { return new Date().toISOString(); }
function normalizeStats(input = {}) {
  const n = (key) => { const value = Number(input[key]); return Number.isFinite(value) && value >= 0 ? value : 0; };
  return { kills: n('kills'), wins: n('wins'), matches: n('matches'), kd: n('kd'), winRate: n('winRate'), hs: n('hs') };
}
function calculateScore(stats, weights) {
  const s = normalizeStats(stats);
  return s.kills * weights.kills + s.wins * weights.wins + s.kd * weights.kd + s.winRate * weights.winRate + s.matches * weights.matches;
}
function rankForXp(xp, config) {
  return [...config].sort((a, b) => b.minXp - a.minXp).find((r) => xp >= r.minXp)?.id || 'D';
}
function mergeStats(existing, incoming) {
  const a = normalizeStats(existing);
  const b = normalizeStats(incoming);
  const matches = a.matches + b.matches;
  const kills = a.kills + b.kills;
  const wins = a.wins + b.wins;
  const weighted = (left, right) => (matches > 0 ? (left * a.matches + right * b.matches) / matches : right || left);
  return {
    kills,
    wins,
    matches,
    kd: weighted(a.kd, b.kd),
    winRate: matches > 0 ? (wins / matches) * 100 : 0,
    hs: weighted(a.hs, b.hs),
  };
}
function makeProfile({ userId = null, ign, stats = {}, extra = {} }) {
  const timestamp = now();
  return {
    id: extra.id || id('profile'), userId, xnId: extra.xnId || null, ign: String(ign).trim(),
    displayName: extra.displayName || String(ign).trim(), avatar: extra.avatar || null, role: extra.role || null,
    bio: extra.bio || '', country: extra.country || '', academyStatus: extra.academyStatus || 'Academy Member',
    activityStatus: extra.activityStatus || 'Active', verificationStatus: extra.verificationStatus || 'self-registered',
    joinedAt: extra.joinedAt || timestamp, peakRank: extra.peakRank || 'D', currentRank: extra.currentRank || 'D',
    totalXp: Number(extra.totalXp) || 0, lifetimeStats: normalizeStats(stats), seasonStats: extra.seasonStats || {},
    badges: extra.badges || [], achievements: extra.achievements || [], recentPerformance: extra.recentPerformance || [],
    archived: Boolean(extra.archived), createdAt: extra.createdAt || timestamp, updatedAt: timestamp,
  };
}
function nextXnId(profiles) {
  const used = new Set(Object.values(profiles).map((p) => p.xnId).filter(Boolean));
  let number = 1;
  while (used.has(`XN-${String(number).padStart(3, '0')}`)) number += 1;
  return `XN-${String(number).padStart(3, '0')}`;
}
function migrate(raw) {
  const data = { ...clone(DEFAULTS), ...(raw || {}) };
  for (const key of ['users', 'playerProfiles', 'admins', 'submissions', 'revokedTokens']) {
    data[key] = data[key] && typeof data[key] === 'object' ? data[key] : {};
  }
  data.weights = { ...DEFAULT_WEIGHTS, ...(data.weights || {}) };
  data.rankConfig = Array.isArray(data.rankConfig) && data.rankConfig.length ? data.rankConfig : clone(DEFAULT_RANKS);
  data.auditLog = Array.isArray(data.auditLog) ? data.auditLog : [];
  const legacyProfiles = data.players && typeof data.players === 'object' ? data.players : {};
  for (const [name, member] of Object.entries(data.members || {})) {
    if (!Object.values(data.playerProfiles).some((p) => p.ign?.toLowerCase() === name.toLowerCase())) {
      const profile = makeProfile({ ign: name, stats: member?.stats, extra: { joinedAt: member?.updatedAt, lastActiveAt: member?.updatedAt, verificationStatus: 'legacy-imported' } });
      profile.xnId = nextXnId(data.playerProfiles);
      profile.totalXp = calculateScore(profile.lifetimeStats, data.weights);
      profile.currentRank = rankForXp(profile.totalXp, data.rankConfig);
      profile.peakRank = profile.currentRank;
      data.playerProfiles[profile.id] = profile;
    }
  }
  for (const old of Object.values(legacyProfiles)) {
    if (!old?.ign || Object.values(data.playerProfiles).some((p) => p.xnId === old.xnId || p.ign?.toLowerCase() === old.ign.toLowerCase())) continue;
    const profile = makeProfile({ ign: old.ign, stats: old.lifetimeStats || old.stats, extra: { ...old, verificationStatus: old.verificationStatus || 'legacy-imported' } });
    profile.xnId = old.xnId || nextXnId(data.playerProfiles);
    profile.totalXp = Number(old.totalXp) || calculateScore(profile.lifetimeStats, data.weights);
    profile.currentRank = old.currentRank || rankForXp(profile.totalXp, data.rankConfig);
    profile.peakRank = old.peakRank || profile.currentRank;
    data.playerProfiles[profile.id] = profile;
  }
  for (const profile of Object.values(data.playerProfiles)) {
    if (!profile.id) profile.id = id('profile');
    if (!profile.xnId) profile.xnId = nextXnId(data.playerProfiles);
    profile.lifetimeStats = normalizeStats(profile.lifetimeStats || profile.stats);
    profile.updatedAt = profile.updatedAt || now();
    profile.currentRank = profile.currentRank || rankForXp(profile.totalXp || 0, data.rankConfig);
    profile.peakRank = profile.peakRank || profile.currentRank;
    profile.activityStatus = profile.activityStatus || 'Active';
    profile.archived = Boolean(profile.archived);
  }
  for (const user of Object.values(data.users)) {
    user.tokenVersion = Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0;
    user.accountStatus = user.accountStatus || 'ACTIVE';
  }
  for (const admin of Object.values(data.admins)) {
    admin.tokenVersion = Number.isInteger(admin.tokenVersion) ? admin.tokenVersion : 0;
  }
  data.schemaVersion = 4;
  return data;
}

function extractLegacyEvidence(data) {
  for (const submission of Object.values(data.submissions || {})) {
    if (submission.evidenceDataUrl && !submission.evidenceFile) {
      try { submission.evidenceFile = writeEvidenceFile(submission.id, submission.evidenceDataUrl); } catch { submission.evidenceFile = null; }
    }
    delete submission.evidenceDataUrl;
  }
}
let cachedData = null;

function readRaw() {
  if (!fs.existsSync(DATA_FILE)) return clone(DEFAULTS);
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return clone(DEFAULTS); }
}
function load() {
  if (!cachedData) {
    cachedData = migrate(readRaw());
  }
  return cachedData;
}
function reload() {
  cachedData = migrate(readRaw());
  return cachedData;
}

function pruneBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return;
  const files = fs.readdirSync(BACKUP_DIR).filter((name) => name.startsWith('data-') && name.endsWith('.json')).sort();
  while (files.length > MAX_BACKUPS) {
    const oldest = files.shift();
    try { fs.unlinkSync(path.join(BACKUP_DIR, oldest)); } catch { /* ignore */ }
  }
}

async function persist(data) {
  extractLegacyEvidence(data);
  const migrated = migrate(data);
  cachedData = migrated;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  if (fs.existsSync(DATA_FILE)) {
    fs.copyFileSync(DATA_FILE, path.join(BACKUP_DIR, `data-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
    pruneBackups();
  }
  const temp = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.promises.writeFile(temp, JSON.stringify(migrated, null, 2), 'utf8');
  await fs.promises.rename(temp, DATA_FILE);
}

let lock = Promise.resolve();
function withLock(work) {
  const run = lock.then(work, work);
  lock = run.then(() => undefined, () => undefined);
  return run;
}
function save(input) {
  return withLock(() => persist(input));
}
function update(work) {
  return withLock(async () => {
    const data = load();
    const result = await work(data);
    await persist(data);
    return result;
  });
}

function writeEvidenceFile(submissionId, dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    const error = new Error('Evidence must be a PNG, JPEG, WebP, or GIF data URL');
    error.status = 400;
    throw error;
  }
  const subtype = match[1].split('/')[1].toLowerCase();
  const ext = subtype === 'jpeg' ? 'jpg' : subtype;
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) {
    const error = new Error('Evidence file is empty');
    error.status = 400;
    throw error;
  }
  if (buffer.length > MAX_EVIDENCE_BYTES) {
    const error = new Error('Evidence must be 8MB or smaller');
    error.status = 400;
    throw error;
  }
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const filename = `${submissionId}.${ext}`;
  fs.writeFileSync(path.join(EVIDENCE_DIR, filename), buffer);
  return filename;
}

function evidenceAbsolutePath(filename) {
  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) return null;
  const full = path.join(EVIDENCE_DIR, filename);
  if (!full.startsWith(EVIDENCE_DIR)) return null;
  return fs.existsSync(full) ? full : null;
}

module.exports = {
  load, reload, save, update, makeProfile, nextXnId, normalizeStats, mergeStats, calculateScore, rankForXp,
  id, now, writeEvidenceFile, evidenceAbsolutePath, DEFAULT_WEIGHTS, DEFAULT_RANKS, EVIDENCE_DIR,
};

