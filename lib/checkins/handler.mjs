import { ApiError, fail, exactObject, validateReport } from '../status/core.mjs';
import { readBody } from '../plans/body.mjs';
import { CHECKIN_TTL, RECEIPT_TTL, BLOCK_TTL, PROFILE_TTL, UUID, KEYWORD_OPTIONS, validateCreate, validateDeleteProfile, fresh, fingerprint } from './core.mjs';
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store, private, max-age=0','x-content-type-options':'nosniff','vary':'oai-authenticated-user-id','referrer-policy':'no-referrer'};
const response=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
const q=(db,sql,...args)=>db.prepare(sql).bind(...args);
const first=r=>r?.results?.[0];
const receiptGate='EXISTS (SELECT 1 FROM cafe_checkin_receipts WHERE viewer_id=? AND request_id=? AND result_id=?)';
const unblocked=(a,b)=>`NOT EXISTS (SELECT 1 FROM cafe_checkin_blocks b WHERE b.expires_at>? AND ((b.viewer_id=${a} AND b.blocked_id=${b}) OR (b.blocked_id=${a} AND b.viewer_id=${b})))`;
const checkinColumns='c.id,c.cafe_id AS cafeId,c.nickname,c.keywords,c.created_at AS createdAt,c.expires_at AS expiresAt';
const cleanCheckin=r=>({id:r.id,cafeId:r.cafeId,nickname:r.nickname,keywords:JSON.parse(r.keywords),createdAt:Number(r.createdAt),expiresAt:Number(r.expiresAt),own:Boolean(r.own)});
const activeCheckin='EXISTS (SELECT 1 FROM cafe_checkins c WHERE c.id=p.checkin_id AND c.viewer_id=p.recipient_id AND c.expires_at>?)';
const proposalColumns='p.id,p.checkin_id AS checkinId,p.request_id AS requestId,p.cafe_id AS cafeId,p.sender_nickname AS senderNickname,p.recipient_nickname AS recipientNickname,p.text,p.status,p.created_at AS createdAt,p.expires_at AS expiresAt';
function cleanProposal(r,direction) {
  return {id:r.id,checkinId:r.checkinId,cafeId:r.cafeId,nickname:direction==='received'?r.senderNickname:r.recipientNickname,text:r.text,status:r.status,createdAt:Number(r.createdAt),expiresAt:Number(r.expiresAt),direction,...(direction==='sent'?{requestId:r.requestId}:{})};
}
const hiddenProposalStates="'deleted','reported','blocked','withdrawn'";
const mutationGate='EXISTS (SELECT 1 FROM cafe_checkin_receipts WHERE request_id=? AND kind=\'mutation\')';
const limited=()=>fail(429,'rate_limited','이용 한도에 도달했어요. 잠시 뒤 다시 시도해 주세요.');
const gone=()=>fail(404,'not_found','현재 이용할 수 없는 체크인 또는 제안입니다.');
// Non-secret continuity value, never authentication. It is returned only in the caller's private
// envelope. It rotates at UTC midnight, and prevents A's old draft being written as authenticated B.
export async function viewerBinding(viewer,now) { return fingerprint(['cafe-checkins-viewer:v1',viewer,Math.floor(now/86400000)]); }
async function cleanup(db,now) {
  const token=crypto.randomUUID(),gate='EXISTS (SELECT 1 FROM cafe_checkin_maintenance WHERE id=1 AND token=?)';
  await db.batch([
    q(db,"INSERT OR IGNORE INTO cafe_checkin_maintenance(id,next_at,token) VALUES(1,0,'')"),
    q(db,'UPDATE cafe_checkin_maintenance SET next_at=?,token=? WHERE id=1 AND next_at<=?',now+60000,token,now),
    q(db,`DELETE FROM cafe_checkins WHERE viewer_id IN (SELECT viewer_id FROM cafe_checkins WHERE expires_at<=? LIMIT 1000) AND ${gate}`,now,token),
    q(db,`DELETE FROM cafe_checkin_proposals WHERE id IN (SELECT id FROM cafe_checkin_proposals WHERE expires_at<=? LIMIT 1000) AND ${gate}`,now,token),
    q(db,`DELETE FROM cafe_checkin_profiles WHERE viewer_id IN (SELECT viewer_id FROM cafe_checkin_profiles WHERE expires_at<=? LIMIT 1000) AND ${gate}`,now,token),
    q(db,`DELETE FROM cafe_checkin_state WHERE viewer_id IN (SELECT viewer_id FROM cafe_checkin_state WHERE expires_at<=? LIMIT 1000) AND ${gate}`,now,token),
    q(db,`DELETE FROM cafe_checkin_blocks WHERE (viewer_id,blocked_id) IN (SELECT viewer_id,blocked_id FROM cafe_checkin_blocks WHERE expires_at<=? LIMIT 1000) AND ${gate}`,now,token),
    q(db,`DELETE FROM cafe_checkin_receipts WHERE (viewer_id,request_id) IN (SELECT viewer_id,request_id FROM cafe_checkin_receipts WHERE created_at<=? LIMIT 1000) AND ${gate}`,now-RECEIPT_TTL,token),
  ]);
}
async function mutate(db,viewer,now,build,safety=false) {
  const token=crypto.randomUUID();
  const r=await db.batch([
    q(db,`INSERT INTO cafe_checkin_receipts(viewer_id,request_id,kind,result_id,fingerprint,created_at) SELECT ?,?,'mutation',?,'',? WHERE (?=1 OR ((SELECT COUNT(*) FROM cafe_checkin_receipts WHERE viewer_id=? AND kind='mutation' AND created_at>?)<30 AND (SELECT COUNT(*) FROM cafe_checkin_receipts)<50000))`,viewer,token,token,now,Number(safety),viewer,now-300000),
    ...build(token),
    q(db,"SELECT request_id FROM cafe_checkin_receipts WHERE viewer_id=? AND request_id=? AND kind='mutation'",viewer,token),
    ...(safety?[q(db,"DELETE FROM cafe_checkin_receipts WHERE viewer_id=? AND request_id=? AND kind='mutation'",viewer,token)]:[]),
  ]);
  const last=safety?r.length-2:r.length-1;
  if(!first(r[last])) limited();
  return r.slice(1,last);
}
function verifyReceipt(receipt,body,kind,fp,now) {
  if(!receipt) {
    if(!fresh(body,now)) fail(409,'stale_request','오래된 요청은 다시 실행하지 않습니다. 최신 화면에서 새로 선택해 주세요.');
    return false;
  }
  if(receipt.kind!==kind||receipt.fingerprint!==fp) fail(409,'request_conflict','이미 사용된 요청 식별자입니다. 화면을 새로 확인해 주세요.');
  return true;
}
function receiptSelect(db,viewer,requestId) { return q(db,'SELECT kind,result_id AS resultId,fingerprint FROM cafe_checkin_receipts WHERE viewer_id=? AND request_id=?',viewer,requestId); }
// Keep the revision private to the requesting viewer; it contains no keyword or account ID.
const profileActive='FROM cafe_checkin_profiles p LEFT JOIN cafe_checkin_state s ON s.viewer_id=p.viewer_id WHERE p.viewer_id=? AND p.expires_at>?';
const profileRevision='COALESCE(NULLIF(s.profile_request_at,0),p.updated_at)';
async function profileRead(db,viewer,now) {
  const r=await q(db,`SELECT p.keywords,p.expires_at AS expiresAt,${profileRevision} AS revision ${profileActive}`,viewer,now).first();
  return {keywords:r?JSON.parse(r.keywords):[],keywordOptions:KEYWORD_OPTIONS,expiresAt:r?Number(r.expiresAt):null,checkinProfileRevision:r?Number(r.revision):null};
}
async function profileSave(db,viewer,body,now) {
  const id=crypto.randomUUID(),fp=await fingerprint(body),gateArgs=[viewer,body.requestId,id];
  const r=await db.batch([
    q(db,`INSERT INTO cafe_checkin_receipts(viewer_id,request_id,kind,result_id,fingerprint,created_at) SELECT ?,?,'profile',?,?,? WHERE ?=1 AND NOT EXISTS (SELECT 1 FROM cafe_checkin_state WHERE viewer_id=? AND profile_request_at>=?) AND (SELECT COUNT(*) FROM cafe_checkin_receipts WHERE viewer_id=? AND kind='profile' AND created_at>?)<20 AND (SELECT COUNT(*) FROM cafe_checkin_profiles WHERE viewer_id<>?)<5000 AND (SELECT COUNT(*) FROM cafe_checkin_state WHERE viewer_id<>?)<5000 AND (SELECT COUNT(*) FROM cafe_checkin_receipts)<50000 ON CONFLICT(viewer_id,request_id) DO NOTHING`,viewer,body.requestId,id,fp,now,Number(fresh(body,now)),viewer,body.requestedAt,viewer,now-300000,viewer,viewer),
    q(db,`INSERT INTO cafe_checkin_profiles(viewer_id,keywords,updated_at,expires_at) SELECT ?,?,?,? WHERE ${receiptGate} ON CONFLICT(viewer_id) DO UPDATE SET keywords=excluded.keywords,updated_at=excluded.updated_at,expires_at=excluded.expires_at`,viewer,JSON.stringify(body.keywords),now,now+PROFILE_TTL,...gateArgs),
    q(db,`INSERT INTO cafe_checkin_state(viewer_id,checkin_request_at,profile_request_at,expires_at) SELECT ?,0,?,? WHERE ${receiptGate} ON CONFLICT(viewer_id) DO UPDATE SET profile_request_at=excluded.profile_request_at,expires_at=excluded.expires_at`,viewer,body.requestedAt,now+RECEIPT_TTL,...gateArgs),
    receiptSelect(db,viewer,body.requestId),
    q(db,'SELECT profile_request_at AS requestAt FROM cafe_checkin_state WHERE viewer_id=?',viewer),
  ]);
  if(!verifyReceipt(first(r[3]),body,'profile',fp,now)) {
    if(Number(first(r[4])?.requestAt)>=body.requestedAt) fail(409,'stale_request','더 최근의 소개 설정이 있어 이 요청은 적용하지 않았어요.');
    limited();
  }
  return profileRead(db,viewer,now);
}
async function checkinCreate(db,viewer,body,now) {
  const id=crypto.randomUUID(),fp=await fingerprint(body),gateArgs=[viewer,body.requestId,id];
  // Same-cafe clicks point to the existing non-renewed record; a genuinely new share retires
  // the old row and its proposals in this single transaction. Receipts never replay writes.
  // A move must not retire an active check-in the user did not see. Keep the optional
  // precondition inside the same atomic receipt batch; older clients retain their contract.
  const observed=Number(Object.hasOwn(body,'expectedOwnCheckinId')),expected=body.expectedOwnCheckinId??null;
  const unseen='viewer_id=? AND cafe_id<>? AND expires_at>? AND (? IS NULL OR id<>?)';
  const unseenArgs=[viewer,body.cafeId,now,expected,expected];
  // A repeated same-café action doesn't reshare profile data. Only a new record needs
  // the profile revision that the viewer saw, atomically alongside receipt creation.
  const profileMismatch=`?=1 AND NOT EXISTS (SELECT 1 FROM cafe_checkins WHERE viewer_id=? AND cafe_id=? AND expires_at>?) AND (SELECT ${profileRevision} ${profileActive}) IS NOT ?`;
  const profileArgs=[Number(Object.hasOwn(body,'expectedProfileRevision')),viewer,body.cafeId,now,viewer,now,body.expectedProfileRevision??null];
  const r=await db.batch([
    q(db,`INSERT INTO cafe_checkin_receipts(viewer_id,request_id,kind,result_id,fingerprint,created_at) SELECT ?,?,'checkin',COALESCE((SELECT id FROM cafe_checkins WHERE viewer_id=? AND cafe_id=? AND expires_at>?),?),?,? WHERE ?=1 AND (?=0 OR NOT EXISTS (SELECT 1 FROM cafe_checkins WHERE ${unseen})) AND NOT (${profileMismatch}) AND NOT EXISTS (SELECT 1 FROM cafe_checkin_state WHERE viewer_id=? AND checkin_request_at>=?) AND (SELECT COUNT(*) FROM cafe_checkin_receipts WHERE viewer_id=? AND kind='checkin' AND created_at>?)<6 AND (SELECT COUNT(*) FROM cafe_checkin_receipts WHERE viewer_id=? AND kind='checkin' AND created_at>?)<20 AND (SELECT COUNT(*) FROM cafe_checkins WHERE viewer_id<>? AND expires_at>?)<2000 AND (SELECT COUNT(*) FROM cafe_checkin_state WHERE viewer_id<>?)<5000 AND (SELECT COUNT(*) FROM cafe_checkin_receipts)<50000 ON CONFLICT(viewer_id,request_id) DO NOTHING`,viewer,body.requestId,viewer,body.cafeId,now,id,fp,now,Number(fresh(body,now)),observed,...unseenArgs,...profileArgs,viewer,body.requestedAt,viewer,now-600000,viewer,now-RECEIPT_TTL,viewer,now,viewer),
    q(db,`DELETE FROM cafe_checkins WHERE viewer_id=? AND ${receiptGate}`,viewer,...gateArgs),
    q(db,`INSERT INTO cafe_checkins(viewer_id,id,cafe_id,nickname,keywords,created_at,expires_at) SELECT ?,?,?,?,COALESCE((SELECT keywords FROM cafe_checkin_profiles WHERE viewer_id=? AND expires_at>?),'[]'),?,? WHERE ${receiptGate}`,viewer,id,body.cafeId,body.nickname,viewer,now,now,now+CHECKIN_TTL,...gateArgs),
    q(db,`INSERT INTO cafe_checkin_state(viewer_id,checkin_request_at,profile_request_at,expires_at) SELECT ?,?,0,? WHERE EXISTS (SELECT 1 FROM cafe_checkin_receipts WHERE viewer_id=? AND request_id=? AND fingerprint=? AND created_at=?) ON CONFLICT(viewer_id) DO UPDATE SET checkin_request_at=max(cafe_checkin_state.checkin_request_at,excluded.checkin_request_at),expires_at=excluded.expires_at`,viewer,body.requestedAt,now+RECEIPT_TTL,viewer,body.requestId,fp,now),
    receiptSelect(db,viewer,body.requestId),
    q(db,'SELECT checkin_request_at AS requestAt FROM cafe_checkin_state WHERE viewer_id=?',viewer),
    q(db,`SELECT ${checkinColumns},1 AS own FROM cafe_checkins c JOIN cafe_checkin_receipts r ON r.result_id=c.id WHERE c.viewer_id=? AND r.viewer_id=? AND r.request_id=? AND c.expires_at>?`,viewer,viewer,body.requestId,now),
    q(db,`SELECT id FROM cafe_checkins WHERE ?=1 AND ${unseen}`,observed,...unseenArgs),
    q(db,`SELECT 1 AS changed WHERE ${profileMismatch}`,...profileArgs),
  ]);
  if(!verifyReceipt(first(r[4]),body,'checkin',fp,now)) {
    if(Number(first(r[5])?.requestAt)>=body.requestedAt) fail(409,'stale_request','더 최근의 체크인이 있어 이 요청은 적용하지 않았어요.');
    if(first(r[7]))fail(409,'checkin_changed','체크인 상태가 바뀌었어요. 최신 상태를 확인한 뒤 직접 선택해 주세요.');
    if(first(r[8]))fail(409,'profile_changed','소개 설정이 바뀌었어요. 새 소개를 확인한 뒤 직접 선택해 주세요.');
    limited();
  }
  if(!first(r[6])) fail(409,'checkin_ended','이 요청의 체크인은 이미 끝났어요. 새로 표시하려면 카페를 다시 선택해 주세요.');
  return {checkin:cleanCheckin(first(r[6])),created:first(r[6]).id===id};
}
async function proposalCreate(db,viewer,body,now) {
  const id=crypto.randomUUID(),fp=await fingerprint(body),gateArgs=[viewer,body.requestId,id];
  const target=`c.id=? AND c.viewer_id<>? AND c.expires_at>? AND ${unblocked('c.viewer_id','?')}`;
  const targetArgs=[body.checkinId,viewer,now,now,viewer,viewer];
  const r=await db.batch([
    q(db,`INSERT INTO cafe_checkin_receipts(viewer_id,request_id,kind,result_id,fingerprint,created_at) SELECT ?,?,'proposal',?,?,? WHERE ?=1 AND EXISTS (SELECT 1 FROM cafe_checkins c WHERE ${target}) AND NOT EXISTS (SELECT 1 FROM cafe_checkin_proposals WHERE sender_id=? AND checkin_id=?) AND (SELECT COUNT(*) FROM cafe_checkin_receipts WHERE viewer_id=? AND kind='proposal' AND created_at>?)<3 AND (SELECT COUNT(*) FROM cafe_checkin_receipts WHERE viewer_id=? AND kind='proposal' AND created_at>?)<10 AND (SELECT COUNT(*) FROM cafe_checkin_proposals WHERE checkin_id=?)<40 AND (SELECT COUNT(*) FROM cafe_checkin_receipts)<50000 ON CONFLICT(viewer_id,request_id) DO NOTHING`,viewer,body.requestId,id,fp,now,Number(fresh(body,now)),...targetArgs,viewer,body.checkinId,viewer,now-600000,viewer,now-RECEIPT_TTL,body.checkinId),
    q(db,`INSERT INTO cafe_checkin_proposals(id,checkin_id,sender_id,recipient_id,request_id,cafe_id,sender_nickname,recipient_nickname,text,status,created_at,expires_at) SELECT ?,c.id,?,c.viewer_id,?,c.cafe_id,?,c.nickname,?,'pending',?,min(c.expires_at,?) FROM cafe_checkins c WHERE c.id=? AND ${receiptGate}`,id,viewer,body.requestId,body.nickname,body.text,now,now+RECEIPT_TTL,body.checkinId,...gateArgs),
    receiptSelect(db,viewer,body.requestId),
    q(db,`SELECT ${proposalColumns} FROM cafe_checkin_proposals p JOIN cafe_checkin_receipts r ON r.result_id=p.id WHERE r.viewer_id=? AND r.request_id=? AND p.sender_id=? AND p.expires_at>? AND p.status NOT IN (${hiddenProposalStates}) AND ${activeCheckin} AND ${unblocked('p.sender_id','p.recipient_id')}`,viewer,body.requestId,viewer,now,now,now),
    q(db,`SELECT c.id FROM cafe_checkins c WHERE ${target}`,...targetArgs),
    q(db,'SELECT id FROM cafe_checkin_proposals WHERE sender_id=? AND checkin_id=?',viewer,body.checkinId),
  ]);
  if(!verifyReceipt(first(r[2]),body,'proposal',fp,now)) {
    if(!first(r[4])) gone();
    if(first(r[5])) fail(409,'proposal_already_sent','이 체크인에는 이미 한 번 제안했어요. 삭제하거나 철회해도 다시 보내지 않습니다.');
    limited();
  }
  if(!first(r[3])) fail(409,'proposal_ended','이 제안은 이미 끝났거나 지워졌어요. 다시 보내지 않습니다.');
  return {proposal:cleanProposal(first(r[3]),'sent'),created:first(r[3]).id===id};
}
async function blockByCheckin(db,viewer,id,now) {
  const r=await mutate(db,viewer,now,token=>[
    q(db,`INSERT INTO cafe_checkin_blocks(viewer_id,blocked_id,created_at,expires_at) SELECT ?,c.viewer_id,?,? FROM cafe_checkins c WHERE c.id=? AND c.viewer_id<>? AND c.expires_at>? AND (SELECT COUNT(*) FROM cafe_checkin_blocks WHERE viewer_id=? AND expires_at>?)<500 AND ${mutationGate} ON CONFLICT(viewer_id,blocked_id) DO UPDATE SET created_at=excluded.created_at,expires_at=excluded.expires_at WHERE cafe_checkin_blocks.expires_at<=excluded.created_at`,viewer,now,now+BLOCK_TTL,id,viewer,now,viewer,now,token),
    q(db,`UPDATE cafe_checkin_proposals SET text='',sender_nickname='',recipient_nickname='',status='blocked' WHERE ((sender_id=? AND recipient_id IN (SELECT viewer_id FROM cafe_checkins WHERE id=?)) OR (recipient_id=? AND sender_id IN (SELECT viewer_id FROM cafe_checkins WHERE id=?))) AND EXISTS (SELECT 1 FROM cafe_checkin_blocks b WHERE b.viewer_id=? AND b.expires_at>? AND b.blocked_id IN (SELECT viewer_id FROM cafe_checkins WHERE id=?)) AND ${mutationGate}`,viewer,id,viewer,id,viewer,now,id,token),
    q(db,'SELECT b.expires_at AS expiresAt FROM cafe_checkin_blocks b JOIN cafe_checkins c ON c.viewer_id=b.blocked_id WHERE b.viewer_id=? AND c.id=? AND b.expires_at>? AND c.expires_at>?',viewer,id,now,now),
  ]);
  if(!first(r[2])) gone();
  return {ok:true,hidden:true,expiresAt:Number(first(r[2]).expiresAt)};
}
async function proposalAction(db,viewer,id,action,reason,now) {
  const role=action==='withdraw'?'sender_id':'recipient_id';
  const ownership=`id=? AND ${role}=? AND expires_at>? AND EXISTS (SELECT 1 FROM cafe_checkins c WHERE c.id=cafe_checkin_proposals.checkin_id AND c.expires_at>?)`;
  const args=[id,viewer,now,now];
  const status={decline:'declined',delete:'deleted',report:'reported',block:'blocked',withdraw:'withdrawn'}[action];
  const r=await mutate(db,viewer,now,token=>[
    q(db,`SELECT id,status FROM cafe_checkin_proposals WHERE ${ownership}`,...args),
    ...(action==='block'?[
      q(db,`INSERT INTO cafe_checkin_blocks(viewer_id,blocked_id,created_at,expires_at) SELECT ?,sender_id,?,? FROM cafe_checkin_proposals WHERE ${ownership} AND (SELECT COUNT(*) FROM cafe_checkin_blocks WHERE viewer_id=? AND expires_at>?)<500 AND ${mutationGate} ON CONFLICT(viewer_id,blocked_id) DO UPDATE SET created_at=excluded.created_at,expires_at=excluded.expires_at WHERE cafe_checkin_blocks.expires_at<=excluded.created_at`,viewer,now,now+BLOCK_TTL,...args,viewer,now,token),
    ]:[]),
    ...(action==='report'?[
      q(db,`INSERT INTO cafe_checkin_reports(proposal_id,viewer_id,reason,created_at) SELECT id,?,?,? FROM cafe_checkin_proposals WHERE ${ownership} AND ${mutationGate} ON CONFLICT(proposal_id,viewer_id) DO NOTHING`,viewer,reason,now,...args,token),
    ]:[]),
    q(db,`UPDATE cafe_checkin_proposals SET text='',${action==='decline'?'':"sender_nickname='',recipient_nickname='',"}status=? WHERE ${ownership} AND ${action==='decline'?"status IN ('pending','declined')":"1=1"} AND ${mutationGate}`,status,...args,token),
    ...(action==='block'?[
      q(db,`UPDATE cafe_checkin_proposals SET text='',sender_nickname='',recipient_nickname='',status='blocked' WHERE (sender_id=? OR recipient_id=?) AND NOT ${unblocked('sender_id','recipient_id')} AND ${mutationGate}`,viewer,viewer,now,token),
      q(db,`SELECT b.expires_at AS expiresAt FROM cafe_checkin_blocks b JOIN cafe_checkin_proposals p ON p.sender_id=b.blocked_id WHERE p.id=? AND p.recipient_id=? AND b.viewer_id=? AND b.expires_at>?`,id,viewer,viewer,now),
    ]:[]),
  ],['decline','delete','withdraw'].includes(action));
  if(!first(r[0])) gone();
  if(action==='block'&&!first(r.at(-1))) limited();
  return {ok:true,...(action==='block'?{hidden:true,expiresAt:Number(first(r.at(-1)).expiresAt)}:{}),...(action==='report'?{notice:'신고 사유를 기록하고 제안 내용을 지웠습니다. 사람의 검토나 긴급 대응을 약속하지 않습니다.'}:{})};
}
export async function handleCheckinsRequest(request,db,now=Date.now()) {
  let binding;
  const reply=(data,status=200)=>response({...data,serverTime:now,...(binding?{viewerBinding:binding}:{})},status);
  try {
    const viewer=request.headers.get('oai-authenticated-user-id');
    if(!viewer||viewer.length>512||/[\s\p{C}]/u.test(viewer)) fail(401,'sign_in_required','ChatGPT 로그인이 필요합니다.');
    if(!Number.isSafeInteger(now)||now<0) fail(500,'invalid_clock','요청 시간을 확인할 수 없습니다.');
    const url=new URL(request.url),path=url.pathname.replace(/\/$/,''),method=request.method.toUpperCase();
    if(url.search) fail(400,'unexpected_query','추가 URL 정보는 보낼 수 없습니다.');
    const checkinMatch=/^\/api\/checkins\/([0-9a-f-]{36})(?:\/(block))?$/.exec(path);
    const proposalMatch=/^\/api\/checkins\/proposals\/([0-9a-f-]{36})\/(decline|delete|report|block|withdraw)$/.exec(path);
    const kind=path==='/api/checkins'?'checkin':path==='/api/checkins/profile'?'profile':path==='/api/checkins/proposals'?'proposal':null;
    const allowed=kind==='profile'?['GET','POST','DELETE']:kind?['GET','POST']:checkinMatch&&UUID.test(checkinMatch[1])?[checkinMatch[2]?'POST':'DELETE']:proposalMatch&&UUID.test(proposalMatch[1])?['POST']:null;
    if(!allowed) fail(404,'not_found','요청한 기능을 찾을 수 없습니다.');
    if(!allowed.includes(method)) fail(405,'method_not_allowed','지원하지 않는 요청입니다.');
    let body;
    if(method!=='GET') {
      if(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site') fail(403,'same_origin_required','이 사이트 안에서만 변경할 수 있습니다.');
      body=await readBody(request);
      if(method==='POST'&&kind) body=validateCreate(body,kind);
      else if(method==='DELETE'&&kind==='profile') body=validateDeleteProfile(body);
      else if(proposalMatch?.[2]==='report') body={reason:validateReport(body)};
      else exactObject(body,[]);
    }
    binding=await viewerBinding(viewer,now);
    if(method!=='GET'&&request.headers.get('x-checkin-viewer-binding')!==binding) fail(409,'viewer_changed','로그인 상태가 바뀌었어요. 화면을 새로 확인한 뒤 직접 다시 선택해 주세요.');
    if(!db||typeof db.prepare!=='function'||typeof db.batch!=='function') fail(503,'storage_unavailable','체크인 저장소를 사용할 수 없습니다.');
    // Auth, origin, body/field validation and account continuity all run before ANY DB access.
    if(method!=='GET') await cleanup(db,now);
    if(method==='GET'&&kind==='profile') return reply(await profileRead(db,viewer,now));
    if(method==='POST'&&kind==='profile') return reply(await profileSave(db,viewer,body,now));
    if(method==='DELETE'&&kind==='profile') {
      if(!fresh(body,now)) fail(409,'stale_request','오래된 삭제 요청은 다시 실행하지 않습니다. 최신 소개 설정을 확인해 주세요.');
      const newer='NOT EXISTS (SELECT 1 FROM cafe_checkin_state WHERE viewer_id=? AND profile_request_at>=?)';
      // One per-account ordered tombstone, not one new receipt per deletion. Repeated or
      // delayed clears cannot erase a newer save, and clear is never interaction-rate gated.
      const clearResult=await db.batch([
        q(db,'SELECT profile_request_at AS requestAt FROM cafe_checkin_state WHERE viewer_id=?',viewer),
        q(db,`DELETE FROM cafe_checkin_profiles WHERE viewer_id=? AND ${newer}`,viewer,viewer,body.requestedAt),
        q(db,`UPDATE cafe_checkins SET keywords='[]' WHERE viewer_id=? AND ${newer}`,viewer,viewer,body.requestedAt),
        q(db,`INSERT INTO cafe_checkin_state(viewer_id,checkin_request_at,profile_request_at,expires_at) VALUES(?,0,?,?) ON CONFLICT(viewer_id) DO UPDATE SET profile_request_at=excluded.profile_request_at,expires_at=excluded.expires_at WHERE cafe_checkin_state.profile_request_at<excluded.profile_request_at`,viewer,body.requestedAt,now+RECEIPT_TTL),
      ]);
      const current=await profileRead(db,viewer,now);
      return reply({ok:true,...current,applied:!first(clearResult[0])||Number(first(clearResult[0]).requestAt)<body.requestedAt});
    }
    if(method==='GET'&&kind==='checkin') {
      const r=await db.batch([
        q(db,`SELECT ${checkinColumns},CASE WHEN c.viewer_id=? THEN 1 ELSE 0 END AS own FROM cafe_checkins c WHERE c.expires_at>? AND ${unblocked('c.viewer_id','?')} ORDER BY own DESC,c.created_at DESC,c.id LIMIT 201`,viewer,now,now,viewer,viewer),
        q(db,`SELECT ${checkinColumns},1 AS own FROM cafe_checkins c WHERE c.viewer_id=? AND c.expires_at>?`,viewer,now),
      ]);
      return reply({checkins:r[0].results.slice(0,200).map(cleanCheckin),ownCheckin:first(r[1])?cleanCheckin(first(r[1])):null,feedLimit:200,hasMore:r[0].results.length>200});
    }
    if(method==='POST'&&kind==='checkin') {
      const result=await checkinCreate(db,viewer,body,now);
      return reply({checkin:result.checkin},result.created?201:200);
    }
    if(method==='GET'&&kind==='proposal') {
      const query=role=>q(db,`SELECT ${proposalColumns} FROM cafe_checkin_proposals p WHERE p.${role}=? AND p.expires_at>? AND p.status NOT IN (${hiddenProposalStates}) AND ${activeCheckin} AND ${unblocked('p.sender_id','p.recipient_id')} ORDER BY p.created_at DESC,p.id LIMIT 100`,viewer,now,now,now);
      const r=await db.batch([query('recipient_id'),query('sender_id')]);
      return reply({received:r[0].results.map(x=>cleanProposal(x,'received')),sent:r[1].results.map(x=>cleanProposal(x,'sent'))});
    }
    if(method==='POST'&&kind==='proposal') {
      const result=await proposalCreate(db,viewer,body,now);
      return reply({proposal:result.proposal},result.created?201:200);
    }
    if(proposalMatch) return reply(await proposalAction(db,viewer,proposalMatch[1],proposalMatch[2],body.reason,now));
    const id=checkinMatch[1];
    if(checkinMatch[2]==='block') return reply(await blockByCheckin(db,viewer,id,now));
    const r=await mutate(db,viewer,now,token=>[
      q(db,`UPDATE cafe_checkin_state SET checkin_request_at=max(checkin_request_at,?),expires_at=? WHERE viewer_id=? AND EXISTS (SELECT 1 FROM cafe_checkins WHERE id=? AND viewer_id=? AND expires_at>?) AND ${mutationGate}`,now,now+RECEIPT_TTL,viewer,id,viewer,now,token),
      q(db,`DELETE FROM cafe_checkins WHERE id=? AND viewer_id=? AND expires_at>? AND ${mutationGate}`,id,viewer,now,token),
    ],true);
    if(!r[1].meta.changes) gone();
    return reply({ok:true});
  } catch(error) {
    if(error instanceof ApiError) return response({error:error.message,code:error.code,...(binding?{viewerBinding:binding}:{})},error.status,error.status===429?{'retry-after':'600'}:{});
    return response({error:'처리 결과를 확인하지 못했습니다. 최신 목록에서 확인한 뒤 같은 요청으로 다시 시도해 주세요.',code:'storage_error',...(binding?{viewerBinding:binding}:{})},503);
  }
}
