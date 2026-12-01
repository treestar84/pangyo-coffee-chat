/** Deterministic CPU-only comparison against the original exact-triangle query.
 * Loads the shipped assets once. Not a browser/GPU/network performance claim.
 * Run: node scripts/benchmark-cafe-visibility.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {performance} from 'node:perf_hooks';
import * as THREE from '../public/city/vendor/three.module.js';
import {TriangleBVH,pointInRing} from '../public/city/building-picker.js';
import {CafeVisibility,segmentBlocked} from '../public/city/cafe-visibility.js';
import {cafeSurfaceAnchor} from '../public/city/cafe-utils.js';
const root=new URL('../public/city/',import.meta.url),read=name=>JSON.parse(fs.readFileSync(new URL(name,root))),scene=read('assets-v3/scene.json'),index=read('assets-v3/building-pick-index.json'),data=read('cafes/cafes.json'),metadata=read('assets-v3/buildings.json');
assert.equal(data.meta.surfaceAnchorModelSHA256,scene.sourceSHA256);
const meshes=[],bvhs=new Map();let triangles=0,intersections=0;
for(const m of scene.meshes){
 if(!index[m.file])continue;
 const raw=zlib.gunzipSync(fs.readFileSync(new URL('assets-v3/'+m.file,root))),buffer=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),geometry=new THREE.BufferGeometry(),ib=new THREE.InterleavedBuffer(new Float32Array(buffer,0,m.vertexCount*8),8);
 geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(ib,3,0));geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer,m.vertexCount*32,m.indexCount),1));
 const mesh={name:m.name,geometry,visible:!['Backdrop warm gray','V2 painted window frame'].includes(m.name),userData:{collection:m.collection,sourceMetadata:m}},bytes=zlib.gunzipSync(fs.readFileSync(new URL('assets-v3/'+index[m.file],root))),bvh=new TriangleBVH(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),{geometry});
 bvh.clipPolygons=m.clipPolygons||[];const intersect=bvh.intersect;bvh.intersect=function(...args){intersections++;return intersect.apply(this,args);};meshes.push(mesh);bvhs.set(mesh,bvh);triangles+=m.indexCount/3;
}
const picker={ready:false,meshes,bvhs},anchors=data.cafes.filter(c=>c.marker).map(c=>cafeSurfaceAnchor(c,metadata));
// Frozen reference path intentionally invokes the BVH for every visible mesh.
function referenceBlocked(picker,origin,direction,min,max){
 const ray={origin,direction};for(const[mesh,bvh]of picker.bvhs){let rendered=true;for(let node=mesh;node;node=node.parent)if(node.visible===false)rendered=false;if(!rendered||mesh.userData?.prototype||mesh.userData?.category==='trees')continue;
  const clips=bvh.clipPolygons||[],accept=t=>t>=min&&!clips.some(poly=>pointInRing(origin.x+direction.x*t,origin.z+direction.z*t,poly));if(bvh.intersect(ray,mesh.geometry,max,accept))return true;
 }return false;
}
const cameras=[];for(const [p,t]of [[[6100,10300,9800],[-533,120,-12]],[[100,700,100],[0,0,0]],[[-1200,500,-800],[0,0,0]],[[2000,1800,0],[-500,20,0]]]){const c=new THREE.PerspectiveCamera(45,1440/900,.6,42000);c.position.set(...p);c.lookAt(...t);c.updateMatrixWorld(true);cameras.push(c);}
const cases=[];for(const camera of cameras){const origin={x:camera.position.x,y:camera.position.y,z:camera.position.z};for(const a of anchors){const d=new THREE.Vector3(...a).sub(camera.position),distance=d.length();d.normalize();cases.push([origin,{x:d.x,y:d.y,z:d.z},0,distance-.05]);}}
let seed=0x51a5;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);for(let i=0;i<1500;i++){const origin={x:(random()-.5)*16000,y:random()*12000,z:(random()-.5)*14000},d=new THREE.Vector3(random()-.5,random()-.5,random()-.5).normalize();cases.push([origin,{x:d.x,y:d.y,z:d.z},random()*200,100+random()*20000]);}
let referenceCalls=0,optimizedCalls=0;const t=performance.now();for(const args of cases){let n=intersections;const expected=referenceBlocked(picker,...args);referenceCalls+=intersections-n;n=intersections;assert.equal(segmentBlocked(picker,...args),expected,'broad phase changed exact triangle result');optimizedCalls+=intersections-n;}const differentialMs=performance.now()-t;
const rays=cases.slice(0,anchors.length),samples={reference:[],optimized:[]};for(let run=0;run<24;run++)for(const [name,fn]of (run%2?[['optimized',segmentBlocked],['reference',referenceBlocked]]:[['reference',referenceBlocked],['optimized',segmentBlocked]])){const start=performance.now();for(const args of rays)fn(picker,...args);if(run>=4)samples[name].push(performance.now()-start);}
const median=values=>values.toSorted((a,b)=>a-b)[Math.floor(values.length/2)];
// Real viewport candidate count, quiet drain and exact moving-camera ordering.
const camera=cameras[0],projected=anchors.filter(a=>{const q=new THREE.Vector3(...a).project(camera),x=(q.x*.5+.5)*1440,y=(-q.y*.5+.5)*900;return q.z>-1&&q.z<1&&x>24&&x<1416&&y>88&&y<830;});
const old=new CafeVisibility({picker,budgetMs:1,now:(()=>{let n=0;return()=>++n})()}),fixed=new CafeVisibility({picker,budgetMs:1,now:(()=>{let n=0;return()=>++n})()});let oldVisible=0,fixedVisible=0;
for(let frame=0;frame<60;frame++){camera.position.x+=.0001;old.begin(camera);oldVisible+=projected.filter(a=>old.isVisible(a)).length;old.flush();fixed.begin(camera);fixed.prepare(projected);fixedVisible+=projected.filter(a=>fixed.isVisible(a)).length;}
assert.equal(oldVisible,0);assert(fixedVisible>0);
const batch=new CafeVisibility({picker,budgetMs:3});batch.begin(camera);let quietFrames=0;const pending=[];do{batch.prepare(projected);pending.push(batch.pendingCount);assert(++quietFrames<100);}while(batch.pendingCount);
console.log(JSON.stringify({pass:true,meshBVHs:meshes.length,triangles,anchors:anchors.length,differential:{cases:cases.length,mismatches:0,milliseconds:differentialMs,referenceCalls,optimizedCalls},medianOverview277RaysMs:{reference:median(samples.reference),optimized:median(samples.optimized)},viewportCandidates:projected.length,movingCamera60FramesOneRayBudget:{paintBeforeFlushVisible:oldVisible,prepareBeforePaintVisible:fixedVisible},quietFramesAt3ms:quietFrames,pendingByQuietFrame:pending,limitations:'Node CPU only; actual shipped mesh/BVH assets and exact triangles. No WebGL, real-device, or network timing claim.'},null,2));
