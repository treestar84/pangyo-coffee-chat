import assert from 'node:assert/strict';
import * as T from '../public/city/vendor/three.module.js';
import {TriangleBVH,pointInRing} from '../public/city/building-picker.js';
import {CafeVisibility,segmentBlocked} from '../public/city/cafe-visibility.js';
const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute([-10,-10,-5,10,-10,-5,0,10,-5],3));geometry.setIndex([0,1,2]);
const buffer=new ArrayBuffer(44);new Uint32Array(buffer,0,2).set([1,1]);new Float32Array(buffer,8,8).set([-10,-10,-5,10,10,-5,-1,1]);new Uint32Array(buffer,40,1)[0]=0;
const bvh=new TriangleBVH(buffer,{geometry}),mesh={geometry,visible:true,userData:{}},picker={ready:true,bvhs:new Map([[mesh,bvh]])},view=new CafeVisibility({picker}),camera=new T.PerspectiveCamera(45,1,1,100);view.begin(camera);
assert.equal(view.test([0,0,-10]),'occluded');assert.equal(view.test([0,0,-5]),'clear');assert.equal(view.test([0,0,10]),'outside');
assert.equal(view.isVisible([0,0,-5]),false);assert.equal(view.isVisible([0,0,-5]),false);assert.equal(view.pendingCount,1);assert(view.flush());assert(view.isVisible([0,0,-5]));assert.equal(view.pendingCount,0);
camera.position.x+=.001;assert(view.begin(camera));assert.equal(view.isVisible([0,0,-5]),false);camera.position.x=0;camera.near=6;view.begin(camera);assert.equal(view.test([0,0,-10]),'clear');assert.equal(view.test([0,0,-5]),'outside');
camera.near=1;camera.far=8;view.begin(camera);assert.equal(view.test([0,0,-10]),'outside');camera.far=100;view.begin(camera);
bvh.clipPolygons=[[[-1,-6],[1,-6],[1,-4],[-1,-4]]];assert.equal(view.test([0,0,-10]),'clear');bvh.clipPolygons=[];
mesh.visible=false;assert(view.begin(camera));assert.equal(view.test([0,0,-10]),'clear');mesh.visible=true;mesh.parent={visible:false};assert.equal(view.test([0,0,-10]),'clear');delete mesh.parent;
mesh.userData.category='trees';assert.equal(view.test([0,0,-10]),'clear');delete mesh.userData.category;
picker.ready=false;view.begin(camera);assert.equal(view.test([0,0,-10]),'pending');assert.equal(view.isVisible([0,0,-10]),false);assert.equal(view.flush(),false);picker.ready=true;assert(view.begin(camera));assert.equal(view.prioritize([0,0,-10]),'occluded');assert.equal(view.isVisible([0,0,-10]),false);assert.equal(view.prioritize([0,0,-5]),'clear');assert(view.isVisible([0,0,-5]));
// Camera near/far planes are forward depth, not Euclidean segment distance.
const angled=new T.PerspectiveCamera(45,1,8,20);view.begin(angled);assert.equal(view.test([9,0,-7]),'outside');assert.equal(view.test([30,0,-19]),'clear');
// With no camera changes, quiet frames drain a bounded queue, without needing
// another projection/enqueue pass. Already-completed selected priority entries are skipped.
let tick=0;const quiet=new CafeVisibility({picker,budgetMs:1,now:()=>++tick});quiet.begin(camera);const anchors=[[0,0,-5],[1,0,-5],[2,0,-5],[3,0,-5]];for(const a of anchors)quiet.isVisible(a);assert.equal(quiet.pendingCount,4);quiet.prioritize(anchors[0]);assert.equal(quiet.pendingCount,3);let frames=0;while(quiet.pendingCount){assert(quiet.flush());assert(++frames<=3);}assert.equal(frames,3);assert(anchors.every(a=>quiet.isVisible(a)));assert.equal(quiet.flush(),false);
assert.equal(view.test([NaN,0,0]),'pending');assert.equal(view.status(null),'invalid');console.log('Cafe visibility tests passed: triangle/endpoint/near/far/clip/hidden/trees/unknown/generation/dedup/selected priority.');

// Production readiness follows the rendered subset, not the full manifest.
mesh.visible=true;mesh.userData.sourceMetadata={file:'core.bin.gz'};mesh.userData.collection='05';const partial={ready:false,meshes:[mesh],pickIndex:{'core.bin.gz':'core.pick.gz','lazy.bin.gz':'lazy.pick.gz'},bvhs:new Map([[mesh,bvh]]),failed:[]};const live=new CafeVisibility({picker:partial});assert(live.ready);live.begin(camera);assert.equal(live.prioritize([0,0,-5]),'clear');
const arriving={geometry,visible:true,userData:{collection:'05',sourceMetadata:{file:'lazy.bin.gz'}}};partial.meshes.push(arriving);assert(!live.ready);assert(live.begin(camera));assert.equal(live.isVisible([0,0,-5]),false);assert.equal(live.test([0,0,-5]),'pending');partial.failed.push({file:'lazy.pick.gz'});assert(!live.ready);assert.equal(live.flush(),false);
arriving.visible=false;assert(live.ready);assert(live.begin(camera));assert.equal(live.prioritize([0,0,-5]),'clear');arriving.visible=true;assert(!live.ready);partial.bvhs.set(arriving,bvh);assert(live.ready);assert(live.begin(camera));assert.equal(live.prioritize([0,0,-5]),'clear');
const tree={visible:true,userData:{category:'trees',sourceMetadata:{file:'tree.bin.gz'}}};partial.meshes.push(tree);assert(live.ready);partial.meshes=[];assert(!live.ready);console.log('Production rendered-subset readiness tests passed: absent lazy mesh, live mesh arrival, failed BVH, hidden blocker, eventual index, illustrative tree exclusion.');

