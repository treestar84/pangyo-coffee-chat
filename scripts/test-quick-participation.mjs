import assert from 'node:assert/strict';
import {createController,tick} from './status/controller-harness.mjs';
import {AREAS} from '../public/city/status-areas.js';
const time=Date.now();
async function setup(){const h=createController({clock:time});await tick();h.community.configure({allowBuilding:false,hideLauncher:true,audience:'owner-private',returnTo:'/city/interior/index.html?region=central'});h.community.open();await tick();return h}
const preset=h=>h.get('memoPresets').children[0];
const area=h=>{h.get('memoArea').value=AREAS[0].id;h.get('memoArea').dispatchEvent({type:'change'})};
{
 const h=await setup();assert.equal(h.geolocation.length,0);assert(h.get('memoWorld').hidden);assert.match(h.get('memoDisclosure').textContent,/소유자만/);assert.match(h.get('memoDisclosure').textContent,/GPS는 전송 안 함/);
 preset(h).click();assert.equal(h.get('memoText').value,preset(h).textContent);assert.equal(preset(h).getAttribute('aria-pressed'),'true');assert.equal(h.postCount(),0);assert.equal(h.geolocation.length,0);area(h);assert.equal(h.postCount(),0);
 h.get('memoSkip').click();await tick();assert(!h.community.isOpen);h.community.open();await tick();assert.equal(h.get('memoText').value,preset(h).textContent);assert.equal(h.postCount(),0);
 await h.submit();const post=h.requests.find(r=>r.method==='POST');assert.equal(post.data.areaId,AREAS[0].id);assert.equal(post.data.ttlHours,24);assert.equal(post.data.visibility,'site');assert.equal(post.data.share,true);assert(!('lat' in post.data));assert(!('longitude' in post.data));assert(!('buildingId' in post.data));assert(h.get('communityDialog').classList.contains('memo-sticky-reader'));assert.equal(h.get('memoAnchorActions').children.length,0);assert.match(h.get('memoSafety').textContent,/삭제/);
 h.setClock(time+86400001);h.render();assert.equal(h.community.notes.length,0);assert.equal(h.get('memoInspectPaper').textContent,'이 메모는 사라졌어요.');
 console.log('PASS preset fills only, explicit coarse share, cancel preserves draft, plaza no building, delete access, 24h expiry.');
}
{
 const h=await setup();h.get('memoLocate').click();assert.equal(h.geolocation.length,1);area(h);h.geolocation[0].success({coords:{latitude:AREAS[1].lat,longitude:AREAS[1].lon,accuracy:10}});assert.equal(h.getArea().id,AREAS[0].id);assert.equal(h.postCount(),0);
 h.get('memoLocate').click();h.geolocation[1].error();assert.equal(h.get('memoAreaPicker').hidden,false);preset(h).click();area(h);
 h.setResponder((r,normal)=>{if(r.method==='POST')throw Error('network');return normal(r)});await h.submit();assert.match(h.get('memoFeedback').textContent,/불확실/);const count=h.postCount();preset(h).click();await h.submit();assert.equal(h.postCount(),count);assert(h.get('memoPost').disabled);
 console.log('PASS late GPS cannot override manual choice, denial permits manual selection, uncertain POST cannot repeat.');
}
for(const status of [401,403]){
 const h=await setup();preset(h).click();area(h);h.setResponder((r,normal)=>r.method==='POST'?h.response({error:'auth'},status):normal(r));await h.submit();assert(h.get('memoPost').disabled);assert.equal(h.community.notes.length,0);assert.equal(h.get('memoSignIn').hidden,false);assert.equal(h.get('memoSignIn').getAttribute('href'),'/signin-with-chatgpt?return_to=%2Fcity%2Finterior%2Findex.html%3Fregion%3Dcentral');assert.equal(h.get('memoText').value,preset(h).textContent);
}
console.log('PASS 401/403 clears cached notes, preserves draft, disables submit and routes login back to plaza.');
{
 const h=await setup();let closed=0;h.context.addEventListener('pangyo-community-close',()=>closed++);h.community.close({restoreFocus:false});await tick();assert.equal(closed,1);h.community.browse();await tick();assert(h.community.isOpen);assert.equal(h.get('memoCollection').classList.contains('hidden'),false);assert.equal(h.postCount(),0);
}
console.log('PASS external close event, draft-safe close and explicit browse API.');

{
 const h=await setup();preset(h).click();const draft=h.get('memoText').value;assert.equal(h.get('memoBrowse').hidden,false);h.get('memoBrowse').click();await tick();assert.equal(h.get('memoCollection').classList.contains('hidden'),false);assert.equal(h.postCount(),0);assert.equal(h.geolocation.length,0);h.community.open();await tick();assert.equal(h.get('memoText').value,draft);
 h.community.close();await tick();h.community.close({restoreFocus:false});const trigger=h.document.createElement('button');h.body.append(trigger);trigger.focus();h.community.open();await tick();h.global('keydown',{key:'Escape'});await tick();assert.equal(h.document.activeElement,trigger);
 console.log('PASS composer browse preserves draft without GPS/POST; no-op silent close cannot suppress later Escape focus restoration.');
}
