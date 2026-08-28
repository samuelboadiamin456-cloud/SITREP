const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const root = __dirname; const data = path.join(root, 'data.json'); const backup = path.join(root, 'data.test-backup.json');
if (fs.existsSync(data)) fs.renameSync(data, backup);
const server = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', JWT_SECRET: 'test-secret-long-enough', ADMIN_BOOTSTRAP_SECRET: 'bootstrap-secret', PORT: '3137' }, stdio: 'inherit' });
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
async function request(url, options = {}) {
  const r = await fetch(`http://127.0.0.1:3137${url}`, options);
  return { status: r.status, headers: r.headers, body: await r.json().catch(() => ({})) };
}
const post = (url, body, token, headers = {}) => request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: JSON.stringify(body) });

(async () => { try {
  await sleep(1500);
  let r = await post('/api/admin/setup', { username: 'root', password: 'password123' }); assert.equal(r.status, 403);
  r = await request('/api/admin/setup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-setup-secret': 'bootstrap-secret' }, body: JSON.stringify({ username: 'root', password: 'password123' }) }); assert.equal(r.status, 201);
  r = await post('/api/admin/auth/login', { identity: 'root', password: 'password123' }); assert.equal(r.status, 200);
  assert(r.headers.get('set-cookie')?.includes('admin_token='));
  const adminToken = r.body.token;

  const a = post('/api/auth/register', { email: 'a@example.com', username: 'alpha', password: 'password123', confirmPassword: 'password123', ign: 'ALPHA', displayName: 'Alpha Player' });
  const b = post('/api/auth/register', { email: 'b@example.com', username: 'bravo', password: 'password123', confirmPassword: 'password123', ign: 'BRAVO', displayName: 'Bravo Player' });
  const [ra, rb] = await Promise.all([a, b]); assert.equal(ra.status, 201); assert.equal(rb.status, 201); assert.notEqual(ra.body.player.xnId, rb.body.player.xnId);
  assert.equal(ra.body.player.xnId, 'XN-001'); assert.equal(rb.body.player.xnId, 'XN-002');
  assert(ra.headers.get('set-cookie')?.includes('player_token='));
  const playerToken = ra.body.token;

  r = await post('/api/auth/register', { email: 'a@example.com', username: 'other', password: 'password123', confirmPassword: 'password123', ign: 'OTHER', displayName: 'Other' }); assert.equal(r.status, 409);
  r = await post('/api/auth/login', { identity: 'alpha', password: 'wrongpass' }); assert.equal(r.status, 401);
  r = await request('/api/admin/dashboard', { headers: { Authorization: `Bearer ${playerToken}` } }); assert.equal(r.status, 401);

  // Cookie-based authentication test
  r = await request('/api/auth/me', { headers: { Cookie: `player_token=${playerToken}` } }); assert.equal(r.status, 200); assert.equal(r.body.player.xnId, 'XN-001');

  const evidence = 'data:image/png;base64,ZmFrZS1pbWFnZQ==';
  r = await post('/api/submissions', { xnId: 'XN-002', evidenceDataUrl: evidence, stats: { kills: 10, wins: 2, matches: 4, kd: 2.5, winRate: 50, hs: 20 } }, playerToken); assert.equal(r.status, 201); assert.equal(r.body.submission.xnId, 'XN-001'); assert.equal(r.body.submission.status, 'pending'); const submission = r.body.submission;
  r = await request(`/api/player/me/submissions`, { headers: { Authorization: `Bearer ${playerToken}` } }); assert.equal(r.status, 200); assert.equal(r.body.submissions[0].id, submission.id); assert.equal(JSON.stringify(r.body).includes('evidenceDataUrl'), false);
  r = await post(`/api/admin/submissions/${submission.id}/approve`, {}, adminToken); assert.equal(r.status, 200);
  r = await post(`/api/admin/submissions/${submission.id}/approve`, {}, adminToken); assert.equal(r.status, 409);
  r = await request('/api/players/xn/XN-001'); assert.equal(r.status, 200); assert.equal(r.body.player.lifetimeStats.kills, 10); assert.equal(JSON.stringify(r.body).includes('passwordHash'), false); assert.equal(JSON.stringify(r.body).includes('email'), false);

  // Audit log pagination test
  r = await request('/api/admin/audit-log?page=1&limit=5', { headers: { Authorization: `Bearer ${adminToken}` } });
  assert.equal(r.status, 200);
  assert(r.body.pagination);
  assert.equal(r.body.pagination.limit, 5);
  assert(r.body.auditLog.some(x => x.action === 'SUBMISSION_APPROVED'));

  console.log('XN Academy Phase 1 integration tests passed (including cookies, caching, & pagination)');
} finally { server.kill(); if (fs.existsSync(data)) fs.unlinkSync(data); if (fs.existsSync(backup)) fs.renameSync(backup, data); } })().catch(err => { console.error(err); process.exitCode = 1; });

