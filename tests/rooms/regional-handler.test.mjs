import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {SQLiteD1} from '../status/sqlite-d1.mjs';
import {handleRoomsRequest} from '../../lib/rooms/handler.mjs';
import {PRESENCE_TTL,MESSAGE_TTL} from '../../lib/rooms/core.mjs';
import {REGIONS,REGIONAL_SCOPE,DEFAULT_REGION_ID,STUDY_ZONE_ID,regionForCafe,cafesForRegion,getRegion,isZoneInRegion} from '../../public/city/interior/regions.js';
import {PLAZA_BOUNDS,ROOM_BOUNDS,PLAZA_ENTRY,SEATS,PLAZA_SEATS,OPEN_CAFE_AREAS,OPEN_CAFE_SEATS,entryForZone,boundsForZone,seatsForZone} from '../../public/city/interior/world.js';
const T=Date.parse('2026-11-06T10:00:00Z'),E='pangyo-east',W='pangyo-west';
const [A,B]=getRegion(E).cafeIds,[C]=getRegion(W).cafeIds;
const avatar={color:'mint',accessory:'none',hair:'short'};
function db(t){const d=new SQLiteD1();for(const file of ['0005_goofy_madame_hydra.sql','0006_tidy_unus.sql'])d.sqlite.exec(readFileSync(new URL('../../drizzle/'+file,import.meta.url),'utf8'));t.after(()=>d.close());return d;}
async function call(d,{method='GET',room=E,path='',user='alice',body={},now=T,headers={},query=''}={}){
 const req=new Request('https://site.test/api/rooms/'+room+path+query,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(method!=='GET'?{origin:'https://site.test','content-type':'application/json'}:{}),...headers},...(method!=='GET'?{body:JSON.stringify(body)}:{})});
 const r=await handleRoomsRequest(req,d,now);return {status:r.status,data:await r.json(),headers:r.headers};
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data;}
const join=(d,opts={})=>call(d,{method:'POST',path:'/join',body:{requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar},...opts});
const snapshot=(d,sessionId,opts={})=>call(d,{query:'?sessionId='+sessionId,...opts});
const transition=(d,sessionId,zoneId,seq=1,epoch=0,opts={})=>call(d,{method:'POST',path:'/transition',now:T+1000,body:{sessionId,zoneId,seq,zoneEpoch:epoch},...opts});
const move=(d,sessionId,pose,seq=1,opts={})=>call(d,{method:'POST',path:'/presence',now:T+2000,body:{sessionId,seq,pose,avatar},...opts});
const message=(d,sessionId,opts={})=>call(d,{method:'POST',path:'/messages',body:{sessionId,requestId:crypto.randomUUID(),text:'광장에서 만나서 반가워요'},...opts});
const block=(d,sessionId,id,opts={})=>call(d,{method:'POST',path:`/participants/${id}/block`,body:{sessionId},...opts});
const report=(d,sessionId,id,opts={})=>call(d,{method:'POST',path:`/messages/${id}/report`,body:{sessionId,reason:'spam'},...opts});
const legacyJoin=(d,opts={})=>call(d,{method:'POST',room:A,path:'/join',body:{requestId:crypto.randomUUID(),share:true,avatar},...opts});
const at=(zoneId='plaza',zoneEpoch=0,extra={})=>({zoneId,zoneEpoch,...entryForZone(zoneId),rotation:0,action:'idle',...extra});

