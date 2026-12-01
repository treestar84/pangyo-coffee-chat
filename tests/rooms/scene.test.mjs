import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../public/city/vendor/three.module.js';
import { ROOM_BOUNDS, ENTRY, SEATS, TABLES, COLLIDERS, isWalkable, moveWithCollisions, nearestWalkable, findPath, clampPosition } from '../../public/city/interior/world.js';
import { buildRoomGeometryScene } from '../../public/city/interior/scene.js';
import { createAvatarSystem, normalizeAvatar } from '../../public/city/interior/avatar.js';

test('shared world has a clear entry and unique, reachable seats facing tables',()=>{
  assert.ok(isWalkable(ENTRY));assert.equal(SEATS.length,16);assert.equal(new Set(SEATS.map(s=>s.id)).size,16);
  for(const seat of SEATS){assert.ok(isWalkable(seat),seat.id);assert.ok(seat.rotation>=-Math.PI&&seat.rotation<=Math.PI);const path=findPath(ENTRY,seat);assert.ok(path.length,seat.id);let previous=ENTRY;for(const next of path){for(let i=0;i<=30;i++)assert.ok(isWalkable({x:previous.x+(next.x-previous.x)*i/30,z:previous.z+(next.z-previous.z)*i/30}),seat.id+' path');previous=next;}assert.ok(Math.hypot(previous.x-seat.x,previous.z-seat.z)<.02);const table=TABLES.find(t=>t.id===seat.tableId);const facing={x:Math.sin(seat.rotation),z:Math.cos(seat.rotation)};assert.ok(facing.x*(table.x-seat.x)+facing.z*(table.z-seat.z)>0,seat.id+' faces table');}
});
test('movement slides safely, clamps bounds and cannot cross table or bar geometry',()=>{
  const start={x:TABLES[0].x,z:5};let p=start;for(let i=0;i<80;i++)p=moveWithCollisions(p,0,-.1);assert.ok(isWalkable(p));assert.ok(p.z>TABLES[0].z+TABLES[0].radius);const long=moveWithCollisions(start,0,-1000);assert.ok(isWalkable(long));assert.ok(long.z>TABLES[0].z);
  p=ENTRY;for(let i=0;i<200;i++){p=moveWithCollisions(p,.2,.1);assert.ok(isWalkable(p));}assert.ok(p.x<ROOM_BOUNDS.maxX);assert.ok(p.z<ROOM_BOUNDS.maxZ);
  assert.deepEqual(clampPosition({x:NaN,z:Infinity}),ENTRY);assert.deepEqual(moveWithCollisions(ENTRY,Infinity,0),ENTRY);for(const c of COLLIDERS)assert.ok(isWalkable(nearestWalkable(c)),c.id);
});
test('all seat pairs can navigate around obstacles without cutting corners',()=>{
  for(const a of SEATS)for(const b of SEATS){const path=findPath(a,b);assert.ok(path.length,a.id+' -> '+b.id);const last=path.at(-1);assert.ok(Math.hypot(last.x-b.x,last.z-b.z)<.03);}
});
test('original room builds without browser, texture fetches or WebGL',()=>{
  const room=buildRoomGeometryScene({textures:false});assert.ok(room.scene.isScene);assert.ok(room.camera.isPerspectiveCamera);assert.ok(room.sun.castShadow);assert.equal(room.interactables.length,16);assert.ok(room.stats.staticDrawCalls<=65,JSON.stringify(room.stats));assert.ok(room.stats.staticInstances<3000);
  let vertices=0,instanced=0;room.scene.updateMatrixWorld();room.scene.traverse(o=>{if(o.isInstancedMesh){instanced++;for(const v of o.instanceMatrix.array)assert.ok(Number.isFinite(v));vertices+=o.geometry.attributes.position.count*o.count;}if(o.geometry)for(const v of o.geometry.attributes.position.array)assert.ok(Number.isFinite(v));});assert.ok(instanced>=30);assert.ok(vertices<300000);room.dispose();
});
test('200-person avatar CPU assembly is bounded and starts empty, not fake visitors',()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(65,1.6,.1,100);camera.position.set(0,16,23);camera.lookAt(0,0,0);camera.updateMatrixWorld();const system=createAvatarSystem(scene);assert.equal(system.stats().visible,0);
  const people=Array.from({length:200},(_,i)=>({id:String(i),x:(i%20-10)*.8,z:(Math.floor(i/20)-5)*.8,rotation:i/20,action:i%5===0?'coffee':'idle',avatar:{color:'coral',hair:'bob',accessory:'cap'}}));
  const visible=system.update(people,camera,2,false,'high');assert.equal(visible.length,200);assert.equal(system.stats().detailed,32);assert.ok(system.stats().drawCalls<=35);for(const mesh of system.group.children)for(const n of mesh.instanceMatrix.array)assert.ok(Number.isFinite(n));
  system.update([],camera,2);assert.equal(system.stats().visible,0);for(const mesh of system.group.children)assert.equal(mesh.count,0);system.dispose();assert.equal(scene.children.length,0);
});
test('avatar customization rejects unsupported values and keeps approved enums',()=>{
  assert.deepEqual(normalizeAvatar({color:'javascript:evil',hair:'?',accessory:'?'}),{color:'mint',hair:'short',accessory:'none'});assert.deepEqual(normalizeAvatar({color:'violet',hair:'curly',accessory:'headphones'}),{color:'violet',hair:'curly',accessory:'headphones'});
});

