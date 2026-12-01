import {getRegionalCafeConcept,getRegionalStudyConcept} from '../../public/city/interior/regional-cafe-concepts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {REGIONS,regionForCafe,getRegion,DEFAULT_REGION_ID,STUDY_ZONE_ID} from '../../public/city/interior/regions.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const cafe={key:REGIONS[0].cafeIds[0],name:'모의 카페'};
const nodes=new Map();const element=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:false});return nodes.get(id);};
test('regional roster stays shared while only matching-zone avatars reach the scene',()=>{
 const calls={scene:[],people:[],messages:[]},context={selectedRegion:REGIONS[0],currentZone:'plaza',selectedCafe:null,cafes:[cafe],snapshot:null,acceptedPose:null,localPose:null,network:{sessionId:'s',state:'live',pendingTransition:null,transitioning:false},scene:{setParticipants:p=>calls.scene.push(p),setZone(){},setSelf(){},resume(){}},firstSnapshot:false,lastParticipantsKey:'',lastMessageKey:'',lastMessages:[],unread:0,chatOpen:true,followingLatest:true,updateHistoryControls(){},zoneBusy:false,document:{hidden:false},$:id=>id==='dialog[open]'?null:element(id),updateLocation(){},renderPeople:p=>calls.people.push(p),renderMessages:m=>calls.messages.push(m),renderConnection(){},flattened:p=>({...p,...p.pose})};vm.createContext(withSocialUI(context));vm.runInContext(extract('function receiveSnapshot(','function avatarMini('),context);
 const self={id:'s',own:true,pose:{zoneId:'plaza',zoneEpoch:0}},outside={id:'outside',pose:{zoneId:'plaza'}},inside={id:'inside',pose:{zoneId:cafe.key}},message={id:'region-chat',text:'모든 카페에서 공유'};
 const snapshot={cafeId:REGIONS[0].id,sessionId:'s',self,participants:[self,outside,inside],messages:[message],occupancy:3};context.receiveSnapshot(snapshot);assert.deepEqual(calls.scene.at(-1).map(x=>x.id),['outside']);assert.equal(calls.people.at(-1).length,3);
 context.receiveSnapshot({...snapshot,self:{...self,pose:{zoneId:cafe.key,zoneEpoch:1}},participants:[{...self,pose:{zoneId:cafe.key,zoneEpoch:1}},outside,inside]});assert.deepEqual(calls.scene.at(-1).map(x=>x.id),['inside']);assert.equal(calls.people.at(-1).length,3);assert.equal(context.lastMessages[0].id,'region-chat');assert.equal(calls.messages.length,1,'entering a cafe does not erase/rebuild shared chat');
 const before=calls.scene.length;context.receiveSnapshot({...snapshot,cafeId:REGIONS[1].id});assert.equal(calls.scene.length,before,'other-region data is ignored');
});
test('same region navigation does not select a new network room or clear its lease',async()=>{
 const calls=[],context={STUDY_ZONE_ID,walkRequest:0,selectedRegion:REGIONS[0],destinationCafe:null,currentZone:'plaza',selectedCafe:null,selectionGeneration:0,zoneRequest:0,zoneBusy:false,sendBusy:false,authKnown:true,catalogPage:0,portalPage:0,arcadeFilter:-1,cafes:[cafe],localPose:null,PLAZA_ENTRY:{x:0,z:17},ENTRY:{x:0,z:6.8},scene:{setCafes(){},setZone(){}},regionCafes:()=>[cafe],$:element,updateLocation(){},changeZone:async id=>calls.push(['zone',id]),network:{select:async id=>calls.push(['select',id])}};vm.createContext(withSocialUI(context));vm.runInContext(extract('async function chooseRegion(','async function changeZone('),context);
 await context.chooseRegion(REGIONS[0],{zoneId:STUDY_ZONE_ID});assert.equal(calls.length,1);assert.deepEqual(calls[0],['zone',STUDY_ZONE_ID]);assert.equal(context.selectionGeneration,0);
 await context.chooseRegion(REGIONS[1]);assert.deepEqual(calls.at(-1),['select',REGIONS[1].id]);assert.equal(context.selectionGeneration,1);assert.equal(context.currentZone,'plaza');assert.equal(context.authKnown,false);
});
test('legacy cafe deep links arrive at plaza with an explicit destination and no autojoin',async()=>{
 const calls=[],context={URLSearchParams,location:{search:'?cafe='+encodeURIComponent(cafe.key)},cafes:[cafe],regionForCafe,getRegion,DEFAULT_REGION_ID,STUDY_ZONE_ID,toast(){},chooseRegion:(...args)=>calls.push(args)};vm.createContext(withSocialUI(context));vm.runInContext(extract('function selectFromURL(','let catalogGeneration='),context);await context.selectFromURL();assert.equal(calls[0][0].id,REGIONS[0].id);assert.equal(calls[0][1].zoneId,'plaza');assert.equal(calls[0][1].destination.key,cafe.key);assert.equal(calls[0][1].historyMode,'replace');
});
test('regional consent and mobile keyboard alternatives are present in actual HTML',()=>{
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');for(const id of ['regionChoices','catalogFilter','clearCatalogFilter','catalogNext','catalogPrevious','browseCafes','returnPlaza','portalInteract','destinationEnter','destinationWalk','studyButton','legacyZoneNote','retryTransition'])assert.ok(html.includes(`id="${id}"`),id);assert.match(html,/카페 안 대화도 광장 전체에 공유돼요/);assert.doesNotMatch(html,/공간은 같아도, 대화는 카페별로 나뉘어요|독립 채널/);assert.match(source,/snapshot\.messages=\[\];snapshot\.participants=\[\];snapshot\.occupancy=0/,'block clears all cached linkage until authoritative response');
});
test('directory walking waits for the dialog close frame and aborts if the region changed',async()=>{
 const queued=[],calls=[],context={selectionGeneration:0,walkRequest:0,zoneRequest:0,regionCafes:()=>[cafe],getPortalByCafe:()=>({index:0}),destinationCafe:null,selectedCafe:null,updateLocation(){},currentZone:'plaza',zoneBusy:false,network:{pendingTransition:null},document:{hidden:false},$:()=>null,requestAnimationFrame:callback=>queued.push(callback),scene:{resume:()=>calls.push('resume'),canvas:{focus:()=>calls.push('focus')},moveToCafe:id=>{calls.push(id);return true;}},toast(){},changeZone:async()=>{}};vm.createContext(withSocialUI(context));vm.runInContext(extract('async function walkToCafe(','async function chooseRegion('),context);
 const walking=context.walkToCafe(cafe);assert.deepEqual(calls,[]);queued.shift()();await walking;assert.deepEqual(calls,['resume','focus',cafe.key]);
 calls.length=0;const canceled=context.walkToCafe(cafe);context.selectionGeneration++;queued.shift()();await canceled;assert.deepEqual(calls,[]);
});
test('scrollable directory rows and action stacks cannot flex-shrink over adjacent cafes',()=>{
 const css=fs.readFileSync(new URL('../../public/city/interior/room.css',import.meta.url),'utf8');assert.match(css,/\.channel-list>\.channel-option\{flex:0 0 auto;min-height:0;height:auto;/);assert.match(css,/\.channel-option \.cafe-actions>button\{flex:0 0 auto\}/);
});
test('legacy deletion requires a named, irreversible, separate-scope confirmation in the actual UI',()=>{
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');for(const id of ['manageLegacyChat','legacyDialog','legacyCafeSearch','legacyCafeSelect','legacySelectedCafe','legacyDeleteWarning','legacyDeleteFeedback','legacyDelete'])assert.ok(html.includes(`id="${id}"`));assert.match(html,/이전 버전의 카페별 내 대화만 삭제해요/);assert.match(html,/새 광장과 합치거나 자동으로 삭제하지 않아요/);assert.match(html,/복구할 수 없어요\. 현재 광장의 대화·위치·참여는 바뀌지 않아요/);
});
test('legacy confirmation fixes its target before await and never selects or clears the active region',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r),calls=[],elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,{textContent:''});return elements.get(id);};
 const other={key:REGIONS[1].cafeIds[0],name:'다른 카페'},context={$,cafes:[cafe,other],legacySelectedCafeId:cafe.key,legacyDeleteBusy:false,legacyDeleteEpoch:0,authKnown:true,selectionGeneration:8,network:{paused:false,eraseLegacyOwn:id=>{calls.push(id);return pending;}},renderLegacyControls(){}};vm.createContext(withSocialUI(context));vm.runInContext(extract("$('#legacyDelete').onclick=","$('#eraseMyChat').onclick"),context);
 assert.deepEqual(calls,[]);const request=$('#legacyDelete').onclick();context.legacySelectedCafeId=other.key;resolve({ok:true});await request;assert.deepEqual(calls,[cafe.key]);assert.match($('#legacyDeleteFeedback').textContent,new RegExp(cafe.name));assert.equal(context.selectionGeneration,8);assert.equal(context.legacyDeleteBusy,false);
});
test('canceled legacy confirmation ignores late success and never claims deletion completed',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r),elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,{textContent:''});return elements.get(id);};const context={$,cafes:[cafe],legacySelectedCafeId:cafe.key,legacyDeleteBusy:false,legacyDeleteEpoch:0,authKnown:true,selectionGeneration:1,network:{paused:false,eraseLegacyOwn:()=>pending,cancelLegacyErase(){}},renderLegacyControls(){}};vm.createContext(withSocialUI(context));vm.runInContext(extract('function cancelLegacyDeletion()',"$('#manageLegacyChat').onclick")+extract("$('#legacyDelete').onclick=","$('#eraseMyChat').onclick"),context);
 const request=$('#legacyDelete').onclick();context.cancelLegacyDeletion();const warning=$('#legacyDeleteFeedback').textContent;resolve({ok:true});await request;assert.equal($('#legacyDeleteFeedback').textContent,warning);assert.match(warning,/이미 완료됐을 수 있어요/);assert.doesNotMatch(warning,/삭제했어요/);assert.equal(context.legacyDeleteBusy,false);
});

// Isolated regional tests supply the new independent composer/bubble UI dependencies.
function withSocialUI(context){const defaults={getRegionalCafeConcept,getRegionalStudyConcept,selectedRegion:null,nickname:'춤추는 감자대장',autoJoin:{suppressed:false,blocked:false,attempted:false,select(){},hold(){},pause(){},leave(){},observe(){}},drafts:new Map(),stopFallbackEmote(){},rememberDraft(){},resizeComposer(){},clearSpeech(){},setGestureTray(){},renderSpeech(){},speech:{clear(){},update(){}}};for(const [key,value] of Object.entries(defaults))if(!(key in context))context[key]=value;return context;}
