import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../public/city/vendor/three.module.js';
import { ACTION_DURATIONS, AVATAR_ACTIONS, createAvatarSystem, motionEase, sampleAvatarPose } from '../../public/city/interior/avatar.js';
import { ACTIONS, pose as validatePose, POLL_AFTER } from '../../lib/rooms/core.mjs';

const finiteTree=value=>{if(typeof value==='number')assert(Number.isFinite(value));else if(value&&typeof value==='object')for(const child of Object.values(value))finiteTree(child);};
const camera=()=>{const c=new THREE.PerspectiveCamera(65,1.6,.1,150);c.position.set(0,16,23);c.lookAt(0,0,0);c.updateMatrixWorld();return c;};

test('server and scene share the bounded action allowlist without expanding pose fields',()=>{
  assert.deepEqual([...ACTIONS].sort(),[...AVATAR_ACTIONS].sort());
  for(const action of ACTIONS.filter(a=>a!=='sit'))assert.equal(validatePose({x:0,z:17,rotation:0,action,zoneId:'plaza',zoneEpoch:0},'pangyo-west').action,action);
  for(const action of ['fly','teleport','<script>',null,{},'JUMP'])assert.throws(()=>validatePose({x:0,z:17,rotation:0,action,zoneId:'plaza',zoneEpoch:0},'pangyo-west'));
  assert.throws(()=>validatePose({x:0,y:12,z:17,rotation:0,action:'jump',zoneId:'plaza',zoneEpoch:0},'pangyo-west'));
  for(const duration of Object.values(ACTION_DURATIONS))assert(duration>POLL_AFTER+850,'short actions must not disappear inside a normal poll and presence-throttle interval');
});

test('all poses are deterministic and finite, with coherent hand/cup anchors and stationary reduced motion',()=>{
  for(const action of AVATAR_ACTIONS)for(const t of [0,.1,.5,.9,1.2,2.5,4,8]){
    const p={action,moving:false,seed:11};const pose=sampleAvatarPose(p,t);finiteTree(pose);assert.deepEqual(pose,sampleAvatarPose(p,t));
    assert.equal(pose.cup[0],pose.hands[1][0]-.105);assert.equal(pose.cup[1],pose.hands[1][1]+.045);assert.equal(pose.cup[2],pose.hands[1][2]);
    assert.deepEqual(sampleAvatarPose(p,1,true),sampleAvatarPose(p,5,true),action+' has no repetitive reduced-motion animation');
  }
  const sit=sampleAvatarPose({action:'sit'},1);for(let i=0;i<2;i++){assert(sit.knees[i][2]>.25);assert(sit.feet[i][1]<sit.knees[i][1]);assert(sit.hips[i][1]>.6&&sit.hips[i][1]<.7);}
  const nod=sampleAvatarPose({action:'nod'},1),idle=sampleAvatarPose({action:'idle'},1);assert.notEqual(nod.headPitch,idle.headPitch);
  const clap=sampleAvatarPose({action:'clap'},0);assert(Math.abs(clap.hands[0][0]-clap.hands[1][0])<.1);
});

test('jump anticipation, air, landing and reduced motion never modify horizontal world position',()=>{
  const offsets=Array.from({length:401},(_,i)=>sampleAvatarPose({action:'jump'},i/100).jumpOffset);
  assert.equal(offsets[0],0);assert(Math.min(...offsets)>=0);assert(Math.max(...offsets)<=.481);assert(Math.max(...offsets)>.47);assert.equal(offsets[200],0);assert.equal(offsets[400],0);
  assert.equal(sampleAvatarPose({action:'jump'},.7,true).jumpOffset,0);
  const scene=new THREE.Scene(),system=createAvatarSystem(scene),c=camera(),person={id:'me',x:1,z:2,rotation:0,action:'jump'};
  system.update([person],c,0);system.update([person],c,.66);assert.deepEqual(person,{id:'me',x:1,z:2,rotation:0,action:'jump'});system.dispose();
});

test('motion damping is monotonic and equivalent for equal subdivided timesteps',()=>{
  const half=motionEase(motionEase(0,1,.016),1,.016),whole=motionEase(0,1,.032);assert(Math.abs(half-whole)<1e-12);
  let amount=0;for(let i=0;i<80;i++){const next=motionEase(amount,1,.016);assert(next>=amount&&next<=1);amount=next;}assert(amount>.99);
  const decay=motionEase(amount,0,.016);assert(decay<amount&&decay>0);assert.equal(motionEase(.4,1,0),.4);
});

