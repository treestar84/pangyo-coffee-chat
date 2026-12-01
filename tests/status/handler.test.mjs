import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SQLiteD1 } from './sqlite-d1.mjs';
import { handleStatusRequest } from '../../lib/status/handler.mjs';
import { validateNoteText, validateNewNote, MAX_ACTIVE_NOTES } from '../../lib/status/core.mjs';

const ORIGIN = 'https://pangyo.example';
const T = 1_800_000_000_000;
const A = 'site-user-alpha';
const B = 'site-user-beta';
const C = 'site-user-gamma';
const valid = (extra = {}) => ({ areaId: 'station', status: 'walk', note: '잠깐 쉬어 가는 중', ttlHours: 24, visibility: 'site', share: true, stopped: true, ...extra });
function request(path = '/api/status', { user = A, method = 'GET', body, headers = {}, raw } = {}) {
  const defaults = user === null ? {} : { 'oai-authenticated-user-id': user };
  if (method !== 'GET') { defaults.origin = ORIGIN; defaults['content-type'] = 'application/json'; }
  return new Request(`${ORIGIN}${path}`, { method, headers: { ...defaults, ...headers }, ...(method !== 'GET' ? { body: raw ?? JSON.stringify(body ?? {}) } : {}) });
}
async function call(db, path, options, now = T) {
  const response = await handleStatusRequest(request(path, options), db, now);
  return { status: response.status, headers: response.headers, data: await response.json() };
}
async function post(db, user = A, now = T, extra) {
  const result = await call(db, '/api/status/notes', { method: 'POST', user, body: valid(extra) }, now);
  assert.equal(result.status, 201, JSON.stringify(result.data));
  return result.data.note;
}
const react = (db, id, user, reaction, now = T) => call(db, `/api/status/notes/${id}/reaction`, { method: 'POST', user, body: { reaction } }, now);
const report = (db, id, user, reason = 'privacy', now = T) => call(db, `/api/status/notes/${id}/report`, { method: 'POST', user, body: { reason } }, now);
const block = (db, id, user, now = T) => call(db, `/api/status/notes/${id}/block`, { method: 'POST', user }, now);
function database(t) { const db = new SQLiteD1(); t.after(() => db.close()); return db; }

test('requires injected identity and does not use name or email', async t => {
  const db = database(t);
  const missing = await call(db, '/api/status', { user: null, headers: { 'oai-authenticated-user-email': 'person@example.test', 'oai-authenticated-user-full-name': 'Name' } });
  assert.equal(missing.status, 401);
  assert.equal((await call(db, '/api/status', { user: 'bad user' })).status, 401);
  assert.equal((await call(db, '/api/status', {})).status, 200);
});

test('creates opt-in broad-area note, returns ownership without any user IDs', async t => {
  const db = database(t);
  const note = await post(db);
  assert.equal(note.expiresAt, T + 86_400_000);
  const own = await call(db, '/api/status', { user: A });
  const other = await call(db, '/api/status', { user: B });
  assert.equal(own.data.notes[0].own, true);
  assert.equal(other.data.notes[0].own, false);
  for (const response of [own, other]) {
    assert.equal(response.headers.get('cache-control'), 'no-store, private, max-age=0');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.ok(!JSON.stringify(response.data).includes(A));
    assert.ok(!JSON.stringify(response.data).includes(B));
    assert.ok(!JSON.stringify(response.data).includes('author'));
  }
});

test('requires explicit true consent/stopped, fixed enums, exact fields and fixed 24h', async t => {
  const db = database(t);
  for (const extra of [{ share: false }, { stopped: false }, { share: 'true' }, { ttlHours: 1 }, { ttlHours: 48 }, { ttlHours: 25 }, { ttlHours: -24 }, { ttlHours: 0 }, { ttlHours: 2 }, { ttlHours: '24' }, { ttlHours: null }, { ttlHours: undefined }, { areaId: '37.394,127.111' }, { status: 'driving' }, { latitude: 37.39 }, { longitude: 127 }, { coords: {} }, { authorId: B }, { name: 'Name' }, { location: 'station' }, { note: null }]) {
    const result = await call(db, '/api/status/notes', { method: 'POST', body: valid(extra) });
    assert.equal(result.status, 400, JSON.stringify(extra));
  }
  const staleClient = await call(db, '/api/status/notes', { method: 'POST', body: valid({ ttlHours: 1 }) });
  assert.equal(staleClient.data.code, 'invalid_ttl');
  assert.match(staleClient.data.error, /24시간.*새로고침/);
  assert.equal(db.rows('SELECT * FROM status_notes').length, 0);
  const note = await post(db, A, T, { ttlHours: 24, note: '' });
  assert.equal(note.expiresAt, T + 86_400_000);
});

