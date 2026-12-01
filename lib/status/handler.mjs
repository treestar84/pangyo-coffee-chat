import { getBuilding } from './building-catalog.mjs';
import {
  ApiError, fail, exactObject, validateNewNote, validateReaction, validateReport, validateMove,
  MAX_BODY_BYTES, MAX_ACTIVE_NOTES, FILTER_NOTICE, RETENTION_NOTICE,
} from './core.mjs';

const FIVE_MINUTES = 5 * 60_000;
const DAY = 24 * 60 * 60_000;
const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store, private, max-age=0',
  'x-content-type-options': 'nosniff',
  'vary': 'oai-authenticated-user-id',
};
const respond = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...headers } });
const statement = (db, sql, ...args) => db.prepare(sql).bind(...args);
const gate = 'EXISTS (SELECT 1 FROM status_rate_events WHERE id = ?)';
const visible = `(n.visibility = 'site' OR n.author_id = ?) AND n.expires_at > ?
  AND NOT EXISTS (SELECT 1 FROM status_blocks b WHERE b.viewer_id = ? AND b.blocked_id = n.author_id AND b.expires_at > ?)
  AND NOT EXISTS (SELECT 1 FROM status_reports p WHERE p.viewer_id = ? AND p.note_id = n.id)`;

async function purge(db, now) {
  // Opportunistic cleanup only after identity and request checks succeed.
  // Expiry is ALSO enforced independently on reads and target mutations.
  // Explicit child cleanup is retained even though the schema has cascade FKs.
  await db.batch([
    statement(db, 'DELETE FROM status_reactions WHERE note_id IN (SELECT id FROM status_notes WHERE expires_at <= ?)', now),
    statement(db, 'DELETE FROM status_reports WHERE note_id IN (SELECT id FROM status_notes WHERE expires_at <= ?)', now),
    statement(db, 'DELETE FROM status_notes WHERE expires_at <= ?', now),
    statement(db, 'DELETE FROM status_blocks WHERE expires_at <= ?', now),
    statement(db, 'DELETE FROM status_rate_events WHERE created_at <= ?', now - FIVE_MINUTES),
  ]);
}

async function readBody(request) {
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?\s*$/i.test(contentType)) fail(415, 'json_required', 'JSON 요청이 필요합니다.');
  const size = request.headers.get('content-length');
  if (size && (!/^\d+$/.test(size) || Number(size) > MAX_BODY_BYTES)) fail(413, 'body_too_large', '요청이 너무 큽니다.');
  const reader = request.body?.getReader();
  if (!reader) fail(400, 'invalid_json', 'JSON 객체를 보내 주세요.');
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        fail(413, 'body_too_large', '요청이 너무 큽니다.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail(400, 'invalid_json', '올바른 JSON 객체를 보내 주세요.'); }
}

function rateStatement(db, viewer, token, now, isPost) {
  // Each batch is transactional in D1. A new token only exists if both sliding
  // window checks pass; all subsequent writes are gated by that same token.
  return statement(db, `INSERT INTO status_rate_events (id, viewer_id, kind, created_at)
    SELECT ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM status_rate_events WHERE viewer_id = ? AND created_at > ?) < 30
    AND (? = 0 OR NOT EXISTS (SELECT 1 FROM status_rate_events WHERE viewer_id = ? AND kind = 'post' AND created_at > ?))`,
    token, viewer, isPost ? 'post' : 'mutation', now, viewer, now - FIVE_MINUTES, isPost ? 1 : 0, viewer, now - 30_000);
}

async function mutate(db, viewer, now, isPost, build) {
  const token = crypto.randomUUID();
  const operations = build(token);
  const results = await db.batch([
    rateStatement(db, viewer, token, now, isPost),
    ...operations,
    statement(db, 'SELECT COUNT(*) AS accepted FROM status_rate_events WHERE id = ?', token),
  ]);
  if (Number(results.at(-1)?.results?.[0]?.accepted) !== 1) fail(429, 'rate_limited', '잠시 쉬었다가 다시 시도해 주세요. 게시물은 30초에 한 번, 전체 변경은 5분에 30번까지 가능합니다.');
  return results.slice(1, -1);
}

