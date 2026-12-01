import { OPEN_CAFE_AREAS, PLAZA_SEATS, cafeLocalPoint, clearLine, isWalkableInZone } from './world.js';
import { getRegionalCafeConcept } from './regional-cafe-concepts.js';

// Client-only scenery, never a participant, seat lease, or source of chat messages.
export const NPC_CAPACITY = 8;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const point = (x,z) => ({x,z});
// The central service aisle is clear in all three canonical table layouts.
// Stops face the counter or a table, never a chair or the public entrance.
const STAFF_STOPS = [
  {x:0,z:-3.5,pause:1.8,face:Math.PI},
  {x:0,z:-.9},
  {x:.3,z:1.15,pause:1.2,face:Math.PI/2},
  {x:0,z:3.9,pause:.8,face:0},
  {x:-.3,z:1.15,pause:1.4,face:-Math.PI/2},
  {x:0,z:-.9},
];
function turnToward(actor,rotation,dt){
  const delta=Math.atan2(Math.sin(rotation-actor.rotation),Math.cos(rotation-actor.rotation));
  actor.rotation+=Math.max(-2.8*dt,Math.min(2.8*dt,delta));
  return Math.abs(delta);
}
function seatClearSegment(a,b){
  const dx=b.x-a.x,dz=b.z-a.z,lengthSquared=dx*dx+dz*dz;
  return PLAZA_SEATS.every(s=>{
    const t=lengthSquared?Math.max(0,Math.min(1,((s.x-a.x)*dx+(s.z-a.z)*dz)/lengthSquared)):0;
    return Math.hypot(a.x+t*dx-s.x,a.z+t*dz-s.z)>.9;
  });
}
export function createPlazaNpcs({regionId='pangyo-west',zoneId='plaza'}={}) {
  let disposed=false,enabled=true;
  const actors=zoneId!=='plaza'?[]:OPEN_CAFE_AREAS.map((area,i)=>{
    const route=STAFF_STOPS.map(stop=>({...cafeLocalPoint(area,stop.x,stop.z),pause:stop.pause||0,face:(stop.face??0)+area.rotation}));
    const start=(i+(regionId==='pangyo-east'?2:0))%route.length;
    const next=(start+1)%route.length;
    return {
      id:`local-npc:${regionId}:staff:${area.id}`,isNpc:true,role:'staff',areaId:area.id,
      name:`NPC · ${getRegionalCafeConcept(regionId,area.id).name} 직원`,
      line:`${getRegionalCafeConcept(regionId,area.id).tagline}. 어서 오세요!`,
      x:route[start].x,z:route[start].z,
      rotation:Math.atan2(route[next].x-route[start].x,route[next].z-route[start].z),
      avatar:{color:['mint','cream','coral','sky'][i],hair:i%2?'bun':'short',accessory:'none'},
      action:'idle',seed:i*1.7,moving:false,yielding:false,route,next,speed:.72+i*.035,
      pauseRemaining:0,stopFacing:route[start].face,
    };
  });
  function walker(role,name,line,route,speed,seed,avatar){actors.push({id:`local-npc:${regionId}:${role}:${seed}`,isNpc:true,role,name:`NPC · ${name}`,line,...route[0],rotation:0,avatar,action:'idle',seed,moving:false,yielding:false,route,next:1,speed});}
  if(zoneId==='plaza'){
    // Keep the existing northern city walk and garden jogging loops. New walks
    // use separate northern/southern strips, away from cafe mouths and entry.
    if(regionId==='pangyo-east'){
      walker('comic','길찾기 달인','도를 아십니까? 저는 출근길도 헷갈려요.',[point(6,-12),point(16,-12),point(16,-8),point(6,-8)],.65,7,{color:'violet',hair:'short',accessory:'glasses'});
      walker('commuter','출근길 직장인','커피 향을 따라 출근하는 중이에요.',[point(-16,-12),point(-6,-12),point(-6,-8),point(-16,-8)],1.05,12,{color:'sky',hair:'short',accessory:'glasses'});
      walker('commuter','점심 산책 직장인','잠깐 걸으니 새 아이디어가 떠오르네요.',[point(-6,19),point(-16,19),point(-16,15),point(-6,15)],.95,13,{color:'cream',hair:'bun',accessory:'none'});
      walker('walker','커피 산책 주민','커피 한 잔과 도시 산책, 딱 좋아요.',[point(6,15),point(16,15),point(16,19),point(6,19)],.8,14,{color:'coral',hair:'short',accessory:'none'});
    }else{
      for(const side of [-1,1]){
        walker('jogger',side<0?'아침 조깅 주민':'공원 조깅 주민','오늘도 내 속도로 한 바퀴! 편안한 산책 되세요.',[point(side*5.8,-10),point(side*16,-10),point(side*16,16),point(side*5.8,16)],2.1,side+10,{preset:'power-fit',outfit:side<0?'sage':'clay'});
        walker('walker',side<0?'숲길 산책 주민':'바람 쐬는 주민',side<0?'천천히 걸으며 나무 그늘을 즐겨요.':'바람이 좋네요. 잠깐 쉬어 가세요.',[point(side*7,18),point(side*16,18),point(side*16,20),point(side*7,20)],side<0?.75:.85,side+16,{color:side<0?'mint':'cream',hair:side<0?'bun':'short',accessory:'none'});
      }
    }
  }
  if(actors.length>NPC_CAPACITY)throw new Error('NPC capacity exceeded');
  // Validate authored routes once. No A*, randomness, timers or allocations of paths per frame.
  for(const a of actors){if(!isWalkableInZone(a,'plaza',.44))throw new Error('Invalid NPC placement');if(a.route&&!a.route.every((p,i)=>clearLine(p,a.route[(i+1)%a.route.length],.5,'plaza')&&seatClearSegment(p,a.route[(i+1)%a.route.length])))throw new Error('Invalid NPC route');}
  function tick(dt,{users=[],reducedMotion=false,paused=false,hidden=false}={}){
    if(disposed||!enabled)return [];
    dt=Math.max(0,Math.min(Number(dt)||0,.05));const frozen=paused||hidden||reducedMotion;
    for(const a of actors){
      a.moving=false;
      const near=users.some(p=>distance(a,p)<(a.yielding?1.3:.9));a.yielding=near;
      if(frozen||near)continue;
      if(a.role==='staff'&&a.pauseRemaining>0){
        a.pauseRemaining=Math.max(0,a.pauseRemaining-dt);
        turnToward(a,a.stopFacing,dt);
        continue;
      }
      const goal=a.route[a.next],length=distance(a,goal),step=Math.min(length,a.speed*dt);
      if(length<.001){
        if(a.role==='staff'){a.pauseRemaining=goal.pause;a.stopFacing=goal.face;}
        a.next=(a.next+1)%a.route.length;continue;
      }
      const next={x:a.x+(goal.x-a.x)/length*step,z:a.z+(goal.z-a.z)/length*step};
      if(users.some(p=>distance(next,p)<1.4||(Number.isFinite(p.targetX)&&distance(next,{x:p.targetX,z:p.targetZ})<1.4)))continue;
      // Route segments were validated; the seat guard also protects future furniture edits.
      if(PLAZA_SEATS.some(s=>distance(next,s)<.9))continue;
      const facing=Math.atan2(goal.x-a.x,goal.z-a.z);
      if(a.role==='staff'){
        if(turnToward(a,facing,dt)>.35)continue;
      }else a.rotation=facing;
      a.x=next.x;a.z=next.z;a.moving=step>0;
    }
    return actors.filter(a=>!a.yielding);
  }
  return {actors,tick,list(){return disposed||!enabled?[]:actors.map(({id,name,role,line,areaId,x,z})=>({id,name,role,line,areaId,x,z}));},setVisible(value){enabled=Boolean(value);},get visible(){return enabled&&!disposed;},dispose(){disposed=true;actors.length=0;}};
}
