import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {PRIMARY_COFFEE_ACTIONS} from '../../public/city/interior/room-phone.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const phone=fs.readFileSync(new URL('../../public/city/interior/room-phone.js',import.meta.url),'utf8');
test('three primary paths distinguish regional public greetings from private one-off proposals',()=>{assert.deepEqual(PRIMARY_COFFEE_ACTIONS.map(a=>a[0]),['people','greet','proposals']);assert.match(PRIMARY_COFFEE_ACTIONS[1][3],/모두에게/);assert.equal(PRIMARY_COFFEE_ACTIONS[2][2],'커피챗 제안함');assert.match(PRIMARY_COFFEE_ACTIONS[2][3],/광장을 나가 상대와 나만 보는 제안 확인/);assert.match(phone,/proposals:\(\)=>openMapDestination\('proposals'\)/);assert.match(phone,/details class="rp-extra"/);assert.doesNotMatch(phone,/details class="rp-extra" open/);assert.ok(phone.indexOf('class="rp-primary"')<phone.indexOf('class="rp-clock"'));});
function setup(){const input={value:'작성 중',disabled:false,readOnly:false,focus(){this.focused=true;}},feedback={textContent:'',focus(options){this.focusOptions=options;}},calls=[];const c={network:{state:'live'},selectedRegion:{id:'pangyo-east'},draftUncertain:new Set(),$:id=>({'#chatInput':input,'#chatFeedback':feedback,'#joinButton':{click:()=>calls.push('join')}})[id],mobileLayout:{matches:true},setMobileComposer:v=>calls.push(['composer',v]),setGestureTray(){}};vm.createContext(c);vm.runInContext(source.slice(source.indexOf('function beginRegionalGreeting('),source.indexOf('function greetPerson(')),c);return{c,input,feedback,calls};}
test('greeting launcher focuses composer and preserves draft without sending',()=>{const t=setup();assert.equal(t.c.beginRegionalGreeting(),true);assert.equal(t.input.value,'작성 중');assert.ok(t.input.focused);assert.match(t.feedback.textContent,/개인 메시지는 아니에요/);assert.deepEqual(t.calls,[['composer',true]]);});
test('guest follows existing participation flow, pending send cannot reopen as a new message',()=>{const t=setup();t.c.network.state='guest';assert.equal(t.c.beginRegionalGreeting(),false);assert.deepEqual(t.calls,['join']);t.c.network.state='live';t.c.network.pendingMessage={};assert.equal(t.c.beginRegionalGreeting(),false);assert.ok(!t.input.focused);});

test('existing offline session opens composer instead of bouncing to people or joining again',()=>{for(const state of ['offline','reconnecting','paused']){const t=setup();t.c.network.state=state;t.c.network.sessionId='existing';t.input.disabled=true;assert.equal(t.c.beginRegionalGreeting(),false);assert.deepEqual(t.calls,[['composer',true]]);assert.equal(t.input.value,'작성 중');assert.ok(!t.input.focused);assert.match(t.feedback.textContent,/연결을 확인/);}});
test('uncertain delivery keeps existing retry feedback while making composer reachable',()=>{for(const state of ['live','offline']){const t=setup();t.c.network.state=state;t.c.network.sessionId='existing';t.c.network.pendingMessage={};t.feedback.textContent='기존 전송 결과 확인';assert.equal(t.c.beginRegionalGreeting(),false);assert.deepEqual(t.calls,[['composer',true]]);assert.equal(t.feedback.textContent,'기존 전송 결과 확인');assert.equal(t.input.value,'작성 중');assert.ok(!t.input.focused);}});

test('phone footer removes duplicate coffee actions and provides one non-navigating return',()=>{const footer=phone.slice(phone.indexOf('<nav aria-label='),phone.indexOf('</nav>')+6);assert.equal((footer.match(/<button /g)||[]).length,1);assert.match(footer,/data-rp="return"/);for(const key of ['people','greet','proposals'])assert.ok(!footer.includes('data-rp="'+key+'"'));assert.match(phone,/if\(b.dataset.rp==='return'\)\{close\(\);return;\}/);assert.equal(PRIMARY_COFFEE_ACTIONS.length,3);});

