import assert from 'node:assert/strict';
import {createController,tick} from './status/controller-harness.mjs';
const time=Date.now(),own={id:'own',own:true,visibility:'site',status:'rest',note:'내 쪽지',createdAt:time-1000,expiresAt:time+3600000,areaId:'station',buildingId:'r1',buildingName:'건물',reactions:{}},foreign={...own,id:'foreign',own:false,note:'다른 쪽지',createdAt:time-2000},privateNote={...own,id:'private',visibility:'private',note:'예전 비공개 내용',createdAt:time-3000};
async function setup(items=[own,foreign,privateNote]){const h=createController({items,clock:time});h.configure([{id:'r1',name:'건물',world:[1,2,3]}]);await tick();return h}
const controls=h=>h.get('memoActions').textContent;
const reader=h=>{assert(h.get('communityDialog').open);assert(h.get('communityDialog').classList.contains('memo-sticky-reader'));assert.equal(h.get('communityDialog').modal,false);assert.equal(h.get('communityDialog').getAttribute('aria-modal'),null);assert(h.get('memoCollection').classList.contains('hidden'));assert.equal(h.community.isInteracting,true,'reader still blocks map keyboard controls')};
{
 const h=await setup();h.pins.get('own').focus();h.pins.get('own').click();reader(h);assert.match(h.get('memoInspectPaper').textContent,/내 쪽지/);assert.equal(h.get('memoActions').open,false);assert.equal(h.get('memoBrowse').hidden,true);assert.equal(h.document.querySelector('.memo-info').hidden,true);assert.match(controls(h),/건물 연결 해제|내 메모 삭제/);assert(!controls(h).includes('신고하고'));
 assert(h.get('memoReactions').closest('#memoActions'));assert(h.get('memoAnchorActions').closest('#memoActions'));assert(h.get('memoSafety').closest('#memoActions'));assert.equal(h.get('memoReaderStack').hidden,false);
 h.community.update(()=>({x:1000,y:800,z:0}));assert.equal(h.pins.get('own').style.display,'none');assert.equal(h.pins.get('foreign').style.display,'block','another world pin remains available');
 h.get('memoActions').open=true;h.pins.get('foreign').focus();h.pins.get('foreign').click();reader(h);assert.match(h.get('memoInspectPaper').textContent,/다른 쪽지/);assert(!h.get('memoInspectPaper').textContent.includes('내 쪽지'));assert.equal(h.get('memoActions').open,false);assert.match(controls(h),/신고하고|작성자/);assert(!controls(h).includes('내 메모 삭제'));assert.equal(h.get('memoAnchorActions').children.length,0);
 h.get('memoClose').click();await tick();assert.equal(h.document.activeElement,h.pins.get('foreign'));assert.equal(h.body.classList.contains('memo-reading'),false);assert.equal(h.postCount(),0);
 console.log('PASS first cluster pin reads one note; nonmodal other pin selection, ownership, hidden menu actions, close focus, no writes.');
}
{
 const h=await setup();h.inspect('private');reader(h);assert.match(h.get('memoInspectPaper').textContent,/나만 보기/);assert(!h.get('memoInspectPaper').textContent.includes('공유 메모'));assert.match(h.get('memoReaderMeta').textContent,/나만 보기 · 이전 메모/);h.get('memoActions').open=true;let prevented=0,stopped=0;const key={key:'Escape',preventDefault(){prevented++},stopImmediatePropagation(){stopped++}};h.global('keydown',key);assert.equal(h.get('memoActions').open,false);assert(h.get('communityDialog').open);h.global('keydown',key);await tick();assert.equal(h.get('communityDialog').open,false);assert.equal(prevented,2);assert.equal(stopped,2);assert.equal(h.postCount(),0);
 h.inspect('own');h.get('memoReaderStack').click();assert.equal(h.get('communityDialog').modal,true);assert.equal(h.get('memoCollection').classList.contains('hidden'),false);assert.equal(h.get('communityDialog').classList.contains('memo-sticky-reader'),false);assert.equal(h.get('communityDialog').style.backgroundColor,'');
 console.log('PASS private scope, Escape closes menu before paper and stops map keys; collection is explicit.');
}
{
 const h=await setup();h.inspect('private');h.setClock(time+3600001);h.render();reader(h);assert.equal(h.get('memoInspectPaper').textContent,'이 메모는 사라졌어요.');assert.equal(h.get('memoActions').hidden,true);assert(!h.get('communityDialog').textContent.includes('예전 비공개 내용'));h.inspect('missing');reader(h);assert.equal(h.get('memoInspectPaper').textContent,'이 메모는 사라졌어요.');assert.equal(h.postCount(),0);
 console.log('PASS expired and absent selection clears private text/actions on same paper.');
}
for(const status of [401,403,503]){
 const h=await setup();h.inspect('private');h.setResponder(()=>h.response({error:'접근 확인 실패'},status));await h.refresh(true);reader(h);assert(h.get('memoFeedback').textContent.length);assert.equal(h.get('memoReaderRetry').hidden,false);if(status===503){assert.match(h.get('memoInspectPaper').textContent,/예전 비공개 내용/)}else{assert.equal(h.community.notes.length,0);assert(!h.get('communityDialog').textContent.includes('예전 비공개 내용'));assert.equal(h.get('memoActions').hidden,true)}
}
console.log('PASS confirmed 401/403 wipes private cache; temporary read failure keeps unexpired paper with visible error/retry.');
{
 const h=await setup();h.inspect('own');await h.mutate('/notes/own','DELETE',{},'삭제 완료');reader(h);assert.equal(h.get('memoInspectPaper').textContent,'이 메모는 사라졌어요.');assert.match(h.get('memoFeedback').textContent,/삭제 완료/);assert.equal(h.get('memoActions').hidden,true);
 const f=await setup();f.inspect('foreign');await f.mutate('/notes/foreign/report','POST',{reason:'privacy'},'숨김 완료');reader(f);assert(!f.get('memoInspectPaper').textContent.includes('다른 쪽지'));assert.equal(f.get('memoActions').hidden,true);
 console.log('PASS delete/report removes selected text without opening collection.');
}
for(const status of [400,404]){
 const h=await setup();h.inspect('private');h.setResponder((r,normal)=>r.method==='DELETE'?h.response({error:'요청 실패'},status):normal(r));await h.mutate('/notes/private','DELETE',{},'done');reader(h);assert.match(h.get('memoFeedback').textContent,/요청 실패/);if(status===404)assert(!h.get('memoInspectPaper').textContent.includes('예전 비공개 내용'));else assert.match(h.get('memoInspectPaper').textContent,/예전 비공개 내용/);
}
{
 const h=await setup();h.inspect('own');h.setResponder((r,normal)=>{if(r.method!=='GET')throw new TypeError('network');return normal(r)});await h.mutate('/notes/own','DELETE',{},'done');reader(h);assert.match(h.get('memoFeedback').textContent,/불확실/);const count=h.requests.length;await h.mutate('/notes/own','DELETE',{},'done');assert.equal(h.requests.length,count,'uncertain mutation cannot be resent');h.get('memoReaderRetry').click();await tick();assert.equal(h.requests.at(-1).method,'GET');assert.equal(h.get('memoReaderRetry').hidden,true);
 console.log('PASS confirmed/404/uncertain failures remain in paper; uncertain write waits for GET-only reconciliation.');
}
{
 const h=await setup();h.inspect('own');let release;h.setResponder((r,normal)=>r.method==='DELETE'?new Promise(resolve=>release=()=>resolve(normal(r))):normal(r));const pending=h.mutate('/notes/own','DELETE',{},'old success');await tick();h.inspect('foreign');release();await pending;reader(h);assert.match(h.get('memoInspectPaper').textContent,/다른 쪽지/);assert(!h.get('memoFeedback').textContent.includes('old success'));
 let release2;h.setResponder((r,normal)=>r.method==='DELETE'?new Promise(resolve=>release2=()=>resolve(normal(r))):normal(r));const second=h.mutate('/notes/foreign','DELETE',{},'done');await tick();h.get('memoClose').click();await tick();release2();await second;assert.equal(h.get('communityDialog').open,false);
 console.log('PASS switch/close during pending mutation ignores stale feedback and never reopens paper.');
}
{
 const h=await setup();h.inspect('own');let stale;h.setResponder((r,normal)=>r.method==='GET'?new Promise(resolve=>stale=()=>resolve(h.response({notes:[own,foreign],serverTime:time}))):normal(r));const old=h.refresh(true);h.setResponder((r,normal)=>normal(r));await h.mutate('/notes/own','DELETE',{},'done');stale();await old;assert(!h.community.notes.some(n=>n.id==='own'));assert(!h.get('memoInspectPaper').textContent.includes('내 쪽지'));
 console.log('PASS delayed pre-delete GET cannot restore deleted reader text.');
}
{
 const h=await setup();h.inspect('foreign');h.get('memoActions').open=true;const select=h.get('memoSafety').querySelector('select');select.value='unsafe';select.focus();h.render();assert.equal(h.get('memoSafety').querySelector('select'),select);assert.equal(select.value,'unsafe');assert.equal(h.document.activeElement,select);await h.refresh(true);assert.equal(h.get('memoSafety').querySelector('select'),select);assert.equal(h.get('memoActions').open,true);
 h.setNotes([own,{...foreign,myReaction:'leaf',reactions:{leaf:2}}]);assert.equal(h.get('memoSafety').querySelector('select'),select);assert.equal(select.value,'unsafe');assert.equal(h.document.activeElement,select);const reaction=h.get('memoReactions').children[1];assert.equal(reaction.getAttribute('aria-pressed'),'true');reaction.click();await tick();assert.equal(h.requests.find(r=>r.url.endsWith('/reaction')).data.reaction,null,'stable reaction control uses latest state');
 console.log('PASS timer/refresh preserve open menu, report choice/focus and update reaction state without rebuilding controls.');
}
for(const status of [401,403]){
 const h=await setup();h.inspect('private');h.setResponder(()=>({ok:false,status,json:async()=>{throw new Error('HTML')}}));await h.refresh(true);assert.equal(h.community.notes.length,0);assert(!h.get('communityDialog').textContent.includes('예전 비공개 내용'));assert.match(h.get('memoFeedback').textContent,/로그인|접근/);
}
console.log('PASS non-JSON auth failures also clear cached private content.');
{
 const h=await setup();h.inspect('own');h.setResponder((r,normal)=>r.method==='DELETE'?{ok:true,status:200,json:async()=>{throw new Error('truncated response')}}:normal(r));await h.mutate('/notes/own','DELETE',{},'done');assert.equal(h.get('memoReaderRetry').hidden,false);const count=h.requests.length;await h.mutate('/notes/own','DELETE',{},'done');assert.equal(h.requests.length,count,'unreadable successful response is also uncertain');
}
console.log('PASS truncated successful mutation response cannot be resent without reconciliation.');
{
 const h=await setup();h.inspect('private');const count=h.requests.length;h.global('pangyo-pocket-open');await tick();assert.equal(h.get('communityDialog').open,false);assert.equal(h.community.notes.length,3);assert.equal(h.requests.length,count);h.inspect('private');assert.match(h.get('memoInspectPaper').textContent,/예전 비공개 내용/);assert.equal(h.postCount(),0);
 let release;h.setResponder((r,normal)=>r.method==='DELETE'?new Promise(resolve=>release=()=>resolve(normal(r))):normal(r));const pending=h.mutate('/notes/private','DELETE',{},'done');await tick();h.global('pangyo-pocket-open');assert.equal(h.get('communityDialog').open,true,'busy reader follows existing editor behavior');h.get('memoClose').click();await tick();release();await pending;assert.equal(h.get('communityDialog').open,false,'pending result cannot reopen a dismissed reader');
 console.log('PASS phone opening dismisses idle reader without changing cached notes/writes; busy reader retains existing guard and dismissed pending result never reopens.');
}
{
 const h=await setup();const pin=h.pins.get('own');pin.focus();pin.click();h.community.update(()=>({x:1000,y:800,z:0}));assert.equal(pin.style.display,'none');h.get('memoClose').click();h.community.update(()=>({x:1000,y:800,z:0}));await tick();assert.equal(h.document.activeElement,pin,'close restores original pin after world visibility updates');
 pin.focus();pin.click();h.get('memoClose').click();await Promise.resolve();h.inspect('foreign');await tick();assert.equal(h.document.activeElement,h.get('memoClose'),'deferred close restoration cannot steal focus from reopened reader');assert.match(h.get('memoInspectPaper').textContent,/다른 쪽지/);
 h.get('memoClose').click();await tick();const hiddenTrigger=h.document.createElement('button');h.body.append(hiddenTrigger);hiddenTrigger.focus();h.inspect('own');hiddenTrigger.hidden=true;h.get('memoClose').click();await tick();assert.equal(h.document.activeElement,h.get('communityButton'),'hidden trigger uses launcher fallback');
 console.log('PASS deferred close restores pin/launcher and never steals focus after another reader opens.');
}
{
 const h=await setup();h.inspect('own');h.get('memoActions').open=true;h.get('memoSafety').children.at(-1).focus();await h.mutate('/notes/own','DELETE',{},'done');assert.equal(h.document.activeElement,h.get('memoClose'),'removed menu action moves focus to visible close');
 h.inspect('private');h.get('communityButton').focus();h.setClock(time+3600001);h.render();assert.equal(h.document.activeElement,h.get('communityButton'),'expiry does not steal focus from outside reader controls');
 console.log('PASS selected-note removal restores focused menu control to close without stealing external focus.');
}
{
 const h=await setup();const trigger=h.document.createElement('button');h.body.append(trigger);trigger.focus();h.inspect('own');trigger.focus=()=>{};h.get('memoClose').click();await tick();assert.equal(h.document.activeElement,h.get('communityButton'),'ineffective native trigger focus falls back to launcher');
 h.inspect('own');const phoneInput=h.document.createElement('input');h.body.append(phoneInput);h.global('pangyo-pocket-open');phoneInput.focus();await tick();assert.equal(h.document.activeElement,phoneInput,'deferred restoration must not steal phone focus');
 h.inspect('own');h.get('memoClose').click();phoneInput.focus();await tick();assert.equal(h.document.activeElement,phoneInput,'outside focus moved after close must be preserved');
 console.log('PASS ineffective focus falls back and deferred close never steals newly moved phone/external focus.');
}
console.log('All reader controller regressions passed (simulated DOM; browser layout/focus needs separate verification).');

