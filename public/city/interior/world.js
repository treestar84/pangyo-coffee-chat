import { STUDY_ZONE_ID } from './regions.js';

/** Renderer-independent geometry. Regions share presence; zoneId selects the visible floor plan. */
export const ROOM_BOUNDS = Object.freeze({ minX: -11, maxX: 11, minZ: -8, maxZ: 8 });
export const ENTRY = Object.freeze({ x: 0, z: 6.8 });
export const AVATAR_RADIUS = 0.32;
export const MOVE_SPEED = 3.4;
export const TABLES = Object.freeze([
  { id: 'table-oat', x: -6.8, z: 2.5, radius: 0.95, kind: 'round' },
  { id: 'table-moss', x: -2.4, z: 2.5, radius: 0.95, kind: 'round' },
  { id: 'table-clay', x: 2.0, z: 2.5, radius: 0.95, kind: 'round' },
  { id: 'table-window', x: 7.1, z: 2.8, radius: 1.05, kind: 'round' },
  { id: 'table-lounge', x: 7.1, z: -2.4, radius: 0.9, kind: 'round' },
  { id: 'table-shared', x: 0.7, z: -3.7, width: 4.8, depth: 1.6, kind: 'long' },
].map(Object.freeze));
const seats = [];
for (const t of TABLES) {
  if (t.kind === 'round') {
    for (const [i, a] of [0, Math.PI].entries()) {
      const distance = t.radius + 0.72;
      seats.push({ id: `${t.id}-seat-${i + 1}`, tableId: t.id, x: +(t.x + Math.cos(a) * distance).toFixed(3), z: +(t.z + Math.sin(a) * distance).toFixed(3), rotation: Math.atan2(Math.sin(-a - Math.PI / 2), Math.cos(-a - Math.PI / 2)), label: '둘이 마주 보는 자리' });
    }
  } else {
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) seats.push({ id: `${t.id}-${side === -1 ? 'back' : 'front'}-${i + 1}`, tableId: t.id, x: t.x + (i - 1) * 1.5, z: t.z + side * 1.55, rotation: side === 1 ? Math.PI : 0, label: '함께 앉는 큰 테이블' });
  }
}
export const SEATS = Object.freeze(seats.map(Object.freeze));
export const COLLIDERS = Object.freeze([
  { id: 'coffee-bar', type: 'box', x: -6.05, z: -5.85, width: 8.4, depth: 1.7 },
  { id: 'back-shelf', type: 'box', x: -6.15, z: -7.5, width: 8.5, depth: 0.7 },
  { id: 'right-lounge', type: 'box', x: 10.0, z: -2.4, width: 1.5, depth: 4.2 },
  { id: 'right-window-bench', type: 'box', x: 10.0, z: 2.8, width: 1.5, depth: 4.1 },
  { id: 'plant-entry-left', type: 'circle', x: -9.7, z: 6.35, radius: 0.64 },
  { id: 'plant-back-right', type: 'circle', x: 8.8, z: -6.5, radius: 0.68 },
  { id: 'plant-left', type: 'circle', x: -9.8, z: -1.5, radius: 0.55 },
  ...TABLES.map(t => t.kind === 'round' ? { id: t.id, type: 'circle', x: t.x, z: t.z, radius: t.radius } : { id: t.id, type: 'box', x: t.x, z: t.z, width: t.width, depth: t.depth }),
].map(Object.freeze));
export const INTERACTABLES = Object.freeze([
  { id: 'coffee-bar', type: 'coffee', x: -5.7, z: -4.25, radius: 2.0, label: '커피 한 잔' },
  { id: 'community-board', type: 'invite', x: 5.5, z: -6.7, radius: 2.0, label: '광장에 인사' },
].map(Object.freeze));
// The shared outdoor footprint is exactly 9 times the original 22 × 16 cafe floor.
export const PLAZA_BOUNDS = Object.freeze({ minX: -33, maxX: 33, minZ: -24, maxZ: 24 });
export const PLAZA_ENTRY = Object.freeze({ x: 0, z: 17 });
export const CAFE_EXIT = Object.freeze({ x: 0, z: 7.25 });
// Four permanent roofless café areas share the plaza's floor and presence zone.
export const PORTAL_PAGE_SIZE = 4;
export const STUDY_PORTAL = Object.freeze({id:STUDY_ZONE_ID,kind:'study',zoneId:STUDY_ZONE_ID,name:'스터디 카페',side:'north',x:0,z:-20,width:18,depth:7,rotation:0,door:Object.freeze({x:0,z:-15.5}),position:Object.freeze({x:0,z:-15.5})});
export const getStudyPortal = () => STUDY_PORTAL;
export const OPEN_CAFE_AREAS = Object.freeze([-1,1].flatMap(side=>[-8,10].map((z,index)=>{
  const x=side*25.3,rotation=side===-1?Math.PI/2:-Math.PI/2;
  const target=Object.freeze({x:side*21.5,z});
  return Object.freeze({id:`${side===-1?'west':'east'}-${index+1}`,kind:'open',zoneId:'plaza',side:side===-1?'west':'east',x,z,width:12.4,depth:13,rotation,door:target,position:target,target});
})));
// Compatibility export: these are open seating areas, no longer closed shop bodies.
export const PLAZA_STOREFRONTS = OPEN_CAFE_AREAS;
export function cafeLocalPoint(area,x,z){return {x:+(area.x+Math.cos(area.rotation)*x+Math.sin(area.rotation)*z).toFixed(3),z:+(area.z-Math.sin(area.rotation)*x+Math.cos(area.rotation)*z).toFixed(3)};}
// Low, opaque boundary walls outline each roofless café. The 7.4 m front opening
// keeps its floor continuous with the plaza. Render and navigation use these same boxes.
// Both regional themes use this same canonical layout.
export const OPEN_CAFE_BOUNDARIES = Object.freeze(OPEN_CAFE_AREAS.flatMap(area=>[
  {part:'back',x:0,z:-6.05,width:13,depth:.24,height:1.16},
  {part:'left',x:-6.15,z:-.4,width:.24,depth:11.3,height:.72},
  {part:'right',x:6.15,z:-.4,width:.24,depth:11.3,height:.72},
  {part:'front-left',x:-4.925,z:5.25,width:2.45,depth:.24,height:.72},
  {part:'front-right',x:4.925,z:5.25,width:2.45,depth:.24,height:.72},
].map(w=>Object.freeze({id:`${area.id}-${w.part}-wall`,areaId:area.id,part:w.part,type:'box',...cafeLocalPoint(area,w.x,w.z),width:w.depth,depth:w.width,height:w.height}))));
// v2 IDs deliberately retire the original open-cafe leases when furniture moves.
// This renderer-free contract is also imported by the shared presence server.
export const CAFE_CONCEPTS = Object.freeze({
  'west-1': Object.freeze({name:'모던이라떼',subtitle:'모던 카페 · 2인 테이블 6개',kind:'pairs',theme:'modern'}),
  'west-2': Object.freeze({name:'그때그다방',subtitle:'옛날 다방 · 4인 테이블 4개',kind:'groups',theme:'dabang'}),
  'east-1': Object.freeze({name:'벼락치기',subtitle:'스터디 카페 · 8인 테이블 2개',kind:'communal',theme:'study'}),
  'east-2': Object.freeze({name:'쉼플',subtitle:'심플 카페 · 2인 테이블 6개',kind:'pairs',theme:'simple'}),
});
export const OPEN_CAFE_TABLES = Object.freeze(OPEN_CAFE_AREAS.flatMap(area=>{
  const concept=CAFE_CONCEPTS[area.id],layout=concept.kind==='communal'
    ? [-2.8,2.8].map(x=>({x,z:.35,kind:'long',localWidth:1.45,localDepth:5.8,capacity:8}))
    : [-3,3].flatMap(x=>(concept.kind==='groups'?[-1.8,2.6]:[-2.6,.05,2.7]).map(z=>({x,z,kind:'round',radius:concept.kind==='groups'?.8:.65,capacity:concept.kind==='groups'?4:2})));
  return layout.map((t,i)=>Object.freeze({...t,id:`${area.id}-v2-table-${i+1}`,areaId:area.id,localX:t.x,localZ:t.z,...cafeLocalPoint(area,t.x,t.z),rotation:area.rotation,...(t.kind==='long'?{width:t.localDepth,depth:t.localWidth}:{})}));
}));
export const OPEN_CAFE_COUNTERS = Object.freeze(OPEN_CAFE_AREAS.map(area=>Object.freeze({id:`${area.id}-counter`,areaId:area.id,...cafeLocalPoint(area,0,-4.9),width:1.4,depth:10,rotation:area.rotation})));
export const OPEN_CAFE_SEATS = Object.freeze(OPEN_CAFE_TABLES.flatMap(table=>{
  const area=OPEN_CAFE_AREAS.find(a=>a.id===table.areaId),offsets=table.kind==='long'
    ? [-1,1].flatMap(side=>[-2.1,-.7,.7,2.1].map(z=>({x:side*1.45,z,faceX:-side,faceZ:0})))
    : Array.from({length:table.capacity},(_,i)=>{const a=i*Math.PI*2/table.capacity,d=table.capacity===4?1.5:1.35;return {x:Math.cos(a)*d,z:Math.sin(a)*d,faceX:-Math.cos(a),faceZ:-Math.sin(a)};});
  return offsets.map((offset,i)=>{const angle=Math.atan2(offset.faceX,offset.faceZ)+area.rotation;return Object.freeze({id:`${table.id}-seat-${i+1}`,areaId:area.id,tableId:table.id,...cafeLocalPoint(area,table.localX+offset.x,table.localZ+offset.z),rotation:Math.atan2(Math.sin(angle),Math.cos(angle)),label:`${CAFE_CONCEPTS[area.id].name} · ${table.capacity}인 테이블 · ${i+1}번 자리`});});
}));
export const PLAZA_GARDENS = Object.freeze([-1,1].flatMap(side=>[-4,8].map(z=>Object.freeze({x:side*11,z,radius:2.8}))));
export const PLAZA_BENCHES = Object.freeze([-1,1].flatMap(side=>[-4,8].map(z=>Object.freeze({x:side*11,z:z+4.15,width:3.8,depth:.86}))));
// Lighting sits beside, never in, the broad front approaches of the four cafés.
export const PLAZA_LAMPS = Object.freeze([-1,1].flatMap(side=>[-16,1,18].map(z=>Object.freeze({id:`lamp-${side}-${z}`,type:'circle',x:side*20,z,radius:.25}))));
export const PLAZA_BENCH_SEATS = Object.freeze(PLAZA_BENCHES.flatMap((b,i)=>[-.85,.85,0].map((dx,j)=>Object.freeze({id:`plaza-bench-${i+1}-seat-${j+1}`,tableId:`plaza-bench-${i+1}`,x:b.x+dx,z:b.z,rotation:Math.PI,label:`나무 그늘 벤치 · 3인석 · ${j+1}번 자리`}))));
export const PLAZA_SEATS = Object.freeze([...PLAZA_BENCH_SEATS,...OPEN_CAFE_SEATS]);
export const PLAZA_COLLIDERS = Object.freeze([
  {id:'study-building',type:'box',x:STUDY_PORTAL.x,z:STUDY_PORTAL.z,width:STUDY_PORTAL.width,depth:STUDY_PORTAL.depth},
  ...OPEN_CAFE_BOUNDARIES,
  ...OPEN_CAFE_COUNTERS.map(counter=>({...counter,type:'box'})),
  ...OPEN_CAFE_TABLES.map(table=>table.kind==='long'?{id:table.id,type:'box',x:table.x,z:table.z,width:table.width,depth:table.depth}:{id:table.id,type:'circle',x:table.x,z:table.z,radius:table.radius}),
  {id:'welcome-plinth',type:'box',x:0,z:22,width:7,depth:.55},
  ...PLAZA_GARDENS.map((g,i)=>({id:`garden-${i}`,type:'circle',...g})),
  // Seat surfaces are walkable; the high bench back rails remain solid.
  ...PLAZA_BENCHES.map((b,i)=>({id:`bench-back-${i}`,type:'box',x:b.x,z:b.z+.53,width:b.width,depth:.12})),
  {id:'fountain',type:'circle',x:0,z:-1,radius:2.65},
  ...PLAZA_LAMPS,
].map(Object.freeze));
export const PLAZA_INTERACTABLES = Object.freeze(OPEN_CAFE_AREAS.map(area=>Object.freeze({id:`${area.id}-coffee`,areaId:area.id,type:'coffee',...cafeLocalPoint(area,0,-3.7),radius:1.15,label:'커피 한 잔'})));
const INTERIOR_WORLD = Object.freeze({bounds:ROOM_BOUNDS,entry:ENTRY,colliders:COLLIDERS,seats:SEATS,interactables:INTERACTABLES});
const PLAZA_WORLD = Object.freeze({bounds:PLAZA_BOUNDS,entry:PLAZA_ENTRY,colliders:PLAZA_COLLIDERS,seats:PLAZA_SEATS,interactables:PLAZA_INTERACTABLES});
export const getWorld = zoneId => zoneId === 'plaza' ? PLAZA_WORLD : INTERIOR_WORLD;
export const boundsForZone = zoneId => getWorld(zoneId).bounds;
export const entryForZone = zoneId => getWorld(zoneId).entry;
export const getZoneSeats = zoneId => getWorld(zoneId).seats;
export const seatsForZone = getZoneSeats;
/** Catalog order is canonical-ID order, not a claim about real geographic positions. */
function catalog(cafes){const seen=new Set();return (Array.isArray(cafes)?cafes:[]).filter(c=>{const id=c?.key??c?.id;if(typeof id!=='string'||!id||seen.has(id))return false;seen.add(id);return true;}).map(c=>({...c,key:c.key??c.id})).sort((a,b)=>a.key.localeCompare(b.key,'en'));}
export function getCafePortals(cafes){const rows=catalog(cafes);return OPEN_CAFE_AREAS.map((slot,index)=>{const group=rows.filter((_,i)=>i%PORTAL_PAGE_SIZE===index);return {...slot,index,arcadeIndex:index,name:CAFE_CONCEPTS[slot.id].name,concept:CAFE_CONCEPTS[slot.id],cafes:group,cafeCount:group.length,position:{...slot.position},target:{...slot.target}};});}
export function getPortalByCafe(cafes,id){const portal=getCafePortals(cafes).find(p=>p.cafes.some(c=>c.key===id));if(!portal)return null;const cafe=portal.cafes.find(c=>c.key===id);return {...portal,cafeId:id,name:cafe.name,cafe};}
export function clampPosition(position, radius = AVATAR_RADIUS, zoneId) {
  const {bounds,entry}=getWorld(zoneId);
  return {x:Math.max(bounds.minX+radius,Math.min(bounds.maxX-radius,Number.isFinite(position?.x)?position.x:entry.x)),z:Math.max(bounds.minZ+radius,Math.min(bounds.maxZ-radius,Number.isFinite(position?.z)?position.z:entry.z))};
}
export function isWalkable(position, radius = AVATAR_RADIUS, colliders, zoneId) {
  if(!Number.isFinite(position?.x)||!Number.isFinite(position?.z))return false;
  const p=clampPosition(position,radius,zoneId);if(Math.abs(p.x-position.x)>1e-6||Math.abs(p.z-position.z)>1e-6)return false;
  return !(colliders||getWorld(zoneId).colliders).some(c=>c.type==='circle'?Math.hypot(p.x-c.x,p.z-c.z)<c.radius+radius-1e-5:Math.hypot(Math.max(Math.abs(p.x-c.x)-c.width/2,0),Math.max(Math.abs(p.z-c.z)-c.depth/2,0))<radius-1e-5);
}
export const isWalkableInZone = (position,zoneId,radius=AVATAR_RADIUS) => isWalkable(position,radius,undefined,zoneId);
/** Swept substeps prevent tunnelling. A diagonal slide never bypasses the second axis collision. */
export function moveWithCollisions(from,dx,dz,radius=AVATAR_RADIUS,zoneId){
  const bounds=boundsForZone(zoneId);let p=clampPosition(from,radius,zoneId);if(!Number.isFinite(dx)||!Number.isFinite(dz))return p;
  dx=Math.max(bounds.minX-bounds.maxX,Math.min(bounds.maxX-bounds.minX,dx));dz=Math.max(bounds.minZ-bounds.maxZ,Math.min(bounds.maxZ-bounds.minZ,dz));
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(radius*.45)));
  for(let i=0;i<steps;i++){const candidate=clampPosition({x:p.x+dx/steps,z:p.z+dz/steps},radius,zoneId);if(isWalkableInZone(candidate,zoneId,radius)){p=candidate;continue;}const a={x:candidate.x,z:p.z};if(isWalkableInZone(a,zoneId,radius))p=a;const b={x:p.x,z:candidate.z};if(isWalkableInZone(b,zoneId,radius))p=b;}
  return p;
}
export function nearestWalkable(position,radius=AVATAR_RADIUS,zoneId){const p=clampPosition(position,radius,zoneId);if(isWalkableInZone(p,zoneId,radius))return p;for(let distance=.18;distance<=9;distance+=.18)for(let i=0;i<32;i++){const a=i/32*Math.PI*2,q=clampPosition({x:p.x+Math.cos(a)*distance,z:p.z+Math.sin(a)*distance},radius,zoneId);if(isWalkableInZone(q,zoneId,radius))return q;}return {...entryForZone(zoneId)};}
export function clearLine(a,b,radius=AVATAR_RADIUS,zoneId){
  if(!isWalkableInZone(a,zoneId,radius)||!isWalkableInZone(b,zoneId,radius))return false;
  const dx=b.x-a.x,dz=b.z-a.z,lengthSquared=dx*dx+dz*dz;
  for(const c of getWorld(zoneId).colliders){if(c.type==='circle'){const t=lengthSquared?Math.max(0,Math.min(1,((c.x-a.x)*dx+(c.z-a.z)*dz)/lengthSquared)):0;if(Math.hypot(a.x+t*dx-c.x,a.z+t*dz-c.z)<c.radius+radius-1e-5)return false;}else{let enter=0,leave=1,intersects=true;for(const[origin,delta,min,max]of[[a.x,dx,c.x-c.width/2-radius+1e-5,c.x+c.width/2+radius-1e-5],[a.z,dz,c.z-c.depth/2-radius+1e-5,c.z+c.depth/2+radius-1e-5]]){if(Math.abs(delta)<1e-10){if(origin<=min||origin>=max){intersects=false;break;}}else{const p=(min-origin)/delta,q=(max-origin)/delta;enter=Math.max(enter,Math.min(p,q));leave=Math.min(leave,Math.max(p,q));if(enter>=leave){intersects=false;break;}}}if(intersects)return false;}}
  return true;
}
const navigationGrids=new Map();
const directions=Object.freeze([[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]),reverseDirections=[1,0,3,2,7,6,5,4];
/** Bounded grid A* runs on clicks only. A binary heap keeps the expanded plaza responsive. */
export function findPath(from,to,radius=AVATAR_RADIUS,zoneId){
  const start=nearestWalkable(from,radius,zoneId),goal=nearestWalkable(to,radius,zoneId);if(clearLine(start,goal,radius,zoneId))return[goal];
  const bounds=boundsForZone(zoneId),spacing=zoneId==='plaza'?.65:.42,width=Math.floor((bounds.maxX-bounds.minX)/spacing)+1,height=Math.floor((bounds.maxZ-bounds.minZ)/spacing)+1;
  const cacheKey=`${zoneId==='plaza'?'plaza':'cafe'}:${radius}`;let grid=navigationGrids.get(cacheKey);if(!grid){if(navigationGrids.size>=8)navigationGrids.delete(navigationGrids.keys().next().value);grid={points:Array.from({length:width*height},(_,n)=>({x:bounds.minX+(n%width)*spacing,z:bounds.minZ+Math.floor(n/width)*spacing})),edges:new Uint8Array(width*height*8)};navigationGrids.set(cacheKey,grid);}const point=n=>grid.points[n],id=p=>Math.max(0,Math.min(height-1,Math.round((p.z-bounds.minZ)/spacing)))*width+Math.max(0,Math.min(width-1,Math.round((p.x-bounds.minX)/spacing)));
  const nearestNode=p=>{const center=id(p),cx=center%width,cz=Math.floor(center/width);let best=-1,distance=Infinity;for(let r=0;r<=4;r++){for(let z=Math.max(0,cz-r);z<=Math.min(height-1,cz+r);z++)for(let x=Math.max(0,cx-r);x<=Math.min(width-1,cx+r);x++){const n=z*width+x,q=point(n),d=Math.hypot(p.x-q.x,p.z-q.z);if(d<distance&&clearLine(p,q,radius,zoneId)){best=n;distance=d;}}if(best>=0)return best;}return -1;};
  const s=nearestNode(start),g=nearestNode(goal);if(s<0||g<0)return[];const heap=[],came=new Map(),scores=new Map([[s,0]]),closed=new Set();
  const push=(n,f)=>{heap.push({n,f});for(let i=heap.length-1;i>0;){const p=(i-1)>>1;if(heap[p].f<=heap[i].f)break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
  const pop=()=>{const first=heap[0],last=heap.pop();if(heap.length){heap[0]=last;for(let i=0;;){let c=i*2+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(heap[i].f<=heap[c].f)break;[heap[i],heap[c]]=[heap[c],heap[i]];i=c;}}return first.n;};push(s,0);
  for(let iteration=0;heap.length&&iteration<width*height*4;iteration++){const current=pop();if(closed.has(current))continue;if(current===g){const ids=[g];while(came.has(ids[0]))ids.unshift(came.get(ids[0]));const raw=[start,...ids.map(point),goal],result=[];let anchor=0;while(anchor<raw.length-1){let next=anchor+1;for(let j=anchor+2;j<raw.length;j++){if(clearLine(raw[anchor],raw[j],radius,zoneId))next=j;else break;}result.push(raw[next]);anchor=next;}return result;}closed.add(current);const cx=current%width,cz=Math.floor(current/width),p=point(current);
    for(const[direction,[dx,dz]]of directions.entries()){const nx=cx+dx,nz=cz+dz;if(nx<0||nx>=width||nz<0||nz>=height)continue;const n=nz*width+nx;if(closed.has(n))continue;const q=point(n),edge=current*8+direction;let status=grid.edges[edge];if(!status){status=clearLine(p,q,radius,zoneId)?2:1;grid.edges[edge]=status;grid.edges[n*8+reverseDirections[direction]]=status;}if(status===1)continue;const cost=scores.get(current)+Math.hypot(dx,dz)*spacing;if(cost>=(scores.get(n)??Infinity))continue;came.set(n,current);scores.set(n,cost);push(n,cost+Math.hypot(q.x-goal.x,q.z-goal.z));}}
  return[];
}
