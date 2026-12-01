import * as THREE from '../vendor/three.module.js';
import { createPlazaNpcs, NPC_CAPACITY } from './plaza-npcs.js';
import { createNpcMarkers } from './npc-markers.js';
import { drawCafeSign, drawStudyCafeSign } from './cafe-signs.js';
import { getRegionalCafeConcept, getRegionalStudyConcept } from './regional-cafe-concepts.js';
import { createScenePointerInput } from './scene-input.js';
import { createSpeechElement, layoutSpeechElement } from './speech-layout.js';
import { createAvatarSystem, normalizeAvatar, ACTION_DURATIONS, AVATAR_ACTIONS } from './avatar.js';
import { AVATAR_RADIUS, MOVE_SPEED, TABLES, SEATS, OPEN_CAFE_AREAS, OPEN_CAFE_BOUNDARIES, OPEN_CAFE_TABLES, OPEN_CAFE_SEATS, PLAZA_GARDENS, PLAZA_BENCHES, PLAZA_LAMPS, PLAZA_SEATS, STUDY_PORTAL, CAFE_EXIT, getWorld, entryForZone, getCafePortals, getPortalByCafe, moveWithCollisions, nearestWalkable, findPath } from './world.js';
import { DEFAULT_REGION_ID, STUDY_ZONE_ID, getRegion } from './regions.js';

const TAU = Math.PI * 2;
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const angleDelta = (a,b) => Math.atan2(Math.sin(b-a),Math.cos(b-a));
const inputFocused = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable || Boolean(document.querySelector('dialog[open]'));

function labelTexture(title, subtitle, color = '#4c6053', type = 'brand') {
  if (typeof document === 'undefined') return null;
  const c=document.createElement('canvas');c.width=type==='menu'?512:1024;c.height=type==='menu'?640:384;
  const ctx=c.getContext('2d');if(!ctx)return null;
  ctx.fillStyle=type==='menu'?'#f3eddf':'#e8e5d7';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle=color;ctx.textAlign='center';
  if(type==='menu') { ctx.font='500 36px sans-serif';ctx.fillText('TODAY’S COFFEE',256,86);ctx.fillStyle='#a5ab92';ctx.fillRect(72,115,368,2);ctx.textAlign='left';ctx.font='24px sans-serif';['ESPRESSO','AMERICANO','CAFE LATTE','FILTER COFFEE'].forEach((line,i)=>ctx.fillText(line,72,188+i*69));ctx.font='18px sans-serif';ctx.fillStyle='#8b8f78';ctx.fillText('A LITTLE PAUSE, A GOOD CONVERSATION.',50,554); }
  else { ctx.font='500 38px sans-serif';ctx.letterSpacing='10px';ctx.fillText('A PLACE TO CONNECT',512,85);ctx.font='500 100px Georgia, serif';ctx.fillText(title,512,204);ctx.font='28px sans-serif';ctx.fillText(subtitle,512,280); }
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function radialTexture() {
  if (typeof document === 'undefined') return null;
  const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d');if(!ctx)return null;
  const g=ctx.createRadialGradient(32,32,4,32,32,32);g.addColorStop(0,'rgba(34,39,32,.25)');g.addColorStop(.5,'rgba(34,39,32,.12)');g.addColorStop(1,'rgba(34,39,32,0)');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);
}

/** No renderer or DOM required. Original procedural cafe, also exportable for offline visual QA. */
export function buildRoomGeometryScene({ textures = true, study = false, regionId = DEFAULT_REGION_ID } = {}) {
  const studyConcept=getRegionalStudyConcept(regionId),urbanStudy=study&&regionId==='pangyo-east';
  const scene=new THREE.Scene();scene.name='Pangyo Coffee Club · original shared interior';scene.background=new THREE.Color('#e8e6db');scene.fog=new THREE.Fog('#e8e6db',44,78);
  const materials={};
  const mat=(name,color,extra={})=>materials[name] ||= new THREE.MeshStandardMaterial({name,color,roughness:.84,...extra});
  const plaster=mat('warm lime plaster',urbanStudy?'#cbd5d9':'#ddd8c7'),stone=mat('honed limestone','#d5cebc'),floor=mat('oat terrazzo',urbanStudy?'#c0ccd1':'#dbd4c5'),wood=mat('honey oak',urbanStudy?'#62676c':'#ad7950'),woodLight=mat('oak end grain',urbanStudy?'#8e969b':'#c4986c'),woodDark=mat('walnut','#684c38'),sage=mat('sage upholstery',urbanStudy?'#4c677b':'#718974'),linen=mat('natural linen','#d8ccb2'),clay=mat('fired clay','#b87459'),metal=mat('dark bronze','#3d4944',{roughness:.5,metalness:.45}),cream=mat('porcelain','#f2ece0',{roughness:.3}),leaf=mat('deep leaf','#506c4d'),leafLight=mat('fresh leaf','#7a915e'),glass=mat('window glass','#b4d1cb',{transparent:true,opacity:.17,roughness:.14,depthWrite:false}),coffee=mat('coffee','#56432f'),black=mat('espresso machine','#3e4945',{metalness:.5,roughness:.38}),brass=mat('brushed brass','#bd9a61',{metalness:.55,roughness:.4});
  const geometries={box:new THREE.BoxGeometry(1,1,1),cylinder:new THREE.CylinderGeometry(1,1,1,24),sphere:new THREE.SphereGeometry(1,12,8),pot:new THREE.CylinderGeometry(.8,1,1,16),disc:new THREE.CylinderGeometry(1,1,1,36),cone:new THREE.ConeGeometry(1,1,16)};
  const batches=new Map(),dummy=new THREE.Object3D(),interactables=[];
  function add(shape,material,p,s=[1,1,1],r=[0,0,0],shadow=true) { const geometry=typeof shape==='string'?geometries[shape]:shape,key=geometry.uuid+material.uuid+shadow;let batch=batches.get(key);if(!batch){batch={geometry,material,items:[],shadow};batches.set(key,batch);}dummy.position.set(...p);dummy.scale.set(...s);dummy.rotation.set(...r);dummy.updateMatrix();batch.items.push(dummy.matrix.clone()); }
  const box=(m,p,s,r,shadow)=>add('box',m,p,s,r,shadow),cyl=(m,p,s,r,shadow)=>add('cylinder',m,p,s,r,shadow),sphere=(m,p,s,r,shadow)=>add('sphere',m,p,s,r,shadow);
  // A framed architectural cutaway, open at the front so the space reads at a glance.
  box(stone,[0,-.22,0],[22.5,.4,16.5]);box(floor,[0,-.015,0],[22,.08,16]);
  box(plaster,[0,2.3,-8.05],[22.3,4.65,.22]);box(stone,[-11.02,.6,0],[.22,1.2,16]);
  box(woodDark,[0,.11,-7.9],[22,.19,.08]);box(woodDark,[-10.89,.11,0],[.08,.19,16]);
  const grout=mat('tile grout','#c5bdab');for(let x=-10;x<11;x+=2)box(grout,[x,.03,0],[.012,.008,16],undefined,false);for(let z=-6;z<8;z+=2)box(grout,[0,.031,z],[22,.008,.012],undefined,false);
  // Deterministic small terrazzo chips, a single instanced draw per color.
  let randomSeed=18491;const random=()=>{randomSeed=(randomSeed*16807)%2147483647;return(randomSeed-1)/2147483646;};
  const chips=[mat('terrazzo ivory','#eee8d8'),mat('terrazzo olive','#aaa995'),mat('terrazzo warm','#c6b9a2')];
  // Coplanar chips of different colors formerly overlapped (27 pairs in the
  // deterministic scene). Keep the finish level, count and batching; reject
  // intersecting footprints using a small spatial hash, not depth offsets.
  const chipCells=new Map(),cellKey=(x,z)=>`${x},${z}`;
  for(let i=0;i<1700;i++){
    const size=.018+random()*.055,depth=size*(.4+random()),rotation=random()*TAU,radius=Math.hypot(size,depth)/2+.001;
    let x,z,cx,cz,clear=false;
    while(!clear){x=-10.9+random()*21.8;z=-7.9+random()*15.8;cx=Math.floor(x/.2);cz=Math.floor(z/.2);clear=true;
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const chip of chipCells.get(cellKey(cx+dx,cz+dz))||[])if(Math.hypot(x-chip.x,z-chip.z)<radius+chip.radius)clear=false;
    }
    const key=cellKey(cx,cz);if(!chipCells.has(key))chipCells.set(key,[]);chipCells.get(key).push({x,z,radius});
    box(chips[i%3],[x,.037,z],[size,.005,depth],[0,rotation,0],false);
  }
  // Tall timber-framed left windows, with a quiet green courtyard beyond.
  for(const z of [-6,-2,2,6]) { box(wood,[-10.87,2.8,z],[.16,3.25,.12]);box(glass,[-10.96,2.75,z-1.9],[.018,3.05,3.65],undefined,false);box(woodLight,[-10.9,1.17,z-1.9],[.42,.12,3.75]); }
  for(const y of [1.25,4.35])box(wood,[-10.85,y,0],[.18,.16,16]);
  box(plaster,[-11.04,4.6,0],[.28,.4,16]);
  // Broad structural beams and pendant rails create depth without a roof hiding people.
  box(wood,[-10.8,4.57,-.2],[.2,.22,15.8]);
  box(woodLight,[0,4.6,-7.7],[22,.22,.22]);
  // Back counter with repeating oak fluting, pale stone top and bronze kick.
  box(wood,[-6.05,.65,-5.85],[8.4,1.3,1.7]);box(stone,[-6.05,1.35,-5.85],[8.65,.17,1.9]);box(metal,[-6.05,.095,-4.99],[8.4,.17,.035]);
  for(let x=-10.12;x<-1.9;x+=.18)box(woodLight,[x,.71,-4.98],[.075,1.15,.075]);
  // Timber wall panels and shelves behind the bar.
  box(wood,[-6.15,1.9,-7.86],[8.5,3.15,.1]);for(let x=-10.2;x<-1.9;x+=.28)box(woodLight,[x,1.9,-7.78],[.035,3.12,.05]);
  for(const y of [1.5,2.5]){box(woodDark,[-6.15,y,-7.42],[8.4,.11,.65]);box(brass,[-6.15,y-.11,-7.38],[8.1,.04,.03]);}
  function mug(x,y,z,tint=cream,scale=1){cyl(tint,[x,y+.105*scale,z],[.11*scale,.2*scale,.11*scale]);cyl(coffee,[x,y+.208*scale,z],[.089*scale,.007,.089*scale],undefined,false);const handle=new THREE.TorusGeometry(.069*scale,.018*scale,5,10);add(handle,tint,[x+.12*scale,y+.11*scale,z],[1,1,1],[0,Math.PI/2,0]);}
  for(let i=0;i<14;i++){const x=-9.9+i*.57;const tint=i%3?cream:clay;cyl(tint,[x,1.69,-7.4],[.14,.26,.14]);cyl(tint,[x,1.94,-7.4],[.14,.26,.14]);}
  for(let i=0;i<7;i++){const x=-9.9+i*.45;box(i%2?linen:sage,[x,2.83,-7.42],[.3,.58,.3]);box(cream,[x,2.83,-7.25],[.21,.18,.015]);}
  for(let i=0;i<4;i++){cyl(i%2?leaf:clay,[-5.9+i*.55,2.8,-7.42],[.15,.5,.15]);cyl(woodDark,[-5.9+i*.55,3.07,-7.42],[.16,.055,.16]);}
  // Espresso machine is original geometry, not a borrowed model.
  box(black,[-5.45,1.72,-5.87],[1.85,.65,.68]);box(metal,[-5.45,1.47,-5.43],[1.82,.1,.7]);box(cream,[-5.45,1.73,-5.51],[1.7,.38,.05]);box(brass,[-5.45,1.97,-5.85],[1.85,.035,.66]);
  for(const x of [-5.98,-5.42,-4.86]){cyl(metal,[x,1.65,-5.3],[.09,.24,.09]);box(woodDark,[x+.12,1.57,-5.19],[.3,.06,.06]);cyl(black,[x,1.87,-5.47],[.065,.025,.065],[Math.PI/2,0,0]);mug(x,2,-5.85,cream,.8);}
  for(const x of [-7.25,-8.1]){cyl(black,[x,1.63,-5.85],[.21,.5,.21]);add('cone',glass,[x,2.12,-5.85],[.25,.47,.25]);cyl(woodDark,[x,2.35,-5.85],[.25,.045,.25]);}
  box(woodDark,[-3.05,1.42,-5.7],[1.15,.045,.65]);for(let i=0;i<5;i++)sphere(woodLight,[-3.45+i*.2,1.5,-5.7],[.14,.08,.08],[0,i*.5,0]);
  const menuMap=textures?labelTexture('','','#53604c','menu'):null;const menu=mat('coffee menu','#f3eddf',menuMap?{map:menuMap}:{});box(woodDark,[-8.8,3.3,-7.55],[1.48,1.75,.07]);box(menu,[-8.8,3.3,-7.5],[1.37,1.64,.015]);
  // A broad limewash arch frames the lounge's original identity and conversation board.
  const archMaterial=mat('arch inset','#c8cdb7');box(archMaterial,[5.5,1.65,-7.89],[6.6,3.25,.04]);const halfDisc=new THREE.CircleGeometry(3.3,48,0,Math.PI);add(halfDisc,archMaterial,[5.5,3.25,-7.865],[1,.4,1],[0,0,0],false);
  const brandMap=textures?labelTexture(study?studyConcept.name:'Pangyo Coffee',study?studyConcept.tagline:'좋은 대화는 작은 쉼에서 시작돼요'):null;const brand=mat('original cafe identity','#e8e5d7',brandMap?{map:brandMap,roughness:1}:{});box(woodDark,[5.5,2.6,-7.7],[5.6,2.12,.08]);box(brand,[5.5,2.6,-7.65],[5.45,2,.025]);
  box(wood,[5.5,.82,-7.58],[5.7,.13,.7]);for(let i=0;i<3;i++){box(i===0?clay:i===1?sage:linen,[4.1+i*.55,1.04,-7.56],[.42,.3,.24],[0,.05*i,.1*i]);}
  // Seating: three conversational pairs, a communal table and two soft window nooks.
  function chair(seat) { const p=new THREE.Vector3(seat.x,0,seat.z),rot=seat.rotation;const local=(x,y,z)=>[p.x+Math.cos(rot)*x+Math.sin(rot)*z,y,p.z-Math.sin(rot)*x+Math.cos(rot)*z];const material=seat.tableId==='table-clay'?clay:seat.tableId==='table-moss'?sage:linen;
    box(wood,local(0,.47,0),[.72,.12,.68],[0,rot,0]);box(material,local(0,.57,.015),[.68,.13,.62],[0,rot,0]);box(woodLight,local(0,.9,-.29),[.74,.57,.1],[.08,rot,0]);box(material,local(0,.94,-.215),[.66,.43,.08],[.08,rot,0]);
    for(const x of [-.27,.27])for(const z of [-.23,.23])box(wood,local(x,.24,z),[.065,.48,.065],[0,rot,0]);
    const hit=new THREE.Mesh(new THREE.BoxGeometry(.9,1.35,.9),new THREE.MeshBasicMaterial({visible:false}));hit.position.set(seat.x,.6,seat.z);hit.userData={type:'seat',seatId:seat.id};scene.add(hit);interactables.push(hit);
  }
  for(const t of TABLES){if(t.kind==='round'){cyl(woodLight,[t.x,.93,t.z],[t.radius,.14,t.radius]);cyl(wood,[t.x,.45,t.z],[.13,.88,.13]);cyl(metal,[t.x,.065,t.z],[.43,.08,.43]);}else{box(woodLight,[t.x,1.02,t.z],[t.width,.16,t.depth]);for(const x of [-1.65,1.65])box(wood,[t.x+x,.48,t.z],[.15,.98,1.3]);}
    const top=t.kind==='round'?1.01:1.11;mug(t.x+.3,top,t.z+.15);box(linen,[t.x-.22,top+.02,t.z-.2],[.35,.025,.25],[0,.2,0]);cyl(clay,[t.x-.25,top+.12,t.z+.11],[.09,.22,.09]);for(let i=0;i<3;i++)sphere(leafLight,[t.x-.25+Math.sin(i*2)*.08,top+.3+i*.03,t.z+.11],[.11,.05,.06],[0,i,1]);
  }
  for(const seat of SEATS)chair(seat);
  // Low upholstered banquettes have wood backs and individual cushions.
  for(const z of [-2.4,2.8]){box(wood,[10,.33,z],[1.5,.65,4.1]);box(sage,[9.93,.72,z],[1.45,.2,4]);box(wood,[10.64,1.06,z],[.16,.93,4.2]);box(sage,[10.48,1.08,z],[.24,.77,4]);for(const dz of [-1.3,0,1.3])box(dz===0?clay:linen,[10.18,1.1,z+dz],[.3,.56,.7],[0,0,.2]);}
  const rug=mat('woven oat rug','#b8b99f');box(rug,[7.5,.05,.2],[5.8,.018,10.1],undefined,false); // Below feet, no raised collision.
  // Planters use shared sculpted leaves rather than textured cards.
  function plant(x,z,scale=1){add('pot',clay,[x,.42*scale,z],[.55*scale,.8*scale,.55*scale]);cyl(coffee,[x,.83*scale,z],[.44*scale,.025,.44*scale],undefined,false);cyl(woodDark,[x,1.4*scale,z],[.04*scale,1.2*scale,.04*scale]);for(let i=0;i<12;i++){const a=i*2.4,r=.22+(i%3)*.18,y=1.15+(i%5)*.18;sphere(i%3?leaf:leafLight,[x+Math.cos(a)*r*scale,y*scale,z+Math.sin(a)*r*scale],[.18*scale,.43*scale,.1*scale],[Math.sin(a)*.6,a,Math.cos(a)*.6]);}}
  plant(-9.7,6.35,1.25);plant(8.8,-6.5,1.5);plant(-9.8,-1.5,1.05);plant(-12.7,-3,1.8);plant(-13.2,3.7,2.1);
  // Pendant shades with warm undersides and small area-light proxies.
  const glow=mat('warm pendant diffuser','#ffebbc',{emissive:'#ffd997',emissiveIntensity:.48,roughness:1});
  for(const [x,z,drop] of [[-7,-5.8,2.8],[-3.4,-5.8,2.8],[.7,-3.7,3.25],[-6.8,2.5,3.15],[-2.4,2.5,3.15],[2,2.5,3.15],[7.5,2.8,3.3]]){cyl(metal,[x,(4.5+drop)/2,z],[.014,4.5-drop,.014]);add('cone',x>5?linen:clay,[x,drop,z],[.57,.39,.57]);cyl(glow,[x,drop-.19,z],[.48,.018,.48],undefined,false);}
  // Soft geometric sun slats on the floor, subordinate to actual directional shadows.
  const sunPatch=mat('soft window daylight','#fff6d2',{transparent:true,opacity:.13,depthWrite:false});for(let z=-5;z<=6;z+=3.5)box(sunPatch,[-7,.046,z],[5,.008,1.8],[0,-.24,0],false);
  const hemisphere=new THREE.HemisphereLight('#fbf5de','#869484',2.3);scene.add(hemisphere);
  const sun=new THREE.DirectionalLight('#fff0cf',3.4);sun.name='soft afternoon window light';sun.position.set(-10,14,6);sun.target.position.set(0,0,-1);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-17;sun.shadow.camera.right=17;sun.shadow.camera.top=17;sun.shadow.camera.bottom=-17;sun.shadow.camera.near=.5;sun.shadow.camera.far=45;sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;sun.shadow.radius=3;scene.add(sun,sun.target);
  const fill=new THREE.DirectionalLight('#d6e2df',1.0);fill.position.set(7,8,4);scene.add(fill);
  const barLight=new THREE.PointLight('#ffd5a0',18,9,2);barLight.position.set(-6,3.5,-5.3);scene.add(barLight);
  for(const data of batches.values()){const mesh=new THREE.InstancedMesh(data.geometry,data.material,data.items.length);mesh.name=data.material.name;data.items.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.castShadow=data.shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();scene.add(mesh);}
  // Contact shadows remain subtle when dynamic shadows are switched off.
  const shadowMap=textures?radialTexture():null;const shadowMat=new THREE.MeshBasicMaterial({name:'soft contact shadow',color:0x343e32,map:shadowMap,transparent:true,opacity:shadowMap?.65:.07,depthWrite:false});
  const shadowGeo=new THREE.PlaneGeometry(1,1),shadowPositions=[...TABLES.map(t=>[t.x,t.z,t.kind==='round'?t.radius*3.4:5.7,t.kind==='round'?t.radius*3.4:2.5]),...SEATS.map(s=>[s.x,s.z,1.3,1.3])];
  const shadows=new THREE.InstancedMesh(shadowGeo,shadowMat,shadowPositions.length);shadows.name='furniture contact shadows';shadowPositions.forEach(([x,z,w,d],i)=>{dummy.position.set(x,.055,z);dummy.scale.set(w,d,1);dummy.rotation.set(-Math.PI/2,0,0);dummy.updateMatrix();shadows.setMatrixAt(i,dummy.matrix);});scene.add(shadows);
  const camera=new THREE.PerspectiveCamera(44,1.6,.1,120);camera.position.set(19,16,23);camera.lookAt(0,.7,-.7);camera.updateMatrixWorld();
  const dispose=()=>{const gs=new Set(),ms=new Set(),ts=new Set();scene.traverse(o=>{if(o.geometry)gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){ms.add(m);if(m.map)ts.add(m.map);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());};
  return {scene,camera,sun,interactables,materials,dispose,stats:{staticDrawCalls:batches.size+1,staticInstances:[...batches.values()].reduce((n,b)=>n+b.items.length,0),seatCount:SEATS.length,tableCount:TABLES.length},cameraTarget:{x:0,y:.7,z:-.7}};
}

