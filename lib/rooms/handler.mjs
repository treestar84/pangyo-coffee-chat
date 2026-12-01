import { ApiError, fail } from '../status/core.mjs';
import { readBody } from '../plans/body.mjs';
import { CAPACITY, PRESENCE_TTL, MESSAGE_TTL, RECEIPT_TTL, MESSAGE_LIMIT, ROOM_MESSAGE_CAP, POLL_AFTER, MOVE_INTERVAL, ACCOUNT_DAILY_MESSAGES, ACCOUNT_DAILY_JOINS, ROOM_DAILY_MESSAGES, ROOM_DAILY_JOINS, ROOM_RECEIPT_CAP, ROOM_MODERATION_PER_MINUTE, UUID, NOTICE, REGIONAL_NOTICE, room, entryPose, uuid, validate, label } from './core.mjs';
import { getRegion, REGIONAL_SCOPE } from '../../public/city/interior/regions.js';
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store, private, max-age=0','x-content-type-options':'nosniff','vary':'oai-authenticated-user-id','referrer-policy':'no-referrer'};
const reply=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
const q=(db,sql,...args)=>db.prepare(sql).bind(...args);
const first=result=>result?.results?.[0];
const member='EXISTS (SELECT 1 FROM room_presence me WHERE me.viewer_id=? AND me.cafe_id=? AND me.id=? AND me.expires_at>?)';
const memberArgs=(viewer,cafeId,sessionId,now)=>[viewer,cafeId,sessionId,now];
const sessionError=()=>fail(409,'session_expired','입장이 만료되었거나 다른 채널로 이동했습니다. 다시 입장해 주세요.');
// A block is private and symmetric inside this exact room key only. Legacy cafe keys never alias regions.
const unblocked=alias=>`NOT EXISTS (SELECT 1 FROM room_blocks b WHERE b.cafe_id=${alias}.cafe_id AND b.expires_at>? AND ((b.viewer_id=? AND b.blocked_id=${alias}.${alias==='p'?'viewer_id':'author_id'}) OR (b.blocked_id=? AND b.viewer_id=${alias}.${alias==='p'?'viewer_id':'author_id'})))`;
const presenceColumns='p.id,p.label,p.avatar,p.pose,p.seq,p.created_at AS createdAt,p.updated_at AS updatedAt,p.expires_at AS expiresAt';
const messageColumns='m.id,m.presence_id AS presenceId,m.label,m.text,m.created_at AS createdAt,m.expires_at AS expiresAt';
function cleanPresence(r) {return {id:r.id,label:r.label,avatar:JSON.parse(r.avatar),pose:JSON.parse(r.pose),seq:Number(r.seq),createdAt:Number(r.createdAt),updatedAt:Number(r.updatedAt),expiresAt:Number(r.expiresAt),own:Boolean(r.own)};}
function cleanMessage(r) {return {id:r.id,presenceId:r.presenceId,label:r.label,text:r.text,createdAt:Number(r.createdAt),expiresAt:Number(r.expiresAt),own:Boolean(r.own)};}
const base=(cafeId,now)=>({authenticated:true,cafeId,...(getRegion(cafeId)?{roomId:cafeId,regionId:cafeId,scope:REGIONAL_SCOPE}:{}),capacity:CAPACITY,serverTime:now,pollAfterMs:POLL_AFTER,presenceTtlMs:PRESENCE_TTL,messageLimit:MESSAGE_LIMIT,notice:getRegion(cafeId)?REGIONAL_NOTICE:NOTICE});
async function snapshot(db,viewer,cafeId,sessionId,now) {
  const args=memberArgs(viewer,cafeId,sessionId,now);
  const results=await db.batch([
    q(db,`SELECT ${presenceColumns},1 AS own FROM room_presence p WHERE p.viewer_id=? AND p.cafe_id=? AND p.id=? AND p.expires_at>?`,...args),
    q(db,`SELECT ${presenceColumns},CASE WHEN p.viewer_id=? THEN 1 ELSE 0 END AS own FROM room_presence p WHERE p.cafe_id=? AND p.expires_at>? AND ${unblocked('p')} AND ${member} ORDER BY own DESC,p.created_at,p.id LIMIT ?`,viewer,cafeId,now,now,viewer,viewer,...args,CAPACITY),
    q(db,`SELECT ${messageColumns},CASE WHEN m.author_id=? THEN 1 ELSE 0 END AS own FROM room_messages m WHERE m.cafe_id=? AND m.expires_at>? AND ${unblocked('m')} AND NOT EXISTS (SELECT 1 FROM room_reports r WHERE r.message_id=m.id AND r.viewer_id=?) AND ${member} ORDER BY m.created_at DESC,m.id DESC LIMIT ?`,viewer,cafeId,now,now,viewer,viewer,viewer,...args,MESSAGE_LIMIT),
    q(db,`SELECT COUNT(*) AS count FROM room_presence WHERE cafe_id=? AND expires_at>? AND ${member}`,cafeId,now,...args),
  ]);
  if(!first(results[0])) sessionError();
  return {...base(cafeId,now),joinRequired:false,sessionId,self:cleanPresence(first(results[0])),participants:results[1].results.map(cleanPresence),messages:results[2].results.reverse().map(cleanMessage),occupancy:Number(first(results[3]).count)};
}
// Authenticated, structurally valid mutation traffic attempts bounded expiry cleanup at most once a minute.
// Reads independently filter expiry. Idle rooms need no permanent background worker.
async function cleanup(db,now) {
  const token=crypto.randomUUID(),gate='EXISTS (SELECT 1 FROM room_maintenance WHERE id=1 AND token=?)';
  await db.batch([
    q(db,'INSERT OR IGNORE INTO room_maintenance(id,next_at,token) VALUES(1,0,?)',''),
    q(db,'UPDATE room_maintenance SET next_at=?,token=? WHERE id=1 AND next_at<=?',now+60000,token,now),
    q(db,`DELETE FROM room_presence WHERE viewer_id IN (SELECT viewer_id FROM room_presence WHERE expires_at<=? LIMIT 1000) AND ${gate}`,now,token),
    q(db,`DELETE FROM room_messages WHERE id IN (SELECT id FROM room_messages WHERE expires_at<=? LIMIT 1000) AND ${gate}`,now,token),
    q(db,`DELETE FROM room_blocks WHERE (viewer_id,cafe_id,blocked_id) IN (SELECT viewer_id,cafe_id,blocked_id FROM room_blocks WHERE expires_at<=? LIMIT 1000) AND ${gate}`,now,token),
    q(db,`DELETE FROM room_receipts WHERE (viewer_id,request_id) IN (SELECT viewer_id,request_id FROM room_receipts WHERE created_at<=? LIMIT 1000) AND ${gate}`,now-RECEIPT_TTL,token),
    q(db,`DELETE FROM room_receipts WHERE (viewer_id,request_id) IN (SELECT viewer_id,request_id FROM room_receipts WHERE kind='mutation' AND created_at<=? LIMIT 1000) AND ${gate}`,now-60000,token),
  ]);
}
async function fingerprint(value) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
const receiptGate='EXISTS (SELECT 1 FROM room_receipts WHERE viewer_id=? AND request_id=? AND result_id=?)';
async function join(db,viewer,cafeId,body,now) {
  // Preserve both pre-nickname receipt formats byte-for-byte for old exact retries.
  const receiptBody=Object.hasOwn(body,'nickname')?{avatar:body.avatar,...(body.scope?{scope:body.scope}:{}),nickname:body.nickname}:body.scope?{avatar:body.avatar,scope:body.scope}:body.avatar;
  const id=crypto.randomUUID(),fp=await fingerprint(receiptBody),args=[viewer,body.requestId,id];
  const results=await db.batch([
    q(db,`INSERT INTO room_receipts(viewer_id,request_id,cafe_id,kind,result_id,fingerprint,created_at) SELECT ?,?,?,'join',?,?,? WHERE (SELECT COUNT(*) FROM room_receipts WHERE viewer_id=? AND kind='join' AND created_at>?)<12 AND (SELECT COUNT(*) FROM room_presence WHERE cafe_id=? AND expires_at>? AND viewer_id<>?)<? AND (SELECT COUNT(*) FROM room_receipts WHERE viewer_id=? AND kind='join' AND created_at>?)<${ACCOUNT_DAILY_JOINS} AND (SELECT COUNT(*) FROM room_receipts WHERE cafe_id=? AND kind='join' AND created_at>?)<${ROOM_DAILY_JOINS} AND (SELECT COUNT(*) FROM room_receipts WHERE cafe_id=?)<${ROOM_RECEIPT_CAP} ON CONFLICT(viewer_id,request_id) DO NOTHING`,viewer,body.requestId,cafeId,id,fp,now,viewer,now-60000,cafeId,now,viewer,CAPACITY,viewer,now-MESSAGE_TTL,cafeId,now-MESSAGE_TTL,cafeId),
    q(db,`DELETE FROM room_presence WHERE viewer_id=? AND ${receiptGate}`,viewer,...args),
    q(db,`INSERT INTO room_presence(viewer_id,cafe_id,id,label,avatar,pose,seq,created_at,updated_at,expires_at) SELECT ?,?,?,?,?,?,0,?,?,? WHERE ${receiptGate}`,viewer,cafeId,id,body.nickname??label(id),JSON.stringify(body.avatar),JSON.stringify(entryPose(cafeId)),now,now,now+PRESENCE_TTL,...args),
    q(db,'SELECT cafe_id AS cafeId,kind,result_id AS resultId,fingerprint FROM room_receipts WHERE viewer_id=? AND request_id=?',viewer,body.requestId),
    q(db,'SELECT COUNT(*) AS count FROM room_presence WHERE cafe_id=? AND expires_at>? AND viewer_id<>?',cafeId,now,viewer),
  ]);
  const receipt=first(results[3]);
  if(!receipt) {
    if(Number(first(results[4]).count)>=CAPACITY) fail(409,'room_full','이 채널이 가득 찼습니다. 다른 카페를 선택하거나 잠시 후 다시 입장해 주세요.');
    fail(429,'join_rate_limited','입장 한도에 도달했습니다. 계정당 1분 12회·하루 120회이며 채널별 이용·저장 한도도 적용됩니다. 나중에 다시 시도해 주세요.');
  }
  if(receipt.cafeId!==cafeId||receipt.kind!=='join'||receipt.fingerprint!==fp) fail(409,'request_conflict','이미 사용된 요청입니다. 새 입장 요청을 만들어 주세요.');
  return reply(await snapshot(db,viewer,cafeId,receipt.resultId,now),receipt.resultId===id?201:200);
}
async function updatePresence(db,viewer,cafeId,body,now) {
  const args=memberArgs(viewer,cafeId,body.sessionId,now),regional=Boolean(getRegion(cafeId));
  // The claim and collision guard execute in the same SQLite UPDATE. Never
  // preflight occupancy in JS, and never filter this guard through private blocks:
  // hidden people still own their seat, but only a generic conflict is disclosed.
  // Match the 0.05 validation radius for pre-normalization leases, not a wider
  // proximity box that would let a retired furniture position block a new seat.
  const seated=`EXISTS (SELECT 1 FROM room_presence other WHERE other.cafe_id=? AND other.viewer_id<>? AND other.expires_at>? AND json_extract(other.pose,'$.action')='sit' ${regional?"AND json_extract(other.pose,'$.zoneId')=?":''} AND (json_extract(other.pose,'$.x')-?)*(json_extract(other.pose,'$.x')-?)+(json_extract(other.pose,'$.z')-?)*(json_extract(other.pose,'$.z')-?)<=0.002500001)`;
  const seatArgs=[cafeId,viewer,now,...(regional?[body.pose.zoneId]:[]),body.pose.x,body.pose.x,body.pose.z,body.pose.z];
  const zoneGuard=regional?" AND json_extract(pose,'$.zoneId')=? AND json_extract(pose,'$.zoneEpoch')=?":'';
  const zoneArgs=regional?[body.pose.zoneId,body.pose.zoneEpoch]:[];
  const results=await db.batch([
    q(db,`UPDATE room_presence SET avatar=?,label=COALESCE(?,label),pose=?,seq=?,updated_at=?,expires_at=? WHERE viewer_id=? AND cafe_id=? AND id=? AND expires_at>? AND seq<? AND updated_at<=?${zoneGuard} AND (?<>'sit' OR NOT ${seated})`,JSON.stringify(body.avatar),body.nickname??null,JSON.stringify(body.pose),body.seq,now,now+PRESENCE_TTL,...args,body.seq,now-MOVE_INTERVAL,...zoneArgs,body.pose.action,...seatArgs),
    q(db,`SELECT seq,label,avatar,pose,expires_at AS expiresAt,updated_at AS updatedAt FROM room_presence WHERE viewer_id=? AND cafe_id=? AND id=? AND expires_at>?`,...args),
    q(db,`SELECT CASE WHEN ?='sit' AND ${seated} THEN 1 ELSE 0 END AS occupied`,body.pose.action,...seatArgs),
  ]);
  const row=first(results[1]);
  if(!row) sessionError();
  const currentPose=JSON.parse(row.pose);
  if(regional&&(currentPose.zoneId!==body.pose.zoneId||currentPose.zoneEpoch!==body.pose.zoneEpoch)) fail(409,'zone_changed','가상 구역이 변경되었습니다. 현재 구역을 확인한 뒤 다시 이동해 주세요.');
  if(body.seq>Number(row.seq)&&body.pose.action==='sit'&&first(results[2]).occupied) fail(409,'seat_occupied','다른 사람이 먼저 앉았습니다. 다른 좌석을 선택해 주세요.');
  if(body.seq>Number(row.seq)) fail(429,'movement_rate_limited','위치 갱신이 너무 빠릅니다. 잠시 후 다시 시도해 주세요.');
  return reply({ok:true,serverTime:now,expiresAt:Number(row.expiresAt),updatedAt:Number(row.updatedAt),seq:Number(row.seq),label:row.label,avatar:JSON.parse(row.avatar),pose:currentPose,...(regional?{zoneId:currentPose.zoneId,zoneEpoch:currentPose.zoneEpoch}:{}),duplicate:body.seq!==Number(row.seq)||results[0].meta.changes===0});
}
/** A zone compare-and-swap fences every previous-zone write, including delayed writes with higher seq.
 * Its successful retry does not renew the lease. No per-frame/per-transition rate records accumulate.
 */