test('regional plaza retains 9x area and four open groups with stable canonical catalog assignment',async()=>{
  const {PLAZA_BOUNDS,PLAZA_ENTRY,PLAZA_SEATS,OPEN_CAFE_SEATS,OPEN_CAFE_TABLES,STUDY_PORTAL,getCafePortals,getPortalByCafe,isWalkableInZone,getWorld}=await import('../../public/city/interior/world.js');
  assert.equal((PLAZA_BOUNDS.maxX-PLAZA_BOUNDS.minX)*(PLAZA_BOUNDS.maxZ-PLAZA_BOUNDS.minZ),22*16*9);assert.equal(PLAZA_SEATS.length,68);assert.equal(OPEN_CAFE_SEATS.length,56);assert.equal(OPEN_CAFE_TABLES.length,18);assert.equal(getWorld('study').seats,SEATS);assert.equal(getWorld('plaza').seats,PLAZA_SEATS);assert.equal(getWorld('canonical-cafe').seats,SEATS);
  const cafes=Array.from({length:31},(_,i)=>({key:'cafe-'+String(i).padStart(3,'0'),name:'카페 '+i})),portals=getCafePortals(cafes);assert.equal(portals.length,4);assert(portals.every(p=>p.kind==='open'&&p.zoneId==='plaza'));assert.equal(portals.filter(p=>p.side==='west').length,2);assert.equal(portals.filter(p=>p.side==='east').length,2);assert.equal(portals.reduce((n,p)=>n+p.cafeCount,0),31);assert.deepEqual(getCafePortals([...cafes].reverse()),portals);assert.equal(getPortalByCafe(cafes,cafes[4].key).id,getPortalByCafe(cafes,cafes[0].key).id);assert.equal(getPortalByCafe(cafes,'missing'),null);
  const targets=[PLAZA_ENTRY,STUDY_PORTAL.door,...portals.map(p=>p.door),...PLAZA_SEATS];for(const target of targets)assert.ok(isWalkableInZone(target,'plaza'));
  for(const a of targets)for(const b of targets){const path=findPath(a,b,.32,'plaza');assert.ok(path.length,JSON.stringify({a,b}));let prev=a;for(const next of path){const count=Math.max(1,Math.ceil(Math.hypot(next.x-prev.x,next.z-prev.z)/.08));for(let i=0;i<=count;i++)assert.ok(isWalkableInZone({x:prev.x+(next.x-prev.x)*i/count,z:prev.z+(next.z-prev.z)*i/count},'plaza'));prev=next;}assert.ok(Math.hypot(prev.x-b.x,prev.z-b.z)<.02);}
});
test('plaza has one northern study building and four visible roofless cafes with furniture hit targets',async()=>{
  const {buildPlazaGeometryScene}=await import('../../public/city/interior/scene.js');const cafes=Array.from({length:25},(_,i)=>({key:'cafe-'+i,name:'카페 '+i})),plaza=buildPlazaGeometryScene({textures:false,cafes});
  assert.equal(plaza.stats.area,3168);assert.equal(plaza.stats.storefrontCount,5);assert.equal(plaza.stats.openCafeCount,4);assert.equal(plaza.stats.studyBuildingCount,1);assert.equal(plaza.stats.activePortals,4);assert.equal(plaza.stats.seatCount,68);assert.equal(plaza.stats.tableCount,18);assert.ok(plaza.stats.staticDrawCalls<75);assert.ok(plaza.stats.staticInstances<1900);assert.equal(plaza.interactables.filter(o=>o.userData.type==='arcade').length,4);assert.equal(plaza.interactables.filter(o=>o.userData.type==='seat').length,68);assert.equal(plaza.interactables.filter(o=>o.userData.type==='study').length,1);assert.equal(plaza.interactables.filter(o=>o.userData.type==='coffee').length,4);assert.equal(plaza.interactables.find(o=>o.userData.type==='study').userData.label,'마감대피소');assert.ok(plaza.studyPortal.z<0);
  let studyRoofs=0;const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),scale=new THREE.Vector3(),rotation=new THREE.Quaternion();
  plaza.scene.traverse(o=>{if(!o.isInstancedMesh)return;for(const n of o.instanceMatrix.array)assert.ok(Number.isFinite(n));if(o.material.name==='study cafe roof'&&o.geometry.type==='BoxGeometry')studyRoofs+=o.count;if(o.geometry.type!=='BoxGeometry'||o.userData.role==='backdrop')return;for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);matrix.decompose(position,rotation,scale);if(Math.abs(position.x)>18&&position.y>2.8&&Math.max(scale.x,scale.z)>3){
    // Only the thin, vertical comic face and its matching rear-boundary frame
    // may sit above the low walls. No horizontal roof/canopy exception.
    const near=(a,b)=>Math.abs(a-b)<.001;
    const signFace=o.material.name.startsWith('open cafe directory ')&&near(scale.x,7.2)&&near(scale.y,2.7)&&near(scale.z,.025);
    const signFrame=near(scale.x,7.46)&&near(scale.y,2.94)&&near(scale.z,.15);
    assert(signFace||signFrame,'no high roof, canopy or wall hides an open cafe');
    assert(near(position.y,3.3));assert(Math.abs(position.x)>31.2&&Math.abs(position.x)<31.4,'sign remains on rear boundary');
    assert(near(position.z,-8)||near(position.z,10));
    const up=new THREE.Vector3(0,1,0).applyQuaternion(rotation);assert(near(up.y,1),'sign plane stays vertical');
  }}});assert.equal(studyRoofs,1);plaza.dispose();
});
test('large plaza movement cannot tunnel through study building or open cafe furniture, gardens, fountain or bench backs',async()=>{
  const {PLAZA_ENTRY,PLAZA_COLLIDERS,isWalkableInZone,nearestWalkable}=await import('../../public/city/interior/world.js');
  for(const collider of PLAZA_COLLIDERS){const start=nearestWalkable({x:collider.x,z:collider.z+6},.32,'plaza'),p=moveWithCollisions(start,0,-1000,.32,'plaza');assert.ok(isWalkableInZone(p,'plaza'),collider.id);}
  let p=PLAZA_ENTRY;for(let i=0;i<100;i++){p=moveWithCollisions(p,2.1,-1.4,.32,'plaza');assert.ok(isWalkableInZone(p,'plaza'));}
});

