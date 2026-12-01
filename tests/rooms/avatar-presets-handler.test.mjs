import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SQLiteD1} from '../status/sqlite-d1.mjs';
import {handleRoomsRequest} from '../../lib/rooms/handler.mjs';
import {avatar, COLORS, ACCESSORIES, HAIR, ENTRY, PRESENCE_TTL, entryPose} from '../../lib/rooms/core.mjs';
import {AVATAR_PRESET_IDS} from '../../public/city/interior/avatar-presets.js';
import {getRegion, REGIONAL_SCOPE, STUDY_ZONE_ID} from '../../public/city/interior/regions.js';

const T=Date.parse('2026-11-07T12:00:00Z'), E='pangyo-east', W='pangyo-west';
const LEGACY_ROOM=getRegion(E).cafeIds[0];
const LEGACY={color:'mint',accessory:'none',hair:'short'};
const PRESETS=['bold-city','twin-beat','school-day','power-fit','tech-worker','campus-professor','classic-gentleman'];
function db(t) {
  const d=new SQLiteD1();
  for(const file of ['0005_goofy_madame_hydra.sql','0006_tidy_unus.sql']) d.sqlite.exec(readFileSync(new URL('../../drizzle/'+file,import.meta.url),'utf8'));
  t.after(()=>d.close());
  return d;
}
async function call(d,{method='GET',room=E,path='',user='mock-alice',body={},now=T,headers={},query=''}={}) {
  const request=new Request('https://site.test/api/rooms/'+room+path+query,{
    method,
    headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(method!=='GET'?{origin:'https://site.test','content-type':'application/json'}:{}),...headers},
    ...(method!=='GET'?{body:JSON.stringify(body)}:{}),
  });
  const response=await handleRoomsRequest(request,d,now);
  return {status:response.status,data:await response.json(),headers:response.headers};
}
function ok(response,status=200) {
  assert.equal(response.status,status,JSON.stringify(response.data));
  return response.data;
}
function join(d,selection={preset:PRESETS[0]},options={}) {
  const room=options.room??E;
  return call(d,{method:'POST',path:'/join',body:{requestId:crypto.randomUUID(),share:true,...(getRegion(room)?{scope:REGIONAL_SCOPE}:{}),avatar:selection},...options});
}
const snapshot=(d,sessionId,options={})=>call(d,{query:'?sessionId='+sessionId,...options});
const presence=(d,sessionId,selection,seq=1,options={})=>call(d,{method:'POST',path:'/presence',now:T+1000,body:{sessionId,seq,pose:entryPose(options.room??E),avatar:selection},...options});
const stored=(d,user='mock-alice')=>d.rows('SELECT * FROM room_presence WHERE viewer_id=?',user)[0];

test('avatar validation uses exactly the seven canonical fictional IDs and preserves all legacy combinations',()=>{
  assert.deepEqual(AVATAR_PRESET_IDS,PRESETS);
  assert.equal(Object.isFrozen(AVATAR_PRESET_IDS),true);
  for(const preset of PRESETS) {
    const input={preset}, output=avatar(input);
    assert.deepEqual(output,input);
    assert.notEqual(output,input);
    assert.deepEqual(Object.keys(output),['preset']);
  }
  for(const color of COLORS) for(const accessory of ACCESSORIES) for(const hair of HAIR) {
    assert.deepEqual(avatar({color,accessory,hair}),{color,accessory,hair});
  }
});

test('avatar union rejects extra, mixed, non-string, nested, inherited and prototype-shaped options',()=>{
  const preset=PRESETS[0];
  let getterCalls=0;
  const accessor={get preset(){getterCalls++;return preset;}};
  const invalid=[
    null,[],{},preset,17,true,new String(preset),
    {preset:'unknown'},{preset:'Bold-City'},{preset:' bold-city'},{preset:'bold-city '},{preset:'__proto__'},{preset:'constructor'},
    {preset:null},{preset:1},{preset:false},{preset:[]},{preset:{id:preset}},{preset:new String(preset)},
    {preset,...LEGACY},{preset,color:'mint'},{preset,name:'Mock Name'},{preset,age:17},{preset,race:'custom'},
    {preset,gender:'custom'},{preset,skin:'#123456'},{preset,anatomy:{height:2}},{preset,image:'https://example.test/avatar.png'},
    {color:'mint',hair:'short'},{...LEGACY,color:1},{...LEGACY,accessory:{}},{...LEGACY,hair:['short']},
    {...LEGACY,name:'Mock Name'},Object.create({preset}),Object.assign(Object.create({extra:true}),{preset}),
    Object.assign(Object.create(null),{preset}),Object.assign(Object.create(null),LEGACY),
    JSON.parse('{"preset":"bold-city","__proto__":{"polluted":true}}'),
    JSON.parse('{"color":"mint","accessory":"none","hair":"short","constructor":{}}'),
    {[Symbol('hidden')]:true,preset},Object.defineProperty({preset},'secret',{value:'extra'}),accessor,
  ];
  for(const value of invalid) assert.throws(()=>avatar(value),error=>error.status===400);
  assert.equal(getterCalls,0,'validation does not execute input accessors');
  assert.equal(Object.prototype.polluted,undefined);
});

