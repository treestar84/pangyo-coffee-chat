import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RoomConnection} from '../../public/city/interior/room-network.js';

const E='pangyo-east',W='pangyo-west',S='mock-session';
const avatar={preset:'school-day',outfit:'sage'},newAvatar={preset:'power-fit',outfit:'plum'};
const pose={zoneId:'plaza',zoneEpoch:0,x:0,z:17,rotation:0,action:'idle'};
const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
function snapshot({seq=0,label='졸린 감자',selection=avatar,position=pose,room=E,sessionId=S}={}){const self={id:sessionId,own:true,seq,label,avatar:selection,pose:position,expiresAt:55000};return{cafeId:room,sessionId,self,participants:[self],messages:[],occupancy:1,serverTime:10000};}
function setup(t,fetcher){const events=[];let id=0;const network=new RoomConnection({fetcher,onSnapshot:data=>events.push(data),uuid:()=>`00000000-0000-4000-8000-${String(++id).padStart(12,'0')}`,now:()=>10000});t.after(()=>network.leave());return{network,events};}
const ack=(body,overrides={})=>({ok:true,seq:body.seq,label:body.nickname??'졸린 감자',avatar:body.avatar,pose:body.pose,serverTime:11000,expiresAt:56000,duplicate:false,...overrides});

test('nickname and optional outfit survive join and presence, while omitted names keep old wire shape',async t=>{
 const requests=[];const {network}=setup(t,async(url,o)=>{const body=o.body?JSON.parse(o.body):{};requests.push([url,body]);return response(url.endsWith('/join')?snapshot():url.endsWith('/presence')?ack(body):{});});
 await network.select(E);await network.join(avatar,'졸린 감자');assert.equal(requests.find(([url])=>url.endsWith('/join'))[1].nickname,'졸린 감자');assert.equal(network.acceptedNickname,'졸린 감자');
 network.update(pose,newAvatar,'춤추는 감자');await network.flushPresence();const sent=requests.find(([url])=>url.endsWith('/presence'))[1];assert.equal(sent.nickname,'춤추는 감자');assert.deepEqual(sent.avatar,newAvatar);assert.equal(network.acceptedNickname,'춤추는 감자');
 network.leave();await network.select(E);await network.join(avatar);assert.equal(Object.hasOwn(requests.filter(([url])=>url.endsWith('/join')).at(-1)[1],'nickname'),false);network.update(pose,avatar);await network.flushPresence();assert.equal(Object.hasOwn(requests.filter(([url])=>url.endsWith('/presence')).at(-1)[1],'nickname'),false);
});

test('an edit during a delayed join remains local and is flushed after the original receipt settles',async t=>{
 const gate=deferred(),requests=[];const {network}=setup(t,async(url,o)=>{const body=o.body?JSON.parse(o.body):{};requests.push([url,body]);if(url.endsWith('/join'))return gate.promise;return response(url.endsWith('/presence')?ack(body):{});});
 await network.select(E);const joining=network.join(avatar,'졸린 감자');await Promise.resolve();network.update(null,newAvatar,'새로운 주먹밥');gate.resolve(response(snapshot()));await joining;
 assert.equal(network.nickname,'새로운 주먹밥');assert.deepEqual(network.avatar,newAvatar);assert.equal(network.acceptedNickname,'졸린 감자');assert.equal(network.dirty,true);
 await network.flushPresence();assert.equal(network.acceptedNickname,'새로운 주먹밥');assert.deepEqual(network.acceptedAvatar,newAvatar);assert.equal(requests.filter(([url])=>url.endsWith('/join')).length,1);
});