const normalizePlazaRegion = id => getRegion(id)?.id || DEFAULT_REGION_ID;
/** Original regional interpretations, not replicas or geographic storefront locations. */
export function buildPlazaGeometryScene({textures=true,cafes=[],regionId=DEFAULT_REGION_ID}={}){
  regionId=normalizePlazaRegion(regionId);const urban=regionId==='pangyo-east',theme=urban?'urban-station':'garden-neighborhood';
  const scene=new THREE.Scene();scene.name=`${regionId} · ${theme} · schematic virtual plaza`;scene.userData={regionId,theme,schematic:true};scene.background=new THREE.Color(urban?'#dce5e9':'#dce8dc');scene.fog=new THREE.Fog(urban?'#dce5e9':'#dce8dc',105,195);
  const materials={},mat=(name,color,extra={})=>materials[name]||=(new THREE.MeshStandardMaterial({name,color,roughness:.85,...extra}));
  const stone=mat('plaza limestone',urban?'#aebdc3':'#c9c4ae'),paving=mat(urban?'urban granite paving':'warm courtyard paving',urban?'#d4dbda':'#e0d9c6'),edge=mat('paving inlay',urban?'#8d9da5':'#b9bba7'),wood=mat(urban?'urban ash cafe timber':'oak storefront timber',urban?'#a88d6b':'#a7774d'),darkWood=mat(urban?'urban charcoal steel':'weathered walnut',urban?'#435661':'#665643'),bronze=mat(urban?'station brushed steel':'courtyard bronze',urban?'#57717b':'#394f47',{metalness:urban?.6:.3,roughness:.6}),cream=mat('canvas cream',urban?'#ecede5':'#efe6cf'),leaf=mat('tree deep sage',urban?'#577e6c':'#678560'),leafLight=mat('tree light olive',urban?'#81a28b':'#92a578'),leafMid=mat('tree soft olive',urban?'#739781':'#7e996e'),earth=mat('garden soil','#8a8270'),grass=mat('garden ground cover',urban?'#a3b4a0':'#a4b28b'),terracotta=mat('terracotta planter','#bb8164'),glass=mat('soft blue shop window',urban?'#93b6c5':'#81a69c',{roughness:.35}),inside=mat('warm shop window light','#e9caa0',{emissive:'#dab98d',emissiveIntensity:.13}),water=mat('still fountain water',urban?'#82aeba':'#7fa7a0',{metalness:.25,roughness:.25});
  const coffee=mat('open cafe coffee','#5b4330'),porcelain=mat('open cafe porcelain','#f4eee1',{roughness:.32}),machine=mat('open cafe espresso machine','#4d615a',{metalness:.3,roughness:.45});
  const shapes={box:new THREE.BoxGeometry(1,1,1),cylinder:new THREE.CylinderGeometry(1,1,1,24),sphere:new THREE.SphereGeometry(1,12,8),cone:new THREE.ConeGeometry(1,1,16)},batches=new Map(),dummy=new THREE.Object3D(),interactables=[];
  function add(shape,material,p,s=[1,1,1],r=[0,0,0],shadow=true,role=''){const geometry=typeof shape==='string'?shapes[shape]:shape,key=geometry.uuid+material.uuid+shadow+role;let b=batches.get(key);if(!b){b={geometry,material,shadow,role,items:[]};batches.set(key,b);}dummy.position.set(...p);dummy.scale.set(...s);dummy.rotation.set(...r);dummy.updateMatrix();b.items.push(dummy.matrix.clone());}
  const box=(m,p,s,r,shadow,role)=>add('box',m,p,s,r,shadow,role),cyl=(m,p,s,r,shadow,role)=>add('cylinder',m,p,s,r,shadow,role),sphere=(m,p,s,r,shadow,role)=>add('sphere',m,p,s,r,shadow,role);
  box(stone,[0,-.27,0],[66.6,.5,48.6]);box(paving,[0,-.015,0],[66,.08,48]);
  // Rectilinear station forecourt versus a quieter garden promenade, all flush paving.
  for(let x=-32;x<=32;x+=urban?2:4)box(edge,[x,.032,0],[urban?.035:.022,.008,48],undefined,false);
  for(let z=-22;z<=22;z+=urban?2:4)box(edge,[0,.033,z],[66,.008,urban?.035:.022],undefined,false);
  box(cream,[0,.038,3.5],[6,.014,39],undefined,false);box(cream,[0,.039,-11],[49,.014,4.2],undefined,false);
  for(const x of [-3,3])box(stone,[x,.048,3.5],[.09,.02,39],undefined,false);
  if(urban){
    // Two parallel inlaid tracks and directional station-style pavers, never railway claims.
    for(const x of [-2.4,2.4])box(bronze,[x,.052,3.5],[.055,.012,39],undefined,false);
    for(let z=-12;z<=20;z+=4)for(const x of [-1.4,0,1.4])box(stone,[x,.053,z],[.9,.013,.45],undefined,false);
    for(const side of [-1,1])for(const z of [-14,3,19])box(edge,[side*12,.05,z],[14,.014,.24],undefined,false);
  }else{
    for(let z=-13;z<=20;z+=2.9)for(const side of [-1,1])cyl(stone,[side*(4.1+.22*Math.sin(z)),.047,z],[.4,.014,.58],undefined,false);
  }
  // Perimeter curbs leave the foreground open, like a miniature architectural cutaway.
  box(stone,[0,.16,-23.8],[66,.3,.35]);box(stone,[-32.8,.16,0],[.35,.3,48]);box(stone,[32.8,.16,0],[.35,.3,48]);
  // Taper canopy depth: overlapping tiers must not share their front/back planes.
  function tree(x,z,size=1,role=''){cyl(wood,[x,1.85*size,z],[.18*size,3.7*size,.18*size],undefined,true,role);if(urban){for(let i=0;i<3;i++)box([leaf,leafMid,leafLight][i],[x+(i-1)*.5*size,(3.55+i*.52)*size,z],[2.2*size,.95*size,(2.1-i*.28)*size],undefined,true,role);}else{for(let i=0;i<7;i++){const a=i*2.4,r=i?1.05:0;sphere([leaf,leafMid,leafLight][i%3],[x+Math.cos(a)*r*size,(3.6+(i%3)*.48)*size,z+Math.sin(a)*r*size],[1.6*size,1.25*size,1.5*size],[0,a,0],true,role);}}for(const dx of [-.7,.7])box(wood,[x+dx,1.1,z],[.09,2.2,.09],undefined,true,role);box(wood,[x,1.5,z],[1.6,.08,.08],undefined,true,role);}
  for(const [i,g]of PLAZA_GARDENS.entries()){cyl(stone,[g.x,.22,g.z],[g.radius,.44,g.radius]);cyl(earth,[g.x,.445,g.z],[g.radius-.14,.03,g.radius-.14]);cyl(grass,[g.x,.47,g.z],[g.radius-.24,.04,g.radius-.24]);tree(g.x,g.z,i%2?.91:1.05);for(let j=0;j<9;j++){const a=j*TAU/9;sphere(j%2?leaf:leafLight,[g.x+Math.cos(a)*2.15,.72,g.z+Math.sin(a)*2.15],[.45,.30,.45]);}}
  if(!urban){const flower=mat('garden meadow flowers','#d8b688');for(const g of PLAZA_GARDENS)for(let i=0;i<8;i++){const a=i*TAU/8+.2;sphere(flower,[g.x+Math.cos(a)*1.95,.94,g.z+Math.sin(a)*1.95],[.13,.12,.13]);}}
  // All scenery is outside the walkable 66 × 48 m footprint. Its silhouettes differ,
  // while both regions keep identical collision data, cafés, seats and study routes.
  // Muted outboard ground gives every tree/tower a base. The raised plaza curb and
  // different material mark the navigable edge; no foreground extension is added.
  const backdropGround=mat(urban?'east surrounding streets':'west surrounding meadow',urban?'#a0afb4':'#a4b292');
  for(const side of [-1,1])box(backdropGround,[side*42.5,-.2,-1.5],[19,.4,51],undefined,true,'backdrop');
  box(backdropGround,[0,-.2,-46.5],[104,.4,45],undefined,true,'backdrop');
  if(urban){
    const facade=mat('east distant glass skyline','#88a9ba',{metalness:.3,roughness:.4}),frame=mat('east skyline concrete fins','#c0ccd0'),dark=mat('east skyline dark glazing','#5f7f90');
    const towers=[[-27,-33,7,6,11],[-18,-37,7,7,17],[-7,-37,8,8,13],[8,-38,8,7,20],[20,-35,8,7,15],[31,-32,7,7,11],[-40,-15,7,8,14],[40,-12,7,8,17]];
    for(const [x,z,w,d,h]of towers){box(facade,[x,h/2,z],[w,h,d],undefined,true,'backdrop');box(frame,[x,h+.12,z],[w+.2,.24,d+.2],undefined,true,'backdrop');for(let y=2;y<h;y+=2.5)box(frame,[x,y,z+d/2+.06],[w,.14,.12],undefined,true,'backdrop');for(const dx of [-w*.32,0,w*.32])box(dark,[x+dx,h/2,z+d/2+.08],[.18,h,.14],undefined,true,'backdrop');}
    const stationMap=textures?labelTexture('EAST · STATION WALK','판교역의 도시적인 리듬에서 영감을 받은 가상 광장','#355968'):null,stationSign=mat('east original station wayfinding','#e4edf0',stationMap?{map:stationMap}:{});
    for(const x of [-12,12]){box(bronze,[x,2.2,-27],[.22,4.4,.22],undefined,true,'backdrop');box(stationSign,[x,3.65,-26.95],[4.8,1.25,.2],undefined,true,'backdrop');}
  }else{
    const hill=mat('west rolling green hills','#98aa88'),hillFar=mat('west distant sage hills','#b0bca0');
    for(const [x,z,sx,sy,sz]of [[-24,-43,18,7,14],[0,-48,24,9,19],[28,-44,20,7.5,15]])sphere(hillFar,[x,-1,z],[sx,sy,sz],undefined,true,'backdrop');
    for(const [x,z,sx,sy,sz]of [[-42,-7,7,4.4,18],[42,-5,7,4.8,18],[-18,-34,13,3.5,7],[19,-34,14,4.3,7]])sphere(hill,[x,-.5,z],[sx,sy,sz],undefined,true,'backdrop');
    for(const side of [-1,1])for(const z of [-22,-10,3,17])tree(side*(37+(z%3)*.15),z,.8,'backdrop');
    for(const x of [-28,-17,17,29])tree(x,-28.5,.86,'backdrop');
  }
  // Four usable three-person benches. Only their high backs collide, as with cafe chairs.
  for(const b of PLAZA_BENCHES){for(const z of [-.28,0,.28])box(wood,[b.x,.58,b.z+z],[b.width,.12,.23]);for(const y of [.88,1.14])box(wood,[b.x,y,b.z+.53],[b.width,.17,.12]);for(const dx of [-1.4,1.4]){box(bronze,[b.x+dx,.31,b.z],[.11,.62,.7]);box(bronze,[b.x+dx,.77,b.z+.53],[.09,1.14,.1]);}}
  for(const s of PLAZA_SEATS){if(s.id.startsWith('plaza-bench-'))box(cream,[s.x,.65,s.z],[.73,.06,.63]);const hit=new THREE.Mesh(new THREE.BoxGeometry(.76,1.4,.76),new THREE.MeshBasicMaterial({visible:false}));hit.position.set(s.x,.65,s.z);hit.userData={type:'seat',seatId:s.id};scene.add(hit);interactables.push(hit);}
  // Low circular fountain is the unmistakable rendezvous point, with clear routes on all sides.
  cyl(stone,[0,.26,-1],[2.65,.52,2.65]);cyl(cream,[0,.54,-1],[2.5,.12,2.5]);cyl(water,[0,.61,-1],[2.28,.035,2.28],undefined,false);
  if(urban){for(const [i,x]of[-.7,0,.7].entries()){const h=1.2+i*.3;box(bronze,[x,.62+h/2,-1],[.2,h,.75]);box(glass,[x+.12,.62+h/2,-1],[.08,h,.66]);}}
  else{cyl(stone,[0,.82,-1],[.82,.45,.82]);cyl(cream,[0,1.11,-1],[1.12,.17,1.12]);cyl(water,[0,1.21,-1],[.98,.02,.98],undefined,false);cyl(bronze,[0,1.34,-1],[.07,.3,.07]);sphere(water,[0,1.54,-1],[.16,.2,.16],undefined,false);}
  for(const {x,z}of PLAZA_LAMPS){cyl(bronze,[x,1.9,z],[.055,3.8,.055]);cyl(bronze,[x,.08,z],[.25,.16,.25]);if(urban){box(bronze,[x,3.75,z],[.18,.18,1.15]);box(cream,[x,3.64,z],[.13,.05,1.02]);}else{box(bronze,[x,3.75,z],[.5,.1,.5]);box(inside,[x,3.5,z],[.32,.45,.32]);box(bronze,[x,3.25,z],[.43,.1,.43]);}}
  // Six shared interior finishes stay consistent across east/west regional scenery.
  const graphite=mat('cafe graphite steel','#303d43'),ivory=mat('cafe warm ivory stone','#f0ebde'),sand=mat('cafe sand plaster','#d8c7a5'),walnut=mat('cafe walnut timber','#654432'),burgundy=mat('cafe burgundy upholstery','#873c45'),deskGreen=mat('cafe library green','#547669');
  // One low-poly arched panel is shared by the retro room, not a roof surface.
  const archOutline=new THREE.Shape();archOutline.moveTo(-.5,0);archOutline.lineTo(.5,0);archOutline.lineTo(.5,.5);archOutline.absarc(0,.5,.5,0,Math.PI,false);archOutline.lineTo(-.5,0);
  shapes.arch=new THREE.ExtrudeGeometry(archOutline,{depth:1,bevelEnabled:false,curveSegments:6});shapes.arch.translate(0,0,-.5);
  const portals=getCafePortals(cafes),bySlot=new Map(portals.map(p=>[p.id,p]));
  function mug(x,y,z){cyl(porcelain,[x,y+.1,z],[.12,.2,.12]);cyl(coffee,[x,y+.204,z],[.096,.012,.096],undefined,false);}
  // Each side has two roofless cafés with low boundaries and a broad open entrance.
  // The continuous plaza paving remains walkable between furniture and all four entrances.
  for(const area of OPEN_CAFE_AREAS){
    // Visual changes never mutate canonical tables, seats, boundaries or navigation.
    const concept=getRegionalCafeConcept(regionId,area.id),cafeTheme=concept.theme,modern=cafeTheme==='modern',dabang=cafeTheme==='dabang',studyCafe=cafeTheme==='study';
    const portal=bySlot.get(area.id),rot=area.rotation,paint=modern?(urban?graphite:wood):dabang?(urban?walnut:terracotta):studyCafe?(urban?graphite:deskGreen):sand;
    const cloth=dabang?burgundy:studyCafe?deskGreen:ivory,frame=modern?graphite:dabang?walnut:wood;
    const tabletop=modern?(urban?ivory:wood):dabang?(urban?walnut:terracotta):studyCafe?(urban?graphite:wood):(urban?ivory:stone);
    const local=(x,y,z)=>[area.x+Math.cos(rot)*x+Math.sin(rot)*z,y,area.z-Math.sin(rot)*x+Math.cos(rot)*z];
    const b=(m,p,size,r=0,shadow=true)=>box(m,local(...p),size,[0,rot+r,0],shadow);
    // Millimetre-scale layers formerly quantized to the same depth at overview zoom.
    // Keep 4 mm between finish levels, below the feet/marker layer; no collision step.
    b(modern?(urban?graphite:wood):dabang?(urban?ivory:terracotta):studyCafe?(urban?graphite:wood):sand,[0,.049,-.35],[12.05,.001,11.15],0,true);
    if(modern){
      if(urban)for(const x of [-3,3]){b(ivory,[x,.053,.1],[3.5,.001,9.7],0,true);for(const z of [-2,1,4])b(bronze,[x,.057,z],[3.5,.001,.2],0,true);}
      else for(let x=-5.6;x<6;x+=.8)b(sand,[x,.053,.1],[.024,.001,9.7],0,true);
      for(const z of [-3.6,3.8])b(graphite,[0,.057,z],[11.9,.001,.16],0,true);
    }else if(dabang){
      // Oversized 1.3 m two-tone tiles read at the full-plaza camera distance.
      if(urban){for(let x=0;x<9;x++)for(let z=0;z<8;z++)if((x+z)%2===0)b(walnut,[-5.2+x*1.3,.053,-4.9+z*1.3],[1.3,.001,1.3],0,true);}
      else{
        // Large terracotta pavers and two cream dining carpets replace a copied checkerboard.
        for(let x=-5.2;x<6;x+=1.3)b(sand,[x,.053,-.35],[.035,.001,11.1],0,true);
        for(let z=-4.9;z<5;z+=1.3)b(sand,[0,.053,z],[11.9,.001,.035],0,true);
        for(const x of [-3,3])b(sand,[x,.057,.4],[3.7,.001,7.2],0,true);
      }
      for(const x of [-5.88,5.88])b(burgundy,[x,.057,-.35],[.2,.001,11.1],0,true);
    }else if(studyCafe){
      for(let x=0;x<14;x++)b(urban?(x%3===0?graphite:sand):(x%3===0?sand:wood),[-5.57+x*.855,.053,-.35],[.82,.001,11.1],0,true);
      for(const x of [-2.8,2.8])b(urban?graphite:deskGreen,[x,.061,.35],[4.5,.001,7.4],0,true);
    }else{
      b(urban?ivory:grass,[0,.053,.2],[10.9,.001,9.2],0,true);
      if(!urban)for(const table of OPEN_CAFE_TABLES.filter(t=>t.areaId===area.id)){cyl(sand,[table.x,.057,table.z],[1.28,.001,1.28],undefined,false);cyl(ivory,[table.x,.061,table.z],[1.10,.001,1.10],undefined,false);}
      for(const x of [-5.4,5.4])b(urban?sand:wood,[x,.057,.2],[.06,.001,9.2],0,true);
      if(urban)for(const z of [-2.9,.3,3.5])b(sand,[0,.057,z],[10.8,.001,.065],0,true);
    }
    // Exact shared wall boxes. Wainscot overlays are contained inside their footprint.
    for(const wall of OPEN_CAFE_BOUNDARIES.filter(w=>w.areaId===area.id)){
      box(paint,[wall.x,(wall.height-.08)/2,wall.z],[wall.width,wall.height-.08,wall.depth],undefined,true,'cafe-boundary');
      box(modern?ivory:dabang?burgundy:wood,[wall.x,wall.height-.04,wall.z],[wall.width,.08,wall.depth],undefined,true,'cafe-boundary');
      if(dabang)box(burgundy,[wall.x,.39,wall.z],[wall.width+.002,.29,wall.depth+.002]);
    }
    // Eight room architectures, all anchored to the same occupied wall/counter footprints.
    // Rear-side walls remain cut away toward the entrance; there are no roof planes.
    if(modern&&!urban){
      // 숲속샷: open oak greenhouse lattice, a ribbed timber espresso island.
      for(const side of [-1,1]){
        for(const z of [-5.7,-4.5,-3.3,-2.1,-.9])b(wood,[side*6.15,1.5,z],[.16,3,.10]);
        for(const y of [1.05,2.75])b(wood,[side*6.15,y,-3.3],[.16,.10,4.9]);
        b(glass,[side*6.15,1.9,-4.5],[.025,1.8,2.25]);
      }
      for(const x of [-5,5]){b(wood,[x,1.8,-6.05],[2.25,3.6,.19]);for(const dx of [-.7,0,.7])b(cream,[x+dx,1.8,-5.95],[.07,3.25,.012]);}
      b(darkWood,[-1,.64,-4.9],[7.9,1.28,1.38]);
      for(let x=-4.8;x<=2.81;x+=.52)b(wood,[x,.72,-4.195],[.25,1.12,.035]);
      b(wood,[-1,1.35,-4.9],[8.16,.13,1.52]);
      // A planted end bay replaces the last two metres of the uniform bar.
      b(wood,[4.12,.88,-4.9],[1.85,1.76,1.42]);b(earth,[4.12,1.77,-4.9],[1.63,.04,1.2]);
      for(const x of [3.6,4.15,4.65])b(leaf,[x,2.03,-4.9],[.4,.48,.8]);
    }else if(modern){
      // 출근샷: metal blades, stepped folded fascia, horizontal service strip.
      for(const side of [-1,1]){
        for(const z of [-5.6,-4.7,-3.8,-2.9,-2])b(graphite,[side*6.15,1.5,z],[.18,3,.14]);
        b(bronze,[side*6.15,2.75,-3.8],[.22,.12,3.8]);
        b(ivory,[side*6.15,1.2,-4.1],[.08,.75,2.8]);
      }
      for(const x of [-5,5]){b(bronze,[x,1.8,-6.05],[2.25,3.6,.22]);b(inside,[x,2.72,-5.94],[1.9,.09,.012]);}
      b(graphite,[0,.16,-4.9],[9.6,.32,1.25]);
      b(bronze,[-1.65,.72,-4.9],[6.65,1.05,1.4]);
      b(ivory,[3.4,.48,-4.9],[3.3,.64,1.4]);
      b(bronze,[-1.65,1.35,-4.9],[6.82,.13,1.52]);
      b(bronze,[3.4,.87,-4.9],[3.3,.13,1.52]);
      b(graphite,[1.71,1.1,-4.9],[.13,.62,1.52]);
      b(inside,[-1.65,1.25,-4.148],[6.6,.035,.012]);
    }else if(dabang&&!urban){
      // 라떼는숲: terracotta greenhouse arches and a brickwork counter.
      for(const x of [-5,5])add('arch',terracotta,local(x,.72,-6.05),[2.25,3.1,.22],[0,rot,0]);
      for(const side of [-1,1])for(const z of [-4.8,-2.9,-1]){
        add('arch',terracotta,local(side*6.15,.72,z),[1.8,2.05,.18],[0,rot+Math.PI/2,0]);
        b(glass,[side*6.048,1.55,z],[.012,1.32,1.43]);b(cream,[side*6.037,1.55,z],[.008,1.32,.05]);
      }
      b(terracotta,[0,.65,-5.12],[10,1.3,.96]);
      for(const x of [-3.7,0,3.7]){
        b(terracotta,[x,.58,-4.9],[2.35,1.16,1.4]);
        add('arch',sand,local(x,.18,-4.188),[1.45,.9,.025],[0,rot,0]);
      }
      b(sand,[0,1.35,-4.9],[10.16,.13,1.52]);
    }else if(dabang){
      // 퇴근다방: fluted listening-room panels and a rounded walnut bar.
      for(const side of [-1,1]){
        b(walnut,[side*6.15,1.53,-3.35],[.17,3.06,5.3]);
        for(let z=-5.8;z<-.8;z+=.36)b(sand,[side*6.055,1.8,z],[.018,2.1,.065]);
        b(burgundy,[side*6.042,.83,-3.35],[.01,.53,5.15]);
      }
      for(const x of [-5,5]){b(walnut,[x,1.75,-6.05],[2.25,3.5,.2]);b(burgundy,[x,1.75,-5.95],[1.8,2.9,.008]);
        // Oversized record sleeves are wall relief, confined to the rear boundary.
        b(sand,[x,2.55,-5.941],[1.35,1.1,.008]);b(graphite,[x,2.55,-5.934],[.7,.7,.006]);
      }
      b(walnut,[0,.65,-4.9],[8.6,1.3,1.4]);
      for(const x of [-4.3,4.3])cyl(walnut,local(x,.65,-4.9),[.7,1.3,.7]);
      b(walnut,[0,1.35,-4.9],[8.6,.13,1.52]);for(const x of [-4.3,4.3])cyl(walnut,local(x,1.35,-4.9),[.76,.13,.76]);
      for(const y of [.28,1.14])b(bronze,[0,y,-4.19],[8.5,.035,.02]);
    }else if(studyCafe&&!urban){
      // 풀잎각: tall oak book-grid and continuous warm reading rails.
      for(const side of [-1,1]){
        b(deskGreen,[side*6.15,1.62,-3.35],[.18,3.24,5.3]);
        for(const z of [-5.8,-4.6,-3.4,-2.2,-1])b(wood,[side*6.049,1.76,z],[.016,2.8,.08]);
        for(const y of [.9,1.65,2.4,2.75])b(wood,[side*6.049,y,-3.35],[.016,.065,5.2]);
        b(inside,[side*6.034,2.69,-3.35],[.008,.04,5.1]);
      }
      for(const x of [-5,5])b(wood,[x,1.65,-6.05],[2.25,3.3,.22]);
      b(wood,[0,.65,-4.9],[10,1.3,1.4]);b(ivory,[0,1.35,-4.9],[10.16,.13,1.52]);
      // A tall open bookcase terminates the reading bar, entirely on its footprint.
      for(const x of [2.5,3.55,4.6])b(wood,[x,2.18,-5.1],[.09,1.55,.65]);
      for(const y of [1.45,2.15,2.9])b(wood,[3.55,y,-5.1],[2.18,.07,.65]);
      for(const x of [2.85,3.2,3.9,4.25])b(deskGreen,[x,1.8,-5.1],[.2,.54,.42]);
      for(const x of [-3.75,-1.25,1.25,3.75])b(deskGreen,[x,.73,-4.188],[2.3,.87,.018]);
    }else if(studyCafe){
      // 마감각: black acoustic bays, compact offset desk-service blocks.
      for(const side of [-1,1]){
        b(graphite,[side*6.15,1.62,-3.35],[.18,3.24,5.3]);
        for(const z of [-5.2,-3.4,-1.6]){b(walnut,[side*6.049,1.86,z],[.016,2.35,1.45]);b(inside,[side*6.037,2.88,z],[.008,.035,1.2]);}
      }
      for(const x of [-5,5])b(graphite,[x,1.7,-6.05],[2.25,3.4,.22]);
      b(graphite,[0,.23,-4.9],[9.5,.46,1.25]);
      for(const x of [-3.4,0,3.4])b(walnut,[x,.85,-4.9],[3.1,.87,1.4]);
      b(graphite,[-1.7,1.35,-4.9],[6.76,.13,1.52]);b(graphite,[3.4,1.52,-4.9],[3.32,.47,1.52]);
    }else if(!urban){
      // 쉬어가든: stepped stone slabs and staggered solid garden walls.
      for(const x of [-5,5]){b(sand,[x,1.2,-6.05],[2.25,2.4,.22]);add('arch',stone,local(x,.3,-5.945),[1.5,2.1,.02],[0,rot,0]);}
      for(const side of [-1,1])for(const [z,h] of [[-5.1,2.8],[-3.35,2.2],[-1.6,1.65]]){
        b(sand,[side*6.15,h/2,z],[.2,h,1.65]);b(ivory,[side*6.15,h+.035,z],[.22,.07,1.65]);
      }
      b(stone,[0,.24,-4.9],[9.3,.48,1.2]);
      for(const [x,h] of [[-3.4,1.1],[0,1.32],[3.4,.86]]){
        b(sand,[x,h/2,-4.9],[3.2,h,1.35]);b(stone,[x,h+.1,-4.9],[3.32,.2,1.52]);
      }
    }else{
      // 숨표역: recessed gallery frames, asymmetry and a floating slab bar.
      for(const x of [-5,5])b(ivory,[x,1.62,-6.05],[2.25,3.24,.22]);
      for(const side of [-1,1]){
        b(sand,[side*6.15,1.45,-4.4],[.22,2.9,3.2]);
        for(const z of [-5.15,-3.65]){
          b(graphite,[side*6.056,1.7,z],[.012,1.7,1.12]);b(ivory,[side*6.044,1.7,z],[.008,1.45,.87]);
          b(z<-4?terracotta:bronze,[side*6.036,1.7,z],[.004,z<-4?1.1:.65,z<-4?.28:.67]);
        }
        for(const z of [-2.5,-1.5])b(ivory,[side*6.15,1.1,z],[.18,2.2,.14]);
      }
      for(const [x,w,h] of [[-3.65,2.7,1.1],[0,3.85,1.35],[3.65,2.7,1.65]]){
        b(graphite,[x,(h-.5)/2,-4.9],[w-.4,h-.5,1.1]);b(ivory,[x,h-.25,-4.9],[w,.5,1.4]);
      }
    }
    // Equipment belongs to each service plan rather than eight cloned worktops.
    const serviceX=modern?-2.2:dabang?-1.5:studyCafe?-2:0;
    const serviceY=!modern&&!dabang&&!studyCafe?(urban?1.35:1.52):1.415;
    const equipmentWidth=modern?1.8:studyCafe?1.35:1.55;
    b(machine,[serviceX,serviceY+.31,-4.98],[equipmentWidth,.55,.64]);
    b(porcelain,[serviceX,serviceY+.31,-4.645],[equipmentWidth-.15,.23,.025]);
    b(bronze,[serviceX,serviceY+.0175,-4.98],[equipmentWidth,.035,.73]);
    mug(...local(serviceX,serviceY,-4.42));
    if(modern&&urban){
      // Low pickup shelf and a vertical menu rhythm, like a station service hatch.
      for(const x of [2.4,3.3,4.2])b(graphite,[x,1,-5.06],[.45,.13,.6]);
      for(const x of [-4.5,-3.8])b(ivory,[x,1.83,-5.35],[.5,.82,.08]);
    }else if(modern){
      b(wood,[.9,1.58,-4.9],[1.6,.32,.65]);b(cream,[.9,1.76,-4.9],[1.4,.035,.5]);
    }else if(dabang&&urban){
      // A record deck and two broad speaker cabinets define the listening bar.
      for(const x of [-4,4]){b(walnut,[x,1.965,-5.03],[.9,1.1,.72]);b(graphite,[x,1.965,-4.66],[.72,.88,.025]);}
      b(graphite,[1.65,1.47,-4.9],[1.6,.12,.8]);cyl(coffee,local(1.65,1.54,-4.9),[.34,.015,.34]);
      b(bronze,[2.15,1.59,-4.8],[.035,.045,.5]);
    }else if(dabang){
      // Tiered pastry display and an herb box belong to the garden diner.
      for(const [x,y] of [[1.4,1.55],[2.65,1.8]]){b(terracotta,[x,(y+1.415)/2,-4.9],[1.15,y-1.415,.7]);b(cream,[x,y+.02,-4.9],[1.08,.04,.65]);}
      b(terracotta,[-4,1.6,-4.9],[.75,.38,.8]);b(leaf,[-4,1.95,-4.9],[.6,.4,.65]);
    }else if(studyCafe){
      if(urban){for(const x of [2.65,3.35,4.05]){b(ivory,[x,1.92,-5.1],[.48,.32,.55]);b(graphite,[x,1.93,-4.81],[.2,.05,.012]);}}
      else{b(deskGreen,[-4,1.48,-4.9],[.8,.12,.6]);b(cream,[-4,1.56,-4.9],[.7,.035,.55]);}
    }else if(urban){
      b(sand,[-3.65,1.2,-4.9],[.9,.2,.65]);b(terracotta,[3.65,1.97,-4.9],[.42,.64,.42]);
      b(ivory,[3.65,2.33,-4.9],[.7,.08,.7]);
    }else{
      b(terracotta,[3.5,1.235,-4.9],[.62,.35,.62]);b(leaf,[3.5,1.62,-4.9],[.8,.42,.75]);
    }
    // Four original comic signs replace the four old directory textures, one each.
    // Their vertical planes stay on the rear boundary, never becoming a canopy.
    let signMap=null;
    if(textures&&typeof document!=='undefined'){
      const canvas=document.createElement('canvas');drawCafeSign(canvas,concept);
      signMap=new THREE.CanvasTexture(canvas);signMap.colorSpace=THREE.SRGBColorSpace;
    }
    const sign=mat(`open cafe directory ${portal.index}`,'#ffffff',signMap?{map:signMap,roughness:1}:{});
    for(const x of [-3.5,3.5])b(frame,[x,1.66,-6.02],[.12,3.32,.12]);
    b(frame,[0,3.3,-6.02],[7.46,2.94,.15]);b(sign,[0,3.3,-5.929],[7.2,2.7,.025]);
    const hit=new THREE.Mesh(new THREE.BoxGeometry(7.46,2.94,.35),new THREE.MeshBasicMaterial({visible:false}));hit.position.set(...local(0,3.3,-5.9));hit.rotation.y=rot;hit.userData={type:'arcade',arcadeIndex:portal.index,kind:'open',areaId:area.id,label:concept.name,conceptId:concept.id};scene.add(hit);interactables.push(hit);
    const coffeeHit=new THREE.Mesh(new THREE.BoxGeometry(10,1.5,1.6),new THREE.MeshBasicMaterial({visible:false}));coffeeHit.position.set(...local(0,.8,-4.9));coffeeHit.rotation.y=rot;coffeeHit.userData={type:'coffee',targetId:`${area.id}-coffee`};scene.add(coffeeHit);interactables.push(coffeeHit);
    for(const table of OPEN_CAFE_TABLES.filter(t=>t.areaId===area.id)){
      if(table.kind==='long'){
        box(tabletop,[table.x,.93,table.z],[table.width,.14,table.depth]);
        if(urban){
          for(const dx of [-table.width*.35,table.width*.35])box(graphite,[table.x+dx,.47,table.z],[.36,.86,table.depth*.85]);
          for(const dx of [-table.width/2+.06,table.width/2-.06])box(graphite,[table.x+dx,1.18,table.z],[.08,.36,table.depth*.9]);
        }
        else{
          for(const dx of [-table.width*.35,table.width*.35])box(wood,[table.x+dx,.45,table.z],[.26,.89,table.depth*.8]);
          box(wood,[table.x,.28,table.z],[table.width*.73,.16,.24]);
          for(const dz of [-.37,.37])box(sand,[table.x,1.006,table.z+dz],[table.width-.24,.012,.52]);
        }
        for(const seat of OPEN_CAFE_SEATS.filter(s=>s.tableId===table.id)){
          const x=seat.x+(table.x-seat.x)*.35,z=seat.z+(table.z-seat.z)*.7;
          // Closed notebooks replace the generic individual mugs without blocking sightlines.
          if(urban){box(cloth,[x,1.035,z],[.42,.045,.3]);box(cream,[x,1.06,z],[.38,.015,.27],undefined,false);}else if(x<table.x){box(deskGreen,[x,1.05,z],[.5,.075,.34]);box(cream,[x,1.093,z],[.46,.012,.3],undefined,false);}
        }
      }else{
        if(!urban&&modern)cyl(tabletop,[table.x,.93,table.z],[table.radius,.14,table.radius*.60],[0,table.rotation,0]);
        else if(urban&&!modern&&!dabang)box(tabletop,[table.x,.93,table.z],[table.radius*1.38,.14,table.radius*1.38],[0,Math.PI/4,0]);
        else if(!urban&&dabang)box(tabletop,[table.x,.93,table.z],[table.radius*1.4,.14,table.radius*1.4]);
        else cyl(tabletop,[table.x,.93,table.z],[table.radius,.14,table.radius]);
        if(dabang&&urban)cyl(bronze,[table.x,.835,table.z],[table.radius*.91,.045,table.radius*.91]);
        if(modern&&!urban){
          cyl(wood,[table.x,.45,table.z],[.24,.89,.24]);cyl(wood,[table.x,.08,table.z],[.5,.12,.5]);
        }else if(modern){
          box(graphite,[table.x,.45,table.z],[.32,.89,.32],[0,Math.PI/4,0]);
          box(ivory,[table.x,.11,table.z],[.66,.16,.66],[0,Math.PI/4,0]);
        }else if(dabang){
          if(urban){cyl(walnut,[table.x,.45,table.z],[.24,.89,.24]);cyl(bronze,[table.x,.075,table.z],[.48,.1,.48]);}
          else{box(terracotta,[table.x,.45,table.z],[.52,.89,.52]);box(sand,[table.x,.075,table.z],[.75,.1,.75]);}
        }else if(!urban){
          box(stone,[table.x,.46,table.z],[.64,.87,.64]);
        }else{
          for(const dx of [-.29,.29])box(wood,[table.x+dx,.45,table.z],[.09,.89,.7]);
          box(wood,[table.x,.22,table.z],[.65,.08,.09]);
        }
      }
      if(dabang){
        // One object family per dining room, leaving most of the table useful.
        if(urban){cyl(bronze,[table.x,1.18,table.z+.28],[.025,.34,.025]);add('cone',cream,[table.x,1.43,table.z+.28],[.23,.23,.23]);}
        else{box(sand,[table.x,1.08,table.z],[.32,.16,.32]);box(leaf,[table.x,1.24,table.z],[.35,.2,.35]);}
      }else if(studyCafe){
        // 23 cm central organizer keeps all eight faces visible across the desk.
        box(walnut,[table.x,1.12,table.z],[table.width-.3,.23,.09]);
        for(const dx of (urban?[-1.8,1.8]:[0])){
          box(bronze,[table.x+dx,1.3,table.z],[.055,.57,.055]);
          box(deskGreen,[table.x+dx,1.59,table.z],[urban?.9:table.width-.4,.12,.3]);
          box(inside,[table.x+dx,1.522,table.z],[urban?.81:table.width-.5,.016,.22]);
        }
      }else if(modern&&urban){
        box(graphite,[table.x+.2,1.025,table.z],[.35,.05,.24]);
      }
    }
    for(const seat of OPEN_CAFE_SEATS.filter(s=>s.areaId===area.id)){
      const chairLocal=(x,y,z)=>[seat.x+Math.cos(seat.rotation)*x+Math.sin(seat.rotation)*z,y,seat.z-Math.sin(seat.rotation)*x+Math.cos(seat.rotation)*z];
      const c=(m,p,size)=>box(m,chairLocal(...p),size,[0,seat.rotation,0]);
      // All eight families retain the canonical seat plane and occupied chair envelope.
      c(urban?frame:modern||studyCafe?wood:dabang?terracotta:stone,[0,.47,0],[.74,.12,.7]);
      c(urban?cloth:dabang?sand:studyCafe?deskGreen:ivory,[0,.57,.015],[.7,.13,.64]);
      if(dabang&&urban){
        c(walnut,[0,1.01,-.3],[.75,.86,.1]);c(burgundy,[0,1.04,-.235],[.69,.74,.07]);
        for(const x of [-.3,.3]){c(walnut,[x,.26,0],[.08,.42,.53]);c(burgundy,[x,.76,-.02],[.1,.16,.57]);}
      }else if(dabang){
        c(terracotta,[0,1.01,-.3],[.71,.86,.1]);c(sand,[0,1.08,-.235],[.55,.56,.025]);
        for(const x of [-.28,.28])c(terracotta,[x,.26,0],[.1,.42,.56]);
      }else if(modern&&urban){
        c(graphite,[0,.94,-.3],[.75,.39,.08]);c(bronze,[0,.94,-.25],[.65,.27,.025]);
        for(const x of [-.29,.29]){c(graphite,[x,.27,0],[.045,.48,.6]);c(graphite,[x,.78,-.3],[.045,.62,.045]);}
      }else if(modern){
        for(const x of [-.29,.29]){c(wood,[x,.63,-.29],[.075,1.22,.08]);c(wood,[x,.24,.23],[.075,.48,.08]);}
        for(const y of [.86,1.12])c(wood,[0,y,-.29],[.65,.12,.08]);
      }else if(studyCafe&&urban){
        c(graphite,[0,.86,-.3],[.12,.7,.08]);c(deskGreen,[0,1.09,-.25],[.58,.55,.11]);
        c(graphite,[0,.24,0],[.085,.42,.085]);c(graphite,[0,.07,0],[.68,.07,.58]);
      }else if(studyCafe){
        c(wood,[0,1.07,-.3],[.7,.61,.1]);c(deskGreen,[0,1.09,-.235],[.58,.55,.025]);
        for(const x of [-.29,.29]){c(wood,[x,.3,-.28],[.075,.6,.075]);c(wood,[x,.065,0],[.075,.08,.62]);c(wood,[x,.3,.27],[.075,.6,.075]);}
      }else if(urban){
        // Gallery cantilever chairs have a quiet, broad slab back and thin steel runners.
        c(ivory,[0,.95,-.3],[.73,.35,.09]);
        for(const x of [-.29,.29]){c(bronze,[x,.29,.25],[.055,.48,.055]);c(bronze,[x,.07,0],[.055,.055,.6]);c(bronze,[x,.72,-.3],[.055,.4,.055]);}
      }else{
        // Courtyard stone blocks replace the generic spindly cafe chair.
        c(stone,[0,.26,0],[.56,.42,.53]);c(sand,[0,.82,-.29],[.73,.37,.12]);
      }
    }
  }
  // Only the north study café is an enclosed building with a separate indoor zone.
  const study=STUDY_PORTAL,front=study.z+study.depth/2;
  const studyWall=mat('study cafe enclosed plaster',urban?'#bacbd2':'#c8d1bc'),studyRoof=mat('study cafe roof',urban?'#607d88':'#798d77');
  box(studyWall,[study.x,2.3,study.z],[study.width,4.6,study.depth]);box(studyRoof,[study.x,4.68,study.z],[study.width+.35,.2,study.depth+.3]);
  box(darkWood,[0,1.48,front+.07],[2,2.96,.18]);box(inside,[0,1.5,front+.18],[1.68,2.7,.05]);box(wood,[0,1.5,front+.22],[.06,2.7,.06]);box(bronze,[.6,1.3,front+.27],[.06,.42,.06]);
  for(const x of [-5.5,5.5]){box(wood,[x,1.9,front+.09],[4.9,2.45,.17]);box(glass,[x,1.9,front+.2],[4.6,2.2,.05]);for(const dx of [-1.15,1.15])box(wood,[x+dx,1.9,front+.25],[.07,2.2,.06]);box(cream,[x,.73,front+.14],[5.1,.12,.35]);}
  // Original book-and-spark fascia: a wide canvas matching the physical face.
  // Reuses the north sign's single texture/material slot, with no floating labels.
  let studyMap=null;
  if(textures&&typeof document!=='undefined'){
    const canvas=document.createElement('canvas');drawStudyCafeSign(canvas,getRegionalStudyConcept(regionId));
    studyMap=new THREE.CanvasTexture(canvas);studyMap.colorSpace=THREE.SRGBColorSpace;
  }
  const studySign=mat('스터디 카페 · north study sign','#ffffff',studyMap?{map:studyMap,roughness:1}:{});
  box(darkWood,[0,3.79,front+.09],[12.3,1.43,.18]);box(studySign,[0,3.79,front+.2],[12,1.25,.04]);
  const studyHit=new THREE.Mesh(new THREE.BoxGeometry(2.4,3.6,1.6),new THREE.MeshBasicMaterial({visible:false}));studyHit.position.set(study.door.x,1.6,study.door.z-.35);studyHit.userData={type:'study',zoneId:STUDY_ZONE_ID,label:getRegionalStudyConcept(regionId).name};scene.add(studyHit);interactables.push(studyHit);
  add(new THREE.TorusGeometry(.65,.045,5,28),studyRoof,[study.door.x,.07,study.door.z],[1,1,1],[-Math.PI/2,0,0],false);
  // A foreground welcome plinth describes the schematic nature in textures, not geographic claims.
  const map=textures?labelTexture(urban?'EAST · STATION WALK':'WEST · GARDEN WALK','분위기에서 영감을 받은 가상 광장 · 실제 배치와 다릅니다',urban?'#355968':'#4b6655'):null,welcome=mat('plaza welcome sign','#eee6d2',map?{map}:{});box(urban?stone:wood,[0,.38,22],[7,.75,.55]);box(welcome,[0,.79,22],[6.85,.04,.5],[-.18,0,0]);
  const hemisphere=new THREE.HemisphereLight(urban?'#f4f8fa':'#fff6df',urban?'#8e9da5':'#8f9c84',2.5);scene.add(hemisphere);const sun=new THREE.DirectionalLight(urban?'#fff6e3':'#fff0cc',3);sun.position.set(-28,45,25);sun.target.position.set(0,0,0);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-46,right:46,top:43,bottom:-43,near:1,far:120});sun.shadow.normalBias=.045;sun.shadow.bias=-.0001;sun.shadow.radius=3;scene.add(sun,sun.target);const fill=new THREE.DirectionalLight('#d5e5df',.8);fill.position.set(25,20,5);scene.add(fill);
  for(const b of batches.values()){const mesh=new THREE.InstancedMesh(b.geometry,b.material,b.items.length);mesh.name=b.material.name;mesh.userData.role=b.role;b.items.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.castShadow=b.shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();scene.add(mesh);}
  // 1 m near plane gives 10x depth precision over the former 0.1 m plane.
  // Minimum orbit radius is 10 m; avatar and navigation surface stay well beyond it.
  const camera=new THREE.PerspectiveCamera(44,1.6,1,240);camera.position.set(12,51,55);camera.lookAt(0,0,-1);camera.updateMatrixWorld();
  const dispose=()=>{const gs=new Set(),ms=new Set(),ts=new Set();scene.traverse(o=>{if(o.geometry)gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){ms.add(m);if(m.map)ts.add(m.map);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());};
  return {scene,camera,sun,interactables,materials,portals,regionId,theme,studyPortal:STUDY_PORTAL,dispose,stats:{regionId,theme,cafeConcepts:OPEN_CAFE_AREAS.map(a=>getRegionalCafeConcept(regionId,a.id).id),boundaryWallCount:OPEN_CAFE_BOUNDARIES.length,backdropInstances:[...batches.values()].filter(b=>b.role==='backdrop').reduce((n,b)=>n+b.items.length,0),staticDrawCalls:batches.size,staticInstances:[...batches.values()].reduce((n,b)=>n+b.items.length,0),seatCount:PLAZA_SEATS.length,tableCount:OPEN_CAFE_TABLES.length,storefrontCount:5,openCafeCount:4,studyBuildingCount:1,activePortals:portals.length,area:66*48,schematic:true},cameraTarget:{x:0,y:.7,z:-1}};
}