test('open cafe seats face their tables and are not blocked by invented shop bodies',async()=>{
  const {OPEN_CAFE_AREAS,OPEN_CAFE_TABLES,OPEN_CAFE_COUNTERS,OPEN_CAFE_SEATS,PLAZA_COLLIDERS,PLAZA_ENTRY,isWalkableInZone,clearLine}=await import('../../public/city/interior/world.js');
  assert.equal(OPEN_CAFE_AREAS.length,4);assert.equal(PLAZA_COLLIDERS.filter(c=>c.id==='study-building').length,1);
  for(const area of OPEN_CAFE_AREAS){assert(!PLAZA_COLLIDERS.some(c=>c.id===area.id));assert(isWalkableInZone(area.target,'plaza'));assert.equal(OPEN_CAFE_TABLES.filter(t=>t.areaId===area.id).length,area.id==='east-1'?2:area.id==='west-2'?4:6);assert.equal(OPEN_CAFE_SEATS.filter(t=>t.areaId===area.id).length,['east-1','west-2'].includes(area.id)?16:12);}
  for(const counter of OPEN_CAFE_COUNTERS)assert(!isWalkableInZone(counter,'plaza'),counter.id);
  for(const seat of OPEN_CAFE_SEATS){const table=OPEN_CAFE_TABLES.find(t=>t.id===seat.tableId);assert(isWalkableInZone(seat,'plaza'),seat.id);assert(Math.sin(seat.rotation)*(table.x-seat.x)+Math.cos(seat.rotation)*(table.z-seat.z)>0,seat.id+' faces table');const path=findPath(PLAZA_ENTRY,seat,.32,'plaza');let previous=PLAZA_ENTRY;for(const next of path){assert(clearLine(previous,next,.32,'plaza'));previous=next;}assert(path.length);}
});

