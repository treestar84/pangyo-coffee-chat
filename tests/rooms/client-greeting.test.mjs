import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('function greetPerson('),source.indexOf('function createPersonRow('));
function setup(){const peer={id:'peer',label:'친구'},input={value:'',disabled:false,readOnly:false,focus(){this.focused=true;}},feedback={},dialog={open:true,closed:false,close(){this.closed=true;this.open=false;}},calls=[];const c={sendBusy:false,dialogTriggers:new Map(),network:{state:'live',sessionId:'self-east',cafeId:'pangyo-east',selfExpiresAt:200,serverNow:()=>100},document:{hidden:false},navigator:{onLine:true},selectedRegion:{id:'pangyo-east'},draftUncertain:new Set(),snapshot:{cafeId:'pangyo-east',sessionId:'self-east',self:{id:'self-east',own:true},participants:[peer]},$:id=>({'#chatInput':input,'#chatFeedback':feedback,'#peopleDialog':dialog})[id],mobileLayout:{matches:true},setMobileComposer:v=>calls.push(['composer',v]),rememberDraft:()=>calls.push(['draft']),resizeComposer(){},updateComposer(){}};vm.createContext(c);vm.runInContext(source.slice(source.indexOf('function closeDialog('),source.indexOf("$$('[data-open]')"))+fn,c);return{c,peer,input,feedback,dialog,calls};}
test('person action prepares an explicit regional greeting but never sends it',()=>{const t=setup();assert.equal(t.c.greetPerson(t.peer),true);assert.match(t.input.value,/친구님/);assert.ok(t.input.focused);assert.ok(t.dialog.closed);assert.match(t.feedback.textContent,/개인 메시지는 아니에요/);assert.equal(t.calls.length,2);});
test('existing draft is not overwritten on repeat or another person',()=>{const t=setup();t.input.value='내가 작성 중인 글';t.c.greetPerson(t.peer);t.c.greetPerson(t.peer);assert.equal(t.input.value,'내가 작성 중인 글');});
test('departed, own, offline, disabled and uncertain-send states cannot start a greeting',()=>{for(const mode of ['departed','own','offline','disabled','pending']){const t=setup();if(mode==='departed')t.c.snapshot.participants=[];if(mode==='own')t.peer.own=true;if(mode==='offline')t.c.network.state='offline';if(mode==='disabled')t.input.disabled=true;if(mode==='pending')t.c.network.pendingMessage={};assert.equal(t.c.greetPerson(t.peer),false,mode);assert.equal(t.input.value,'');assert.equal(t.dialog.closed,false);}});
test('secondary actions live inside a native dialog while participants remain directly reachable',()=>{const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');const menu=html.slice(html.indexOf('<dialog id="moreToolsDialog"'),html.indexOf('<dialog id="joinDialog"'));for(const id of ['customizeAvatar','roomMemoButton','photoButton','recenterButton','backToCity']){assert.ok(menu.includes('id="'+id+'"'));assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);}assert.ok(!menu.includes('id="peopleButton"'));assert.ok(html.includes('id="moreToolsButton"'));});
test('nested more-menu dialog returns focus to a visible menu trigger',()=>{const trigger={},hiddenAction={closest:()=>({})},more={open:true,close(){c.document.activeElement={};}},target={open:false,showModal(){this.open=true;}},map=new Map();const c={entrySurfaceRevision:0,document:{activeElement:hiddenAction},npcUI:undefined,stopMobileMovement(){},setMobileTools(){},setGestureTray(){},$:s=>s==='#avatarCustomizeDialog'?target:trigger,$$:()=>[more],dialogTriggers:map,scene:null};vm.createContext(c);vm.runInContext(source.slice(source.indexOf('function showDialog('),source.indexOf('function closeDialog(')),c);c.showDialog('avatarCustomizeDialog');assert.equal(map.get(target),trigger);assert.ok(target.open);assert.equal(c.entrySurfaceRevision,1);});

test('greeting transfers delayed dialog close focus to composer rather than people launcher',()=>{const t=setup(),launcher={};t.c.dialogTriggers.set(t.dialog,launcher);t.c.greetPerson(t.peer);assert.equal(t.c.dialogTriggers.get(t.dialog),t.input);t.input.focused=false;t.c.dialogTriggers.get(t.dialog).focus();assert.equal(t.input.focused,true);assert.ok(t.dialog.closed);});
test('ordinary close retains original trigger and canceled greeting leaves focus target alone',()=>{const t=setup(),launcher={};t.c.dialogTriggers.set(t.dialog,launcher);t.c.network.pendingMessage={};assert.equal(t.c.greetPerson(t.peer),false);assert.equal(t.c.dialogTriggers.get(t.dialog),launcher);t.c.closeDialog(t.dialog);assert.equal(t.c.dialogTriggers.get(t.dialog),launcher);});

test('person greeting preserves unresolved existing draft and explains both public scope and delivery uncertainty',()=>{const t=setup();t.input.value='이전 전송 결과를 모르는 글';t.c.draftUncertain.add('pangyo-east');t.c.greetPerson(t.peer);assert.equal(t.input.value,'이전 전송 결과를 모르는 글');assert.match(t.feedback.textContent,/개인 메시지는 아니에요/);assert.match(t.feedback.textContent,/전송 결과가 불확실/);assert.match(t.feedback.textContent,/대화 내역/);assert.ok(t.input.focused);assert.equal(t.calls.length,2);});

function personAction(t){
 const list={};const item=()=>({dataset:{},append(){},isConnected:true,parentElement:list});
 const select=t.c.$;t.c.$=key=>key==='#peopleList'?list:select(key);
 t.c.document.createElement=item;t.c.avatarMini=item;
 vm.runInContext(source.slice(source.indexOf('function createPersonRow('),source.indexOf('function renderPeople(')),t.c);
 const row=t.c.createPersonRow(t.peer),button=row.personElements.greet;
 return Object.assign(button.onclick,{row,button,list});
}
test('person greeting with an unresolved prior send opens its existing status in one action without retrying',()=>{
 for(const mobile of [true,false]){
  const t=setup(),activate=personAction(t);
  const pending={requestId:'previous-send',text:'기존 전송'};
  t.c.network.pendingMessage=pending;t.input.value='기존 초안';t.input.readOnly=true;
  t.feedback.textContent='앞선 전송 결과를 확인해 주세요.';
  t.feedback.focus=options=>{t.feedback.focusOptions=options;};
  t.feedback.retry={click:()=>assert.fail('no implicit retry')};
  t.c.network.send=()=>assert.fail('no implicit send');
  t.c.mobileLayout.matches=mobile;
  assert.equal(activate(),false);
  assert.equal(t.dialog.closed,true);
  assert.equal(t.c.dialogTriggers.get(t.dialog),t.feedback);
  assert.equal(t.feedback.focusOptions?.preventScroll,true);
  assert.equal(t.feedback.textContent,'앞선 전송 결과를 확인해 주세요.');
  assert.equal(t.input.value,'기존 초안');assert.equal(t.input.focused,undefined);
  assert.equal(t.c.network.pendingMessage,pending);
  assert.deepEqual(t.calls,mobile?[['composer',true]]:[]);
 }
});
test('old receipt recovery does not transfer on departed rows, non-live connection or an active send',()=>{
 for(const mode of ['departed','offline','sending','empty']){
  const t=setup(),activate=personAction(t);
  t.c.network.pendingMessage={requestId:'old'};t.input.value='기존 초안';
  t.feedback.textContent=mode==='empty'?'':'앞선 결과 확인';
  if(mode==='departed')t.c.snapshot.participants=[];
  if(mode==='offline')t.c.network.state='offline';
  if(mode==='sending')t.c.sendBusy=true;
  assert.equal(activate(),false,mode);
  assert.equal(t.dialog.closed,false,mode);assert.equal(t.input.value,'기존 초안');assert.deepEqual(t.calls,[]);
 }
});

test('a second person opens the already written public draft without implying it is a new greeting for that person',()=>{
 const t=setup(),first=personAction(t);t.c.network.send=()=>assert.fail('greeting never sends');
 assert.equal(first(),true);
 const original=t.input.value;assert.match(original,/친구님/);
 t.dialog.closed=false;t.dialog.open=true;
 t.peer={id:'different',label:'이웃'};t.c.snapshot.participants=[t.peer];
 assert.equal(personAction(t)(),true);
 assert.equal(t.input.value,original);assert.doesNotMatch(t.input.value,/이웃/);
 assert.match(t.feedback.textContent,/작성 중인 글을 그대로 열었어요/);
 assert.match(t.feedback.textContent,/같은 지역 모두에게.*개인 메시지는 아니에요/);
 assert.equal(t.dialog.closed,true);assert.equal(t.c.dialogTriggers.get(t.dialog),t.input);assert.ok(t.input.focused);
});

test('the existing people row has an accessible public-draft action name, not a direct-message promise',()=>{
 const t=setup();
 const node=()=>({dataset:{},append(){},remove(){},isConnected:true});
 const list={children:[],firstElementChild:undefined,insertBefore(row){this.children.push(row);row.parentElement=this;}};
 const nodes=t.c.$;
 t.c.$=key=>key==='#peopleList'?list:nodes(key);
 t.c.document={createElement:node};t.c.avatarMini=node;t.c.updateAvatarMini=()=>{};
 t.c.zoneLabel=()=> '광장';t.c.currentZone='plaza';t.c.STUDY_ZONE_ID='study';
 vm.runInContext(source.slice(source.indexOf('function createPersonRow('),source.indexOf('function createMessageRow(')),t.c);
 t.c.renderPeople([t.peer]);
 const greet=list.children[0].personElements.greet;
 assert.equal(greet.textContent,'광장에 인사');
 assert.match(greet.ariaLabel,/^광장에 인사.*공개 초안 열기.*친구/);
 assert.doesNotMatch(greet.ariaLabel,/님에게/);
 assert.equal(greet.onclick(),true);assert.match(t.input.value,/친구님/);
 assert.match(t.feedback.textContent,/인사 초안이에요/);
});

test('a stale rendered person can never open or prefill a draft across a region, session, expired lease or network change',()=>{
 for(const [name,change] of [
  ['selection changed',t=>{t.c.selectedRegion={id:'pangyo-west'};}],
  ['snapshot region',t=>{t.c.snapshot.cafeId='pangyo-west';}],
  ['transport region',t=>{t.c.network.cafeId='pangyo-west';}],
  ['snapshot self mismatch',t=>{t.c.snapshot.self.id='new';}],
  ['snapshot not owned',t=>{t.c.snapshot.self.own=false;}],
  ['unconfirmed roster',t=>{t.c.snapshot.participants=null;}],
  ['session replaced',t=>{t.c.network.sessionId='new';}],
  ['join removed',t=>{t.c.network.sessionId=null;}],
  ['expired now',t=>{t.c.network.selfExpiresAt=100;}],
  ['paused',t=>{t.c.network.paused=true;}],
  ['hidden',t=>{t.c.document.hidden=true;}],
  ['lost network',t=>{t.c.navigator.onLine=false;}],
 ]){
  const t=setup(),activate=personAction(t);t.input.value='기존 초안';change(t);
  assert.equal(activate(),false,name);
  assert.equal(t.dialog.closed,false,name);assert.equal(t.input.value,'기존 초안',name);
  assert.deepEqual(t.calls,[],name);
 }
});
test('peer greeting preserves spacing-only drafts and derives a fresh empty draft from the current label',()=>{
 for(const value of ['', ' \n  \t ']){
  const t=setup(),activate=personAction(t);t.input.value=value;
  t.c.snapshot.participants=[{...t.peer,label:'최신 이름'}];
  assert.equal(activate(),true);
  if(value){assert.equal(t.input.value,value);assert.match(t.feedback.textContent,/작성 중인 글을 그대로/);}
  else{assert.match(t.input.value,/최신 이름님/);assert.doesNotMatch(t.input.value,/친구님/);}
  assert.equal(t.c.dialogTriggers.get(t.dialog),t.input);
 }
});

test('closed, removed, disabled and displaced People actions cannot change the composer or move focus',()=>{
 for(const [name,disable] of [
  ['dialog closed',(t)=>t.dialog.open=false],
  ['row removed',(_,action)=>action.row.isConnected=false],
  ['row moved',(_,action)=>action.row.parentElement={}],
  ['action disabled',(_,action)=>action.button.disabled=true],
  ['action hidden',(_,action)=>action.button.hidden=true],
  ['own action hidden',(_,action)=>action.row.personElements.actions.hidden=true],
 ]){
  const t=setup(),action=personAction(t);const launcher={};t.c.dialogTriggers.set(t.dialog,launcher);
  disable(t,action);assert.equal(action(),false,name);
  assert.equal(t.input.value,'',name);assert.equal(t.input.focused,undefined,name);
  assert.equal(t.dialog.closed,false,name);assert.equal(t.c.dialogTriggers.get(t.dialog),launcher,name);
  assert.deepEqual(t.calls,[],name);
 }
});
test('a retained roster button never acts twice after People closes',()=>{
 const t=setup(),action=personAction(t);assert.equal(action(),true);
 t.input.focused=false;
 assert.equal(action(),false);assert.equal(t.input.focused,false);assert.equal(t.calls.length,2);
});

test('closing Hide confirmation returns focus to the existing People launcher, not a vanished row or an unrelated chat action',()=>{
 const calls=[],nodes={},launcher={isConnected:true,getClientRects:()=>[{}],focus(){calls.push('people');}},generic={focus(){calls.push('generic');}},stored=new Map(),all=[];
 const dialog=id=>{const events={};return {id,open:false,addEventListener(k,fn){events[k]=fn;},showModal(){this.open=true;},close(){this.open=false;},dispatch(k){events[k]();}};};
 const people=dialog('peopleDialog'),modal=dialog('moderationDialog'),row={isConnected:true,getClientRects:()=>[]};
 Object.assign(nodes,{'#peopleButton':launcher,'#peopleDialog':people,'#moderationDialog':modal,'#roomToolbar button':generic,'#closeChat':generic,'#moderationPreview':{},'#moderationFeedback':{},'#reportChoices':{},'#deleteMessage':{},'#blockPerson':{}});
 all.push(people,modal);
 const c={entrySurfaceRevision:0,moderationEpoch:0,selectedMessage:null,document:{activeElement:row,hidden:false,body:{classList:{contains:()=>false}}},chatOpen:true,zoneBusy:false,scene:null,npcUI:undefined,stopMobileMovement(){},setMobileTools(){},setGestureTray(){},autoJoin:{observe(){}},network:{state:'live'},dialogTriggers:stored,$(key){return key==='dialog[open]'?all.find(x=>x.open):nodes[key]},$$(key){return key==='dialog'?all:key==='dialog[open]'?all.filter(x=>x.open):[]}};
 vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('function showDialog('),source.indexOf("$('#moreToolsDialog').addEventListener"))+source.slice(source.indexOf('function openModeration('),source.indexOf('\n',source.indexOf('function openModeration('))),c);
 people.open=true;c.openModeration({presenceId:'p',label:'기존 이름',own:false},{returnFocus:launcher});
 assert(modal.open&&!people.open);assert.equal(stored.get(modal),launcher);
 people.dispatch('close');assert.deepEqual(calls,[]);
 modal.close();modal.dispatch('close');assert.deepEqual(calls,['people']);assert.equal(c.selectedMessage,null);assert(!people.open);
 c.document.activeElement=generic;c.openModeration({presenceId:'from-chat',id:'m',label:'채팅 사람',own:false});
 assert.equal(stored.get(modal),generic);
});
