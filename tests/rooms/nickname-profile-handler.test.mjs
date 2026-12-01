import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SQLiteD1} from '../status/sqlite-d1.mjs';
import {handleRoomsRequest} from '../../lib/rooms/handler.mjs';
import {RoomConnection} from '../../public/city/interior/room-network.js';
import {avatar, nickname, entryPose, label, PRESENCE_TTL} from '../../lib/rooms/core.mjs';
import {AVATAR_PRESET_IDS, AVATAR_OUTFIT_IDS} from '../../public/city/interior/avatar-presets.js';
import {normalizeNickname, randomNickname} from '../../public/city/interior/room-profile.js';
import {getRegion, REGIONAL_SCOPE, STUDY_ZONE_ID} from '../../public/city/interior/regions.js';

const T=Date.parse('2026-11-07T12:00:00Z'), E='pangyo-east', W='pangyo-west';
const LEGACY_ROOM=getRegion(E).cafeIds[0];
const LEGACY={color:'mint',accessory:'none',hair:'short'};
const PRESET={preset:'school-day',outfit:'sage'};
function db(t){const d=new SQLiteD1();for(const file of ['0005_goofy_madame_hydra.sql','0006_tidy_unus.sql'])d.sqlite.exec(readFileSync(new URL('../../drizzle/'+file,import.meta.url),'utf8'));t.after(()=>d.close());return d;}
async function call(d,{method='GET',room=E,path='',user='mock-alice',body={},now=T,query=''}={}){
 const response=await handleRoomsRequest(new Request('https://site.test/api/rooms/'+room+path+query,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(method!=='GET'?{origin:'https://site.test','content-type':'application/json'}:{})},...(method!=='GET'?{body:JSON.stringify(body)}:{})}),d,now);
 return {status:response.status,data:await response.json()};
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data;}
function join(d,options={}){const room=options.room??E;return call(d,{method:'POST',path:'/join',body:{requestId:crypto.randomUUID(),share:true,...(getRegion(room)?{scope:REGIONAL_SCOPE}:{}),avatar:PRESET,nickname:'졸린 감자'},...options});}
const snapshot=(d,sessionId,options={})=>call(d,{query:'?sessionId='+sessionId,...options});
function presence(d,sessionId,options={}){return call(d,{method:'POST',path:'/presence',now:T+1000,body:{sessionId,seq:1,pose:entryPose(options.room??E),avatar:PRESET,nickname:'춤추는 주먹밥'},...options});}
const stored=(d,user='mock-alice')=>({...d.rows('SELECT * FROM room_presence WHERE viewer_id=?',user)[0]});
const message=(d,sessionId,text,now)=>call(d,{method:'POST',path:'/messages',body:{sessionId,requestId:crypto.randomUUID(),text},now});

test('nickname normalization is bounded, plain, Unicode-aware and does not silently erase controls',()=>{
 for(const [input,expected] of [['  졸린   감자  ','졸린 감자'],['ＡＢＣ　１２','ABC 12'],['졸린 감자','졸린 감자'],['A_봄-2','A_봄-2'],['Élodie','Élodie'],['가'.repeat(20),'가'.repeat(20)]])assert.equal(nickname(input),expected);
 for(const input of [null,{},[],true,1,'',' ','가','가'.repeat(21),' A\nB ','A\tB','A\u0000B','A\u200bB','A\u202eB','A\u2028B','A\u2029B','A\ud800B','A\ue000B','😂😂','<script>hi</script>','a@b.com','https://a.co','www.example.com','example.com','010-1234-5678','010_1234_5678','٠١٠١٢٣٤٥٦٧٨','０１０１２３４５６７８','카톡 감자','디엠 주세요','contact me','telegram_me','kill_you','공원로_123','123_Main_St','kill you','죽여 버릴거야','123호 감자','위도 경도','--','\u0301\u0301'])assert.throws(()=>nickname(input),e=>e.status===400,JSON.stringify(input));
});

test('client and server nickname normalization agree for malicious cases and every funny-name combination',()=>{
 const values=[null,{},[],true,1,'',' ','가','가'.repeat(20),'가'.repeat(21),'  졸린   감자  ','ＡＢＣ　１２','졸린 감자','A_봄-2','Élodie',' A\nB ','A\tB','A\u0000B','A\u200bB','A\u202eB','A\u2028B','A\u2029B','A\ud800B','A\ue000B','😂😂','<script>hi</script>','a@b.com','https://a.co','www.example.com','example.com','httpfoo','010-1234-5678','010_1234_5678','٠١٠١٢٣٤٥٦٧٨','０１０１２３４５６７８','카톡 감자','디엠 주세요','contact me','telegram_me','kill_you','공원로_123','123_Main_St','공원로 123','인스타 친구','죽일거야','kill you','죽여 버릴거야','123호 감자','위도 경도','--','\u0301\u0301'];
 for(const value of values){let expected=null;try{expected=nickname(value);}catch{}assert.equal(normalizeNickname(value),expected,JSON.stringify(value));}
 for(let mood=0;mood<12;mood++)for(let thing=0;thing<12;thing++){let call=0;const name=randomNickname(()=>((call++?thing:mood)+0.01)/12);assert.equal(normalizeNickname(name),name);assert.equal(nickname(name),name);}
});

