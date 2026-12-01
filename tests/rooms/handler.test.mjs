import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SQLiteD1} from '../status/sqlite-d1.mjs';
import {handleRoomsRequest} from '../../lib/rooms/handler.mjs';
import {CAFE_IDS} from '../../lib/plans/cafe-catalog.mjs';
import {PRESENCE_TTL,MESSAGE_TTL,ENTRY} from '../../lib/rooms/core.mjs';
const T=Date.parse('2026-11-06T10:00:00Z'),[A,B]=[...CAFE_IDS];
const av={color:'mint',accessory:'none',hair:'short'},pos={...ENTRY};
function db(t){const d=new SQLiteD1();d.sqlite.exec(readFileSync(new URL('../../drizzle/0005_goofy_madame_hydra.sql',import.meta.url),'utf8'));d.sqlite.exec(readFileSync(new URL('../../drizzle/0006_tidy_unus.sql',import.meta.url),'utf8'));t.after(()=>d.close());return d;}
async function call(d,{method='GET',room=A,path='',user='viewer-a',body={},now=T,headers={},raw,query=''}={}) {
  const request=new Request('https://site.test/api/rooms/'+room+path+query,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(method!=='GET'?{origin:'https://site.test','content-type':'application/json'}:{}),...headers},...(method!=='GET'?{body:raw??JSON.stringify(body)}:{})});
  const r=await handleRoomsRequest(request,d,now);return {status:r.status,data:await r.json(),headers:r.headers};
}
const join=(d,opts={})=>call(d,{method:'POST',path:'/join',body:{requestId:crypto.randomUUID(),share:true,avatar:av},...opts});
const get=(d,sessionId,opts={})=>call(d,{query:'?sessionId='+sessionId,...opts});
const move=(d,sessionId,seq=1,opts={})=>call(d,{method:'POST',path:'/presence',now:T+1000,body:{sessionId,seq,pose:pos,avatar:av},...opts});
const message=(d,sessionId,opts={})=>call(d,{method:'POST',path:'/messages',body:{sessionId,requestId:crypto.randomUUID(),text:'안녕하세요, 오늘 커피 맛있네요!'},...opts});
const leave=(d,sessionId,opts={})=>call(d,{method:'POST',path:'/leave',body:{sessionId},...opts});
const report=(d,sessionId,id,opts={})=>call(d,{method:'POST',path:`/messages/${id}/report`,body:{sessionId,reason:'spam'},...opts});
const block=(d,sessionId,id,opts={})=>call(d,{method:'POST',path:`/participants/${id}/block`,body:{sessionId},...opts});
const del=(d,sessionId,id,opts={})=>call(d,{method:'DELETE',path:`/messages/${id}`,body:{sessionId},...opts});
function assertOk(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data;}

