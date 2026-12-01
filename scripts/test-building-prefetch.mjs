import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import * as THREE from '../public/city/vendor/three.module.js';
import {BuildingPicker} from '../public/city/building-picker.js';

const originals={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,DecompressionStream:globalThis.DecompressionStream};
const deferred=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const metadata={buildings:[{id:'roof',footprint:[[0,0],[10,0],[10,10],[0,10]],holes:[],bounds:[0,0,10,10],base:0,top:10}]};
const source={file:'canonical-model.bin.gz'};
const makeMesh=()=>{const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,10,0,10,10,0,0,10,10],3));geometry.setIndex([0,1,2]);const mesh=new THREE.Mesh(geometry);mesh.userData.collection='05';return mesh;};
const buffer=()=>{const result=new ArrayBuffer(44);new Uint32Array(result,0,2).set([1,1]);new Float32Array(result,8,8).set([0,10,0,10,10,10,-1,1]);return result;};
const response=(data=buffer())=>({ok:true,arrayBuffer:async()=>data});
const ray=new THREE.Ray(new THREE.Vector3(2,30,2),new THREE.Vector3(0,-1,0));
let pickers=[],passed=0;
const picker=(options={})=>{const p=new BuildingPicker({THREE,metadata,scene:new THREE.Scene(),assetRoot:'/verified-assets/',pickIndex:{[source.file]:'canonical-sidecar.pick.gz'},...options});pickers.push(p);return p;};
async function test(name,fn){try{await fn();passed++;console.log('PASS '+name);}finally{for(const p of pickers)p.dispose();pickers=[];await flush();Object.assign(globalThis,originals);}}
function timers(){let now=0,next=0;const tasks=new Map();globalThis.setTimeout=(fn,ms)=>{const id=++next;tasks.set(id,{fn,at:now+ms});return id;};globalThis.clearTimeout=id=>tasks.delete(id);return {tasks,tick(ms){now+=ms;for(const [id,task]of [...tasks])if(task.at<=now){tasks.delete(id);task.fn();}}};}