// Real login navigation and session-loss races use the shipped controller.
for(const status of [401,403])for(const json of [true,false]){
 const h=await setup();h.inspect('private');h.setResponder(()=>json?h.response({error:'auth'},status):{ok:false,status,json:async()=>{throw Error('HTML')}});await h.mutate('/notes/private','DELETE',{},'done');assert.equal(h.community.notes.length,0);assert(!h.get('communityDialog').textContent.includes('예전 비공개 내용'));const login=h.get('memoSignIn');assert.equal(login.hidden,false);assert.equal(login.getAttribute('href'),'/signin-with-chatgpt?return_to=%2Fcity%2Findex.html');assert.equal(login.getAttribute('target'),'_top');assert.equal(login.onclick,undefined);assert(h.get('memoPost').disabled);
}
{
 const h=await setup();let old;h.setResponder(()=>new Promise(resolve=>old=resolve));const stale=h.refresh(true);h.setResponder(()=>h.response({notes:[foreign],serverTime:time}));await h.refresh(true);old(h.response({error:'old auth'},401));await stale;assert.equal(h.community.notes.length,1);assert.equal(h.community.notes[0].id,'foreign');assert.equal(h.get('memoSignIn').hidden,true);
 let late;h.setResponder(()=>new Promise(resolve=>late=resolve));const beforeLoss=h.refresh(true);h.setResponder(()=>h.response({error:'new auth'},403));await h.refresh(true);late(h.response({notes:[privateNote],serverTime:time}));await beforeLoss;assert.equal(h.community.notes.length,0);assert.equal(h.get('memoSignIn').hidden,false);
}
{
 const h=await setup();h.compose();h.selectArea({id:'station',name:'판교역'});h.get('memoText').value='늦은 응답';await tick();let release;h.setResponder((request,normal)=>request.method==='POST'?new Promise(resolve=>release=()=>resolve(normal(request))):normal(request));const posting=h.submit();await tick();h.global('pangyo-auth-required');assert.equal(h.community.notes.length,0);release();await posting;assert.equal(h.community.notes.length,0);assert.equal(h.get('memoSignIn').hidden,false);assert.equal(h.get('memoDraft').hidden,false);
}
{
 const h=await setup();h.inspect('private');h.global('pagehide');await tick();assert.equal(h.community.notes.length,0);assert(!h.get('communityDialog').textContent.includes('예전 비공개 내용'));assert.equal(h.get('communityDialog').open,false);let resume;h.setResponder(()=>new Promise(resolve=>resume=resolve));h.global('pageshow',{persisted:true});assert.equal(h.community.notes.length,0);resume(h.response({error:'login'},401));await tick();assert.equal(h.get('memoSignIn').hidden,false);assert.equal(h.geolocation.length,0);
}
console.log('PASS memo platform sign-in, mutation auth loss, stale auth/read ordering, late POST invalidation, BFCache private-data clearing and no automatic GPS.');

