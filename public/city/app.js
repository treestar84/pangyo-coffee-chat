import {rememberPublicView,readPublicView} from './world-navigation.js';
import * as THREE from 'three';
import {OrbitControls} from './vendor/OrbitControls.js';
import {placeGuide} from './places.js';
import {loadingScreen} from './loading-screen.js';
import {readModelData,runModelBatch,loadCityMetadata,partitionCityMeshes} from './model-loading.js';
import {AREAS} from './status-areas.js';
import {community} from './community.js';
import {BuildingPicker} from './building-picker.js';
import {CafeVisibility} from './cafe-visibility.js';
import {TerrainGuard,flightDirection} from './terrain-guard.js';
import {flightMotion,acceptsFlightKey,isFlightInputTarget,FLIGHT_SPEED} from './flight-controls.js';
import {createCurrentLocation} from './current-location.js';
community.configure?.({audience:'owner-private'});
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const V=a=>new THREE.Vector3(...a);
const views={
 overview:{name:'판교 전체',sub:'약 9.7 × 6.5 km · 수직 과장 없음',p:[6100,10300,9800],t:[-533,120,-12]},
 sanun:{name:'산운마을 13단지',sub:'지도상 12개 동 · 29–35층',p:[-686,529,1519],t:[-1116,140,929]},
 station:{name:'판교역 주변',sub:'현대백화점 · 아브뉴프랑 · 알파리움',p:[3700,1800,2300],t:[2400,80,300]},
 hyundai:{name:'현대백화점 판교점',sub:'상부 68m · 외벽·세부는 해석 모델',p:[2811,399,803],t:[2381,75,303]},
 avenue:{name:'아브뉴프랑',sub:'3층 상가 · 열린 보행 공간',p:[2190,340,-40],t:[2530,75,-203]},
 alpharium:{name:'알파리움',sub:'13층 오피스와 주거 타워',p:[2550,470,-430],t:[2060,85,100]}
};
views['community-museum']={name:'판교역사공원 일대',sub:'선택한 넓은 구역 · 작성자 위치 아님',p:[1428,650,-104],t:[978,110,-634]};
views['community-west_park']={name:'운중공원 일대',sub:'선택한 넓은 구역 · 작성자 위치 아님',p:[-518.266, 955, 1160.283],t:[-1168.266, 105, 460.283]};
views['community-naksaeng']={name:'낙생대공원 일대',sub:'선택한 넓은 구역 · 작성자 위치 아님',p:[2532.014, 1010, 1645.439],t:[1882.014, 160, 945.439]};
addEventListener('pangyo-community-open',()=>{keys.clear();drag=null;cancelPendingLocation()});
addEventListener('pangyo-pocket-open',()=>{keys.clear();drag=null;cancelPendingLocation()});
addEventListener('pangyo-area-focus',e=>{const area=AREAS.find(a=>a.id===e.detail);if(area&&ready)goView(area.view)});
let scene,camera,renderer,controls,manifest,mode='orbit',active='overview',tween=null,labelsVisible=true,ready=false,lastTime=0,keys=new Set(),drag=null,flyEuler=new THREE.Euler(0,0,0,'YXZ'),touchFly=false,needsRender=true,coreRevealed=false;
const assetRoot='assets-v3/';const treeGroups=new Map();let lastLodPosition=new THREE.Vector3(Infinity,Infinity,Infinity);
const labelNodes=[],meshes=[],layerVisibility={buildings:true,roads:true,water:true,trees:true};
const curatedMarkerGroups=[];
let buildingPicker=null;const buildingIndexJobs=[];
let cafeVisibility=null,cafeVisibilityDirty=false;
let memoMapLocked=false;const noteBuildingById=new Map();
const terrainGuard=new TerrainGuard({clearance:2.5});
const lastSafeCamera=new THREE.Vector3();let safeCameraSet=false;
let currentLocation=null,currentLocationPoint=null,graphicsLost=false;
let quickSlotState='';
function quickSlotsAvailable(){return ready&&coreRevealed&&!graphicsLost&&!memoMapLocked&&!community.isInteracting&&!document.querySelector('dialog[open]');}
function syncQuickSlots(){
 const available=quickSlotsAvailable(),state=available+':'+active;if(state===quickSlotState)return;quickSlotState=state;
 for(const button of $$('[data-quick-view]')){button.disabled=!available;button.setAttribute('aria-pressed',String(active===button.dataset.quickView));}
}
function jumpQuickView(id){
 if(!['station','avenue','sanun'].includes(id)||!quickSlotsAvailable())return false;
 keys.clear();drag=null;goView(id);syncQuickSlots();return true;
}
function setupQuickSlots(){
 for(const button of $$('[data-quick-view]'))button.onclick=()=>jumpQuickView(button.dataset.quickView);
 syncQuickSlots();
}

