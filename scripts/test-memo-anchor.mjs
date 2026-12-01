import assert from 'node:assert/strict';
import {buildingLabel,tetherPath,eligibleMove,filterBuildings,movePayload} from '../public/city/memo-anchor.js';
import {AREAS} from '../public/city/status-areas.js';
import {createController,tick} from './status/controller-harness.mjs';
const b={id:'r123:part2',name:'건물',world:[1,50,2],areaId:'station'},other={id:'r456',name:'두 번째 건물',world:[70,50,20],areaId:'avenue'};
assert.equal(buildingLabel(b),'건물 · r123:part2');assert.equal(filterBuildings([b],'part2').length,1);assert.deepEqual(movePayload(b,true),{buildingId:b.id,buildingShare:true,stopped:true});assert.throws(()=>movePayload(b,false));assert(eligibleMove({own:true,expiresAt:11},10));assert(!eligibleMove({own:false,expiresAt:11},10));assert(!eligibleMove({own:true,expiresAt:10},10));assert.equal(tetherPath({x:1,y:2},{x:30,y:40},1,true),tetherPath({x:1,y:2},{x:30,y:40},999,true));assert.notEqual(tetherPath({x:1,y:2},{x:30,y:40},1),tetherPath({x:1,y:2},{x:30,y:40},999));
const time=Date.now(),note={id:'one',own:true,visibility:'site',status:'rest',note:'보존할 메모',createdAt:time-1000,expiresAt:time+3600000,areaId:'station',buildingId:null,buildingName:null,reactions:{}};
async function setup(items=[]){const h=createController({items,clock:time});h.configure([b,other]);await tick();return h}
function draft(h,text='포스트잇 초안'){h.get('communityButton').click();h.selectArea(AREAS[0]);h.get('memoText').value=text;h.fire(h.get('memoText'),'input');return text}
function consent(h){return h.get('memoBuildingLabel').textContent+' '+h.get('memoConsentLabel').textContent}
function assertIdlePost(h,count=0){assert.equal(h.postCount(),count,'staging never sends POST')}
function pointers(h,handle,type='mouse'){h.fire(handle,'pointerdown',{pointerType:type});h.fire(handle,'pointermove',{pointerType:type,clientX:660});h.fire(handle,'pointerup',{pointerType:type,clientX:660})}

