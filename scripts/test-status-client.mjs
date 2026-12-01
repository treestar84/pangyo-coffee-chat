import assert from 'node:assert/strict';
import fs from 'node:fs';
import {AREAS,nearestArea} from '../public/city/status-areas.js';
import {noteAge,noteColors,visibleNotes,RequestEpoch} from '../public/city/postit-state.js';
for(const area of AREAS){assert.equal(nearestArea(area.lat,area.lon,20)?.id,area.id);assert(area.world.length===3&&area.world.every(Number.isFinite))}
for(const p of [[0,0,10],[37.4,127.1,1001],[NaN,127,5],[37,127,-1]])assert.equal(nearestArea(...p),null);
const js=fs.readFileSync(new URL('../public/city/community.js',import.meta.url),'utf8');
for(const forbidden of ['watchPosition','localStorage','sessionStorage'])assert(!js.includes(forbidden),forbidden);
for(const required of ['enableHighAccuracy:false','maximumAge:0','share:true',"visibility:'site'",'이전 “나만 보기” 메모는 비공개로 유지',"n.visibility==='site'",'setTimeout(render',"if(method==='DELETE'&&data===undefined)data={}"])assert(js.includes(required),required);
assert(/(?:json|j|dataOut)\.error/.test(js));assert(!/\.innerHTML\s*=/.test(js.slice(js.indexOf('function now'))),'user memo content uses plain-text DOM');
assert(js.includes("notes.filter(n=>n.id!==saved.note.id)"));assert(!js.includes("notes=[saved.note,...notes.filter(n=>!n.own)]"));assert(js.includes('memo-stack-count'));assert(js.includes("if(changed?.[2]==='block')notes=[]"));
assert(js.includes('memoLocate'),'optional location action stays explicit');assert(js.includes('memoDisclosure'),'broad scope disclosed on the sticky');assert(!js.includes('id="memoConsent"'),'v21 explicit named submit replaces the old checkbox');
for(const forbidden of ['memoTTL','안전하게 멈춘 뒤 공유해 주세요. 개인정보는 적지 마세요. 최대 5장.','사이트 이용자 모두에게 공유해요(현재 나뿐)','최대 5장'])assert(!js.includes(forbidden),forbidden);
assert(js.includes('ttlHours=24'),'new create lifetime is fixed, not read from the DOM');assert(js.includes('24시간 · 로그인한 방문자에게 공유'));
const n={id:'a',createdAt:1000,expiresAt:3601000};assert.equal(noteAge(n,1000).progress,0);assert.equal(noteAge(n,1801000).progress,.5);assert.equal(noteAge(n,3601000).expired,true);assert(noteAge(n,3500000).opacity<noteAge(n,2000).opacity);assert.notEqual(noteColors(0,true),noteColors(0,false));assert.notEqual(noteColors(0,false),noteColors(.8,false));assert.equal(visibleNotes([n],3601000).length,0);assert.deepEqual(visibleNotes([{...n,id:'b',createdAt:2000},n],3000).map(n=>n.id),['b','a']);
console.log('PASS coarse-area boundaries, one-shot/local GPS source, no local tracking, note freshness/aging/fade, exact expiry/newest order, plain-text papers, older own-note preservation and block cache clearing.');
const gate=new RequestEpoch();for(const action of ['post','report','delete']){const delayedRead=gate.next();gate.invalidate();assert(!gate.current(delayedRead),action);const readDuringWrite=gate.next();gate.invalidate();assert(!gate.current(readDuringWrite),action);const current=gate.next();assert(gate.current(current));}
console.log('PASS delayed-read epoch invalidation for committed post/report/delete; sticky disclosure and explicit action contract. See test-memo-anchor.mjs for real-controller state/event tests.');