function cancelPendingLocation(){if(currentLocation?.getState().pending)currentLocation.cancel();}
function clearCurrentLocation(){
 currentLocationPoint=null;const marker=$('#currentLocationMarker');if(marker)marker.hidden=true;
 delete views['current-location'];
 if(active==='current-location'){tween=null;active='';$('#locationTitle').textContent='판교 지도';$('#locationSubtitle').textContent='';}
 needsRender=true;
}
function showCurrentLocation(fix){
 if(!ready||!coreRevealed||graphicsLost||renderer?.getContext?.()?.isContextLost?.())return{status:'unavailable',message:'3D 지도가 준비되지 않았어요.'};
 if(!Number.isFinite(fix?.x)||!Number.isFinite(fix?.z)||!Number.isFinite(fix?.accuracy)||fix.accuracy<0)return{status:'unavailable',message:'위치를 확인하지 못했어요. 다시 눌러 주세요.'};
 if(fix.accuracy>2000)return{status:'unavailable',message:'위치 오차가 약 '+Math.ceil(fix.accuracy).toLocaleString('ko-KR')+'m라 표시하지 않았어요. 다시 확인해 주세요.'};
 const height=terrainGuard.groundHeight(fix.x,fix.z);
 if(!Number.isFinite(height))return{status:'outside',message:'판교 지도 범위 밖이에요. 위치를 저장하지 않았어요.'};
 currentLocationPoint=[fix.x,height+1.5,fix.z];
 const altitude=Math.min(5000,Math.max(550,fix.accuracy*4));
 views['current-location']={name:'확인한 위치 · 추정',sub:'',t:[...currentLocationPoint],p:[fix.x,height+altitude,fix.z+.01]};
 keys.clear();drag=null;goView('current-location');needsRender=true;updateCurrentLocationProjection();
 return{status:'shown'};
}
function updateCurrentLocationProjection(){
 const marker=$('#currentLocationMarker');if(!marker)return;
 if(!currentLocationPoint||!ready||!camera){marker.hidden=true;return;}
 const p=V(currentLocationPoint).project(camera),x=(p.x*.5+.5)*innerWidth,y=(-p.y*.5+.5)*innerHeight;
 marker.hidden=!Number.isFinite(x)||!Number.isFinite(y)||p.z<=-1||p.z>=1||x<12||x>innerWidth-12||y<12||y>innerHeight-12;
 if(!marker.hidden){marker.style.left=x+'px';marker.style.top=y+'px';}
}
function setupCurrentLocation(){
 currentLocation=createCurrentLocation({button:$('#currentLocationBtn'),status:$('#currentLocationStatus'),feedback:$('#currentLocationFeedback'),clearButton:$('#clearCurrentLocation'),onPosition:showCurrentLocation,onClear:clearCurrentLocation});
}

function enforceCameraGround(sweep=true){
 if(!camera||!controls)return;const before=camera.position.clone();terrainGuard.constrain(sweep&&safeCameraSet?lastSafeCamera:before,camera.position);const correction=camera.position.clone().sub(before);if(correction.lengthSq()>1e-12){controls.target.add(correction);needsRender=true;}lastSafeCamera.copy(camera.position);safeCameraSet=true;
}

placeGuide.onOpen=()=>{keys.clear();cancelPendingLocation()};
placeGuide.focus=key=>{if(!ready||graphicsLost||renderer?.getContext?.()?.isContextLost?.()||!views['sample-'+key])return false;goView('sample-'+key);return true;};
placeGuide.focusCluster=items=>{if(!ready||!items.length)return;const center=new THREE.Vector3();for(const p of items)center.add(V(p.target));center.divideScalar(items.length);let radius=80;for(const p of items)radius=Math.max(radius,V(p.target).distanceTo(center));const d=Math.max(280,Math.min(8500,radius*2.7));views['cafe-cluster']={name:'주변 카페 '+items.length+'곳',sub:'목록에서 카페를 골라 보세요.',p:center.clone().add(V([d*.55,d*.85,d*.65])).toArray(),t:center.toArray()};goView('cafe-cluster');};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let toastTimer;
function toast(msg){$('#toast').textContent=msg;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2800)}
function category(c){return ['05','06','07','11','12','13','14'].includes(c)?'buildings':c==='04'?'roads':c==='03'?'water':c==='08'?'trees':null}
function makeMaterial(m){
 const mat=new THREE.MeshStandardMaterial({color:new THREE.Color().fromArray(m.color),roughness:Math.max(.38,m.roughness),metalness:Math.min(.25,m.metalness),side:THREE.DoubleSide});
 const isTerrain=m.name.includes('Regional ground');
 if(m.facade||m.brick||isTerrain||m.clipPolygons){
 mat.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 vMetricUV;\nvarying vec3 vWorldP;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvMetricUV = uv;\nvWorldP = position;');
  shader.fragmentShader='varying vec2 vMetricUV;\nvarying vec3 vWorldP;\n'+shader.fragmentShader;
  let code='';
  if(m.facade){const [dx,dy,opening]=m.facade;
   code=`vec2 cell=vec2(mod(vMetricUV.x,${dx.toFixed(4)}),mod(vMetricUV.y,${dy.toFixed(4)}));\nfloat windowMask=step(${(dx*(1-opening)/2).toFixed(4)},cell.x)*(1.0-step(${(dx*(1+opening)/2).toFixed(4)},cell.x))*step(0.8,cell.y)*(1.0-step(${(dy-.38).toFixed(4)},cell.y));\nfloat distantFade=1.0-smoothstep(1200.0,3300.0,length(vViewPosition));\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.115,0.19,0.22),windowMask*distantFade*0.90);`;
  }
  if(m.brick){const b=m.brick,v=a=>'vec3('+a.map(x=>x.toFixed(5)).join(',')+')';code=`vec2 brickUV=${(m.name.includes('paving')||m.name.includes('pavers'))?'vWorldP.xz':'vMetricUV'};float row=floor(brickUV.y/${b.height.toFixed(5)});brickUV.x+=mod(row,2.0)*${(b.width*.5).toFixed(5)};vec2 cell=mod(brickUV,vec2(${b.width.toFixed(5)},${b.height.toFixed(5)}));float edge=min(min(cell.x,${b.width.toFixed(5)}-cell.x),min(cell.y,${b.height.toFixed(5)}-cell.y));float joint=1.0-smoothstep(${b.mortarSize.toFixed(5)},${(b.mortarSize+.002).toFixed(5)},edge);float variation=fract(sin(dot(floor(brickUV/vec2(${b.width.toFixed(5)},${b.height.toFixed(5)})),vec2(12.9898,78.233)))*43758.5453);float fade=1.0-smoothstep(70.0,500.0,length(vViewPosition));vec3 brickColor=mix(${v(b.color1)},${v(b.color2)},variation);diffuseColor.rgb=mix(diffuseColor.rgb,mix(brickColor,${v(b.mortar)},joint),fade);`; }
  if(isTerrain) code=`float elevation=clamp((vWorldP.y-75.0)/160.0,0.0,1.0);\nvec3 land=mix(vec3(.25,.31,.19),vec3(.10,.21,.075),smoothstep(0.0,.48,elevation));\nland=mix(land,vec3(.06,.155,.06),smoothstep(.48,1.0,elevation));\nfloat terrainNoise=sin(vWorldP.x*.019)*sin(vWorldP.z*.023)*.055+sin(vWorldP.x*.071+vWorldP.z*.053)*.025;\ndiffuseColor.rgb=land*(1.0+terrainNoise);`;
  if(m.clipPolygons){const number=n=>n.toFixed(7),inside=m.clipPolygons.map(poly=>{const area=poly.reduce((sum,a,i)=>{const b=poly[(i+1)%poly.length];return sum+a[0]*b[1]-b[0]*a[1]},0),sign=area>0?1:-1;return '('+poly.map((a,i)=>{const b=poly[(i+1)%poly.length],dx=b[0]-a[0],dy=b[1]-a[1];return `dot(vec2(${number(-dy*sign)},${number(dx*sign)}),vWorldP.xz-vec2(${number(a[0])},${number(a[1])})) > -0.00001`;}).join(' && ')+')';}).join(' || ');code+='\nif ('+inside+') discard;';}
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+code);
 };mat.customProgramCacheKey=()=>JSON.stringify([m.facade,m.brick,isTerrain,m.clipPolygons]);
 }
 return mat;
}
async function loadMesh(m,signal){
 buildingPicker?.prefetchMesh?.(m,{signal});
 let ab=await readModelData(assetRoot+m.file,{signal});let head=new Uint8Array(ab,0,2);
 if(head[0]===31&&head[1]===139){if(!window.DecompressionStream)throw new Error('이 브라우저는 모델 압축 해제를 지원하지 않아요. 최신 Chrome, Edge 또는 Safari에서 열어 주세요.');ab=await new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()}
 if(signal?.aborted)throw signal.reason;
 const expected=m.vertexCount*32+m.indexCount*4;if(ab.byteLength!==expected)throw new Error('모델 데이터 크기를 확인하지 못했어요. 새로고침해 주세요.');
 const data=new Float32Array(ab,0,m.vertexCount*8),interleaved=new THREE.InterleavedBuffer(data,8),geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.InterleavedBufferAttribute(interleaved,3,0));geo.setAttribute('normal',new THREE.InterleavedBufferAttribute(interleaved,3,3));geo.setAttribute('uv',new THREE.InterleavedBufferAttribute(interleaved,2,6));geo.setIndex(new THREE.BufferAttribute(new Uint32Array(ab,m.vertexCount*32,m.indexCount),1));geo.computeBoundingSphere();terrainGuard.addGeometry(m,geo);
 let mesh;if(m.prototype){const group=treeGroups.get(m.prototype);mesh=new THREE.InstancedMesh(geo,makeMaterial(m),group.matrices.length);mesh.count=0;mesh.frustumCulled=false;group.high.push(mesh);}else mesh=new THREE.Mesh(geo,makeMaterial(m));mesh.name=m.name;mesh.userData.category=category(m.collection);mesh.userData.collection=m.collection;mesh.userData.prototype=m.prototype||null;mesh.userData.fineFrames=m.name==='V2 painted window frame';
 mesh.visible=!mesh.userData.category||layerVisibility[mesh.userData.category];if(m.name==='Backdrop warm gray')mesh.visible=false;scene.add(mesh);meshes.push(mesh);needsRender=true;mesh.userData.sourceMetadata=m;if(buildingPicker)buildingIndexJobs.push(buildingPicker.registerMesh(mesh,m));
 if(mesh.userData.fineFrames&&ready)updateTreeLOD(true);
 if(m.prototype){const group=treeGroups.get(m.prototype);group.highReady=group.high.length===group.expected;if(group.highReady&&ready)updateTreeLOD(true);}
}

