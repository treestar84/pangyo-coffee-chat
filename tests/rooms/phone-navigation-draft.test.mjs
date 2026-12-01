import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const phone=fs.readFileSync(new URL('../../public/city/interior/room-phone.js',import.meta.url),'utf8');
function setup(){const calls=[],input={value:''},c={drafts:new Map(),selectedRegion:{id:'east'},sendBusy:false,network:{},$:()=>input,toast:msg=>calls.push(['toast',msg]),window:{confirm:msg=>{calls.push(['confirm',msg]);return false}},leaveForMap:()=>calls.push(['leave'])};vm.createContext(c);vm.runInContext(source.slice(source.indexOf('function leaveForPhoneDestination('),source.indexOf('function leaveForMap(')),c);return{c,input,calls};}
test('empty composer navigates without extra friction',()=>{const t=setup();assert.equal(t.c.leaveForPhoneDestination(),true);assert.deepEqual(t.calls,[['leave']]);});
test('canceling draft discard preserves draft and session',()=>{const t=setup();t.input.value='작성 중 인사';assert.equal(t.c.leaveForPhoneDestination(),false);assert.equal(t.input.value,'작성 중 인사');assert.equal(t.calls.length,1);assert.equal(t.calls[0][0],'confirm');assert.match(t.calls[0][1],/광장 인사/);});
test('explicitly accepting discard delegates once to original leave behavior',()=>{const t=setup();t.input.value='초안';t.c.window.confirm=()=>true;assert.equal(t.c.leaveForPhoneDestination(),true);assert.deepEqual(t.calls,[['leave']]);});
test('sending or uncertain outcome blocks leaving without discard prompt or resend',()=>{for(const pending of [false,true]){const t=setup();t.input.value='인사';t.c.sendBusy=!pending;t.c.network.pendingMessage=pending?{}:null;assert.equal(t.c.leaveForPhoneDestination(),false);assert.equal(t.calls.length,1);assert.equal(t.calls[0][0],'toast');}});
test('both personal proposal and real cafe routes honor refusal before navigation',()=>{
 const a=phone.indexOf(' function openMapDestination('),z=phone.indexOf(' const actions=',a);
 assert(a>=0&&z>a);
 for(const [action,view] of [['proposals','proposals'],['real','cafes']]){
  assert.ok(phone.includes(action+":()=>openMapDestination('"+view+"')"));
  const t=setup(),status={textContent:''};
  Object.assign(t.c,{phone:{querySelector:()=>status},navigator:{onLine:true},onMap:t.c.leaveForPhoneDestination,location:{assign:url=>t.calls.push(['navigate',url])}});
  vm.runInContext(phone.slice(a,z),t.c);
  t.input.value='작성 중 인사';
  assert.equal(t.c.openMapDestination(view),false);
  assert.deepEqual(t.calls.map(([kind])=>kind),['confirm']);assert.equal(status.textContent,'');
  t.c.network.pendingMessage={};t.calls.length=0;
  assert.equal(t.c.openMapDestination(view),false);
  assert.deepEqual(t.calls,[]);assert.match(status.textContent,/전송 결과/);
  t.c.network.pendingMessage=null;t.c.window.confirm=()=>true;
  t.c.openMapDestination(view);
  assert.deepEqual(t.calls,[['leave'],['navigate','/city/?phone='+view]]);
  assert.equal(status.textContent,'');
 }
});

test('draft in another region prevents silent loss when current composer is empty',()=>{const t=setup();t.c.drafts.set('west','서판교에서 쓰던 인사');assert.equal(t.c.leaveForPhoneDestination(),false);assert.equal(t.c.drafts.get('west'),'서판교에서 쓰던 인사');assert.equal(t.calls[0][0],'confirm');assert.match(t.calls[0][1],/다른 지역/);assert.equal(t.calls.length,1);});
test('stale current-region cache and whitespace-only other drafts do not add friction',()=>{const t=setup();t.c.drafts.set('east','이미 지운 초안');t.c.drafts.set('west','  ');assert.equal(t.c.leaveForPhoneDestination(),true);assert.deepEqual(t.calls,[['leave']]);});