// A synchronous batch checks readiness once, even for many distinct candidates.
const batch=new CafeVisibility({picker:partial,budgetMs:Infinity});partial.meshes=[mesh];batch.begin(camera);let scans=0;const rendered=Object.getOwnPropertyDescriptor(CafeVisibility.prototype,'renderedMeshes').get;Object.defineProperty(batch,'renderedMeshes',{get(){scans++;return rendered.call(this);}});const many=Array.from({length:80},(_,i)=>[i/100,0,-5]);assert(batch.prepare(many));assert.equal(scans,1);assert.equal(batch.pendingCount,0);assert(many.every(a=>batch.isVisible(a)));assert.equal(batch.queue.length,0);
// A selected pending result remains in the queue, then completes once ready.
const pendingPicker={ready:false,bvhs:picker.bvhs},selectedPending=new CafeVisibility({picker:pendingPicker});selectedPending.begin(camera);assert.equal(selectedPending.prioritize([0,0,-5]),'pending');assert.equal(selectedPending.pendingCount,1);pendingPicker.ready=true;assert(selectedPending.flush());assert.equal(selectedPending.pendingCount,0);assert(selectedPending.isVisible([0,0,-5]));
// Exact camera invalidation remains mandatory, including subpixel movement.
camera.position.x=0;batch.begin(camera);batch.prepare([[0,0,-5]]);assert(batch.isVisible([0,0,-5]));camera.position.x=1e-10;assert(batch.begin(camera));assert(!batch.isVisible([0,0,-5]));assert.equal(batch.pendingCount,1);assert(batch.prepare([[0,0,-5]]));assert(batch.isVisible([0,0,-5]));
console.log('Batch tests passed: once-per-flush readiness, bounded pending accounting, selected pending recovery, and exact subpixel invalidation.');

// Projection/filter changes discard irrelevant pending entries, not clear cache.
let budgetTick=0;const bounded=new CafeVisibility({picker,budgetMs:1,now:()=>++budgetTick});bounded.begin(camera);bounded.prepare([[0,0,-5],[1,0,-5],[2,0,-5],[0,0,-5]]);assert.equal(bounded.pendingCount,2);assert.equal(bounded.cache.size,3);bounded.prepare([[2,0,-5]]);assert.equal(bounded.pendingCount,0);assert.equal(bounded.cache.size,2);assert(bounded.isVisible([2,0,-5]));bounded.isVisible([3,0,-5]);assert.equal(bounded.pendingCount,1);bounded.prepare([]);assert.equal(bounded.pendingCount,0);assert.equal(bounded.queue.length,0);assert.equal(bounded.cache.size,2);assert.equal(bounded.isVisible([3,0,-5]),false);assert.equal(bounded.pendingCount,1);assert(bounded.flush());assert.equal(bounded.pendingCount,0);
console.log('Candidate lifecycle tests passed: deduplication, filtering, offscreen cancellation, hidden overlays, and returning candidates.');

// Scalar root rejection must agree with the original BVH even at conservative
// root padding, almost-parallel slabs, exact min/max and clip boundaries.
const edgePicker={bvhs:new Map([[mesh,bvh]])};mesh.visible=true;let edgeCases=0;
for(const clips of [[],[[[-1,-6],[1,-6],[1,-4],[-1,-4]]]]){
 bvh.clipPolygons=clips;
 for(const x of [-10.000002,-10.000001,-10,-1,0,1,10,10.000001,10.000002])for(const y of [-10.000001,-10,0,10,10.000001])for(const z of [0,-10])for(const delta of [0,1e-15,-1e-15,1e-14,-1e-14,1e-13,-1e-13,.01,-.01])for(const [min,max]of [[0,4.95],[0,5],[0,5.05],[4.999999,5.000001],[5,100],[5.000001,100]]){
  const origin={x,y,z},d=new T.Vector3(delta,delta,z===0?-1:1).normalize(),direction={x:d.x,y:d.y,z:d.z};
  const expected=!!bvh.intersect({origin,direction},geometry,max,t=>t>=min&&!clips.some(poly=>pointInRing(origin.x+direction.x*t,origin.z+direction.z*t,poly)));
  assert.equal(segmentBlocked(edgePicker,origin,direction,min,max),expected,JSON.stringify({origin,direction,min,max,clips}));edgeCases++;
 }
}
bvh.clipPolygons=[];console.log(`Root-bound edge comparison passed: ${edgeCases} exact triangle cases, zero mismatches.`);