function setMode(next,announce=true){
 if(!ready||next===mode)return;cancelPendingLocation();tween=null;mode=next;controls.enabled=mode==='orbit'&&!memoMapLocked;controls.autoRotate=false;$('#autoRotate').checked=false;
 $('#orbitBtn').classList.toggle('selected',mode==='orbit');$('#flyBtn').classList.toggle('selected',mode==='fly');$('#orbitBtn').setAttribute('aria-pressed',mode==='orbit');$('#flyBtn').setAttribute('aria-pressed',mode==='fly');$('#flyPad').classList.toggle('hidden',mode!=='fly');
 if(mode==='fly'){flyEuler.setFromQuaternion(camera.quaternion,'YXZ');$('#help').innerHTML='<span>드래그 <b>시선</b></span><span>W A S D <b>이동</b></span><span>Shift <b>상승</b></span><span>Ctrl <b>하강</b></span>';if(announce)toast('자유 비행 · Shift ↑ · Ctrl ↓');}
 else{const d=new THREE.Vector3();camera.getWorldDirection(d);const distance=Math.max(100,Math.min(controls.target.distanceTo(camera.position),3000));controls.target.copy(camera.position).addScaledVector(d,distance);$('#help').innerHTML='<span>드래그 <b>회전</b></span><span>우클릭 드래그 <b>이동</b></span><span>스크롤 <b>확대·축소</b></span>';controls.update();}
 keys.clear();drag=null;
}
function goView(id,instant=false,{preserveCafePanel=false}={}){
 if(!ready||!views[id])return;if(id!=='current-location')cancelPendingLocation();placeGuide.syncView(id,{preserveCafePanel});camera.fov=45;camera.updateProjectionMatrix();active=id;const view=views[id];if(mode==='fly')setMode('orbit',false);controls.autoRotate=false;$('#autoRotate').checked=false;
 $$('.place').forEach(b=>b.classList.toggle('active',b.dataset.view===id));$('#locationTitle').textContent=view.name;$('#locationSubtitle').textContent='';$('#placeSource').classList.toggle('hidden',!view.meta);if(view.meta){$('#placeSource').href=view.meta.sourceUrls[0]||'https://www.openstreetmap.org/copyright';$('#placeSource').title=view.meta.officialName+' · '+view.meta.modelStatus;}$('#closeViewBtn').classList.toggle('hidden',!(['sanun','hyundai','avenue','alpharium'].includes(id)||view.meta?.closeCamera));
 const endP=V(view.p),endT=V(view.t);
 if(innerWidth<740&&id!=='overview'){endP.sub(endT).multiplyScalar(1.4).add(endT)}
 if(view.cafeKey){
  const anchor=placeGuide.surfaceAnchors?.get(view.cafeKey);
  if(anchor){
   const offset=endP.clone().sub(endT);endT.copy(V(anchor));endP.copy(endT).add(offset);
   // Move the viewing camera, never the source cafe point, if a foreground
   // building hides it. Candidate rays use the actual displayed mesh BVHs.
   if(cafeVisibility?.ready){
    const probe=camera.clone(),base=endP.clone(),height=Math.max(350,offset.length());
    const candidates=[base,...[100,250,500,1000].map(y=>base.clone().add(V([0,y,0]))),endT.clone().add(V([0,height,.01]))];
    for(const candidate of candidates){probe.position.copy(candidate);probe.lookAt(endT);probe.updateMatrixWorld(true);if(cafeVisibility.test(anchor,probe)==='clear'){endP.copy(candidate);break;}}
   }
  }
 }
 if(instant||reduced){camera.position.copy(endP);controls.target.copy(endT);controls.update();tween=null;enforceCameraGround(false)}
 else tween={start:performance.now(),duration:1600,fromP:camera.position.clone(),fromT:controls.target.clone(),toP:endP,toT:endT};
}

