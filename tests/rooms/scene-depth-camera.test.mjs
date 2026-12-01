import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../public/city/vendor/three.module.js';
import {buildPlazaGeometryScene,buildRoomGeometryScene} from '../../public/city/interior/scene.js';
import {audit,boxes} from './scene-depth-audit.mjs';
for(const regionId of ['pangyo-east','pangyo-west'])test(`${regionId}: transformed floor and tree geometry has no near/coplanar finish conflicts`,()=>{
 const room=buildPlazaGeometryScene({textures:false,regionId}),a=audit(room.scene);
 assert.equal(a.floorNearDepthPairs,0,JSON.stringify(a.floorConflicts));assert.equal(a.treeCoplanarFacePairs,0);
 // Include cylinders and all floor finishes below 9 cm; do not hide failures by moving them outside the audit band.
 const finishes=boxes(room.scene).filter(b=>b.max.y-b.min.y<.002&&b.min.y>0&&b.min.y<.1);
 assert(finishes.length>50);assert(finishes.every(b=>b.max.y<.062));
 assert.equal(room.stats.seatCount,68);assert.equal(room.stats.openCafeCount,4);assert.equal(room.stats.tableCount,18);assert(room.stats.staticDrawCalls<75);assert(room.stats.staticInstances<1900);
 room.scene.traverse(o=>{if(o.isInstancedMesh){assert(o.boundingSphere);assert(Number.isFinite(o.boundingSphere.radius));if(o.name.startsWith('tree '))assert(!o.material.transparent);}});
 assert.equal(room.camera.near,1);assert.equal(room.camera.far,240);room.dispose();
});
test('allowed zoom, pitch and aspect extremes retain self and ground in the camera frustum',()=>{
 for(const plaza of [true,false]){const room=plaza?buildPlazaGeometryScene({textures:false}):buildRoomGeometryScene({textures:false,study:true});const camera=room.camera;
 for(const distance of [10,plaza?24:20,plaza?60:30,plaza?105:42])for(const pitch of [.3,.82,1.18])for(const aspect of [.55,1.6])for(const yaw of [-1.15,.18,1.2]){
  const d=distance*(aspect<.8?1.25:1),target=new THREE.Vector3(0,.7,17);camera.aspect=aspect;camera.updateProjectionMatrix();camera.position.set(Math.sin(yaw)*Math.cos(pitch)*d,target.y+Math.sin(pitch)*d,target.z+Math.cos(yaw)*Math.cos(pitch)*d);camera.lookAt(target);camera.updateMatrixWorld();
  for(const y of [0,.0615,.7,2.4]){const p=new THREE.Vector3(0,y,17).project(camera);assert(p.z>-1&&p.z<1&&Math.abs(p.x)<1&&Math.abs(p.y)<1,JSON.stringify({plaza,distance,pitch,aspect,y,p}));}
 }room.dispose();}
});
test('study terrazzo keeps 1700 deterministic chips without any overlapping color footprints',()=>{
 const a=buildRoomGeometryScene({textures:false,study:true}),b=buildRoomGeometryScene({textures:false,study:true}),chips=[],m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
 for(const mesh of a.scene.children.filter(o=>o.isInstancedMesh&&o.name.startsWith('terrazzo '))){const repeat=b.scene.children.find(o=>o.name===mesh.name);assert.deepEqual(mesh.instanceMatrix.array,repeat.instanceMatrix.array);for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,m);m.decompose(p,q,s);chips.push({x:p.x,z:p.z,r:Math.hypot(s.x,s.z)/2});}}
 assert.equal(chips.length,1700);chips.sort((a,b)=>a.x-b.x);
 for(let i=0;i<chips.length;i++)for(let j=i+1;j<chips.length&&chips[j].x-chips[i].x<.13;j++)assert(Math.hypot(chips[i].x-chips[j].x,chips[i].z-chips[j].z)>chips[i].r+chips[j].r);
 assert.equal(a.stats.staticDrawCalls,51);assert.equal(a.stats.staticInstances,2228);a.dispose();b.dispose();
});
