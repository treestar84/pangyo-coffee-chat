import {getRegionalCafeConcept} from '../../public/city/interior/regional-cafe-concepts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from '../../public/city/vendor/three.module.js';
import * as world from '../../public/city/interior/world.js';
import {buildPlazaGeometryScene} from '../../public/city/interior/scene.js';

test('four visual concepts retain the canonical seating contracts from 1ba21a1',()=>{
  assert.deepEqual(Object.values(world.CAFE_CONCEPTS).map(c=>c.theme),['modern','dabang','study','simple']);
  // Only human-facing labels may change. Every ID, position, rotation, dimension,
  // capacity, collision box and north study entrance remains byte-for-byte stable.
  const hashes={
    OPEN_CAFE_AREAS:'bd5f584e6a779d0f24bd9a0ca2df9d9225ca64d17b4a7f1c1a7adf2099e2755e',
    OPEN_CAFE_TABLES:'312977442de1924ebb99a58d0059bf0cb1f1669e7a864201ba542492862e4d12',
    OPEN_CAFE_SEATS:'a26af1693abb42e359097950f43308d22bbcc4af739cd47261dc634cb9d980e4',
    OPEN_CAFE_BOUNDARIES:'288c35b0bbadc691666b459707c00fe2438c4b66e5947ae8970c5607698a0340',
    PLAZA_COLLIDERS:'b9a171901f5258151774f7cf9dcab735d81a7d0411d937ebee3d747d4f34d067',
    STUDY_PORTAL:'f6ed1522c4a41685ac298747d8eb48693e6586c9b76e363d8b9a420bde14cd17',
  };
  for(const [key,hash]of Object.entries(hashes))assert.equal(createHash('sha256').update(JSON.stringify(world[key],(k,v)=>k==='label'?undefined:v)).digest('hex'),hash,key);
});

for(const regionId of ['pangyo-east','pangyo-west'])test(`${regionId} distinguishes all four tabletops within bounded architectural redesign budgets`,()=>{
  const room=buildPlazaGeometryScene({textures:false,regionId});
  try{
    const urban=regionId==='pangyo-east';
    assert.equal(room.theme,urban?'urban-station':'garden-neighborhood');
    // Six shared finish materials and four differentiated wall treatments replace
    // generic interiors. Bound calls explicitly; triangle limits live in redesign QA.
    assert(room.stats.staticDrawCalls<=(urban?63:72));
    assert(room.stats.staticInstances<=(urban?1289:1479));
    assert.equal(room.stats.seatCount,68);assert.equal(room.stats.tableCount,18);
    assert.equal(room.stats.openCafeCount,4);assert.equal(room.stats.studyBuildingCount,1);
    const lights=[];room.scene.traverse(o=>{if(o.isLight)lights.push(o)});assert.equal(lights.length,3);
    const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();
    const surfaces=new Map();
    room.scene.traverse(o=>{if(!o.isInstancedMesh)return;
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,matrix);matrix.decompose(position,rotation,scale);
        if(Math.abs(position.y-.93)>.0001||Math.abs(scale.y-.14)>.0001)continue;
        const table=world.OPEN_CAFE_TABLES.find(t=>Math.hypot(t.x-position.x,t.z-position.z)<.0001);
        if(table)surfaces.set(table.id,o.material.name);
      }
    });
    const expected={
      'west-1':urban?'cafe warm ivory stone':'oak storefront timber','west-2':urban?'cafe walnut timber':'terracotta planter',
      'east-1':urban?'cafe graphite steel':'oak storefront timber','east-2':urban?'cafe warm ivory stone':'plaza limestone',
    };
    assert.equal(surfaces.size,18);
    for(const table of world.OPEN_CAFE_TABLES)assert.equal(surfaces.get(table.id),expected[table.areaId],table.id);
    for(const area of world.OPEN_CAFE_AREAS){const hit=room.interactables.find(o=>o.userData.areaId===area.id);assert.equal(hit.userData.label,getRegionalCafeConcept(regionId,area.id).name);}
  }finally{room.dispose();}
});