function setupTreeInstances(){
 for(const proto of manifest.treePrototypes||[]){
  const matrices=proto.matrices.map(a=>new THREE.Matrix4().fromArray(a)),group={...proto,matrices,high:[],low:[],expected:manifest.meshes.filter(m=>m.prototype===proto.id).length,highReady:false,positions:matrices.map(m=>new THREE.Vector3().setFromMatrixPosition(m))};treeGroups.set(proto.id,group);
  const trunk=new THREE.CylinderGeometry(.012,.028,.65,5);trunk.translate(0,.325,0);
  const crown=proto.pine?new THREE.ConeGeometry(.30,.8,7,2):new THREE.IcosahedronGeometry(1,1);if(proto.pine)crown.translate(0,.65,0);else{crown.scale(.32,.37,.30);crown.translate(0,.70,0);}
  for(const [geometry,color]of [[trunk,[.14,.105,.073]],[crown,proto.pine?[.07,.17,.06]:[.17,.29,.065]]]){const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color:new THREE.Color().fromArray(color),roughness:.9}),matrices.length);for(let i=0;i<matrices.length;i++)mesh.setMatrixAt(i,matrices[i]);mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;mesh.userData.category='trees';mesh.userData.treeLOD=true;scene.add(mesh);meshes.push(mesh);group.low.push(mesh);}
 }
}
function updateTreeLOD(force=false){
 if(!force&&camera.position.distanceToSquared(lastLodPosition)<9)return;lastLodPosition.copy(camera.position);
 const limit=innerWidth<740?12:28,range=innerWidth<740?85:125,candidates=[];
 for(const group of treeGroups.values())if(group.highReady)group.positions.forEach((p,i)=>{const d=p.distanceToSquared(camera.position);if(d<range*range)candidates.push({group,i,d});});
 candidates.sort((a,b)=>a.d-b.d);const selected=new Map();for(const c of candidates.slice(0,limit)){if(!selected.has(c.group.id))selected.set(c.group.id,new Set());selected.get(c.group.id).add(c.i);}
 for(const group of treeGroups.values()){const near=selected.get(group.id)||new Set();for(const mesh of group.high){let j=0;for(const i of near)mesh.setMatrixAt(j++,group.matrices[i]);mesh.count=j;mesh.instanceMatrix.needsUpdate=true;mesh.visible=layerVisibility.trees;}for(const mesh of group.low){let j=0;for(let i=0;i<group.matrices.length;i++)if(!near.has(i))mesh.setMatrixAt(j++,group.matrices[i]);mesh.count=j;mesh.instanceMatrix.needsUpdate=true;mesh.visible=layerVisibility.trees;}}
 for(const mesh of meshes)if(mesh.userData.fineFrames)mesh.visible=layerVisibility.buildings&&camera.position.distanceTo(V([-1116,145,929]))<(innerWidth<740?750:1250);
 needsRender=true;
}
function showCloseView(){
 const prefixes={sanun:'11 ·',hyundai:'12 ·',alpharium:'13 ·',avenue:'14 ·'},prefix=prefixes[active],named=views[active]?.meta?.closeCamera;const view=manifest.cameras.find(v=>named?v.name===named:prefix&&v.name.startsWith(prefix));if(!view)return;
 setMode('fly',false);tween=null;camera.position.copy(V(view.position));camera.fov=Math.min(80,Math.max(40,view.fov||55));camera.updateProjectionMatrix();controls.target.copy(camera.position).addScaledVector(V(view.direction),100);camera.lookAt(controls.target);flyEuler.setFromQuaternion(camera.quaternion,'YXZ');enforceCameraGround(false);needsRender=true;updateTreeLOD(true);$('#locationSubtitle').textContent='';toast('자유 비행');
}

