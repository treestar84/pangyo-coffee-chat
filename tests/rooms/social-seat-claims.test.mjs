import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SQLiteD1} from '../status/sqlite-d1.mjs';
import {handleRoomsRequest} from '../../lib/rooms/handler.mjs';
import {PRESENCE_TTL} from '../../lib/rooms/core.mjs';
import {OPEN_CAFE_TABLES,OPEN_CAFE_SEATS,PLAZA_BENCH_SEATS,SEATS,entryForZone} from '../../public/city/interior/world.js';
import {REGIONAL_SCOPE,STUDY_ZONE_ID,getRegion} from '../../public/city/interior/regions.js';
const T=1800000000000,E='pangyo-east',W='pangyo-west',avatar={preset:'tech-worker'};
function db(t){const d=new SQLiteD1();for(const f of ['0005_goofy_madame_hydra.sql','0006_tidy_unus.sql'])d.sqlite.exec(readFileSync(new URL('../../drizzle/'+f,import.meta.url),'utf8'));t.after(()=>d.close());return d;}
async function call(d,user,path,body,now=T,room=E){const r=await handleRoomsRequest(new Request(`https://site.test/api/rooms/${room}${path}`,{method:body?'POST':'GET',headers:{'oai-authenticated-user-id':user,origin:'https://site.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),d,now);return {status:r.status,data:await r.json()};}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data;}
async function join(d,user,room=E,now=T){return ok(await call(d,user,'/join',{requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar},now,room),201).sessionId;}
const sit=(s,zoneId='plaza',zoneEpoch=0)=>({x:s.x,z:s.z,rotation:s.rotation,action:'sit',zoneId,zoneEpoch});
const idle=(zoneId='plaza',zoneEpoch=0)=>({...entryForZone(zoneId),rotation:0,action:'idle',zoneId,zoneEpoch});
const move=(d,user,id,pose,seq=1,now=T+1000,room=E)=>call(d,user,'/presence',{sessionId:id,seq,pose,avatar},now,room);
const snap=(d,user,id,now=T+2000,room=E)=>call(d,user,'?sessionId='+id,null,now,room);
const change=(d,user,id,zoneId,seq,zoneEpoch,now=T+2000)=>call(d,user,'/transition',{sessionId:id,zoneId,seq,zoneEpoch},now);

test('2/4/8 tables and three-person benches accept each independent simultaneous claim',async t=>{
 const d=db(t);let actor=0;
 const groups=[2,4,8].map(capacity=>{const table=OPEN_CAFE_TABLES.find(t=>t.capacity===capacity);assert.ok(table);const seats=OPEN_CAFE_SEATS.filter(s=>s.tableId===table.id);assert.equal(seats.length,capacity);return seats;});
 groups.push(PLAZA_BENCH_SEATS.filter(s=>s.tableId===PLAZA_BENCH_SEATS[0].tableId));assert.equal(groups[3].length,3);
 for(const seats of groups){const users=seats.map(()=>`synthetic-seat-${actor++}`),sessions=await Promise.all(users.map(u=>join(d,u)));const results=await Promise.all(seats.map((s,i)=>move(d,users[i],sessions[i],sit(s))));for(const r of results)ok(r);assert.equal(new Set(results.map(r=>JSON.stringify(r.data.pose))).size,seats.length);}
 assert.equal(d.rows("SELECT * FROM room_presence WHERE json_extract(pose,'$.action')='sit'").length,17);
});
test('same-seat race has one winner, normalized jitter cannot double-claim, and loser stays unchanged',async t=>{
 const d=db(t),a=await join(d,'actor-a'),b=await join(d,'actor-b'),seat=OPEN_CAFE_SEATS[0],before=(await snap(d,'actor-b',b)).data.self;
 const results=await Promise.all([move(d,'actor-a',a,{...sit(seat),x:seat.x+.03,rotation:0}),move(d,'actor-b',b,{...sit(seat),x:seat.x-.03,rotation:0})]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(results[1].data.code,'seat_occupied');assert.deepEqual(results[0].data.pose,sit(seat));assert.deepEqual((await snap(d,'actor-b',b)).data.self,before);
});
test('standing, leaving and zone transition release claims; stale seq and epoch cannot reclaim',async t=>{
 const d=db(t),a=await join(d,'actor-a'),b=await join(d,'actor-b'),seat=OPEN_CAFE_SEATS[0];
 ok(await move(d,'actor-a',a,sit(seat)));ok(await move(d,'actor-a',a,idle(),2,T+2000));ok(await move(d,'actor-b',b,sit(seat),1,T+2000));
 const stale=ok(await move(d,'actor-a',a,sit(seat),1,T+3000));assert.equal(stale.pose.action,'idle');assert.equal(stale.duplicate,true);
 ok(await call(d,'actor-b','/leave',{sessionId:b},T+3000));ok(await move(d,'actor-a',a,sit(seat),3,T+3000));
 ok(await change(d,'actor-a',a,STUDY_ZONE_ID,4,0,T+4000));const c=await join(d,'actor-c',E,T+4000);ok(await move(d,'actor-c',c,sit(seat),1,T+5000));
 assert.equal((await move(d,'actor-a',a,sit(seat),999,T+5000)).data.code,'zone_changed');assert.equal((await snap(d,'actor-a',a,T+5000)).data.self.pose.zoneId,STUDY_ZONE_ID);
});
test('expired lease reclaim and old session writes cannot duplicate occupancy',async t=>{
 const d=db(t),a=await join(d,'actor-a'),seat=OPEN_CAFE_SEATS[0];ok(await move(d,'actor-a',a,sit(seat)));const now=T+1000+PRESENCE_TTL,b=await join(d,'actor-b',E,now-1000);ok(await move(d,'actor-b',b,sit(seat),1,now));assert.equal((await move(d,'actor-a',a,sit(seat),2,now)).data.code,'session_expired');
});
test('same coordinates in other regions and zones do not conflict; blocks hide identity but preserve claims',async t=>{
 const d=db(t),a=await join(d,'actor-a'),b=await join(d,'actor-b'),w=await join(d,'actor-west',W),seat=OPEN_CAFE_SEATS[0];ok(await move(d,'actor-a',a,sit(seat)));ok(await move(d,'actor-west',w,sit(seat),1,T+1000,W));
 ok(await call(d,'actor-b',`/participants/${a}/block`,{sessionId:b},T+1500));const hidden=ok(await snap(d,'actor-b',b));assert.equal(hidden.participants.length,1);assert.ok(!JSON.stringify(hidden).includes('actor-a'));
 const conflict=await move(d,'actor-b',b,sit(seat),1,T+2000);assert.equal(conflict.data.code,'seat_occupied');assert.deepEqual(Object.keys(conflict.data).sort(),['code','error']);assert.ok(!JSON.stringify(conflict).includes(a));
 const zone=getRegion(E).cafeIds[0];ok(await change(d,'actor-a',a,STUDY_ZONE_ID,2,0,T+2000));ok(await change(d,'actor-b',b,zone,1,0,T+2000));ok(await move(d,'actor-a',a,sit(SEATS[0],STUDY_ZONE_ID,1),3,T+3000));ok(await move(d,'actor-b',b,sit(SEATS[0],zone,1),2,T+3000));
});
test('retired outdoor positions are not remapped or renewed and cannot block nearby new furniture',async t=>{
 const d=db(t),a=await join(d,'old-layout'),b=await join(d,'new-layout');
 // Exact old west-1 third-table left seat: 0.212m from its nearest new seat,
 // previously inside the overly broad 0.2m-per-axis occupancy rectangle.
 const old={zoneId:'plaza',zoneEpoch:0,x:-27.3,z:-6.42,rotation:Math.PI/2,action:'sit'};
 d.sqlite.prepare('UPDATE room_presence SET pose=? WHERE viewer_id=?').run(JSON.stringify(old),'old-layout');const original=d.rows('SELECT * FROM room_presence WHERE viewer_id=?','old-layout')[0];
 const near=OPEN_CAFE_SEATS.reduce((a,b)=>Math.hypot(b.x-old.x,b.z-old.z)<Math.hypot(a.x-old.x,a.z-old.z)?b:a);
 assert.ok(Math.hypot(near.x-old.x,near.z-old.z)>.05);ok(await move(d,'new-layout',b,sit(near)));assert.equal((await move(d,'old-layout',a,old,1)).data.code,'invalid_seat');assert.deepEqual(d.rows('SELECT * FROM room_presence WHERE viewer_id=?','old-layout')[0],original);
 ok(await change(d,'old-layout',a,STUDY_ZONE_ID,1,0,T+2000));assert.equal((await snap(d,'old-layout',a)).data.self.pose.action,'idle');
});
test('pre-normalization valid jittered leases still own their canonical seat',async t=>{
 const d=db(t),a=await join(d,'old-client'),b=await join(d,'new-client'),seat=OPEN_CAFE_SEATS[0],old={...sit(seat),x:seat.x+.04,z:seat.z+.02};d.sqlite.prepare('UPDATE room_presence SET pose=? WHERE viewer_id=?').run(JSON.stringify(old),'old-client');assert.equal((await move(d,'new-client',b,sit(seat))).data.code,'seat_occupied');
 ok(await move(d,'old-client',a,sit(seat)));assert.deepEqual((await snap(d,'old-client',a)).data.self.pose,sit(seat));
});