{
 const h=await setup();assert.equal(h.geolocation.length,0,'no GPS on load');const text=draft(h);assert.equal(h.geolocation.length,0,'opening sticky does not request GPS');
 h.get('memoLocate').click();assert.equal(h.geolocation.length,1);assert.deepEqual(JSON.parse(JSON.stringify(h.geolocation[0].options)),{enableHighAccuracy:false,timeout:8000,maximumAge:0});h.geolocation[0].error({code:1});assert.match(h.get('memoFeedback').textContent,/구역|선택/);assert.equal(h.get('memoText').value,text);
 h.get('memoLocate').click();const stale=h.geolocation[1];h.get('memoChangeArea').click();h.get('memoArea').value=AREAS[1].id;h.fire(h.get('memoArea'),'change');stale.success({coords:{latitude:AREAS[0].lat,longitude:AREAS[0].lon,accuracy:20}});assert.equal(h.getArea().id,AREAS[1].id,'manual area invalidates pending GPS');
 h.get('memoLocate').click();h.get('memoClose').click();h.geolocation[2].success({coords:{latitude:AREAS[0].lat,longitude:AREAS[0].lon,accuracy:20}});assert.equal(h.get('communityDialog').open,false);h.get('communityButton').click();assert.equal(h.get('memoText').value,text,'cancel/reopen preserves draft');assertIdlePost(h);
 console.log('PASS no onload/launcher GPS, explicit one-shot/denial fallback, manual/close invalidate stale GPS, cancel preserves text.');
}
{
 const h=await setup();const text=draft(h);assert.match(h.get('memoDisclosure').textContent,/24시간 · 로그인한 방문자에게 공유/);assert.equal(h.document.querySelectorAll('input[name=memoTTL]').length,0);assert.equal(h.get('memoConsentLabel').hidden,true);assert.equal(h.get('memoConsentLabel').textContent,'');assert.match(h.get('memoPost').textContent,/공유/);
 let release;h.setResponder((r,normal)=>r.method==='POST'?new Promise(resolve=>release=()=>resolve(normal(r))):normal(r));const sending=h.submit();await tick();assert.equal(h.postCount(),1);await h.submit();assert.equal(h.postCount(),1,'duplicate submit guarded');
 const request=h.requests.find(r=>r.method==='POST');assert.equal(request.url,'/api/status/notes');assert.deepEqual(Object.keys(request.data).sort(),['areaId','note','share','status','stopped','ttlHours','visibility']);assert.deepEqual(request.data,{areaId:'station',status:'rest',note:text,ttlHours:24,share:true,stopped:true,visibility:'site'});assert(!/latitude|longitude|accuracy|coords|world/.test(request.body));release();await sending;await tick();
 assert.equal(h.get('communityDialog').open,true,'same sticky remains after coarse success');assert.equal(h.get('communityDialog').dataset.stage,'ready');assert.equal(h.get('memoText').value,'','clear only after success');assert.equal(h.get('memoDraft').hidden,true);assert(h.get('memoSavedPaper').textContent.includes(text));assert(h.get('memoInspect').classList.contains('hidden'));assert.equal(h.community.notes.length,1);assert.equal(h.community.notes[0].expiresAt-h.community.notes[0].createdAt,24*3600000);const id=h.community.notes[0].id;assert(h.handles.has(id));h.community.update(()=>({x:800,y:720,z:0}));assert.notEqual(h.handles.get(id).style.display,'none','active tail remains usable');assert.notEqual(h.tethers.get(id).style.display,'none','tail shown immediately');
 assertIdlePost(h,1);h.get('memoSkip').click();assert.equal(h.get('communityDialog').open,false);assert.equal(h.community.notes[0].buildingId,null,'skip keeps coarse share');
 console.log('PASS visible sharing scope, explicit coarse-only create, duplicate submit guard, same paper + live tail after success, no second panel and skip retains coarse note.');
}
{
 const h=await setup();const text=draft(h);h.setResponder((r,normal)=>r.method==='POST'?h.response({error:{message:'명확한 실패'}},400):normal(r));await h.submit();assert.equal(h.get('memoText').value,text);assert.equal(h.get('communityDialog').open,true);assert.match(h.get('memoFeedback').textContent,/실패/);h.get('memoSkip').click();h.get('communityButton').click();assert.equal(h.get('memoText').value,text);
 console.log('PASS confirmed server error and cancellation preserve editable draft.');
}
{
 const h=await setup();const text=draft(h);h.setResponder((r,normal)=>{if(r.method==='POST')throw new TypeError('lost');return normal(r)});await h.submit();assert.equal(h.get('memoText').value,text);assert.equal(h.get('memoCheckRetry').hidden,false);await h.submit();assertIdlePost(h,1);h.get('memoCheckRetry').click();await tick();assert.equal(h.postCount(),1,'reconciliation is GET only');h.setResponder((r,normal)=>normal(r));await h.submit();await tick();assertIdlePost(h,2);assert.equal(h.community.notes.length,1);
 console.log('PASS uncertain create preserves draft, blocks duplicate POST, reconciles by explicit GET, allows only deliberate retry after absence.');
}
{
 const h=await setup([note,{...note,id:'foreign',own:false}]);assert(h.handles.has('one'));assert(!h.handles.has('foreign'));
 for(const type of ['mouse','touch']){const handle=h.handles.get('one');pointers(h,handle,type);assert.equal(h.getBuilding()?.id,b.id);assert.equal(h.get('communityDialog').dataset.stage,'target');assert(consent(h).includes(b.id));assert(consent(h).includes(b.name));assert.match(consent(h),/로그인한 방문자/);assertIdlePost(h);h.get('memoSkip').click();assert.equal(h.getBuilding(),null);assert.equal(h.get('communityDialog').dataset.stage,'ready')}
 h.get('memoClose').click();const handle=h.handles.get('one');handle.dataset.dragged='';handle.click();h.get('memoBuilding').value=other.id;h.fire(h.get('memoBuilding'),'change');assert.equal(h.getBuilding()?.id,other.id);assertIdlePost(h);await h.submit();assertIdlePost(h,1);const post=h.requests.find(r=>r.method==='POST');assert.equal(post.url,'/api/status/notes/one/move');assert.deepEqual(post.data,{buildingId:other.id,buildingShare:true,stopped:true});assert.equal(h.community.notes.find(n=>n.id==='one').buildingId,other.id);assert.equal(h.community.notes.find(n=>n.id==='one').areaId,note.areaId);assert.equal(h.community.notes.find(n=>n.id==='one').expiresAt,note.expiresAt);assert.equal(h.community.notes.find(n=>n.id==='one').note,note.note);
 console.log('PASS mouse/touch drop and keyboard button/select stage only; named explicit confirmation sends canonical ID; content/expiry preserved.');
}
{
 const h=await setup([{...note,visibility:'private'}]);h.compose(b,'one');assert.match(consent(h),/나만 보기|비공개/);assert.match(h.get('memoPost').textContent,/나만 보기/);assertIdlePost(h);await h.submit();assert.equal(h.community.notes[0].visibility,'private');assert(!Object.hasOwn(h.requests.find(r=>r.method==='POST').data,'visibility'));
 console.log('PASS legacy-private move preserves private visibility and names private-only action.');
}
{
 const h=await setup([note]);const handle=h.handles.get('one');for(const cancel of ['pointercancel','lostpointercapture','Escape','secondPointer']){h.fire(handle,'pointerdown');h.fire(handle,'pointermove',{clientX:680});assert(h.getDrag());if(cancel==='Escape')h.global('keydown',{key:'Escape'});else if(cancel==='secondPointer')h.global('pointerdown',{pointerId:2});else h.fire(handle,cancel);assert.equal(h.getDrag(),null,cancel);assert.equal(h.locks.at(-1),false,cancel);assertIdlePost(h)}
 h.fire(handle,'pointerdown');h.fire(handle,'pointermove',{clientX:680});h.setNotes([{...note,expiresAt:time-1}]);assert.equal(h.getDrag(),null);assert(!h.handles.has('one'));assertIdlePost(h);h.compose(b,'foreign');await h.submit();assertIdlePost(h);
 console.log('PASS pointer cancellation/lost capture/Escape/multiple pointers/expiry release locks without mutation; foreign or expired IDs cannot be moved.');
}
{
 const h=await setup([note]);h.compose(b,'one');h.setResponder((r,normal)=>r.method==='POST'?h.response({ok:true,buildingId:other.id,buildingName:other.name}):normal(r));await h.submit();assert.equal(h.community.notes[0].buildingId,null,'mismatched move response is not committed');assert.equal(h.get('communityDialog').open,true);
 console.log('PASS mismatched network building response does not silently attach the requested building.');
}
{
 const h=await setup([note]);let staleResolve;h.setResponder((r,normal)=>r.method==='GET'?new Promise(resolve=>staleResolve=()=>resolve(h.response({notes:[{...note,note:'stale read'}],serverTime:time}))):normal(r));const oldRead=h.refresh(true);h.setResponder((r,normal)=>normal(r));h.compose(b,'one');await tick();await h.submit();staleResolve();await oldRead;assert.equal(h.community.notes[0].buildingId,b.id);assert.equal(h.community.notes[0].note,note.note,'stale GET cannot overwrite committed move');
 console.log('PASS delayed pre-mutation GET cannot resurrect obsolete anchor/content.');
}
{
 const h=await setup([note]);h.compose(b,'one');let release;h.setResponder((r,normal)=>r.method==='POST'?new Promise(resolve=>release=()=>resolve(normal(r))):normal(r));const request=h.submit();await tick();h.get('memoClose').click();release();await request;assert.equal(h.get('communityDialog').open,false,'late response does not reopen cancelled editor');
 console.log('PASS late write completion cannot reopen dismissed editor.');
}
{
 const h=await setup([{...note,buildingId:b.id,buildingName:b.name}]);await h.mutate('/notes/one/detach','POST',{stopped:true},'done');assert.equal(h.community.notes[0].buildingId,null);assert.equal(h.community.notes[0].expiresAt,note.expiresAt);assert.equal(h.community.notes[0].note,note.note);
 console.log('PASS detach retains content, privacy and original expiry.');
}