test('PII/address/contact/driving filters and Unicode length validation', () => {
  for (const note of [
    'https://example.com', 'example.com', 'www.naver.com', 'hello@example.test', '010-1234-5678', '+82 10 1234 5678',
    '판교역로 235', '203동 1204호', '101호', '123 Main Street', 'apt 123', '37.39450,127.11080',
    '카톡 주세요', '연락 줘', 'DM me', 'message me', '카풀 구해요', '태워 드릴게요', '동승할래요', 'pickup here', '차로 이동 중', '안\u200b녕', '０１０－１２３４－５６７８', 'ｕｓｅｒ＠ｅｘａｍｐｌｅ．ｃｏｍ', 'ｈｔｔｐｓ：／／example．com', '홍길동 죽여버릴 거야',
  ]) assert.throws(() => validateNoteText(note), { code: 'unsafe_note' }, note);
  assert.equal(validateNoteText('  공원에서 잠시 산책 중 🌿  '), '공원에서 잠시 산책 중 🌿');
  assert.equal(validateNoteText('가'.repeat(80)), '가'.repeat(80));
  assert.throws(() => validateNoteText('가'.repeat(81)), { code: 'note_too_long' });
  assert.throws(() => validateNewNote([]), { code: 'invalid_body' });
});

test('rejects missing or foreign Origin, cross-site metadata, non-JSON, oversized and malformed body', async t => {
  const db = database(t);
  for (const headers of [{ origin: '' }, { origin: 'https://evil.example' }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }]) {
    assert.equal((await call(db, '/api/status/notes', { method: 'POST', body: valid(), headers })).status, 403);
  }
  assert.equal((await call(db, '/api/status/notes', { method: 'POST', body: valid(), headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await call(db, '/api/status/notes', { method: 'POST', raw: 'x'.repeat(2049) })).status, 413);
  assert.equal((await call(db, '/api/status/notes', { method: 'POST', body: valid(), headers: { 'content-length': '2049' } })).status, 413);
  assert.equal((await call(db, '/api/status/notes', { method: 'POST', raw: '{' })).status, 400);
  assert.equal((await call(db, '/api/status/notes', { method: 'POST', raw: '[]' })).status, 400);
  assert.equal((await call(db, '/api/status?latitude=37', {})).status, 400);
  assert.equal((await call(db, '/api/status', { method: 'OPTIONS' })).status, 405);
  assert.equal(db.rows('SELECT * FROM status_notes').length, 0);
});

test('multiple active notes coexist without changing older expiry, reactions or reports', async t => {
  const db = database(t);
  const first = await post(db, A);
  await react(db, first.id, B, 'wave');
  await report(db, first.id, C);
  const second = await post(db, A, T + 30_000, { areaId: 'hwarang', status: 'rest' });
  assert.notEqual(first.id, second.id);
  assert.equal(db.rows('SELECT * FROM status_notes WHERE author_id = ?', A).length, 2);
  assert.equal(db.rows('SELECT * FROM status_reactions').length, 1);
  assert.equal(db.rows('SELECT * FROM status_reports').length, 1);
  assert.equal(db.rows('SELECT expires_at FROM status_notes WHERE id = ?', first.id)[0].expires_at, first.expiresAt);
  const ownFeed = (await call(db, '/api/status', { user: A }, T + 30_000)).data;
  assert.deepEqual(ownFeed.notes.map(note => note.id), [second.id, first.id]);
  assert.equal(ownFeed.ownActiveNoteCount, 2);
  assert.equal(ownFeed.activeNoteLimit, MAX_ACTIVE_NOTES);
  assert.ok(ownFeed.notes.every(note => note.own));
  assert.equal((await call(db, '/api/status', { user: B }, T + 30_000)).data.notes.length, 2);
  assert.equal((await call(db, '/api/status', { user: C }, T + 30_000)).data.notes[0].id, second.id);
});

test('batch failure rolls back new note and rate event without exposing DB details', async t => {
  const db = database(t);
  const first = await post(db);
  const originalBatch = db.batch.bind(db);
  db.batch = async statements => {
    if (statements.some(s => s.sql.includes('INSERT INTO status_notes'))) db.failNextBatchAt = 2;
    return originalBatch(statements);
  };
  const result = await call(db, '/api/status/notes', { method: 'POST', body: valid({ status: 'coffee' }) }, T + 30_000);
  assert.equal(result.status, 503);
  assert.equal(db.rows('SELECT id FROM status_notes')[0].id, first.id);
  assert.equal(db.rows('SELECT * FROM status_rate_events').length, 1);
  assert.ok(!JSON.stringify(result.data).includes('database failure'));
});

test('ownership prevents another account deleting a note', async t => {
  const db = database(t);
  const note = await post(db, A);
  assert.equal((await call(db, `/api/status/notes/${note.id}`, { method: 'DELETE', user: B })).status, 404);
  assert.equal(db.rows('SELECT * FROM status_notes').length, 1);
  assert.equal((await call(db, `/api/status/notes/${note.id}`, { method: 'DELETE', user: A })).status, 200);
  assert.equal(db.rows('SELECT * FROM status_notes').length, 0);
});

test('reaction is unique per viewer/note and supports switch/removal', async t => {
  const db = database(t);
  const note = await post(db, A);
  assert.equal((await react(db, note.id, B, 'wave')).status, 200);
  assert.equal((await react(db, note.id, B, 'leaf')).status, 200);
  assert.equal((await react(db, note.id, C, 'coffee')).status, 200);
  assert.equal(db.rows('SELECT * FROM status_reactions').length, 2);
  const result = (await call(db, '/api/status', { user: B })).data.notes[0];
  assert.deepEqual(result.reactions, { wave: 0, leaf: 1, coffee: 1 });
  assert.equal(result.myReaction, 'leaf');
  assert.equal((await react(db, note.id, B, null)).status, 200);
  assert.equal((await react(db, note.id, B, null)).status, 200);
  assert.equal((await react(db, note.id, B, 'unknown')).status, 400);
  assert.equal((await call(db, '/api/status', { user: B })).data.notes[0].myReaction, null);
});

test('report persists actual reason and only hides for the reporting viewer', async t => {
  const db = database(t);
  const note = await post(db, A);
  const result = await report(db, note.id, B, 'harassment');
  assert.equal(result.status, 200);
  assert.equal(db.rows('SELECT reason FROM status_reports')[0].reason, 'harassment');
  assert.equal((await call(db, '/api/status', { user: B })).data.notes.length, 0);
  assert.equal((await call(db, '/api/status', { user: C })).data.notes.length, 1);
  assert.equal((await call(db, '/api/status', { user: A })).data.notes.length, 1);
  assert.equal((await react(db, note.id, B, 'wave')).status, 404);
  assert.equal((await report(db, note.id, A)).status, 404);
});

test('block resolves author privately, covers older and new posts, expires and can be cleared', async t => {
  const db = database(t);
  const first = await post(db, A, T, { ttlHours: 24 });
  const blocked = await block(db, first.id, B);
  assert.equal(blocked.status, 200);
  assert.ok(!JSON.stringify(blocked.data).includes(A));
  assert.ok(!JSON.stringify(blocked.data).includes('blocked_id'));
  await post(db, A, T + 30_000, { ttlHours: 24 });
  assert.equal((await call(db, '/api/status', { user: B }, T + 30_000)).data.notes.length, 0);
  assert.equal((await call(db, '/api/status', { user: B }, T + 30_000)).data.blockedCount, 1);
  assert.equal((await call(db, '/api/status', { user: C }, T + 30_000)).data.notes.length, 2);
  const afterExpiry = await call(db, '/api/status', { user: B }, T + 86_400_000);
  assert.equal(afterExpiry.data.blockedCount, 0);
  assert.equal(afterExpiry.data.notes.length, 1);
  const id = afterExpiry.data.notes[0].id;
  await block(db, id, B, T + 86_400_000);
  assert.equal((await call(db, '/api/status/blocks', { method: 'DELETE', user: B }, T + 86_400_000)).status, 200);
  assert.equal((await call(db, '/api/status', { user: B }, T + 86_400_000)).data.notes.length, 1);
});

test('TTL is enforced at exact boundary; only authenticated requests purge notes and dependencies', async t => {
  const db = database(t);
  const note = await post(db, A);
  await react(db, note.id, B, 'leaf');
  await report(db, note.id, C);
  assert.equal((await call(db, '/api/status', { user: B }, T + 86_399_999)).data.notes.length, 1);
  const beforeAnonymous = Object.fromEntries(['status_notes', 'status_reactions', 'status_reports', 'status_rate_events'].map(table => [table, db.rows(`SELECT * FROM ${table}`)]));
  assert.equal((await call(db, '/api/status', { user: null }, T + 86_400_000)).status, 401);
  for (const [table, rows] of Object.entries(beforeAnonymous)) assert.deepEqual(db.rows(`SELECT * FROM ${table}`), rows, table);
  assert.equal((await call(db, '/api/status', { user: B }, T + 86_400_000)).data.notes.length, 0);
  for (const table of ['status_notes', 'status_reactions', 'status_reports', 'status_rate_events']) assert.equal(db.rows(`SELECT * FROM ${table}`).length, 0, table);
});

test('read TTL filter is independent of cleanup and excludes expired blocks from count', async t => {
  const db = database(t);
  await post(db, A);
  db.sqlite.prepare('INSERT INTO status_blocks VALUES (?,?,?,?)').run(B, A, T, T + 1000);
  const realBatch = db.batch.bind(db);
  db.batch = statements => statements[0]?.sql.startsWith('DELETE FROM status_reactions WHERE note_id IN') && statements.length === 5
    ? Promise.resolve([]) : realBatch(statements);
  assert.equal((await call(db, '/api/status', { user: B }, T + 86_400_000)).data.notes.length, 0);
  assert.equal((await call(db, '/api/status', { user: B }, T + 86_400_000)).data.blockedCount, 0);
  assert.equal(db.rows('SELECT * FROM status_notes').length, 1);
});

test('delete mine removes own posts/reactions/reports/blocks but preserves other people', async t => {
  const db = database(t);
  const own = await post(db, A);
  const other = await post(db, B);
  await react(db, own.id, C, 'wave');
  await report(db, own.id, C);
  await react(db, other.id, A, 'leaf');
  await report(db, other.id, A);
  await block(db, other.id, A);
  assert.equal((await call(db, '/api/status/mine', { method: 'DELETE', user: A })).status, 200);
  assert.equal(db.rows('SELECT * FROM status_notes').length, 1);
  assert.equal(db.rows('SELECT author_id FROM status_notes')[0].author_id, B);
  for (const table of ['status_reactions', 'status_reports', 'status_blocks']) assert.equal(db.rows(`SELECT * FROM ${table}`).length, 0);
  assert.ok(db.rows('SELECT * FROM status_rate_events WHERE viewer_id = ?', A).length > 0);
});

test('posting throttle is atomic, per-user, and does not destroy prior note', async t => {
  const db = database(t);
  const [a, b] = await Promise.all([
    call(db, '/api/status/notes', { method: 'POST', user: A, body: valid() }),
    call(db, '/api/status/notes', { method: 'POST', user: A, body: valid({ status: 'rest' }) }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 429]);
  assert.equal(db.rows('SELECT * FROM status_notes').length, 1);
  await post(db, B);
  assert.equal((await call(db, '/api/status/notes', { method: 'POST', user: A, body: valid() }, T + 29_999)).status, 429);
  await post(db, A, T + 30_000);
  assert.equal(db.rows('SELECT * FROM status_notes').length, 3);
});

test('30 mutation sliding-window cap and old counter purge', async t => {
  const db = database(t);
  const note = await post(db, A);
  for (let i = 0; i < 30; i++) assert.equal((await react(db, note.id, B, i % 2 ? 'wave' : 'leaf', T + i)).status, 200);
  const blocked = await react(db, note.id, B, 'coffee', T + 1000);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '300');
  assert.equal((await call(db, '/api/status', { user: B }, T + 1000)).data.notes[0].myReaction, 'wave');
  assert.equal((await react(db, note.id, B, 'coffee', T + 300_000)).status, 200);
  assert.equal(db.rows('SELECT * FROM status_rate_events WHERE viewer_id = ?', A).length, 0);
  assert.equal(db.rows('SELECT * FROM status_rate_events WHERE viewer_id = ?', B).length, 30);
});

test('all mutation routes reject extra fields and keep author identifiers private', async t => {
  const db = database(t);
  const note = await post(db);
  const cases = [
    [`/api/status/notes/${note.id}/reaction`, 'POST', { reaction: 'wave', viewerId: B }],
    [`/api/status/notes/${note.id}/report`, 'POST', { reason: 'spam', email: 'x@y.test' }],
    [`/api/status/notes/${note.id}/block`, 'POST', { blockedId: A }],
    [`/api/status/notes/${note.id}`, 'DELETE', { authorId: A }],
    ['/api/status/blocks', 'DELETE', { viewerId: B }],
    ['/api/status/mine', 'DELETE', { userId: A }],
  ];
  for (const [path, method, body] of cases) assert.equal((await call(db, path, { method, body, user: B })).status, 400);
});

test('SQL-shaped and markup-shaped text remain inert parameter values', async t => {
  const db = database(t);
  const literal = "'; DROP TABLE status_notes; -- <img src=x onerror=alert(1)>";
  const note = await post(db, A, T, { note: literal });
  assert.equal(note.note, literal);
  assert.equal(db.rows('SELECT note FROM status_notes')[0].note, literal);
  assert.equal((await call(db, '/api/status', { user: B })).data.notes[0].note, literal);
});

test('errors are readable Korean strings plus stable codes without exception details', async t => {
  const db = database(t);
  const result = await call(db, '/api/status/notes', { method: 'POST', body: valid({ share: false }) });
  assert.equal(result.status, 400);
  assert.equal(typeof result.data.error, 'string');
  assert.equal(result.data.code, 'consent_required');
  assert.match(result.data.error, /동의/);
  const unavailable = await handleStatusRequest(request(), null, T);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, 'storage_unavailable');
});

