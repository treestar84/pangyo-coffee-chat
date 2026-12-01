import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {AVATAR_PRESETS,AVATAR_OUTFIT_COLORS,getAvatarPreset} from '../../public/city/interior/avatar-presets.js';
import {normalizeNickname,randomNickname,saveNicknameSetting} from '../../public/city/interior/room-profile.js';
import {DEFAULT_AVATAR,AVATAR_STORAGE_KEY,normalizeLocalAvatar,readAvatarSetting,saveAvatarSetting} from '../../public/city/interior/avatar-selection.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../../public/city/interior/room.css',import.meta.url),'utf8');
const cut=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const json=value=>JSON.parse(JSON.stringify(value));
function setup(saved=null){
 const nodes=new Map(),calls=[],values=new Map(saved===null?[]:[[AVATAR_STORAGE_KEY,JSON.stringify(saved)]]);
 const document={activeElement:null};
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.events={};this.textContent='';this.style={values:{},setProperty(k,v){this.values[k]=v;}};}
  append(...children){this.children.push(...children);}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,v){this.events[k]=v;}
  querySelectorAll(){return this.children;}
  focus(){document.activeElement=this;}
  close(){this.open=false;}
 }
 const $=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
 const all=()=>[...nodes.values()].flatMap(n=>n.children);
 const $$=selector=>all().filter(n=>selector==='[data-avatar-preset]'?n.dataset.avatarPreset:selector==='[data-outfit]'?n.dataset.outfit:n.dataset.avatarKey);
 document.createElement=tag=>new Element(tag);
 const localStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
 const avatar=readAvatarSetting(localStorage);
 const context={nickname:'춤추는 감자대장',nicknameUpdatePending:false,normalizeNickname,randomNickname,saveNicknameSetting,snapshot:null,renderPeople(){},toast:message=>calls.push(['toast',message]),autoJoin:{hold(){}},navigator:{onLine:true},$, $$,document,localStorage,AVATAR_PRESETS,AVATAR_OUTFIT_COLORS,getAvatarPreset,DEFAULT_AVATAR,normalizeLocalAvatar,saveAvatarSetting,
  COLORS:{mint:['세이지','#8ba892'],cream:['오트','#ddcbaa'],coral:['클레이','#c88770'],sky:['하늘','#8caebd'],violet:['라일락','#a79bbb'],charcoal:['차콜','#5e6c63']},HAIR:{short:'숏 헤어',bob:'단발',curly:'컬리'},ACCESSORIES:{none:'없음',cap:'캡',beanie:'비니',headphones:'헤드폰'},
  avatar,legacyAvatar:avatar.preset?{...DEFAULT_AVATAR}:{...avatar},avatarSelectionRevision:0,avatarUpdatePending:false,
  scene:{setAvatar:a=>calls.push(['scene',json(a)])},network:{sessionId:null,joining:false,acceptedAvatar:null,update:(p,a,n)=>{context.network.nickname=n;calls.push(['update',p,json(a)]);},join:()=>{throw Error('No automatic join');},send:()=>{throw Error('No automatic send');}}
 };
 vm.createContext(context);vm.runInContext(cut('function updateAvatarMini(','function zoneLabel(')+cut('function renderAvatarSharing()','function updateFallbackPose(')+cut('function flattened(','function clearShared('),context);
 return {context,$,$$,calls,values,document,Element,select:context.selectAvatar};
}

