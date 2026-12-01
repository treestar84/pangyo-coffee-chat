import { ApiError, fail, exactObject, validateReport } from '../status/core.mjs';
import { validatePlan, MAX_ACTIVE_PLANS } from './core.mjs';
import { readBody } from './body.mjs';
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store, private, max-age=0','x-content-type-options':'nosniff','vary':'oai-authenticated-user-id'};
const reply=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
const q=(db,sql,...args)=>db.prepare(sql).bind(...args);
const gate='EXISTS (SELECT 1 FROM shared_plan_rates WHERE id=?)';
const visible=`min(p.ends_at,p.created_at+604800000) > ? AND NOT EXISTS (SELECT 1 FROM shared_plan_reports r WHERE r.plan_id=p.id AND r.viewer_id=?) AND NOT EXISTS (SELECT 1 FROM status_blocks b WHERE b.viewer_id=? AND b.blocked_id=p.author_id AND b.expires_at>?)`;
const columns='p.id,p.cafe_id AS cafeId,p.starts_at AS startsAt,p.minutes,p.ends_at AS endsAt,p.created_at AS createdAt,min(p.ends_at,p.created_at+604800000) AS expiresAt';
// Explicit response allowlist: internal fields must never become API output.
const clean=r=>({id:r.id,cafeId:r.cafeId,startsAt:Number(r.startsAt),minutes:Number(r.minutes),endsAt:Number(r.endsAt),createdAt:Number(r.createdAt),expiresAt:Number(r.expiresAt),own:Boolean(r.own)});
async function mutate(db,viewer,now,build) {
  const token=crypto.randomUUID();
  const results=await db.batch([
    q(db,`INSERT INTO shared_plan_rates (id,viewer_id,kind,created_at) SELECT ?,?,'mutation',? WHERE (SELECT COUNT(*) FROM shared_plan_rates WHERE viewer_id=? AND created_at>?)<30`,token,viewer,now,viewer,now-300000),
    ...build(token),
    q(db,'SELECT id FROM shared_plan_rates WHERE id=?',token),
  ]);
  if(!results.at(-1)?.results?.length) fail(429,'rate_limited','일정 변경은 5분에 30번까지 가능합니다. 잠시 후 다시 시도해 주세요.');
  return results.slice(1,-1);
}
// Trusted Sites identity headers only. Never expose an unauthenticated bypass origin.
export async function handlePlansRequest(request,db,now=Date.now()) {
  try {
    const viewer=request.headers.get('oai-authenticated-user-id');
    if(!viewer || viewer.length>512 || /[\s\p{Cc}\p{Cf}]/u.test(viewer)) fail(401,'sign_in_required','ChatGPT 로그인이 필요합니다.');
    const url=new URL(request.url),path=url.pathname.replace(/\/$/,''),method=request.method.toUpperCase();
    if(url.search) fail(400,'unexpected_query','추가 URL 정보는 보낼 수 없습니다.');
    if(!['GET','POST','DELETE'].includes(method)) fail(405,'method_not_allowed','지원하지 않는 요청입니다.');
    const match=/^\/api\/plans\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/(report|block))?$/.exec(path);
    const allowedMethods=path==='/api/plans'?['GET','POST']:match?[match[2]?'POST':'DELETE']:null;
    if(!allowedMethods) fail(404,'not_found','일정을 찾을 수 없습니다.');
    if(!allowedMethods.includes(method)) fail(405,'method_not_allowed','지원하지 않는 요청입니다.');
    let body;
    if(method!=='GET') {
      if(request.headers.get('origin')!==url.origin || request.headers.get('sec-fetch-site')==='cross-site') fail(403,'same_origin_required','이 사이트 안에서만 변경할 수 있습니다.');
      body=await readBody(request);
    }
    if(!db || typeof db.batch!=='function' || typeof db.prepare!=='function') fail(503,'storage_unavailable','공유 저장소를 사용할 수 없습니다.');
    if(!Number.isSafeInteger(now)||now<0) fail(500,'invalid_clock','요청을 처리할 수 없습니다.');
    // Failed identity, route, CSRF or JSON-envelope checks never touch storage.
    await db.batch([
      q(db,'DELETE FROM shared_plan_reports WHERE plan_id IN (SELECT id FROM shared_plans WHERE min(ends_at,created_at+604800000)<=?)',now),
      q(db,'DELETE FROM shared_plans WHERE min(ends_at,created_at+604800000)<=?',now),
      q(db,'DELETE FROM shared_plan_rates WHERE created_at<=?',now-300000),
    ]);
    if(method==='GET' && path==='/api/plans') {
      const rows=await db.batch([
        q(db,`SELECT ${columns},CASE WHEN p.author_id=? THEN 1 ELSE 0 END AS own FROM shared_plans p WHERE ${visible} ORDER BY own DESC,p.starts_at,p.id LIMIT 200`,viewer,now,viewer,viewer,now),
        q(db,'SELECT COUNT(*) AS count FROM shared_plans WHERE author_id=? AND min(ends_at,created_at+604800000)>?',viewer,now),
        q(db,`SELECT COUNT(*) AS count FROM shared_plans p WHERE ${visible}`,now,viewer,viewer,now),
      ]);
      return reply({plans:rows[0].results.map(clean),serverTime:now,feedLimit:200,hasMore:Number(rows[2].results[0].count)>200,activePlanLimit:MAX_ACTIVE_PLANS,ownActivePlanCount:Number(rows[1].results[0].count)});
    }
    if(method==='POST' && path==='/api/plans') {
      const p=validatePlan(body,now),id=crypto.randomUUID();
      const same='author_id=? AND cafe_id=? AND starts_at=? AND minutes=?';
      const key=[viewer,p.cafeId,p.startsAt,p.minutes];
      const r=await mutate(db,viewer,now,token=>[
        q(db,`INSERT INTO shared_plans(id,author_id,cafe_id,starts_at,minutes,ends_at,created_at) SELECT ?,?,?,?,?,?,? WHERE ${gate} AND (SELECT COUNT(*) FROM shared_plans WHERE author_id=? AND min(ends_at,created_at+604800000)>?)<5 AND NOT EXISTS (SELECT 1 FROM shared_plan_rates WHERE viewer_id=? AND kind='post' AND created_at>?) ON CONFLICT(author_id,cafe_id,starts_at,minutes) DO NOTHING`,id,...key,p.endsAt,now,token,viewer,now,viewer,now-30000),
        q(db,`UPDATE shared_plan_rates SET kind='post' WHERE id=? AND EXISTS (SELECT 1 FROM shared_plans WHERE id=?)`,token,id),
        q(db,`SELECT ${columns},1 AS own FROM shared_plans p WHERE ${same} AND min(p.ends_at,p.created_at+604800000)>?`,...key,now),
        q(db,`SELECT COUNT(*) AS count FROM shared_plans WHERE author_id=? AND min(ends_at,created_at+604800000)>?`,viewer,now),
      ]);
      // Duplicate key lookup is inside the same transaction: identical retry returns its existing record, even during cooldown/at cap.
      const row=r[2]?.results?.[0];
      if(row) return reply({plan:clean(row),serverTime:now},row.id===id?201:200);
      if(Number(r[3]?.results?.[0]?.count)>=5) fail(409,'active_plan_limit','공유 일정은 동시에 5개까지 가능해요. 기존 일정을 삭제하거나 종료 후 다시 공유해 주세요.');
      fail(429,'rate_limited','새 일정은 30초에 한 번 공유할 수 있어요.');
    }
    const [,id,action]=match;
    if(method==='DELETE'&&!action) {
      exactObject(body,[]);
      const r=await mutate(db,viewer,now,token=>[q(db,`DELETE FROM shared_plans WHERE id=? AND author_id=? AND min(ends_at,created_at+604800000)>? AND ${gate}`,id,viewer,now,token)]);
      if(!r[0].meta.changes) fail(404,'not_found','내 일정을 찾을 수 없습니다.');
      return reply({ok:true,serverTime:now});
    }
    if(method==='POST'&&action==='block') {
      exactObject(body,[]);
      const expiresAt=now+86400000;
      const r=await mutate(db,viewer,now,token=>[q(db,`INSERT INTO status_blocks(viewer_id,blocked_id,created_at,expires_at) SELECT ?,author_id,?,? FROM shared_plans WHERE id=? AND author_id<>? AND min(ends_at,created_at+604800000)>? AND ${gate} ON CONFLICT(viewer_id,blocked_id) DO UPDATE SET created_at=excluded.created_at,expires_at=excluded.expires_at`,viewer,now,expiresAt,id,viewer,now,token)]);
      if(!r[0].meta.changes) fail(404,'not_found','숨길 일정을 찾을 수 없습니다.');
      return reply({ok:true,hidden:true,expiresAt,serverTime:now});
    }
    if(method==='POST'&&action==='report') {
      const reason=validateReport(body);
      const r=await mutate(db,viewer,now,token=>[q(db,`INSERT INTO shared_plan_reports(plan_id,viewer_id,reason,created_at) SELECT id,?,?,? FROM shared_plans WHERE id=? AND author_id<>? AND min(ends_at,created_at+604800000)>? AND ${gate} ON CONFLICT(plan_id,viewer_id) DO UPDATE SET reason=excluded.reason,created_at=excluded.created_at`,viewer,reason,now,id,viewer,now,token)]);
      if(!r[0].meta.changes) fail(404,'not_found','신고할 일정을 찾을 수 없습니다.');
      return reply({ok:true,hidden:true,serverTime:now,notice:'신고를 기록하고 내 화면에서 숨겼습니다. 사람의 검토나 긴급 대응을 약속하지 않습니다.'});
    }
    fail(405,'method_not_allowed','지원하지 않는 요청입니다.');
  } catch(error) {
    if(error instanceof ApiError) return reply({error:error.message,code:error.code},error.status,error.status===429?{'retry-after':'300'}:{});
    return reply({error:'공유 일정 처리 결과를 확인하지 못했습니다. 목록을 확인한 뒤 다시 시도해 주세요.',code:'storage_error'},503);
  }
}