test('five-note cap rejects a sixth without deleting anything and deleting one frees a slot', async t => {
  const db = database(t);
  const ids = [];
  for (let i = 0; i < MAX_ACTIVE_NOTES; i++) ids.push((await post(db, A, T + i * 30_000, { note: `산책 메모 ${i + 1}` })).id);
  await react(db, ids[0], B, 'leaf', T + 120_000);
  const snapshot = db.rows('SELECT * FROM status_notes ORDER BY id');
  const capped = await call(db, '/api/status/notes', { method: 'POST', user: A, body: valid() }, T + 150_000);
  assert.equal(capped.status, 409);
  assert.equal(capped.data.code, 'active_note_limit');
  assert.match(capped.data.error, /5개/);
  assert.deepEqual(db.rows('SELECT * FROM status_notes ORDER BY id'), snapshot);
  assert.equal(db.rows('SELECT * FROM status_reactions').length, 1);
  assert.equal(db.rows('SELECT kind FROM status_rate_events WHERE viewer_id = ? AND created_at = ?', A, T + 150_000)[0].kind, 'mutation');
  await post(db, B, T + 150_000);
  assert.equal((await call(db, `/api/status/notes/${ids[4]}`, { method: 'DELETE', user: A }, T + 150_001)).status, 200);
  const added = await post(db, A, T + 150_002);
  assert.ok(!ids.includes(added.id));
  assert.equal(db.rows('SELECT * FROM status_notes WHERE author_id = ?', A).length, MAX_ACTIVE_NOTES);
  assert.equal(db.rows('SELECT * FROM status_reactions').length, 1);
  assert.equal((await call(db, '/api/status', { user: A }, T + 150_002)).data.ownActiveNoteCount, MAX_ACTIVE_NOTES);
});