test('all preset outfit overrides are canonical and optional, while legacy shapes remain exact',()=>{
 assert.deepEqual(AVATAR_OUTFIT_IDS,['sage','oat','clay','navy','plum','charcoal']);
 for(const preset of AVATAR_PRESET_IDS){assert.deepEqual(avatar({preset}),{preset});for(const outfit of AVATAR_OUTFIT_IDS)assert.deepEqual(avatar({preset,outfit}),{preset,outfit});}
 for(const outfit of ['original','mint','#fff','Sage',' sage',null,false,1,[],{},undefined])assert.throws(()=>avatar({preset:'school-day',outfit}),e=>e.status===400);
 assert.deepEqual(avatar(LEGACY),LEGACY);assert.throws(()=>avatar({...LEGACY,outfit:'sage'}),e=>e.status===400);
 let called=0;assert.throws(()=>avatar({preset:'school-day',get outfit(){called++;return 'sage';}}),e=>e.status===400);assert.equal(called,0);
});

test('invalid nicknames, arbitrary profiles and outfit options are rejected before storage',async()=>{
 let calls=0;const poison={prepare(){calls++;throw Error('no storage');},batch(){calls++;throw Error('no storage');}},sessionId=crypto.randomUUID();
 const bad=[null,{},1,'짧','010_1234_5678','a\u0000b','https://a.co','قتل\u202eabc'];
 for(const name of bad){assert.equal((await join(poison,{body:{requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar:PRESET,nickname:name}})).status,400);assert.equal((await presence(poison,sessionId,{body:{sessionId,seq:1,pose:entryPose(E),avatar:PRESET,nickname:name}})).status,400);}
 for(const extra of [{profile:{nickname:'감자 감자'}},{name:'감자 감자'},{phone:'01012345678'},{avatar:{...PRESET,nickname:'감자 감자'}},{avatar:{...PRESET,outfit:'original'}}])assert.equal((await join(poison,{body:{requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar:PRESET,nickname:'감자 감자',...extra}})).status,400);
 for(const extra of [{label:'사칭 감자'},{nickname:'사칭 감자'},{profile:{nickname:'사칭 감자'}}])assert.equal((await call(poison,{method:'POST',path:'/messages',body:{sessionId,requestId:crypto.randomUUID(),text:'안녕하세요',...extra}})).status,400);
 assert.equal((await join(poison,{user:null})).status,401);assert.equal(calls,0);
});

test('two SQLite users see current labels across zones; old messages retain their sent label and regions remain isolated',async t=>{
 const d=db(t),schema=d.rows("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name");
 const a=ok(await join(d),201),b=ok(await join(d,{user:'mock-bob',body:{requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar:LEGACY,nickname:'말랑한 호떡'}}),201);
 ok(await call(d,{method:'POST',path:'/transition',user:'mock-bob',body:{sessionId:b.sessionId,seq:1,zoneEpoch:0,zoneId:STUDY_ZONE_ID},now:T+100}));
 const first=ok(await message(d,a.sessionId,'첫 대화',T+100),201).message;
 const ack=ok(await presence(d,a.sessionId));assert.equal(ack.label,'춤추는 주먹밥');assert.deepEqual(ack.avatar,PRESET);assert.deepEqual(ack.pose,entryPose(E));
 const second=ok(await message(d,a.sessionId,'다음 대화',T+2100),201).message;
 const view=ok(await snapshot(d,b.sessionId,{user:'mock-bob',now:T+2100}));
 assert.equal(view.self.pose.zoneId,STUDY_ZONE_ID);assert.equal(view.participants.find(p=>p.id===a.sessionId).label,'춤추는 주먹밥');
 assert.deepEqual(view.messages.map(m=>m.label),['졸린 감자','춤추는 주먹밥']);assert.equal(first.label,'졸린 감자');assert.equal(second.label,'춤추는 주먹밥');
 const west=ok(await join(d,{user:'mock-bob',room:W,now:T+3000}),201),outside=ok(await snapshot(d,west.sessionId,{user:'mock-bob',room:W,now:T+3000}));
 assert.deepEqual(outside.participants.map(p=>p.id),[west.sessionId]);assert.deepEqual(outside.messages,[]);assert.equal((await snapshot(d,a.sessionId,{room:W,now:T+3000})).status,409);
 assert.equal(JSON.stringify(view).includes('mock-alice'),false);assert.equal(JSON.stringify(view).includes('mock-bob'),false);
 assert.deepEqual(d.rows("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name"),schema,'nickname uses existing label; no migration');
});