test('entry launcher names the task and reflects its actual open/close action',()=>{const attrs={},nodes={'.rp-launcher-label':{},'.rp-launcher-arrow':{}},c={launcher:{setAttribute:(k,v)=>attrs[k]=v,querySelector:s=>nodes[s]}};vm.createContext(c);vm.runInContext(phone.slice(phone.indexOf('function setLauncherState('),phone.indexOf('function close(')),c);for(const open of [false,true,false]){c.setLauncherState(open);assert.equal(attrs['aria-expanded'],String(open));assert.equal(nodes['.rp-launcher-label'].textContent,open?'광장으로':'커피챗 시작');assert.equal(nodes['.rp-launcher-arrow'].textContent,open?'↓':'↑');assert.match(attrs['aria-label'],open?/닫고/:/메뉴 열기/);}assert.match(phone,/phone.hidden=true;setLauncherState\(false\)/);assert.match(phone,/phone.hidden=false;setLauncherState\(true\)/);});

test('reopening an unresolved draft preserves delivery warning in live and reconnecting greeting paths',()=>{for(const state of ['live','reconnecting','offline']){const t=setup();t.c.network.state=state;t.c.network.sessionId='new-session';t.c.draftUncertain.add('pangyo-east');t.c.beginRegionalGreeting();assert.equal(t.input.value,'작성 중');assert.match(t.feedback.textContent,/전송 결과가 불확실/);assert.match(t.feedback.textContent,/대화 내역/);if(state==='live')assert.match(t.feedback.textContent,/개인 메시지는 아니에요/);assert.deepEqual(t.calls,[['composer',true]]);}});
test('another regions uncertain draft does not mark a new greeting as uncertain',()=>{const t=setup();t.c.draftUncertain.add('pangyo-west');t.c.beginRegionalGreeting();assert.doesNotMatch(t.feedback.textContent,/불확실/);});


test('opening an unresolved greeting focuses its existing status, not the send or retry action',()=>{
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 for(const state of ['live','offline']){
  const t=setup();t.c.network.state=state;t.c.network.sessionId='one';t.c.network.pendingMessage={text:'이전 인사'};
  t.feedback.textContent='기존 전송 결과 확인';t.feedback.retry={click(){assert.fail('no automatic retry');}};
  assert.equal(t.c.beginRegionalGreeting(),false);
  assert.equal(t.feedback.focusOptions?.preventScroll,true,state);
  assert.equal(t.feedback.textContent,'기존 전송 결과 확인');
  assert.equal(t.input.value,'작성 중');assert.ok(!t.input.focused);
  assert.deepEqual(t.calls,[['composer',true]]);
 }
 assert.match(html,/<p id="chatFeedback" class="chat-feedback" role="status" tabindex="-1">/);
 const empty=setup();empty.c.network.pendingMessage={text:'아직 확인 중'};
 empty.c.beginRegionalGreeting();assert.equal(empty.feedback.focusOptions,undefined);
});

test('the 3D community board opens the same public draft or pending receipt as the phone',()=>{
 const world=fs.readFileSync(new URL('../../public/city/interior/world.js',import.meta.url),'utf8');
 assert.match(world,/id: 'community-board', type: 'invite'[^\n]+label: '광장에 인사'/);
 const start=source.indexOf('onInteract:event=>'),end=source.indexOf(',onError:',start);
 assert.ok(start>=0&&end>start);
 for(const mobile of [false,true])for(const waiting of [false,true]){
  const t=setup();t.c.mobileLayout.matches=mobile;
  if(waiting){t.c.network.pendingMessage={requestId:'pending'};t.input.readOnly=true;t.feedback.textContent='기존 전송 결과 확인';}
  t.c.network.send=()=>assert.fail('a scene invite must never send');
  const direct=vm.runInContext('({'+source.slice(start,end)+'}).onInteract',t.c);
  direct({type:'invite'});
  assert.equal(t.input.value,'작성 중');
  assert.equal(!!t.input.focused,!waiting);
  if(waiting){assert.equal(t.feedback.textContent,'기존 전송 결과 확인');assert.equal(t.feedback.focusOptions?.preventScroll,true);}
  else assert.match(t.feedback.textContent,/같은 지역 모두에게.*개인 메시지는 아니에요/);
  assert.deepEqual(t.calls,mobile?[['composer',true]]:[]);
 }
});