test('invalid preset join/presence requests fail before storage, authentication and consent remain mandatory',async()=>{
  let storageCalls=0;
  const poison={prepare(){storageCalls++;throw Error('storage accessed');},batch(){storageCalls++;throw Error('storage accessed');}};
  const selections=[null,[],{},'bold-city',{preset:'unknown'},{preset:3},{preset:null},{preset:['bold-city']},{preset:{id:'bold-city'}},{preset:'bold-city',...LEGACY},JSON.parse('{"preset":"bold-city","__proto__":{}}')];
  for(const key of ['name','userId','age','race','gender','anatomy','skin','image','latitude','longitude']) selections.push({preset:'bold-city',[key]:'custom'});
  for(const selection of selections) {
    assert.equal((await join(poison,selection)).status,400);
    assert.equal((await presence(poison,crypto.randomUUID(),selection)).status,400);
  }
  assert.equal((await join(poison,{preset:'bold-city'},{user:null})).status,401);
  assert.equal((await presence(poison,crypto.randomUUID(),{preset:'bold-city'},1,{user:null})).status,401);
  for(const extra of [{share:false},{scope:'cafe-v1'},{scope:undefined}]) {
    assert.equal((await join(poison,{preset:'bold-city'},{body:{requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar:{preset:'bold-city'},...extra}})).status,400);
  }
  assert.equal((await join(poison,{preset:'bold-city'},{headers:{origin:'https://other.test'}})).status,403);
  assert.equal(storageCalls,0);
});

test('all seven preset joins roundtrip through actual SQLite and are visible only to joined same-region participants',async t=>{
  const d=db(t),schema=d.rows("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name");
  const west=ok(await join(d,LEGACY,{room:W,user:'mock-west'}),201);
  const joined=[];
  for(const [index,preset] of PRESETS.entries()) {
    const user='mock-preset-'+index,selection={preset},result=ok(await join(d,selection,{user}),201);
    assert.deepEqual(result.self.avatar,selection);
    assert.deepEqual(result.participants.find(p=>p.own).avatar,selection);
    assert.equal(stored(d,user).avatar,JSON.stringify(selection));
    assert.deepEqual(ok(await snapshot(d,result.sessionId,{user})).self.avatar,selection);
    joined.push({user,...result});
  }
  const observer=ok(await join(d,LEGACY,{user:'mock-observer'}),201);
  const response=await snapshot(d,observer.sessionId,{user:'mock-observer'}),view=ok(response);
  assert.equal(view.participants.length,8);
  assert.match(response.headers.get('cache-control'),/no-store/);
  for(const [index,result] of joined.entries()) {
    const participant=view.participants.find(p=>p.id===result.sessionId);
    assert.deepEqual(participant.avatar,{preset:PRESETS[index]});
    assert.deepEqual(Object.keys(participant).sort(),['id','label','avatar','pose','seq','createdAt','updatedAt','expiresAt','own'].sort());
  }
  assert.equal(JSON.stringify(view).includes('mock-'),false,'private account identities are never exposed');
  const outside=ok(await snapshot(d,west.sessionId,{room:W,user:'mock-west'}));
  assert.deepEqual(outside.participants.map(p=>p.id),[west.sessionId]);
  const preflight=ok(await call(d,{user:'mock-unjoined'}));
  assert.equal(preflight.joinRequired,true);
  assert.deepEqual(preflight.participants,[]);
  assert.deepEqual(preflight.messages,[]);
  assert.equal((await snapshot(d,joined[0].sessionId,{user:'mock-unjoined'})).status,409);
  assert.equal((await snapshot(d,joined[0].sessionId,{room:W,user:joined[0].user})).status,409);
  assert.deepEqual(d.rows("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name"),schema,'no new avatar columns or migration');
});

