import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {getRegionalCafeConcept,getRegionalStudyConcept} from '../../public/city/interior/regional-cafe-concepts.js';
import {getCafePortals,getPortalByCafe,getZoneSeats} from '../../public/city/interior/world.js';
import {seatOptionLabel} from '../../public/city/interior/room-phone.js';
import {REGIONS,DEFAULT_REGION_ID,STUDY_ZONE_ID,regionForCafe,getRegion,cafesForRegion} from '../../public/city/interior/regions.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const cafes=JSON.parse(fs.readFileSync(new URL('../../public/city/interior/cafes.json',import.meta.url),'utf8')).cafes;
const extract=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const expected={'pangyo-west':['숲속샷','라떼는숲','풀잎각','쉬어가든'],'pangyo-east':['출근샷','퇴근다방','마감각','숨표역']};
class Element{constructor(){this.children=[];this.dataset={};this.value='';this.textContent='';}append(...children){this.children.push(...children);}replaceChildren(...children){this.children=children;}setAttribute(){}close(){}}
function setup(){const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};const c={selectionGeneration:0,$,cafes,document:{createElement:()=>new Element()},renderRegions(){},getRegionalCafeConcept,getRegionalStudyConcept,getCafePortals,getPortalByCafe,selectedRegion:REGIONS[0],currentZone:'plaza',destinationCafe:null,arcadeFilter:-1,catalogPage:0,PAGE_SIZE:24,icon:()=>new Element(),walkToCafe(){},URLSearchParams,location:{search:''},regionForCafe,getRegion,DEFAULT_REGION_ID,STUDY_ZONE_ID,syncWorldSwitch(){},zoneLabel:()=> '광장 · 오픈 카페',updateFallbackPose(){},updateSignIn(){},renderPortalPages(){}};c.regionCafes=()=>cafesForRegion(cafes,c.selectedRegion.id);vm.createContext(c);vm.runInContext(extract('function zoneLabel(','function createPersonRow(')+extract('function renderChannels(','async function walkToCafe(')+extract('function sceneRegionId()','function fallback()')+extract('function updateLocation(','function renderPortalPages('),c);return {c,$};}
test('actual catalog and fallback render paths replace all four names on repeated region switches',()=>{
 const {c,$}=setup();const original=JSON.stringify(cafes);assert.equal(cafes.length,278);
 for(const id of ['pangyo-west','pangyo-east','pangyo-west']){
  c.selectedRegion=getRegion(id);c.destinationCafe=c.regionCafes()[0];c.updateLocation();
  const names=expected[id];assert.equal($('#catalogFilter').hidden,true);
  names.forEach((name,i)=>{assert.equal($('#fallbackRoom .plan-open-'+(i+1)+' span').textContent,name);assert.ok($('#fallbackRoom').ariaLabel.includes(name));});
  const rows=$('#channelList').children;assert.equal(rows.length,5);assert.deepEqual(Array.from(rows.slice(0,4),row=>row.children[1].children[0].textContent),names);assert.equal(rows[4].children[1].children[0].textContent,getRegionalStudyConcept(id).name);
  assert.ok($('#destinationName').textContent.startsWith(c.destinationCafe.name+' · 가상 만남 장소 '+getRegionalCafeConcept(id,getPortalByCafe(c.regionCafes(),c.destinationCafe.key).id).name));
  const other=expected[id==='pangyo-west'?'pangyo-east':'pangyo-west'];for(const name of other){assert.ok(!$('#catalogFilterName').textContent.includes(name));assert.ok(!$('#fallbackRoom').ariaLabel.includes(name));}
 }
 assert.equal(JSON.stringify(cafes),original,'presentation never changes actual shop names, legal regions or catalog keys');
});
test('phone seat captions use the active region while every canonical seat stays unchanged',()=>{
 const seats=getZoneSeats('plaza'),original=JSON.stringify(seats);
 for(const id of ['pangyo-west','pangyo-east','pangyo-west']){const labels=seats.map(s=>seatOptionLabel(s,seats,id));assert.equal(new Set(labels).size,seats.length);seats.forEach((seat,i)=>{if(seat.areaId)assert.ok(labels[i].startsWith(getRegionalCafeConcept(id,seat.areaId).name+' · '));});}
 assert.equal(JSON.stringify(seats),original);assert.match(source,/getRegionId:\(\)=>selectedRegion\?\.id/);
});

test('separate study entry, current place, menu and 2D labels follow region without changing study zone',()=>{
 const {c,$}=setup();
 for(const id of ['pangyo-west','pangyo-east','pangyo-west']){
  c.selectedRegion=getRegion(id);const study=getRegionalStudyConcept(id);c.currentZone='plaza';c.updateLocation();
  assert.equal($('#studyButton').textContent,study.name+' · 스터디');assert.equal($('#studyButton').hidden,false);
  assert.equal($('#studyButton').ariaLabel,study.name+' · '+study.subtitle+' 별도 실내로 입장');
  assert.ok($('#sceneMount').ariaLabel.includes(study.name+' · '+study.subtitle+'만 별도 실내'));
  assert.equal($('#fallbackRoom .plan-counter').textContent,study.name+' · 스터디 카페 · 별도 실내');
  c.currentZone=STUDY_ZONE_ID;c.updateLocation();assert.equal(c.currentZone,'study');
  assert.equal($('#currentPlace').textContent,study.name+' · '+study.subtitle);assert.equal($('#studyButton').hidden,true);
  assert.equal($('#fallbackPlace').textContent,study.name+' · '+study.subtitle+' · 분리된 가상 실내');
  assert.equal($('#fallbackRoom').ariaLabel,study.name+' · '+study.subtitle+' · 2D 가상 배치도');
  assert.equal($('#fallbackRoom').dataset.zone,'study');
 }
 assert.match(source,/studyButton'\).onclick=\(\)=>changeZone\(STUDY_ZONE_ID\)/);
});

test('virtual names search independently of real catalog and stale portal filters',()=>{
 const {c,$}=setup();
 for(const region of REGIONS){c.selectedRegion=region;for(const group of getCafePortals([])){
  c.arcadeFilter=group.index;$('#channelSearch').value=getRegionalCafeConcept(region.id,group.id).name;c.renderChannels();
  assert.equal($('#catalogFilter').hidden,true);assert.equal($('#channelList').children.length,1);assert.equal($('#channelList').children[0].children[1].children[0].textContent,getRegionalCafeConcept(region.id,group.id).name);
  $('#channelSearch').value=c.regionCafes()[0].name;c.renderChannels();assert.equal($('#channelList').children[0].textContent,'검색 결과 없음');
 }
 }
});
