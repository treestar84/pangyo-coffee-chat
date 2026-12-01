/** Exact pre-polish per-input budgets, not a relaxed global triangle ceiling. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as THREE from '../../public/city/vendor/three.module.js';
import { createAvatarSystem, AVATAR_PRESET_IDS } from '../../public/city/interior/avatar.js';
const baseline=JSON.parse(fs.readFileSync(new URL('./fixtures/avatar-v38-baseline-budget.json',import.meta.url)));
test('polish does not exceed exact baseline geometry, batches, allocation, materials or textures in any preset/action/quality',()=>{
  const cam=new THREE.PerspectiveCamera(65,1.6,.1,150);cam.position.set(0,16,23);cam.lookAt(0,0,0);cam.updateMatrixWorld();
  for(const [key,[triangles,drawCalls,instances]] of Object.entries(baseline.scenarios))for(const reducedMotion of [false,true]){
    const [preset,quality,action]=key.split('/'),s=createAvatarSystem(new THREE.Scene(),quality==='forced-low'?{detailedLimit:0}:{});
    const guests=preset==='mixed200'?Array.from({length:200},(_,i)=>({id:String(i),x:(i%20-10)*.55,z:(Math.floor(i/20)-5)*.5,avatar:{preset:AVATAR_PRESET_IDS[i%7]},action,moving:i%2===0,seed:i})):[{id:'a',x:0,z:0,avatar:{preset},action,seed:0}];
    s.update(guests,cam,0,reducedMotion,quality==='forced-low'?'low':quality);s.update(guests,cam,.8,reducedMotion,quality==='forced-low'?'low':quality);
    const meshes=s.group.children,gs=[...new Set(meshes.map(m=>m.geometry))],ms=[...new Set(meshes.map(m=>m.material))];
    assert(meshes.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3*m.count,0)<=triangles,key+' triangles');
    assert(meshes.filter(m=>m.visible&&m.count>0).length<=drawCalls,key+' draws');assert(meshes.reduce((n,m)=>n+m.count,0)<=instances,key+' instances');
    assert(gs.reduce((n,g)=>n+Object.values(g.attributes).reduce((a,v)=>a+v.array.byteLength,0)+(g.index?.array.byteLength??0),0)<=baseline.geometryBufferBytes,key+' geometry bytes');
    assert(meshes.reduce((n,m)=>n+m.instanceMatrix.array.byteLength+(m.instanceColor?.array.byteLength??0),0)<=baseline.instanceAllocatedBytes,key+' instance bytes');
    assert(meshes.reduce((n,m)=>n+m.instanceMatrix.count,0)<=baseline.instanceCapacity);assert(ms.length<=baseline.materials);assert.equal(ms.flatMap(m=>Object.values(m).filter(v=>v?.isTexture)).length,baseline.textures);assert.equal(s.stats().poolOverflows,0);s.dispose();
  }
});
test('avatar source download stays at or below pre-polish size without new texture assets',()=>{
  const files=['avatar.js','avatar-presets.js'].map(n=>fs.readFileSync(new URL('../../public/city/interior/'+n,import.meta.url)));
  assert(files.reduce((n,b)=>n+gzipSync(b,{level:9}).length,0)<=baseline.sourceGzipBytes,'gzipped source grew');
  assert(files.reduce((n,b)=>n+b.length,0)<=baseline.sourceRawBytes,'raw source grew');
});
