import test from 'node:test';
import assert from 'node:assert/strict';
import { CafeProfileClient, CAFE_KEYWORD_OPTIONS, validateCafeKeywords } from '../../public/city/cafe-profile.js';
import { response, deferred, clientFixture } from './profile-fixture.mjs';

test('optional keywords are controlled, unique, at most five and copied defensively', () => {
  assert.equal(CAFE_KEYWORD_OPTIONS.length, 12);
  assert.deepEqual(validateCafeKeywords([]), []);
  const ids = CAFE_KEYWORD_OPTIONS.slice(0, 5).map(option => option.id);
  const selected = validateCafeKeywords(ids); selected.pop(); assert.equal(ids.length, 5);
  for (const input of [null, 'books', ['books', 'books'], ['unknown'], ['health'], ['religion'], ['https://x.test'], [...ids, 'books'], [3], ['__proto__']]) assert.throws(() => validateCafeKeywords(input));
});
test('constructor and GET never create a profile, disclose nickname, or write a setting', async () => {
  const { client, calls } = clientFixture(async () => response(['books']));
  assert.equal(calls.length, 0); assert.equal(await client.load(), true);
  assert.deepEqual(client.keywords, ['books']); assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/checkins/profile'); assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].credentials, 'same-origin'); assert.equal(calls[0].cache, 'no-store'); assert.equal(calls[0].body, undefined);
});
test('save and clear use only an explicit action, exact allowlisted data, private header, and ordered receipts', async () => {
  const { client, calls } = clientFixture(async (_url, request) => response(request.method === 'POST' ? JSON.parse(request.body).keywords : []));
  await client.load(); await client.save(['books', 'coffee']); await client.clear();
  const saved = JSON.parse(calls[1].body), cleared = JSON.parse(calls[2].body);
  assert.deepEqual(Object.keys(saved).sort(), ['keywords', 'requestId', 'requestedAt']); assert.deepEqual(saved.keywords, ['books', 'coffee']); assert.equal(saved.requestedAt, 5000);
  assert.deepEqual(Object.keys(cleared).sort(), ['requestId', 'requestedAt']); assert.equal(cleared.requestedAt, 5001);
  for (const request of calls.slice(1)) assert.equal(request.headers['X-Checkin-Viewer-Binding'], 'private-viewer-a');
  assert.notEqual(saved.requestId, cleared.requestId); assert.deepEqual(client.keywords, []);
});
test('no mutation without a loaded bound profile; invalid selections never fetch', async () => {
  const { client, calls } = clientFixture();
  await assert.rejects(client.save(['books'])); await assert.rejects(client.clear()); assert.equal(calls.length, 0);
  await client.load(); await assert.rejects(client.save(['unknown'])); assert.equal(calls.length, 1);
});
test('newer read wins and late old results cannot repopulate profile', async () => {
  const old = deferred(), fresh = deferred(); let n = 0;
  const { client } = clientFixture(() => ++n === 1 ? old.promise : fresh.promise);
  const a = client.load(), b = client.load(); fresh.resolve(response(['coffee'])); assert.equal(await b, true);
  old.resolve(response(['books'])); assert.equal(await a, false); assert.deepEqual(client.keywords, ['coffee']);
});
test('a save fences an older read; repeated clicks and concurrent refresh do not submit twice', async () => {
  const old = deferred(), write = deferred(); let n = 0;
  const { client, calls } = clientFixture((_url, req) => req.method === 'POST' ? write.promise : ++n === 1 ? response() : old.promise);
  await client.load(); const read = client.load(); const saving = client.save(['books']);
  assert.equal(await client.save(['books']), false); assert.equal(await client.load(), false);
  old.resolve(response(['coffee'])); assert.equal(await read, false); write.resolve(response(['books'])); assert.equal(await saving, true);
  assert.deepEqual(client.keywords, ['books']); assert.equal(calls.filter(request => request.method === 'POST').length, 1);
});
test('uncertain POST and DELETE keep the same receipt and forbid silently replacing the operation', async () => {
  for (const method of ['POST', 'DELETE']) {
    let failed = false;
    const { client, calls } = clientFixture((_url, req) => { if (req.method === 'GET') return response(['coffee']); if (!failed) { failed = true; throw new Error('offline'); } return response(method === 'POST' ? ['books'] : []); });
    await client.load(); const action = () => method === 'POST' ? client.save(['books']) : client.clear();
    await assert.rejects(action(), error => error.uncertain);
    assert.ok(client.pending); assert.deepEqual(client.keywords, ['coffee']);
    await assert.rejects(method === 'POST' ? client.save(['games']) : client.save([]), /앞선 요청/);
    assert.equal(await action(), true);
    assert.equal(calls[1].method, method); assert.equal(calls[1].body, calls[2].body); assert.deepEqual(calls[1].headers, calls[2].headers); assert.equal(client.pending, null);
  }
});
test('ordinary definite validation errors preserve confirmed data and allow an edited explicit retry', async () => {
  let writes = 0;
  const { client } = clientFixture((_url, req) => req.method === 'GET' ? response(['coffee']) : ++writes === 1 ? response([], { status: 400, error: '다시 골라 주세요.' }) : response(['games']));
  await client.load(); await assert.rejects(client.save(['books']), /다시 골라/); assert.deepEqual(client.keywords, ['coffee']); assert.equal(client.pending, null);
  assert.equal(await client.save(['games']), true); assert.deepEqual(client.keywords, ['games']);
});
test('auth loss clears confirmed keywords, receipts and private binding, including malformed auth JSON', async () => {
  for (const malformed of [false, true]) {
    const { client } = clientFixture((_url, req) => req.method === 'GET' ? response(['books']) : malformed ? { ok: false, status: 401, json: async () => { throw Error(); } } : response([], { status: 403 }));
    await client.load(); await assert.rejects(client.save(['coffee'])); assert.equal(client.authRequired, true); assert.equal(client.viewerBinding, null); assert.equal(client.pending, null); assert.equal(client.loaded, false); assert.deepEqual(client.keywords, []);
  }
});
test('late 401 from obsolete load cannot log a newly loaded account out', async () => {
  const stale = deferred(); let n = 0;
  const { client, viewer } = clientFixture(() => ++n === 1 ? stale.promise : response(['games'], { binding: 'private-viewer-b' }));
  const old = client.load(); client.invalidateSession(); viewer.clear(); assert.equal(await client.load(), true);
  stale.resolve(response([], { status: 401 })); assert.equal(await old, false); assert.equal(client.authRequired, false); assert.deepEqual(client.keywords, ['games']);
});
test('late save acknowledgement cannot overwrite a different account or unlock its in-flight mutation', async () => {
  const old = deferred(), newer = deferred(); let writes = 0, account = 'private-viewer-a';
  const { client, viewer } = clientFixture((_url, req) => req.method === 'GET' ? response([], { binding: account }) : ++writes === 1 ? old.promise : newer.promise);
  await client.load(); const a = client.save(['books']); client.invalidateSession(); viewer.clear(); account = 'private-viewer-b'; await client.load(); const b = client.save(['games']);
  old.resolve(response(['books'])); await assert.rejects(a, error => error.stale); assert.equal(client.busy, true); assert.deepEqual(client.keywords, []);
  newer.resolve(response(['games'], { binding: account })); assert.equal(await b, true); assert.deepEqual(client.keywords, ['games']);
});
test('silent authenticated switch rejects a mismatched response and never retries an A draft as B', async () => {
  let account = 'private-viewer-a';
  const { client, calls, viewer } = clientFixture((_url, req) => req.method === 'GET' ? response(['books'], { binding: account }) : response([], { status: 409, code: 'viewer_changed' }));
  await client.load(); account = 'private-viewer-b'; await assert.rejects(client.save(['coffee']), error => error.stale);
  assert.equal(client.pending, null); assert.equal(client.loaded, false); assert.deepEqual(client.keywords, []); assert.equal(viewer.get(), null); assert.equal(calls.length, 2);
  assert.equal(calls[1].headers['X-Checkin-Viewer-Binding'], 'private-viewer-a');
  assert.equal(await client.load(), true); assert.equal(client.viewerBinding, account); assert.equal(calls.length, 3, 'fresh GET does not resubmit discarded draft');
});
test('a changed private viewer read is rejected once, then a new explicit read accepts the new account', async () => {
  let binding = 'private-viewer-a';
  const { client } = clientFixture(() => response(['books'], { binding }));
  await client.load(); binding = 'private-viewer-b'; assert.equal(await client.load(), false); assert.equal(client.loaded, false); assert.deepEqual(client.keywords, []);
  assert.equal(await client.load(), true); assert.equal(client.viewerBinding, binding);
});
test('late initial response cannot restore an old viewer after another module clears or changes the session', async () => {
  for (const changedTo of [null, 'private-viewer-b']) {
    const old = deferred(); const { client, viewer } = clientFixture(() => old.promise); const load = client.load();
    if (changedTo) viewer.observe(changedTo); else viewer.clear();
    old.resolve(response(['books'])); assert.equal(await load, false); assert.equal(viewer.get(), changedTo); assert.deepEqual(client.keywords, []);
  }
});
test('a profile without a private viewer fence fails closed and never enables saving', async () => {
  const { client, calls } = clientFixture(() => response(['books'], { binding: null }));
  await assert.rejects(client.load(), /계정을 확인/); assert.equal(client.loaded, false); await assert.rejects(client.save(['coffee'])); assert.equal(calls.length, 1);
});
test('superseded clear uses current server data rather than replacing it with an empty list', async () => {
  const { client } = clientFixture((_url, req) => response(req.method === 'GET' ? ['books'] : ['coffee']));
  await client.load(); await client.clear(); assert.deepEqual(client.keywords, ['coffee']);
});
test('standalone client can be created without DOM or browser storage', () => {
  const client = new CafeProfileClient(); assert.equal(client.loaded, false); assert.equal(client.pending, null);
});
