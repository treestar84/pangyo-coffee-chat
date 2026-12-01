import {getRegionalCafeConcept,getRegionalStudyConcept} from '../../public/city/interior/regional-cafe-concepts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {RoomConnection} from '../../public/city/interior/room-network.js';
import {REGIONS,STUDY_ZONE_ID,DEFAULT_REGION_ID,regionForCafe,getRegion,cafesForRegion} from '../../public/city/interior/regions.js';
import {getCafePortals,getPortalByCafe,PLAZA_ENTRY,ENTRY,getZoneSeats} from '../../public/city/interior/world.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
const cafes=JSON.parse(fs.readFileSync(new URL('../../public/city/interior/cafes.json',import.meta.url),'utf8')).cafes;
const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const avatar={color:'mint',hair:'short',accessory:'none'};
function setup(region=REGIONS[0],{fallback=false,frames=false,transitionHandler=null}={}){
 const calls=[],nodes=new Map(),queued=[],doc={hidden:false,activeElement:null},$=id=>{if(id==='dialog[open]')return null;if(!nodes.has(id))nodes.set(id,{hidden:false,textContent:'',focus(){doc.activeElement=this;}});return nodes.get(id);};
 let state={zoneId:'plaza',zoneEpoch:7,...PLAZA_ENTRY,rotation:0,action:'idle'},seq=10;
 const snapshot=()=>({cafeId:region.id,sessionId:'session-'+region.id,serverTime:10000,occupancy:3,self:{id:'self',label:'나',own:true,seq,expiresAt:55000,pose:{...state},avatar},participants:[{id:'self',label:'나',own:true,seq,pose:{...state},avatar},{id:'outside',label:'광장 친구',pose:{zoneId:'plaza',zoneEpoch:0,x:20,z:-6},avatar},{id:'study-friend',label:'스터디 친구',pose:{zoneId:STUDY_ZONE_ID,zoneEpoch:0,x:1,z:2},avatar}],messages:[{id:'region-message',text:'지역 대화'}]});
 const network=new RoomConnection({now:()=>10000,uuid:()=> 'request-one',fetcher:async(url,options)=>{const body=options.body&&JSON.parse(options.body);calls.push({url,body,method:options.method});if(url.endsWith('/join'))return Response.json(snapshot());if(url.endsWith('/transition')){if(transitionHandler)await transitionHandler(body);state={...(body.zoneId==='plaza'?PLAZA_ENTRY:ENTRY),zoneId:body.zoneId,zoneEpoch:state.zoneEpoch+1,rotation:0,action:'idle'};seq=body.seq;return Response.json(snapshot());}if(url.includes('?sessionId'))return Response.json(snapshot());return Response.json({ok:true,expiresAt:55000,serverTime:10000,seq:body?.seq});}});
 const seen={walk:[],people:[],zone:[],messages:[],locations:[],toasts:[]},scene=fallback?null:{resume(){},pause(){},setJoystick(){},cancelZoneChange(){},setZone:z=>seen.zone.push(z),setSelf(){},setCafes(){},setParticipants:p=>seen.people.push(p),canvas:{focus(){doc.activeElement=this;}},moveToCafe:id=>{seen.walk.push(id);return true;}};
 const context={cafes,selectedRegion:region,currentZone:'plaza',selectedCafe:null,destinationCafe:null,selectionGeneration:0,zoneRequest:0,walkRequest:0,zoneBusy:false,sendBusy:false,authKnown:true,catalogPage:0,portalPage:0,arcadeFilter:-1,localPose:{...state},acceptedPose:{...state},avatar,network,scene,document:doc,$,STUDY_ZONE_ID,PLAZA_ENTRY,ENTRY,getPortalByCafe,getCafePortals,regionCafes:()=>cafesForRegion(cafes,context.selectedRegion.id),requestAnimationFrame:fn=>frames?queued.push(fn):fn(),toast:t=>seen.toasts.push(t),updateFallbackPose(){},updateLocation:opts=>{seen.locations.push(opts);$('#studyButton').hidden=context.currentZone!=='plaza';$('#returnPlaza').hidden=context.currentZone==='plaza';},snapshot:null,firstSnapshot:true,lastParticipantsKey:'',lastMessageKey:'',lastMessages:[],chatOpen:true,followingLatest:true,updateHistoryControls(){},unread:0,flattened:p=>({...p,...p.pose}),renderPeople(){},renderMessages:m=>seen.messages.push(m),renderConnection(){}};
 vm.createContext(withSocialUI(context));vm.runInContext(extract('function receiveSnapshot(','function avatarMini(')+extract('async function walkToCafe(',"$('#retryTransition').onclick="),context);network.onSnapshot=context.receiveSnapshot;
 return {context,network,calls,seen,queued,doc,$,async join(){await network.select(region.id);await network.join(avatar);},snapshot};
}
test('all 278 normal cafe destinations stay in their regional plaza, in 3D and 2D',async t=>{
 assert.equal(cafes.length,278);let visited=0;
 for(const region of REGIONS)for(const fallback of [false,true]){
  const h=setup(region,{fallback});t.after(()=>h.network.leave());await h.join();const {network,context,calls}=h,before={session:network.sessionId,lease:network.selfExpiresAt,epoch:network.pose.zoneEpoch,region:network.cafeId,chat:context.lastMessages[0],clears:context.selectionGeneration};
  for(const cafe of context.regionCafes()){
   assert.equal(await context.walkToCafe(cafe),true,cafe.key);assert.equal(context.currentZone,'plaza');assert.equal(network.sessionId,before.session);assert.equal(network.selfExpiresAt,before.lease);assert.equal(network.pose.zoneEpoch,before.epoch);assert.equal(network.cafeId,before.region);assert.equal(context.lastMessages[0],before.chat);assert.equal(context.selectionGeneration,before.clears);assert.equal(context.destinationCafe.key,cafe.key);
   if(fallback){const target=getPortalByCafe(context.regionCafes(),cafe.key).target;assert.equal(network.pose.x,target.x);assert.equal(network.pose.z,target.z);assert.equal(network.pose.zoneId,'plaza');}else assert.equal(h.seen.walk.at(-1),cafe.key);visited++;
  }
  assert.equal(calls.filter(c=>c.url.endsWith('/join')).length,1);assert.equal(calls.some(c=>c.url.endsWith('/transition')),false);if(!fallback)assert.deepEqual(h.seen.people.at(-1).map(p=>p.id),['outside']);network.leave();
 }
 assert.equal(visited,556);
});
test('direct study entry and return preserve regional session and chat, with safe button focus',async t=>{
 for(const region of REGIONS){const h=setup(region);t.after(()=>h.network.leave());await h.join();h.doc.activeElement=h.$('#studyButton');assert.equal(await h.context.changeZone(STUDY_ZONE_ID),true);assert.equal(h.context.currentZone,STUDY_ZONE_ID);assert.equal(h.doc.activeElement,h.$('#returnPlaza'));assert.deepEqual(h.seen.people.at(-1).map(p=>p.id),['study-friend']);assert.equal(h.context.lastMessages[0].id,'region-message');h.doc.activeElement=h.$('#returnPlaza');assert.equal(await h.context.changeZone('plaza'),true);assert.equal(h.doc.activeElement,h.$('#studyButton'));assert.equal(h.network.pose.zoneEpoch,9);assert.equal(h.network.sessionId,'session-'+region.id);assert.equal(h.calls.filter(c=>c.url.endsWith('/join')).length,1);assert.deepEqual(h.calls.filter(c=>c.url.endsWith('/transition')).map(c=>c.body.zoneId),['study','plaza']);h.network.leave();}
});
test('new client actions reject every legacy cafe zone without widening or erasing it',async t=>{
 const h=setup();t.after(()=>h.network.leave());await h.join();const cafe=h.context.regionCafes()[0],before=h.calls.length;assert.equal(await h.context.changeZone(cafe.key),false);assert.equal(h.calls.length,before);
 const old=h.snapshot();old.self.pose={...ENTRY,zoneId:cafe.key,zoneEpoch:8,rotation:0,action:'idle'};old.participants.push({id:'legacy-friend',label:'이전 친구',pose:{zoneId:cafe.key}});h.network.apply(old);assert.equal(h.context.currentZone,cafe.key);assert.equal(h.context.lastMessages[0].id,'region-message');assert.deepEqual(h.seen.people.at(-1).map(p=>p.id),['legacy-friend']);assert.equal(h.calls.length,before);await h.context.changeZone('plaza');assert.equal(h.context.currentZone,'plaza');assert.equal(h.context.lastMessages[0].id,'region-message');
});
test('pending study transition blocks new open-cafe, Back and repeated actions until identical retry settles',async t=>{
 let rejectFirst=true,resolve;const wait=new Promise(r=>resolve=r),h=setup(REGIONS[0],{transitionHandler:async()=>{if(rejectFirst){rejectFirst=false;await wait;throw new Error('lost result');}}});t.after(()=>h.network.leave());await h.join();const cafe=h.context.regionCafes()[0];const transition=h.context.changeZone(STUDY_ZONE_ID);assert.equal(h.context.zoneBusy,true);assert.equal(await h.context.changeZone(STUDY_ZONE_ID),false);assert.equal(await h.context.walkToCafe(cafe),false);resolve();assert.equal(await transition,false);assert.equal(h.network.pendingTransition.zoneId,STUDY_ZONE_ID);assert.equal(h.$('#retryTransition').hidden,false);assert.equal(await h.context.changeZone('plaza'),false);assert.equal(await h.context.chooseRegion(REGIONS[0],{historyMode:'none',destination:cafe}),false);assert.equal(h.context.destinationCafe,null);assert.equal(h.seen.locations.at(-1).historyMode,'replace');assert.equal(await h.context.changeZone(STUDY_ZONE_ID),true);const attempts=h.calls.filter(c=>c.url.endsWith('/transition'));assert.equal(attempts.length,2);assert.deepEqual(attempts[0].body,attempts[1].body);assert.equal(h.network.pendingTransition,null);assert.equal(h.$('#retryTransition').hidden,true);assert.equal(h.context.currentZone,STUDY_ZONE_ID);
});
test('newer destination, region navigation, and explicit study entry cancel queued walking',async t=>{
 const h=setup(REGIONS[0],{frames:true});t.after(()=>h.network.leave());await h.join();const [one,two]=h.context.regionCafes();const a=h.context.walkToCafe(one),b=h.context.walkToCafe(two);h.queued.shift()();h.queued.shift()();assert.equal(await a,false);assert.equal(await b,true);assert.deepEqual(h.seen.walk,[two.key]);
 const c=h.context.walkToCafe(one);await h.context.chooseRegion(REGIONS[0],{destination:two});h.queued.shift()();assert.equal(await c,false);
 const d=h.context.walkToCafe(one);await h.context.changeZone(STUDY_ZONE_ID);h.queued.shift()();assert.equal(await d,false);assert.deepEqual(h.seen.walk,[two.key]);
});
test('open cafe selection from study leaves only the study zone, never enters a legacy cafe',async t=>{
 const h=setup(REGIONS[1],{fallback:true});t.after(()=>h.network.leave());await h.join();await h.context.changeZone(STUDY_ZONE_ID);const cafe=h.context.regionCafes()[0];assert.equal(await h.context.walkToCafe(cafe),true);assert.equal(h.context.currentZone,'plaza');assert.deepEqual(h.calls.filter(c=>c.url.endsWith('/transition')).map(c=>c.body.zoneId),['study','plaza']);assert.equal(h.network.sessionId,'session-pangyo-west');
});
test('catalog deep links in both regions never designate an indoor branch and study links are explicit',async()=>{
 const calls=[],context={URLSearchParams,location:{search:''},cafes,regionForCafe,getRegion,DEFAULT_REGION_ID,STUDY_ZONE_ID,toast(){},chooseRegion:(...args)=>calls.push(args)};vm.createContext(withSocialUI(context));vm.runInContext(extract('function selectFromURL(','let catalogGeneration='),context);
 for(const region of REGIONS){for(const id of region.cafeIds){context.location.search='?cafe='+encodeURIComponent(id)+'&zone=study';await context.selectFromURL({historyMode:'none'});const [chosen,options]=calls.at(-1);assert.equal(chosen.id,region.id);assert.equal(options.zoneId,'plaza');assert.equal(options.destination.key,id);assert.equal(options.historyMode,'none');}context.location.search='?region='+region.id+'&zone=study';await context.selectFromURL();assert.equal(calls.at(-1)[1].zoneId,STUDY_ZONE_ID);assert.equal(calls.at(-1)[1].destination,null);}
});
test('actual controls truthfully distinguish four open spaces and the sole explicit study entry',()=>{
 assert.match(html,/id="studyButton"[^>]*aria-label="별도 실내인 스터디 카페로 입장"/);assert.match(source,/\$\('#studyButton'\)\.onclick=\(\)=>changeZone\(STUDY_ZONE_ID\)/);assert.equal((html.match(/class="plan-open plan-open-/g)||[]).length,4);assert.match(html,/위쪽 스터디 카페만 별도 실내/);assert.match(source,/walk.textContent='이동'/);assert.match(source,/가상 카페로 이동/);assert.match(html,/이전 기록은 그대로 보관돼요/);assert.doesNotMatch(source,/changeZone\((?:c|cafe|destinationCafe)\.key\)/);assert.doesNotMatch(html,/걸어서 입장|모든 카페 아케이드/);
});
test('phone keyboard seat flow exposes every canonical seat without the removed picker',()=>{
 const phone=fs.readFileSync(new URL('../../public/city/interior/room-phone.js',import.meta.url),'utf8');
 assert.doesNotMatch(html,/seatDialog|마음[이에] 가는 자리/);
 assert.match(source,/getSeats:\(\)=>getZoneSeats\(currentZone\)/);
 assert.match(phone,/const seats=getSeats\(\);for\(const seat of seats\)/);
 assert.match(phone,/o.value=seat.id/);assert.match(phone,/seat.label/);assert.match(phone,/onSeat\(id\)/);
 const seats=getZoneSeats('plaza');assert.equal(new Set(seats.map(s=>s.id)).size,seats.length);assert.ok(seats.length>=24);
});
test('short landscape separates the utility row, nearby action and composer with 44px targets',()=>{
 const css=fs.readFileSync(new URL('../../public/city/interior/room.css',import.meta.url),'utf8');
 assert.match(css,/\.view-tools\{left:14px;right:auto;bottom:91px;flex-direction:row\}/);
 assert.match(css,/\.portal-controls\{right:12px;bottom:175px;max-width:180px\}/);
 assert.match(css,/width:min\(440px,calc\(100vw - 350px\)\)/);
 assert.match(css,/\.view-tools \.icon-button\{width:44px;height:44px\}/);
 assert.match(css,/\.tool-button\{min-width:44px\}/);
});

// Isolated regional tests supply the new independent composer/bubble UI dependencies.
function withSocialUI(context){const defaults={getRegionalCafeConcept,getRegionalStudyConcept,selectedRegion:null,nickname:'춤추는 감자대장',autoJoin:{suppressed:false,blocked:false,attempted:false,select(){},hold(){},pause(){},leave(){},observe(){}},drafts:new Map(),stopFallbackEmote(){},rememberDraft(){},resizeComposer(){},clearSpeech(){},setGestureTray(){},renderSpeech(){},speech:{clear(){},update(){}}};for(const [key,value] of Object.entries(defaults))if(!(key in context))context[key]=value;return context;}