test('canonical regions partition all 278 exact catalog IDs by the four catalog areas, without coordinate fields',()=>{
 const cafes=JSON.parse(readFileSync(new URL('../../public/city/interior/cafes.json',import.meta.url))).cafes;
 const map={'동판교 · 백현동':E,'동판교 · 삼평동':E,'서판교 · 운중동':W,'서판교 · 판교동':W};
 assert.equal(DEFAULT_REGION_ID,E);assert.equal(REGIONS.length,2);assert.equal(new Set(REGIONS.flatMap(r=>r.cafeIds)).size,278);
 for(const cafe of cafes){assert.equal(regionForCafe(cafe).id,map[cafe.area]);assert.equal(regionForCafe(cafe.key).id,map[cafe.area]);}
 assert.equal(cafesForRegion(cafes,E).length+ cafesForRegion(cafes,W).length,278);
 assert.equal(regionForCafe({key:A,area:'서판교 · 판교동'}).id,E);assert.equal(regionForCafe({key:'unknown',area:'동판교 · 백현동'}),null);
 assert.equal(isZoneInRegion(E,A),true);assert.equal(isZoneInRegion(E,C),false);assert.equal(isZoneInRegion('unknown','plaza'),false);
 assert.ok(!/latitude|longitude|\"lat\"|\"lon\"/.test(JSON.stringify(REGIONS)));
 assert.equal((PLAZA_BOUNDS.maxX-PLAZA_BOUNDS.minX)*(PLAZA_BOUNDS.maxZ-PLAZA_BOUNDS.minZ),9*(ROOM_BOUNDS.maxX-ROOM_BOUNDS.minX)*(ROOM_BOUNDS.maxZ-ROOM_BOUNDS.minZ));
});
test('regional preflight is authenticated and empty; wider sharing requires explicit versioned consent',async t=>{
 const d=db(t),a=ok(await join(d),201);await message(d,a.sessionId);
 const pre=ok(await call(d,{user:'bob'}));assert.equal(pre.scope,REGIONAL_SCOPE);assert.equal(pre.regionId,E);assert.equal(pre.roomId,E);assert.deepEqual(pre.participants,[]);assert.deepEqual(pre.messages,[]);assert.equal(pre.joinRequired,true);
 assert.equal((await call(d,{user:null})).status,401);
 for(const body of [{requestId:crypto.randomUUID(),share:true,avatar},{requestId:crypto.randomUUID(),share:true,scope:'cafe-v1',avatar},{requestId:crypto.randomUUID(),share:false,scope:REGIONAL_SCOPE,avatar}])assert.equal((await join(d,{body,user:'bob'})).status,400);
 assert.equal(d.rows('SELECT * FROM room_presence').length,1);assert.equal(d.rows('SELECT * FROM room_receipts').length,2);
 assert.deepEqual(a.self.pose,at());assert.equal(a.self.pose.z,PLAZA_ENTRY.z);assert.match(a.notice,/모든 사람/);
});
test('same-region people starting at different cafes share one roster and chat across plaza and interiors',async t=>{
 const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{user:'bob'}),201);
 ok(await transition(d,a.sessionId,A));ok(await transition(d,b.sessionId,B,1,0,{user:'bob'}));
 const m=ok(await message(d,a.sessionId,{now:T+1100}),201).message;
 const shared=ok(await snapshot(d,b.sessionId,{user:'bob',now:T+1200}));assert.equal(shared.occupancy,2);assert.deepEqual(new Set(shared.participants.map(p=>p.pose.zoneId)),new Set([A,B]));assert.equal(shared.messages[0].id,m.id);
 const plaza=ok(await transition(d,a.sessionId,'plaza',2,1,{now:T+2000}));assert.equal(plaza.self.pose.zoneId,'plaza');assert.equal(plaza.self.pose.zoneEpoch,2);assert.equal(plaza.sessionId,a.sessionId);assert.equal(plaza.messages[0].id,m.id);
 assert.ok(!JSON.stringify(shared).includes('alice'));assert.ok(!JSON.stringify(shared).includes('bob'));assert.ok(!JSON.stringify(shared).includes('author_id'));
});
test('regions isolate reads, messages, moderation, sessions, zones, deletes and old leave',async t=>{
 const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{room:W,user:'bob'}),201),m=ok(await message(d,a.sessionId),201).message;
 const west=ok(await snapshot(d,b.sessionId,{room:W,user:'bob'}));assert.equal(west.messages.length,0);assert.equal(west.participants.length,1);
 assert.equal((await snapshot(d,a.sessionId,{room:W})).data.code,'session_expired');assert.equal((await message(d,a.sessionId,{room:W})).data.code,'session_expired');
 assert.equal((await transition(d,a.sessionId,C)).data.code,'invalid_zone');assert.equal((await transition(d,b.sessionId,A,1,0,{room:W,user:'bob'})).data.code,'invalid_zone');
 assert.equal((await block(d,b.sessionId,a.sessionId,{room:W,user:'bob'})).status,404);assert.equal((await report(d,b.sessionId,m.id,{room:W,user:'bob'})).status,404);
 assert.equal((await call(d,{method:'DELETE',room:W,user:'bob',path:'/messages/'+m.id,body:{sessionId:b.sessionId}})).status,404);
 ok(await call(d,{method:'POST',room:W,path:'/leave',body:{sessionId:a.sessionId}}));ok(await snapshot(d,a.sessionId));
});
test('regional and legacy room data are not migrated, aliased, merged or exposed in either direction',async t=>{
 const d=db(t),old=ok(await legacyJoin(d),201),oldMessage=ok(await message(d,old.sessionId,{room:A}),201).message;
 const oldBob=ok(await legacyJoin(d,{user:'bob'}),201);ok(await report(d,oldBob.sessionId,oldMessage.id,{room:A,user:'bob'}));ok(await block(d,oldBob.sessionId,old.sessionId,{room:A,user:'bob'}));
 const legacyMessages=d.rows('SELECT * FROM room_messages WHERE cafe_id=?',A),legacyBlocks=d.rows('SELECT * FROM room_blocks WHERE cafe_id=?',A),legacyReceipts=d.rows('SELECT * FROM room_receipts WHERE cafe_id=?',A);
 const fresh=ok(await join(d,{now:T+1000}),201);assert.equal(fresh.messages.length,0);assert.equal(fresh.participants.length,1);assert.notEqual(fresh.sessionId,old.sessionId);assert.equal((await snapshot(d,old.sessionId,{room:A,now:T+1000})).status,409);
 const regionalMessage=ok(await message(d,fresh.sessionId,{now:T+3000}),201).message,regionalBob=ok(await join(d,{user:'bob',now:T+3000}),201);assert.equal(regionalBob.participants.length,2);assert.equal(regionalBob.messages[0].id,regionalMessage.id);
 assert.deepEqual(d.rows('SELECT * FROM room_messages WHERE cafe_id=?',A),legacyMessages);assert.deepEqual(d.rows('SELECT * FROM room_blocks WHERE cafe_id=?',A),legacyBlocks);assert.deepEqual(d.rows('SELECT * FROM room_receipts WHERE cafe_id=?',A),legacyReceipts);
 const remove=ok(await call(d,{method:'DELETE',path:'/messages',body:{},now:T+4000}));assert.equal(remove.deleted,1);assert.deepEqual(d.rows('SELECT * FROM room_messages WHERE cafe_id=?',A),legacyMessages);
 const again=ok(await legacyJoin(d,{now:T+5000}),201);assert.equal(again.messages.length,1);assert.equal(again.messages[0].id,oldMessage.id);assert.equal(again.self.pose.zoneId,undefined);
});
test('regional join receipts do not reinterpret old consent or reopen a superseded room',async t=>{
 const d=db(t),requestId=crypto.randomUUID(),body={requestId,share:true,avatar},old=ok(await legacyJoin(d,{body}),201);
 assert.equal((await join(d,{body:{...body,scope:REGIONAL_SCOPE}})).data.code,'request_conflict');ok(await snapshot(d,old.sessionId,{room:A}));
 const regionalBody={requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar},fresh=ok(await join(d,{body:regionalBody}),201);ok(await join(d,{body:regionalBody,now:T+1000}));
 const west=ok(await join(d,{room:W,now:T+2000}),201);assert.equal((await join(d,{body:regionalBody,now:T+3000})).data.code,'session_expired');ok(await snapshot(d,west.sessionId,{room:W,now:T+3000}));assert.notEqual(fresh.sessionId,west.sessionId);
});
test('transition CAS fences old-zone movement regardless of its higher sequence and prevents epoch spoofing',async t=>{
 const d=db(t),a=ok(await join(d),201),entered=ok(await transition(d,a.sessionId,A));assert.equal(entered.self.seq,1);
 for(const pose of [at('plaza',0),at(A,0),at(A,2),at(B,1)]){const denied=await move(d,a.sessionId,pose,999);assert.equal(denied.data.code,'zone_changed');}
 const retained=ok(await snapshot(d,a.sessionId,{now:T+2000}));assert.deepEqual(retained.self.pose,entered.self.pose);assert.equal(retained.self.expiresAt,entered.self.expiresAt);assert.equal(retained.self.seq,1);
 ok(await move(d,a.sessionId,at(A,1,{x:2}),2));const back=ok(await transition(d,a.sessionId,'plaza',3,1,{now:T+3000}));assert.equal(back.self.pose.zoneEpoch,2);
 assert.equal((await move(d,a.sessionId,at(A,1,{x:3}),2147483647,{now:T+4000})).data.code,'zone_changed');assert.equal((await snapshot(d,a.sessionId,{now:T+4000})).data.self.seq,3);
});
test('transition is transactional, monotonic, same-body retry nonextending and first transition may follow join immediately',async t=>{
 const d=db(t),a=ok(await join(d),201),first=ok(await transition(d,a.sessionId,A,1,0,{now:T}));assert.equal(first.self.pose.zoneEpoch,1);
 const retry=ok(await transition(d,a.sessionId,A,1,0,{now:T+10000}));assert.equal(retry.self.expiresAt,first.self.expiresAt);assert.equal(retry.self.updatedAt,T);
 assert.equal((await transition(d,a.sessionId,B,2,1,{now:T+749})).data.code,'movement_rate_limited');assert.equal((await transition(d,a.sessionId,A,2,1,{now:T+750})).data.code,'zone_unchanged');
 const moved=ok(await transition(d,a.sessionId,B,2,1,{now:T+750}));assert.equal(moved.self.pose.zoneEpoch,2);
 assert.equal((await transition(d,a.sessionId,A,1,0,{now:T+11000})).data.code,'zone_changed');assert.equal(d.rows('SELECT * FROM room_receipts').length,1);
 d.failNextBatchAt=1;assert.equal((await transition(d,a.sessionId,'plaza',3,2,{now:T+12000})).status,503);assert.deepEqual((await snapshot(d,a.sessionId,{now:T+12000})).data.self,moved.self);
});
test('concurrent conflicting transitions commit only one zone and old high-sequence transitions cannot resurrect it',async t=>{
 const d=db(t),a=ok(await join(d),201);
 const outcomes=await Promise.all([transition(d,a.sessionId,A,1,0),transition(d,a.sessionId,B,2,0)]);assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409]);
 const current=ok(await snapshot(d,a.sessionId,{now:T+1000}));assert.equal(current.self.pose.zoneEpoch,1);
 assert.equal((await transition(d,a.sessionId,'plaza',999,0,{now:T+2000})).data.code,'zone_changed');assert.equal((await snapshot(d,a.sessionId,{now:T+2000})).data.self.pose.zoneId,current.self.pose.zoneId);
});
test('seat occupancy is scoped to virtual zone and canonical plaza versus cafe seats',async t=>{
 const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{user:'bob'}),201),c=ok(await join(d,{user:'carol'}),201),seat=SEATS[0];
 ok(await transition(d,a.sessionId,A));ok(await transition(d,b.sessionId,B,1,0,{user:'bob'}));ok(await transition(d,c.sessionId,A,1,0,{user:'carol'}));
 const seated={x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'};
 ok(await move(d,a.sessionId,at(A,1,seated),2));ok(await move(d,b.sessionId,at(B,1,seated),2,{user:'bob'}));assert.equal((await move(d,c.sessionId,at(A,1,seated),2,{user:'carol'})).data.code,'seat_occupied');
 ok(await transition(d,a.sessionId,'plaza',3,1,{now:T+3000}));ok(await move(d,c.sessionId,at(A,1,seated),2,{user:'carol',now:T+3000}));
 assert.equal((await move(d,a.sessionId,at('plaza',2,seated),4,{now:T+4000})).data.code,'invalid_seat');
 const bench=PLAZA_SEATS[0];ok(await move(d,a.sessionId,at('plaza',2,{x:bench.x,z:bench.z,rotation:bench.rotation,action:'sit'}),4,{now:T+4000}));
});
test('parallel plaza seating admits one occupant and expired occupancy does not block a new seat',async t=>{
 const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{user:'bob'}),201),seat=PLAZA_SEATS[0],pose=at('plaza',0,{x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'});
 const results=await Promise.all([move(d,a.sessionId,pose),move(d,b.sessionId,pose,1,{user:'bob'})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const fresh=ok(await join(d,{user:'carol',now:T+2000+PRESENCE_TTL}),201);ok(await move(d,fresh.sessionId,pose,1,{user:'carol',now:T+3000+PRESENCE_TTL}));
});
test('regional bounds, fields, destination allowlist, pose and scope are rejected before storage',async()=>{
 let calls=0;const poison={prepare(){calls++;throw Error('no');},batch(){calls++;throw Error('no');}},sessionId=crypto.randomUUID();
 const badPoses=[at('plaza',0,{x:33.01}),at('plaza',0,{z:-24.01}),at(A,0,{x:11.01}),at(A,0,{z:-8.01}),at(C,0),at('unknown',0),at('plaza',-1),at('plaza',1.1),at('plaza','0'),at('plaza',0,{x:null}),at('plaza',0,{gps:[37,127]}),at('plaza',0,{latitude:37}),{x:0,z:0,rotation:0,action:'idle'},at('plaza',0,{action:'fly'})];
 for(const pose of badPoses)assert.equal((await move(poison,sessionId,pose)).status,400,JSON.stringify(pose));
 for(const body of [{sessionId,seq:1,zoneEpoch:0,zoneId:C},{sessionId,seq:1,zoneEpoch:0,zoneId:A,x:1},{sessionId,seq:1,zoneEpoch:-1,zoneId:A},{sessionId,seq:0,zoneEpoch:0,zoneId:A}])assert.equal((await call(poison,{method:'POST',path:'/transition',body})).status,400);
 assert.equal((await call(poison,{room:'pangyo-all'})).status,404);assert.equal((await transition(poison,sessionId,A,1,0,{room:A})).status,404);assert.equal(calls,0);
});
test('regional report and block apply throughout all zones but never affect legacy or another region',async t=>{
 const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{user:'bob'}),201),c=ok(await join(d,{user:'carol'}),201);ok(await transition(d,a.sessionId,A));ok(await transition(d,b.sessionId,B,1,0,{user:'bob'}));
 const m=ok(await message(d,a.sessionId,{now:T+1000}),201).message;ok(await report(d,c.sessionId,m.id,{user:'carol',now:T+1000}));assert.equal((await snapshot(d,c.sessionId,{user:'carol',now:T+1000})).data.messages.length,0);assert.equal((await snapshot(d,b.sessionId,{user:'bob',now:T+1000})).data.messages.length,1);
 const blocked=ok(await block(d,b.sessionId,a.sessionId,{user:'bob',now:T+1000}));assert.match(blocked.notice,/모든 카페/);
 ok(await transition(d,a.sessionId,'plaza',2,1,{now:T+2000}));const bs=ok(await snapshot(d,b.sessionId,{user:'bob',now:T+2000}));assert.equal(bs.participants.some(p=>p.id===a.sessionId),false);assert.equal(bs.messages.length,0);assert.equal(bs.occupancy,3);
 const ar=ok(await join(d,{now:T+3000}),201);assert.equal((await snapshot(d,b.sessionId,{user:'bob',now:T+3000})).data.participants.some(p=>p.id===ar.sessionId),false);
 const aw=ok(await join(d,{room:W,now:T+4000}),201);ok(await join(d,{room:W,user:'bob',now:T+4000}),201);assert.equal((await snapshot(d,aw.sessionId,{room:W,now:T+4000})).data.participants.length,2);
});
test('regional lease expires on transitions and messages, retries never renew it and privacy deletion remains available',async t=>{
 const d=db(t),a=ok(await join(d),201),m=ok(await message(d,a.sessionId),201).message;d.sqlite.prepare('UPDATE room_maintenance SET next_at=?').run(T+999999);
 const now=T+PRESENCE_TTL;assert.equal((await transition(d,a.sessionId,A,1,0,{now})).data.code,'session_expired');assert.equal((await move(d,a.sessionId,at(),1,{now})).data.code,'session_expired');assert.equal((await message(d,a.sessionId,{now})).data.code,'session_expired');assert.equal((await snapshot(d,a.sessionId,{now})).data.code,'session_expired');
 assert.equal(ok(await call(d,{method:'DELETE',path:'/messages',body:{},now})).deleted,1);assert.equal(d.rows('SELECT * FROM room_messages WHERE id=?',m.id).length,0);
});
test('regional message limits, retries and ownership deletion retain the old account-scoped safeguards',async t=>{
 const d=db(t),a=ok(await join(d),201),body={sessionId:a.sessionId,requestId:crypto.randomUUID(),text:'계속 이어지는 지역 대화'},m=ok(await message(d,a.sessionId,{body}),201).message;
 const retry=ok(await message(d,a.sessionId,{body,now:T+1000})).message;assert.deepEqual(retry,m);assert.equal((await message(d,a.sessionId,{now:T+1999})).status,429);
 const insert=d.sqlite.prepare('INSERT INTO room_receipts VALUES(?,?,?,?,?,?,?)');for(let i=0;i<199;i++)insert.run('alice',crypto.randomUUID(),A,'message',crypto.randomUUID(),'hash',T-120000);
 assert.equal((await message(d,a.sessionId,{now:T+2000})).status,429);ok(await message(d,a.sessionId,{body,now:T+2000}));
 ok(await call(d,{method:'DELETE',path:'/messages/'+m.id,body:{sessionId:a.sessionId},now:T+2000}));assert.equal((await message(d,a.sessionId,{body,now:T+3000})).data.code,'message_retired');
 assert.equal(d.rows('SELECT expires_at FROM room_presence')[0].expires_at,T+PRESENCE_TTL);assert.equal(m.expiresAt,T+MESSAGE_TTL);
});