test('simultaneous requests with four active notes cannot exceed the cap, even past the post cooldown', async t => {
  const db = database(t);
  for (let i = 0; i < 4; i++) await post(db, A, T + i * 30_000);
  // Both requests enter before either awaits its mutation. Different injected
  // times also prove the cap itself holds, not just the 30-second limiter.
  const outcomes = await Promise.all([
    call(db, '/api/status/notes', { method: 'POST', user: A, body: valid() }, T + 120_000),
    call(db, '/api/status/notes', { method: 'POST', user: A, body: valid() }, T + 150_000),
  ]);
  assert.deepEqual(outcomes.map(outcome => outcome.status).sort(), [201, 409]);
  assert.equal(db.rows('SELECT * FROM status_notes WHERE author_id = ?', A).length, MAX_ACTIVE_NOTES);
});

test('older and newer notes expire independently and only expired notes free slots', async t => {
  const db = database(t);
  const older = await post(db, A, T, { ttlHours: 24 });
  const newer = [];
  for (let i = 1; i < MAX_ACTIVE_NOTES; i++) newer.push(await post(db, A, T + i * 30_000, { ttlHours: 24 }));
  await react(db, older.id, B, 'wave', T + 150_000);
  await report(db, older.id, C, 'privacy', T + 150_000);
  await react(db, newer[0].id, B, 'leaf', T + 150_000);
  await report(db, newer[0].id, C, 'spam', T + 150_000);
  assert.equal((await call(db, '/api/status/notes', { method: 'POST', user: A, body: valid() }, older.expiresAt - 1)).status, 409);
  const added = await post(db, A, older.expiresAt);
  assert.equal(db.rows('SELECT * FROM status_notes WHERE id = ?', older.id).length, 0);
  assert.equal(db.rows('SELECT * FROM status_notes WHERE author_id = ?', A).length, MAX_ACTIVE_NOTES);
  for (const note of newer) assert.equal(db.rows('SELECT expires_at FROM status_notes WHERE id = ?', note.id)[0].expires_at, note.expiresAt);
  assert.equal(db.rows('SELECT note_id FROM status_reactions')[0].note_id, newer[0].id);
  assert.equal(db.rows('SELECT note_id FROM status_reports')[0].note_id, newer[0].id);
  assert.equal(added.expiresAt, older.expiresAt + 86_400_000);
});