test('regional themes have different architecture, with all backdrop geometry outside the shared walkable footprint',async()=>{
  const {buildPlazaGeometryScene}=await import('../../public/city/interior/scene.js');
  const scenes=['pangyo-east','pangyo-west'].map(regionId=>buildPlazaGeometryScene({textures:false,regionId}));
  const signature=plaza=>{const result=[];plaza.scene.traverse(o=>{if(o.isInstancedMesh)result.push([o.geometry.type,o.count,...o.instanceMatrix.array]);});return JSON.stringify(result);};
  try{
    assert.equal(scenes[0].theme,'urban-station');assert.equal(scenes[1].theme,'garden-neighborhood');assert.notEqual(signature(scenes[0]),signature(scenes[1]),'architectural transforms and shapes differ, not just color');
    assert(Object.keys(scenes[0].materials).includes('east distant glass skyline'));assert(Object.keys(scenes[1].materials).includes('west rolling green hills'));
    for(const plaza of scenes){
      assert.equal(plaza.scene.userData.regionId,plaza.regionId);assert.equal(plaza.stats.boundaryWallCount,20);assert.equal(plaza.stats.openCafeCount,4);assert.equal(plaza.stats.seatCount,68);assert.ok(plaza.stats.staticDrawCalls<75);assert.ok(plaza.stats.staticInstances<1900);
      let scenery=0;const matrix=new THREE.Matrix4();plaza.scene.traverse(o=>{if(!o.isInstancedMesh||o.userData.role!=='backdrop')return;o.geometry.computeBoundingBox();for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);const box=o.geometry.boundingBox.clone().applyMatrix4(matrix);assert(box.max.x<=-33||box.min.x>=33||box.max.z<=-24||box.min.z>=24,`${plaza.regionId}: ${o.name} must stay outside navigation`);scenery++;}});assert.equal(scenery,plaza.stats.backdropInstances);assert(scenery>50);
    }
  }finally{scenes.forEach(p=>p.dispose());}
});

