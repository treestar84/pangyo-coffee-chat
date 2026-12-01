import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const src=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
function setup(){const button={},hint={},solo={hidden:true,disabled:true},input={disabled:false,readOnly:false},calls=[];const c={$$:()=>[],network:{cafeId:'pangyo',selfExpiresAt:2,serverNow:()=>1},sendBusy:false,document:{hidden:false},snapshot:null,selectedRegion:{id:'pangyo'},navigator:{onLine:true},$:id=>({'#peopleJoin':button,'#peopleSoloGreeting':solo,'#chatInput':input,'#peopleEntryHint':hint,'#peopleDialog':{close(){calls.push('close')}}})[id],requestParticipation(){calls.push('participate')}};vm.createContext(c);vm.runInContext(src.slice(src.indexOf('function roomPresence('),src.indexOf('function renderConnection('))+src.slice(src.indexOf('function renderPeopleEntry('),src.indexOf('function beginRegionalGreeting(')),c);return{c,button,hint,calls};}
test('guest can explicitly join from participants without modal blocking autojoin',()=>{const t=setup();t.c.renderPeopleEntry('guest');assert.equal(t.button.hidden,false);assert.equal(t.button.disabled,false);assert.match(t.button.textContent,/로그인/);assert.match(t.hint.textContent,/직접 보내야/);assert.equal(t.c.participateFromPeople(),true);assert.deepEqual(t.calls,['close','participate']);});
test('joining, offline and unavailable-region entry cannot duplicate requests',()=>{for(const mode of ['connecting','checking','joining','offline','region']){const t=setup();if(mode==='joining')t.c.network.joining=true;if(mode==='offline')t.c.navigator.onLine=false;if(mode==='region')t.c.selectedRegion=null;t.c.renderPeopleEntry(mode);assert.equal(t.button.disabled,true,mode);assert.equal(t.c.participateFromPeople(),false);assert.deepEqual(t.calls,[]);}});
test('existing session reconnect is never described as confirmed live or offered new join',()=>{const t=setup();t.c.network.sessionId='s';t.c.renderPeopleEntry('reconnecting');assert.equal(t.button.hidden,true);assert.match(t.hint.textContent,/다시 연결되면 참여자 목록이 돌아와요/);assert.equal(t.c.participateFromPeople(),false);});
const soloSnapshot=()=>({cafeId:'pangyo',sessionId:'s',self:{id:'s',own:true},participants:[{id:'s',own:true}],occupancy:1});
test('confirmed solo presence and public-versus-private guidance use current participants',()=>{const t=setup();t.c.network.sessionId='s';t.c.snapshot=soloSnapshot();t.c.renderPeopleEntry('live');assert.equal(t.button.hidden,true);assert.match(t.hint.textContent,/나만 참여/);t.c.snapshot.participants.push({own:false});t.c.renderPeopleEntry('live');assert.match(t.hint.textContent,/모두에게/);assert.match(t.hint.textContent,/개인 커피 제안/);});

test('participant greeting, movement and Hide controls reflect disconnection and recover without new requests',()=>{const t=setup(),actions=[{disabled:false},{disabled:false},{disabled:false}];let selector;t.c.$$=s=>{selector=s;return actions};for(const state of ['offline','reconnecting','paused','expired','guest']){t.c.renderPeopleEntry(state);assert.ok(actions.every(a=>a.disabled));assert.ok(actions.every(a=>/연결/.test(a.title)));}assert.match(selector,/greet/);assert.match(selector,/move/);assert.match(selector,/block/);t.c.network.sessionId='s';t.c.snapshot=soloSnapshot();t.c.renderPeopleEntry('live');assert.ok(actions.every(a=>!a.disabled&&a.title===''));assert.deepEqual(t.calls,[]);});

