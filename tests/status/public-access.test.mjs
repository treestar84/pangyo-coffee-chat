import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SQLiteD1 } from './sqlite-d1.mjs';
import { handleStatusRequest } from '../../lib/status/handler.mjs';
import { handlePlansRequest } from '../../lib/plans/handler.mjs';
import { CAFE_IDS } from '../../lib/plans/cafe-catalog.mjs';

const ORIGIN = 'https://public-site.example';
const T = Date.parse('2026-11-04T10:00:00Z');
const DAY = 86_400_000;
const A = 'trusted-author-alpha', B = 'trusted-reader-beta', C = 'trusted-reader-gamma';
const ID = '11111111-1111-1111-1111-111111111111';
const cafeId = [...CAFE_IDS][0];
const noteBody = { areaId: 'station', status: 'rest', note: '잠시 쉬어 가요', ttlHours: 24, visibility: 'site', share: true, stopped: true };
const planBody = { cafeId, startsAt: '2026-12-05T12:00:00+09:00', minutes: 60, share: true, stopped: true };
const endpoints = [
  {
    name: 'memos', root: '/api/status', createPath: '/api/status/notes', createBody: noteBody, handle: handleStatusRequest,
    routes: [
      ['/api/status', 'GET'], ['/api/status/notes', 'POST'],
      [`/api/status/notes/${ID}`, 'DELETE'],
      ...['reaction', 'report', 'block', 'move', 'detach'].map(action => [`/api/status/notes/${ID}/${action}`, 'POST']),
      ['/api/status/mine', 'DELETE'], ['/api/status/blocks', 'DELETE'],
    ],
  },
  {
    name: 'plans', root: '/api/plans', createPath: '/api/plans', createBody: planBody, handle: handlePlansRequest,
    routes: [
      ['/api/plans', 'GET'], ['/api/plans', 'POST'], [`/api/plans/${ID}`, 'DELETE'],
      [`/api/plans/${ID}/report`, 'POST'], [`/api/plans/${ID}/block`, 'POST'],
    ],
  },
];
function request(path, { user = A, method = 'GET', body = {}, raw, headers = {} } = {}) {
  const hasBody = !['GET', 'HEAD'].includes(method);
  return new Request(ORIGIN + path, {
    method,
    headers: {
      ...(user === null ? {} : { 'oai-authenticated-user-id': user }),
      ...(hasBody ? { origin: ORIGIN, 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(hasBody ? { body: raw ?? JSON.stringify(body) } : {}),
  });
}
async function call(api, db, path = api.root, options = {}, now = T) {
  const response = await api.handle(request(path, options), db, now);
  return { status: response.status, data: await response.json(), headers: response.headers };
}
function assertPrivateResponse(result) {
  assert.equal(result.headers.get('cache-control'), 'no-store, private, max-age=0');
  assert.equal(result.headers.get('vary'), 'oai-authenticated-user-id');
  assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(result.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(result.headers.get('access-control-allow-origin'), null);
  for (const value of [A, B, C, 'person@example.test', 'Internal Account Name']) {
    assert.ok(!JSON.stringify(result.data).includes(value), value);
  }
}
function inaccessibleStorage() {
  let touches = 0;
  return {
    db: new Proxy({}, { get() { touches++; throw new Error('Storage must not be inspected'); } }),
    assertUntouched() { assert.equal(touches, 0, 'rejected request must not inspect or access storage'); },
  };
}
function database(t) {
  const db = new SQLiteD1();
  db.sqlite.exec(readFileSync(new URL('../../drizzle/0003_busy_spencer_smythe.sql', import.meta.url), 'utf8'));
  t.after(() => db.close());
  return db;
}

for (const api of endpoints) {
  test(`${api.name}: every anonymous or invalid-identity route is 401 with zero storage/body access`, async () => {
    const storage = inaccessibleStorage();
    for (const user of [null, '', 'bad user', 'a'.repeat(513), `${A}, ${B}`]) {
      for (const [path, method] of api.routes) {
        const req = request(path, {
          user, method,
          headers: {
            'oai-authenticated-user-email': 'person@example.test',
            'oai-authenticated-user-full-name': 'Internal Account Name',
            'x-user-id': A, authorization: 'Bearer not-an-identity', cookie: `userId=${A}`,
          },
          body: { authorId: A, viewerId: A, ...api.createBody },
        });
        let bodyReads = 0;
        Object.defineProperty(req, 'body', { get() { bodyReads++; throw new Error('Anonymous body must not be read'); } });
        const response = await api.handle(req, storage.db, T);
        const result = { status: response.status, data: await response.json(), headers: response.headers };
        assert.equal(result.status, 401, `${method} ${path} (${user})`);
        assert.deepEqual(Object.keys(result.data).sort(), ['code', 'error']);
        assert.equal(result.data.code, 'sign_in_required');
        assertPrivateResponse(result);
        assert.equal(bodyReads, 0);
      }
    }
    storage.assertUntouched();
    for (const db of [null, {}, { prepare: true, batch: true }]) {
      const result = await call(api, db, api.root, { user: null });
      assert.equal(result.status, 401, 'database availability must not be disclosed to anonymous callers');
    }
  });

  test(`${api.name}: invalid routes, methods, queries, CSRF and JSON envelopes never touch storage`, async () => {
    const storage = inaccessibleStorage();
    const cases = [
      [api.root + '?lat=37', {}, 400],
      [api.root + '/unknown', {}, 404],
      [api.root + '/unknown', { method: 'POST' }, 404],
      [api.root, { method: 'OPTIONS' }, 405],
      [api.root, { method: 'HEAD' }, 405],
      [api.root, { method: 'PATCH' }, 405],
      [api.routes[2][0], {}, 405],
      [api.routes[2][0], { method: 'POST' }, 405],
      [api.createPath, { method: 'POST', headers: { origin: '' } }, 403],
      [api.createPath, { method: 'POST', headers: { origin: 'null' } }, 403],
      [api.createPath, { method: 'POST', headers: { origin: 'https://other.example' } }, 403],
      [api.createPath, { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } }, 403],
      [api.routes[2][0], { method: 'DELETE', headers: { origin: 'https://other.example' } }, 403],
      [api.createPath, { method: 'POST', headers: { 'content-type': 'text/plain' } }, 415],
      [api.createPath, { method: 'POST', headers: { 'content-length': '2049' } }, 413],
      [api.createPath, { method: 'POST', raw: 'x'.repeat(2049) }, 413],
      [api.createPath, { method: 'POST', raw: '{"note":"' + '가'.repeat(700) + '"}' }, 413],
      [api.createPath, { method: 'POST', raw: '{' }, 400],
    ];
    for (const [path, options, status] of cases) {
      const result = await call(api, storage.db, path, options);
      assert.equal(result.status, status, `${options.method || 'GET'} ${path} ${JSON.stringify(options.headers)}`);
      assertPrivateResponse(result);
    }
    storage.assertUntouched();
  });

  test(`${api.name}: storage failures remain errors and every success/error response is private`, async t => {
    for (const db of [null, {}, { batch: true, prepare: true }]) {
      const result = await call(api, db);
      assert.equal(result.status, 503);
      assert.equal(result.data.code, 'storage_unavailable');
      assertPrivateResponse(result);
    }
    const broken = {
      prepare() { throw new Error(`SELECT internal_author = '${A}'`); },
      async batch() { throw new Error('private-storage-failure'); },
    };
    const failure = await call(api, broken);
    assert.equal(failure.status, 503);
    assert.equal(failure.data.code, 'storage_error');
    assertPrivateResponse(failure);
    assert.ok(!JSON.stringify(failure.data).includes('SELECT'));
    const db = database(t);
    const created = await call(api, db, api.createPath, { method: 'POST', body: api.createBody });
    assert.equal(created.status, 201);
    assertPrivateResponse(created);
    assertPrivateResponse(await call(api, db));
    const invalid = await call(api, db, api.createPath, { method: 'POST', body: { ...api.createBody, authorId: B } });
    assert.equal(invalid.status, 400);
    assertPrivateResponse(invalid);
    const limited = await call(api, db, api.createPath, { method: 'POST', body: { ...api.createBody, ...(api.name === 'plans' ? { minutes: 30 } : {}) } });
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '300');
    assertPrivateResponse(limited);
  });
}

test('public-site memo feed keeps legacy private records owner-only with exact output allowlists', async t => {
  const db = database(t), api = endpoints[0];
  const privateId = crypto.randomUUID(), sharedId = crypto.randomUUID();
  const insert = db.sqlite.prepare('INSERT INTO status_notes(id,author_id,area_id,status,note,created_at,expires_at,visibility,building_id) VALUES (?,?,?,?,?,?,?,?,?)');
  insert.run(privateId, A, 'station', 'rest', 'Private legacy marker', T, T + DAY, 'private', '290198546');
  insert.run(sharedId, A, 'station', 'rest', 'Shared marker', T, T + DAY, 'site', null);
  const snapshot = db.rows('SELECT * FROM status_notes ORDER BY id');
  for (const user of [A, B, C]) {
    const feed = await call(api, db, api.root, { user });
    assertPrivateResponse(feed);
    assert.equal(feed.data.ownActiveNoteCount, user === A ? 2 : 0);
    assert.deepEqual(new Set(feed.data.notes.map(n => n.id)), new Set(user === A ? [privateId, sharedId] : [sharedId]));
    for (const note of feed.data.notes) {
      assert.deepEqual(Object.keys(note).sort(), ['id', 'visibility', 'areaId', 'buildingId', 'buildingName', 'status', 'note', 'createdAt', 'expiresAt', 'own', 'myReaction', 'reactions'].sort());
      assert.equal(note.own, user === A);
    }
    if (user !== A) {
      assert.ok(!JSON.stringify(feed.data).includes('Private legacy marker'));
      assert.ok(!JSON.stringify(feed.data).includes('290198546'));
      for (const [method, action, body] of [
        ['DELETE', '', {}], ['POST', '/reaction', { reaction: 'wave' }],
        ['POST', '/report', { reason: 'privacy' }], ['POST', '/block', {}],
        ['POST', '/move', { buildingId: '290198546', buildingShare: true, stopped: true }],
        ['POST', '/detach', { stopped: true }],
      ]) {
        const result = await call(api, db, `/api/status/notes/${privateId}${action}`, { user, method, body });
        assert.equal(result.status, 404, `${user} ${action}`);
        assertPrivateResponse(result);
      }
    }
  }
  for (const table of ['status_reports', 'status_reactions', 'status_blocks']) assert.equal(db.rows(`SELECT * FROM ${table}`).length, 0);
  assert.deepEqual(db.rows('SELECT * FROM status_notes ORDER BY id'), snapshot, 'requests must not migrate or promote existing records');
});

test('shared plan responses expose only allowlisted fields and preserve existing memo/block semantics', async t => {
  const db = database(t), memoApi = endpoints[0], planApi = endpoints[1];
  const created = await call(planApi, db, planApi.createPath, { method: 'POST', body: planBody });
  assert.equal(created.status, 201);
  const plan = created.data.plan;
  const note = (await call(memoApi, db, memoApi.createPath, { method: 'POST', body: noteBody })).data.note;
  for (const user of [A, B, C]) {
    const feed = await call(planApi, db, planApi.root, { user });
    assertPrivateResponse(feed);
    assert.deepEqual(Object.keys(feed.data.plans[0]).sort(), ['id', 'cafeId', 'startsAt', 'minutes', 'endsAt', 'createdAt', 'expiresAt', 'own'].sort());
    assert.equal(feed.data.plans[0].own, user === A);
  }
  const foreignDelete = await call(planApi, db, `/api/plans/${plan.id}`, { user: B, method: 'DELETE' });
  assert.equal(foreignDelete.status, 404);
  const report = await call(planApi, db, `/api/plans/${plan.id}/report`, { user: B, method: 'POST', body: { reason: 'privacy' } });
  assert.equal(report.status, 200);
  assert.equal((await call(planApi, db, planApi.root, { user: B })).data.plans.length, 0);
  assert.equal((await call(planApi, db, planApi.root, { user: C })).data.plans.length, 1);
  assert.equal((await call(memoApi, db, memoApi.root, { user: B })).data.notes.length, 1, 'plan report must not hide unrelated memo');
  const block = await call(memoApi, db, `/api/status/notes/${note.id}/block`, { user: C, method: 'POST' });
  assert.equal(block.status, 200);
  assertPrivateResponse(block);
  assert.equal((await call(planApi, db, planApi.root, { user: C })).data.plans.length, 0, 'memo author block also hides schedules');
  assert.equal((await call(memoApi, db, memoApi.root, { user: C })).data.notes.length, 0);
  const unblock = await call(memoApi, db, '/api/status/blocks', { user: C, method: 'DELETE' });
  assert.equal(unblock.status, 200);
  assert.equal((await call(planApi, db, planApi.root, { user: C })).data.plans.length, 1);
  assert.equal((await call(planApi, db, planApi.root, { user: B })).data.plans.length, 0, 'unblock must not clear someone else’s report');
  assert.equal(db.rows('SELECT created_at FROM shared_plans')[0].created_at, plan.createdAt);
  assert.equal(db.rows('SELECT visibility FROM status_notes')[0].visibility, 'site');
});

test('anonymous schedule requests never perform expiry cleanup; next authenticated request removes expired records', async t => {
  const db = database(t), api = endpoints[1];
  const created = await call(api, db, api.createPath, { method: 'POST', body: planBody });
  const plan = created.data.plan;
  assert.equal(plan.expiresAt, T + 7 * DAY);
  await call(api, db, `/api/plans/${plan.id}/report`, { user: B, method: 'POST', body: { reason: 'spam' } });
  const tables = ['shared_plans', 'shared_plan_reports', 'shared_plan_rates'];
  const before = Object.fromEntries(tables.map(table => [table, db.rows(`SELECT * FROM ${table}`)]));
  const anonymous = await call(api, db, api.root, { user: null }, plan.expiresAt);
  assert.equal(anonymous.status, 401);
  for (const table of tables) assert.deepEqual(db.rows(`SELECT * FROM ${table}`), before[table]);
  assert.equal((await call(api, db, api.root, { user: C }, plan.expiresAt)).data.plans.length, 0);
  for (const table of tables) assert.equal(db.rows(`SELECT * FROM ${table}`).length, 0);
});
