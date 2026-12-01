import {getRegionalCafeConcept,getRegionalStudyConcept} from '../../public/city/interior/regional-cafe-concepts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { RoomConnection } from '../../public/city/interior/room-network.js';
import { REGIONS, DEFAULT_REGION_ID, STUDY_ZONE_ID, regionForCafe, getRegion, cafesForRegion } from '../../public/city/interior/regions.js';
import { PLAZA_ENTRY, ENTRY } from '../../public/city/interior/world.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../../public/city/interior/room.css',import.meta.url),'utf8');
const cafes=JSON.parse(fs.readFileSync(new URL('../../public/city/interior/cafes.json',import.meta.url),'utf8')).cafes;
const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const themeHelpers=extract('function sceneRegionId()','function fallback()');
function setup(extra={}){
 const nodes=new Map(),$=id=>{if(id==='dialog[open]')return null;if(!nodes.has(id))nodes.set(id,{dataset:{},hidden:false,textContent:''});return nodes.get(id);};
 const context={$,URLSearchParams,location:{search:''},selectedRegion:null,currentZone:'plaza',regionForCafe,getRegion,DEFAULT_REGION_ID,cafes,STUDY_ZONE_ID,PLAZA_ENTRY,ENTRY,...extra};vm.createContext(withSocialUI(context));vm.runInContext(themeHelpers,context);return {context,$};
}
test('first scene theme resolves both regional and all catalog links before catalog loading',()=>{
 const {context}=setup();assert.equal(context.sceneRegionId(),DEFAULT_REGION_ID);
 for(const region of REGIONS){context.location.search='?region='+region.id;assert.equal(context.sceneRegionId(),region.id);for(const key of region.cafeIds)for(const field of ['cafe','cafeId']){context.location.search='?region='+REGIONS.find(r=>r!==region).id+'&'+field+'='+encodeURIComponent(key);assert.equal(context.sceneRegionId(),region.id,key);}}
 context.location.search='?region=unknown&cafe=unknown';assert.equal(context.sceneRegionId(),DEFAULT_REGION_ID);
 context.selectedRegion=REGIONS[1];context.location.search='?region='+REGIONS[0].id;assert.equal(context.sceneRegionId(),REGIONS[1].id,'active selection takes precedence over an older URL');
});
test('fallback theme is replaced on every regional change and does not leak into the study plan',()=>{
 const {context,$}=setup();
 for(const region of [REGIONS[0],REGIONS[1],REGIONS[0]]){context.selectedRegion=region;context.updateFallbackTheme();assert.equal($('#fallbackRoom').dataset.region,region.id);assert.equal($('#fallbackLandmark').textContent,region.id==='pangyo-east'?'판교역 모티프':'정원 산책길');assert.match($('#fallbackRoom').ariaLabel,/2D 가상 배치도/);}
 context.currentZone=STUDY_ZONE_ID;context.updateFallbackTheme();assert.equal($('#fallbackRoom').ariaLabel,getRegionalStudyConcept(context.selectedRegion.id).name+' · '+getRegionalStudyConcept(context.selectedRegion.id).subtitle+' · 2D 가상 배치도');
 assert.match(source,/updateFallbackTheme\(\);\$\('#fallbackPlace'\)/);
 assert.match(source,/function fallback\(\)\{if\(sceneFailed\)return;sceneFailed=true;[\s\S]*updateFallbackTheme\(\)/);
 assert.match(html,/지역 분위기를 그린 가상 배치도예요/);
 assert.equal((html.match(/class="plan-open plan-open-/g)||[]).length,4);
 assert.match(css,/\.plan-landscape\{display:none\}/);
 for(const line of css.split('\n').filter(line=>line.includes('[data-region=')))assert.ok(line.includes('[data-zone=plaza]'),'regional shapes only belong to the plaza');
 assert.match(css,/\.plan-open-2\{border-right:0\}/);assert.match(css,/\.plan-open-4\{border-left:0\}/);
});
test('region switching atomically refreshes same-plaza scene and catalog without joining or old state',async t=>{
 const calls=[],themes=[],clears=[],{context}=setup({selectedRegion:REGIONS[0],currentZone:'plaza',selectedCafe:null,destinationCafe:null,selectionGeneration:0,zoneRequest:0,walkRequest:0,zoneBusy:false,sendBusy:false,authKnown:true,catalogPage:0,portalPage:0,arcadeFilter:-1,localPose:{...PLAZA_ENTRY},scene:{setRegion(id,rows){themes.push([id,rows]);},setZone(){}},updateLocation(){},changeZone(){throw new Error('not a zone transition');}});
 const network=new RoomConnection({onClear:()=>clears.push('clear'),fetcher:async(url,options)=>{calls.push({url,method:options.method});return Response.json({authenticated:true});}});t.after(()=>network.leave());context.network=network;context.regionCafes=()=>cafesForRegion(cafes,context.selectedRegion.id);vm.runInContext(extract('async function chooseRegion(','async function changeZone('),context);
 network.cafeId=REGIONS[0].id;network.sessionId='old-session';network.acceptedPose={zoneId:'plaza',x:12,z:8};network.pendingMessage={text:'old draft'};
 for(const region of [REGIONS[1],REGIONS[0],REGIONS[1]]){await context.chooseRegion(region);assert.equal(themes.at(-1)[0],region.id);assert.ok(themes.at(-1)[1].every(c=>regionForCafe(c)?.id===region.id));assert.equal(network.cafeId,region.id);assert.equal(network.sessionId,null);assert.equal(network.pendingMessage,null);assert.equal(network.acceptedPose,null);assert.equal(context.currentZone,'plaza');}
 const count=themes.length;await context.chooseRegion(REGIONS[1]);assert.equal(themes.length,count,'same region and zone does not rebuild');assert.equal(clears.length,3);assert.equal(calls.filter(c=>c.url.endsWith('/join')).length,0);assert.equal(calls.filter(c=>c.url.endsWith('/transition')).length,0);assert.equal(calls.filter(c=>c.url.endsWith('/leave')).length,1);
});
test('slow scene creation reconciles the latest region, catalog and pose before exposing the scene',async()=>{
 let finish,initialOptions;const pending=new Promise(resolve=>finish=resolve),calls=[],{context}=setup({location:{search:'?region=pangyo-west'},currentZone:'plaza',localPose:{...PLAZA_ENTRY,zoneId:'plaza'},scene:null,sceneFailed:false,avatar:{color:'mint'},document:{hidden:false,body:{classList:{add(){},remove(){},contains(){return false;}}}},sceneLoadGeneration:0,sceneStarting:false,mobileLayout:{matches:false},snapshot:null,zoneBusy:false,network:{pose:{},update(){}},fallback(){throw new Error('unexpected fallback');},createCafeScene:options=>{initialOptions=options;return pending;}});
 context.regionCafes=()=>cafesForRegion(cafes,context.selectedRegion?.id);const code=extract('async function initScene()','setInterval(()=>{network.checkLease()').replace("const {createCafeScene}=await import('./scene.js');",'');vm.runInContext(code,context);
 const loading=context.initScene();assert.equal(initialOptions.regionId,'pangyo-west');
 context.selectedRegion=REGIONS[0];context.currentZone=STUDY_ZONE_ID;context.localPose={...ENTRY,zoneId:STUDY_ZONE_ID};
 finish({setRegion:(...args)=>calls.push(['region',...args]),setZone:(...args)=>calls.push(['zone',...args]),setSelf:(...args)=>calls.push(['self',...args])});await loading;
 assert.equal(calls[0][0],'region');assert.equal(calls[0][1],REGIONS[0].id);assert.equal(calls[0][2].length,REGIONS[0].cafeIds.length);assert.equal(calls[1][1],STUDY_ZONE_ID);assert.equal(calls[1][2].pose.zoneId,STUDY_ZONE_ID);assert.equal(calls[2][1].zoneId,STUDY_ZONE_ID);
});
test('out-of-order region reads cannot restore the previous theme after a rapid switch',async t=>{
 let finishOld;const oldRead=new Promise(resolve=>finishOld=resolve),themes=[],{context,$}=setup({selectedRegion:REGIONS[1],currentZone:'plaza',selectedCafe:null,destinationCafe:null,selectionGeneration:0,zoneRequest:0,walkRequest:0,zoneBusy:false,sendBusy:false,authKnown:true,catalogPage:0,portalPage:0,arcadeFilter:-1,localPose:{...PLAZA_ENTRY},scene:{setRegion(id){themes.push(id);},setZone(){}},changeZone(){throw new Error('unexpected zone change');}});
 const network=new RoomConnection({fetcher:async url=>{if(url.endsWith('pangyo-east'))await oldRead;return Response.json({authenticated:true});}});t.after(()=>network.leave());context.network=network;context.regionCafes=()=>cafesForRegion(cafes,context.selectedRegion.id);context.updateLocation=context.updateFallbackTheme;vm.runInContext(extract('async function chooseRegion(','async function changeZone('),context);
 const old=context.chooseRegion(REGIONS[0]);assert.equal($('#fallbackRoom').dataset.region,'pangyo-east');await context.chooseRegion(REGIONS[1]);finishOld();await old;
 assert.equal(context.selectedRegion.id,'pangyo-west');assert.equal(network.cafeId,'pangyo-west');assert.equal(network.sessionId,null);assert.equal($('#fallbackRoom').dataset.region,'pangyo-west');assert.equal($('#fallbackLandmark').textContent,'정원 산책길');assert.deepEqual(themes,['pangyo-east','pangyo-west']);
});

// Isolated regional tests supply the new independent composer/bubble UI dependencies.
function withSocialUI(context){const defaults={getRegionalCafeConcept,getRegionalStudyConcept,selectedRegion:null,nickname:'춤추는 감자대장',autoJoin:{suppressed:false,blocked:false,attempted:false,select(){},hold(){},pause(){},leave(){},observe(){}},drafts:new Map(),stopFallbackEmote(){},rememberDraft(){},resizeComposer(){},clearSpeech(){},setGestureTray(){},renderSpeech(){},speech:{clear(){},update(){}}};for(const [key,value] of Object.entries(defaults))if(!(key in context))context[key]=value;return context;}