test('entry copy is state-specific without a second always-visible greeting explanation',()=>{const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');const dialog=html.slice(html.indexOf('<dialog id="peopleDialog"'),html.indexOf('</dialog>',html.indexOf('<dialog id="peopleDialog"')));assert.equal((dialog.match(/class="fine-print"/g)||[]).length,1);assert.match(dialog,/id="peopleEntryHint"/);const t=setup();t.c.renderPeopleEntry('guest');assert.match(t.hint.textContent,/닉네임·아바타·가상 이동/);t.c.network.sessionId='s';t.c.snapshot=soloSnapshot();t.c.snapshot.participants.push({own:false});t.c.renderPeopleEntry('live');assert.match(t.hint.textContent,/초안만/);assert.match(t.hint.textContent,/직접 보내야/);assert.match(t.hint.textContent,/개인 커피 제안/);});

test('primary phone people action enters directly without an empty participant dialog',()=>{for(const state of ['guest','ready','expired','preview']){const t=setup();t.c.network.state=state;assert.equal(t.c.beginPeopleEntry(),true);assert.deepEqual(t.calls,['participate']);}});
test('primary phone action never rejoins an existing session and blocks unusable no-session states',()=>{const t=setup();t.c.network.sessionId='s';t.c.showDialog=id=>t.calls.push(id);assert.equal(t.c.beginPeopleEntry(),true);assert.deepEqual(t.calls,['peopleDialog']);for(const state of ['checking','connecting','offline','paused']){const u=setup();u.c.network.state=state;assert.equal(u.c.beginPeopleEntry(),false);assert.deepEqual(u.calls,[]);}});

test('the people dialog confirms an existing entry instead of promising a fresh join',()=>{
 for(const receipt of ['joinRequest','outstandingJoin']){
  const t=setup();t.c.network[receipt]={};t.c.network.state='error';t.c.renderPeopleEntry('error');
  assert.equal(t.button.textContent,'입장 결과 확인');assert.match(t.hint.textContent,/이전 입장/);
  assert.equal(t.button.disabled,false);assert.equal(t.c.participateFromPeople(),true);
  assert.deepEqual(t.calls,['close','participate']);
 }
});
test('a stale enabled people dialog does not close or request entry once transport is unusable',()=>{
 for(const stop of [t=>{t.c.network.state='offline'},t=>{t.c.network.paused=true},t=>{t.c.document.hidden=true},t=>{t.c.navigator.onLine=false},t=>{t.c.selectedRegion=null}]){
  const t=setup();t.c.network.state='ready';t.c.renderPeopleEntry('ready');assert.equal(t.button.disabled,false);stop(t);
  assert.equal(t.c.participateFromPeople(),false);assert.deepEqual(t.calls,[]);
  t.c.renderPeopleEntry(t.c.network.state);assert.equal(t.button.disabled,true);
  assert.equal(t.c.beginPeopleEntry(),false);assert.deepEqual(t.calls,[]);
 }
});

test('live without a usable roster never claims there is only one participant',()=>{
 const t=setup();t.c.network.sessionId='s';
 for(const value of [null,{occupancy:0,participants:[]}]){
  t.c.snapshot=value;t.c.renderPeopleEntry('live');
  assert.match(t.hint.textContent,/확인하고 있어요/);
  assert.doesNotMatch(t.hint.textContent,/나만 참여|나만 보여/);
  assert.equal(t.button.hidden,true);assert.deepEqual(t.calls,[]);
 }
});

test('identical roster polls and receipt states do not mutate the live hint or action label',()=>{
 const t=setup(),writes={hint:[],action:[]},listen=(node,changes)=>{
  let current='';Object.defineProperty(node,'textContent',{get(){return current;},set(text){current=text;changes.push(text);}});
 };
 listen(t.hint,writes.hint);listen(t.button,writes.action);
 t.c.network.sessionId='s';t.c.snapshot=soloSnapshot();
 t.c.renderPeopleEntry('live');assert.equal(writes.hint.length,1);assert.equal(writes.action.length,1);
 for(let i=0;i<8;i++){t.c.snapshot=structuredClone(t.c.snapshot);t.c.renderPeopleEntry('live');}
 assert.equal(writes.hint.length,1,'a quiet poll must not rewrite the participation guidance');
 assert.equal(writes.action.length,1,'a quiet poll must not replace text in the repeated action');
 t.c.snapshot={...soloSnapshot(),occupancy:2};
 t.c.renderPeopleEntry('live');assert.match(t.hint.textContent,/목록에는 나만 보여요/);assert.equal(writes.hint.length,2);
 t.c.renderPeopleEntry('reconnecting');assert.match(t.hint.textContent,/다시 연결되면 참여자 목록이 돌아와요/);assert.equal(writes.hint.length,3);
 t.c.network.sessionId=null;t.c.network.outstandingJoin={};t.c.network.state='error';
 t.c.renderPeopleEntry('error');assert.equal(t.button.textContent,'입장 결과 확인');assert.match(t.hint.textContent,/이전 입장/);
 assert.equal(writes.hint.length,4);assert.equal(writes.action.length,2);
 t.c.renderPeopleEntry('error');assert.equal(writes.hint.length,4);assert.equal(writes.action.length,2);
 assert.deepEqual(t.calls,[]);
 assert.equal(t.c.participateFromPeople(),true);assert.deepEqual(t.calls,['close','participate']);
});

function soloFixture({mobile=false,value=''}={}){
 const t=setup(),calls=t.calls,input={value,disabled:false,readOnly:false,focus(opts){calls.push(['focus-input',opts.preventScroll]);}},
  cta={hidden:true,disabled:true},feedback={textContent:'기존 안내'},close={focus(){calls.push('focus-close');}},
  dialog={open:true,close(){this.open=false;calls.push('close');}};
 Object.assign(t.c.network,{state:'live',sessionId:'session-east',cafeId:'pangyo',serverNow:()=>100,selfExpiresAt:200,
  send(){assert.fail('never send here');},join(){assert.fail('never join here');}});
 t.c.snapshot={cafeId:'pangyo',sessionId:'session-east',self:{id:'session-east',own:true},participants:[{id:'session-east',own:true}],occupancy:1};
 const get=t.c.$;
 t.c.$=id=>({'#peopleSoloGreeting':cta,'#peopleDialog':dialog,'#peopleDialog [data-close]':close,
  '#chatInput':input,'#chatFeedback':feedback}[id]??get(id));
 Object.assign(t.c,{sendBusy:false,draftUncertain:new Set(),dialogTriggers:new Map([[dialog,{}]]),mobileLayout:{matches:mobile},
  setMobileComposer(open){calls.push(['mobile-composer',open]);},setGestureTray(){}});
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 const dialogMarkup=html.slice(html.indexOf('<dialog id="peopleDialog"'),html.indexOf('</dialog>',html.indexOf('<dialog id="peopleDialog"')));
 assert.match(dialogMarkup,/<button [^>]*id="peopleSoloGreeting"[^>]*\bhidden\b[^>]*>광장 인사 쓰기<\/button>/);
 const bind=src.split('\n').find(line=>line.startsWith("$('#peopleSoloGreeting').onclick="));
 assert.ok(bind,'the existing roster path should bind its direct composer action');
 vm.runInContext(src.slice(src.indexOf('function closeDialog('),src.indexOf("$$('[data-open]')"))+
  src.slice(src.indexOf('function beginRegionalGreeting('),src.indexOf('function greetPerson('))+bind,t.c);
 return{...t,input,cta,feedback,close,dialog};
}
for(const options of [{mobile:false,value:''},{mobile:true,value:' 안녕, 작성 중인 글  \n'}])test('solo roster directly opens only the existing public draft on '+(options.mobile?'phone':'desktop'),()=>{
 const t=soloFixture(options);
 t.c.renderPeopleEntry('live');assert.equal(t.cta.hidden,false);assert.equal(t.cta.disabled,false);assert.equal(t.button.hidden,true);
 assert.equal(t.cta.onclick(),true);
 assert.equal(t.input.value,options.value);assert.match(t.feedback.textContent,/같은 지역 모두에게.*개인 메시지는 아니에요/);
 assert.equal(t.c.dialogTriggers.get(t.dialog),t.input);assert.equal(t.dialog.open,false);
 assert.deepEqual(t.calls,['close',...(options.mobile?[['mobile-composer',true]]:[]),['focus-input',true]]);
 assert.equal(t.cta.onclick(),false,'old detached dialog cannot reopen the composer');assert.equal(t.calls.at(-1)[0],'focus-input');
});
test('the solo roster action fails closed on hidden, filtered, pending, stale, or disconnected context',()=>{
 for(const [name,change] of [
  ['filtered',t=>t.c.snapshot.occupancy=2],['unknown',t=>t.c.snapshot.occupancy=null],
  ['not owner',t=>t.c.snapshot.participants[0].own=false],['wrong roster id',t=>t.c.snapshot.participants[0].id='other'],
  ['wrong self id',t=>t.c.snapshot.self.id='other'],
  ['other region',t=>t.c.selectedRegion={id:'elsewhere'}],['transport region',t=>t.c.network.cafeId='elsewhere'],
  ['old session',t=>t.c.network.sessionId='fresh'],['guest',t=>t.c.network.state='guest'],
  ['outstanding entry',t=>t.c.network.outstandingJoin={}],['submit pending',t=>t.c.network.pendingMessage={}],
  ['active submit',t=>t.c.sendBusy=true],['read-only draft',t=>t.input.readOnly=true],['disabled draft',t=>t.input.disabled=true],
  ['reconnecting',t=>t.c.network.state='reconnecting'],['offline',t=>t.c.navigator.onLine=false],
  ['paused',t=>t.c.network.paused=true],['hidden',t=>t.c.document.hidden=true],['expired clock',t=>t.c.network.selfExpiresAt=100],
 ]){
  const t=soloFixture({value:'보관할 초안'});t.c.renderPeopleEntry('live');assert.equal(t.cta.hidden,false,name);
  t.c.document.activeElement=t.cta;change(t);
  assert.equal(t.cta.onclick(),false,name);assert.deepEqual(t.calls,[],name);assert.equal(t.dialog.open,true,name);
  t.c.renderPeopleEntry(t.c.network.state);
  assert.equal(t.cta.hidden,true,name);assert.equal(t.cta.disabled,true,name);
  assert.deepEqual(t.calls,['focus-close'],name);
  assert.equal(t.input.value,'보관할 초안',name);
  assert.equal(t.feedback.textContent,'기존 안내',name);
 }
});

test('an unavailable roster action transfers focus once inside the still-open dialog, with no automatic movement or post',()=>{
 const t=setup(),events=[],greet={disabled:false,title:''},move={disabled:false,title:''};
 const original=t.c.$,modal={open:true},closer={focus({preventScroll}){events.push(preventScroll);t.c.document.activeElement=this;}};
 t.c.$=id=>id==='#peopleDialog'?modal:id==='#peopleDialog [data-close]'?closer:original(id);
 t.c.$$=()=>[greet,move];t.c.network.sessionId='s';t.c.snapshot=soloSnapshot();t.c.document.activeElement=greet;
 t.c.renderPeopleEntry('live');assert.equal(t.c.document.activeElement,greet);
 t.c.navigator.onLine=false;t.c.renderPeopleEntry('live');
 assert.equal(t.c.document.activeElement,closer);assert.deepEqual(events,[true]);assert(greet.disabled&&move.disabled);
 t.c.renderPeopleEntry('offline');assert.deepEqual(events,[true]);
 t.c.navigator.onLine=true;t.c.renderPeopleEntry('live');
 assert.equal(t.c.document.activeElement,closer);assert(!greet.disabled&&!move.disabled);
 assert.deepEqual(t.calls,[]);
});
test('connection refresh leaves external, hidden-tab, and already-disabled focus alone without repeated DOM writes',()=>{
 for(const condition of ['outside','hidden tab','closed dialog','already disabled']){
  const t=setup(),x={},a={disabled:false,title:''},events=[],old=t.c.$;
  const close={focus(){events.push('focus');}};
  t.c.$=key=>key==='#peopleDialog'?{open:condition!=='closed dialog'}:key==='#peopleDialog [data-close]'?close:old(key);
  t.c.$$=()=>[a];t.c.document.activeElement=condition==='outside'?x:a;t.c.document.hidden=condition==='hidden tab';
  if(condition==='already disabled')a.disabled=true;
  t.c.renderPeopleEntry('offline');
  let p=a.disabled,l=a.title;Object.defineProperties(a,{disabled:{get:()=>p,set(v){events.push('disable');p=v;}},title:{get:()=>l,set(v){events.push('title');l=v;}}});
  t.c.renderPeopleEntry('offline');assert.deepEqual(events,[],condition);
 }
});

test('offline moves focus from Hide to the People close control before disabling it, and reconnect does not steal focus',()=>{
 const t=setup(),hide={disabled:false,title:''},close={focus(opts){assert.equal(opts.preventScroll,true);assert.equal(hide.disabled,false);t.c.document.activeElement=close;}},dialog={open:true},get=t.c.$;
 t.c.$=s=>s==='#peopleDialog'?dialog:s==='#peopleDialog [data-close]'?close:get(s);
 t.c.$$=s=>s.includes('[data-person-action="block"]')?[hide]:[];
 t.c.network.sessionId='s';t.c.snapshot=soloSnapshot();t.c.document.activeElement=hide;t.c.navigator.onLine=false;
 t.c.renderPeopleEntry('live');
 assert.equal(t.c.document.activeElement,close);assert.equal(hide.disabled,true);assert.match(hide.title,/연결/);
 t.c.navigator.onLine=true;t.c.renderPeopleEntry('live');
 assert.equal(hide.disabled,false);assert.equal(hide.title,'');assert.equal(t.c.document.activeElement,close);
});

test('people inbox shortcut is explicit, reuses departure guard, and never routes a participant identifier',()=>{
 const calls=[],button={isConnected:true,hidden:false},dialog={open:true},status={hidden:true},c={
  $:id=>({'#peopleDialog':dialog,'#peopleProposalInbox':button,'#peopleProposalStatus':status})[id],
  document:{hidden:false},navigator:{onLine:true},network:{state:'live',sessionId:'self',cafeId:'east',selfExpiresAt:101,serverNow:()=>100},selectedRegion:{id:'east'},
  leaveForPhoneDestination(onBlocked){calls.push('guard');onBlocked('먼저 전송 결과 확인');return false;},
  location:{assign(url){calls.push(url);}}
 };
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf('// Same guarded map hand-off'),src.indexOf('function confirmedSoloRoster(')),c);
 assert.equal(c.openPeopleProposalInbox(),false);assert.deepEqual(calls,['guard']);assert.equal(status.textContent,'먼저 전송 결과 확인');assert.equal(status.hidden,false);
 calls.length=0;c.leaveForPhoneDestination=()=>{calls.push('guard');return false;};
 assert.equal(c.openPeopleProposalInbox(),false);assert.deepEqual(calls,['guard']);assert.equal(status.hidden,true);
 calls.length=0;c.leaveForPhoneDestination=()=>{calls.push('guard');return true;};
 for(const [obj,key,bad] of [[dialog,'open',false],[button,'isConnected',false],[button,'hidden',true],[button,'disabled',true],[c.network,'state','offline'],[c.network,'sessionId',null],[c.network,'paused',true],[c.network,'selfExpiresAt',100],[c.network,'selfExpiresAt',NaN],[c.network,'cafeId','west'],[c.selectedRegion,'id',null],[c.document,'hidden',true],[c.navigator,'onLine',false]]){
  const was=obj[key];obj[key]=bad;assert.equal(c.openPeopleProposalInbox(),false,key);obj[key]=was;
 }
 assert.deepEqual(calls,[]);
 assert.equal(c.openPeopleProposalInbox(),true);assert.deepEqual(calls,['guard','/city/?phone=proposals']);
 assert.match(src,/\$\('#peopleProposalInbox'\)\.onclick=openPeopleProposalInbox/);
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 assert.match(html,/<button id="peopleProposalInbox" type="button"[^>]+hidden>광장을 나가 커피챗 제안함 보기/);
});