test('200 guest LOD, instance budgets, independent motion state and disposal remain bounded',()=>{
  const scene=new THREE.Scene(),system=createAvatarSystem(scene,{capacity:999,detailedLimit:999}),c=camera();
  const guests=Array.from({length:350},(_,i)=>({id:String(i),x:(i%20-10)*.7,z:(Math.floor(i/20)-5)*.5,avatar:{hair:'curly',accessory:'headphones'},action:AVATAR_ACTIONS[i%AVATAR_ACTIONS.length],moving:i%2===0}));
  for(const quality of ['high','medium','low']){system.update(guests,c,0,false,quality);for(let i=1;i<5;i++)system.update(guests,c,i/60,false,quality);const stats=system.stats();assert.equal(stats.capacity,200);assert(stats.motionStates<=200);assert(stats.detailed<=({high:32,medium:20,low:8}[quality]));assert.equal(stats.drawCalls,6);for(const mesh of system.group.children){assert(mesh.count<=mesh.instanceMatrix.count);for(const number of mesh.instanceMatrix.array)assert(Number.isFinite(number));}}
  const meshes=[...system.group.children],geometries=new Set(meshes.map(m=>m.geometry));let disposedGeometry=0,disposedMeshes=0;for(const g of geometries)g.addEventListener('dispose',()=>disposedGeometry++);for(const m of meshes)m.addEventListener('dispose',()=>disposedMeshes++);
  system.update([],c,10);assert.equal(system.stats().motionStates,0);assert(meshes.every(m=>m.count===0));system.dispose();system.dispose();assert.equal(disposedGeometry,geometries.size);assert.equal(disposedMeshes,meshes.length);assert.equal(scene.children.length,0);
});

test('replaying identical animation frames produces identical instanced matrices',()=>{
  const c=camera(),systems=[createAvatarSystem(new THREE.Scene()),createAvatarSystem(new THREE.Scene())];
  try{for(let frame=0;frame<120;frame++)for(const system of systems)system.update([{id:'a',x:0,z:0,action:frame<30?'idle':frame<65?'wave':'coffee',moving:frame<30,avatar:{color:'coral',hair:'bob'}}],c,frame/60);for(let i=0;i<systems[0].group.children.length;i++)assert.deepEqual(systems[0].group.children[i].instanceMatrix.array,systems[1].group.children[i].instanceMatrix.array);}finally{systems.forEach(s=>s.dispose());}
});

test('rendered label anchors track actual jumping and seated head height without mutating network poses',()=>{
  const system=createAvatarSystem(new THREE.Scene()),c=camera(),p={id:'a',x:0,z:0,action:'jump'};
  try{const grounded=system.update([p],c,0)[0];const airborne=system.update([p],c,.66)[0];assert(airborne.labelHeight-grounded.labelHeight>.47);assert.equal(p.labelHeight,undefined);assert(Math.abs(system.update([p],c,2)[0].labelHeight-grounded.labelHeight)<.008,'only idle breathing remains after landing');system.update([{...p,action:'sit'}],c,2.01);let seated;for(let i=1;i<=60;i++)seated=system.update([{...p,action:'sit'}],c,2.01+i/60)[0];assert(seated.labelHeight<grounded.labelHeight-.1);}finally{system.dispose();}
});

test('refined preset head transforms never leak into legacy guests in a mixed batch',()=>{
  const c=camera(),alone=createAvatarSystem(new THREE.Scene()),mixed=createAvatarSystem(new THREE.Scene());
  const legacy={id:'legacy',x:0,z:0,avatar:{hair:'curly',accessory:'headphones'},action:'wave',seed:3};
  try{
    alone.update([legacy],c,1,true);
    mixed.update([{id:'preset',x:0,z:0,isSelf:true,avatar:{preset:'twin-beat'},action:'idle'},legacy],c,1,true);
    for(let i=0;i<alone.group.children.length;i++){
      const a=alone.group.children[i],b=mixed.group.children[i];
      assert.deepEqual(b.instanceMatrix.array.slice((b.count-a.count)*16,b.count*16),a.instanceMatrix.array.slice(0,a.count*16));
      if(a.count)assert.deepEqual(b.instanceColor.array.slice((b.count-a.count)*3,b.count*3),a.instanceColor.array.slice(0,a.count*3));
    }
  }finally{alone.dispose();mixed.dispose();}
});