test('canonical catalog contains exactly the278 unchanged public cafe keys',()=>{const data=JSON.parse(readFileSync(new URL('../../public/city/cafes/cafes.json',import.meta.url)));assert.equal(CAFE_IDS.size,278);assert.deepEqual([...CAFE_IDS],data.cafes.map(x=>x.key));});
test('identity preflight shares no participant/chat; guests touch no database',async t=>{
  const d=db(t);const a=assertOk(await join(d),201);await message(d,a.sessionId);
  const pre=assertOk(await call(d,{user:'viewer-b'}));assert.equal(pre.occupancy,1);assert.equal(pre.self,null);assert.deepEqual(pre.participants,[]);assert.deepEqual(pre.messages,[]);assert.equal(pre.joinRequired,true);
  let calls=0;const poisoned={prepare(){calls++;throw Error('must not touch storage');},batch(){calls++;throw Error('must not touch storage');}};
  for(const path of ['', '/join','/presence','/leave','/messages'])assert.equal((await call(poisoned,{user:null,path,method:path?'POST':'GET'})).status,401);
  assert.equal(calls,0);assert.equal((await call(d,{user:'unsafe user'})).status,401);
});
test('shared snapshot contains only ephemeral IDs and allowlisted fields; no-store',async t=>{
  const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{user:'viewer-b'}),201);
  assert.equal(a.capacity,200);assert.equal(a.pollAfterMs,2000);assert.equal(a.presenceTtlMs,45000);assert.equal(a.self.pose.z,6.8);
  const m=assertOk(await message(d,a.sessionId),201).message;
  const r=await get(d,b.sessionId,{user:'viewer-b'});assertOk(r);assert.equal(r.data.participants.length,2);assert.equal(r.data.occupancy,2);assert.equal(r.data.messages[0].id,m.id);assert.equal(r.data.messages[0].own,false);
  assert.equal(r.data.participants.filter(p=>p.own).length,1);assert.ok(!JSON.stringify(r.data).includes('viewer-'));assert.ok(!JSON.stringify(r.data).includes('author'));assert.match(r.headers.get('cache-control'),/no-store/);
  assert.deepEqual(Object.keys(r.data.messages[0]).sort(),['id','presenceId','label','text','createdAt','expiresAt','own'].sort());
});
test('all reads and mutations isolate channels and reject foreign session IDs',async t=>{
  const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{room:B,user:'viewer-b'}),201),c=assertOk(await join(d,{user:'viewer-c'}),201),m=assertOk(await message(d,a.sessionId),201).message;
  assert.equal((await get(d,b.sessionId,{user:'viewer-b',room:B})).data.messages.length,0);
  assert.equal((await get(d,a.sessionId,{user:'viewer-b'})).status,409);
  assert.equal((await get(d,a.sessionId,{room:B})).status,409);
  assert.equal((await move(d,a.sessionId,1,{room:B})).status,409);
  assert.equal((await message(d,a.sessionId,{room:B})).status,409);
  assert.equal((await del(d,b.sessionId,m.id,{room:B,user:'viewer-b'})).status,404);
  assert.equal((await report(d,b.sessionId,m.id,{room:B,user:'viewer-b'})).status,404);
  assert.equal((await block(d,b.sessionId,a.sessionId,{room:B,user:'viewer-b'})).status,404);
  assert.equal((await del(d,c.sessionId,m.id,{user:'viewer-c'})).status,404);
  assertOk(await leave(d,a.sessionId,{room:B}));assert.equal((await get(d,a.sessionId)).status,200);
  assert.equal(d.rows('SELECT * FROM room_reports').length,0);assert.equal(d.rows('SELECT * FROM room_blocks').length,0);
});
test('switch is atomic, rotates pseudonym ID, ignores old leave/heartbeat and old join retry',async t=>{
  const d=db(t),requestId=crypto.randomUUID(),body={requestId,share:true,avatar:av};
  const a=assertOk(await join(d,{body}),201),retry=assertOk(await join(d,{body,now:T+10000}));assert.equal(retry.sessionId,a.sessionId);assert.equal(retry.self.expiresAt,a.self.expiresAt);
  const b=assertOk(await join(d,{room:B,now:T+10001}),201);assert.notEqual(b.sessionId,a.sessionId);assert.equal(d.rows('SELECT * FROM room_presence').length,1);
  assert.equal((await join(d,{body,now:T+10002})).status,409);assert.equal((await get(d,a.sessionId,{now:T+10002})).status,409);
  assert.equal((await move(d,a.sessionId,99,{now:T+10002})).status,409);assertOk(await leave(d,a.sessionId,{now:T+10002}));assertOk(await get(d,b.sessionId,{room:B,now:T+10002}));
  assert.equal((await call(d,{user:'other',now:T+10002})).data.occupancy,0);
});
test('sequence, rate and duplicate movement never rewind pose or renew lease',async t=>{
  const d=db(t),a=assertOk(await join(d),201);
  assert.equal((await move(d,a.sessionId,1,{now:T+749})).status,429);
  const r=assertOk(await move(d,a.sessionId,2,{now:T+1000,body:{sessionId:a.sessionId,seq:2,pose:{...pos,x:2},avatar:av}}));
  assert.equal(r.seq,2);const duplicate=assertOk(await move(d,a.sessionId,2,{now:T+2000}));assert.equal(duplicate.expiresAt,r.expiresAt);assert.equal(duplicate.updatedAt,T+1000);
  assertOk(await move(d,a.sessionId,1,{now:T+3000}));assert.equal((await get(d,a.sessionId,{now:T+3000})).data.self.pose.x,2);
  assert.equal(d.rows('SELECT * FROM room_receipts').length,1);assertOk(await move(d,a.sessionId,3,{now:T+16000}));assert.equal((await get(d,a.sessionId,{now:T+45000})).status,200);
});
test('expiry boundary is enforced on every action without depending on physical cleanup',async t=>{
  const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{user:'viewer-b'}),201),m=assertOk(await message(d,a.sessionId),201).message,now=T+PRESENCE_TTL;
  // Prevent cleanup, proving SQL guards independently protect stale sessions.
  d.sqlite.prepare('UPDATE room_maintenance SET next_at=?').run(now+9999999);
  assert.equal((await get(d,a.sessionId,{now:now-1})).status,200);
  for(const r of [await get(d,a.sessionId,{now}),await move(d,a.sessionId,1,{now}),await message(d,a.sessionId,{now}),await del(d,a.sessionId,m.id,{now}),await report(d,b.sessionId,m.id,{user:'viewer-b',now}),await block(d,b.sessionId,a.sessionId,{user:'viewer-b',now})])assert.equal(r.status,409,JSON.stringify(r));
  assert.equal((await call(d,{now})).data.occupancy,0);assert.equal(d.rows('SELECT * FROM room_presence').length,2);
});
test('duplicate message ID keeps original content/expiry, conflict cannot mutate, deleted retry cannot repost',async t=>{
  const d=db(t),a=assertOk(await join(d),201),body={sessionId:a.sessionId,requestId:crypto.randomUUID(),text:'반가워요'};
  const m=assertOk(await message(d,a.sessionId,{body}),201).message;
  const retry=assertOk(await message(d,a.sessionId,{body,now:T+10000})).message;assert.deepEqual(retry,m);
  assert.equal((await message(d,a.sessionId,{body:{...body,text:'변경한 대화'},now:T+11000})).status,409);
  assertOk(await del(d,a.sessionId,m.id,{now:T+12000}));assert.equal((await message(d,a.sessionId,{body,now:T+13000})).data.code,'message_retired');assert.equal(d.rows('SELECT * FROM room_messages').length,0);
});
test('report is private, idempotent and cascades on owner delete',async t=>{
  const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{user:'viewer-b'}),201),c=assertOk(await join(d,{user:'viewer-c'}),201),m=assertOk(await message(d,a.sessionId),201).message;
  assert.equal((await report(d,a.sessionId,m.id)).status,404);assertOk(await report(d,b.sessionId,m.id,{user:'viewer-b'}));assertOk(await report(d,b.sessionId,m.id,{user:'viewer-b',now:T+1000}));
  assert.equal(d.rows('SELECT * FROM room_reports')[0].created_at,T);assert.equal((await get(d,b.sessionId,{user:'viewer-b'})).data.messages.length,0);assert.equal((await get(d,c.sessionId,{user:'viewer-c'})).data.messages.length,1);
  assertOk(await del(d,a.sessionId,m.id));assert.equal(d.rows('SELECT * FROM room_reports').length,0);
});
test('block is symmetric, channel-only, nonextending and affects chat+presence including rejoin',async t=>{
  const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{user:'viewer-b'}),201),c=assertOk(await join(d,{user:'viewer-c'}),201);await message(d,a.sessionId);await message(d,b.sessionId,{user:'viewer-b'});
  const blocked=assertOk(await block(d,b.sessionId,a.sessionId,{user:'viewer-b'}));const retry=assertOk(await block(d,b.sessionId,a.sessionId,{user:'viewer-b',now:T+10000}));assert.equal(blocked.expiresAt,retry.expiresAt);
  for(const [sessionId,user] of [[a.sessionId,'viewer-a'],[b.sessionId,'viewer-b']]){const r=assertOk(await get(d,sessionId,{user}));assert.equal(r.participants.length,2);assert.equal(r.messages.length,1);assert.equal(r.messages[0].own,true);assert.equal(r.occupancy,3);}
  assert.equal((await get(d,c.sessionId,{user:'viewer-c'})).data.messages.length,2);
  const a2=assertOk(await join(d,{now:T+11000}),201);assert.equal((await get(d,b.sessionId,{user:'viewer-b',now:T+11000})).data.participants.some(p=>p.id===a2.sessionId),false);
  const aa=assertOk(await join(d,{room:B,now:T+12000}),201),bb=assertOk(await join(d,{room:B,user:'viewer-b',now:T+12000}),201);assert.equal((await get(d,bb.sessionId,{room:B,user:'viewer-b',now:T+12000})).data.participants.length,2);assertOk(await get(d,aa.sessionId,{room:B,now:T+12000}));
  const future=T+MESSAGE_TTL;const a3=assertOk(await join(d,{now:future}),201),b3=assertOk(await join(d,{user:'viewer-b',now:future}),201);assert.equal((await get(d,b3.sessionId,{user:'viewer-b',now:future})).data.participants.some(p=>p.id===a3.sessionId),true);
});
test('atomic parallel joins at199 never exceed200 and full destination preserves old channel',async t=>{
  const d=db(t);for(let i=0;i<199;i++)assertOk(await join(d,{user:'person-'+i}),201);
  const results=await Promise.all([join(d,{user:'last-a'}),join(d,{user:'last-b'})]);assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);assert.equal(d.rows('SELECT * FROM room_presence WHERE cafe_id=?',A).length,200);
  const elsewhere=assertOk(await join(d,{user:'elsewhere',room:B}),201);const full=await join(d,{user:'elsewhere'});assert.equal(full.data.code,'room_full');assertOk(await get(d,elsewhere.sessionId,{user:'elsewhere',room:B}));
  assert.equal((await call(d)).data.occupancy,200);
});
test('parallel identical joins create one presence and receipt; concurrent message retries one record',async t=>{
  const d=db(t),body={requestId:crypto.randomUUID(),share:true,avatar:av};const joins=await Promise.all([join(d,{body}),join(d,{body})]);assert.deepEqual(joins.map(r=>r.status).sort(),[200,201]);assert.equal(d.rows('SELECT * FROM room_presence').length,1);assert.equal(d.rows('SELECT * FROM room_receipts').length,1);
  const sessionId=joins[0].data.sessionId,b={sessionId,requestId:crypto.randomUUID(),text:'한 번만 전송'};const msgs=await Promise.all([message(d,sessionId,{body:b}),message(d,sessionId,{body:b})]);assert.deepEqual(msgs.map(r=>r.status).sort(),[200,201]);assert.equal(d.rows('SELECT * FROM room_messages').length,1);
});
test('chat cooldown20/minute and join12/minute are atomic per viewer across channels',async t=>{
  const d=db(t),a=assertOk(await join(d),201);assertOk(await message(d,a.sessionId),201);assert.equal((await message(d,a.sessionId,{now:T+1999})).status,429);
  for(let i=1;i<20;i++)assertOk(await message(d,a.sessionId,{now:T+i*2000}),201);assert.equal((await message(d,a.sessionId,{now:T+40000})).status,429);
  for(let i=1;i<12;i++)assertOk(await join(d,{room:i%2?B:A,now:T+40001+i}),201);assert.equal((await join(d,{now:T+40020})).status,429);
});
test('recent80 feed, retained200 cap and exact24h expiry; expired text and reports cleaned',async t=>{
  const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{user:'viewer-b'}),201);const insert=d.sqlite.prepare('INSERT INTO room_messages VALUES(?,?,?,?,?,?,?,?)');
  for(let i=0;i<205;i++)insert.run(crypto.randomUUID(),A,'other',crypto.randomUUID(),'구름 ABCD','대화 '+i,T-1000+i,T+MESSAGE_TTL-1000+i);
  assertOk(await message(d,a.sessionId),201);assert.equal(d.rows('SELECT * FROM room_messages').length,200);assert.equal((await get(d,a.sessionId)).data.messages.length,80);
  const own=(await get(d,a.sessionId)).data.messages.find(m=>m.own);await report(d,b.sessionId,own.id,{user:'viewer-b'});
  const future=T+MESSAGE_TTL;const fresh=assertOk(await join(d,{now:future}),201);assert.equal((await get(d,fresh.sessionId,{now:future})).data.messages.length,0);assert.equal(d.rows('SELECT * FROM room_messages').length,0);assert.equal(d.rows('SELECT * FROM room_reports').length,0);assert.equal(d.rows('SELECT * FROM room_presence').length,1);
});
test('invalid fields, avatar options and virtual coordinates are rejected before DB',async()=>{
  const poison={prepare(){throw Error('DB accessed');},batch(){throw Error('DB accessed');}};
  for(const extra of [{share:false},{name:'real name'},{avatar:{...av,name:'real name'}},{avatar:{...av,color:'url'}},{avatar:{...av,hair:'upload'}},{requestId:'bad'}])assert.equal((await join(poison,{body:{requestId:crypto.randomUUID(),share:true,avatar:av,...extra}})).status,400);
  for(const pose of [{...pos,x:11.01},{...pos,z:-8.01},{...pos,x:null},{...pos,latitude:37},{...pos,action:'script'},{...pos,rotation:4},{...pos,x:'0'}])assert.equal((await move(poison,crypto.randomUUID(),1,{body:{sessionId:crypto.randomUUID(),seq:1,pose,avatar:av}})).status,400);
  for(const seq of [0,-1,1.5,2147483648])assert.equal((await move(poison,crypto.randomUUID(),seq)).status,400);
  for(const text of ['','x'.repeat(281),'test@example.com','010-1234-5678','https://evil.test','위도 37.123','죽일 거야','hello\u200bthere'])assert.equal((await message(poison,crypto.randomUUID(),{body:{sessionId:crypto.randomUUID(),requestId:crypto.randomUUID(),text}})).status,400,text);
});
test('origin, method, query, media type and bounded UTF8 body gates never touch storage',async()=>{
  let count=0;const d={prepare(){count++;throw Error('DB touched');},batch(){count++;throw Error('DB touched');}};
  assert.equal((await call(d,{room:'made-up'})).status,404);assert.equal((await call(d,{query:'?lat=37'})).status,400);assert.equal((await call(d,{query:'?sessionId='+crypto.randomUUID()+'&sessionId='+crypto.randomUUID()})).status,400);
  assert.equal((await call(d,{headers:{origin:'https://evil.test'}})).status,403);assert.equal((await call(d,{headers:{'sec-fetch-site':'cross-site'}})).status,403);
  for(const [headers,status] of [[{origin:'https://evil.test'},403],[{origin:''},403],[{'sec-fetch-site':'cross-site'},403],[{'content-type':'text/plain'},415],[{'content-length':'999999'},413]])assert.equal((await join(d,{headers})).status,status);
  assert.equal((await join(d,{raw:'x'.repeat(2049)})).status,413);assert.equal((await join(d,{raw:'{'})).status,400);assert.equal((await join(d,{raw:'[]'})).status,400);assert.equal((await join(d,{query:'?x=1'})).status,400);
  assert.equal((await call(d,{method:'PUT'})).status,405);assert.equal((await call(d,{method:'POST'})).status,405);assert.equal((await call(d,{path:'/participants/'+crypto.randomUUID()+'/report',method:'POST'})).status,405);assert.equal(count,0);
});
test('join failure transaction rolls back old presence, receipt and partial new session',async t=>{
  const d=db(t),a=assertOk(await join(d),201),batch=d.batch.bind(d);
  d.batch=async statements=>{if(statements.some(s=>s.sql.startsWith('INSERT INTO room_presence')))d.failNextBatchAt=2;return batch(statements);};
  assert.equal((await join(d,{room:B})).status,503);assert.equal(d.rows('SELECT * FROM room_presence')[0].id,a.sessionId);assert.equal(d.rows('SELECT * FROM room_receipts').length,1);assertOk(await get(d,a.sessionId));
});
test('message failure transaction rolls back receipt and does not lose existing history',async t=>{
  const d=db(t),a=assertOk(await join(d),201),batch=d.batch.bind(d);
  d.batch=async statements=>{if(statements.some(s=>s.sql.startsWith('INSERT INTO room_messages')))d.failNextBatchAt=1;return batch(statements);};
  const body={sessionId:a.sessionId,requestId:crypto.randomUUID(),text:'안전한 재시도'};assert.equal((await message(d,a.sessionId,{body})).status,503);assert.equal(d.rows('SELECT * FROM room_receipts').length,1);assert.equal(d.rows('SELECT * FROM room_messages').length,0);
  d.batch=batch;assertOk(await message(d,a.sessionId,{body}),201);
});
test('moderation is bounded and foreign targets never reveal whether they exist',async t=>{
  const d=db(t),a=assertOk(await join(d),201);for(let i=0;i<30;i++)assert.equal((await report(d,a.sessionId,crypto.randomUUID())).status,404);assert.equal((await report(d,a.sessionId,crypto.randomUUID())).status,429);
});

