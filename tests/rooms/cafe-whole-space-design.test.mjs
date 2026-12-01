import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../public/city/vendor/three.module.js';
import {buildPlazaGeometryScene} from '../../public/city/interior/scene.js';
import {OPEN_CAFE_AREAS,OPEN_CAFE_BOUNDARIES,OPEN_CAFE_COUNTERS,OPEN_CAFE_TABLES} from '../../public/city/interior/world.js';

const epsilon=.00002;
const contains=(footprint,bounds)=>bounds.min.x>=footprint.x-footprint.width/2-epsilon&&bounds.max.x<=footprint.x+footprint.width/2+epsilon&&bounds.min.z>=footprint.z-footprint.depth/2-epsilon&&bounds.max.z<=footprint.z+footprint.depth/2+epsilon;
function instances(scene){
  const rows=[],matrix=new THREE.Matrix4();
  scene.traverse(mesh=>{if(!mesh.isInstancedMesh)return;mesh.geometry.computeBoundingBox();for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix);const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();matrix.decompose(p,q,s);
    rows.push({material:mesh.material.name,geometry:mesh.geometry.type,p,s,bounds:mesh.geometry.boundingBox.clone().applyMatrix4(matrix)});
  }});return rows;
}
for(const regionId of ['pangyo-east','pangyo-west'])test(`${regionId}: whole-room architectural silhouettes stay in occupied wall footprints`,()=>{
  const room=buildPlazaGeometryScene({regionId,textures:false});try{
    const urban=regionId==='pangyo-east',rows=instances(room.scene);
    for(const area of OPEN_CAFE_AREAS){
      const local=rows.map(r=>({...r,x:Math.cos(area.rotation)*(r.p.x-area.x)-Math.sin(area.rotation)*(r.p.z-area.z),z:Math.sin(area.rotation)*(r.p.x-area.x)+Math.cos(area.rotation)*(r.p.z-area.z)}));
      const architecture=local.filter(r=>Math.abs(r.x)>6&&Math.abs(r.x)<6.3&&r.z>-6.06&&r.z<0&&r.bounds.max.y>2);
      assert(architecture.length>=4,`${area.id}: substantial side architecture, not only props`);
      const walls=OPEN_CAFE_BOUNDARIES.filter(w=>w.areaId===area.id);
      for(const r of architecture)assert(walls.some(w=>contains(w,r.bounds)),`${area.id}: ${r.material} stays in a boundary`);
      const wings=local.filter(r=>Math.abs(Math.abs(r.x)-5)<.001&&Math.abs(r.z+6.05)<.001&&r.bounds.max.y>(!urban&&area.id==='east-2'?2.3:3));
      assert.equal(wings.length,2,`${area.id}: rear wings frame the unchanged sign`);
      for(const r of wings)assert(walls.some(w=>contains(w,r.bounds)));
    }
    const arches=rows.filter(r=>r.geometry==='ExtrudeGeometry');assert.equal(arches.length,urban?0:13,'garden arches differ from urban rectangular panels');
    const counterGlows=rows.filter(r=>r.material==='warm shop window light'&&Math.abs(r.p.y-2.36)<.001);assert.equal(counterGlows.length,0);
    for(const r of counterGlows)assert(OPEN_CAFE_COUNTERS.some(c=>contains(c,r.bounds)));
    const deskGlows=rows.filter(r=>r.material==='warm shop window light'&&Math.abs(r.p.y-1.522)<.001);assert.equal(deskGlows.length,urban?4:2);
    for(const r of deskGlows)assert(OPEN_CAFE_TABLES.filter(t=>t.kind==='long').some(t=>contains(t,r.bounds)));
    let lights=0,triangles=0;room.scene.traverse(o=>{if(o.isLight)lights++;if(o.isInstancedMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*o.count;});
    assert.equal(lights,3,'lighting feel comes from geometry/material, not added real lights');
    assert(triangles<=(regionId==='pangyo-east'?39612:67476),'architecture costs fewer triangles than v14 props');
    assert(room.stats.staticDrawCalls<=(regionId==='pangyo-east'?63:72));assert(room.stats.staticInstances<=1500);
  }finally{room.dispose();}
});
