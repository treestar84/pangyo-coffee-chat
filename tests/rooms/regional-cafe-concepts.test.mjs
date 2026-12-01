import test from 'node:test';
import assert from 'node:assert/strict';
import {REGIONAL_CAFE_CONCEPTS,getRegionalCafeConcept} from '../../public/city/interior/regional-cafe-concepts.js';
import {buildPlazaGeometryScene} from '../../public/city/interior/scene.js';
import {OPEN_CAFE_AREAS,OPEN_CAFE_TABLES,OPEN_CAFE_SEATS,OPEN_CAFE_BOUNDARIES,PLAZA_SEATS} from '../../public/city/interior/world.js';
const regions=['pangyo-east','pangyo-west'];
test('eight original regional identities are unique, immutable and independent of canonical world',()=>{
 const all=Object.values(REGIONAL_CAFE_CONCEPTS).flatMap(Object.values);
 assert.equal(all.length,8);assert.equal(new Set(all.map(c=>c.name)).size,8);assert.equal(new Set(all.map(c=>c.id)).size,8);
 for(const regionId of regions)for(const area of OPEN_CAFE_AREAS){const c=getRegionalCafeConcept(regionId,area.id);assert(c?.name&&c.tagline&&c.description);assert(Object.isFrozen(c));assert(c.name.length<=5);}
});
test('regional scenes preserve every seat/table/wall while displaying disjoint fictional storefronts',()=>{
 const before=JSON.stringify([OPEN_CAFE_AREAS,OPEN_CAFE_TABLES,OPEN_CAFE_SEATS,OPEN_CAFE_BOUNDARIES]);const ids=[];
 for(const regionId of regions){const r=buildPlazaGeometryScene({textures:false,regionId});try{
  assert.equal(r.stats.seatCount,68);assert.equal(r.stats.tableCount,18);assert.equal(r.stats.boundaryWallCount,20);assert.equal(r.stats.openCafeCount,4);
  assert(r.stats.staticDrawCalls<=72);assert(r.stats.staticInstances<1500);
  const storefronts=r.interactables.filter(o=>o.userData.type==='arcade');assert.equal(storefronts.length,4);
  for(const o of storefronts){const c=getRegionalCafeConcept(regionId,o.userData.areaId);assert.equal(o.userData.label,c.name);assert.equal(o.userData.conceptId,c.id);ids.push(c.id);}
  assert.deepEqual(r.interactables.filter(o=>o.userData.type==='seat').map(o=>o.userData.seatId).sort(),PLAZA_SEATS.map(s=>s.id).sort());
 }finally{r.dispose();}}
 assert.equal(new Set(ids).size,8);assert.equal(JSON.stringify([OPEN_CAFE_AREAS,OPEN_CAFE_TABLES,OPEN_CAFE_SEATS,OPEN_CAFE_BOUNDARIES]),before);
});
test('north study identities and finish palettes differ without adding geometry or seats',async()=>{
 const {getRegionalStudyConcept}=await import('../../public/city/interior/regional-cafe-concepts.js');
 const {buildRoomGeometryScene}=await import('../../public/city/interior/scene.js');
 const east=buildRoomGeometryScene({textures:false,study:true,regionId:'pangyo-east'}),west=buildRoomGeometryScene({textures:false,study:true,regionId:'pangyo-west'});
 try{assert.equal(getRegionalStudyConcept('pangyo-east').name,'마감대피소');assert.equal(getRegionalStudyConcept('pangyo-west').name,'숲속집중소');assert.equal(east.stats.seatCount,16);assert.deepEqual(east.stats,west.stats);assert.notEqual(east.materials['honey oak'].color.getHex(),west.materials['honey oak'].color.getHex());assert.deepEqual(east.interactables.map(o=>o.userData),west.interactables.map(o=>o.userData));}finally{east.dispose();west.dispose();}
});