test('owner delete-all covers retained history beyond80, is channel scoped and cascades reports',async t=>{
  const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{user:'viewer-b'}),201),other=assertOk(await message(d,b.sessionId,{user:'viewer-b'}),201).message;
  const insert=d.sqlite.prepare('INSERT INTO room_messages VALUES(?,?,?,?,?,?,?,?)');for(let i=0;i<100;i++)insert.run(crypto.randomUUID(),A,'viewer-a',a.sessionId,a.self.label,'내 대화 '+i,T-1000+i,T+MESSAGE_TTL);
  insert.run(crypto.randomUUID(),B,'viewer-a',a.sessionId,a.self.label,'다른 채널 대화',T,T+MESSAGE_TTL);
  const id=d.rows('SELECT id FROM room_messages WHERE author_id=? AND cafe_id=?','viewer-a',A)[0].id;assertOk(await report(d,b.sessionId,id,{user:'viewer-b'}));
  assert.equal((await call(d,{method:'DELETE',path:'/messages',room:B,body:{sessionId:a.sessionId}})).status,409);
  const r=assertOk(await call(d,{method:'DELETE',path:'/messages',body:{sessionId:a.sessionId}}));assert.equal(r.deleted,100);assert.equal(d.rows('SELECT * FROM room_messages').length,2);assert.equal(d.rows('SELECT * FROM room_reports').length,0);
  assert.equal((await get(d,a.sessionId)).data.messages[0].id,other.id);assert.equal(assertOk(await call(d,{method:'DELETE',path:'/messages',body:{sessionId:a.sessionId}})).deleted,0);
});
test('canonical seat validation and atomic concurrent seating preserve loser pose',async t=>{
  const {SEATS}=await import('../../public/city/interior/world.js');const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{user:'viewer-b'}),201),s=SEATS[0],pose={x:s.x,z:s.z,rotation:Math.atan2(Math.sin(s.rotation),Math.cos(s.rotation)),action:'sit'};
  assert.equal((await move(d,a.sessionId,1,{body:{sessionId:a.sessionId,seq:1,pose:{...pos,action:'sit'},avatar:av}})).data.code,'invalid_seat');
  const results=await Promise.all([move(d,a.sessionId,1,{body:{sessionId:a.sessionId,seq:1,pose,avatar:av}}),move(d,b.sessionId,1,{user:'viewer-b',body:{sessionId:b.sessionId,seq:1,pose,avatar:av}})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(results.find(r=>r.status===409).data.code,'seat_occupied');
  assert.equal(d.rows("SELECT * FROM room_presence WHERE json_extract(pose,'$.action')='sit'").length,1);
  const winner=results[0].status===200?a:b,loser=winner===a?b:a,winnerUser=winner===a?'viewer-a':'viewer-b',loserUser=winner===a?'viewer-b':'viewer-a';
  assert.equal((await get(d,loser.sessionId,{user:loserUser})).data.self.pose.action,'idle');
  assertOk(await leave(d,winner.sessionId,{user:winnerUser}));assertOk(await move(d,loser.sessionId,2,{user:loserUser,now:T+2000,body:{sessionId:loser.sessionId,seq:2,pose,avatar:av}}));
});
test('seat occupancy is isolated by cafe and expires at exact lease boundary',async t=>{
  const {SEATS}=await import('../../public/city/interior/world.js');const d=db(t),a=assertOk(await join(d),201),b=assertOk(await join(d,{user:'viewer-b',room:B}),201),s=SEATS[0],pose={x:s.x,z:s.z,rotation:0,action:'sit'};
  assertOk(await move(d,a.sessionId,1,{body:{sessionId:a.sessionId,seq:1,pose,avatar:av}}));assertOk(await move(d,b.sessionId,1,{user:'viewer-b',room:B,body:{sessionId:b.sessionId,seq:1,pose,avatar:av}}));
  const c=assertOk(await join(d,{user:'viewer-c',now:T+40000}),201);assert.equal((await move(d,c.sessionId,1,{user:'viewer-c',now:T+45999,body:{sessionId:c.sessionId,seq:1,pose,avatar:av}})).status,409);assertOk(await move(d,c.sessionId,2,{user:'viewer-c',now:T+46000,body:{sessionId:c.sessionId,seq:2,pose,avatar:av}}));
});
test('mismatched join receipts cannot change active avatar, room or identity',async t=>{
  const d=db(t),body={requestId:crypto.randomUUID(),share:true,avatar:av},a=assertOk(await join(d,{body}),201);
  assert.equal((await join(d,{body:{...body,avatar:{...av,color:'coral'}}})).data.code,'request_conflict');assert.equal((await join(d,{body,room:B})).data.code,'request_conflict');
  const after=assertOk(await get(d,a.sessionId));assert.deepEqual(after.self.avatar,av);assert.equal(after.self.expiresAt,a.self.expiresAt);assert.equal(d.rows('SELECT * FROM room_presence')[0].cafe_id,A);
});
test('delayed old-session message and actions cannot act after switching even when retrying valid receipts',async t=>{
  const d=db(t),a=assertOk(await join(d),201),body={sessionId:a.sessionId,requestId:crypto.randomUUID(),text:'이전 채널 대화'},m=assertOk(await message(d,a.sessionId,{body}),201).message;
  const b=assertOk(await join(d,{room:B,now:T+1000}),201);assert.equal((await message(d,a.sessionId,{body,now:T+2000})).status,409);assert.equal((await message(d,a.sessionId,{now:T+2000})).status,409);assert.equal((await del(d,a.sessionId,m.id,{now:T+2000})).status,409);assertOk(await get(d,b.sessionId,{room:B,now:T+2000}));
});
test('cleanup stays bounded and stale reads still hide the full backlog',async t=>{
  const d=db(t),insert=d.sqlite.prepare('INSERT INTO room_messages VALUES(?,?,?,?,?,?,?,?)');for(let i=0;i<1005;i++)insert.run(crypto.randomUUID(),A,'old',crypto.randomUUID(),'구름','만료 대화',T-MESSAGE_TTL,T-1);
  const a=assertOk(await join(d),201);assert.equal(a.messages.length,0);assert.equal(d.rows('SELECT * FROM room_messages').length,5);
  // A GET is read-only and does not run extra global cleanup writes.
  const n=d.rows('SELECT token FROM room_maintenance')[0].token;assertOk(await get(d,a.sessionId,{now:T+1000}));assert.equal(d.rows('SELECT token FROM room_maintenance')[0].token,n);
  assertOk(await join(d,{now:T+60000}),201);assert.equal(d.rows('SELECT * FROM room_messages').length,0);
});

