import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../public/city/vendor/three.module.js';
import {buildPlazaGeometryScene} from '../../public/city/interior/scene.js';
import {OPEN_CAFE_AREAS,OPEN_CAFE_SEATS,OPEN_CAFE_TABLES,OPEN_CAFE_COUNTERS} from '../../public/city/interior/world.js';
const eps=.00003;
function rows(scene){const out=[],m=new THREE.Matrix4();scene.traverse(o=>{if(!o.isInstancedMesh)return;o.geometry.computeBoundingBox();for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();m.decompose(p,q,s);out.push({geometry:o.geometry.type,material:o.material.name,p,s,bounds:o.geometry.boundingBox.clone().applyMatrix4(m)});}});return out;}
const contains=(a,b)=>a.min.x<=b.min.x+eps&&a.max.x>=b.max.x-eps&&a.min.z<=b.min.z+eps&&a.max.z>=b.max.z-eps;
const signatures=[];
for(const regionId of ['pangyo-east','pangyo-west'])test(`${regionId}: all chairs stay anchored and supported; machines rest on supported trays`,()=>{
 const room=buildPlazaGeometryScene({regionId,textures:false});try{
  const r=rows(room.scene);
  for(const seat of OPEN_CAFE_SEATS){
   const nearby=r.filter(o=>Math.hypot(o.p.x-seat.x,o.p.z-seat.z)<.5&&o.p.y>.055&&o.bounds.max.y<1.5);
   const planes=nearby.filter(o=>Math.abs(o.p.y-.57)<eps&&Math.abs(o.s.y-.13)<eps);assert.equal(planes.length,1,`${seat.id}: original seat plane`);
   assert(Math.abs(planes[0].p.x-seat.x)<.016&&Math.abs(planes[0].p.z-seat.z)<.016);
   assert(nearby.some(o=>o.bounds.min.y<.12&&o.bounds.max.y>.44),`${seat.id}: leg or plinth reaches seat`);
   const inv=new THREE.Matrix4().makeRotationY(-seat.rotation);inv.setPosition(new THREE.Vector3(-seat.x,0,-seat.z).applyMatrix4(inv));
   // Back orientation is preserved: the rear support lies behind the seat center.
   const back=nearby.filter(o=>o.bounds.max.y>.8).map(o=>o.p.clone().applyMatrix4(inv));assert(back.some(p=>p.z<-.19),`${seat.id}: back faces original table`);
  }
  for(const area of OPEN_CAFE_AREAS){
   const seat=OPEN_CAFE_SEATS.find(s=>s.areaId===area.id);
   const family=r.filter(o=>Math.hypot(o.p.x-seat.x,o.p.z-seat.z)<.5&&o.p.y>.055&&o.bounds.max.y<1.5).map(o=>[o.geometry,...o.s.toArray().map(v=>+v.toFixed(3)),+o.p.y.toFixed(3)]).sort();
   signatures.push(JSON.stringify(family));
   const counter=OPEN_CAFE_COUNTERS.find(c=>c.areaId===area.id);
   const inCounter=r.filter(o=>o.p.x>=counter.x-counter.width/2&&o.p.x<=counter.x+counter.width/2&&o.p.z>=counter.z-counter.depth/2&&o.p.z<=counter.z+counter.depth/2);
   const machine=inCounter.find(o=>o.material==='open cafe espresso machine'&&Math.abs(o.s.y-.55)<eps);assert(machine,`${area.id}: service machine`);
   const tray=inCounter.find(o=>contains(o.bounds,machine.bounds)&&Math.abs(o.bounds.max.y-machine.bounds.min.y)<eps);assert(tray,`${area.id}: machine rests on tray`);
   assert(inCounter.some(o=>o!==tray&&contains(o.bounds,tray.bounds)&&Math.abs(o.bounds.max.y-tray.bounds.min.y)<eps),`${area.id}: tray rests on countertop`);
  }
  if(regionId==='pangyo-west')for(const table of OPEN_CAFE_TABLES.filter(t=>t.areaId==='west-1')){
   const top=r.find(o=>Math.abs(o.p.y-.93)<eps&&Math.hypot(o.p.x-table.x,o.p.z-table.z)<eps);
   const seat=OPEN_CAFE_SEATS.find(s=>s.tableId===table.id),size=top.bounds.getSize(new THREE.Vector3());
   assert(Math.abs(top.s.z/top.s.x-.6)<eps,'forest tabletops have a visibly elongated oval profile');
   assert.equal(size.x>size.z,Math.abs(seat.x-table.x)>Math.abs(seat.z-table.z),'oval long axis faces the paired seats');
  }
  // Resource accounting uses actual indexed instances.
  let triangles=0;room.scene.traverse(o=>{if(o.isInstancedMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*o.count;});
  assert(triangles<=(regionId==='pangyo-east'?34368:65564));assert(room.stats.staticDrawCalls<=(regionId==='pangyo-east'?62:70));
 }finally{room.dispose();}
});
test('eight chair designs differ by geometry, not only finish color',()=>{assert.equal(signatures.length,8);assert.equal(new Set(signatures).size,8);});