{
 const h=await setup([]);h.compose();h.selectArea({id:'station',name:'판교역'});h.get('memoText').value='복귀 후 중복 금지';await tick();let release;h.setResponder((request,normal)=>request.method==='POST'?new Promise(resolve=>release=()=>resolve(normal(request))):normal(request));const sending=h.submit();await tick();h.global('visibilitychange');await tick();assert.equal(h.get('memoPost').disabled,true,'in-flight create needs reconciliation after return');assert.equal(h.get('memoCheckRetry').hidden,false);release();await sending;await h.submit();assert.equal(h.postCount(),1,'return cannot permit a duplicate POST');h.get('memoCheckRetry').click();await tick();assert.equal(h.postCount(),1);assert.equal(h.community.notes.length,1);assert.equal(h.get('memoText').value,'');assert.equal(h.get('memoDraft').hidden,true);
}
{
 const h=await setup([]);h.compose();h.get('memoLocate').click();h.global('visibilitychange');await tick();h.geolocation[0].success({coords:{latitude:37.394776,longitude:127.11116,accuracy:20}});assert.equal(h.geolocation.length,1);assert(h.getArea(),'visibility return does not cancel an explicitly requested one-shot GPS response');assert.equal(h.postCount(),0);
}
console.log('PASS visibility-return preserves pending memo reconciliation without duplicate POST and preserves explicit one-shot GPS.');

{
 const h=await setup();h.inspect('private');h.get('memoClose').click();await tick();assert(h.get('memoInspectPaper').textContent.includes('예전 비공개 내용'));h.global('pangyo-auth-required');assert(!h.get('communityDialog').textContent.includes('예전 비공개 내용'));assert.equal(h.get('memoSafety').textContent,'');assert.equal(h.get('memoReaderMeta').textContent,'');assert.equal(h.community.notes.length,0);
}
console.log('PASS auth loss clears previously closed reader DOM as well as visible papers and cache.');