test('all seven preset values normalize to exactly one field; old options retain exact legacy shape',()=>{
 for(const preset of AVATAR_PRESETS)assert.deepEqual(normalizeLocalAvatar({preset:preset.id}),{preset:preset.id});
 assert.deepEqual(normalizeLocalAvatar({color:'coral',hair:'curly',accessory:'cap',oldVersion:2}),{color:'coral',hair:'curly',accessory:'cap'});
 for(const invalid of [null,[],42,'bold-city',{preset:'unknown'},{preset:'__proto__'},{preset:'bold-city',color:'mint'},{preset:'bold-city',url:'https://evil.invalid'},{color:'__proto__',hair:'short',accessory:'none'},{color:'mint'}])assert.deepEqual(normalizeLocalAvatar(invalid),DEFAULT_AVATAR);
 const first=normalizeLocalAvatar(null);first.color='coral';assert.equal(normalizeLocalAvatar(null).color,'mint');
});
test('unavailable, malformed and old settings safely load without rewriting or leaking other fields',()=>{
 assert.deepEqual(readAvatarSetting({getItem(){throw Error('blocked');}}),DEFAULT_AVATAR);
 assert.deepEqual(readAvatarSetting({getItem:()=>'{'}),DEFAULT_AVATAR);
 assert.deepEqual(readAvatarSetting({getItem:()=>JSON.stringify({preset:'twin-beat'})}),{preset:'twin-beat'});
 assert.equal(saveAvatarSetting({setItem(){throw Error('quota');}},{preset:'twin-beat'}),false);
 let stored;assert.equal(saveAvatarSetting({setItem:(key,value)=>{assert.equal(key,AVATAR_STORAGE_KEY);stored=JSON.parse(value);}},{color:'sky',hair:'bob',accessory:'beanie',ignored:'data'}),true);assert.deepEqual(stored,{color:'sky',hair:'bob',accessory:'beanie'});
 assert.match(source,/try\{avatar=readAvatarSetting\(localStorage\);\}catch/,'the localStorage getter itself can throw');
});
test('real selector code creates seven named native buttons with fixed, original illustration paths',()=>{
 const {$,calls}=setup();const cards=$('#avatarPresets').children;assert.equal(cards.length,7);assert.equal(calls.filter(c=>c[0]==='update').length,0);
 for(const [i,card] of cards.entries()){
  assert.equal(card.tagName,'button');assert.equal(card.type,'button');assert.equal(card.dataset.avatarPreset,AVATAR_PRESETS[i].id);assert.equal(card.attrs['aria-pressed'],'false');assert.ok(card.ariaLabel.includes(AVATAR_PRESETS[i].name));
  const img=card.children[0].children[0];assert.equal(img.src,AVATAR_PRESETS[i].thumbnail);assert.equal(img.alt,'');
  const asset=fs.readFileSync(new URL('../../public'+img.src,import.meta.url),'utf8');assert.match(asset,/Original character selection illustration/);assert.doesNotMatch(asset,/<script|<image|https?:\/\/(?!www\.w3\.org)/);
 }
});
test('one card action saves an exact preset and updates local scene only before a session exists',()=>{
 const {$,values,calls,context}=setup();const card=$('#avatarPresets').children[1];card.focus();card.onclick();
 assert.deepEqual(json(context.avatar),{preset:'twin-beat'});assert.deepEqual(JSON.parse(values.get(AVATAR_STORAGE_KEY)),{preset:'twin-beat'});assert.equal(context.document.activeElement,card);assert.equal(card.attrs['aria-pressed'],'true');assert.equal($('#avatarPresets').children.filter(b=>b.attrs['aria-pressed']==='true').length,1);
 assert.deepEqual(calls.at(-1),['scene',{preset:'twin-beat'}]);assert.equal(calls.filter(c=>c[0]==='update').length,0);assert.equal($('#avatarSelectionStatus').textContent,'트윈 비트 선택');
});
test('live selection uses only the existing presence updater and never claims confirmed sharing',()=>{
 const {context,$,calls}=setup();context.network.sessionId='self';$('#avatarPresets').children[3].onclick();
 assert.deepEqual(calls.at(-1),['update',null,{preset:'power-fit'}]);assert.equal(context.avatarUpdatePending,true);assert.doesNotMatch($('#avatarSelectionStatus').textContent,/공유했|동기화|전송했/);
});
test('storage denial still applies choice and truthfully says this screen only',()=>{
 const {context,$,calls}=setup();context.localStorage.setItem=()=>{throw Error('denied');};$('#avatarPresets').children[6].onclick();assert.deepEqual(json(context.avatar),{preset:'classic-gentleman'});assert.match(calls.find(c=>c[0]==='toast')[1],/기기 저장은 사용할 수 없어요/);
});
test('optional old editor returns to remembered legacy options with no preset or extra fields',()=>{
 const saved={color:'coral',hair:'bob',accessory:'cap'},{$,context,select}=setup(saved);select({preset:'school-day'});const button=$('#hairOptions').children.find(b=>b.dataset.value==='curly');button.onclick();assert.deepEqual(json(context.avatar),{...saved,hair:'curly'});assert.equal($('#avatarPresets').children.filter(b=>b.attrs['aria-pressed']==='true').length,0);assert.equal(button.attrs['aria-pressed'],'true');
});
test('keyboard arrows move native focus without selection; Home and End retain bounded navigation',()=>{
 const {$,document,values}=setup(),list=$('#avatarPresets'),cards=list.children;cards[0].focus();let prevented=0;const key=key=>list.events.keydown({key,preventDefault(){prevented++;}});key('ArrowLeft');assert.equal(document.activeElement,cards[6]);key('Home');assert.equal(document.activeElement,cards[0]);key('End');assert.equal(document.activeElement,cards[6]);key('ArrowDown');assert.equal(document.activeElement,cards[0]);assert.equal(prevented,4);assert.equal(values.size,0);key('Enter');assert.equal(prevented,4,'native activation is not intercepted');
});
test('only unacknowledged own selection overrides stale snapshots, never peers or confirmed state',()=>{
 const {context,select}=setup();context.network.sessionId='self';select({preset:'tech-worker'});const self={id:'self',own:true,label:'춤추는 감자대장',avatar:{preset:'bold-city'},pose:{zoneId:'study',x:2,z:4}};assert.deepEqual(json(context.flattened(self).avatar),{preset:'tech-worker'});assert.deepEqual(json(context.flattened({...self,id:'peer',own:false}).avatar),{preset:'bold-city'});
 context.network.acceptedAvatar={preset:'tech-worker'};context.renderAvatarSharing();assert.equal(context.avatarUpdatePending,false);assert.deepEqual(json(context.flattened(self).avatar),{preset:'bold-city'},'a later authoritative state is not overwritten forever');
});
test('a selection changed during automatic join is queued after join without changing the idempotent request',async()=>{
 const {context,calls,select}=setup();let resolve,requested;context.selectedRegion={id:'east',label:'동판교'};context.selectionGeneration=1;context.mobileLayout={matches:false};context.toast=()=>{};
 context.network.join=a=>{requested=json(a);context.network.joining=true;return new Promise(r=>resolve=r);};
 vm.runInContext(cut('async function joinRegion()','async function requestParticipation('),context);
 const flight=context.joinRegion();select({preset:'campus-professor'});assert.deepEqual(requested,DEFAULT_AVATAR);assert.equal(calls.filter(c=>c[0]==='update').length,1,'joining retains the latest desired profile without posting a presence before a session');
 context.network.sessionId='self';context.network.joining=false;resolve({self:{label:'춤추는 감자대장',avatar:requested}});await flight;
 assert.deepEqual(calls.at(-1),['update',null,{preset:'campus-professor'}]);assert.equal(context.avatarUpdatePending,true);
});
test('join with unchanged choice does not send an unnecessary update and obsolete join cannot update a new region',async()=>{
 for(const obsolete of [false,true]){const {context,calls,select}=setup({preset:'school-day'});let resolve;context.selectedRegion={id:'east',label:'동판교'};context.selectionGeneration=1;context.mobileLayout={matches:false};context.toast=()=>{};context.network.join=()=>new Promise(r=>resolve=r);vm.runInContext(cut('async function joinRegion()','async function requestParticipation('),context);const flight=context.joinRegion();if(obsolete){context.selectionGeneration++;select({preset:'twin-beat'});}context.network.sessionId='self';resolve({self:{label:'춤추는 감자대장',avatar:{preset:'school-day'}}});await flight;assert.equal(calls.filter(c=>c[0]==='update').length,0);}
});
test('mini avatar updater uses allowlisted art and clears prior preset on legacy/invalid data',()=>{
 const {context,Element}=setup(),node=new Element();context.updateAvatarMini(node,{preset:'classic-gentleman'});assert.equal(node.dataset.preset,'classic-gentleman');assert.equal(node.style.values['--avatar-image'],'url("/city/interior/portraits/classic-gentleman.svg")');context.updateAvatarMini(node,{color:'coral'});assert.equal(node.style.values['--avatar-image'],'none');assert.equal(node.dataset.preset,'');assert.equal(node.style.values['--avatar'],'#c88770');context.updateAvatarMini(node,{preset:'https://evil.invalid'});assert.equal(node.style.values['--avatar-image'],'none');assert.equal(node.style.values['--avatar'],'#8ba892');
});
test('compact selector uses seven images and native overflow without secondary paragraphs',()=>{
 const picker=html.slice(html.indexOf('<dialog id="avatarDialog"'),html.indexOf('<dialog id="avatarCustomizeDialog"'));
 assert.match(picker,/id="avatarPresets"[^>]*role="group"[^>]*추천 아바타 7종/);assert.doesNotMatch(picker,/<p|avatarIntro|avatarSharingNote|avatar-illustration-note|avatar-legacy/);
 assert.match(html,/id="customizeAvatar"[^>]*data-open="avatarCustomizeDialog"/);assert.match(html,/id="nicknameForm"/);assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);assert.match(css,/\.avatar-dialog\{[^}]*overflow:auto/);assert.match(css,/\.avatar-preset:focus-visible\{outline:3px/);assert.match(css,/\.avatar-preset\{[^}]*min-height:44px/);assert.match(css,/repeat\(4,minmax\(44px,1fr\)\)/);
});