test('uncertain join retains identical nickname/outfit body then publishes the newest edited profile',async t=>{
 const bodies=[],writes=[];let joins=0;const {network}=setup(t,async(url,o)=>{const body=o.body?JSON.parse(o.body):{};if(url.endsWith('/join')){bodies.push(body);if(++joins===1)throw Error('committed response lost');return response(snapshot());}if(url.endsWith('/presence')){writes.push(body);return response(ack(body));}return response({});});
 await network.select(E);await assert.rejects(network.join(avatar,'졸린 감자'));network.update(null,newAvatar,'새로운 주먹밥');await network.join(newAvatar,'새로운 주먹밥');
 assert.deepEqual(bodies[1],bodies[0]);assert.equal(network.nickname,'새로운 주먹밥');assert.equal(network.acceptedNickname,'졸린 감자');await network.flushPresence();assert.deepEqual(writes[0].avatar,newAvatar);assert.equal(writes[0].nickname,'새로운 주먹밥');assert.equal(network.acceptedNickname,'새로운 주먹밥');
});

test('normalized nickname ACK is authoritative but never overwrites desired nickname or later unsent edit',async t=>{
 const gate=deferred();let writes=0;const {network}=setup(t,async(url,o)=>{const body=o.body?JSON.parse(o.body):{};if(url.endsWith('/join'))return response(snapshot());if(url.endsWith('/presence')){if(++writes===1)return gate.promise;return response(ack(body));}return response({});});
 await network.select(E);await network.join(avatar,'졸린 감자');network.update(null,null,'  춤추는  감자  ');const sent=network.flushPresence();network.update(null,newAvatar,'새로운 호떡');gate.resolve(response(ack({seq:1,nickname:'춤추는 감자',avatar,pose})));await sent;
 assert.equal(network.acceptedNickname,'춤추는 감자');assert.equal(network.nickname,'새로운 호떡');assert.deepEqual(network.avatar,newAvatar);assert.equal(network.dirty,true);await network.flushPresence();assert.equal(network.acceptedNickname,'새로운 호떡');assert.equal(network.nickname,'새로운 호떡');
});

test('late old snapshot cannot regress acknowledged nickname, avatar or own participant label',async t=>{
 const gate=deferred();const {network,events}=setup(t,async(url,o)=>url.endsWith('/join')?response(snapshot()):url.includes('?sessionId')?gate.promise:url.endsWith('/presence')?response(ack(JSON.parse(o.body))):response({}));
 await network.select(E);await network.join(avatar,'졸린 감자');const poll=network.poll();network.update(null,newAvatar,'춤추는 주먹밥');await network.flushPresence();gate.resolve(response(snapshot()));await poll;
 assert.equal(network.acceptedNickname,'춤추는 주먹밥');assert.deepEqual(network.acceptedAvatar,newAvatar);assert.equal(events.at(-1).self.label,'춤추는 주먹밥');assert.equal(events.at(-1).participants[0].label,'춤추는 주먹밥');assert.equal(events.at(-1).self.seq,1);
});

test('duplicate higher-sequence ACK adopts stored profile rather than the stale request body',async t=>{
 const currentPose={...pose,x:5};const {network}=setup(t,async url=>url.endsWith('/join')?response(snapshot()):url.endsWith('/presence')?response(ack({seq:5,nickname:'진짜 최신 감자',avatar:newAvatar,pose:currentPose},{duplicate:true})):response({}));
 await network.select(E);await network.join(avatar,'졸린 감자');network.update({...pose,x:2},avatar,'오래된 감자');await network.flushPresence();
 assert.equal(network.acceptedSeq,5);assert.equal(network.seq,5);assert.equal(network.acceptedNickname,'진짜 최신 감자');assert.deepEqual(network.acceptedAvatar,newAvatar);assert.deepEqual(network.acceptedPose,currentPose);
});

test('older presence ACK cannot roll back a newer accepted snapshot or newest desired profile',async t=>{
 const gate=deferred();const {network}=setup(t,async url=>url.endsWith('/join')?response(snapshot()):url.endsWith('/presence')?gate.promise:response({}));
 await network.select(E);await network.join(avatar,'졸린 감자');network.update(null,avatar,'중간 감자');const write=network.flushPresence();network.apply(snapshot({seq:2,label:'최신 감자',selection:newAvatar}));network.update(null,newAvatar,'더 최신 감자');gate.resolve(response(ack({seq:1,nickname:'중간 감자',avatar,pose})));await write;
 assert.equal(network.acceptedSeq,2);assert.equal(network.acceptedNickname,'최신 감자');assert.deepEqual(network.acceptedAvatar,newAvatar);assert.equal(network.nickname,'더 최신 감자');assert.equal(network.dirty,true);
});