async function getStatus(db, viewer, now) {
  const [notesResult, blocksResult, ownCountResult] = await db.batch([
    statement(db, `SELECT n.id, n.visibility, n.area_id AS areaId, n.building_id AS buildingId, n.status, n.note,
      n.created_at AS createdAt, n.expires_at AS expiresAt,
      CASE WHEN n.author_id = ? THEN 1 ELSE 0 END AS own,
      (SELECT reaction FROM status_reactions r WHERE r.note_id = n.id AND r.viewer_id = ?) AS myReaction,
      (SELECT COUNT(*) FROM status_reactions r WHERE r.note_id = n.id AND r.reaction = 'wave') AS wave,
      (SELECT COUNT(*) FROM status_reactions r WHERE r.note_id = n.id AND r.reaction = 'leaf') AS leaf,
      (SELECT COUNT(*) FROM status_reactions r WHERE r.note_id = n.id AND r.reaction = 'coffee') AS coffee
      FROM status_notes n WHERE ${visible}
      ORDER BY own DESC, n.created_at DESC, n.id ASC LIMIT 200`, viewer, viewer, viewer, now, viewer, now, viewer),
    statement(db, 'SELECT COUNT(*) AS count FROM status_blocks WHERE viewer_id = ? AND expires_at > ?', viewer, now),
    statement(db, 'SELECT COUNT(*) AS count FROM status_notes WHERE author_id = ? AND expires_at > ?', viewer, now),
  ]);
  // Reserve feed slots for every active own memo so individual deletion stays available.
  // Then preserve the display’s chronological order for the selected records.
  const notes = (notesResult.results || []).sort((a, b) => Number(b.createdAt) - Number(a.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map(row => ({
    id: row.id, visibility: row.visibility, areaId: row.areaId, buildingId: row.buildingId ?? null, buildingName: getBuilding(row.buildingId)?.name ?? null, status: row.status, note: row.note,
    createdAt: Number(row.createdAt), expiresAt: Number(row.expiresAt), own: Boolean(row.own),
    myReaction: row.myReaction ?? null,
    reactions: { wave: Number(row.wave), leaf: Number(row.leaf), coffee: Number(row.coffee) },
  }));
  return respond({ notes, blockedCount: Number(blocksResult.results?.[0]?.count || 0), serverTime: now, activeNoteLimit: MAX_ACTIVE_NOTES, ownActiveNoteCount: Number(ownCountResult.results?.[0]?.count || 0), filterNotice: FILTER_NOTICE, retentionNotice: RETENTION_NOTICE });
}

/**
 * Runs behind Sites' trusted identity-injecting proxy only. Do not expose a
 * bypass origin where clients can supply oai-authenticated-user-id themselves.
 * db is the raw D1 binding, NOT the Drizzle wrapper. now is milliseconds.
 * No request body, identity, or location is logged.
 */
export async function handleStatusRequest(request, db, now = Date.now()) {
  try {
    // Authenticate before even inspecting storage. Public visitors must not
    // read records, trigger cleanup, or learn whether the database is healthy.
    const viewer = request.headers.get('oai-authenticated-user-id');
    if (!viewer || viewer.length > 512 || /[\s\p{Cc}\p{Cf}]/u.test(viewer)) fail(401, 'sign_in_required', 'ChatGPT 로그인이 필요합니다.');
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '');
    const method = request.method.toUpperCase();
    if (url.search) fail(400, 'unexpected_query', 'URL에 위치나 다른 정보를 넣지 마세요.');
    if (!['GET', 'POST', 'DELETE'].includes(method)) fail(405, 'method_not_allowed', '지원하지 않는 요청입니다.');
    const match = /^\/api\/status\/notes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/(reaction|report|block|move|detach))?$/.exec(path);
    const allowedMethod = path === '/api/status' ? 'GET'
      : path === '/api/status/notes' ? 'POST'
      : ['/api/status/blocks', '/api/status/mine'].includes(path) ? 'DELETE'
      : match ? (match[2] ? 'POST' : 'DELETE') : null;
    if (!allowedMethod) fail(404, 'not_found', '요청한 항목을 찾을 수 없습니다.');
    if (method !== allowedMethod) fail(405, 'method_not_allowed', '지원하지 않는 요청입니다.');
    let body;
    if (method !== 'GET') {
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') fail(403, 'same_origin_required', '이 사이트 안에서만 변경할 수 있습니다.');
      body = await readBody(request);
    }
    if (!db || typeof db.batch !== 'function' || typeof db.prepare !== 'function') fail(503, 'storage_unavailable', '공유 저장소를 사용할 수 없습니다.');
    if (!Number.isSafeInteger(now) || now < 0) fail(500, 'invalid_clock', '요청을 처리할 수 없습니다.');
    await purge(db, now);
    if (method === 'GET') return await getStatus(db, viewer, now);

    if (method === 'POST' && path === '/api/status/notes') {
      const note = validateNewNote(body);
      const id = crypto.randomUUID();
      const expiresAt = now + DAY;
      const results = await mutate(db, viewer, now, true, token => [
        // The cap and insert are one statement inside the mutation transaction.
        // An existing note is never replaced, shortened, or silently deleted.
        statement(db, `INSERT INTO status_notes (id,author_id,area_id,status,note,created_at,expires_at,building_id,visibility)
          SELECT ?,?,?,?,?,?,?,?,'site' WHERE ${gate}
          AND (SELECT COUNT(*) FROM status_notes WHERE author_id = ? AND expires_at > ?) < ?`,
          id, viewer, note.areaId, note.status, note.note, now, expiresAt, note.buildingId, token, viewer, now, MAX_ACTIVE_NOTES),
        // A cap rejection consumes one mutation attempt, but does not start a
        // new-post cooldown: the viewer can delete a note and try again.
        statement(db, `UPDATE status_rate_events SET kind = 'mutation' WHERE id = ?
          AND NOT EXISTS (SELECT 1 FROM status_notes WHERE id = ?)`, token, id),
      ]);
      if (!results[0]?.meta?.changes) fail(409, 'active_note_limit', `메모는 동시에 ${MAX_ACTIVE_NOTES}개까지 남길 수 있어요. 기존 메모를 지우거나 만료된 뒤 다시 남겨 주세요.`);
      return respond({ note: { id, visibility: 'site', areaId: note.areaId, buildingId: note.buildingId, buildingName: getBuilding(note.buildingId)?.name ?? null, status: note.status, note: note.note, createdAt: now, expiresAt, own: true, myReaction: null, reactions: { wave: 0, leaf: 0, coffee: 0 } } }, 201);
    }

    if (method === 'DELETE' && path === '/api/status/blocks') {
      exactObject(body, []);
      await mutate(db, viewer, now, false, token => [statement(db, `DELETE FROM status_blocks WHERE viewer_id = ? AND ${gate}`, viewer, token)]);
      return respond({ ok: true, blockedCount: 0 });
    }
    if (method === 'DELETE' && path === '/api/status/mine') {
      exactObject(body, []);
      await mutate(db, viewer, now, false, token => [
        statement(db, `DELETE FROM status_reactions WHERE (viewer_id = ? OR note_id IN (SELECT id FROM status_notes WHERE author_id = ?)) AND ${gate}`, viewer, viewer, token),
        statement(db, `DELETE FROM status_reports WHERE (viewer_id = ? OR note_id IN (SELECT id FROM status_notes WHERE author_id = ?)) AND ${gate}`, viewer, viewer, token),
        statement(db, `DELETE FROM status_notes WHERE author_id = ? AND ${gate}`, viewer, token),
        statement(db, `DELETE FROM status_blocks WHERE viewer_id = ? AND ${gate}`, viewer, token),
      ]);
      return respond({ ok: true });
    }

    const [, id, action] = match;
    if (method === 'DELETE' && !action) {
      exactObject(body, []);
      const results = await mutate(db, viewer, now, false, token => [
        statement(db, `DELETE FROM status_notes WHERE id = ? AND author_id = ? AND expires_at > ? AND ${gate}`, id, viewer, now, token),
      ]);
      if (!results[0]?.meta?.changes) fail(404, 'not_found', '내 게시물을 찾을 수 없습니다.');
      return respond({ ok: true });
    }
    if (method !== 'POST' || !action) fail(405, 'method_not_allowed', '지원하지 않는 요청입니다.');
    if (action === 'move' || action === 'detach') {
      let buildingId = null;
      if (action === 'move') buildingId = validateMove(body);
      else {
        exactObject(body, ['stopped'], ['stopped']);
        if (body.stopped !== true) fail(400, 'stop_required', '안전한 곳에 멈춘 뒤 연결을 해제해 주세요.');
      }
      const results = await mutate(db, viewer, now, false, token => [
        // Move only the anchor. Creation/expiry and moderation children survive.
        statement(db, `UPDATE status_notes SET building_id = ?
          WHERE id = ? AND author_id = ? AND expires_at > ? AND ${gate}`, buildingId, id, viewer, now, token),
      ]);
      if (!results[0]?.meta?.changes) fail(404, 'not_found', '옮길 수 있는 내 메모를 찾을 수 없습니다.');
      return respond({ ok: true, buildingId, buildingName: getBuilding(buildingId)?.name ?? null });
    }
    if (action === 'reaction') {
      const reaction = validateReaction(body);
      const results = await mutate(db, viewer, now, false, token => [
        reaction === null
          ? statement(db, `DELETE FROM status_reactions WHERE note_id = ? AND viewer_id = ? AND EXISTS (SELECT 1 FROM status_notes n WHERE n.id = ? AND ${visible}) AND ${gate}`, id, viewer, id, viewer, now, viewer, now, viewer, token)
          : statement(db, `INSERT INTO status_reactions (note_id,viewer_id,reaction,created_at)
              SELECT n.id, ?, ?, ? FROM status_notes n WHERE n.id = ? AND ${visible} AND ${gate}
              ON CONFLICT(note_id,viewer_id) DO UPDATE SET reaction = excluded.reaction, created_at = excluded.created_at`,
              viewer, reaction, now, id, viewer, now, viewer, now, viewer, token),
        statement(db, `SELECT n.id FROM status_notes n WHERE n.id = ? AND ${visible}`, id, viewer, now, viewer, now, viewer),
      ]);
      if (!results[1]?.results?.length) fail(404, 'not_found', '이 게시물에 반응할 수 없습니다.');
      return respond({ ok: true, myReaction: reaction });
    }
    if (action === 'report') {
      const reason = validateReport(body);
      const results = await mutate(db, viewer, now, false, token => [
        statement(db, `INSERT INTO status_reports (note_id,viewer_id,reason,created_at)
          SELECT id, ?, ?, ? FROM status_notes WHERE id = ? AND author_id <> ? AND visibility = 'site' AND expires_at > ? AND ${gate}
          ON CONFLICT(note_id,viewer_id) DO UPDATE SET reason = excluded.reason, created_at = excluded.created_at`,
          viewer, reason, now, id, viewer, now, token),
      ]);
      if (!results[0]?.meta?.changes) fail(404, 'not_found', '신고할 게시물을 찾을 수 없습니다.');
      return respond({ ok: true, hidden: true, notice: '신고를 기록하고 내 화면에서 숨겼습니다. 사람의 검토나 긴급 대응을 약속하지 않습니다.' });
    }
    exactObject(body, []);
    const results = await mutate(db, viewer, now, false, token => [
      statement(db, `INSERT INTO status_blocks (viewer_id,blocked_id,created_at,expires_at)
        SELECT ?, author_id, ?, ? FROM status_notes WHERE id = ? AND author_id <> ? AND visibility = 'site' AND expires_at > ? AND ${gate}
        ON CONFLICT(viewer_id,blocked_id) DO UPDATE SET created_at = excluded.created_at, expires_at = excluded.expires_at`,
        viewer, now, now + DAY, id, viewer, now, token),
    ]);
    if (!results[0]?.meta?.changes) fail(404, 'not_found', '차단할 게시물을 찾을 수 없습니다.');
    return respond({ ok: true, hidden: true, expiresAt: now + DAY });
  } catch (error) {
    if (error instanceof ApiError) return respond({ error: error.message, code: error.code }, error.status, error.status === 429 ? { 'retry-after': '300' } : {});
    // Do not serialize/log SQL errors; they may contain internal identifiers.
    return respond({ error: '변경 내용을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', code: 'storage_error' }, 503);
  }
}