{
 const h=await setup();const text=draft(h,'잃어버린 성공 응답');h.setResponder((r,normal)=>{if(r.method==='POST'){normal(r);throw new TypeError('response lost after commit')}return normal(r)});await h.submit();assert.equal(h.get('memoText').value,text);assertIdlePost(h,1);h.get('memoCheckRetry').click();await tick();assertIdlePost(h,1);assert.equal(h.community.notes.length,1);assert.equal(h.get('memoText').value,'');assert.equal(h.get('communityDialog').dataset.stage,'ready');assert.equal(h.get('memoCheckRetry').hidden,true);
 console.log('PASS uncertain-but-committed create reconciles existing server note without posting again.');
}
{
 const h=await setup();const text=draft(h);h.setResponder((r,normal)=>r.method==='POST'?h.response({note:{...note,id:'wrong-author',own:false,note:text,createdAt:time,expiresAt:time+24*3600000}}):normal(r));await h.submit();assert.equal(h.community.notes.length,0);assert.equal(h.get('memoText').value,text);assert.equal(h.get('memoCheckRetry').hidden,false);assert.notEqual(h.get('communityDialog').dataset.stage,'ready');
 console.log('PASS wrong-author create response cannot install a paper, clear draft or claim success.');
}
{
 const h=await setup([{...note,expiresAt:time+100}]);h.compose(b,'one');let release;h.setResponder((r,normal)=>r.method==='POST'?new Promise(resolve=>release=()=>resolve(normal(r))):normal(r));const request=h.submit();await tick();h.setClock(time+101);h.render();assert(!h.handles.has('one'));release();await request;assert.equal(h.community.notes.length,0);assert(!h.handles.has('one'));assert(!h.pins.has('one'));
 console.log('PASS expiry during pending move is not undone by a late success response.');
}
{
 const h=await setup([note]);h.compose(null,'one');h.chooseBuilding({id:'not-registered',name:'사칭 건물',world:[0,0,0],areaId:'station'});assert.equal(h.getBuilding(),null);await h.submit();assertIdlePost(h);h.chooseBuilding(b);h.chooseBuilding(other);await h.submit();assert.equal(h.requests.find(r=>r.method==='POST').data.buildingId,other.id);
 console.log('PASS only canonical registry selections can be confirmed; changed target sends latest named building.');
}
{
 const h=await setup([note]);const handle=h.handles.get('one');h.fire(handle,'pointerdown');h.fire(handle,'pointermove',{clientX:680});h.fire(handle,'pointercancel',{pointerId:77});assert(h.getDrag(),'unrelated pointer cancellation does not cancel active pointer');h.fire(handle,'pointerup',{pointerId:77});assert(h.getDrag());h.fire(handle,'pointercancel');assert.equal(h.getDrag(),null);assertIdlePost(h);
 console.log('PASS pointer ownership ignores unrelated release/cancellation; owner cancellation remains write-free.');
}