test('deleting one own memo preserves every other own memo and its dependencies', async t => {
  const db = database(t);
  const first = await post(db, A, T);
  const second = await post(db, A, T + 30_000);
  await react(db, second.id, B, 'wave', T + 30_000);
  await report(db, second.id, C, 'privacy', T + 30_000);
  assert.equal((await call(db, `/api/status/notes/${first.id}`, { method: 'DELETE', user: B }, T + 30_000)).status, 404);
  assert.equal((await call(db, `/api/status/notes/${first.id}`, { method: 'DELETE', user: A }, T + 30_000)).status, 200);
  assert.deepEqual(db.rows('SELECT id FROM status_notes').map(row => row.id), [second.id]);
  assert.equal(db.rows('SELECT * FROM status_reactions').length, 1);
  assert.equal(db.rows('SELECT * FROM status_reports').length, 1);
  const result = await call(db, '/api/status/mine', { method: 'DELETE', user: A }, T + 30_000);
  assert.equal(result.status, 200);
  for (const table of ['status_notes', 'status_reactions', 'status_reports']) assert.equal(db.rows(`SELECT * FROM ${table}`).length, 0);
});

test('repeated active-cap failures are bounded by the existing mutation throttle', async t => {
  const db = database(t);
  for (let i = 0; i < MAX_ACTIVE_NOTES; i++) await post(db, A, T + i * 30_000);
  for (let i = 0; i < 25; i++) {
    const response = await call(db, '/api/status/notes', { method: 'POST', user: A, body: valid() }, T + 150_000 + i);
    assert.equal(response.status, 409);
  }
  const throttled = await call(db, '/api/status/notes', { method: 'POST', user: A, body: valid() }, T + 151_000);
  assert.equal(throttled.status, 429);
  assert.equal(db.rows('SELECT * FROM status_notes').length, MAX_ACTIVE_NOTES);
  assert.equal(db.rows('SELECT * FROM status_rate_events WHERE viewer_id = ?', A).length, 30);
});