test('every changed preset reaches another same-region participant across zones without reaching the other region',async t=>{
  const d=db(t),alice=ok(await join(d),201),bob=ok(await join(d,LEGACY,{user:'mock-bob'}),201),west=ok(await join(d,LEGACY,{room:W,user:'mock-west'}),201);
  ok(await call(d,{method:'POST',path:'/transition',user:'mock-bob',body:{sessionId:bob.sessionId,seq:1,zoneEpoch:0,zoneId:STUDY_ZONE_ID},now:T+100}));
  for(let index=0;index<PRESETS.length;index++) {
    const selection={preset:PRESETS[(index+1)%PRESETS.length]},now=T+(index+1)*1000;
    const ack=ok(await presence(d,alice.sessionId,selection,index+1,{now}));
    assert.equal(ack.duplicate,false);
    assert.equal(ack.seq,index+1);
    assert.equal(stored(d).avatar,JSON.stringify(selection));
    const seen=ok(await snapshot(d,bob.sessionId,{user:'mock-bob',now}));
    assert.equal(seen.self.pose.zoneId,STUDY_ZONE_ID);
    const other=seen.participants.find(p=>p.id===alice.sessionId);
    assert.deepEqual(other.avatar,selection);
    assert.equal(other.pose.zoneId,'plaza');
    assert.equal(other.seq,index+1);
    const isolated=ok(await snapshot(d,west.sessionId,{room:W,user:'mock-west',now}));
    assert.deepEqual(isolated.participants.map(p=>p.id),[west.sessionId]);
    assert.equal((await presence(d,alice.sessionId,{preset:'school-day'},100,{user:'mock-bob',now})).status,409);
    assert.equal((await presence(d,alice.sessionId,{preset:'school-day'},100,{room:W,now})).status,409);
    assert.equal(stored(d).avatar,JSON.stringify(selection));
  }
  assert.equal(d.rows('SELECT * FROM room_receipts').length,3,'presence updates create no per-tick receipts');
});

test('stale, duplicate and rate-limited preset updates cannot roll back selection or extend expiry',async t=>{
  const d=db(t),alice=ok(await join(d),201);
  assert.equal((await presence(d,alice.sessionId,{preset:'twin-beat'},1,{now:T+749})).data.code,'movement_rate_limited');
  assert.deepEqual(JSON.parse(stored(d).avatar),{preset:'bold-city'});
  const current=ok(await presence(d,alice.sessionId,{preset:'power-fit'},5,{now:T+1000})),before={...stored(d)};
  for(const [seq,now,selection] of [[5,T+2000,{preset:'bold-city'}],[3,T+3000,LEGACY]]) {
    const duplicate=ok(await presence(d,alice.sessionId,selection,seq,{now}));
    assert.equal(duplicate.duplicate,true);
    assert.equal(duplicate.seq,5);
    assert.equal(duplicate.expiresAt,current.expiresAt);
    assert.deepEqual({...stored(d)},before);
  }
  assert.equal((await presence(d,alice.sessionId,{preset:'tech-worker'},6,{now:T+1400})).status,429);
  assert.deepEqual({...stored(d)},before);
  const observer=ok(await join(d,LEGACY,{user:'mock-observer',now:T+10000}),201);
  const beforeExpiry=ok(await snapshot(d,observer.sessionId,{user:'mock-observer',now:current.expiresAt-1}));
  assert.deepEqual(beforeExpiry.participants.find(p=>p.id===alice.sessionId).avatar,{preset:'power-fit'});
  assert.equal((await presence(d,alice.sessionId,{preset:'classic-gentleman'},6,{now:current.expiresAt})).data.code,'session_expired');
  assert.equal((await snapshot(d,alice.sessionId,{now:current.expiresAt})).status,409);
  assert.deepEqual(ok(await snapshot(d,observer.sessionId,{user:'mock-observer',now:current.expiresAt})).participants.map(p=>p.id),[observer.sessionId]);
  assert.deepEqual({...stored(d)},before,'expiry filtering does not depend on physical cleanup');
});

test('preset join retries are nonextending and conflicts cannot replace a prior choice',async t=>{
  const d=db(t),body={requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar:{preset:'campus-professor'}};
  const first=ok(await join(d,body.avatar,{body}),201),before={...stored(d)};
  const retry=ok(await join(d,body.avatar,{body,now:T+10000}));
  assert.equal(retry.sessionId,first.sessionId);
  assert.deepEqual({...stored(d)},before);
  for(const selection of [{preset:'classic-gentleman'},LEGACY]) {
    const conflict=await join(d,selection,{body:{...body,avatar:selection},now:T+11000});
    assert.equal(conflict.status,409);
    assert.equal(conflict.data.code,'request_conflict');
    assert.deepEqual({...stored(d)},before);
  }
  assert.equal(d.rows('SELECT * FROM room_receipts').length,1);
});