function setupLandmarkViews(){
 const list=$('.place-list');for(const item of manifest.landmarks||[]){views[item.key]={name:item.name,sub:item.sub,p:item.position,t:item.target,meta:item};const button=document.createElement('button');button.className='place';button.dataset.view=item.key;button.dataset.search=[item.name,item.officialName,...(item.aliases||[])].join(' ').toLowerCase();const number=document.createElement('span');number.className='place-num';number.textContent=item.kind==='area'?'◎':'◇';const content=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small');title.textContent=item.name;sub.textContent=item.sub;content.append(title,sub);const arrow=document.createElement('span');arrow.className='arrow';arrow.textContent='↗';button.append(number,content,arrow);list.append(button);}
}
function setupCuratedPlaces(records){for(const item of records)if(item.position&&item.target)views['sample-'+item.key]={name:item.name,sub:'지도상 카페 대표 좌표 · 출입구 안내 아님',p:item.position,t:item.target,cafeKey:item.key};}

// Recovery supplies the same catalog to the map, without selecting or moving to a café.
addEventListener('pangyo-cafe-catalog-recovered',()=>{
 setupCuratedPlaces(placeGuide.records);
 if(ready&&!graphicsLost)needsRender=true;
 if(window.__PANGYO_QA__)window.__PANGYO_QA__.curatedPlaces=placeGuide.records.length;
});

function setupLabels(){
 const labels=[['산운마을 13단지',[-1116,230,929],'sanun'],['판교역',[2470,115,290],'station'],['현대백화점',[2381,128,303],'hyundai'],['아브뉴프랑',[2530,115,-203],'avenue'],['알파리움',[2060,180,100],'alpharium']];
 for(const item of manifest.landmarks||[])labels.push([item.name,item.labelPosition,item.key]);
 labels.forEach(([name,pos,id])=>{const el=document.createElement('span');el.className='map-label';el.textContent=name;$('#labels').append(el);labelNodes.push({el,p:V(pos),id})});
}
function updateLabels(){
 const viewDistance=camera.position.distanceTo(controls.target);const seen=[];
 const ordered=[...labelNodes].sort((a,b)=>(a.id===active?-1:0)-(b.id===active?-1:0));
 for(const l of ordered){const p=l.p.clone().project(camera),x=(p.x*.5+.5)*innerWidth,y=(-p.y*.5+.5)*innerHeight;let show=labelsVisible&&p.z>-1&&p.z<1&&x>5&&x<innerWidth-5&&y>80&&y<innerHeight-90;
 if(viewDistance>6000&&!['sanun','station'].includes(l.id)&&l.id!==active)show=false;
 if(viewDistance<1800&&l.id!==active&&l.p.distanceTo(camera.position)>Math.max(viewDistance*2,1200))show=false;
 if(show&&seen.some(q=>Math.abs(x-q.x)<115&&Math.abs(y-q.y)<30))show=false;
 if(show)seen.push({x,y});l.el.style.display=show?'block':'none';l.el.style.left=x+'px';l.el.style.top=y+'px';l.el.classList.toggle('primary',l.id===active);
 }
}

async function setupNoteBuildings(){
 try{const response=await fetch('note-buildings.json',{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('메모 건물 목록을 불러오지 못했어요.');const records=await response.json();for(const b of records)noteBuildingById.set(b.id,b);
 community.configureBuildings({list:()=>[...noteBuildingById.values()],get:id=>noteBuildingById.get(id)||null,
 pick:(x,y)=>{if(!ready||!buildingPicker?.ready||!layerVisibility.buildings||!renderer)return null;const r=renderer.domElement.getBoundingClientRect();if(x<r.left||x>r.right||y<r.top||y>r.bottom)return null;const hit=buildingPicker.pick({x:(x-r.left)/r.width*2-1,y:-(y-r.top)/r.height*2+1},camera);return hit?noteBuildingById.get(hit.id)||null:null;},
 highlight:b=>{const source=b&&buildingPicker?.byId.get(b.id);if(buildingPicker?.highlight(source||null))needsRender=true;},
 lock:locked=>{memoMapLocked=locked;keys.clear();drag=null;tween=null;if(controls){controls.enabled=!locked&&mode==='orbit';controls.autoRotate=false;$('#autoRotate').checked=false;}dispatchEvent(new Event('pangyo-memo-drag'));}
 });
 }catch(error){console.warn(error);}
}
addEventListener('pangyo-building-focus',e=>{const b=noteBuildingById.get(e.detail);if(!b||!ready)return;const target=V(b.world);views['memo-building']={name:b.name,sub:'직접 선택한 지도 건물 · 실제 위치 추적 아님',p:target.clone().add(V([180,240,220])).toArray(),t:target.toArray()};goView('memo-building');});

function setupBuildingEvents(){
 const canvas=renderer.domElement,tip=document.createElement('div');tip.id='buildingHover';tip.hidden=true;tip.setAttribute('role','status');document.body.append(tip);let hoverTime=0,down=null,lastPointer=null,lastCamera='',hoverHit=null,selectedHit=null;
 const clear=()=>{tip.hidden=true;canvas.style.cursor='';if(buildingPicker?.highlight(layerVisibility.buildings?selectedHit:null))needsRender=true;hoverHit=null;lastPointer=null;};
 const pick=e=>{if(!ready||!buildingPicker?.ready||!layerVisibility.buildings||tween||memoMapLocked||community.isInteracting||document.querySelector('dialog[open]'))return null;const r=canvas.getBoundingClientRect();return buildingPicker.pick({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera)};
 canvas.addEventListener('pointerdown',e=>{if(down){if(e.pointerId!==down.id)down.moved=true;return;}if(e.isPrimary===false||e.button!==0)return;down={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};tip.hidden=true;});
 canvas.addEventListener('pointermove',e=>{if(down){if(e.pointerId!==down.id){down.moved=true;return;}if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)down.moved=true;return;}if(e.pointerType==='touch'||e.buttons||performance.now()-hoverTime<110)return;hoverTime=performance.now();const pose=camera.position.toArray().join(',')+'|'+camera.quaternion.toArray().join(',');if(lastPointer&&Math.hypot(e.clientX-lastPointer.x,e.clientY-lastPointer.y)<1&&pose===lastCamera)return;lastPointer={x:e.clientX,y:e.clientY};lastCamera=pose;hoverHit=pick(e);if(buildingPicker?.highlight(hoverHit||selectedHit))needsRender=true;tip.hidden=!hoverHit;canvas.style.cursor=hoverHit?'pointer':'';if(hoverHit){tip.textContent=hoverHit.name+' · 주변 카페 보기';tip.style.left=Math.min(innerWidth-240,Math.max(10,e.clientX+15))+'px';tip.style.top=Math.min(innerHeight-60,e.clientY+18)+'px';}});
 canvas.addEventListener('pointerup',e=>{if(!down||e.pointerId!==down.id)return;const press=down;down=null;if(press.moved||Math.hypot(e.clientX-press.x,e.clientY-press.y)>6)return;const hit=pick(e);if(!hit)return;keys.clear();drag=null;tip.hidden=true;selectedHit=hit;if(buildingPicker.highlight(hit))needsRender=true;dispatchEvent(new CustomEvent('pangyo-building-select',{detail:{hit,nearby:buildingPicker.nearbyCafes(hit.building,placeGuide.records,{limit:8,radius:700})}}));});
 canvas.addEventListener('pointercancel',()=>{down=null;clear()});canvas.addEventListener('lostpointercapture',()=>{if(down){down=null;clear()}});canvas.addEventListener('pointerleave',()=>{if(!down)clear()});addEventListener('blur',()=>{down=null;clear()});addEventListener('pangyo-pocket-open',clear);addEventListener('pangyo-memo-drag',()=>{down=null;tip.hidden=true;});addEventListener('pangyo-building-hidden',()=>{selectedHit=null;clear()});controls.addEventListener('start',()=>{tip.hidden=true});
}
function setupEvents(){
 setupQuickSlots();
 $('#closeViewBtn').onclick=()=>{cancelPendingLocation();showCloseView()};
 $('#placeSearch').oninput=e=>{const query=e.target.value.trim().toLowerCase();$$('.place').forEach(b=>b.hidden=!((b.dataset.search||b.textContent.toLowerCase()).includes(query)));};
 $$('.place').forEach(b=>b.onclick=()=>goView(b.dataset.view));$('.brand').onclick=e=>{e.preventDefault();goView('overview')};$('#resetBtn').onclick=()=>goView('overview');$('#orbitBtn').onclick=()=>setMode('orbit');$('#flyBtn').onclick=()=>{setMode('fly');if(mode==='fly'&&!memoMapLocked&&!community.isInteracting&&!placeGuide.isOpen&&!document.querySelector('dialog[open]'))renderer.domElement.focus({preventScroll:true});};
 $('#topBtn').onclick=()=>{if(!ready)return;cancelPendingLocation();if(mode==='fly')setMode('orbit',false);const t=controls.target.clone(),dist=Math.max(250,camera.position.distanceTo(t));tween={start:performance.now(),duration:900,fromP:camera.position.clone(),fromT:t.clone(),toP:t.clone().add(V([0,dist,.01])),toT:t};toast('평면 보기')};
 function zoom(scale){if(!ready||memoMapLocked)return;cancelPendingLocation();tween=null;if(mode==='orbit')camera.position.sub(controls.target).multiplyScalar(scale).add(controls.target);else{const dir=new THREE.Vector3();camera.getWorldDirection(dir);camera.position.addScaledVector(new THREE.Vector3().copy(flightDirection(dir,scale>=1)),Math.max(15,camera.position.y*.15))}if(mode==='orbit')controls.update();else needsRender=true;enforceCameraGround()}
 $('#zoomIn').onclick=()=>zoom(.8);$('#zoomOut').onclick=()=>zoom(1.25);
 $('#labelsBtn').onclick=()=>{labelsVisible=!labelsVisible;for(const group of curatedMarkerGroups)group.visible=labelsVisible;needsRender=true;$('#labelsBtn').classList.toggle('enabled',labelsVisible);$('#labelsBtn').setAttribute('aria-pressed',labelsVisible)};
 $('#layersBtn').onclick=()=>{const hidden=$('#layerPanel').classList.toggle('hidden');$('#layersBtn').setAttribute('aria-expanded',!hidden)};
 $$('[data-layer]').forEach(input=>input.onchange=()=>{layerVisibility[input.dataset.layer]=input.checked;if(input.dataset.layer==='buildings')placeGuide.setBuildingSurfacesVisible(input.checked);if(input.dataset.layer==='buildings'&&!input.checked){buildingPicker?.highlight(null);dispatchEvent(new Event('pangyo-building-hidden'));}meshes.forEach(m=>{if(m.userData.category===input.dataset.layer)m.visible=input.checked});updateTreeLOD(true);needsRender=true});
 $('#autoRotate').onchange=e=>{const enabled=e.target.checked;if(mode==='fly')setMode('orbit',false);e.target.checked=enabled;controls.autoRotate=enabled};
 $('#fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else toast('이 브라우저에서는 전체 화면을 지원하지 않아요.')}catch{toast('전체 화면을 사용할 수 없어요.')}};
 $('#collapse').onclick=()=>{let collapsed=$('#places').classList.toggle('collapsed');$('#collapse').textContent=collapsed?'+':'−';$('#collapse').setAttribute('aria-expanded',!collapsed);$('#collapse').setAttribute('aria-label',collapsed?'장소 목록 펼치기':'장소 목록 접기')};
 for(const id of ['infoBtn','sourceBtn'])$('#'+id).onclick=()=>{$('#infoDialog').showModal();keys.clear()};$('#closeDialog').onclick=()=>$('#infoDialog').close();$('#infoDialog').onclick=e=>{if(e.target===$('#infoDialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}};
 addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);if(ready)updateTreeLOD(true);needsRender=true});
 addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||placeGuide.isOpen||community.isInteracting||memoMapLocked){keys.clear();return;}
  if(!acceptsFlightKey(e)){if(e.metaKey||e.altKey||e.ctrlKey||e.code==='Tab'||e.isComposing||isFlightInputTarget(e.target))keys.clear();return;}
  if(mode==='fly'){cancelPendingLocation();keys.add(e.code);if(!['ShiftLeft','ShiftRight','ControlLeft','ControlRight'].includes(e.code))e.preventDefault();tween=null;}
 });
 addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>{keys.clear();drag=null});
 addEventListener('focusin',()=>{keys.clear();drag=null});
 addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();drag=null;}});
 const c=renderer.domElement;c.tabIndex=0;c.setAttribute('aria-label','판교 3D 지도');c.setAttribute('aria-describedby','help');c.addEventListener('contextmenu',e=>e.preventDefault());c.addEventListener('pointerdown',e=>{if(memoMapLocked||community.isInteracting)return;cancelPendingLocation();tween=null;if(mode==='fly'){drag={x:e.clientX,y:e.clientY,id:e.pointerId};c.setPointerCapture(e.pointerId)}});
 c.addEventListener('pointermove',e=>{if(!memoMapLocked&&mode==='fly'&&drag&&drag.id===e.pointerId){flyEuler.y-=(e.clientX-drag.x)*.003;flyEuler.x-=(e.clientY-drag.y)*.003;flyEuler.x=THREE.MathUtils.clamp(flyEuler.x,-Math.PI*.485,Math.PI*.485);camera.quaternion.setFromEuler(flyEuler);needsRender=true;drag.x=e.clientX;drag.y=e.clientY}});
 for(const name of ['pointerup','pointercancel'])c.addEventListener(name,()=>drag=null);
 c.addEventListener('wheel',e=>{cancelPendingLocation();if(mode==='fly'){zoom(e.deltaY<0?.8:1.25);e.preventDefault()}},{passive:false});
 $$('[data-key]').forEach(b=>{b.onpointerdown=e=>{if(mode!=='fly'||memoMapLocked||community.isInteracting||placeGuide.isOpen||document.querySelector('dialog[open]'))return;cancelPendingLocation();e.preventDefault();keys.add(b.dataset.key);b.setPointerCapture(e.pointerId)};for(const evt of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(evt,()=>keys.delete(b.dataset.key))});
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();graphicsLost=true;currentLocation?.setReady(false,'그래픽 연결이 끊겨 위치 표시를 중단했어요. 새로고침해 주세요.');toast('그래픽 연결이 중단됐어요. 새로고침하면 다시 열 수 있어요.')});
}
let labelTick=0;
function animate(time){
 requestAnimationFrame(animate);syncQuickSlots();if(document.hidden||!ready){keys.clear();drag=null;return;}if(memoMapLocked||community.isInteracting||placeGuide.isOpen||document.querySelector('dialog[open]')){keys.clear();drag=null;}const dt=Math.min((time-lastTime)/1000,.05)||.016;lastTime=time;
 if(tween&&!memoMapLocked){let t=Math.min((time-tween.start)/tween.duration,1);t=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;camera.position.lerpVectors(tween.fromP,tween.toP,t);controls.target.lerpVectors(tween.fromT,tween.toT,t);if(t>=1)tween=null;controls.update()}
 else if(mode==='orbit'){if(!memoMapLocked&&!community.isInteracting)controls.update(dt);}
 else{
  const forward=new THREE.Vector3();camera.getWorldDirection(forward);const motion=flightMotion(keys,forward);
  if(!community.isInteracting&&(motion.x||motion.y||motion.z)){camera.position.addScaledVector(new THREE.Vector3().copy(motion),FLIGHT_SPEED*dt);needsRender=true;}controls.target.copy(camera.position).addScaledVector(forward,300);
 }
 enforceCameraGround();updateTreeLOD();
 const rendered=needsRender||!!tween||controls.autoRotate;
 if(rendered){renderer.render(scene,camera);needsRender=false;}
 updateCurrentLocationProjection();
 // Project overlays from the very same camera frame as the rendered city.
 // Idle refresh still updates expiry/UI without rebuilding markers on every idle RAF.
 const visibilityReady=!!cafeVisibility?.ready;
 if(rendered||cafeVisibilityDirty||(visibilityReady&&cafeVisibility?.pendingCount)||++labelTick%4===0){cafeVisibilityDirty=false;cafeVisibility?.begin(camera);const focusedAnchor=placeGuide.surfaceAnchors?.get(placeGuide.focusedKey);if(labelsVisible&&focusedAnchor)cafeVisibility?.prioritize(focusedAnchor);updateLabels();community.update(p=>{const q=V(p).project(camera);return{x:(q.x*.5+.5)*innerWidth,y:(-q.y*.5+.5)*innerHeight,z:q.z};},labelsVisible);placeGuide.update(p=>{const q=V(p).project(camera);return{x:(q.x*.5+.5)*innerWidth,y:(-q.y*.5+.5)*innerHeight,z:q.z};},labelsVisible,p=>cafeVisibility?.isVisible(p)??false,anchors=>cafeVisibility?.prepare(anchors));cafeVisibilityDirty=visibilityReady&&!!cafeVisibility?.pendingCount;if(placeGuide.focusedKey)placeGuide.setMapPinStatus?.(!focusedAnchor||!cafeVisibility?'unavailable':!cafeVisibility.ready&&buildingPicker?.failed?.length?'unavailable':cafeVisibility.status(focusedAnchor));for(const group of curatedMarkerGroups)group.visible=labelsVisible;$('#altitude').textContent=Math.round(camera.position.y).toLocaleString()+' m';const direction=new THREE.Vector3();camera.getWorldDirection(direction);$('#northArrow').style.transform=`rotate(${-Math.atan2(direction.x,-direction.z)}rad)`;}
}
// Leaving the map invalidates GPS callbacks and stops movement before navigation.
function prepareWorldNavigation(){const wasGps=active==='current-location';rememberPublicView(active);currentLocation?.cancel();if(wasGps&&ready)goView('overview',true);keys.clear();drag=null;tween=null;if(controls)controls.autoRotate=false;}
for(const link of document.querySelectorAll('.world-switch a'))link.addEventListener('click',event=>{if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;if(link.dataset.world==='map'){event.preventDefault();return;}prepareWorldNavigation();});
addEventListener('pagehide',prepareWorldNavigation);
// History restoration resets the public camera, not the user's still-selected phone view.
addEventListener('pageshow',event=>{if(event.persisted&&ready){keys.clear();drag=null;goView(readPublicView(),true,{preserveCafePanel:true});needsRender=true;}});

