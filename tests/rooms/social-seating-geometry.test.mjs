import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../public/city/vendor/three.module.js';
import {buildPlazaGeometryScene} from '../../public/city/interior/scene.js';
import {AVATAR_RADIUS,OPEN_CAFE_AREAS,OPEN_CAFE_TABLES,OPEN_CAFE_SEATS,PLAZA_SEATS,PLAZA_BENCH_SEATS,PLAZA_ENTRY,PLAZA_INTERACTABLES,STUDY_PORTAL,isWalkableInZone,findPath,clearLine,cafeLocalPoint} from '../../public/city/interior/world.js';

test('concepts provide twelve pair tables, four group tables and two genuine eight-seat tables',()=>{
  assert.equal(OPEN_CAFE_TABLES.filter(t=>t.capacity===2).length,12);
  assert.equal(OPEN_CAFE_TABLES.filter(t=>t.capacity===4).length,4);
  assert.equal(OPEN_CAFE_TABLES.filter(t=>t.capacity===8).length,2);
  assert.equal(PLAZA_SEATS.length,68);assert.equal(new Set(PLAZA_SEATS.map(s=>s.id)).size,68);
  for(const table of OPEN_CAFE_TABLES){const seats=OPEN_CAFE_SEATS.filter(s=>s.tableId===table.id);assert.equal(seats.length,table.capacity);assert.match(table.id,/-v2-table-/);for(const seat of seats){assert(Math.sin(seat.rotation)*(table.x-seat.x)+Math.cos(seat.rotation)*(table.z-seat.z)>0,seat.id);}}
});
test('all seats have body clearance, collision-free approach and exact path endpoint',()=>{
  for(const [i,seat] of PLAZA_SEATS.entries()){
    assert(isWalkableInZone(seat,'plaza'),seat.id);
    for(const other of PLAZA_SEATS.slice(i+1))assert(Math.hypot(seat.x-other.x,seat.z-other.z)>=AVATAR_RADIUS*2+.15,`${seat.id} / ${other.id}`);
  }
  for(const target of [...PLAZA_SEATS,...PLAZA_INTERACTABLES,STUDY_PORTAL.door]){
    const path=findPath(PLAZA_ENTRY,target,AVATAR_RADIUS,'plaza');assert(path.length,target.id);let from=PLAZA_ENTRY;
    for(const point of path){assert(clearLine(from,point,AVATAR_RADIUS,'plaza'),target.id);from=point;}
    assert(Math.hypot(from.x-target.x,from.z-target.z)<.001,target.id);
  }
  for(const area of OPEN_CAFE_AREAS)for(const x of [-3.3,0,3.3])assert(clearLine(cafeLocalPoint(area,x,7.1),cafeLocalPoint(area,x,3.8),AVATAR_RADIUS,'plaza'));
});
test('each three-person bench preserves old coordinates and adds one distinct center seat',()=>{
  for(let i=0;i<4;i++){const seats=PLAZA_BENCH_SEATS.filter(s=>s.tableId===`plaza-bench-${i+1}`);assert.equal(seats.length,3);assert.equal(seats[0].id,`plaza-bench-${i+1}-seat-1`);assert.equal(seats[1].id,`plaza-bench-${i+1}-seat-2`);assert(Math.abs(seats[0].x-seats[2].x+.85)<1e-8);assert(Math.abs(seats[1].x-seats[2].x-.85)<1e-8);assert(seats.every(s=>s.rotation===Math.PI));}
});
test('both regional scenes render an independent non-overlapping hit box for every canonical seat',()=>{
  for(const regionId of ['pangyo-east','pangyo-west']){const room=buildPlazaGeometryScene({textures:false,regionId});try{
    room.scene.updateMatrixWorld();const hits=room.interactables.filter(o=>o.userData.type==='seat');assert.equal(hits.length,68);
    for(const seat of PLAZA_SEATS){const hit=hits.find(o=>o.userData.seatId===seat.id);assert(hit);assert.equal(hit.position.x,seat.x);assert.equal(hit.position.z,seat.z);}
    const boxes=hits.map(h=>new THREE.Box3().setFromObject(h));for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)assert(!boxes[i].intersectsBox(boxes[j]),`${hits[i].userData.seatId} / ${hits[j].userData.seatId}`);
    assert.equal(room.stats.studyBuildingCount,1);assert.equal(room.stats.openCafeCount,4);
  }finally{room.dispose();}}
});