test('24h message read/delete/report predicates work with deferred cleanup and fresh active leases',async t=>{
  const d=db(t),a=assertOk(await join(d),201),m=assertOk(await message(d,a.sessionId),201).message,expiry=T+MESSAGE_TTL;
  const fresh=assertOk(await join(d,{now:expiry-2000}),201),b=assertOk(await join(d,{user:'viewer-b',now:expiry-2000}),201);d.sqlite.prepare('UPDATE room_maintenance SET next_at=?').run(expiry+9999999);
  assert.equal((await get(d,fresh.sessionId,{now:expiry-1})).data.messages.length,1);assert.equal((await get(d,b.sessionId,{user:'viewer-b',now:expiry})).data.messages.length,0);
  assert.equal((await del(d,fresh.sessionId,m.id,{now:expiry})).status,404);assert.equal((await report(d,b.sessionId,m.id,{user:'viewer-b',now:expiry})).status,404);assert.equal(d.rows('SELECT * FROM room_messages').length,1);assert.equal(d.rows('SELECT * FROM room_reports').length,0);
});
function seedReceipt(d,{user='seed-user',room=A,kind='message',now=T-120000,count=1}={}){const insert=d.sqlite.prepare('INSERT INTO room_receipts VALUES(?,?,?,?,?,?,?)');for(let i=0;i<count;i++)insert.run(user,crypto.randomUUID(),room,kind,crypto.randomUUID(),'hash',now);}
test('sustained account daily message and join limits are enforced independently of burst windows',async t=>{
  const d=db(t),a=assertOk(await join(d),201);seedReceipt(d,{user:'viewer-a',count:200});assert.equal((await message(d,a.sessionId)).status,429);assert.equal(d.rows('SELECT * FROM room_messages').length,0);
  seedReceipt(d,{user:'viewer-a',kind:'join',count:119});assert.equal((await join(d,{room:B})).status,429);assertOk(await get(d,a.sessionId));
});
test('room daily quotas hold across different accounts and request retries still succeed',async t=>{
  const d=db(t),a=assertOk(await join(d),201),body={sessionId:a.sessionId,requestId:crypto.randomUUID(),text:'중복 재전송 보호'};assertOk(await message(d,a.sessionId,{body}),201);seedReceipt(d,{count:3999});assert.equal((await message(d,a.sessionId,{now:T+3000})).status,429);assertOk(await message(d,a.sessionId,{body,now:T+3000}));
  seedReceipt(d,{kind:'join',count:499});assert.equal((await join(d,{user:'new-visitor'})).status,429);
});
test('hard receipt cap cannot grow even with deferred cleanup; privacy deletion and leave remain available',async t=>{
  const d=db(t),a=assertOk(await join(d),201),m=assertOk(await message(d,a.sessionId),201).message;seedReceipt(d,{kind:'mutation',count:11998,now:T-3600000});d.sqlite.prepare('UPDATE room_maintenance SET next_at=?').run(T+9999999);
  assert.equal(d.rows('SELECT COUNT(*) AS n FROM room_receipts')[0].n,12000);assert.equal((await message(d,a.sessionId,{now:T+3000})).status,429);assert.equal((await join(d,{user:'new-visitor',now:T+3000})).status,429);assert.equal((await report(d,a.sessionId,crypto.randomUUID(),{now:T+3000})).status,429);assert.equal(d.rows('SELECT COUNT(*) AS n FROM room_receipts')[0].n,12000);
  assertOk(await del(d,a.sessionId,m.id,{now:T+3000}));assertOk(await leave(d,a.sessionId,{now:T+3000}));
  d.sqlite.prepare('INSERT INTO room_messages VALUES(?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),A,'viewer-a',a.sessionId,a.self.label,'내 이전 대화',T,T+MESSAGE_TTL);
  const removed=assertOk(await call(d,{method:'DELETE',path:'/messages',body:{},now:T+PRESENCE_TTL}));assert.equal(removed.deleted,1);assert.equal((await call(d,{method:'DELETE',path:'/messages',body:{},user:null})).status,401);
});
test('prejoin delete-all is owner-only, canonical-channel scoped and never joins or reveals other messages',async t=>{
  const d=db(t),insert=d.sqlite.prepare('INSERT INTO room_messages VALUES(?,?,?,?,?,?,?,?)');for(const [room,user] of [[A,'viewer-a'],[A,'viewer-b'],[B,'viewer-a']])insert.run(crypto.randomUUID(),room,user,crypto.randomUUID(),'민트','대화',T,T+MESSAGE_TTL);
  const result=assertOk(await call(d,{method:'DELETE',path:'/messages',body:{}}));assert.equal(result.deleted,1);assert.equal(d.rows('SELECT * FROM room_messages').length,2);assert.equal(d.rows('SELECT * FROM room_presence').length,0);assert.equal(d.rows('SELECT * FROM room_receipts').length,0);
});
test('room moderation limit protects aggregate flood while owner deletes remain exempt',async t=>{
  const d=db(t),a=assertOk(await join(d),201);seedReceipt(d,{kind:'mutation',count:120,now:T});assert.equal((await report(d,a.sessionId,crypto.randomUUID())).status,429);assertOk(await call(d,{method:'DELETE',path:'/messages',body:{sessionId:a.sessionId}}));
});

test('repeated snapshots issue only four bounded indexed reads and never renew presence',async t=>{
  const d=db(t),a=assertOk(await join(d),201),batch=d.batch.bind(d),queries=[];d.batch=async statements=>{queries.push(...statements.map(s=>s.sql));return batch(statements);};
  for(let i=1;i<=5;i++)assertOk(await get(d,a.sessionId,{now:T+i*2000}));assert.equal(queries.length,20);assert.ok(queries.every(s=>s.startsWith('SELECT ')));assert.equal(d.rows('SELECT expires_at FROM room_presence')[0].expires_at,T+PRESENCE_TTL);
  const plan=d.rows('EXPLAIN QUERY PLAN SELECT id FROM room_messages WHERE cafe_id=? ORDER BY created_at DESC,id DESC LIMIT 80',A);assert.ok(plan.some(p=>p.detail.includes('room_messages_cafe_time_idx')));
  const rates=d.rows("EXPLAIN QUERY PLAN SELECT COUNT(*) FROM room_receipts WHERE cafe_id=? AND kind='message' AND created_at>?",A,T-MESSAGE_TTL);assert.ok(rates.some(p=>p.detail.includes('room_receipts_cafe_rate_idx')));
});