{
 const h=await setup();h.setResponder((r,normal)=>r.method==='GET'?h.response({error:'offline'},503):normal(r));draft(h);await tick();assert.equal(h.get('memoPost').disabled,true);assert.equal(h.get('memoCheckRetry').hidden,false);assert.match(h.get('memoCheckRetry').textContent,/불러오기/);h.setResponder((r,normal)=>normal(r));h.get('memoCheckRetry').click();await tick();assert.equal(h.get('memoPost').disabled,false);assertIdlePost(h);
 console.log('PASS read failure leaves draft intact and offers explicit GET-only recovery, without posting.');
}
{
 const h=await setup();draft(h);h.get('memoLocate').click();h.global('pagehide');h.geolocation[0].success({coords:{latitude:AREAS[0].lat,longitude:AREAS[0].lon,accuracy:20}});assert.equal(h.getArea(),null,'pagehide invalidates outstanding geolocation');assertIdlePost(h);
 console.log('PASS pagehide invalidates unfinished one-shot location without sharing.');
}

{
 const h=await setup();h.setResponder(()=>h.response({error:'offline'},503));await h.refresh();draft(h);await tick();const reads=[],writes=[];h.setResponder((r,normal)=>new Promise(resolve=>(r.method==='GET'?reads:writes).push(()=>resolve(normal(r)))));const first=h.submit(),second=h.submit();await tick();assert.equal(reads.length,2);reads[1]();await tick();assertIdlePost(h,1);reads[0]();await tick();assertIdlePost(h,1);h.setResponder((r,normal)=>normal(r));writes[0]();await Promise.all([first,second]);assert.equal(h.community.notes.length,1);
 console.log('PASS concurrent recovery submits cannot send twice when newer GET completes before stale GET.');
}