test('manual retry preserves the old join request but then applies a selection made after its uncertain result',async()=>{
 const {context,calls,select}=setup();let resolve;context.selectedRegion={id:'east',label:'동판교'};context.selectionGeneration=1;context.mobileLayout={matches:false};context.toast=()=>{};context.network.joinRequest={requestId:'stable-request',avatar:{...DEFAULT_AVATAR}};select({preset:'classic-gentleman'});const requestBefore=json(context.network.joinRequest);context.network.join=()=>new Promise(r=>resolve=r);vm.runInContext(cut('async function joinRegion()','async function requestParticipation('),context);const flight=context.joinRegion();assert.equal(context.avatarUpdatePending,true);context.network.sessionId='self';assert.deepEqual(json(context.flattened({id:'self',avatar:DEFAULT_AVATAR}).avatar),{preset:'classic-gentleman'});resolve({self:{label:'춤추는 감자대장',avatar:DEFAULT_AVATAR}});await flight;assert.deepEqual(json(context.network.joinRequest),requestBefore);assert.deepEqual(calls.at(-1),['update',null,{preset:'classic-gentleman'}]);
});

test('an older matching ACK cannot clear a newer selection while another presence is queued or in flight',()=>{
 for(const flag of ['dirty','moving','transitioning','pendingTransition']){const {context,select}=setup();context.network.sessionId='self';context.network.acceptedAvatar={preset:'bold-city'};context.network[flag]=true;select({preset:'bold-city'});assert.equal(context.avatarUpdatePending,true,flag);context.network[flag]=false;context.renderAvatarSharing();assert.equal(context.avatarUpdatePending,false,flag);}
});
test('renderer retry uses a newer confirmed presence ACK before the next full snapshot arrives',()=>{
 const {context}=setup();context.network.sessionId='self';context.network.acceptedAvatar={preset:'twin-beat'};context.network.acceptedSeq=9;const old={id:'self',seq:8,label:'춤추는 감자대장',avatar:{preset:'bold-city'},pose:{zoneId:'study'}};assert.deepEqual(json(context.flattened(old).avatar),{preset:'twin-beat'});assert.deepEqual(json(context.flattened({...old,seq:10}).avatar),{preset:'bold-city'});assert.deepEqual(json(context.flattened({...old,id:'peer'}).avatar),{preset:'bold-city'});
});