test('bounded feed retains all older own memos, preserves chronology and excludes others private memos', async t => {
  const db = database(t);
  const insert = db.sqlite.prepare('INSERT INTO status_notes(id,author_id,area_id,status,note,created_at,expires_at,visibility) VALUES (?,?,?, ?,?,?,?,?)');
  const ownIds = [];
  for (let i = 0; i < 5; i++) {
    const id = crypto.randomUUID(); ownIds.push(id);
    insert.run(id, A, 'station', 'rest', '내 이전 메모', T - 100000 + i, T + 3600000, i === 0 ? 'private' : 'site');
  }
  for (let i = 0; i < 205; i++) insert.run(crypto.randomUUID(), 'other-' + i, 'station', 'rest', '새 공유 메모', T - 10000 + i, T + 3600000, 'site');
  const privateId = crypto.randomUUID();
  insert.run(privateId, B, 'station', 'rest', '다른 사람 비공개', T, T + 3600000, 'private');
  const result = await call(db, '/api/status');
  assert.equal(result.status, 200);
  assert.equal(result.data.notes.length, 200);
  assert.equal(result.data.ownActiveNoteCount, 5);
  for (const id of ownIds) assert.ok(result.data.notes.some(n => n.id === id && n.own));
  assert.ok(!result.data.notes.some(n => n.id === privateId));
  for (let i = 1; i < result.data.notes.length; i++) assert.ok(result.data.notes[i - 1].createdAt >= result.data.notes[i].createdAt);
  assert.equal((await call(db, '/api/status/notes', {method:'POST', body:valid()})).status, 409);
  assert.equal((await call(db, '/api/status/notes/' + ownIds[0], {method:'DELETE'})).status, 200);
  assert.equal((await call(db, '/api/status')).data.ownActiveNoteCount, 4);
});