test('study is a canonical indoor zone in both regions, not a new room or cafe alias',()=>{
  assert.equal(STUDY_ZONE_ID,'study');
  for(const region of REGIONS){
    assert.equal(isZoneInRegion(region.id,STUDY_ZONE_ID),true);
    assert.equal(isZoneInRegion(region.id,'plaza'),true);
    for(const area of OPEN_CAFE_AREAS)assert.equal(isZoneInRegion(region.id,area.id),false);
  }
  assert.equal(getRegion(STUDY_ZONE_ID),null);
  assert.equal(regionForCafe(STUDY_ZONE_ID),null);
  assert.equal(isZoneInRegion('unknown',STUDY_ZONE_ID),false);
  assert.equal(isZoneInRegion(E,{key:A}),false);
  assert.equal(boundsForZone(STUDY_ZONE_ID),ROOM_BOUNDS);
  assert.equal(seatsForZone(STUDY_ZONE_ID),SEATS);
  assert.equal(SEATS.length,16);
  assert.equal(OPEN_CAFE_SEATS.length,56);
  assert.equal(PLAZA_SEATS.length,68);
  assert.equal(seatsForZone('plaza'),PLAZA_SEATS);
});

test('study entry and return preserve the regional identity, shared chat and single join',async t=>{
  const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{user:'bob'}),201);
  const entered=ok(await transition(d,a.sessionId,STUDY_ZONE_ID,1,0,{now:T}));
  assert.deepEqual(entered.self.pose,at(STUDY_ZONE_ID,1));
  assert.equal(entered.sessionId,a.sessionId);
  assert.equal(entered.self.label,a.self.label);
  assert.equal(entered.scope,REGIONAL_SCOPE);
  const m=ok(await message(d,a.sessionId,{now:T+100}),201).message;
  const plaza=ok(await snapshot(d,b.sessionId,{user:'bob',now:T+100}));
  assert.deepEqual(new Set(plaza.participants.map(p=>p.pose.zoneId)),new Set(['plaza',STUDY_ZONE_ID]));
  assert.equal(plaza.messages[0].id,m.id);
  assert.equal(plaza.occupancy,2);
  const returned=ok(await transition(d,a.sessionId,'plaza',2,1,{now:T+1000}));
  assert.deepEqual(returned.self.pose,at('plaza',2));
  assert.equal(returned.sessionId,a.sessionId);
  assert.equal(returned.self.label,a.self.label);
  assert.equal(returned.messages[0].id,m.id);
  assert.equal(returned.self.createdAt,a.self.createdAt);
  assert.equal(d.rows("SELECT * FROM room_receipts WHERE viewer_id='alice' AND kind='join'").length,1);
  assert.equal(d.rows('SELECT * FROM room_presence').length,2);
});