test('all six outfit colors roundtrip with nickname changes to a second same-region user',async t=>{
 const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{user:'mock-bob'}),201);
 for(const [i,outfit] of AVATAR_OUTFIT_IDS.entries()){
  const name='감자 대장 '+i,selection={preset:'school-day',outfit},now=T+(i+1)*1000;
  const ack=ok(await presence(d,a.sessionId,{now,body:{sessionId:a.sessionId,seq:i+1,pose:entryPose(E),avatar:selection,nickname:name}}));
  assert.equal(ack.label,name);assert.deepEqual(ack.avatar,selection);
  const peer=ok(await snapshot(d,b.sessionId,{user:'mock-bob',now})).participants.find(p=>p.id===a.sessionId);assert.equal(peer.label,name);assert.deepEqual(peer.avatar,selection);
 }
 assert.equal(d.rows('SELECT * FROM room_receipts').length,2,'profile updates create no tick receipts');
});

test('duplicate or stale nickname updates return the authoritative label and cannot renew or regress profile',async t=>{
 const d=db(t),a=ok(await join(d),201),selection={preset:'power-fit',outfit:'clay'},pose={...entryPose(E),x:3};
 const body={sessionId:a.sessionId,seq:5,pose,avatar:selection,nickname:'새로운 주먹밥'},current=ok(await presence(d,a.sessionId,{body})),before=stored(d);
 for(const seq of [5,3]){const stale=ok(await presence(d,a.sessionId,{now:T+2000,body:{...body,seq,avatar:PRESET,pose:entryPose(E),nickname:'예전 감자'}}));assert.equal(stale.duplicate,true);assert.equal(stale.seq,5);assert.equal(stale.label,'새로운 주먹밥');assert.deepEqual(stale.avatar,selection);assert.deepEqual(stale.pose,pose);assert.equal(stale.expiresAt,current.expiresAt);assert.deepEqual(stored(d),before);}
 assert.equal((await presence(d,a.sessionId,{now:T+1499,body:{...body,seq:6,nickname:'너무 빠른 감자'}})).status,429);assert.deepEqual(stored(d),before);
 assert.equal((await presence(d,a.sessionId,{user:'mock-bob',now:T+2000,body:{...body,seq:99}})).status,409);
 assert.equal((await presence(d,a.sessionId,{room:W,now:T+2000,body:{...body,seq:99}})).status,409);
 d.failNextBatchAt=1;assert.equal((await presence(d,a.sessionId,{now:T+2000,body:{...body,seq:6,nickname:'실패한 감자'}})).status,503);assert.deepEqual(stored(d),before,'batch failure rolls back label and avatar together');
 assert.equal((await presence(d,a.sessionId,{now:current.expiresAt,body:{...body,seq:99}})).data.code,'session_expired');assert.deepEqual(stored(d),before);
});

test('join receipt binds normalized nickname, exact retry is nonextending, and rejoin keeps the chosen name',async t=>{
 const d=db(t),body={requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar:PRESET,nickname:'  춤추는　주먹밥  '},a=ok(await join(d,{body}),201),before=stored(d);
 assert.equal(a.self.label,'춤추는 주먹밥');assert.equal(ok(await join(d,{body:{...body,nickname:'춤추는 주먹밥'},now:T+10000})).sessionId,a.sessionId);assert.deepEqual(stored(d),before);
 for(const nickname of ['다른 주먹밥',undefined]){const next={...body,nickname};if(nickname===undefined)delete next.nickname;assert.equal((await join(d,{body:next,now:T+11000})).data.code,'request_conflict');assert.deepEqual(stored(d),before);}
 const renamed=ok(await presence(d,a.sessionId,{now:T+12000}));
 const retry=ok(await join(d,{body,now:T+13000}));assert.equal(retry.self.label,renamed.label,'retry shows current accepted name, never the old receipt name');
 const rejoined=ok(await join(d,{body:{...body,requestId:crypto.randomUUID(),nickname:renamed.label},now:T+14000}),201);assert.notEqual(rejoined.sessionId,a.sessionId);assert.equal(rejoined.self.label,renamed.label);assert.equal((await join(d,{body,now:T+15000})).data.code,'session_expired');
});

