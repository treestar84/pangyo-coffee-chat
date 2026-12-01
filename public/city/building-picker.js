/** Exact rendered-triangle picking plus conservative OSM-footprint identity.
 * No batch recolouring, geometry modification, guessed POI identities or tenancy.
 * BVHs refer to existing untransformed indexed geometry and omit illustrative trees.
 */
const EPS=1e-7, BUILDING_COLLECTIONS=new Set(['05','06','07','11','12','13','14']);
export function isBuildingSurface(mesh){const u=mesh.userData||{};return BUILDING_COLLECTIONS.has(String(u.collection))&&!/stream water|paving|lawn|pedestrian concrete|landscape|ground|tree|canopy|trunk/i.test(mesh.name||'');}
export function segmentDistance(x,z,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz,t=d?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/d)):0;return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);}
function edgeDistance(x,z,p){let d=Infinity;for(let i=0;i<p.length;i++)d=Math.min(d,segmentDistance(x,z,p[i],p[(i+1)%p.length]));return d;}
export function pointInRing(x,z,p){if(edgeDistance(x,z,p)<EPS)return true;let inside=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>z)!=(p[j][1]>z)&&x<(p[j][0]-p[i][0])*(z-p[i][1])/(p[j][1]-p[i][1])+p[i][0])inside=!inside;return inside;}
export function footprintDistance(x,z,b){const edge=Math.min(edgeDistance(x,z,b.footprint),...(b.holes||[]).map(h=>edgeDistance(x,z,h)));return pointInRing(x,z,b.footprint)&&!(b.holes||[]).some(h=>pointInRing(x,z,h))?0:edge;}
export class BuildingIndex{
 constructor(metadata,{cellSize=100,tolerance=.85}={}){this.metadata=metadata;this.buildings=metadata.buildings;this.cellSize=cellSize;this.tolerance=tolerance;this.cells=new Map();this.byId=new Map(this.buildings.map(b=>[b.id,b]));this.landmarks=new Map((metadata.landmarks||[]).map(l=>[l.key,l]));for(const b of this.buildings){const [x0,z0,x1,z1]=b.bounds;for(let x=Math.floor((x0-tolerance)/cellSize);x<=Math.floor((x1+tolerance)/cellSize);x++)for(let z=Math.floor((z0-tolerance)/cellSize);z<=Math.floor((z1+tolerance)/cellSize);z++){const k=x+','+z;if(!this.cells.has(k))this.cells.set(k,[]);this.cells.get(k).push(b);}}}
 identify(point){const {x,y,z}=point,t=this.tolerance,candidates=[];for(const b of this.cells.get(Math.floor(x/this.cellSize)+','+Math.floor(z/this.cellSize))||[]){if(y<b.base-t||y>b.top+t||footprintDistance(x,z,b)>t)continue;const edge=Math.min(edgeDistance(x,z,b.footprint),...(b.holes||[]).map(h=>edgeDistance(x,z,h)));const score=Math.min(edge,Math.abs(y-b.top),Math.abs(y-b.base));candidates.push({b,score});}candidates.sort((a,b)=>a.score-b.score||a.b.id.localeCompare(b.b.id));if(!candidates.length)return null;if(candidates.length>1&&Math.abs(candidates[0].score-candidates[1].score)<.1)return null;return candidates[0].b;}
 describe(b){const osmId=b.osmId||b.id;const landmark=this.landmarks.get(b.landmarkKey);return {id:b.id,name:landmark?.name||'지도 건물 · 이름 미확인',mapName:b.mapName||'',landmark:landmark||null,description:landmark?.description||landmark?.sub||'지도에 표시된 건물입니다. 이 건물의 이름·용도·입점 매장은 별도로 확인되지 않았어요.',identityVerified:!!landmark,sourceUrls:landmark?.sourceUrls||['https://www.openstreetmap.org/'+(osmId.startsWith('r')?'relation/'+osmId.slice(1):'way/'+osmId)],modelStatus:landmark?.modelStatus||'OSM 외곽선 기반 · 높이·외관은 일부 추정',building:b};}
 nearbyCafes(b,cafes,{limit=5,radius=700}={}){return cafes.filter(c=>Array.isArray(c.marker)&&Number.isFinite(c.marker[0])&&Number.isFinite(c.marker[2])).map(c=>({cafe:c,distance:footprintDistance(c.marker[0],c.marker[2],b),relation:'nearby',distanceLabel:'건물 외곽선에서 지도상 직선거리 · 입점 여부 미확인'})).filter(c=>c.distance<=radius).sort((a,b)=>a.distance-b.distance||String(a.cafe.key).localeCompare(String(b.cafe.key))).slice(0,limit);}
}
// Expand bounds only for broad-phase float roundoff; triangle tests still decide hits.
function boxDistance(o,d,n,k,max){let low=0,high=max;for(let a=0;a<3;a++){if(Math.abs(d[a])<1e-14){if(o[a]<n[k+a]-1e-6||o[a]>n[k+3+a]+1e-6)return Infinity;continue;}let l=(n[k+a]-1e-6-o[a])/d[a],h=(n[k+3+a]+1e-6-o[a])/d[a];if(l>h)[l,h]=[h,l];low=Math.max(low,l);high=Math.min(high,h);if(high<low)return Infinity;}return low;}
function triangleDistance(o,d,a,b,c){const ex=b[0]-a[0],ey=b[1]-a[1],ez=b[2]-a[2],fx=c[0]-a[0],fy=c[1]-a[1],fz=c[2]-a[2];const px=d[1]*fz-d[2]*fy,py=d[2]*fx-d[0]*fz,pz=d[0]*fy-d[1]*fx,det=ex*px+ey*py+ez*pz;if(Math.abs(det)<1e-10)return Infinity;const inv=1/det,tx=o[0]-a[0],ty=o[1]-a[1],tz=o[2]-a[2],u=(tx*px+ty*py+tz*pz)*inv;if(u<-EPS||u>1+EPS)return Infinity;const qx=ty*ez-tz*ey,qy=tz*ex-tx*ez,qz=tx*ey-ty*ex,v=(d[0]*qx+d[1]*qy+d[2]*qz)*inv;if(v<-EPS||u+v>1+EPS)return Infinity;const t=(fx*qx+fy*qy+fz*qz)*inv;return t>=0?t:Infinity;}
export class TriangleBVH{
 constructor(buffer,{geometry}={}){
  const fail=reason=>{throw new Error('Invalid building picking index: '+reason);};
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<8)fail('missing header');
  const h=new Uint32Array(buffer,0,2),count=h[0],faces=h[1];
  if(!count||!faces||count>faces*2-1||8+count*32+faces*4!==buffer.byteLength)fail('invalid counts or byte length');
  if(geometry&&(!geometry.index||geometry.index.count%3||geometry.index.count/3!==faces||!geometry.attributes.position))fail('geometry triangle count mismatch');
  const nodes=new Float32Array(buffer,8,count*8),order=new Uint32Array(buffer,8+count*32,faces),parents=new Uint8Array(count),slots=new Uint8Array(faces),triangles=new Uint8Array(faces);
  for(let i=0;i<count;i++){
   const k=i*8;for(let a=0;a<8;a++)if(!Number.isFinite(nodes[k+a]))fail('nonfinite node');
   for(let a=0;a<3;a++)if(nodes[k+a]>nodes[k+a+3])fail('reversed bounds');
   const l=nodes[k+6],r=nodes[k+7];if(!Number.isInteger(l)||!Number.isInteger(r))fail('fractional node reference');
   if(l<0){const start=-l-1;if(r<1||r>64||start+r>faces)fail('invalid leaf range');for(let j=start;j<start+r;j++){if(slots[j]++)fail('overlapping leaf ranges');}}
   else{if(l<=i||r<=i||l>=count||r>=count||l===r)fail('invalid child or cycle');if(parents[l]++||parents[r]++)fail('shared child');for(const c of [l,r])for(let a=0;a<3;a++)if(nodes[c*8+a]<nodes[k+a]-1e-5||nodes[c*8+a+3]>nodes[k+a+3]+1e-5)fail('child outside parent bounds');}
  }
  for(let i=1;i<count;i++)if(parents[i]!==1)fail('unreachable node');
  for(let i=0;i<faces;i++){if(slots[i]!==1)fail('uncovered triangle slot');if(order[i]>=faces||triangles[order[i]]++)fail('invalid triangle permutation');}
  this.nodes=nodes;this.order=order;
 }
 intersect(ray,geometry,max=Infinity,accept=null){const p=geometry.attributes.position,ix=geometry.index.array,o=[ray.origin.x,ray.origin.y,ray.origin.z],d=[ray.direction.x,ray.direction.y,ray.direction.z],n=this.nodes,stack=[0],a=[0,0,0],b=[0,0,0],c=[0,0,0];let best=max,face=-1;const read=(v,id)=>{v[0]=p.getX(id);v[1]=p.getY(id);v[2]=p.getZ(id);};while(stack.length){const k=stack.pop()*8;if(boxDistance(o,d,n,k,best)===Infinity)continue;const left=n[k+6],right=n[k+7];if(left<0){const start=-left-1;for(let j=start;j<start+right;j++){const f=this.order[j],t=f*3;read(a,ix[t]);read(b,ix[t+1]);read(c,ix[t+2]);const dist=triangleDistance(o,d,a,b,c);if(dist<best&&(!accept||accept(dist,f))){best=dist;face=f;}}}else{const dl=boxDistance(o,d,n,left*8,best),dr=boxDistance(o,d,n,right*8,best);if(dl<dr){if(dr!==Infinity)stack.push(right);if(dl!==Infinity)stack.push(left);}else{if(dl!==Infinity)stack.push(left);if(dr!==Infinity)stack.push(right);}}}return face<0?null:{distance:best,faceIndex:face};}
}
export class BuildingPicker extends BuildingIndex{
 constructor({THREE,metadata,scene,meshes=[],assetRoot='assets-v3/',pickIndex={},indexConcurrency=4,indexTimeoutMs=20000}){super(metadata);this.THREE=THREE;this.scene=scene;this.meshes=meshes;this.assetRoot=assetRoot;this.pickIndex=pickIndex;this.bvhs=new Map();this.pending=new Map();this.raycaster=new THREE.Raycaster();this.outline=null;this.selectedId=null;this.failed=[];this.indexRequests=new Map();this.indexQueue=[];this.indexActive=0;this.indexConcurrency=Math.min(4,Math.max(1,Math.floor(indexConcurrency)||4));this.indexTimeoutMs=indexTimeoutMs;this.disposed=false;}
 // Start alongside the matching model, never ahead of the model loading queue.
 // The promise settles to a boolean, so unawaited prefetches cannot reject or
 // retain decoded buffers. Failures are sticky until a new picker is created.
 prefetchMesh(metadata,{signal}={}){
  const file=this.pickIndex[metadata.file];if(!file||this.disposed)return Promise.resolve(false);
  const existing=this.indexRequests.get(metadata.file);if(existing)return existing.promise;
  const request={file,state:'queued',controller:new AbortController(),data:null,releaseSignal:()=>{}};
  request.promise=new Promise(resolve=>{request.resolve=resolve;});this.indexRequests.set(metadata.file,request);
  if(signal){const cancel=()=>{request.controller.abort(signal.reason);this.failIndex(request,signal.reason||new DOMException('Model load cancelled','AbortError'));};request.releaseSignal=()=>signal.removeEventListener('abort',cancel);if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});}
  if(request.state==='queued'){this.indexQueue.push(request);this.drainIndexQueue();}
  return request.promise;
 }
 failIndex(request,error){
  if(request.state==='failed'||request.state==='consumed')return;
  request.state='failed';request.data=null;request.releaseSignal();this.failed.push({file:request.file,error:String(error)});request.resolve(false);
 }
 drainIndexQueue(){
  while(!this.disposed&&this.indexActive<this.indexConcurrency&&this.indexQueue.length){
   const request=this.indexQueue.shift();if(request.state!=='queued')continue;
   request.state='loading';this.indexActive++;this.loadIndex(request);
  }
 }
 async loadIndex(request){
  const {signal}=request.controller;
  let rejectAbort;const aborted=new Promise((resolve,reject)=>{rejectAbort=()=>reject(signal.reason||new DOMException('Index load cancelled','AbortError'));signal.addEventListener('abort',rejectAbort,{once:true});});
  // Keep the deadline through body consumption and gzip decompression. Racing
  // cancellation also fences late results from fetch/body mocks or providers
  // that fail to honour AbortSignal; no late result can re-enable picking.
  const timer=setTimeout(()=>request.controller.abort(new DOMException('Picking index timed out','TimeoutError')),this.indexTimeoutMs);
  const read=async()=>{
   signal.throwIfAborted();const response=await fetch(this.assetRoot+request.file,{signal});signal.throwIfAborted();
   if(!response.ok)throw new Error('Picking index HTTP '+response.status);
   const raw=await response.arrayBuffer();signal.throwIfAborted();const magic=new Uint8Array(raw,0,Math.min(2,raw.byteLength));
   const data=magic[0]===31&&magic[1]===139?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'),{signal})).arrayBuffer():raw;
   signal.throwIfAborted();return data;
  };
  try{const data=await Promise.race([read(),aborted]);if(this.disposed||request.state!=='loading'||signal.aborted)return;request.data=data;request.state='staged';request.resolve(true);}
  catch(error){this.failIndex(request,error);}
  finally{clearTimeout(timer);signal.removeEventListener('abort',rejectAbort);this.indexActive--;this.drainIndexQueue();}
 }
 async registerMesh(mesh,metadata){
  if(!this.pickIndex[metadata.file]||this.disposed)return false;if(this.pending.has(mesh))return this.pending.get(mesh);
  const prefetched=this.prefetchMesh(metadata),request=this.indexRequests.get(metadata.file);
  const promise=(async()=>{
   if(!await prefetched||this.disposed||request.state!=='staged')return false;
   try{const bvh=new TriangleBVH(request.data,{geometry:mesh.geometry});bvh.clipPolygons=metadata.clipPolygons||[];this.bvhs.set(mesh,bvh);request.state='consumed';return true;}
   catch(error){this.failIndex(request,error);return false;}
   finally{request.data=null;request.releaseSignal();}
  })();this.pending.set(mesh,promise);return promise;
 }
 get ready(){return this.pending.size===Object.keys(this.pickIndex).length&&this.pending.size>0&&this.bvhs.size===this.pending.size;}
 pick(ndc,camera){this.raycaster.setFromCamera(ndc,camera);return this.pickRay(this.raycaster.ray,{near:camera.near,far:camera.far});}
 pickRay(ray,{near=0,far=Infinity}={}){if(!this.ready)return null;let nearest=null;for(const [mesh,bvh] of this.bvhs){if(!mesh.visible)continue;const accept=(near>0||bvh.clipPolygons?.length)?(t=>t>=near&&!(bvh.clipPolygons||[]).some(p=>pointInRing(ray.origin.x+ray.direction.x*t,ray.origin.z+ray.direction.z*t,p))):null;const hit=bvh.intersect(ray,mesh.geometry,nearest?.distance??far,accept);if(hit)nearest={...hit,object:mesh};}if(!nearest||!isBuildingSurface(nearest.object))return null;const point=ray.at(nearest.distance,new this.THREE.Vector3());const building=this.identify(point);return building?{...nearest,point,building,...this.describe(building)}:null;}
 highlight(record){const b=record?.building||record;if(this.selectedId===(b?.id||null))return false;this.selectedId=b?.id||null;if(this.outline){this.scene.remove(this.outline);this.outline.geometry.dispose();this.outline.material.dispose();this.outline=null;}if(!b)return true;const vertices=[];for(const p of [b.footprint,...(b.holes||[])])for(let i=0;i<p.length;i++){const a=p[i],c=p[(i+1)%p.length];for(const y of [b.base+.1,b.top+.15])vertices.push(a[0],y,a[1],c[0],y,c[1]);vertices.push(a[0],b.base,a[1],a[0],b.top,a[1]);}const T=this.THREE,g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));this.outline=new T.LineSegments(g,new T.LineBasicMaterial({color:0x19c9d4,transparent:true,opacity:.9,depthTest:true,depthWrite:false}));this.outline.name='Selected mapped building envelope';this.outline.raycast=()=>{};this.scene.add(this.outline);return true;}
 dispose(){this.disposed=true;this.highlight(null);for(const request of this.indexRequests.values()){request.controller.abort(new DOMException('Picker disposed','AbortError'));this.failIndex(request,request.controller.signal.reason);request.data=null;request.releaseSignal();}this.indexQueue.length=0;this.indexRequests.clear();this.bvhs.clear();this.pending.clear();}
}