test('retained legacy avatar JSON stays unchanged and both wire shapes work in regional and legacy rooms',async t=>{
  const d=db(t),oldRegional=crypto.randomUUID(),oldCafe=crypto.randomUUID();
  const rawLegacy='{ "color":"mint", "hair":"short", "accessory":"none" }';
  const insert=d.sqlite.prepare('INSERT INTO room_presence(viewer_id,cafe_id,id,label,avatar,pose,seq,created_at,updated_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
  insert.run('mock-old-regional',E,oldRegional,'구름 ABCD',rawLegacy,JSON.stringify(entryPose(E)),7,T-1000,T-1000,T+PRESENCE_TTL);
  insert.run('mock-old-cafe',LEGACY_ROOM,oldCafe,'보리 CDEF',rawLegacy,JSON.stringify(ENTRY),9,T-1000,T-1000,T+PRESENCE_TTL);
  const beforeRegional={...stored(d,'mock-old-regional')},beforeCafe={...stored(d,'mock-old-cafe')};
  const alice=ok(await join(d,{preset:'school-day'}),201);
  assert.deepEqual(alice.participants.find(p=>p.id===oldRegional).avatar,LEGACY);
  assert.equal(alice.participants.some(p=>p.id===oldCafe),false);
  assert.deepEqual(ok(await snapshot(d,oldCafe,{room:LEGACY_ROOM,user:'mock-old-cafe'})).self.avatar,LEGACY);
  assert.deepEqual({...stored(d,'mock-old-regional')},beforeRegional);
  assert.deepEqual({...stored(d,'mock-old-cafe')},beforeCafe);
  ok(await presence(d,oldRegional,{preset:'tech-worker'},8,{user:'mock-old-regional'}));
  ok(await presence(d,oldRegional,LEGACY,9,{user:'mock-old-regional',now:T+2000}));
  assert.deepEqual(ok(await snapshot(d,alice.sessionId,{now:T+2000})).participants.find(p=>p.id===oldRegional).avatar,LEGACY);
  const cafe=ok(await join(d,{preset:'classic-gentleman'},{room:LEGACY_ROOM,user:'mock-cafe-new'}),201);
  assert.deepEqual(cafe.self.avatar,{preset:'classic-gentleman'});
  assert.deepEqual(ok(await snapshot(d,oldCafe,{room:LEGACY_ROOM,user:'mock-old-cafe'})).participants.find(p=>p.id===cafe.sessionId).avatar,{preset:'classic-gentleman'});
  ok(await presence(d,cafe.sessionId,LEGACY,1,{room:LEGACY_ROOM,user:'mock-cafe-new'}));
  assert.deepEqual(ok(await snapshot(d,oldCafe,{room:LEGACY_ROOM,user:'mock-old-cafe',now:T+1000})).participants.find(p=>p.id===cafe.sessionId).avatar,LEGACY);
  assert.deepEqual({...stored(d,'mock-old-cafe')},beforeCafe);
});

test('a higher-sequence stale-zone update cannot replace the chosen preset, and blocking hides preset avatars',async t=>{
  const d=db(t),alice=ok(await join(d,{preset:'power-fit'}),201),bob=ok(await join(d,{preset:'twin-beat'},{user:'mock-bob'}),201);
  const moved=ok(await call(d,{method:'POST',path:'/transition',body:{sessionId:alice.sessionId,seq:1,zoneEpoch:0,zoneId:STUDY_ZONE_ID},now:T+1000}));
  assert.deepEqual(moved.self.avatar,{preset:'power-fit'});
  const before={...stored(d)};
  const stale=await presence(d,alice.sessionId,{preset:'school-day'},99,{now:T+2000});
  assert.equal(stale.status,409);
  assert.equal(stale.data.code,'zone_changed');
  assert.deepEqual({...stored(d)},before);
  ok(await call(d,{method:'POST',path:`/participants/${alice.sessionId}/block`,user:'mock-bob',body:{sessionId:bob.sessionId},now:T+3000}));
  const bobView=ok(await snapshot(d,bob.sessionId,{user:'mock-bob',now:T+3000}));
  const aliceView=ok(await snapshot(d,alice.sessionId,{now:T+3000}));
  assert.deepEqual(bobView.participants.map(p=>p.id),[bob.sessionId]);
  assert.deepEqual(aliceView.participants.map(p=>p.id),[alice.sessionId]);
  assert.deepEqual({...stored(d)},before);
});
