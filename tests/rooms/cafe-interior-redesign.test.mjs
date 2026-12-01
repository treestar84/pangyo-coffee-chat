import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../public/city/vendor/three.module.js';
import {buildPlazaGeometryScene} from '../../public/city/interior/scene.js';
import {getRegionalCafeConcept} from '../../public/city/interior/regional-cafe-concepts.js';
import {OPEN_CAFE_AREAS} from '../../public/city/interior/world.js';

function instances(room){
  const rows=[],m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  room.scene.traverse(o=>{if(!o.isInstancedMesh)return;for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.decompose(p,q,s);rows.push({material:o.material.name,p:p.clone(),s:s.clone(),q:q.clone()});}});
  return rows;
}
for(const regionId of ['pangyo-east','pangyo-west'])test(`${regionId}: large-scale cafe interiors are distinct and bounded`,()=>{
  const urban=regionId==='pangyo-east';const room=buildPlazaGeometryScene({textures:false,regionId});
  try{
    const rows=instances(room),near=(a,b)=>Math.abs(a-b)<.001;
    const localRows=id=>{const area=OPEN_CAFE_AREAS.find(a=>a.id===id);return rows.map(r=>({...r,x:Math.cos(area.rotation)*(r.p.x-area.x)-Math.sin(area.rotation)*(r.p.z-area.z),z:Math.sin(area.rotation)*(r.p.x-area.x)+Math.cos(area.rotation)*(r.p.z-area.z)})).filter(r=>Math.abs(r.x)<6.1&&r.z>-6&&r.z<5.4);};
    const floors=id=>localRows(id).filter(r=>r.p.y>=.035&&r.p.y<=.062&&r.s.y<=.013);
    const modern=floors('west-1'),dabang=floors('west-2'),study=floors('east-1'),simple=floors('east-2');
    for(const area of OPEN_CAFE_AREAS){const tiles=floors(area.id),base=tiles.find(r=>near(r.s.x,12.05));assert(base);assert(base.p.y-base.s.y/2>.046,'cafe base covers plaza crosswalk');for(const tile of tiles){assert(tile.p.y+tile.s.y/2<=.0616,'flush inlay stack stays low');if(tile!==base)assert(tile.p.y-tile.s.y/2>base.p.y+base.s.y/2,'pattern is above base, not hidden');}}
    assert.equal(modern.filter(r=>r.material==='cafe warm ivory stone'&&near(r.s.x,3.5)).length,urban?2:0,'station stone bands versus garden timber');
    assert.equal(dabang.filter(r=>r.material===(urban?'cafe walnut timber':'cafe sand plaster')&&near(r.s.x,1.3)).length,urban?36:0,'only music diner uses checkerboard');
    assert.equal(study.filter(r=>r.material===(urban?'cafe graphite steel':'cafe library green')&&near(r.s.x,4.5)).length,2,'two desk-zone rugs');
    assert.equal(study.filter(r=>near(r.s.x,.82)).length,14,'plank floor');
    assert.equal(simple.filter(r=>r.material===(urban?'cafe warm ivory stone':'garden ground cover')&&near(r.s.x,10.9)).length,1,'single restrained inset floor');
    assert.equal(localRows('west-2').filter(r=>r.material==='cafe burgundy upholstery'&&near(r.s.y,.74)).length,urban?16:0,'music diner upholstered backs');
    assert.equal(localRows('east-1').filter(r=>r.material==='cafe library green'&&near(r.s.y,.55)&&near(r.s.x,.58)).length,16,'narrow study chair backs');
    assert.equal(localRows('east-2').filter(r=>near(r.s.y,urban?.35:.37)&&near(r.s.x,.73)).length,12,'gallery slab versus courtyard block backs');
    const signs=rows.filter(r=>r.material.startsWith('open cafe directory '));assert.equal(signs.length,4);
    for(const r of signs){assert(near(r.p.y,3.3));assert(near(r.s.x,7.2));assert(near(r.s.y,2.7));assert(near(r.s.z,.025));}
    for(const area of OPEN_CAFE_AREAS){const hit=room.interactables.find(h=>h.userData.areaId===area.id);assert.equal(hit.userData.label,getRegionalCafeConcept(regionId,area.id).name);assert(near(hit.rotation.y,area.rotation));}
    let triangles=0,lights=0;room.scene.traverse(o=>{if(o.isLight)lights++;if(o.isInstancedMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*o.count;});
    assert.equal(lights,3);assert(triangles<=(regionId==='pangyo-east'?42000:70000));
    assert(room.stats.staticDrawCalls<=(regionId==='pangyo-east'?63:72));
    assert(room.stats.staticInstances<=1500);assert.equal(room.stats.seatCount,68);
  }finally{room.dispose();}
});