test('nickname and outfit changes during a pending join keep the original receipt then flush newest profile',async()=>{
 const {context,calls,select}=setup({preset:'bold-city'});let resolve,requested;
 context.selectedRegion={id:'east',label:'동판교'};context.selectionGeneration=1;context.mobileLayout={matches:false};
 context.network.join=(a,n)=>{requested={avatar:json(a),nickname:n};context.network.joinRequest={requestId:'same',...requested};context.network.joining=true;return new Promise(r=>resolve=r);};
 vm.runInContext(cut('async function joinRegion()','async function requestParticipation('),context);
 const flight=context.joinRegion();context.selectNickname('회의탈출 만두사장');select({preset:'twin-beat',outfit:'plum'});
 assert.equal(context.network.joinRequest.nickname,'춤추는 감자대장');assert.deepEqual(json(context.network.joinRequest.avatar),{preset:'bold-city'});assert.equal(context.network.nickname,'회의탈출 만두사장');
 context.network.sessionId='self';context.network.joining=false;resolve({self:{label:requested.nickname,avatar:requested.avatar}});await flight;
 assert.equal(context.nickname,'회의탈출 만두사장');assert.equal(context.network.nickname,'회의탈출 만두사장');assert.deepEqual(calls.at(-1),['update',null,{preset:'twin-beat',outfit:'plum'}]);
});
test('nickname ACK races never replace current local edit or peer names',()=>{
 const {context}=setup();context.network.sessionId='self';context.selectNickname('졸고있는 식빵요정');context.network.acceptedNickname='춤추는 감자대장';context.network.acceptedSeq=8;
 const stale={id:'self',own:true,seq:7,label:'춤추는 감자대장',avatar:DEFAULT_AVATAR,pose:{}};
 assert.equal(context.flattened(stale).name,'졸고있는 식빵요정');assert.equal(context.flattened({...stale,id:'peer',own:false}).name,'춤추는 감자대장');
 context.network.acceptedNickname='졸고있는 식빵요정';context.network.moving=true;context.renderAvatarSharing();assert.equal(context.nicknameUpdatePending,true);context.network.moving=false;context.renderAvatarSharing();assert.equal(context.nicknameUpdatePending,false);assert.equal(context.flattened(stale).name,'졸고있는 식빵요정');assert.equal(context.nickname,'졸고있는 식빵요정');
});
test('nickname storage denial keeps the edit in memory and exposes only truthful failure feedback',()=>{
 const {context,$}=setup();context.localStorage.setItem=()=>{throw Error('denied');};assert.equal(context.selectNickname('야근하는 양말탐정'),true);assert.equal(context.nickname,'야근하는 양말탐정');assert.match($('#nicknameFeedback').textContent,/이 화면에만/);assert.equal(context.selectNickname('telegram_me'),false);assert.equal(context.nickname,'야근하는 양말탐정');
});
test('preset outfit selection uses the palette allowlist and original omits the optional field',()=>{
 const {context,$,select}=setup({preset:'twin-beat'});$('#outfitOptions').children.find(b=>b.dataset.outfit==='sage').onclick();assert.deepEqual(json(context.avatar),{preset:'twin-beat',outfit:'sage'});$('#outfitOptions').children.find(b=>b.dataset.outfit==='original').onclick();assert.deepEqual(json(context.avatar),{preset:'twin-beat'});select({preset:'twin-beat',outfit:'https://evil.invalid'});assert.deepEqual(json(context.avatar),DEFAULT_AVATAR);
});
