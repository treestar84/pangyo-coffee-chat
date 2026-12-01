import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from '../../public/city/vendor/three.module.js';
import { AVATAR_PRESETS, AVATAR_PRESET_IDS, getAvatarPreset, normalizeAvatar, getAvatarRig, createAvatarSystem, sampleAvatarPose, AVATAR_ACTIONS } from '../../public/city/interior/avatar.js';
const camera=()=>{const c=new THREE.PerspectiveCamera(65,1.6,.1,150);c.position.set(0,16,23);c.lookAt(0,0,0);c.updateMatrixWorld();return c;};
const finite=value=>{if(typeof value==='number')assert(Number.isFinite(value));else if(value&&typeof value==='object')Object.values(value).forEach(finite);};
const matrixHash=system=>createHash('sha256').update(system.group.children.map(m=>Array.from(m.instanceMatrix.array.slice(0,m.count*16)).map(n=>n.toFixed(5)).join(',')).join('|')).digest('hex');
function extrema(system){let min=Infinity,max=-Infinity;const v=new THREE.Vector3(),m=new THREE.Matrix4();for(const mesh of system.group.children)for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,m);const p=mesh.geometry.attributes.position;for(let j=0;j<p.count;j++){v.fromBufferAttribute(p,j).applyMatrix4(m);min=Math.min(min,v.y);max=Math.max(max,v.y);}}return{min,max};}

test('seven pure catalog choices and exact canonical wire normalization preserve legacy shape',()=>{
  assert.deepEqual(AVATAR_PRESET_IDS,['bold-city','twin-beat','school-day','power-fit','tech-worker','campus-professor','classic-gentleman']);assert.equal(AVATAR_PRESETS.length,7);assert(Object.isFrozen(AVATAR_PRESETS));
  for(const id of AVATAR_PRESET_IDS){assert.equal(getAvatarPreset(id).id,id);assert.deepEqual(normalizeAvatar({preset:id,color:'coral',skin:'ignored',height:99}),{preset:id});assert.deepEqual(normalizeAvatar(normalizeAvatar({preset:id})),{preset:id});assert(Object.isFrozen(getAvatarRig({preset:id})));}
  for(const value of [null,{},'bold-city',{preset:'__proto__'},{preset:'bad'},[]])assert.deepEqual(normalizeAvatar(value),{color:'mint',hair:'short',accessory:'none'});
  assert.deepEqual(normalizeAvatar({color:'violet',hair:'bob',accessory:'headphones'}),{color:'violet',hair:'bob',accessory:'headphones'});
});

test('seven silhouettes are geometry-distinct in both LODs, not merely recolored',()=>{
  for(const limit of [0,7]){const hashes=[];for(const preset of AVATAR_PRESET_IDS){const system=createAvatarSystem(new THREE.Scene(),{detailedLimit:limit});system.update([{id:'a',x:0,z:0,avatar:{preset},action:'idle'}],camera(),0,true);hashes.push(matrixHash(system));assert.equal(system.stats().poolOverflows,0);system.dispose();}assert.equal(new Set(hashes).size,7);}
  const rigs=AVATAR_PRESET_IDS.map(id=>getAvatarRig({preset:id}));assert.equal(new Set(rigs.map(r=>JSON.stringify([r.head,r.torso,r.shoulder,r.hip]))).size,7);
});

test('every character retains seat contact, planted soles, action/cup anchors, label clearance and reduced motion',()=>{
  for(const preset of AVATAR_PRESET_IDS)for(const action of AVATAR_ACTIONS){
    const avatar={preset},person={id:'a',x:0,z:0,avatar,action},pose=sampleAvatarPose(person,.8);finite(pose);assert.equal(pose.cup[0],pose.hands[1][0]-.105);assert.equal(pose.cup[1],pose.hands[1][1]+.045);assert.equal(pose.cup[2],pose.hands[1][2]);
    assert.deepEqual(sampleAvatarPose(person,.3,true),sampleAvatarPose(person,3.8,true),`${preset}/${action} reduced-motion pose`);
    if(action==='sit'){assert.equal(pose.hips[0][1],.65);assert.equal(pose.hips[1][1],.65);for(const foot of pose.feet)assert.equal(foot[1],.12);}
    const system=createAvatarSystem(new THREE.Scene());const rendered=system.update([person],camera(),0);system.update([person],camera(),.8);const bounds=extrema(system);
    assert(bounds.min>=-.001,`${preset}/${action} never extends beneath floor (${bounds.min})`);
    if(action!=='jump')assert(bounds.min<.035,`${preset}/${action} soles stay on ground (${bounds.min})`);
    assert(rendered[0].labelHeight>=sampleAvatarPose(person,0).head[1]+getAvatarRig(avatar).head[1]+.1);assert.equal(person.labelHeight,undefined);assert.equal(system.stats().poolOverflows,0);system.dispose();
  }
});

test('200 mixed guests x all actions x qualities stay within measured instancing and triangle budgets',()=>{
  for(const action of AVATAR_ACTIONS)for(const quality of ['low','medium','high'])for(const reducedMotion of [false,true]){
    const system=createAvatarSystem(new THREE.Scene()),guests=Array.from({length:200},(_,i)=>({id:String(i),x:(i%20-10)*.55,z:(Math.floor(i/20)-5)*.5,avatar:{preset:AVATAR_PRESET_IDS[i%7]},action,moving:i%2===0}));
    system.update(guests,camera(),0,reducedMotion,quality);system.update(guests,camera(),.8,reducedMotion,quality);const stats=system.stats();assert.equal(stats.visible,200);assert.equal(stats.drawCalls,6);assert.equal(stats.poolOverflows,0);assert(stats.detailed<=({low:8,medium:20,high:32}[quality]));
    let triangles=0;for(const mesh of system.group.children){assert(mesh.count<=mesh.instanceMatrix.count);triangles+=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3*mesh.count;finite(Array.from(mesh.instanceMatrix.array.slice(0,mesh.count*16)));}assert(triangles<750000,`${quality} triangle budget: ${triangles}`);system.dispose();
  }
});

test('high-top uppers and sneaker accents follow seated foot anchors rather than old standing positions',()=>{
  for(const preset of ['bold-city','power-fit']){
    const system=createAvatarSystem(new THREE.Scene()),person={id:'shoe-check',x:0,z:0,action:'sit',avatar:{preset}};system.update([person],camera(),0,true);
    const mesh=system.group.children[0],matrix=new THREE.Matrix4(),scale=new THREE.Vector3(),pos=new THREE.Vector3(),rot=new THREE.Quaternion();let checked=0;
    for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,matrix);matrix.decompose(pos,rot,scale);const expected=preset==='bold-city'?[.125,.07,.12]:[.1,.03,.018];if(expected.every((v,j)=>Math.abs(scale.getComponent(j)-v)<1e-6)){assert(Math.abs(pos.z-(.38+(preset==='bold-city'?.012:.23)))<1e-6);checked++;}}
    assert.equal(checked,2);system.dispose();
  }
});