function phoneClick({key,allow=true,peopleAllowed=true}={}){
 const calls=[],button={dataset:{rp:key}},context={phone:{addEventListener:(name,handler)=>{context.click=handler;}},close:()=>calls.push('close'),canOpenPeople:()=>peopleAllowed,actions:Object.fromEntries(['proposals','real','people','greet'].map(name=>[name,()=>{calls.push(name);return allow;}]))};
 vm.createContext(context);vm.runInContext(phone.slice(phone.indexOf("phone.addEventListener('click'"),phone.indexOf("document.addEventListener('pointerdown'")),context);
 context.click({target:{closest:()=>button}});return calls;
}
test('canceled or blocked departure retains phone context instead of closing it first',()=>{for(const key of ['proposals','real'])assert.deepEqual(phoneClick({key,allow:false}),[key]);});
test('approved departure closes only after the existing navigation guard accepts it',()=>{for(const key of ['proposals','real'])assert.deepEqual(phoneClick({key}),[key,'close']);});
test('in-room actions still close before opening their destination and return stays close-only',()=>{for(const key of ['people','greet'])assert.deepEqual(phoneClick({key}),['close',key]);assert.deepEqual(phoneClick({key:'return'}),['close']);});

test('the drop-down stays open when People is no longer available at tap time',()=>assert.deepEqual(phoneClick({key:'people',peopleAllowed:false}),[]));

function mapLinkActivation({selector,mode='clean',agree=false,mods={}}){
 const calls=[],input={value:mode==='current'?'작성 중 인사':''},status={textContent:''};
 const anchor={dataset:{world:'map'},addEventListener(name,handler){assert.equal(name,'click');this.activate=handler;}};
 const c={drafts:new Map(mode==='other'?[['west','서판교 인사']]:[]),draftUncertain:new Set(),selectedRegion:{id:'east'},sendBusy:mode==='busy',network:{pendingMessage:mode==='pending'?{text:'전송 중'}:null},$(key){return {'#chatInput':input,'#backToCity':selector==='more-tools'?anchor:{addEventListener(){}},'#mapReturnFeedback':status}[key];},$$:()=>selector==='header'?[anchor]:[],toast:msg=>calls.push(['toast',msg]),window:{confirm:msg=>{calls.push(['confirm',msg]);return agree;}},rememberDraft:()=>calls.push(['remember']),autoJoin:{leave:()=>calls.push(['suppress'])},stopSound:()=>{},scene:null};
 c.network.leave=()=>calls.push(['leave']);c.network.suspend=()=>calls.push(['suspend']);
 vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('function ordinaryNavigation('),source.indexOf('function syncWorldSwitch(')),c);
 c.resetNavigationUI=()=>{};
 const event={button:0,...mods,preventDefault(){this.defaultPrevented=true;}};
 const initial=input.value;
 anchor.activate(event);
 return {calls,input,initial,status,event,c};
}
test('existing map links preserve a draft unless the visitor confirms leaving',()=>{
 for(const selector of ['header','more-tools'])for(const mode of ['current','other']){
  const t=mapLinkActivation({selector,mode});
  assert.equal(t.event.defaultPrevented,true,selector+': '+mode);
  assert.equal(t.input.value,t.initial);
  assert.equal(t.calls.length,1);assert.equal(t.calls[0][0],'confirm');
  if(mode==='other')assert.equal(t.c.drafts.get('west'),'서판교 인사');
  const ok=mapLinkActivation({selector,mode,agree:true});
  assert.equal(ok.event.defaultPrevented,undefined);
  assert.deepEqual(ok.calls.map(call=>call[0]),['confirm','remember','suppress','leave','suspend']);
 }
});
test('map leaves a pending greeting intact and reports it in the surface the user tapped',()=>{
 for(const selector of ['header','more-tools'])for(const mode of ['busy','pending']){
  const t=mapLinkActivation({selector,mode});
  assert.equal(t.event.defaultPrevented,true,selector+': '+mode);
  if(mode==='pending')assert.equal(t.c.network.pendingMessage.text,'전송 중');
  if(selector==='header'){
   assert.equal(t.calls.length,1);assert.equal(t.calls[0][0],'toast');
   assert.match(t.calls[0][1],/전송 결과/);
  }else{
   assert.deepEqual(t.calls,[]);assert.match(t.status.textContent,/전송 결과/);
  }
 }
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 assert.match(html.match(/<dialog id="moreToolsDialog"[\s\S]+?<\/dialog>/)?.[0]??'',/<p id="mapReturnFeedback"[^>]*role="status"[^>]*><\/p>/);
});
test('empty or modified map click remains an ordinary native link',()=>{
 for(const selector of ['header','more-tools']){
  assert.deepEqual(mapLinkActivation({selector}).calls.map(call=>call[0]),['remember','suppress','leave','suspend']);
  const t=mapLinkActivation({selector,mode:'current',mods:{ctrlKey:true}});
  assert.equal(t.event.defaultPrevented,undefined);assert.equal(t.input.value,t.initial);assert.deepEqual(t.calls,[]);
 }
});