test('old-server duplicate ACK does not misidentify old body as accepted and requests a snapshot',async t=>{
 const {network}=setup(t,async url=>url.endsWith('/join')?response(snapshot()):url.endsWith('/presence')?response({seq:5,duplicate:true,expiresAt:55000}):response({}));
 await network.select(E);await network.join(avatar,'졸린 감자');network.update(null,newAvatar,'확인 전 감자');await network.flushPresence();assert.equal(network.acceptedSeq,0);assert.equal(network.acceptedNickname,'졸린 감자');assert.deepEqual(network.acceptedAvatar,avatar);assert.ok(network.pollTimer);
});

test('transition retains edits queued before and during it and flushes them only in the acknowledged zone',async t=>{
 const gate=deferred(),writes=[];let transitionBody;const {network}=setup(t,async(url,o)=>{const body=o.body?JSON.parse(o.body):{};if(url.endsWith('/join'))return response(snapshot());if(url.endsWith('/transition')){transitionBody=body;return gate.promise;}if(url.endsWith('/presence')){writes.push(body);return response(ack(body));}return response({});});
 await network.select(E);await network.join(avatar,'졸린 감자');network.update(null,newAvatar,'출발 전 감자');const transition=network.transition('study');network.update({...pose,x:7},newAvatar,'공부하는 감자');await network.flushPresence();assert.equal(writes.length,0);
 const study={zoneId:'study',zoneEpoch:1,x:0,z:6.8,rotation:0,action:'idle'};gate.resolve(response(snapshot({seq:transitionBody.seq,position:study})));await transition;assert.equal(network.nickname,'공부하는 감자');assert.equal(network.dirty,true);await network.flushPresence();assert.deepEqual(writes[0].pose,study);assert.equal(writes[0].nickname,'공부하는 감자');assert.deepEqual(writes[0].avatar,newAvatar);
});

test('region switch and departed join fence nickname ACKs without carrying accepted peer state',async t=>{
 const gate=deferred();const {network,events}=setup(t,async url=>url.endsWith('/join')?gate.promise:response({}));
 await network.select(E);const join=network.join(avatar,'졸린 감자');await Promise.resolve();await network.select(W);gate.resolve(response(snapshot()));await join;assert.equal(network.cafeId,W);assert.equal(network.sessionId,null);assert.equal(network.acceptedNickname,null);assert.equal(events.length,0);
});

test('legacy avatar property order does not mark an unchanged join as a new profile edit',async t=>{
 const local={color:'mint',hair:'short',accessory:'none'},stored={color:'mint',accessory:'none',hair:'short'};
 const {network}=setup(t,async url=>response(url.endsWith('/join')?snapshot({selection:stored}):{}));
 await network.select(E);await network.join(local);assert.equal(network.dirty,false);assert.equal(network.moveTimer,undefined);assert.deepEqual(network.acceptedAvatar,stored);
});

test('snapshot reconciliation after uncertain transition flushes queued nickname in the accepted zone',async t=>{
 const writes=[];const study={zoneId:'study',zoneEpoch:1,x:0,z:6.8,rotation:0,action:'idle'};
 const {network}=setup(t,async(url,o)=>{if(url.endsWith('/join'))return response(snapshot());if(url.endsWith('/transition'))throw Error('response lost');if(url.includes('?sessionId'))return response(snapshot({seq:1,position:study}));if(url.endsWith('/presence')){const body=JSON.parse(o.body);writes.push(body);return response(ack(body));}return response({});});
 await network.select(E);await network.join(avatar,'졸린 감자');await assert.rejects(network.transition('study'));network.update(null,newAvatar,'공부하는 감자');await network.poll();assert.equal(network.pendingTransition,null);assert.ok(network.moveTimer);await network.flushPresence();assert.equal(writes[0].nickname,'공부하는 감자');assert.deepEqual(writes[0].pose,study);
});