test('all four open cafe areas share plaza movement, roster, chat and occupied seats without another join',async t=>{
  const d=db(t),users=['alice','bob','carol','dana'],sessions=[];
  for(let i=0;i<OPEN_CAFE_AREAS.length;i++){
    const user=users[i],area=OPEN_CAFE_AREAS[i],joined=ok(await join(d,{user}),201);
    sessions.push(joined);
    ok(await move(d,joined.sessionId,at('plaza',0,area.target),1,{user,now:T+1000}));
  }
  const m=ok(await message(d,sessions[0].sessionId,{now:T+1100}),201).message;
  for(let i=0;i<sessions.length;i++){
    const shared=ok(await snapshot(d,sessions[i].sessionId,{user:users[i],now:T+1100}));
    assert.equal(shared.participants.length,4);
    assert.equal(shared.occupancy,4);
    assert.equal(shared.messages[0].id,m.id);
    assert.deepEqual(new Set(shared.participants.map(p=>p.pose.zoneId)),new Set(['plaza']));
    assert.ok(shared.participants.every(p=>p.pose.zoneEpoch===0));
    assert.deepEqual(shared.participants.map(p=>[p.pose.x,p.pose.z]).sort(),OPEN_CAFE_AREAS.map(a=>[a.target.x,a.target.z]).sort());
  }
  for(let i=0;i<sessions.length;i++){
    const seat=OPEN_CAFE_SEATS.find(s=>s.areaId===OPEN_CAFE_AREAS[i].id);
    ok(await move(d,sessions[i].sessionId,at('plaza',0,{x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'}),2,{user:users[i],now:T+2000}));
  }
  const occupied=OPEN_CAFE_SEATS[0],before=ok(await snapshot(d,sessions[1].sessionId,{user:'bob',now:T+3000})).self;
  const denied=await move(d,sessions[1].sessionId,at('plaza',0,{x:occupied.x,z:occupied.z,rotation:occupied.rotation,action:'sit'}),3,{user:'bob',now:T+3000});
  assert.equal(denied.data.code,'seat_occupied');
  assert.deepEqual(ok(await snapshot(d,sessions[1].sessionId,{user:'bob',now:T+3000})).self,before);
  assert.equal(d.rows("SELECT * FROM room_receipts WHERE kind='join'").length,4);
  assert.ok(d.rows('SELECT pose FROM room_presence').every(row=>JSON.parse(row.pose).zoneEpoch===0));
});

test('all open cafe seats are canonical plaza seats, and a shared study ID still isolates regions',async t=>{
  const d=db(t),a=ok(await join(d),201);
  for(const [i,seat] of OPEN_CAFE_SEATS.entries()){
    ok(await move(d,a.sessionId,at('plaza',0,{x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'}),i+1,{now:T+(i+1)*1000}));
  }
  const afterSeats=OPEN_CAFE_SEATS.length+1;
  const b=ok(await join(d,{room:W,user:'bob',now:T+afterSeats*1000}),201);
  const c=ok(await join(d,{user:'carol',now:T+afterSeats*1000}),201);
  ok(await transition(d,a.sessionId,STUDY_ZONE_ID,afterSeats,0,{now:T+afterSeats*1000}));
  ok(await transition(d,b.sessionId,STUDY_ZONE_ID,1,0,{room:W,user:'bob',now:T+afterSeats*1000}));
  ok(await transition(d,c.sessionId,STUDY_ZONE_ID,1,0,{user:'carol',now:T+afterSeats*1000}));
  const seat=SEATS[0],pose=at(STUDY_ZONE_ID,1,{x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'});
  const contenders=await Promise.all([
    move(d,a.sessionId,pose,afterSeats+1,{now:T+(afterSeats+1)*1000}),
    move(d,c.sessionId,pose,2,{user:'carol',now:T+(afterSeats+1)*1000}),
  ]);
  assert.deepEqual(contenders.map(r=>r.status).sort(),[200,409]);
  ok(await move(d,b.sessionId,pose,2,{room:W,user:'bob',now:T+(afterSeats+1)*1000}));
  const eastMessage=ok(await message(d,a.sessionId,{now:T+(afterSeats+1)*1000}),201).message;
  const east=ok(await snapshot(d,a.sessionId,{now:T+(afterSeats+2)*1000}));
  const west=ok(await snapshot(d,b.sessionId,{room:W,user:'bob',now:T+(afterSeats+2)*1000}));
  assert.equal(east.participants.length,2);
  assert.equal(west.participants.length,1);
  assert.equal(west.messages.length,0);
  assert.equal((await snapshot(d,a.sessionId,{room:W,now:T+(afterSeats+2)*1000})).data.code,'session_expired');
  assert.equal((await block(d,b.sessionId,a.sessionId,{room:W,user:'bob',now:T+(afterSeats+2)*1000})).status,404);
  assert.equal((await report(d,b.sessionId,eastMessage.id,{room:W,user:'bob',now:T+(afterSeats+2)*1000})).status,404);
  assert.equal((await call(d,{method:'DELETE',room:W,user:'bob',path:'/messages/'+eastMessage.id,body:{sessionId:b.sessionId},now:T+(afterSeats+2)*1000})).status,404);
});

test('adding study never remaps historical regional cafe poses or merges legacy room records',async t=>{
  const d=db(t),old=ok(await join(d),201),study=ok(await join(d,{user:'bob'}),201);
  ok(await transition(d,old.sessionId,A));
  const seat=SEATS[0],seated={x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'};
  ok(await move(d,old.sessionId,at(A,1,seated),2));
  const regionalMessage=ok(await message(d,old.sessionId,{now:T+2000}),201).message;
  const legacy=ok(await legacyJoin(d,{user:'carol',now:T+2000}),201);
  const legacyMessage=ok(await message(d,legacy.sessionId,{room:A,user:'carol',now:T+2000}),201).message;
  const oldPresence=d.rows("SELECT * FROM room_presence WHERE viewer_id='alice'");
  const oldMessages=d.rows('SELECT * FROM room_messages WHERE cafe_id=?',A);
  const oldReceipts=d.rows('SELECT * FROM room_receipts WHERE cafe_id=?',A);
  ok(await transition(d,study.sessionId,STUDY_ZONE_ID,1,0,{user:'bob',now:T+3000}));
  ok(await move(d,study.sessionId,at(STUDY_ZONE_ID,1,seated),2,{user:'bob',now:T+4000}));
  const shared=ok(await snapshot(d,study.sessionId,{user:'bob',now:T+4000}));
  assert.deepEqual(new Set(shared.participants.map(p=>p.pose.zoneId)),new Set([A,STUDY_ZONE_ID]));
  assert.deepEqual(shared.messages.map(m=>m.id),[regionalMessage.id]);
  assert.deepEqual(d.rows("SELECT * FROM room_presence WHERE viewer_id='alice'"),oldPresence);
  assert.deepEqual(d.rows('SELECT * FROM room_messages WHERE cafe_id=?',A),oldMessages);
  assert.deepEqual(d.rows('SELECT * FROM room_receipts WHERE cafe_id=?',A),oldReceipts);
  const legacySnapshot=ok(await snapshot(d,legacy.sessionId,{room:A,user:'carol',now:T+4000}));
  assert.deepEqual(legacySnapshot.messages.map(m=>m.id),[legacyMessage.id]);
  assert.equal(legacySnapshot.self.pose.zoneId,undefined);
  assert.equal(legacySnapshot.participants.length,1);
  const returned=ok(await transition(d,old.sessionId,'plaza',3,1,{now:T+5000}));
  assert.equal(returned.self.pose.zoneEpoch,2);
  assert.equal(returned.sessionId,old.sessionId);
});

test('study and open-area malformed poses, destination IDs, consent and guest access fail before storage',async()=>{
  let calls=0;
  const poison={prepare(){calls++;throw Error('no storage');},batch(){calls++;throw Error('no storage');}},sessionId=crypto.randomUUID();
  for(const zoneId of [null,0,{},[],{key:A},'Study','study/',' study','study ','pangyo-east-study','unknown',C,...OPEN_CAFE_AREAS.map(a=>a.id)]){
    assert.equal((await transition(poison,sessionId,zoneId)).status,400,JSON.stringify(zoneId));
    assert.equal((await move(poison,sessionId,at(zoneId))).status,400,JSON.stringify(zoneId));
  }
  for(const extra of [{x:11.01},{x:-11.01},{z:8.01},{z:-8.01},{x:null},{x:'0'},{zoneEpoch:1.5},{zoneEpoch:-1},{areaId:'west-1'},{x:0,z:0,action:'sit'}]){
    assert.equal((await move(poison,sessionId,at(STUDY_ZONE_ID,0,extra))).status,400,JSON.stringify(extra));
  }
  const seat=OPEN_CAFE_SEATS[0];
  assert.equal((await move(poison,sessionId,at(STUDY_ZONE_ID,0,{x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'}))).status,400);
  assert.equal((await transition(poison,sessionId,STUDY_ZONE_ID,1,0,{user:null})).status,401);
  assert.equal((await join(poison,{body:{requestId:crypto.randomUUID(),share:true,avatar}})).data.code,'missing_field');
  assert.equal((await join(poison,{body:{requestId:crypto.randomUUID(),share:true,scope:'study',avatar}})).data.code,'consent_required');
  assert.equal((await call(poison,{room:STUDY_ZONE_ID})).status,404);
  assert.equal((await transition(poison,sessionId,STUDY_ZONE_ID,1,0,{room:A})).status,404);
  assert.equal(calls,0);
});

test('late study and plaza callbacks cannot rewind an epoch, reuse a sequence or renew a lease',async t=>{
  const d=db(t),a=ok(await join(d),201),entered=ok(await transition(d,a.sessionId,STUDY_ZONE_ID,1,0,{now:T}));
  const retry=ok(await transition(d,a.sessionId,STUDY_ZONE_ID,1,0,{now:T+5000}));
  assert.deepEqual(retry.self,entered.self);
  assert.equal((await transition(d,a.sessionId,'plaza',2,1,{now:T+749})).data.code,'movement_rate_limited');
  const moved=ok(await move(d,a.sessionId,at(STUDY_ZONE_ID,1,{x:2}),2,{now:T+6000}));
  const duplicate=ok(await move(d,a.sessionId,at(STUDY_ZONE_ID,1,{x:3}),2,{now:T+7000}));
  assert.equal(duplicate.expiresAt,moved.expiresAt);
  assert.equal(duplicate.duplicate,true);
  const returned=ok(await transition(d,a.sessionId,'plaza',3,1,{now:T+8000}));
  const unchanged=await transition(d,a.sessionId,'plaza',4,2,{now:T+9000});
  assert.equal(unchanged.data.code,'zone_unchanged');
  for(const oldPose of [at('plaza',0),at(STUDY_ZONE_ID,1),at(STUDY_ZONE_ID,2),at('plaza',3)]){
    assert.equal((await move(d,a.sessionId,oldPose,2147483647,{now:T+10000})).data.code,'zone_changed');
  }
  for(const [zoneId,seq,epoch] of [[STUDY_ZONE_ID,1,0],['plaza',3,0],[STUDY_ZONE_ID,999,1]]){
    assert.equal((await transition(d,a.sessionId,zoneId,seq,epoch,{now:T+11000})).data.code,'zone_changed');
  }
  assert.deepEqual(ok(await snapshot(d,a.sessionId,{now:T+11000})).self,returned.self);
  const reentered=ok(await transition(d,a.sessionId,STUDY_ZONE_ID,4,2,{now:T+12000}));
  assert.equal(reentered.self.pose.zoneEpoch,3);
  assert.equal((await transition(d,a.sessionId,'plaza',3,1,{now:T+13000})).data.code,'zone_changed');
  assert.equal((await move(d,a.sessionId,at(STUDY_ZONE_ID,1),999,{now:T+13000})).data.code,'zone_changed');
  assert.deepEqual(ok(await snapshot(d,a.sessionId,{now:T+13000})).self,reentered.self);
  assert.equal(d.rows('SELECT * FROM room_receipts').length,1);
  const expiry=reentered.self.expiresAt;
  assert.equal((await transition(d,a.sessionId,'plaza',5,3,{now:expiry})).data.code,'session_expired');
  assert.equal((await move(d,a.sessionId,at(STUDY_ZONE_ID,3),5,{now:expiry})).data.code,'session_expired');
});

test('study shares regional moderation and owner deletion without changing chat TTL or renewing presence',async t=>{
  const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{user:'bob'}),201),c=ok(await join(d,{user:'carol'}),201);
  ok(await transition(d,a.sessionId,STUDY_ZONE_ID));
  const original=ok(await snapshot(d,a.sessionId,{now:T+1000})).self;
  const m=ok(await message(d,a.sessionId,{now:T+2000}),201).message;
  assert.equal(m.expiresAt,T+2000+MESSAGE_TTL);
  ok(await report(d,c.sessionId,m.id,{user:'carol',now:T+2000}));
  assert.equal(ok(await snapshot(d,c.sessionId,{user:'carol',now:T+2000})).messages.length,0);
  assert.equal(ok(await snapshot(d,b.sessionId,{user:'bob',now:T+2000})).messages.length,1);
  ok(await block(d,b.sessionId,a.sessionId,{user:'bob',now:T+2000}));
  assert.equal(ok(await snapshot(d,b.sessionId,{user:'bob',now:T+2000})).participants.some(p=>p.id===a.sessionId),false);
  assert.equal(ok(await snapshot(d,b.sessionId,{user:'bob',now:T+2000})).messages.length,0);
  assert.deepEqual(ok(await snapshot(d,a.sessionId,{now:T+2000})).self,original);
  assert.equal((await call(d,{method:'DELETE',path:'/messages/'+m.id,user:'carol',body:{sessionId:c.sessionId},now:T+2000})).status,404);
  const expiry=original.expiresAt;
  assert.equal((await message(d,a.sessionId,{now:expiry})).data.code,'session_expired');
  const removed=ok(await call(d,{method:'DELETE',path:'/messages',body:{},now:expiry}));
  assert.equal(removed.deleted,1);
  assert.equal(d.rows('SELECT * FROM room_reports WHERE message_id=?',m.id).length,0);
});

test('a private filtered regional roster distinguishes visibility from total participation',async t=>{
 const d=db(t),a=ok(await join(d),201);
 const solo=ok(await snapshot(d,a.sessionId));assert.equal(solo.occupancy,1);
 const b=ok(await join(d,{user:'bob',now:T+1}),201);
 const both=ok(await snapshot(d,a.sessionId,{now:T+2}));
 assert.equal(both.occupancy,2);assert.equal(both.participants.length,2);
 ok(await block(d,a.sessionId,b.sessionId,{now:T+3}));
 const filtered=ok(await snapshot(d,a.sessionId,{now:T+4}));
 assert.equal(filtered.occupancy,2);assert.deepEqual(filtered.participants.map(p=>p.id),[a.sessionId]);
 const s=readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 const nodes={'#peopleJoin':{},'#peopleEntryHint':{},'#peopleSoloGreeting':{hidden:true,disabled:true},'#chatInput':{disabled:false,readOnly:false}};
 const sandbox={$$:()=>[],$:id=>nodes[id],document:{hidden:false},navigator:{onLine:true},sendBusy:false,network:{cafeId:E,sessionId:a.sessionId,selfExpiresAt:solo.self.expiresAt,serverNow:()=>T+4},selectedRegion:{id:E}};
 vm.createContext(sandbox);vm.runInContext(s.slice(s.indexOf('function roomPresence('),s.indexOf('function renderConnection('))+s.slice(s.indexOf('function renderPeopleEntry('),s.indexOf('function participateFromPeople(')),sandbox);
 const hint=data=>{sandbox.snapshot=data;sandbox.renderPeopleEntry('live');return nodes['#peopleEntryHint'].textContent;};
 assert.match(hint(solo),/나만 참여 중/);assert.equal(nodes['#peopleSoloGreeting'].hidden,false);
 assert.match(hint(both),/직접 보내야/);assert.equal(nodes['#peopleSoloGreeting'].hidden,true);
 const visible=hint(filtered);
 assert.match(visible,/목록에는 나만 보여요/);
 assert.doesNotMatch(visible,/나만 참여|차단|bob|2명/);assert.equal(nodes['#peopleSoloGreeting'].hidden,true);
 assert.equal(nodes['#peopleJoin'].hidden,true);
});