test('all low cafe boundaries render exactly over shared colliders and keep broad entrances and every route open',async()=>{
  const {buildPlazaGeometryScene}=await import('../../public/city/interior/scene.js');
  const {OPEN_CAFE_AREAS,OPEN_CAFE_BOUNDARIES,PLAZA_COLLIDERS,PLAZA_ENTRY,PLAZA_SEATS,PLAZA_INTERACTABLES,STUDY_PORTAL,cafeLocalPoint,isWalkableInZone,clearLine}=await import('../../public/city/interior/world.js');
  assert.equal(OPEN_CAFE_BOUNDARIES.length,20);
  for(const area of OPEN_CAFE_AREAS){
    const walls=OPEN_CAFE_BOUNDARIES.filter(w=>w.areaId===area.id);assert.equal(walls.length,5);assert(walls.filter(w=>w.part!=='back').every(w=>w.height<=.72));
    for(const wall of walls){assert(PLAZA_COLLIDERS.some(c=>c.id===wall.id));assert(!isWalkableInZone(wall,'plaza'));}
    // A 7.4 m opening has no threshold or invisible front facade.
    for(const x of [-3.3,0,3.3])assert(isWalkable(cafeLocalPoint(area,x,5.25),.32,OPEN_CAFE_BOUNDARIES,'plaza'),area.id+' wall opening');
    for(const x of [-3.3,0,3.3])assert(clearLine(cafeLocalPoint(area,x,7.1),cafeLocalPoint(area,x,3.8),.32,'plaza'),area.id+' clear entrance approach');
  }
  for(const regionId of ['pangyo-east','pangyo-west']){
    const plaza=buildPlazaGeometryScene({textures:false,regionId}),rendered=new Map(),matrix=new THREE.Matrix4();
    plaza.scene.traverse(o=>{if(!o.isInstancedMesh)return;o.geometry.computeBoundingBox();for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);const box=o.geometry.boundingBox.clone().applyMatrix4(matrix);if(o.userData.role==='cafe-boundary'){const wall=OPEN_CAFE_BOUNDARIES.find(w=>Math.abs((box.min.x+box.max.x)/2-w.x)<1e-4&&Math.abs((box.min.z+box.max.z)/2-w.z)<1e-4);assert(wall,o.name);assert(Math.abs(box.max.x-box.min.x-wall.width)<1e-4);assert(Math.abs(box.max.z-box.min.z-wall.depth)<1e-4);assert(box.min.y>=-1e-6&&box.max.y<=wall.height+1e-4);rendered.set(wall.id,(rendered.get(wall.id)||0)+1);}
      // Unlike distant skyline silhouettes, there can be no overhead over a café.
      if(o.userData.role!=='backdrop'&&box.min.y>2.8)for(const area of OPEN_CAFE_AREAS){const overlaps=box.max.x>area.x-6.1&&box.min.x<area.x+6.1&&box.max.z>area.z-6.2&&box.min.z<area.z+6.2;assert(!(overlaps&&Math.min(box.max.x-box.min.x,box.max.z-box.min.z)>1.5),`${regionId}: no café roof or awning`);}
    }});
    assert.equal(rendered.size,20);assert([...rendered.values()].every(count=>count===2),'each shared wall has one solid body and matching cap');plaza.dispose();
  }
  for(const target of [...PLAZA_SEATS,...PLAZA_INTERACTABLES,STUDY_PORTAL.door]){assert(isWalkableInZone(target,'plaza'),target.id);const path=findPath(PLAZA_ENTRY,target,.32,'plaza');assert(path.length,target.id);let previous=PLAZA_ENTRY;for(const next of path){assert(clearLine(previous,next,.32,'plaza'),target.id);previous=next;}assert(Math.hypot(previous.x-target.x,previous.z-target.z)<.02);}
});
