import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlazaNpcs, NPC_CAPACITY } from '../../public/city/interior/plaza-npcs.js';
import { createNpcMarkers } from '../../public/city/interior/npc-markers.js';
import { createAvatarSystem } from '../../public/city/interior/avatar.js';
import { isWalkableInZone, PLAZA_SEATS, clearLine, OPEN_CAFE_AREAS } from '../../public/city/interior/world.js';
import * as THREE from '../../public/city/vendor/three.module.js';
const positions = npcs => npcs.actors.map(({x,z,rotation})=>({x,z,rotation}));
test('eight regional staff identities, modest regional caps and no study actors',()=>{
  const ids=new Set(),lines=new Set();for(const regionId of ['pangyo-east','pangyo-west']){const n=createPlazaNpcs({regionId});assert.equal(n.actors.length,NPC_CAPACITY);for(const a of n.actors.filter(a=>a.role==='staff')){ids.add(a.id);lines.add(a.line);}assert(n.actors.every(a=>a.isNpc&&a.name.startsWith('NPC · ')));}assert.equal(ids.size,8);assert.equal(lines.size,8);assert.equal(createPlazaNpcs({zoneId:'study'}).list().length,0);
});
test('all eight staff repeatedly patrol their own cafes with safe routes and smooth turns',()=>{
  const measurements=[];
  for(const regionId of ['pangyo-east','pangyo-west']){
    const n=createPlazaNpcs({regionId}),staff=n.actors.filter(a=>a.role==='staff');
    const stats=new Map(staff.map(a=>[a,{distance:0,paused:0,stops:new Set(),minZ:Infinity,maxZ:-Infinity}]));
    for(const a of n.actors)for(const [i,p] of a.route.entries())assert(clearLine(p,a.route[(i+1)%a.route.length],.5,'plaza'));
    // Fifteen minutes catches repeated return trips, pauses, and any stuck waypoint.
    for(let i=0;i<18000;i++){
      const previous=positions(n);n.tick(.05);
      for(const [j,a] of n.actors.entries()){
        assert(isWalkableInZone(a,'plaza',.44));
        assert(PLAZA_SEATS.every(s=>Math.hypot(a.x-s.x,a.z-s.z)>.9));
        if(a.role!=='staff')continue;
        const area=OPEN_CAFE_AREAS.find(area=>area.id===a.areaId),dx=a.x-area.x,dz=a.z-area.z;
        const localX=Math.cos(area.rotation)*dx-Math.sin(area.rotation)*dz;
        const localZ=Math.sin(area.rotation)*dx+Math.cos(area.rotation)*dz;
        assert(Math.abs(localX)<5.5&&localZ>-5.5&&localZ<4.5,'staff stays inside own cafe');
        const stat=stats.get(a),step=Math.hypot(a.x-previous[j].x,a.z-previous[j].z);
        stat.distance+=step;stat.minZ=Math.min(stat.minZ,localZ);stat.maxZ=Math.max(stat.maxZ,localZ);
        assert(step<=a.speed*.05+1e-9);
        assert(Math.abs(Math.atan2(Math.sin(a.rotation-previous[j].rotation),Math.cos(a.rotation-previous[j].rotation)))<=2.8*.05+1e-9);
        if(a.pauseRemaining>0){stat.paused++;stat.stops.add(a.next);assert(!a.moving);}
        if(i===399)assert(stat.distance>6,'visible travel within first twenty seconds');
      }
    }
    for(const [a,stat] of stats){assert(stat.distance>350);assert(stat.paused>100);assert.equal(stat.stops.size,4);assert(stat.maxZ-stat.minZ>7);measurements.push({id:a.id,meters:+stat.distance.toFixed(1)});}
  }
  assert.equal(measurements.length,8);
});
test('staff waits for avatars and navigation targets, hides on overlap without pushing, then resumes',()=>{
  for(const regionId of ['pangyo-east','pangyo-west']){
    for(let index=0;index<4;index++){
      const n=createPlazaNpcs({regionId}),a=n.actors.filter(a=>a.role==='staff')[index];
      const before={x:a.x,z:a.z},goal=a.route[a.next],length=Math.hypot(goal.x-a.x,goal.z-a.z);
      const obstacle={x:a.x+(goal.x-a.x)/length*1.1,z:a.z+(goal.z-a.z)/length*1.1};
      for(let i=0;i<60;i++)n.tick(.05,{users:[obstacle]});
      assert.equal(a.x,before.x);assert.equal(a.z,before.z);
      const targetUser={x:0,z:17,targetX:obstacle.x,targetZ:obstacle.z},targetBefore={...targetUser};
      for(let i=0;i<60;i++)n.tick(.05,{users:[targetUser]});
      assert.equal(a.x,before.x);assert.equal(a.z,before.z);assert.deepEqual(targetUser,targetBefore);
      const overlap={x:a.x,z:a.z};assert(!n.tick(.05,{users:[overlap]}).includes(a));assert.deepEqual(overlap,before);
      assert(n.tick(.05,{users:[]}).includes(a));
      for(let i=0;i<100;i++)n.tick(.05);
      assert(Math.hypot(a.x-before.x,a.z-before.z)>.5);
    }
  }
});
test('walkers yield before contact and interruption never catches up elapsed time',()=>{
 const n=createPlazaNpcs(),walker=n.actors.find(a=>a.role==='jogger'),before={x:walker.x,z:walker.z};n.tick(.05,{users:[{x:walker.x,z:walker.z+1}]});assert.equal(walker.x,before.x);assert.equal(walker.z,before.z);
 for(const options of [{paused:true},{hidden:true},{reducedMotion:true}]){const p=positions(n);for(let i=0;i<10;i++)n.tick(100,options);assert.deepEqual(positions(n),p);}
 const p=positions(n);n.setVisible(false);assert.deepEqual(n.tick(100),[]);assert.deepEqual(n.list(),[]);assert.deepEqual(positions(n),p);n.setVisible(true);n.tick(100);assert(Math.hypot(walker.x-before.x,walker.z-before.z)<=2.1*.05+.001);n.dispose();n.dispose();assert.deepEqual(n.list(),[]);assert.deepEqual(n.tick(.05),[]);
});
test('low-only NPC render resources stay bounded and release exactly once',()=>{
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(44,1.6,.1,240);camera.position.set(12,51,55);camera.lookAt(0,0,-1);camera.updateMatrixWorld();
 const n=createPlazaNpcs(),avatars=createAvatarSystem(scene,{capacity:NPC_CAPACITY,detailedLimit:0}),markers=createNpcMarkers(scene);const visible=avatars.update(n.tick(.016),camera,0,false,'low');markers.update(visible);
 assert.equal(avatars.stats().detailed,0);assert.equal(avatars.stats().poolOverflows,0);assert.equal(visible.length,NPC_CAPACITY);
 const geometries=new Set(),materials=new Set(),buffers=new Set();let calls=0,triangles=0;scene.traverse(o=>{if(o.geometry){geometries.add(o.geometry);for(const a of Object.values(o.geometry.attributes))buffers.add(a.array.buffer);if(o.geometry.index)buffers.add(o.geometry.index.array.buffer);}if(o.material)materials.add(o.material);if(o.isInstancedMesh){buffers.add(o.instanceMatrix.array.buffer);if(o.instanceColor)buffers.add(o.instanceColor.array.buffer);if(o.count){calls++;triangles+=o.count*(o.geometry.index?.count||o.geometry.attributes.position.count)/3;}}});
 assert.equal(calls,3);assert(triangles<16000);assert.equal(materials.size,2);assert([...materials].every(m=>!m.map));assert([...buffers].reduce((n,b)=>n+b.byteLength,0)<60000);
 const counts=new Map();for(const g of geometries){counts.set(g,0);g.addEventListener('dispose',()=>counts.set(g,counts.get(g)+1));}avatars.dispose();markers.dispose();avatars.dispose();markers.dispose();assert([...counts.values()].every(n=>n===1));assert.equal(scene.children.length,0);
});
test('four regional roamers have disjoint routes clear of entrances and seating',()=>{
  const segmentDistance=(p,a,b)=>{const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/l)):0;return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);};
  for(const regionId of ['pangyo-east','pangyo-west']){
    const n=createPlazaNpcs({regionId}),roamers=n.actors.filter(a=>a.role!=='staff');
    assert.equal(NPC_CAPACITY,8);assert.equal(roamers.length,4);assert.equal(new Set(n.actors.map(a=>a.id)).size,8);
    assert.deepEqual(roamers.map(a=>a.role).sort(),regionId==='pangyo-east'?['comic','commuter','commuter','walker']:['jogger','jogger','walker','walker']);
    // Dense route sampling checks spacing including segment interiors, not just corners.
    for(const [index,a] of roamers.entries())for(const [i,start] of a.route.entries()){
      const end=a.route[(i+1)%a.route.length];
      for(let step=0;step<=100;step++){
        const p={x:start.x+(end.x-start.x)*step/100,z:start.z+(end.z-start.z)*step/100};
        assert(isWalkableInZone(p,'plaza',.5));assert(PLAZA_SEATS.every(s=>Math.hypot(p.x-s.x,p.z-s.z)>.9));
        for(const door of [...OPEN_CAFE_AREAS.map(area=>area.door),{x:0,z:-15.5},{x:0,z:17}])assert(Math.hypot(p.x-door.x,p.z-door.z)>2);
        for(const other of roamers.slice(index+1))for(const [j,c] of other.route.entries())assert(segmentDistance(p,c,other.route[(j+1)%other.route.length])>=1.4);
      }
    }
  }
});
test('every added roaming actor yields to visitors and destination targets, then resumes',()=>{
  for(const regionId of ['pangyo-east','pangyo-west'])for(let index=4;index<8;index++){
    const n=createPlazaNpcs({regionId}),a=n.actors[index],before={x:a.x,z:a.z},goal=a.route[a.next],length=Math.hypot(goal.x-a.x,goal.z-a.z);
    const obstacle={x:a.x+(goal.x-a.x)/length*1.1,z:a.z+(goal.z-a.z)/length*1.1};
    for(const user of [obstacle,{x:0,z:17,targetX:obstacle.x,targetZ:obstacle.z}]){
      const copy={...user};for(let i=0;i<100;i++)n.tick(.05,{users:[user]});
      assert.deepEqual({x:a.x,z:a.z},before);assert.deepEqual(user,copy);
    }
    assert(!n.tick(.05,{users:[before]}).includes(a));assert(n.tick(.05,{users:[]}).includes(a));
    for(let i=0;i<100;i++)n.tick(.05);assert(Math.hypot(a.x-before.x,a.z-before.z)>.5);
  }
});
