import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SQLiteD1 } from './sqlite-d1.mjs';
import { handleStatusRequest } from '../../lib/status/handler.mjs';

const T = 1_800_000_000_000;
const DAY = 86_400_000;
const [building] = JSON.parse(readFileSync(new URL('../../public/city/note-buildings.json', import.meta.url), 'utf8'));
const create = { areaId: 'station', status: 'rest', note: '새 메모', ttlHours: 24, visibility: 'site', share: true, stopped: true };
function database(t) { const db = new SQLiteD1(); t.after(() => db.close()); return db; }
async function call(db, suffix = '', user = 'owner', now = T, body, method = body ? 'POST' : 'GET') {
  const response = await handleStatusRequest(new Request('https://site.test/api/status' + suffix, {
    method, headers: { 'oai-authenticated-user-id': user, origin: 'https://site.test', 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }), db, now);
  return { status: response.status, data: await response.json() };
}
function skipCleanup(db) {
  const batch = db.batch.bind(db);
  db.batch = statements => statements.length === 5 && statements[0]?.sql.startsWith('DELETE FROM status_reactions WHERE note_id IN')
    ? Promise.resolve([]) : batch(statements);
}
function seed(db, hours, visibility = 'private') {
  const id = crypto.randomUUID();
  db.sqlite.prepare('INSERT INTO status_notes(id,author_id,area_id,status,note,created_at,expires_at,visibility) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, 'owner', 'station', 'rest', '이전 메모', T, T + hours * 3_600_000, visibility);
  return id;
}

for (const hours of [1, 24]) test(`legacy ${hours}h private note keeps original time and visibility across reads, moves, detach and new post`, async t => {
  const db = database(t), id = seed(db, hours);
  const snapshot = db.rows('SELECT * FROM status_notes WHERE id = ?', id)[0];
  assert.equal((await call(db)).data.notes[0].expiresAt, snapshot.expires_at);
  assert.equal((await call(db, '', 'other')).data.notes.length, 0);
  assert.equal((await call(db, `/notes/${id}/move`, 'owner', T + 1000, { buildingId: building.id, buildingShare: true, stopped: true })).status, 200);
  assert.deepEqual({ ...db.rows('SELECT * FROM status_notes WHERE id = ?', id)[0] }, { ...snapshot, building_id: building.id });
  assert.equal((await call(db, `/notes/${id}/detach`, 'owner', T + 2000, { stopped: true })).status, 200);
  assert.equal((await call(db, '/notes', 'owner', T + 30_000, create)).status, 201);
  for (const [action, body] of [['reaction', { reaction: 'wave' }], ['report', { reason: 'privacy' }], ['block', {}]]) {
    assert.equal((await call(db, `/notes/${id}/${action}`, 'other', T + 31_000, body)).status, 404);
  }
  assert.deepEqual(db.rows('SELECT * FROM status_notes WHERE id = ?', id)[0], snapshot);
  assert.equal((await call(db, '', 'other', T + 32_000)).data.notes.length, 1);
  skipCleanup(db);
  assert.ok((await call(db, '', 'owner', snapshot.expires_at - 1)).data.notes.some(n => n.id === id));
  const atExpiry = await call(db, '', 'owner', snapshot.expires_at);
  assert.ok(!atExpiry.data.notes.some(n => n.id === id));
  assert.equal(atExpiry.data.ownActiveNoteCount, 1);
  for (const [action, body] of [['move', { buildingId: building.id, buildingShare: true, stopped: true }], ['detach', { stopped: true }]]) {
    assert.equal((await call(db, `/notes/${id}/${action}`, 'owner', snapshot.expires_at, body)).status, 404);
  }
  assert.deepEqual(db.rows('SELECT * FROM status_notes WHERE id = ?', id)[0], snapshot);
});

test('new note expires at exactly 24h and all target mutations fail even when cleanup is deferred', async t => {
  const db = database(t);
  const result = await call(db, '/notes', 'owner', T, create);
  assert.equal(result.status, 201);
  const { id, createdAt, expiresAt } = result.data.note;
  assert.equal(createdAt, T); assert.equal(expiresAt, T + DAY);
  const snapshot = db.rows('SELECT * FROM status_notes WHERE id = ?', id)[0];
  assert.equal((await call(db, `/notes/${id}/reaction`, 'reader', T + 1000, { reaction: 'leaf' })).status, 200);
  assert.equal((await call(db, `/notes/${id}/report`, 'reporter', T + 2000, { reason: 'privacy' })).status, 200);
  assert.equal((await call(db, `/notes/${id}/block`, 'blocker', T + 3000, {})).status, 200);
  assert.deepEqual(db.rows('SELECT * FROM status_notes WHERE id = ?', id)[0], snapshot);
  skipCleanup(db);
  assert.equal((await call(db, '', 'reader', expiresAt - 1)).data.notes.length, 1);
  const expired = await call(db, '', 'owner', expiresAt);
  assert.equal(expired.data.notes.length, 0); assert.equal(expired.data.ownActiveNoteCount, 0);
  for (const [suffix, user, body, method] of [
    ['/reaction', 'reader', { reaction: 'wave' }], ['/report', 'reader', { reason: 'spam' }], ['/block', 'reader', {}],
    ['/move', 'owner', { buildingId: building.id, buildingShare: true, stopped: true }], ['/detach', 'owner', { stopped: true }], ['', 'owner', {}, 'DELETE'],
  ]) assert.equal((await call(db, `/notes/${id}${suffix}`, user, expiresAt, body, method)).status, 404, suffix);
  assert.deepEqual(db.rows('SELECT * FROM status_notes WHERE id = ?', id)[0], snapshot);
});

test('expired legacy one-hour note frees its cap slot without physical cleanup or renewing other notes', async t => {
  const db = database(t), oldId = seed(db, 1);
  for (let i = 0; i < 4; i++) assert.equal((await call(db, '/notes', 'owner', T + (i + 1) * 30_000, create)).status, 201);
  const snapshot = db.rows('SELECT * FROM status_notes ORDER BY id');
  skipCleanup(db);
  assert.equal((await call(db, '/notes', 'owner', T + 3_599_999, create)).status, 409);
  const added = await call(db, '/notes', 'owner', T + 3_600_000, create);
  assert.equal(added.status, 201); assert.equal(added.data.note.expiresAt, T + 3_600_000 + DAY);
  assert.deepEqual(db.rows('SELECT * FROM status_notes WHERE id <> ? ORDER BY id', added.data.note.id), snapshot);
  assert.ok(db.rows('SELECT * FROM status_notes WHERE id = ?', oldId).length);
  assert.equal((await call(db, '', 'owner', T + 3_600_000)).data.ownActiveNoteCount, 5);
});