await test('prefetch overlaps a delayed model, follows canonical mapping and releases staged bytes on registration',async()=>{
 const model=deferred(),p=picker(),mesh=makeMesh();let calls=0;
 globalThis.fetch=async url=>{calls++;assert.equal(url,'/verified-assets/canonical-sidecar.pick.gz');return response();};
 const staged=p.prefetchMesh(source);const registered=model.promise.then(()=>p.registerMesh(mesh,source));
 assert.equal(calls,1);assert.equal(await staged,true);assert.equal(p.ready,false);assert.equal(p.pending.size,0);assert.equal(p.bvhs.size,0);
 const request=p.indexRequests.get(source.file),bytes=request.data;assert(bytes instanceof ArrayBuffer);
 model.resolve();assert.equal(await registered,true);assert.equal(calls,1);assert.equal(request.data,null);assert.equal(p.bvhs.get(mesh).nodes.buffer,bytes);assert.equal(p.ready,true);assert.equal(p.pickRay(ray)?.id,'roof');
 assert.equal(await p.prefetchMesh(source),true);assert.equal(await p.registerMesh(mesh,source),true);assert.equal(calls,1);
});
await test('a fast model waits for the same delayed header and body request, without false readiness',async()=>{
 const headers=deferred(),body=deferred(),p=picker(),mesh=makeMesh();let calls=0;
 globalThis.fetch=()=>{calls++;return headers.promise;};const staged=p.prefetchMesh(source),registered=p.registerMesh(mesh,source),again=p.registerMesh(mesh,source);
 assert.equal(calls,1);assert.equal(p.ready,false);headers.resolve({ok:true,arrayBuffer:()=>body.promise});await flush();assert.equal(p.ready,false);assert.equal(p.bvhs.size,0);
 body.resolve(buffer());assert.deepEqual(await Promise.all([staged,registered,again]),[true,true,true]);assert.equal(calls,1);assert.equal(p.ready,true);
});
await test('unknown model files never fetch an invented sidecar or count as ready',async()=>{
 globalThis.fetch=()=>assert.fail('unexpected fetch');const p=picker();assert.equal(await p.prefetchMesh({file:'unknown'}),false);assert.equal(await p.registerMesh(makeMesh(),{file:'unknown'}),false);assert.equal(p.pending.size,0);assert.equal(p.ready,false);
});
await test('at most four index reads are active and body completion, not headers, releases the next slot',async()=>{
 const files=Array.from({length:7},(_,i)=>({file:'m'+i})),p=picker({pickIndex:Object.fromEntries(files.map(m=>[m.file,m.file+'.pick.gz']))}),calls=[];
 globalThis.fetch=(url,{signal})=>{const headers=deferred(),body=deferred();calls.push({url,signal,headers,body});return headers.promise;};
 const stages=files.map(m=>p.prefetchMesh(m)),registrations=files.map(m=>p.registerMesh(makeMesh(),m));assert.equal(calls.length,4);assert.equal(p.indexActive,4);
 calls[0].headers.resolve({ok:true,arrayBuffer:()=>calls[0].body.promise});await flush();assert.equal(calls.length,4);assert.equal(p.indexActive,4);
 calls[0].body.resolve(buffer());await flush();assert.equal(calls.length,5);assert.equal(p.indexActive,4);
 for(let i=1;i<7;i++){assert(calls[i]);calls[i].headers.resolve({ok:true,arrayBuffer:()=>calls[i].body.promise});calls[i].body.resolve(buffer());await flush();assert(p.indexActive<=4);}
 assert((await Promise.all([...stages,...registrations])).every(Boolean));assert.equal(calls.length,7);assert.equal(p.indexActive,0);assert.equal(p.ready,true);assert([...p.indexRequests.values()].every(r=>r.data===null));
});
await test('gzip and already-decoded responses preserve exact validation and clip polygons',async()=>{
 for(const payload of [gzipSync(new Uint8Array(buffer())),new Uint8Array(buffer())]){globalThis.fetch=async()=>new Response(payload);const p=picker(),mesh=makeMesh(),m={...source,clipPolygons:[[[0,0],[10,0],[10,10],[0,10]]]};assert.equal(await p.prefetchMesh(m),true);assert.equal(await p.registerMesh(mesh,m),true);assert.deepEqual(p.bvhs.get(mesh).clipPolygons,m.clipPolygons);assert.equal(p.pickRay(ray),null);assert.equal(p.indexRequests.get(source.file).data,null);}
});
await test('timeouts cover body reads and fence providers that ignore cancellation',async()=>{
 const clock=timers(),body=deferred(),p=picker({indexTimeoutMs:20}),mesh=makeMesh();let signal;
 globalThis.fetch=async(url,options)=>{signal=options.signal;return {ok:true,arrayBuffer:()=>body.promise};};
 const staged=p.prefetchMesh(source),registered=p.registerMesh(mesh,source);await flush();clock.tick(19);assert.equal(signal.aborted,false);assert.equal(p.ready,false);
 clock.tick(1);assert.deepEqual(await Promise.all([staged,registered]),[false,false]);assert.equal(signal.aborted,true);assert.equal(p.failed.length,1);assert.match(p.failed[0].error,/TimeoutError/);assert.equal(p.indexActive,0);assert.equal(clock.tasks.size,0);
 body.resolve(buffer());await flush();assert.equal(p.bvhs.size,0);assert.equal(p.ready,false);assert.equal(p.indexRequests.get(source.file).data,null);assert.equal(p.failed.length,1);
});
await test('late response headers after timeout are discarded before the body is read',async()=>{
 const clock=timers(),headers=deferred(),p=picker({indexTimeoutMs:20});let bodyReads=0;
 globalThis.fetch=()=>headers.promise;const staged=p.prefetchMesh(source);clock.tick(20);assert.equal(await staged,false);
 headers.resolve({ok:true,arrayBuffer:()=>{bodyReads++;return buffer();}});await flush();assert.equal(bodyReads,0);assert.equal(await p.registerMesh(makeMesh(),source),false);assert.equal(p.ready,false);
});
await test('the same deadline also covers gzip decompression, not only network bytes',async()=>{
 const clock=timers(),entered=deferred(),release=deferred(),p=picker({indexTimeoutMs:20});
 globalThis.DecompressionStream=class{constructor(){return new TransformStream({async transform(chunk,controller){entered.resolve();await release.promise;controller.enqueue(new Uint8Array(buffer()));}});}};
 globalThis.fetch=async()=>response(new Uint8Array([31,139]).buffer);const staged=p.prefetchMesh(source);await entered.promise;clock.tick(20);assert.equal(await staged,false);assert.equal(p.ready,false);assert.match(p.failed[0].error,/TimeoutError/);
 release.resolve();await flush();assert.equal(p.indexRequests.get(source.file).data,null);assert.equal(p.bvhs.size,0);
});
await test('early network failure is handled when fire-and-forget, and retries are explicitly sticky',async()=>{
 let calls=0;const unhandled=[],listener=error=>unhandled.push(error);process.on('unhandledRejection',listener);
 try{const p=picker();globalThis.fetch=async()=>{calls++;throw new Error('offline');};p.prefetchMesh(source);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(unhandled,[]);assert.equal(await p.prefetchMesh(source),false);assert.equal(await p.registerMesh(makeMesh(),source),false);assert.equal(calls,1);assert.equal(p.failed.length,1);assert.equal(p.ready,false);
 globalThis.fetch=async()=>{calls++;return response();};assert.equal(await p.prefetchMesh(source),false);assert.equal(calls,1);const retry=picker();assert.equal(await retry.registerMesh(makeMesh(),source),true);assert.equal(calls,2);}finally{process.off('unhandledRejection',listener);}
});
await test('HTTP, malformed gzip, structural corruption and geometry mismatch stay fail-closed',async()=>{
 for(const failure of ['http','gzip','structural','geometry']){const p=picker(),mesh=makeMesh();globalThis.fetch=async()=>failure==='http'?{ok:false,status:503}:failure==='gzip'?new Response(new Uint8Array([31,139,0,0])):response(failure==='structural'?new ArrayBuffer(4):buffer());if(failure==='geometry')mesh.geometry.setIndex([0,1,2,0,2,1]);
  p.prefetchMesh(source);assert.equal(await p.registerMesh(mesh,source),false,failure);assert.equal(p.ready,false,failure);assert.equal(p.pickRay(ray),null,failure);assert.equal(p.failed.length,1,failure);assert.equal(p.indexRequests.get(source.file).data,null,failure);assert.equal(p.bvhs.size,0,failure);
 }
});
await test('model cancellation aborts an in-flight index and discards late bytes',async()=>{
 const model=new AbortController(),body=deferred(),p=picker();let signal;
 globalThis.fetch=async(url,options)=>{signal=options.signal;return {ok:true,arrayBuffer:()=>body.promise};};const staged=p.prefetchMesh(source,{signal:model.signal}),registered=p.registerMesh(makeMesh(),source);await flush();model.abort(new Error('model failed'));
 assert.deepEqual(await Promise.all([staged,registered]),[false,false]);assert(signal.aborted);assert.equal(p.failed.length,1);body.resolve(buffer());await flush();assert.equal(p.ready,false);assert.equal(p.bvhs.size,0);assert.equal(p.indexRequests.get(source.file).data,null);
});
await test('cancelling an already staged but unused index promptly releases its buffer',async()=>{
 const model=new AbortController(),p=picker();globalThis.fetch=async()=>response();assert.equal(await p.prefetchMesh(source,{signal:model.signal}),true);const request=p.indexRequests.get(source.file);assert(request.data);model.abort(new Error('model decode failed'));assert.equal(request.data,null);assert.equal(request.state,'failed');assert.equal(await p.registerMesh(makeMesh(),source),false);assert.equal(p.ready,false);
});
await test('queued or already cancelled models never start an index request',async()=>{
 const p=picker({indexConcurrency:1,pickIndex:{a:'a.pick',b:'b.pick',c:'c.pick'}}),headers=deferred(),queued=new AbortController(),cancelled=new AbortController();let calls=0;
 globalThis.fetch=()=>{calls++;return headers.promise;};const first=p.prefetchMesh({file:'a'});const second=p.prefetchMesh({file:'b'},{signal:queued.signal});queued.abort();cancelled.abort();assert.equal(await p.prefetchMesh({file:'c'},{signal:cancelled.signal}),false);assert.equal(await second,false);assert.equal(calls,1);headers.resolve(response());assert.equal(await first,true);assert.equal(calls,1);assert.equal(p.indexActive,0);assert.equal(p.indexQueue.length,0);
});
await test('disposal aborts active and queued work, drops staged data and cannot be resurrected',async()=>{
 const p=picker({indexConcurrency:1,pickIndex:{a:'a.pick',b:'b.pick',c:'c.pick'}}),headers=deferred();let calls=0,signal;
 globalThis.fetch=async(url,options)=>{calls++;signal=options.signal;return calls===1?response():headers.promise;};assert.equal(await p.prefetchMesh({file:'a'}),true);const staged=p.indexRequests.get('a');assert(staged.data);
 const active=p.prefetchMesh({file:'b'}),registered=p.registerMesh(makeMesh(),{file:'b'}),queued=p.prefetchMesh({file:'c'});assert.equal(calls,2);p.dispose();assert(signal.aborted);assert.equal(staged.data,null);assert.deepEqual(await Promise.all([active,registered,queued]),[false,false,false]);headers.resolve(response());await flush();assert.equal(p.indexRequests.size,0);assert.equal(p.pending.size,0);assert.equal(p.bvhs.size,0);assert.equal(p.indexActive,0);assert.equal(p.ready,false);assert.equal(await p.prefetchMesh({file:'a'}),false);assert.equal(await p.registerMesh(makeMesh(),{file:'a'}),false);assert.equal(calls,2);
});
await test('model batch cancellation after consumption leaves the completed geometry index intact',async()=>{
 const model=new AbortController(),p=picker(),mesh=makeMesh();globalThis.fetch=async()=>response();p.prefetchMesh(source,{signal:model.signal});assert.equal(await p.registerMesh(mesh,source),true);model.abort(new Error('another model failed'));assert.equal(p.ready,true);assert.equal(p.failed.length,0);assert.equal(p.pickRay(ray)?.id,'roof');
});
console.log(`${passed} deterministic building prefetch tests passed (simulated network/deadlines, real BVH validation).`);