async function transition(db,viewer,cafeId,body,now) {
  const args=memberArgs(viewer,cafeId,body.sessionId,now),pose=entryPose(cafeId,body.zoneId,body.zoneEpoch+1);
  const results=await db.batch([
    q(db,`UPDATE room_presence SET pose=?,seq=?,updated_at=?,expires_at=? WHERE viewer_id=? AND cafe_id=? AND id=? AND expires_at>? AND seq<? AND json_extract(pose,'$.zoneEpoch')=? AND json_extract(pose,'$.zoneId')<>? AND (seq=0 OR updated_at<=?)`,JSON.stringify(pose),body.seq,now,now+PRESENCE_TTL,...args,body.seq,body.zoneEpoch,body.zoneId,now-MOVE_INTERVAL),
    q(db,'SELECT seq,pose,expires_at AS expiresAt,updated_at AS updatedAt FROM room_presence WHERE viewer_id=? AND cafe_id=? AND id=? AND expires_at>?',...args),
  ]);
  const row=first(results[1]);
  if(!row) sessionError();
  const current=JSON.parse(row.pose);
  if(!results[0].meta.changes) {
    const duplicate=current.zoneEpoch===body.zoneEpoch+1&&current.zoneId===body.zoneId&&Number(row.seq)===body.seq;
    if(!duplicate) {
      if(current.zoneEpoch!==body.zoneEpoch||Number(row.seq)>=body.seq) fail(409,'zone_changed','다른 구역 이동이 먼저 적용되었습니다. 현재 구역을 확인해 주세요.');
      if(current.zoneId===body.zoneId) fail(409,'zone_unchanged','이미 해당 구역에 있습니다.');
      fail(429,'movement_rate_limited','구역 이동이 너무 빠릅니다. 잠시 후 다시 시도해 주세요.');
    }
  }
  return reply(await snapshot(db,viewer,cafeId,body.sessionId,now));
}
async function sendMessage(db,viewer,cafeId,body,now) {
  const id=crypto.randomUUID(),fp=await fingerprint({sessionId:body.sessionId,text:body.text}),args=memberArgs(viewer,cafeId,body.sessionId,now),gateArgs=[viewer,body.requestId,id];
  const results=await db.batch([
    q(db,`INSERT INTO room_receipts(viewer_id,request_id,cafe_id,kind,result_id,fingerprint,created_at) SELECT ?,?,?,'message',?,?,? WHERE ${member} AND NOT EXISTS (SELECT 1 FROM room_receipts WHERE viewer_id=? AND kind='message' AND created_at>?) AND (SELECT COUNT(*) FROM room_receipts WHERE viewer_id=? AND kind='message' AND created_at>?)<20 AND (SELECT COUNT(*) FROM room_receipts WHERE viewer_id=? AND kind='message' AND created_at>?)<${ACCOUNT_DAILY_MESSAGES} AND (SELECT COUNT(*) FROM room_receipts WHERE cafe_id=? AND kind='message' AND created_at>?)<${ROOM_DAILY_MESSAGES} AND (SELECT COUNT(*) FROM room_receipts WHERE cafe_id=?)<${ROOM_RECEIPT_CAP} ON CONFLICT(viewer_id,request_id) DO NOTHING`,viewer,body.requestId,cafeId,id,fp,now,...args,viewer,now-2000,viewer,now-60000,viewer,now-MESSAGE_TTL,cafeId,now-MESSAGE_TTL,cafeId),
    q(db,`INSERT INTO room_messages(id,cafe_id,author_id,presence_id,label,text,created_at,expires_at) SELECT ?,cafe_id,viewer_id,id,label,?,?,? FROM room_presence WHERE viewer_id=? AND cafe_id=? AND id=? AND expires_at>? AND ${receiptGate}`,id,body.text,now,now+MESSAGE_TTL,...args,...gateArgs),
    q(db,`DELETE FROM room_messages WHERE cafe_id=? AND id IN (SELECT id FROM room_messages WHERE cafe_id=? ORDER BY created_at DESC,id DESC LIMIT -1 OFFSET ?) AND ${receiptGate}`,cafeId,cafeId,ROOM_MESSAGE_CAP,...gateArgs),
    q(db,`SELECT kind,cafe_id AS cafeId,result_id AS resultId,fingerprint FROM room_receipts WHERE viewer_id=? AND request_id=? AND ${member}`,viewer,body.requestId,...args),
    q(db,`SELECT ${messageColumns},1 AS own FROM room_messages m WHERE m.cafe_id=? AND m.author_id=? AND m.expires_at>? AND m.id=(SELECT result_id FROM room_receipts WHERE viewer_id=? AND request_id=?) AND ${member}`,cafeId,viewer,now,viewer,body.requestId,...args),
    q(db,`SELECT id FROM room_presence WHERE viewer_id=? AND cafe_id=? AND id=? AND expires_at>?`,...args),
  ]);
  if(!first(results[5])) sessionError();
  const receipt=first(results[3]);
  if(!receipt) fail(429,'message_rate_limited','대화 한도에 도달했습니다. 계정당 2초 1개·1분 20개·하루 200개이며 채널별 한도도 적용됩니다.');
  if(receipt.cafeId!==cafeId||receipt.kind!=='message'||receipt.fingerprint!==fp) fail(409,'request_conflict','이미 사용된 요청입니다. 같은 대화의 재시도만 가능합니다.');
  const message=first(results[4]);
  if(!message) fail(409,'message_retired','이 대화는 삭제되었거나 만료되었습니다. 다시 게시하지 않았습니다.');
  return reply({message:cleanMessage(message),serverTime:now},receipt.resultId===id?201:200);
}
async function deleteOwn(db,viewer,cafeId,body,action,id,now) {
  const args=body.sessionId?memberArgs(viewer,cafeId,body.sessionId,now):[];
  const guard=body.sessionId?` AND ${member}`:'';
  const statements=[q(db,action==='delete_all'?`DELETE FROM room_messages WHERE cafe_id=? AND author_id=?${guard}`:`DELETE FROM room_messages WHERE cafe_id=? AND author_id=? AND id=? AND expires_at>?${guard}`,cafeId,viewer,...(action==='delete'?[id,now]:[]),...args)];
  if(body.sessionId) statements.push(q(db,'SELECT id FROM room_presence WHERE viewer_id=? AND cafe_id=? AND id=? AND expires_at>?',...args));
  const result=await db.batch(statements);
  if(body.sessionId&&!first(result[1])) sessionError();
  if(action==='delete'&&!result[0].meta.changes) fail(404,'not_found','이 채널에서 내 대화를 찾을 수 없습니다.');
  return reply({ok:true,...(action==='delete_all'?{deleted:Number(result[0].meta.changes)}:{}),serverTime:now});
}
async function moderate(db,viewer,cafeId,body,action,id,now) {
  const args=memberArgs(viewer,cafeId,body.sessionId,now),token=crypto.randomUUID(),gateArgs=[viewer,token,token];
  const statements=[q(db,`INSERT INTO room_receipts(viewer_id,request_id,cafe_id,kind,result_id,fingerprint,created_at) SELECT ?,?,?,'mutation',?,'',? WHERE ${member} AND (SELECT COUNT(*) FROM room_receipts WHERE viewer_id=? AND kind='mutation' AND created_at>?)<30 AND (SELECT COUNT(*) FROM room_receipts WHERE cafe_id=? AND kind='mutation' AND created_at>?)<${ROOM_MODERATION_PER_MINUTE} AND (SELECT COUNT(*) FROM room_receipts WHERE cafe_id=?)<${ROOM_RECEIPT_CAP}`,viewer,token,cafeId,token,now,...args,viewer,now-60000,cafeId,now-60000,cafeId)];
  if(action==='report') statements.push(q(db,`INSERT INTO room_reports(message_id,viewer_id,reason,created_at) SELECT id,?,?,? FROM room_messages m WHERE m.id=? AND m.cafe_id=? AND m.author_id<>? AND m.expires_at>? AND ${unblocked('m')} AND ${member} AND ${receiptGate} ON CONFLICT(message_id,viewer_id) DO NOTHING`,viewer,body.reason,now,id,cafeId,viewer,now,now,viewer,viewer,...args,...gateArgs));
  if(action==='block') statements.push(q(db,`INSERT INTO room_blocks(viewer_id,cafe_id,blocked_id,created_at,expires_at) SELECT ?,cafe_id,viewer_id,?,? FROM room_presence WHERE id=? AND cafe_id=? AND viewer_id<>? AND expires_at>? AND ${member} AND ${receiptGate} ON CONFLICT(viewer_id,cafe_id,blocked_id) DO UPDATE SET created_at=excluded.created_at,expires_at=excluded.expires_at WHERE room_blocks.expires_at<=?`,viewer,now,now+MESSAGE_TTL,id,cafeId,viewer,now,...args,...gateArgs,now));
  statements.push(q(db,`SELECT id FROM room_presence WHERE viewer_id=? AND cafe_id=? AND id=? AND expires_at>?`,...args));
  statements.push(q(db,'SELECT result_id FROM room_receipts WHERE viewer_id=? AND request_id=?',viewer,token));
  // For repeated report/block, acknowledge existing record without extending its lifetime.
  if(action==='report') statements.push(q(db,`SELECT r.created_at AS createdAt FROM room_reports r JOIN room_messages m ON m.id=r.message_id WHERE r.message_id=? AND r.viewer_id=? AND m.cafe_id=? AND m.expires_at>? AND ${member}`,id,viewer,cafeId,now,...args));
  if(action==='block') statements.push(q(db,`SELECT b.expires_at AS expiresAt FROM room_blocks b JOIN room_presence p ON p.viewer_id=b.blocked_id AND p.cafe_id=b.cafe_id WHERE b.viewer_id=? AND b.cafe_id=? AND p.id=? AND p.expires_at>? AND b.expires_at>? AND ${member}`,viewer,cafeId,id,now,now,...args));
  const result=await db.batch(statements);
  if(!first(result[2])) sessionError();
  if(!first(result[3])) fail(429,'moderation_rate_limited','변경 한도에 도달했습니다. 계정당 1분 30회, 채널당 1분 120회이며 저장 한도도 적용됩니다.');
  if(!result[1].meta.changes&&!first(result[4])) fail(404,'not_found','이 채널에서 대상 항목을 찾을 수 없습니다.');
  if(action==='report') return reply({ok:true,hidden:true,serverTime:now,notice:'신고를 기록하고 내 화면에서 숨겼습니다. 사람의 검토나 긴급 대응을 약속하지 않습니다.'});
  return reply({ok:true,hidden:true,serverTime:now,expiresAt:Number(first(result[4]).expiresAt),notice:getRegion(cafeId)?'이 지역 광장과 그 안의 모든 카페에서 서로의 캐릭터와 대화를 24시간 숨깁니다. 다른 지역과 기존 카페별 채널에는 적용되지 않습니다.':'이 채널에서 서로의 캐릭터와 대화를 24시간 숨깁니다. 다른 채널에는 적용되지 않습니다.'});
}
/** Only the trusted Sites proxy may set oai-authenticated-user-id. No bypass origin or client-supplied identity route. */
export async function handleRoomsRequest(request,db,now=Date.now()) {
  try {
    const viewer=request.headers.get('oai-authenticated-user-id');
    if(!viewer||viewer.length>512||/[\s\p{Cc}\p{Cf}]/u.test(viewer)) fail(401,'sign_in_required','ChatGPT 로그인 후 채널에 입장할 수 있습니다.');
    if(!Number.isSafeInteger(now)||now<0) fail(500,'invalid_clock','요청 시간을 확인할 수 없습니다.');
    const url=new URL(request.url),method=request.method.toUpperCase();
    const path=url.pathname.replace(/\/$/,'');
    const match=/^\/api\/rooms\/([a-zA-Z0-9-]+)(?:\/(join|presence|transition|leave|messages|participants)(?:\/([0-9a-f-]+)(?:\/(report|block))?)?)?$/.exec(path);
    if(!match) fail(404,'not_found','채널 요청을 찾을 수 없습니다.');
    const [,rawCafe,resource,target,subaction]=match,cafeId=room(rawCafe);
    let action;
    if(!resource&&!target&&!subaction&&method==='GET') action='snapshot';
    else if(['join','presence','transition','leave'].includes(resource)&&!target&&!subaction&&method==='POST') action=resource;
    else if(resource==='messages'&&!target&&!subaction&&method==='POST') action='message';
    else if(resource==='messages'&&!target&&!subaction&&method==='DELETE') action='delete_all';
    else if(resource==='messages'&&target&&UUID.test(target)&&!subaction&&method==='DELETE') action='delete';
    else if(resource==='messages'&&target&&UUID.test(target)&&subaction==='report'&&method==='POST') action='report';
    else if(resource==='participants'&&target&&UUID.test(target)&&subaction==='block'&&method==='POST') action='block';
    else fail(405,'method_not_allowed','지원하지 않는 요청입니다.');
    if(request.headers.get('sec-fetch-site')==='cross-site'||(request.headers.has('origin')&&request.headers.get('origin')!==url.origin)) fail(403,'same_origin_required','이 사이트 안에서만 이용할 수 있습니다.');
    let body,sessionId;
    if(action==='snapshot') {
      const keys=[...url.searchParams.keys()];
      if(keys.length>1||keys.some(k=>k!=='sessionId')) fail(400,'unexpected_query','허용되지 않은 URL 정보입니다.');
      if(keys.length) sessionId=uuid(url.searchParams.get('sessionId'));
    } else {
      if(url.search) fail(400,'unexpected_query','추가 URL 정보는 보낼 수 없습니다.');
      if(request.headers.get('origin')!==url.origin) fail(403,'same_origin_required','이 사이트 안에서만 변경할 수 있습니다.');
      body=validate(await readBody(request),action,cafeId);
    }
    if(!db||typeof db.batch!=='function'||typeof db.prepare!=='function') fail(503,'storage_unavailable','채널 연결을 사용할 수 없습니다. 로컬 미리보기로 둘러볼 수 있습니다.');
    if(action==='snapshot') {
      if(sessionId) return reply(await snapshot(db,viewer,cafeId,sessionId,now));
      const results=await db.batch([q(db,'SELECT COUNT(*) AS count FROM room_presence WHERE cafe_id=? AND expires_at>?',cafeId,now)]);
      return reply({...base(cafeId,now),joinRequired:true,self:null,participants:[],messages:[],occupancy:Number(first(results[0]).count)});
    }
    // Movement writes never create per-tick rate rows; SQL timestamp/sequence enforce the limit.
    if(action!=='presence'&&action!=='transition') await cleanup(db,now);
    if(action==='join') return await join(db,viewer,cafeId,body,now);
    if(action==='presence') return await updatePresence(db,viewer,cafeId,body,now);
    if(action==='transition') return await transition(db,viewer,cafeId,body,now);
    if(action==='message') return await sendMessage(db,viewer,cafeId,body,now);
    if(action==='delete'||action==='delete_all') return await deleteOwn(db,viewer,cafeId,body,action,target,now);
    if(action==='leave') {
      await db.batch([q(db,'DELETE FROM room_presence WHERE viewer_id=? AND cafe_id=? AND id=?',viewer,cafeId,body.sessionId)]);
      return reply({ok:true,serverTime:now});
    }
    return await moderate(db,viewer,cafeId,body,action,target,now);
  } catch(error) {
    if(error instanceof ApiError) return reply({error:error.message,code:error.code},error.status,error.status===429?{'retry-after':error.code==='movement_rate_limited'?'1':error.code==='message_rate_limited'?'2':'60'}:{});
    return reply({error:'채널 처리 결과를 확인하지 못했습니다. 연결 상태를 확인한 뒤 같은 요청으로 다시 시도해 주세요.',code:'storage_error'},503);
  }
}
