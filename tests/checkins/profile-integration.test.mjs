import test from 'node:test';
import assert from 'node:assert/strict';
import { CafeProfileClient, CAFE_KEYWORD_OPTIONS } from '../../public/city/cafe-profile.js';
import { handleCheckinsRequest } from '../../lib/checkins/handler.mjs';
import { KEYWORD_OPTIONS } from '../../lib/checkins/core.mjs';
import { database, T, call, checkin, profile } from './helpers.mjs';
import { viewerSession } from './profile-fixture.mjs';

function bridge(db) {
  let now = T, user = 'alice', dropDeleteAck = false;
  const requests = [];
  const client = new CafeProfileClient({ clock: () => now, viewer: viewerSession(), fetcher: async (path, init) => {
    requests.push({ ...init });
    const response = await handleCheckinsRequest(new Request('https://site.test' + path, {
      ...init, headers: { ...init.headers, origin: 'https://site.test', 'oai-authenticated-user-id': user },
    }), db, now);
    if (init.method === 'DELETE' && dropDeleteAck) { dropDeleteAck = false; throw Error('lost acknowledgement'); }
    return response;
  } });
  return { client, requests, setNow: value => { now = value; }, setUser: value => { user = value; }, dropNextDeleteAck: () => { dropDeleteAck = true; } };
}

test('production profile keyword taxonomy matches the server exactly', () => {
  assert.deepEqual(CAFE_KEYWORD_OPTIONS, KEYWORD_OPTIONS);
});
test('production profile client and actual SQLite handler save only a setting, preserve live snapshot, and explicitly clear both', async t => {
  const db = database(t), { client, setNow } = bridge(db);
  await client.load(); assert.deepEqual(client.keywords, []);
  await client.save(['coffee', 'books']); assert.deepEqual(client.keywords, ['books', 'coffee']);
  assert.equal((await call(db)).data.ownCheckin, null, 'saving a profile never creates a check-in');
  const active = await checkin(db, {}, { now: T + 1 }); assert.deepEqual(active.data.checkin.keywords, ['books', 'coffee']);
  setNow(T + 2); await client.save(['games']); assert.deepEqual((await call(db, { now: T + 2 })).data.ownCheckin.keywords, ['books', 'coffee']);
  setNow(T + 3); await client.clear(); assert.equal(client.lastApplied, true); assert.deepEqual(client.keywords, []);
  assert.deepEqual((await call(db, { now: T + 3 })).data.ownCheckin.keywords, []);
});
test('a lost production DELETE acknowledgement reuses the same receipt and cannot erase another tab’s newer save', async t => {
  const db = database(t), { client, requests, setNow, dropNextDeleteAck } = bridge(db);
  await client.load(); await client.save(['books']); await checkin(db, {}, { now: T + 1 });
  setNow(T + 2); dropNextDeleteAck(); await assert.rejects(client.clear(), error => error.uncertain);
  const original = requests.at(-1); assert.deepEqual((await call(db, { now: T + 2 })).data.ownCheckin.keywords, []);
  await profile(db, ['coffee'], { now: T + 3 }); setNow(T + 4); await client.clear();
  assert.equal(requests.at(-1).body, original.body); assert.equal(client.lastApplied, false); assert.deepEqual(client.keywords, ['coffee']);
  assert.deepEqual((await call(db, { path: '/api/checkins/profile', now: T + 4 })).data.keywords, ['coffee']);
});
test('actual authenticated account switch rejects the old private header and never saves A’s keywords as B', async t => {
  const db = database(t), { client, setNow, setUser, requests } = bridge(db);
  await client.load(); await client.save(['books']); setNow(T + 1); setUser('bob');
  await assert.rejects(client.save(['coffee']), error => error.stale); assert.deepEqual(client.keywords, []); assert.equal(client.pending, null);
  const writes = requests.filter(request => request.method === 'POST').length;
  assert.deepEqual((await call(db, { path: '/api/checkins/profile', user: 'bob', now: T + 1 })).data.keywords, []);
  await client.load(); assert.equal(requests.filter(request => request.method === 'POST').length, writes); assert.deepEqual(client.keywords, []);
  assert.deepEqual((await call(db, { path: '/api/checkins/profile', now: T + 1 })).data.keywords, ['books']);
});
