/** DOM pins must never claim a foreground surface when their actual anchor is hidden.
 * Exact, double-sided rendered triangles, not footprint envelopes. Unknown/stale
 * results are hidden. Illustrative tree meshes have no picking BVH and are omitted.
 */
import {pointInRing} from './building-picker.js';
function visible(mesh){for(let node=mesh;node;node=node.parent)if(node.visible===false)return false;return true;}
// The same conservative bounds as TriangleBVH, checked without allocating its
// traversal arrays for each distant mesh. Bounds only reject; triangles decide.
function overlapsSegment(origin,direction,n,max){
 let low=0,high=max;
 for(let axis=0;axis<3;axis++){
  const o=axis===0?origin.x:axis===1?origin.y:origin.z,d=axis===0?direction.x:axis===1?direction.y:direction.z;
  if(Math.abs(d)<1e-14){if(o<n[axis]-1e-6||o>n[axis+3]+1e-6)return false;continue;}
  let a=(n[axis]-1e-6-o)/d,b=(n[axis+3]+1e-6-o)/d;if(a>b){const swap=a;a=b;b=swap;}low=Math.max(low,a);high=Math.min(high,b);if(high<low)return false;
 }
 return true;
}
/** Returns on the first accepted blocker; no nearest-hit identity is needed. */
export function segmentBlocked(picker,origin,direction,min,max){
 const ray={origin,direction};
 for(const[mesh,bvh]of picker.bvhs){if(!visible(mesh)||mesh.userData?.prototype||mesh.userData?.category==='trees'||(bvh.nodes&&!overlapsSegment(origin,direction,bvh.nodes,max)))continue;
  const clips=bvh.clipPolygons||[],accept=t=>t>=min&&!clips.some(poly=>pointInRing(origin.x+direction.x*t,origin.z+direction.z*t,poly));
  if(bvh.intersect(ray,mesh.geometry,max,accept))return true;
 }
 return false;
}
const keyOf=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)?a.join(','):null;
export class CafeVisibility{
 constructor({picker,budgetMs=3,epsilon=.05,now=()=>performance.now()}={}){this.picker=picker;this.budgetMs=budgetMs;this.epsilon=epsilon;this.now=now;this.cache=new Map();this.queue=[];this.cursor=0;this.pending=0;this.signature=null;this.camera=null;this.meshIds=new WeakMap();this.nextMeshId=1;}
 // Optional, not-yet-loaded geometry cannot hide a rendered pin. Conversely,
 // a loaded visible mesh without its BVH must suppress claims of visibility.
 get renderedMeshes(){return Array.isArray(this.picker?.meshes)?this.picker.meshes.filter(m=>m.userData?.sourceMetadata&&visible(m)&&!m.userData.prototype&&!m.userData.sourceMetadata.prototype&&m.userData.category!=='trees'&&String(m.userData.collection)!=='08'):null;}
 renderedReady(rendered){return rendered===null?!!this.picker?.ready:rendered.length>0&&rendered.every(m=>this.picker.bvhs?.has(m));}
 get ready(){return this.renderedReady(this.renderedMeshes);}
 meshIdentity(mesh){if(!this.meshIds.has(mesh))this.meshIds.set(mesh,this.nextMeshId++);return this.meshIds.get(mesh);}
 setPicker(picker){if(this.picker!==picker){this.picker=picker;this.invalidate();}}
 invalidate(){this.signature=null;this.cache.clear();this.queue=[];this.cursor=0;this.pending=0;}
 begin(camera){camera.updateMatrixWorld?.();const rendered=this.renderedMeshes,e=camera.matrixWorld.elements,signature=[...e,camera.near,camera.far,this.renderedReady(rendered)?1:0,this.picker?.bvhs?.size||0,...(rendered||[]).map(m=>this.meshIdentity(m)),...(this.picker?.bvhs?[...this.picker.bvhs.keys()].map(m=>visible(m)?1:0):[])].join(',');this.camera=camera;if(signature!==this.signature){this.invalidate();this.signature=signature;return true;}return false;}
 status(anchor){const key=keyOf(anchor);return key?this.cache.get(key)?.status||'pending':'invalid';}
 isVisible(anchor){const key=keyOf(anchor);if(!key)return false;let entry=this.cache.get(key);if(!entry){entry={anchor:[...anchor],status:'pending'};this.cache.set(key,entry);this.queue.push(entry);this.pending++;}return entry.status==='clear';}
 /** Queue the projected candidates and finish bounded current-camera work before
  * the DOM visibility filter. Painting first would discard these results at the
  * next camera change and keep all pins hidden throughout camera damping. */
 prepare(anchors){
  const candidates=new Map();for(const anchor of anchors){const key=keyOf(anchor);if(key&&!candidates.has(key))candidates.set(key,anchor);}
  // Drop pending work no longer projected or filtered in. It must not delay a
  // newly visible candidate or keep hidden overlays requesting idle frames.
  for(const[key,entry]of this.cache)if(entry.status==='pending'&&!candidates.has(key))this.cache.delete(key);
  this.queue=[];this.cursor=0;this.pending=0;
  for(const[key,anchor]of candidates){let entry=this.cache.get(key);if(!entry){entry={anchor:[...anchor],status:'pending'};this.cache.set(key,entry);}if(entry.status==='pending'){this.queue.push(entry);this.pending++;}}
  return this.flush();
 }
 /** Synchronous test for selected-pin priority or testing proposed focus cameras. */
 test(anchor,camera=this.camera){if(!keyOf(anchor)||!camera||!this.ready)return'pending';camera.updateMatrixWorld?.();return this.testPrepared(anchor,camera);}
 // Internal synchronous batch path. Readiness and the matrix are checked once by
 // flush(), not once per anchor. No result or readiness is reused across frames.
 testPrepared(anchor,camera){const e=camera.matrixWorld.elements,origin={x:e[12],y:e[13],z:e[14]},dx=anchor[0]-origin.x,dy=anchor[1]-origin.y,dz=anchor[2]-origin.z,distance=Math.hypot(dx,dy,dz);if(!distance)return'outside';const direction={x:dx/distance,y:dy/distance,z:dz/distance},forward=-(direction.x*e[8]+direction.y*e[9]+direction.z*e[10]);if(forward<=0)return'outside';const depth=distance*forward;if(depth<camera.near||depth>camera.far)return'outside';const min=Math.max(0,camera.near/forward),max=Math.min(distance-this.epsilon,camera.far/forward);return max>min&&segmentBlocked(this.picker,origin,direction,min,max)?'occluded':'clear';}
 prioritize(anchor){const key=keyOf(anchor);if(!key)return'invalid';let entry=this.cache.get(key);if(entry&&entry.status!=='pending')return entry.status;const status=this.test(anchor);if(!entry){this.isVisible(anchor);entry=this.cache.get(key);}if(status!=='pending')this.pending--;entry.status=status;return status;}
 /** Call before painting, then continue on quiet frames until pendingCount is
  * zero. Budget is soft: one ray is atomic and may exceed it on slow devices. */
 flush(){if(!this.camera||!this.pending||!this.ready)return false;this.camera.updateMatrixWorld?.();const start=this.now();let changed=false;while(this.cursor<this.queue.length){const entry=this.queue[this.cursor++];if(entry.status!=='pending')continue;entry.status=this.testPrepared(entry.anchor,this.camera);this.pending--;changed=true;if(this.now()-start>=this.budgetMs)break;}if(this.cursor===this.queue.length){this.queue=[];this.cursor=0;}return changed;}
 get pendingCount(){return this.pending;}
}