test('the join control exposes the short privacy guidance and local occupancy is the only passive People announcement',()=>{
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 const dialog=html.match(/<dialog id="peopleDialog"[\s\S]+?<\/dialog>/)[0];
 const tags=key=>dialog.match(new RegExp('<[^>]+id="'+key+'"[^>]*>'))[0];
 assert.match(tags('peopleJoin'),/aria-describedby="peopleEntryHint"/);
 assert.doesNotMatch(tags('peopleEntryHint'),/role=|aria-live=/);
 assert.match(tags('peopleStatus'),/role="status" aria-atomic="true"/);
 assert.match(tags('peopleProposalStatus'),/role="status" hidden/);
 const t=setup();t.c.renderPeopleEntry('guest');
 assert.match(t.hint.textContent,/닉네임·아바타·가상 이동이 이 지역에 보여요/);
 assert.match(t.hint.textContent,/직접 보내야 공유돼요/);
 t.c.network.sessionId='current';t.c.renderPeopleEntry('reconnecting');
 assert.equal(t.hint.textContent,'다시 연결되면 참여자 목록이 돌아와요.');
 assert.equal(t.button.hidden,true);
});

test('mobile has a word-labeled People button, and only confirmed regional occupancy occupies a count slot',()=>{
 const read=f=>fs.readFileSync(new URL('../../public/city/interior/'+f,import.meta.url),'utf8');
 const buttonMarkup=read('index.html').match(/<button id="peopleButton"[^]*?<\/button>/)?.[0];
 assert.match(buttonMarkup,/data-open="peopleDialog" aria-haspopup="dialog" aria-controls="peopleDialog" aria-label="사람 보기"/);
 assert.match(buttonMarkup,/<span class="mobile-people-label" aria-hidden="true">사람<\/span>/);
 assert.match(buttonMarkup,/<b id="peopleCount" hidden>—<\/b>/);
 const css=read('room.css');
 assert.match(css,/\.mobile-people-label\{display:none\}/);
 assert.match(css,/\.mobile-people-label\{display:block;flex:none/);
 assert.match(css,/\.people-button\{position:relative;width:70px;min-width:70px;min-height:44px/);
 const start=src.indexOf(' const labels={preview:');
 const fragment=src.slice(start,src.indexOf(" $('#joinButton').disabled",start));
 const nodes=Object.fromEntries(['connectionLabel','statusDot','peopleCount','peopleButton'].map(k=>['#'+k,{dataset:{},attrs:{},getAttribute(key){return this.attrs[key];},setAttribute(key,value){this.attrs[key]=value;}}]));
 const update=new Function('state','occupancy','$','autoJoin','live','peopleDialogTarget','confirmedRoster',fragment);
 const count=nodes['#peopleCount'], control=nodes['#peopleButton'];
 for(const [state,occupancy,shown] of [['ready',null,false],['live',4,true],['reconnecting',4,false],['live',0,false],['live',30,true],['guest',30,false]]){
  update(state,shown?occupancy:null,key=>nodes[key],{},state==='live',s=>s==='guest'?'joinDialog':'peopleDialog',state==='live');
  assert.equal(control.attrs['aria-controls'],state==='guest'?'joinDialog':'peopleDialog');
  assert.equal(count.hidden,!shown,state);
  assert.equal(count.textContent,shown?String(occupancy):'—');
  assert.match(control.ariaLabel,/^사람 보기 · /);
  assert.equal(control.ariaLabel.includes('명'),shown);
 }
 const clear=src.slice(src.indexOf('function clearShared()'),src.indexOf('function clearShared()')+750);
 assert.match(clear,/#peopleCount'\)\.hidden=true;/);
});

test('header People skips the empty roster only for a connected, known guest, opening consent without sign-in or join',()=>{
 const t=setup(),listeners=[],opened=[],button={id:'peopleButton',dataset:{open:'peopleDialog'},
  addEventListener(event,fn){assert.equal(event,'click');listeners.push(fn);}},
  settings={id:'settings',dataset:{open:'settingsDialog'},
   addEventListener(event,fn){assert.equal(event,'click');listeners.push(fn);}};
 t.c.$$=()=>[button,settings];t.c.showDialog=id=>opened.push(id);
 vm.runInContext(src.slice(src.indexOf('function peopleDialogTarget('),src.indexOf("$$('[data-close]')")),t.c);
 assert.equal(listeners.length,2);
 for(const [state,extra,target] of [
  ['guest',{},'joinDialog'],['ready',{},'peopleDialog'],['checking',{},'peopleDialog'],
  ['guest',{sessionId:'already-here'},'peopleDialog'],['guest',{paused:true},'peopleDialog'],
  ['guest',{offline:true},'peopleDialog'],['guest',{noRegion:true},'peopleDialog'],
  ['guest',{hidden:true},'peopleDialog'],['live',{sessionId:'s'},'peopleDialog'],
 ]){
  Object.assign(t.c.network,{state,sessionId:extra.sessionId,paused:extra.paused});
  t.c.navigator.onLine=!extra.offline;t.c.document.hidden=!!extra.hidden;
  t.c.selectedRegion=extra.noRegion?null:{id:'pangyo'};
  assert.equal(t.c.peopleDialogTarget(state),target);
  listeners[0]();assert.equal(opened.at(-1),target);
 }
 listeners[1]();assert.equal(opened.at(-1),'settingsDialog');
 assert.deepEqual(t.calls,[],'opening a dialog never performs login or requests participation');
 assert.match(src,/const peopleTarget=peopleDialogTarget\(state\);\s*if\(peopleButton.getAttribute\('aria-controls'\)!==peopleTarget\)peopleButton.setAttribute\('aria-controls',peopleTarget\)/);
});

test('guest consent first focuses non-activating heading and retains explicit sign-in plus full regional sharing notice',()=>{
 const raw=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 const dialog=raw.match(/<dialog id="joinDialog"[^]*?<\/dialog>/)?.[0];
 assert.match(dialog,/<h2 id="joinTitle" tabindex="-1" autofocus>/);
 assert.equal((dialog.match(/\bautofocus\b/g)||[]).length,1);
 assert.match(dialog,/이 지역 전체에 공유되는 정보.*닉네임 · 아바타 · 가상 위치와 동작.*실제 GPS, 카메라, 마이크는 사용하지 않아요/);
 assert.match(dialog,/<a id="signInLink" aria-describedby="joinFeedback"[^>]*>ChatGPT로 로그인<\/a>/);
 assert.match(dialog,/보관·삭제 안내/);
});

test('a stale People roster stays hidden and inert rather than borrowing the transport live state',()=>{
 const t=setup(),actions=[{disabled:false},{disabled:false},{disabled:false}],list={hidden:false,inert:false,contains:n=>actions.includes(n)};
 const close={focus(){t.c.document.activeElement=close;}};const get=t.c.$;
 t.c.$=key=>({'#peopleList':list,'#peopleDialog':{open:true},'#peopleDialog [data-close]':close}[key]??get(key));
 t.c.$$=()=>actions;t.c.network.sessionId='s';t.c.network.state='live';
 const self=soloSnapshot(),two={...self,occupancy:2,participants:[...self.participants,{id:'peer',own:false}]};
 t.c.snapshot={...two,cafeId:'west'};t.c.document.activeElement=actions[1];
 t.c.renderPeopleEntry('live');
 assert.equal(list.hidden,true);assert.equal(list.inert,true);
 assert(actions.every(a=>a.disabled));assert.equal(t.c.document.activeElement,close);
 assert.match(t.hint.textContent,/확인하고 있어요/);assert.doesNotMatch(t.hint.textContent,/나만|광장 인사/);
 t.c.snapshot=two;t.c.renderPeopleEntry('live');
 assert.equal(list.hidden,false);assert.equal(list.inert,false);assert(actions.every(a=>!a.disabled));
 assert.equal(t.c.document.activeElement,close);assert.match(t.hint.textContent,/직접 보내야/);
 t.c.network.selfExpiresAt=t.c.network.serverNow();t.c.renderPeopleEntry('live');
 assert(list.hidden&&list.inert);assert(actions.every(a=>a.disabled));
 assert.deepEqual(t.calls,[]);
});

test('People proposal shortcut follows current availability and restores focus only when the focused action disappears',()=>{
 const t=setup(),button={hidden:true},status={textContent:'',hidden:true},dialog={open:true},
  close={focus(options){assert.equal(options.preventScroll,true);t.calls.push('focus-close');t.c.document.activeElement=close;}},get=t.c.$;
 t.c.$=s=>({'#peopleProposalInbox':button,'#peopleProposalStatus':status,'#peopleDialog':dialog,'#peopleDialog [data-close]':close})[s]??get(s);
 Object.assign(t.c.network,{state:'live',sessionId:'s',paused:false});t.c.snapshot=soloSnapshot();
 t.c.renderPeopleEntry('live');assert.equal(button.hidden,false);
 for(const [obj,key,value] of [[t.c.network,'paused',true],[t.c.navigator,'onLine',false],[t.c.network,'selfExpiresAt',1],[t.c.network,'cafeId','elsewhere']]){
  const before=obj[key];t.c.document.activeElement=button;status.textContent='이전 안내';status.hidden=false;obj[key]=value;
  t.c.renderPeopleEntry('live');assert.equal(button.hidden,true,key);assert.equal(status.hidden,true);assert.equal(status.textContent,'');
  assert.equal(t.c.document.activeElement,close);
  obj[key]=before;t.c.renderPeopleEntry('live');assert.equal(button.hidden,false);assert.equal(t.c.document.activeElement,close);
 }
 t.c.document.hidden=true;t.c.document.activeElement=button;t.c.renderPeopleEntry('live');assert.equal(button.hidden,true);
 assert.deepEqual(t.calls,Array(4).fill('focus-close'));
});