/** Mounts the real scene. It never creates simulated participants or a synthetic online count. */
export async function createCafeScene({ canvas, mount, onMove, onSeat, onInteract, onNpcActivate, onZoneChange, onReady, onError, zoneId: initialZoneId = 'interior', regionId: initialRegionId = DEFAULT_REGION_ID, cafes: initialCafes = [], rendererFactory = options => new THREE.WebGLRenderer(options) } = {}) {
  if (!canvas && !mount) throw new Error('카페 화면을 표시할 요소가 없습니다.');
  const ownsCanvas=!canvas;if(!canvas){canvas=document.createElement('canvas');mount.append(canvas);}mount ||= canvas.parentElement;
  canvas.style.cssText+=';display:block;width:100%;height:100%;touch-action:none;outline:none;';canvas.setAttribute('aria-label',initialZoneId==='plaza'?'동네 공유 광장. 방향키로 걷고, Space로 점프하고, E 키로 가까운 오픈 카페 자리나 위쪽 스터디 카페를 이용하세요.':'스터디 카페 실내. 방향키로 걷고, E 키로 가까운 자리나 광장 출구를 이용하세요.');canvas.tabIndex=0;
  let renderer;
  try { renderer=rendererFactory({canvas,antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:false}); }
  catch(error){if(ownsCanvas)canvas.remove();onError?.(error);throw error;}
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  let zoneId=initialZoneId,cafes=Array.isArray(initialCafes)?initialCafes:[],regionId=normalizePlazaRegion(initialRegionId),world=getWorld(zoneId),room=zoneId==='plaza'?buildPlazaGeometryScene({cafes,regionId}):buildRoomGeometryScene({study:true,regionId}),{scene,camera}=room,avatars=createAvatarSystem(scene),allParticipants=[];
  let npcs=createPlazaNpcs({regionId,zoneId}),npcAvatars=createAvatarSystem(scene,{capacity:NPC_CAPACITY,detailedLimit:0}),npcMarkers=createNpcMarkers(scene),npcsVisible=true,npcElapsed=0;
  let pendingDestination=null,transitionPending=false,activeDoor=null,followSelf=false,portals=getCafePortals(cafes);
  const labelHost=document.createElement('div');labelHost.className='cafe-scene-labels';labelHost.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2;';mount?.append(labelHost);
  const labels=new Map(),bubbleElements=new Map(),speechBubbles=new Map(),peers=new Map(),keys=new Set(),pointerInput=createScenePointerInput(),listeners=[];
  let resolveFirstFrame, rejectFirstFrame; const firstFrame = new Promise((resolve,reject)=>{resolveFirstFrame=resolve;rejectFirstFrame=reject;}); let failed=false;
  const media=window.matchMedia?.('(prefers-reduced-motion: reduce)'),coarsePointer=window.matchMedia?.('(pointer: coarse)')?.matches||false;let reducedMotion=media?.matches||false;
  let self=null,selfId=null,path=[],pendingSeat=null,gestureEnd=0,gestureReturnSeatId=null,joystick={x:0,z:0},paused=false,disposed=false,ready=false,frame=0,lastTime=0,lastEmit=0,lastLabelUpdate=0,quality=coarsePointer||window.devicePixelRatio>2?'medium':'high',shadows=true;
  let width=1,height=1,orbit=zoneId==='plaza'?{yaw:.18,pitch:.82,distance:60}:{yaw:.64,pitch:.60,distance:30},target=new THREE.Vector3(0,.7,-.7),targetGoal=target.clone(),lastPose=null,lastFrameDelta=0;
  const raycaster=new THREE.Raycaster(),pointerNdc=new THREE.Vector2(),floorPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0),point=new THREE.Vector3();
  const ringGeo=new THREE.RingGeometry(.36,.40,40),ringMat=new THREE.MeshBasicMaterial({color:'#547c67',transparent:true,opacity:.7,side:THREE.DoubleSide,depthWrite:false}),selfRing=new THREE.Mesh(ringGeo,ringMat);selfRing.rotation.x=-Math.PI/2;selfRing.position.y=.065;selfRing.visible=false;scene.add(selfRing);
  const clickRing=new THREE.Mesh(new THREE.RingGeometry(.12,.17,32),new THREE.MeshBasicMaterial({color:'#e6ab6b',transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide}));clickRing.rotation.x=-Math.PI/2;clickRing.position.y=.07;clickRing.visible=false;scene.add(clickRing);let clickUntil=0;
  const avatarShadowMat=new THREE.MeshBasicMaterial({map:radialTexture(),color:'#374337',transparent:true,opacity:.6,depthWrite:false}),avatarShadows=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),avatarShadowMat,200);avatarShadows.count=0;avatarShadows.frustumCulled=false;scene.add(avatarShadows);const shadowDummy=new THREE.Object3D();
  function addExitMarker(){if(zoneId==='plaza')return;const exit=new THREE.Mesh(new THREE.BoxGeometry(2,.06,1),new THREE.MeshStandardMaterial({color:'#b8c8a5'}));exit.name='return to shared plaza';exit.position.set(CAFE_EXIT.x,.045,CAFE_EXIT.z);exit.userData={type:'exit'};scene.add(exit);room.interactables.push(exit);}
  addExitMarker();
  const keyboardAvailable=()=>!inputFocused()&&(!document.activeElement||document.activeElement===canvas||['BODY','HTML'].includes(document.activeElement.tagName));
  function stopMovement(){path=[];pendingSeat=null;pendingDestination=null;keys.clear();joystick={x:0,z:0};if(self)self.moving=false;}
  function fail(error){if(failed||disposed)return;failed=true;paused=true;stopMovement();dispose();rejectFirstFrame(error);onError?.(error);}
  const listen=(el,type,fn,options)=>{el.addEventListener(type,fn,options);listeners.push(()=>el.removeEventListener(type,fn,options));};
  function resize(){if(disposed)return;const rect=canvas.getBoundingClientRect();width=Math.max(1,rect.width||mount?.clientWidth||1);height=Math.max(1,rect.height||mount?.clientHeight||1);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,quality==='low'?1:quality==='medium'?1.35:1.75));renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();}
  function updateCamera(delta){target.lerp(targetGoal,reducedMotion?1:1-Math.exp(-5*delta));if(target.distanceToSquared(targetGoal)<1e-6)target.copy(targetGoal);const distance=orbit.distance*(camera.aspect<.8?1.25:1);camera.position.set(target.x+Math.sin(orbit.yaw)*Math.cos(orbit.pitch)*distance,target.y+Math.sin(orbit.pitch)*distance,target.z+Math.cos(orbit.yaw)*Math.cos(orbit.pitch)*distance);camera.lookAt(target);camera.updateMatrixWorld();}
  function emit(force=false){if(!self)return;const now=performance.now(),pose={zoneId,...(Number.isInteger(self.zoneEpoch)?{zoneEpoch:self.zoneEpoch}:{}),x:+self.x.toFixed(3),z:+self.z.toFixed(3),rotation:+Math.atan2(Math.sin(self.rotation),Math.cos(self.rotation)).toFixed(3),action:self.action||'idle'};if((force||now-lastEmit>=110)&&JSON.stringify(pose)!==lastPose){lastEmit=now;lastPose=JSON.stringify(pose);onMove?.(pose);}}
  function stand(){if(!self)return;self.action='idle';gestureEnd=0;gestureReturnSeatId=null;pendingSeat=null;}
  function moveTo(x,z){if(!self||paused||transitionPending)return false;const p=nearestWalkable(typeof x==='object'?x:{x:Number(x),z:Number(z)},AVATAR_RADIUS,zoneId);path=findPath(self,p,AVATAR_RADIUS,zoneId);if(!path.length)return false;stand();pendingDestination=null;followSelf=true;clickRing.position.set(p.x,.072,p.z);clickRing.visible=true;clickUntil=performance.now()+1300;return true;}
  function moveToSeat(value){if(!self||paused||transitionPending)return false;const id=typeof value==='string'?value:value?.id,seat=world.seats.find(s=>s.id===id);if(!seat)return false;const occupied=[...peers.values()].some(p=>p.action==='sit'&&Math.hypot(p.targetX-seat.x,p.targetZ-seat.z)<.45);if(occupied){onInteract?.({type:'occupied',targetId:seat.id});return false;}stand();pendingDestination=null;path=findPath(self,seat,AVATAR_RADIUS,zoneId);pendingSeat=seat;followSelf=true;if(Math.hypot(self.x-seat.x,self.z-seat.z)<.12)finishSeat();return Boolean(path.length)||self.action==='sit';}
  function finishSeat(){if(!self||!pendingSeat)return;const seat=pendingSeat;pendingSeat=null;path=[];self.x=seat.x;self.z=seat.z;self.rotation=seat.rotation;self.action='sit';emit(true);}
  function emote(action){if(!self||paused||transitionPending||!AVATAR_ACTIONS.includes(action))return false;if(self.action===action&&gestureEnd>performance.now())return false;if(action==='sit'){const seat=world.seats.find(s=>Math.hypot(s.x-self.x,s.z-self.z)<.2);if(!seat)return false;}const seatedBefore=self.action==='sit'||gestureReturnSeatId;gestureReturnSeatId=ACTION_DURATIONS[action]&&action!=='jump'&&action!=='dance'&&seatedBefore?world.seats.find(s=>Math.hypot(s.x-self.x,s.z-self.z)<.055)?.id||null:null;path=[];pendingSeat=null;pendingDestination=null;self.action=action;gestureEnd=ACTION_DURATIONS[action]?performance.now()+ACTION_DURATIONS[action]:0;emit(true);return true;}
  function requestZone(next,portal){if(!self||paused||transitionPending||next===zoneId||typeof onZoneChange!=='function')return false;transitionPending=true;stopMovement();const pose={...entryForZone(next),rotation:Math.PI,action:'idle',zoneId:next};onZoneChange?.({zoneId:next,pose,cafeId:next==='plaza'||next===STUDY_ZONE_ID?null:next,portal});return true;}
  function showArcade(portal){if(!portal)return false;onInteract?.({type:'arcade',index:portal.index,arcadeIndex:portal.index,cafes:portal.cafes,portal});return true;}
  function moveToCafe(id){if(zoneId!=='plaza'||!self||transitionPending)return false;const portal=getPortalByCafe(cafes,id);return Boolean(portal&&moveTo(portal.target));}
  function moveToStudy(){if(zoneId!=='plaza'||!self||transitionPending)return false;if(!moveTo(STUDY_PORTAL.door))return false;pendingDestination={zoneId:STUDY_ZONE_ID,portal:STUDY_PORTAL};if(Math.hypot(self.x-STUDY_PORTAL.door.x,self.z-STUDY_PORTAL.door.z)<.18)requestZone(STUDY_ZONE_ID,STUDY_PORTAL);return true;}
  function returnToPlaza(){if(zoneId==='plaza'||!self||transitionPending)return false;if(!moveTo(CAFE_EXIT))return false;pendingDestination={zoneId:'plaza',portal:null};if(Math.hypot(self.x-CAFE_EXIT.x,self.z-CAFE_EXIT.z)<.18)requestZone('plaza');return true;}
  function nearestDoor(position=self){if(!position)return null;if(zoneId!=='plaza')return Math.hypot(position.x-CAFE_EXIT.x,position.z-CAFE_EXIT.z)<1?{id:'exit',exit:true}:null;return [STUDY_PORTAL,...portals].find(p=>Math.hypot(position.x-p.door.x,position.z-p.door.z)<1.1)||null;}
  function activateNpc(id){if(disposed||paused||transitionPending||document.hidden||zoneId!=='plaza'||!npcsVisible)return false;const npc=npcs.list().find(n=>n.id===id);if(!npc)return false;stopMovement();onNpcActivate?.(npc);return true;}
  function interact(){if(!self||paused||transitionPending)return;const door=nearestDoor();if(door){if(door.exit)requestZone('plaza');else if(door.kind==='study')requestZone(STUDY_ZONE_ID,STUDY_PORTAL);else showArcade(door);return;}const seat=world.seats.filter(s=>Math.hypot(s.x-self.x,s.z-self.z)<1.5).sort((a,b)=>Math.hypot(a.x-self.x,a.z-self.z)-Math.hypot(b.x-self.x,b.z-self.z))[0];if(seat){onSeat?.({seatId:seat.id,zoneId});return;}const item=world.interactables.find(s=>Math.hypot(s.x-self.x,s.z-self.z)<s.radius);if(item){onInteract?.({type:item.type,targetId:item.id});return;}const npc=npcs.list().filter(n=>Math.hypot(n.x-self.x,n.z-self.z)<2).sort((a,b)=>Math.hypot(a.x-self.x,a.z-self.z)-Math.hypot(b.x-self.x,b.z-self.z))[0];if(npc){activateNpc(npc.id);return;}onInteract?.({type:'nearby',targetId:null});}
  function floorClick(event){if(!self||paused||transitionPending)return;const rect=canvas.getBoundingClientRect();pointerNdc.set((event.clientX-rect.left)/width*2-1,-(event.clientY-rect.top)/height*2+1);raycaster.setFromCamera(pointerNdc,camera);const hit=raycaster.intersectObjects(room.interactables,false)[0],npcHit=npcMarkers.hitTest(raycaster);if(npcHit&&(!hit||npcHit.distance<hit.distance)){
      // Explicit taps only: compare real visible surfaces so enlarged body targets
      // cannot select an NPC through a counter, building, sign, or another person.
      const occluded=raycaster.intersectObjects(scene.children,true).some(h=>{const m=Array.isArray(h.object.material)?h.object.material[h.face?.materialIndex||0]:h.object.material;return h.distance<npcHit.distance-.02&&h.object.visible&&m?.visible!==false&&(!m?.transparent||m.opacity>=.5);});
      if(!occluded&&activateNpc(npcHit.id))return;
    }if(hit){const data=hit.object.userData;if(data.type==='arcade'){showArcade(portals.find(p=>p.index===data.arcadeIndex));return;}if(data.type==='study'){moveToStudy();return;}if(data.type==='exit'){returnToPlaza();return;}if(data.type==='coffee'){onInteract?.({type:'coffee',targetId:data.targetId});return;}onSeat?.({seatId:data.seatId,zoneId});return;}if(raycaster.ray.intersectPlane(floorPlane,point)){if(zoneId!=='plaza'&&Math.hypot(point.x-CAFE_EXIT.x,point.z-CAFE_EXIT.z)<.9){returnToPlaza();return;}const nearby=world.interactables.find(i=>Math.hypot(point.x-i.x,point.z-i.z)<.55);if(nearby){onInteract?.({type:nearby.type,targetId:nearby.id});return;}moveTo(point.x,point.z);}}
  function clearPointerInput(){for(const id of pointerInput.reset()){try{canvas.releasePointerCapture?.(id);}catch{}}}
  listen(canvas,'pointerdown',event=>{if(paused||disposed||document.hidden)return;if(!pointerInput.begin(event,performance.now()))return;canvas.focus({preventScroll:true});try{canvas.setPointerCapture(event.pointerId);}catch{}});
  listen(canvas,'pointermove',event=>{if(paused||disposed)return;const change=pointerInput.move(event);if(change?.kind==='zoom')orbit.distance=clamp(orbit.distance*change.scale,10,zoneId==='plaza'?105:42);else if(change?.kind==='orbit'){orbit.yaw=clamp(orbit.yaw-change.dx*.006,-1.15,1.2);orbit.pitch=clamp(orbit.pitch+change.dy*.004,.3,1.18);}});
  const pointerEnd=event=>{const tap=pointerInput.end(event,performance.now(),event.type!=='pointerup');if(tap)floorClick(event);};
  listen(canvas,'pointerup',pointerEnd);listen(canvas,'pointercancel',pointerEnd);listen(canvas,'lostpointercapture',pointerEnd);
  // Window releases also clean up if a browser could not establish pointer capture.
  listen(window,'pointerup',pointerEnd);listen(window,'pointercancel',pointerEnd);
  listen(canvas,'wheel',event=>{if(paused)return;event.preventDefault();orbit.distance=clamp(orbit.distance*Math.exp(clamp(event.deltaY,-100,100)*.0014),10,zoneId==='plaza'?105:42);},{passive:false});
  listen(canvas,'contextmenu',event=>event.preventDefault());
  listen(window,'keydown',event=>{if(event.defaultPrevented||paused||!keyboardAvailable()||event.isComposing||event.keyCode===229||event.ctrlKey||event.metaKey||event.altKey)return;const key=event.key.toLowerCase();if((event.code==='Space'||key===' '||key==='spacebar')&&document.activeElement===canvas&&!event.repeat&&!event.shiftKey){if(emote('jump'))event.preventDefault();return;}if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key)){keys.add(key);event.preventDefault();}if(key==='e'&&!event.repeat)interact();if(key==='escape'){path=[];keys.clear();joystick={x:0,z:0};}});
  listen(document,'focusin',()=>{if(!keyboardAvailable()){stopMovement();clearPointerInput();}});
  listen(window,'keyup',event=>keys.delete(event.key.toLowerCase()));listen(window,'blur',()=>{stopMovement();clearPointerInput();});
  listen(document,'visibilitychange',()=>{if(document.hidden){stopMovement();clearPointerInput();lastTime=0;}});
  listen(canvas,'webglcontextlost',event=>{event.preventDefault();fail(new Error('그래픽 연결이 중단됐어요. 화면을 새로 열어 주세요.'));});
  if(media)listen(media,'change',event=>{reducedMotion=event.matches;});
  let speechFontRevision=0;
  if(document.fonts?.addEventListener)listen(document.fonts,'loadingdone',()=>{speechFontRevision++;lastLabelUpdate=0;});
  function clearSpeechBubbles(){speechBubbles.clear();for(const el of bubbleElements.values())el.remove();bubbleElements.clear();}
  // Full replacement. Only server-confirmed live messages belong here; the network
  // client owns that decision. Expiry is performance.now() time, never server time.
  function setSpeechBubbles(values=[]){
    if(disposed)return false;
    const now=performance.now(),keep=new Set();
    for(const value of(Array.isArray(values)?values:[]).slice(0,200)){
      if(!value||value.presenceId==null||value.id==null||typeof value.text!=='string'||!Number.isFinite(value.expiresAt)||value.expiresAt<=now)continue;
      const id=String(value.presenceId);if(id!==String(selfId)&&!peers.has(id))continue;
      const text=value.text;if(text.length>560||!text.trim())continue;
      keep.add(id);speechBubbles.set(id,{id:String(value.id),text,expiresAt:Math.min(value.expiresAt,now+10000)});
    }
    for(const id of speechBubbles.keys())if(!keep.has(id)){speechBubbles.delete(id);bubbleElements.get(id)?.remove();bubbleElements.delete(id);}
    lastLabelUpdate=0;return true;
  }
  function pruneSpeechBubbles(now){for(const [id,bubble]of speechBubbles)if(bubble.expiresAt<=now||(id!==String(selfId)&&!peers.has(id))){speechBubbles.delete(id);bubbleElements.get(id)?.remove();bubbleElements.delete(id);}}
  // A retired furniture lease must not leave an avatar sitting in empty air.
  const seatedActionAt=(action,position)=>action==='sit'&&!world.seats.some(s=>Math.hypot(s.x-position.x,s.z-position.z)<.055)?'idle':action||'idle';
  function setParticipants(values=[]){if(!Array.isArray(values))values=[];allParticipants=values.slice(0,200);const keep=new Set();for(const raw of allParticipants){if(!raw||raw.id==null||String(raw.id)===String(selfId))continue;const id=String(raw.id),pose=raw.pose||raw;if((pose.zoneId??raw.zoneId??zoneId)!==zoneId||!Number.isFinite(pose.x)||!Number.isFinite(pose.z))continue;keep.add(id);let p=peers.get(id);if(!p){p={id,x:pose.x,z:pose.z,rotation:pose.rotation||0,seed:[...id].reduce((n,s)=>n+s.charCodeAt(0),0)};peers.set(id,p);}p.targetX=clamp(pose.x,world.bounds.minX+AVATAR_RADIUS,world.bounds.maxX-AVATAR_RADIUS);p.targetZ=clamp(pose.z,world.bounds.minZ+AVATAR_RADIUS,world.bounds.maxZ-AVATAR_RADIUS);p.targetRotation=pose.rotation||0;p.name=String(raw.name||raw.nickname||'방문자').slice(0,24);p.avatar=normalizeAvatar(raw.avatar);p.action=seatedActionAt(pose.action,pose);}
    for(const id of peers.keys())if(!keep.has(id)){peers.delete(id);labels.get(id)?.remove();labels.delete(id);}pruneSpeechBubbles(performance.now());}
  function setSelf(value){if(!value){clearPointerInput();gestureEnd=0;gestureReturnSeatId=null;clearSpeechBubbles();if(selfId){labels.get(String(selfId))?.remove();labels.delete(String(selfId));}self=null;selfId=null;selfRing.visible=false;stopMovement();return;}const pose=value.pose||value;if(pose.zoneId&&pose.zoneId!==zoneId)setZone(pose.zoneId,{pose});const prevId=selfId;selfId=String(value.id||'local-preview');if(prevId&&prevId!==selfId){gestureEnd=0;gestureReturnSeatId=null;clearSpeechBubbles();}peers.delete(selfId);if(!self||prevId!==selfId){const start=nearestWalkable({x:pose.x??world.entry.x,z:pose.z??world.entry.z},AVATAR_RADIUS,zoneId);self={id:selfId,isSelf:true,...start,rotation:pose.rotation??Math.PI,name:String(value.name||value.nickname||'나'),avatar:normalizeAvatar(value.avatar),action:seatedActionAt(pose.action,start),seed:0,zoneEpoch:pose.zoneEpoch};path=[];lastPose=null;if(!prevId)frameSelf(true);}else{self.name=String(value.name||value.nickname||self.name);if(value.avatar)self.avatar=normalizeAvatar(value.avatar);if(Number.isInteger(pose.zoneEpoch))self.zoneEpoch=pose.zoneEpoch;if(value.teleport){const p=nearestWalkable(pose,AVATAR_RADIUS,zoneId);self.x=p.x;self.z=p.z;path=[];}if(pose.action)self.action=seatedActionAt(pose.action,self);}selfRing.visible=true;}
  function rebuildGeometry({preserveView=false}={}){clearPointerInput();for(const[id,el]of labels)if(id.startsWith('local-npc:')){el.remove();labels.delete(id);}for(const node of[selfRing,clickRing,avatarShadows])scene.remove(node);avatars.dispose();npcAvatars.dispose();npcMarkers.dispose();npcs.dispose();room.dispose();room=zoneId==='plaza'?buildPlazaGeometryScene({cafes,regionId}):buildRoomGeometryScene({study:true,regionId});({scene,camera}=room);avatars=createAvatarSystem(scene);npcs=createPlazaNpcs({regionId,zoneId});npcs.setVisible(npcsVisible);npcAvatars=createAvatarSystem(scene,{capacity:NPC_CAPACITY,detailedLimit:0});npcMarkers=createNpcMarkers(scene);npcElapsed=0;for(const node of[selfRing,clickRing,avatarShadows])scene.add(node);addExitMarker();setShadows(shadows);setQuality(quality);resize();if(!preserveView)resetView();updateCamera(0);setParticipants(allParticipants);}
  function setZone(next,{pose}={}){if(disposed||typeof next!=='string'||!next)return false;const changed=zoneId!==next;transitionPending=false;activeDoor=null;stopMovement();clearPointerInput();zoneId=next;world=getWorld(zoneId);canvas.setAttribute('aria-label',zoneId==='plaza'?'동네 공유 광장. 방향키로 걷고, Space로 점프하고, E 키로 가까운 오픈 카페 자리나 위쪽 스터디 카페를 이용하세요.':'스터디 카페 실내. 방향키로 걷고, E 키로 가까운 자리나 광장 출구를 이용하세요.');if(changed){gestureEnd=0;gestureReturnSeatId=null;clearSpeechBubbles();rebuildGeometry();}if(self&&(changed||pose)){const p=nearestWalkable(pose||world.entry,AVATAR_RADIUS,zoneId);Object.assign(self,p,{rotation:pose?.rotation??Math.PI,action:seatedActionAt(pose?.action,p),zoneEpoch:pose?.zoneEpoch??self.zoneEpoch});lastPose=null;selfRing.position.set(self.x,.066,self.z);if(changed)frameSelf(true);}return true;}
  function replaceCatalog(values){const next=Array.isArray(values)?values:[],nextPortals=getCafePortals(next),key=list=>JSON.stringify(list.map(p=>p.cafes.map(c=>[c.key,c.name])));const changed=key(portals)!==key(nextPortals);cafes=next;portals=nextPortals;return changed;}
  function setCafes(values){if(disposed)return false;const changed=replaceCatalog(values);if(changed){pendingDestination=null;activeDoor=null;if(zoneId==='plaza'){stopMovement();rebuildGeometry({preserveView:true});}}return true;}
  // Theme and catalog change atomically, even when both regional rooms use 'plaza'.
  // The rebuild is synchronous: no old theme callback can overwrite newer geometry or poses.
  function setRegion(id,values){if(disposed)return false;const next=normalizePlazaRegion(id),changed=regionId!==next,catalogChanged=values!==undefined?replaceCatalog(values):false;if(!changed&&!catalogChanged)return true;regionId=next;stopMovement();activeDoor=null;clickRing.visible=false;if(changed){clearSpeechBubbles();transitionPending=false;gestureEnd=0;gestureReturnSeatId=null;if(self&&ACTION_DURATIONS[self.action])self.action='idle';clearPointerInput();setParticipants([]);}if(zoneId==='plaza')rebuildGeometry({preserveView:true});return true;}
  // NPCs use their fixed gold marker and on-demand interaction, never moving name tags.
  function updateLabels(visible,now){
    pruneSpeechBubbles(now);
    const showLabels=new Set(),showBubbles=new Set(),anchors=new Map(),occupied=[],point=new THREE.Vector3();
    const overlaps=(r,pad=4)=>occupied.some(o=>r.x<o.x+o.w+pad&&r.x+r.w+pad>o.x&&r.y<o.y+o.h+pad&&r.y+r.h+pad>o.y);
    for(const p of visible){point.set(p.x,Number.isFinite(p.labelHeight)?p.labelHeight:p.action==='sit'?2.0:2.15,p.z).project(camera);if(point.z>1||point.z< -1||Math.abs(point.x)>1||Math.abs(point.y)>1)continue;anchors.set(String(p.id),{p,x:(point.x*.5+.5)*width,y:(-point.y*.5+.5)*height});}
    // Reserve the nearby name-label band before positioning bubbles above it.
    const labelRows=[...anchors.entries()].slice(0,quality==='low'?16:40);
    for(const [id,a]of labelRows){const w=Math.min(146,32+[...String(a.p.name||'방문자')].length*10),r={x:clamp(a.x-w/2,4,Math.max(4,width-w-4)),y:a.y-24,w,h:22};if(overlaps(r))continue;occupied.push(r);showLabels.add(id);let el=labels.get(id);if(!el){el=document.createElement('div');el.className='cafe-avatar-label';el.style.cssText='position:absolute;left:0;top:0;max-width:146px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:20px;padding:4px 9px;background:rgba(255,253,246,.94);border:1px solid rgba(91,111,89,.18);box-shadow:0 2px 6px #34443318;color:#3f5548;font:600 11px/1.2 system-ui,sans-serif;';labelHost.append(el);labels.set(id,el);}el.textContent=(a.p.name||'방문자')+(a.p.isSelf?' · 나':'');el.style.display='block';el.style.transform=`translate(${r.x+r.w/2}px,${a.y}px) translate(-50%,-100%)`;el.style.borderColor=a.p.isNpc?'#c78e37':a.p.isSelf?'#739580':'rgba(91,111,89,.18)';}
    const messages=[...speechBubbles.entries()].filter(([id])=>anchors.has(id)).sort((a,b)=>Number(b[0]===String(selfId))-Number(a[0]===String(selfId))||b[1].expiresAt-a[1].expiresAt).slice(0,quality==='low'?4:10);
    for(const [id,bubble]of messages){const a=anchors.get(id);let el=bubbleElements.get(id);if(!el){/* cafe-avatar-speech: production DOM helper */el=createSpeechElement(document);labelHost.append(el);bubbleElements.set(id,el);}
      const {w,h}=layoutSpeechElement(el,{text:bubble.text,name:a.p.name,viewportWidth:width,fontRevision:speechFontRevision});let rect=null;
      // Bounded layout attempts; suppress excess overlap rather than covering names.
      for(let row=0;row<4;row++){const candidate={x:clamp(a.x-w/2,8,Math.max(8,width-w-8)),y:a.y-30-h-row*(h+6),w,h};if(candidate.y<8)break;if(!overlaps(candidate,6)){rect=candidate;break;}}
      if(!rect)continue;occupied.push(rect);showBubbles.add(id);el.style.display='block';el.style.transform=`translate(${rect.x}px,${rect.y}px)`;
    }
    for(const[id,el]of labels)if(!showLabels.has(id))el.style.display='none';
    for(const[id,el]of bubbleElements)if(!showBubbles.has(id))el.style.display='none';
  }
  function tick(time){try{renderFrame(time);}catch(error){fail(error);}}
  function renderFrame(time){if(disposed||paused)return;frame=requestAnimationFrame(tick);if(document.hidden){lastTime=time;return;}const dt=lastTime?Math.min((time-lastTime)/1000,.05):.016;lastTime=time;lastFrameDelta=dt;
    if(self){let dx=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0)+joystick.x,dz=(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0)+joystick.z;const was={x:self.x,z:self.z};
      if(inputFocused()||transitionPending){dx=0;dz=0;keys.clear();path=[];pendingSeat=null;pendingDestination=null;joystick={x:0,z:0};}
      if(Math.hypot(dx,dz)>.05){path=[];stand();pendingDestination=null;followSelf=true;const norm=Math.max(1,Math.hypot(dx,dz));dx/=norm;dz/=norm;const wx=Math.cos(orbit.yaw)*dx+Math.sin(orbit.yaw)*dz,wz=-Math.sin(orbit.yaw)*dx+Math.cos(orbit.yaw)*dz;const p=moveWithCollisions(self,wx*MOVE_SPEED*dt,wz*MOVE_SPEED*dt,AVATAR_RADIUS,zoneId);self.x=p.x;self.z=p.z;self.rotation+=angleDelta(self.rotation,Math.atan2(wx,wz))*(reducedMotion?1:1-Math.exp(-14*dt));}
      else if(path.length){const next=path[0],distance=Math.hypot(next.x-self.x,next.z-self.z),step=Math.min(distance,MOVE_SPEED*dt);if(distance<.06){path.shift();if(!path.length&&pendingSeat)finishSeat();else if(!path.length&&pendingDestination)requestZone(pendingDestination.zoneId,pendingDestination.portal);}else{const p=moveWithCollisions(self,(next.x-self.x)/distance*step,(next.z-self.z)/distance*step,AVATAR_RADIUS,zoneId);self.rotation+=angleDelta(self.rotation,Math.atan2(next.x-self.x,next.z-self.z))*(reducedMotion?1:1-Math.exp(-14*dt));if(Math.hypot(p.x-self.x,p.z-self.z)<.0001){path=[];pendingSeat=null;pendingDestination=null;}self.x=p.x;self.z=p.z;}}
      self.moving=Math.hypot(self.x-was.x,self.z-was.z)>.002;if(followSelf)targetGoal.set(self.x,.7,self.z);const door=nearestDoor();if(!door)activeDoor=null;else if(self.moving&&!pendingDestination&&!transitionPending&&door.id!==activeDoor){if(door.exit){if(self.z>=7.1&&self.z>was.z){activeDoor=door.id;requestZone('plaza');}}}if(gestureEnd&&time>gestureEnd){const seat=world.seats.find(s=>s.id===gestureReturnSeatId&&Math.hypot(s.x-self.x,s.z-self.z)<.055),occupied=seat&&[...peers.values()].some(p=>p.action==='sit'&&Math.hypot(p.targetX-seat.x,p.targetZ-seat.z)<.45);self.action=seat&&!occupied?'sit':'idle';gestureEnd=0;gestureReturnSeatId=null;if(occupied)onInteract?.({type:'occupied',targetId:seat.id});}selfRing.position.set(self.x,.066,self.z);emit();}
    for(const p of peers.values()){const before={x:p.x,z:p.z};p.x+=(p.targetX-p.x)*(reducedMotion?1:1-Math.exp(-12*dt));p.z+=(p.targetZ-p.z)*(reducedMotion?1:1-Math.exp(-12*dt));p.rotation+=angleDelta(p.rotation,p.targetRotation)*(reducedMotion?1:1-Math.exp(-14*dt));p.moving=Math.hypot(p.x-before.x,p.z-before.z)>.004;}
    if(clickRing.visible){clickRing.visible=time<clickUntil;const phase=(clickUntil-time)/1300;clickRing.material.opacity=Math.max(0,phase*.75);clickRing.scale.setScalar(1+(1-phase)*1.2);}
    updateCamera(dt);const all=self?[self,...peers.values()]:[...peers.values()],visible=avatars.update(all.map(p=>({...p,seated:['coffee','wave','nod','clap'].includes(p.action)&&world.seats.some(s=>Math.hypot(s.x-p.x,s.z-p.z)<.055)})),camera,time/1000,reducedMotion,quality);avatarShadows.count=visible.length;visible.forEach((p,i)=>{shadowDummy.position.set(p.x,.065,p.z);shadowDummy.rotation.set(-Math.PI/2,0,0);shadowDummy.scale.set(1.15,1.15,1);shadowDummy.updateMatrix();avatarShadows.setMatrixAt(i,shadowDummy.matrix);});avatarShadows.instanceMatrix.needsUpdate=true;
    let visibleNpcs=[];if(zoneId==='plaza'&&npcsVisible){const freezeNpcs=reducedMotion||transitionPending;if(!freezeNpcs)npcElapsed+=dt;const npcPoses=npcs.tick(dt,{users:all,reducedMotion,paused:freezeNpcs});visibleNpcs=npcAvatars.update(npcPoses,camera,npcElapsed*1.3,freezeNpcs,'low');npcMarkers.update(visibleNpcs);}
    if(time-lastLabelUpdate>80){updateLabels(visible,time);lastLabelUpdate=time;}
    renderer.render(scene,camera);if(!ready){ready=true;onReady?.({seats:world.seats,stats:room.stats,zoneId});resolveFirstFrame();}
  }
  // Apply the selected pixel/shadow budget before the first frame, not just after a setting change.
  const resizeObserver=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;resizeObserver?.observe(mount||canvas);listen(window,'resize',resize);setQuality(quality);updateCamera(1);frame=requestAnimationFrame(tick);
  function setShadows(value){shadows=Boolean(value);renderer.shadowMap.enabled=shadows;room.sun.castShadow=shadows;avatars.setShadows(shadows);scene.traverse(o=>{if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])m.needsUpdate=true;});}
  function setQuality(value){if(typeof value==='object'){if('shadows'in value)setShadows(value.shadows);value=value.quality||value.level||quality;}quality=['low','medium','high'].includes(value)?value:'medium';room.sun.shadow.mapSize.set(quality==='high'?2048:1024,quality==='high'?2048:1024);if(room.sun.shadow.map){room.sun.shadow.map.dispose();room.sun.shadow.map=null;}resize();}
  function frameSelf(snap=false){if(!self)return;followSelf=true;orbit=zoneId==='plaza'?{yaw:.18,pitch:.82,distance:24}:{yaw:.64,pitch:.60,distance:20};targetGoal.set(self.x,.7,self.z);if(snap){target.copy(targetGoal);updateCamera(0);}}
  function resetView(){followSelf=false;orbit=zoneId==='plaza'?{yaw:.18,pitch:.82,distance:60}:{yaw:.64,pitch:.60,distance:30};targetGoal.set(0,.7,-.7);if(reducedMotion)target.copy(targetGoal);}
  function dispose(){if(disposed)return;disposed=true;clearPointerInput();cancelAnimationFrame(frame);listeners.splice(0).forEach(fn=>fn());resizeObserver?.disconnect();clearSpeechBubbles();labelHost.remove();labels.clear();peers.clear();for(const mesh of[selfRing,clickRing,avatarShadows])scene.remove(mesh);avatars.dispose();npcAvatars.dispose();npcMarkers.dispose();npcs.dispose();room.dispose();for(const mesh of[selfRing,clickRing,avatarShadows]){mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();mesh.dispose?.();}renderer.dispose();renderer.forceContextLoss();if(ownsCanvas)canvas.remove();}
  const api={getNpcs:()=>npcs.list(),activateNpc,setNpcsVisible(value){if(disposed)return false;npcsVisible=Boolean(value);npcs.setVisible(npcsVisible);if(!npcsVisible){npcAvatars.update([],camera,npcElapsed,true,'low');npcMarkers.update([]);for(const[id,el]of labels)if(id.startsWith('local-npc:')){el.remove();labels.delete(id);}}return npcsVisible;},setZone,enterZone:setZone,setCafes,setCafeCatalog:setCafes,setRegion,getWorldContext(){return{zoneId,regionId,world,portals,studyPortal:STUDY_PORTAL,cafes,portalPages:1,totalPages:1,page:0,transitionPending};},getPortals:()=>portals,getStudyPortal:()=>STUDY_PORTAL,setPortalPage(){return false;},moveToCafe,moveToStudy,returnToPlaza,interact,cancelZoneChange(){transitionPending=false;stopMovement();},setParticipants,updateParticipants:setParticipants,setSelf,setSpeechBubbles,clearSpeechBubbles,cancelMovement:stopMovement,revertPose(pose){if(!self)return;if(pose?.zoneId&&pose.zoneId!==zoneId)setZone(pose.zoneId,{pose});const p=nearestWalkable(pose||world.entry,AVATAR_RADIUS,zoneId);self.x=p.x;self.z=p.z;self.rotation=Number.isFinite(pose?.rotation)?pose.rotation:self.rotation;self.action=seatedActionAt(pose?.action,p);path=[];pendingSeat=null;lastPose=JSON.stringify({x:+self.x.toFixed(3),z:+self.z.toFixed(3),rotation:+Math.atan2(Math.sin(self.rotation),Math.cos(self.rotation)).toFixed(3),action:self.action});},setAvatar(value){if(self)self.avatar=normalizeAvatar(value);},moveTo,moveToSeat,emote,triggerGesture:emote,setJoystick(value){if(paused||disposed||document.hidden||transitionPending){joystick={x:0,z:0};return;}joystick={x:clamp(Number(value?.x)||0,-1,1),z:clamp(Number(value?.z??value?.y)||0,-1,1)};},setMoveInput(value){this.setJoystick(value);},setShadows,setQuality,resetView,recenter(){if(self)frameSelf();else resetView();},screenshot(){try{renderer.render(scene,camera);return canvas.toDataURL('image/png');}catch(error){fail(error);throw error;}},resize,pause(){paused=true;stopMovement();clearPointerInput();cancelAnimationFrame(frame);},resume(){if(disposed||!paused)return;paused=false;lastTime=0;frame=requestAnimationFrame(tick);},dispose,getState(){return {zoneId,regionId,transitionPending,portals,self:self?{x:self.x,z:self.z,rotation:self.rotation,action:self.action,zoneId,...(Number.isInteger(self.zoneEpoch)?{zoneEpoch:self.zoneEpoch}:{})}:null,participants:peers.size+(self?1:0),npcCount:npcs.list().length,npcsVisible,quality,shadows,reducedMotion,stats:{...room.stats,...avatars.stats(),...npcMarkers.stats(),npcCount:npcs.list().length,npcVisible:npcAvatars.stats().visible,npcDetailed:npcAvatars.stats().detailed,speechBubbles:speechBubbles.size,visibleSpeechBubbles:[...bubbleElements.values()].filter(el=>el.style.display!=='none').length,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,lastFrameMs:lastFrameDelta*1000}};},getSeats:()=>world.seats,canvas};
  await firstFrame;
  return api;
}
export default createCafeScene;