async function init({fromInbox=false}={}){
 setupCurrentLocation();
 setupNoteBuildings();
 try{
  loadingScreen.stage('3D 그래픽을 준비하고 있어요.');
  scene=new THREE.Scene();scene.background=new THREE.Color('#c6d8d9');scene.fog=new THREE.Fog('#c6d8d9',17000,33000);
  camera=new THREE.PerspectiveCamera(45,innerWidth/innerHeight,.6,42000);
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance',logarithmicDepthBuffer:true});let shaderFailure=false;renderer.debug.onShaderError=(gl,program,vertexShader,fragmentShader)=>{shaderFailure=true;console.error('Shader error',gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertexShader),gl.getShaderInfoLog(fragmentShader));};renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<740?1.25:1.6));renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.95;renderer.outputColorSpace=THREE.SRGBColorSpace;$('#viewer').append(renderer.domElement);
  scene.add(new THREE.HemisphereLight('#e6f1ff','#9a9a78',2.0));const sun=new THREE.DirectionalLight('#fff2cf',2.4);sun.position.set(-4000,7000,3500);scene.add(sun);
  controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.08;controls.maxDistance=24000;controls.minDistance=12;controls.maxPolarAngle=Math.PI*.49;controls.zoomSpeed=.8;controls.panSpeed=.75;controls.autoRotateSpeed=.45;controls.screenSpacePanning=false;controls.addEventListener('change',()=>{needsRender=true});
  loadingScreen.stage('도시 데이터를 확인하고 있어요.');
  const cityData=await loadCityMetadata(assetRoot);manifest=cityData.manifest;setupLandmarkViews();setupTreeInstances();
  try{if(cityData.picking.error)throw cityData.picking.error;const {buildings:bm,pickIndex:bi}=cityData.picking;placeGuide.setSurfaceMetadata({...bm,sourceSHA256:manifest.sourceSHA256});buildingPicker=new BuildingPicker({THREE,metadata:bm,pickIndex:bi,scene,meshes,assetRoot});cafeVisibility=new CafeVisibility({picker:buildingPicker,budgetMs:3});}catch(error){console.warn(error);}
  const {core,lazy}=partitionCityMeshes(manifest.meshes);
  loadingScreen.stage('지형과 건물을 준비하고 있어요.');
  await runModelBatch(core,loadMesh,(done,total)=>loadingScreen.progress(done,total));terrainGuard.finalize();
  setupCuratedPlaces(await placeGuide.load());ready=true;setupLabels();setupEvents();setupBuildingEvents();
  // An explicitly opened phone view may already be in use before the map's first render.
  goView(placeGuide.isOpen&&placeGuide.selected?.position?'sample-'+placeGuide.selected.key:readPublicView(),true,{preserveCafePanel:true});
  placeGuide.setReady();animate(performance.now());
  // Compilation/first render is a separate indeterminate stage, not a fake100%.
  loadingScreen.stage('첫 화면을 그리는 중이에요.');
  enforceCameraGround();renderer.compile(scene,camera);if(shaderFailure)throw new Error('3D 재료를 표시하지 못했어요. 최신 브라우저에서 다시 열어 주세요.');enforceCameraGround();renderer.render(scene,camera);coreRevealed=true;if(!buildingPicker)setTimeout(()=>toast('건물·카페 위치 표시를 불러오지 못했어요. 카페 메뉴는 계속 사용할 수 있어요.'),900);await loadingScreen.complete();
  currentLocation?.setReady(!graphicsLost&&!renderer.getContext?.()?.isContextLost?.(),'그래픽 연결이 끊겨 위치를 표시할 수 없어요. 새로고침해 주세요.');
  window.__PANGYO_QA__={ready:true,buildingPickingReady:false,detailsReady:false,meshCount:meshes.length,triangles:manifest.triangles,source:manifest.source,version:'3.3.0',curatedPlaces:placeGuide.records.length,treeInstances:manifest.tree_instances,treePrototypes:manifest.treePrototypes.length};
  
  $('#detailStatus').classList.remove('hidden');await runModelBatch(lazy,loadMesh,(done,total)=>{$('#detailStatus').textContent=`세부 모델 ${done} / ${total}개`;});Promise.all(buildingIndexJobs).then(()=>{window.__PANGYO_QA__.buildingPickingReady=!!buildingPicker?.ready;if(buildingPicker&&!buildingPicker.ready)toast('건물·카페 위치 표시를 불러오지 못했어요. 새로고침해 주세요.');});updateTreeLOD(true);renderer.compile(scene,camera);if(shaderFailure)throw new Error('일부 3D 재료를 표시하지 못했어요.');window.__PANGYO_QA__.detailsReady=true;$('#detailStatus').classList.add('hidden');needsRender=true;
 }catch(error){console.error(error);if(coreRevealed){$('#detailStatus').textContent='세부 모델 로딩 실패 · 새로고침';$('#detailStatus').classList.remove('hidden');return;}ready=false;currentLocation?.setReady(false,'3D를 사용할 수 없어 현재 위치를 표시할 수 없어요.');placeGuide.setFailed();if(fromInbox){$('#detailStatus').textContent='3D 지도를 불러오지 못했어요. 카페와 제안함은 계속 이용할 수 있어요.';}const message=error.message?.includes('WebGL')?'3D 그래픽(WebGL)을 사용할 수 없어요. 그래픽 가속을 지원하는 최신 브라우저에서 열어 주세요.':error.message||'도시를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.';loadingScreen.fail(message,({preservePhone=false}={})=>{document.body.classList.add('graphics-fallback');$('#graphicsFallback').classList.remove('hidden');$('#cityTab').disabled=true;if(!preservePhone){placeGuide.setTab('samples');dispatchEvent(new Event('pangyo-fallback-open'));}$('#collapse').onclick=()=>{const collapsed=$('#places').classList.toggle('collapsed');$('#collapse').textContent=collapsed?'+':'−';$('#collapse').setAttribute('aria-expanded',!collapsed);};});}
}


function startCityEntry(){
if(new URLSearchParams(location.search).get('phone')==='proposals'){
 // The inbox can render without WebGL. Do not start city downloads until
 // someone leaves the inbox or closes the phone to use the city.
 addEventListener('pangyo-city-request',()=>{
  const status=$('#detailStatus');
  status.textContent='3D 지도를 불러오는 중이에요.';
  status.classList.remove('hidden');
  void init({fromInbox:true});
 },{once:true});
}else void init();
}
startCityEntry();