{
 const h=await setup([note]);h.compose(b,'one');assert.equal(h.getBuilding().id,b.id);h.global('pangyo-building-hidden');assert.equal(h.getBuilding(),null);assert.equal(h.get('communityDialog').dataset.stage,'ready');await h.submit();assertIdlePost(h);
 console.log('PASS hiding map buildings revokes staged exact attachment without writing.');
}

{
 const h=await setup();const text=draft(h);h.global('pangyo-pocket-open');await tick();assert.equal(h.get('communityDialog').open,false);h.get('communityButton').click();assert.equal(h.get('memoText').value,text);assertIdlePost(h);
 console.log('PASS opening phone UI dismisses idle sticky without losing draft or posting.');
}

for(const change of ['area','text']){
 const h=await setup();h.setResponder(()=>h.response({error:'offline'},503));await h.refresh();const text=draft(h);await tick();let resolveRead;h.setResponder((r,normal)=>r.method==='GET'?new Promise(resolve=>resolveRead=()=>resolve(normal(r))):normal(r));const submit=h.submit();await tick();
 if(change==='area'){h.get('memoArea').value=AREAS[1].id;h.fire(h.get('memoArea'),'change')}else{h.get('memoText').value='수정한 초안';h.fire(h.get('memoText'),'input')}
 resolveRead();await submit;assertIdlePost(h);assert.equal(h.get('memoText').value,change==='area'?text:'수정한 초안');
 h.setResponder((r,normal)=>normal(r));await h.submit();assertIdlePost(h,1);const data=h.requests.find(r=>r.method==='POST').data;assert.equal(data.ttlHours,24);assert.equal(data.areaId,change==='area'?AREAS[1].id:AREAS[0].id);assert.equal(data.note,change==='text'?'수정한 초안':text);
 console.log('PASS changing '+change+' while preflight GET is pending cancels stale submit; deliberate retry sends current draft with fixed 24 hours.');
}
{
 const h=await setup();const text=draft(h);h.setResponder((r,normal)=>r.method==='POST'?h.response({note:{...note,id:'wrong-lifetime',note:text,createdAt:time,expiresAt:time+3600000}}):normal(r));await h.submit();assert.equal(h.community.notes.length,0);assert.equal(h.get('memoText').value,text);assert.equal(h.get('memoCheckRetry').hidden,false);
 console.log('PASS unexpected one-hour success response cannot clear the draft or claim fixed-day creation.');
}
{
 const h=await setup();draft(h,'시계 차이 메모');h.setResponder((r,normal)=>{if(r.method!=='POST')return normal(r);normal(r);h.setServerNotes(h.serverNotes.map(n=>({...n,createdAt:n.createdAt+8,expiresAt:n.expiresAt+8})));return h.response({note:h.serverNotes[0]})});await h.submit();
 const created=h.community.notes[0];assert.equal(created.expiresAt-created.createdAt,24*3600000);assert.equal(created.createdAt,time+8);assert.match(h.get('memoSavedPaper').textContent,/24시간 뒤/);assert(!h.get('memoSavedPaper').textContent.includes('25시간'));
 const legacy={...note,id:'legacy-clock-skew',createdAt:time+8,expiresAt:time+8+3600000};h.setNotes([legacy]);h.compose(null,legacy.id);assert.match(h.get('memoSavedPaper').textContent,/1시간 뒤/);assert(!h.get('memoSavedPaper').textContent.includes('2시간'));assert.equal(h.community.notes[0].expiresAt,legacy.expiresAt);assert.equal(h.community.notes[0].createdAt,legacy.createdAt);
 console.log('PASS slight server clock skew cannot display 25 hours for a new day memo or two hours for a legacy hour memo; stored expiry is unchanged.');
}
console.log('All memo/controller regressions passed. DOM/event simulation only; browser layout, native pointer capture, actual GPS, GPU and live API are separate checks.');