test('legacy joins without nickname keep their original fingerprints and movement preserves an existing label',async t=>{
 const d=db(t);
 for(const [i,room] of [E,LEGACY_ROOM].entries()){
  const user='mock-old-'+i,id=crypto.randomUUID(),requestId=crypto.randomUUID(),body={requestId,share:true,...(getRegion(room)?{scope:REGIONAL_SCOPE}:{}),avatar:LEGACY};
  const fp=createHash('sha256').update(JSON.stringify(getRegion(room)?{avatar:LEGACY,scope:REGIONAL_SCOPE}:LEGACY)).digest('hex');
  d.sqlite.prepare('INSERT INTO room_presence VALUES(?,?,?,?,?,?,?,?,?,?)').run(user,room,id,label(id),JSON.stringify(LEGACY),JSON.stringify(entryPose(room)),0,T,T,T+PRESENCE_TTL);
  d.sqlite.prepare('INSERT INTO room_receipts VALUES(?,?,?,?,?,?,?)').run(user,requestId,room,'join',id,fp,T);
  const before=stored(d,user),retry=ok(await join(d,{user,room,body,now:T+10000}));assert.equal(retry.sessionId,id);assert.equal(retry.self.label,label(id));assert.deepEqual(stored(d,user),before);
  const ack=ok(await presence(d,id,{user,room,now:T+11000,body:{sessionId:id,seq:1,pose:entryPose(room),avatar:LEGACY}}));assert.equal(ack.label,label(id));assert.deepEqual(ack.avatar,LEGACY);
 }
 const fresh=ok(await join(d,{body:{requestId:crypto.randomUUID(),share:true,scope:REGIONAL_SCOPE,avatar:LEGACY}}),201);assert.equal(fresh.self.label,label(fresh.sessionId));
});

test('zone compare-and-swap fences nickname edits and blocks still hide renamed participants and their messages',async t=>{
 const d=db(t),a=ok(await join(d),201),b=ok(await join(d,{user:'mock-bob'}),201);
 ok(await message(d,a.sessionId,'지역 대화',T),201);
 const transitioned=ok(await call(d,{method:'POST',path:'/transition',body:{sessionId:a.sessionId,seq:1,zoneEpoch:0,zoneId:STUDY_ZONE_ID},now:T+1000})),before=stored(d);
 assert.equal(transitioned.self.label,'졸린 감자');
 const stale=await presence(d,a.sessionId,{now:T+2000,body:{sessionId:a.sessionId,seq:99,pose:entryPose(E),avatar:PRESET,nickname:'오래된 감자'}});assert.equal(stale.data.code,'zone_changed');assert.deepEqual(stored(d),before);
 ok(await presence(d,a.sessionId,{now:T+2000,body:{sessionId:a.sessionId,seq:2,pose:transitioned.self.pose,avatar:PRESET,nickname:'새로운 감자'}}));
 ok(await call(d,{method:'POST',path:`/participants/${a.sessionId}/block`,user:'mock-bob',now:T+3000,body:{sessionId:b.sessionId}}));
 const hidden=ok(await snapshot(d,b.sessionId,{user:'mock-bob',now:T+3000}));assert.deepEqual(hidden.participants.map(p=>p.id),[b.sessionId]);assert.deepEqual(hidden.messages,[]);
});

test('two real transports backed by SQLite synchronize nickname and outfit, reconnect, and retain regional isolation',async t=>{
 const d=db(t),events={alice:[],bob:[]};let now=T;
 const make=user=>new RoomConnection({now:()=>now,onSnapshot:view=>events[user].push(view),fetcher:(path,options={})=>handleRoomsRequest(new Request('https://site.test'+path,{...options,headers:{...options.headers,'oai-authenticated-user-id':'mock-'+user,...(options.method==='GET'?{}:{origin:'https://site.test'})}}),d,now)});
 const alice=make('alice'),bob=make('bob');
 try{
  await alice.select(E);await bob.select(E);await alice.join(PRESET,'졸린 감자');await bob.join(LEGACY,'말랑한 호떡');
  assert.equal(alice.acceptedNickname,'졸린 감자');assert.equal(bob.acceptedNickname,'말랑한 호떡');
  now+=1000;const choice={preset:'tech-worker',outfit:'navy'};alice.update(null,choice,'춤추는 주먹밥');await alice.flushPresence();await bob.poll();
  assert.equal(alice.acceptedNickname,'춤추는 주먹밥');assert.deepEqual(alice.acceptedAvatar,choice);assert.equal(events.bob.at(-1).participants.find(p=>p.id===alice.sessionId).label,'춤추는 주먹밥');
  const oldSession=alice.sessionId;await alice.select(E);await alice.join(choice,alice.nickname);assert.notEqual(alice.sessionId,oldSession);assert.equal(alice.acceptedNickname,'춤추는 주먹밥');
  await bob.select(W);await bob.join(LEGACY,bob.nickname);assert.deepEqual(events.bob.at(-1).participants.map(p=>p.id),[bob.sessionId]);await alice.poll();assert.deepEqual(events.alice.at(-1).participants.map(p=>p.id),[alice.sessionId]);
 }finally{alice.leave();bob.leave();await new Promise(resolve=>setTimeout(resolve,0));}
});
