import test from 'node:test';
import assert from 'node:assert/strict';
import { createCafeScene } from '../../public/city/interior/scene.js';
import * as THREE from '../../public/city/vendor/three.module.js';
import { ENTRY, SEATS, OPEN_CAFE_SEATS, STUDY_PORTAL, isWalkable, isWalkableInZone } from '../../public/city/interior/world.js';

class FakeElement extends EventTarget {
  constructor(tag='div'){super();this.tagName=tag.toUpperCase();this.style={cssText:''};this.children=[];this.clientWidth=1000;this.clientHeight=700;this.width=1000;this.height=700;this.attributes={};this.parentElement=null;}
  append(el){this.children.push(el);el.parentElement=this;}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(c=>c!==this);}
  setAttribute(k,v){this.attributes[k]=v;}
  getAttribute(k){return this.attributes[k]??null;}
  get firstElementChild(){return this.children[0]||null;}
  get textContent(){return this.children.length?this.children.map(e=>e.textContent).join(''):this._text||'';}
  set textContent(value){this._text=value;this.children=[];}
  // CPU-only projection fixture: deterministic dimensions, not browser text layout.
  getBoundingClientRect(){return this.className==='cafe-avatar-speech'?{left:0,top:0,width:Math.min(204,24+this.textContent.length*7),height:38}:{left:0,top:0,width:1000,height:700};}
  focus(){document.activeElement=this;}
  setPointerCapture(){}
  toDataURL(){return 'data:image/png;base64,test';}
  getContext() {
    // Canvas2D surface used by label, radial, and original café sign artwork.
    // Width follows the current font so production text-fit logic remains exercised.
    return {
      font: '10px sans-serif',
      save() {}, restore() {}, beginPath() {}, closePath() {},
      moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
      fillRect() {}, strokeRect() {}, fillText() {},
      measureText(text) {
        const size = Number(this.font.match(/([\d.]+)px/)?.[1] || 10);
        return { width: Array.from(text).reduce((width, char) => width + (char.charCodeAt(0) > 255 ? size : size * 0.6), 0) };
      },
      createRadialGradient() { return { addColorStop() {} }; },
    };
  }
}
class FakeRenderer {
  constructor(){this.shadowMap={enabled:false};this.info={render:{calls:0,triangles:0}};this.disposed=false;}
  setSize(){}setPixelRatio(){}render(scene,camera){scene.updateMatrixWorld();camera.updateMatrixWorld();this.scene=scene;this.camera=camera;this.info.render.calls++;}dispose(){this.disposed=true;}forceContextLoss(){}
}
function installDom(){
  const original={window:globalThis.window,document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,ResizeObserver:globalThis.ResizeObserver};
  const window=new EventTarget(),document=new EventTarget(),callbacks=new Map();let id=0,modal=false;
  window.devicePixelRatio=1;window.matchMedia=()=>Object.assign(new EventTarget(),{matches:false});document.activeElement=null;document.hidden=false;document.querySelector=()=>modal?{}:null;document.createElement=tag=>new FakeElement(tag);
  globalThis.window=window;globalThis.document=document;globalThis.requestAnimationFrame=fn=>{callbacks.set(++id,fn);return id;};globalThis.cancelAnimationFrame=key=>callbacks.delete(key);globalThis.ResizeObserver=class{observe(){}disconnect(){}};
  let time=performance.now();return {window,document,modal(v){modal=v;},pendingFrames(){return callbacks.size;},step(count=1){for(let i=0;i<count;i++){time+=16;const fns=[...callbacks.values()];callbacks.clear();for(const fn of fns)fn(time);}},restore(){Object.assign(globalThis,original);}};
}
function event(type,props={}){return Object.assign(new Event(type,{cancelable:true}),props);}

test('runtime stays empty until join, inputs respect interruption, seats resolve and dispose is safe',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer();let ready=0;
  try{
    const pending=createCafeScene({mount,rendererFactory:()=>renderer,onReady:()=>ready++});assert.equal(ready,0);dom.step();const room=await pending;assert.equal(ready,1);assert.equal(room.getState().participants,0);assert.equal(room.getState().self,null);
    room.setSelf({id:'me',name:'나',pose:ENTRY,avatar:{color:'mint'}});room.setParticipants([{id:'me',pose:ENTRY},{id:'peer',name:'친구',pose:{x:2,z:6,rotation:0,action:'idle'}}]);dom.step();assert.equal(room.getState().participants,2);
    dom.window.dispatchEvent(event('keydown',{key:'w'}));dom.step(20);dom.window.dispatchEvent(event('keyup',{key:'w'}));assert.notDeepEqual(room.getState().self,{...ENTRY,rotation:Math.PI,action:'idle'});assert.ok(isWalkable(room.getState().self));
    const beforeFocus={...room.getState().self};dom.document.activeElement={tagName:'INPUT'};dom.window.dispatchEvent(event('keydown',{key:'w'}));room.moveTo(5,6);dom.step(20);assert.equal(room.getState().self.x,beforeFocus.x);assert.equal(room.getState().self.z,beforeFocus.z);
    dom.document.activeElement=null;room.moveTo(5,6);room.pause();room.resume();const beforePause={...room.getState().self};dom.step(20);assert.equal(room.getState().self.x,beforePause.x);
    room.moveTo(5,6);dom.modal(true);dom.step(20);assert.equal(room.getState().self.x,beforePause.x);dom.modal(false);
    room.moveTo(5,6);dom.document.hidden=true;dom.document.dispatchEvent(event('visibilitychange'));dom.step(3);dom.document.hidden=false;dom.step(20);assert.equal(room.getState().self.x,beforePause.x);
    room.moveToSeat(SEATS[0].id);dom.step(500);assert.equal(room.getState().self.action,'sit');assert.equal(room.getState().self.x,SEATS[0].x);
    room.emote('coffee');assert.equal(room.getState().self.action,'coffee');room.revertPose({...ENTRY,action:'idle'});assert.equal(room.getState().self.x,ENTRY.x);room.setQuality({quality:'low',shadows:false});assert.equal(room.getState().quality,'low');assert.equal(room.getState().shadows,false);
    assert.match(room.screenshot(),/^data:image\/png/);room.setParticipants([]);assert.equal(room.getState().participants,1);room.setSelf(null);assert.equal(room.getState().participants,0);room.dispose();room.dispose();assert.equal(renderer.disposed,true);assert.equal(mount.children.length,0);
  }finally{dom.restore();}
});

test('graphics initialization fails explicitly without a blank fake scene',async()=>{
  const dom=installDom(),mount=new FakeElement();let errors=0;
  try{await assert.rejects(createCafeScene({mount,rendererFactory(){throw new Error('WebGL disabled');},onError(){errors++;}}),/WebGL disabled/);assert.equal(errors,1);assert.equal(mount.children.length,0);}finally{dom.restore();}
});


test('first render failure rejects creation, reports once and releases the complete lifecycle',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer();let errors=0,ready=0;
  renderer.render=()=>{throw new Error('Shader compilation failed');};
  try{const pending=createCafeScene({mount,rendererFactory:()=>renderer,onReady(){ready++;},onError(){errors++;}});const rejected=assert.rejects(pending,/Shader compilation failed/);assert.equal(ready,0);dom.step();await rejected;assert.equal(ready,0);assert.equal(errors,1);assert.equal(renderer.disposed,true);assert.equal(mount.children.length,0);assert.equal(dom.pendingFrames(),0);dom.step(5);assert.equal(errors,1);}finally{dom.restore();}
});

test('later RAF exceptions and lost contexts fall back once without retaining listeners or frames',async()=>{
  for(const failure of ['render','context']){const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer();let errors=0;
    try{const pending=createCafeScene({mount,rendererFactory:()=>renderer,onError(){errors++;}});dom.step();const room=await pending;room.setSelf({id:'me',...ENTRY});if(failure==='render'){renderer.render=()=>{throw new Error('GPU reset');};dom.step();}else{room.canvas.dispatchEvent(event('webglcontextlost'));room.canvas.dispatchEvent(event('webglcontextlost'));}assert.equal(errors,1);assert.equal(renderer.disposed,true);assert.equal(mount.children.length,0);assert.equal(dom.pendingFrames(),0);dom.window.dispatchEvent(event('keydown',{key:'w'}));dom.step(5);assert.equal(errors,1);room.dispose();}finally{dom.restore();}
  }
});

test('keyboard movement is scoped to canvas or body, preserving chat log and button navigation',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer();
  try{const pending=createCafeScene({mount,rendererFactory:()=>renderer});dom.step();const room=await pending;room.setSelf({id:'me',...ENTRY});
    for(const tag of ['BUTTON','DIV','INPUT','TEXTAREA','SELECT','A']){dom.document.activeElement={tagName:tag};dom.document.dispatchEvent(event('focusin'));const before={...room.getState().self};const key=event('keydown',{key:'ArrowUp'});dom.window.dispatchEvent(key);dom.step(10);assert.equal(key.defaultPrevented,false,tag);assert.equal(room.getState().self.x,before.x,tag);assert.equal(room.getState().self.z,before.z,tag);}
    room.canvas.focus();const key=event('keydown',{key:'ArrowUp'});dom.window.dispatchEvent(key);dom.step(10);assert.equal(key.defaultPrevented,true);assert.notEqual(room.getState().self.z,ENTRY.z);dom.document.activeElement={tagName:'DIV'};dom.document.dispatchEvent(event('focusin'));const stopped={...room.getState().self};dom.step(10);assert.equal(room.getState().self.z,stopped.z);room.dispose();
  }finally{dom.restore();}
});

test('walking and seating in all four open cafes keeps the same plaza scene and visible peer zone',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),requests=[],interactions=[],moves=[];
  const cafes=Array.from({length:25},(_,i)=>({key:'cafe-'+String(i).padStart(3,'0'),name:'카페 '+i}));
  try{
    const pending=createCafeScene({mount,zoneId:'plaza',cafes,rendererFactory:()=>renderer,onZoneChange:r=>requests.push(r),onInteract:r=>interactions.push(r),onMove:r=>moves.push(r)});dom.step();const room=await pending;
    assert.equal(room.getSeats().length,68);assert.equal(room.getState().participants,0);room.setSelf({id:'me',pose:{x:0,z:17,zoneId:'plaza',zoneEpoch:0}});
    room.setParticipants([...room.getPortals().map((p,i)=>({id:'open-'+i,pose:{...p.target,zoneId:'plaza'}})),{id:'study-peer',pose:{...ENTRY,zoneId:'study'}},{id:'legacy-peer',pose:{...ENTRY,zoneId:'cafe-000'}}]);assert.equal(room.getState().participants,5);
    const originalScene=renderer.scene;assert.equal(room.moveToCafe('missing'),false);
    for(const portal of room.getPortals()){
      assert.equal(room.moveToCafe(portal.cafes[0].key),true);dom.step(1800);const state=room.getState();assert.equal(state.zoneId,'plaza');assert.equal(state.transitionPending,false);assert.equal(state.participants,5);assert.equal(renderer.scene,originalScene,'walking cannot rebuild or reset the camera');assert.ok(Math.hypot(state.self.x-portal.target.x,state.self.z-portal.target.z)<.09);assert.ok(isWalkableInZone(state.self,'plaza'));
      const seat=OPEN_CAFE_SEATS.find(s=>s.areaId===portal.id);assert(room.moveToSeat(seat.id));dom.step(600);assert.equal(room.getState().self.action,'sit');assert.equal(room.getState().self.x,seat.x);assert.equal(room.getState().self.z,seat.z);assert.equal(requests.length,0);assert.equal(interactions.length,0,'walking into an open area must not open a modal');
    }
    assert(moves.length);assert(moves.every(p=>p.zoneId==='plaza'&&p.zoneEpoch===0));
    const portal=room.getPortals()[0];room.setSelf({id:'me',pose:{...portal.target,zoneId:'plaza'},teleport:true});room.interact();assert.equal(interactions.at(-1).type,'arcade');assert.equal(interactions.at(-1).portal.kind,'open');assert.equal(interactions.at(-1).cafes.length,7);assert.equal(requests.length,0);room.dispose();assert.equal(mount.children.length,0);assert.equal(dom.pendingFrames(),0);
  }finally{dom.restore();}
});

test('only explicit study entry requests a separate zone, then preserves indoor behavior and returns',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),requests=[];
  try{
    const pending=createCafeScene({mount,zoneId:'plaza',cafes:[{key:'cafe-1',name:'카페'}],rendererFactory:()=>renderer,onZoneChange:r=>requests.push(r)});dom.step();const room=await pending;room.setSelf({id:'me',pose:{x:0,z:17,zoneId:'plaza',zoneEpoch:0}});room.setParticipants([{id:'out',pose:{x:2,z:17,zoneId:'plaza'}},{id:'in',pose:{...ENTRY,zoneId:'study'}}]);
    room.moveTo(STUDY_PORTAL.door);dom.step(1500);assert.equal(requests.length,0,'ordinary walking to study door does not auto-enter');assert.equal(room.moveToStudy(),true);assert.equal(requests.length,1);assert.equal(requests[0].zoneId,'study');assert.equal(requests[0].portal.name,'스터디 카페');assert.equal(room.getState().zoneId,'plaza');assert.equal(room.getState().transitionPending,true);assert.equal(room.moveToCafe('cafe-1'),false);dom.step(100);room.interact();assert.equal(requests.length,1);
    room.setZone('study',{pose:{...ENTRY,zoneId:'study',zoneEpoch:1}});assert.equal(room.getState().transitionPending,false);assert.equal(room.getState().self.zoneEpoch,1);assert.equal(room.getSeats().length,16);assert.equal(room.getState().participants,2);dom.step(5);assert.equal(requests.length,1,'landing at indoor entry must not bounce outside');room.moveToSeat(SEATS[0].id);dom.step(500);assert.equal(room.getState().self.action,'sit');room.returnToPlaza();dom.step(500);assert.equal(requests.length,2);assert.equal(requests[1].zoneId,'plaza');room.setZone('plaza',{pose:{x:0,z:17,zoneId:'plaza',zoneEpoch:2}});assert.equal(room.getState().participants,2);
    const before={...room.getState().self};room.setZone('plaza');assert.deepEqual(room.getState().self,before);room.setSelf({id:'me',pose:{...STUDY_PORTAL.door,zoneId:'plaza'},teleport:true});room.canvas.focus();dom.window.dispatchEvent(event('keydown',{key:'e'}));assert.equal(requests.length,3);assert.equal(requests[2].zoneId,'study');room.cancelZoneChange();assert.equal(room.getState().transitionPending,false);room.dispose();
  }finally{dom.restore();}
});

test('study route cancellation, replacement and pause cannot leak a delayed indoor transition',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),requests=[];
  try{
    const pending=createCafeScene({mount,zoneId:'plaza',cafes:[{key:'cafe-1',name:'카페'}],rendererFactory:()=>renderer,onZoneChange:r=>requests.push(r)});dom.step();const room=await pending;room.setSelf({id:'me',pose:{x:0,z:17,zoneId:'plaza'}});
    room.moveToStudy();dom.step(20);room.pause();room.resume();dom.step(1500);assert.equal(requests.length,0);room.moveToStudy();dom.step(20);room.moveToCafe('cafe-1');dom.step(1800);assert.equal(requests.length,0);room.moveToStudy();dom.step(1800);assert.equal(requests.length,1);room.cancelZoneChange();assert.equal(room.getState().transitionPending,false);room.moveTo(0,17);dom.step(100);assert.equal(requests.length,1);room.setZone('study',{pose:ENTRY});room.setZone('plaza');room.setZone('cafe-1');room.setZone('plaza');room.dispose();assert.equal(dom.pendingFrames(),0);assert.equal(mount.children.length,0);
  }finally{dom.restore();}
});

test('touch tap on study door and open floor use the actual scene raycast without false branch entry',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),requests=[];
  try{
    const pending=createCafeScene({mount,zoneId:'plaza',cafes:[{key:'cafe-1',name:'카페'}],rendererFactory:()=>renderer,onZoneChange:r=>requests.push(r)});dom.step();const room=await pending;room.setSelf({id:'me',pose:{x:0,z:17,zoneId:'plaza'}});dom.step();
    function tap(x,y,z){const p=new THREE.Vector3(x,y,z).project(renderer.camera),props={pointerId:1,pointerType:'touch',clientX:(p.x*.5+.5)*1000,clientY:(-p.y*.5+.5)*700};room.canvas.dispatchEvent(event('pointerdown',props));room.canvas.dispatchEvent(event('pointerup',props));}
    tap(-21.5,0,-8);dom.step(1700);assert.equal(requests.length,0);assert.equal(room.getState().zoneId,'plaza');assert.ok(Math.hypot(room.getState().self.x+21.5,room.getState().self.z+8)<.12);
    room.resetView();dom.step(100);tap(STUDY_PORTAL.door.x,1.5,STUDY_PORTAL.door.z-.35);dom.step(1700);assert.equal(requests.length,1);assert.equal(requests[0].zoneId,'study');room.dispose();
  }finally{dom.restore();}
});

test('initial regional themes and repeated same-zone switches replace geometry atomically without resetting pose or view',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),requests=[];
  const east=[{key:'east-1',name:'East'}],west=[{key:'west-1',name:'West'}];
  try{
    const pending=createCafeScene({mount,zoneId:'plaza',regionId:'pangyo-west',cafes:west,rendererFactory:()=>renderer,onZoneChange:r=>requests.push(r)});dom.step();const room=await pending;
    assert.equal(renderer.scene.userData.regionId,'pangyo-west');assert.equal(room.getState().stats.theme,'garden-neighborhood');
    room.setSelf({id:'me',name:'나',pose:{x:1,z:17,zoneId:'plaza',zoneEpoch:4,rotation:.5}});room.setParticipants([{id:'old-region-peer',pose:{x:2,z:17,zoneId:'plaza'}}]);room.recenter();dom.step(40);room.pause();
    const oldScene=renderer.scene,oldCamera=renderer.camera.position.clone(),pose={...room.getState().self};let oldDisposed=0;oldScene.children.find(o=>o.isInstancedMesh).geometry.addEventListener('dispose',()=>oldDisposed++);
    assert(room.setRegion('pangyo-east',east));room.screenshot();assert.notEqual(renderer.scene,oldScene);assert.equal(renderer.scene.userData.theme,'urban-station');assert.equal(room.getState().regionId,'pangyo-east');assert.equal(room.getState().zoneId,'plaza');assert.deepEqual(room.getState().self,pose);assert.equal(room.getState().participants,1,'previous region peers are not carried across');assert.equal(renderer.camera.position.distanceTo(oldCamera),0);assert.equal(oldDisposed,1);assert.equal(dom.pendingFrames(),0,'changing region does not resume a paused renderer');
    const current=renderer.scene;room.setRegion('pangyo-east',[...east]);room.screenshot();assert.equal(renderer.scene,current,'unchanged region/catalog has no redundant disposal or rebuild');
    room.resume();room.emote('wave');room.setRegion('pangyo-west',west);assert.equal(room.getState().self.action,'idle','a cancelled regional gesture cannot become permanent');room.setRegion('pangyo-east',east);room.moveToStudy();dom.step(10);const stopped={...room.getState().self};room.setRegion('pangyo-west',west);dom.step(1500);assert.equal(requests.length,0,'the old study route cannot enter after a regional switch');assert.equal(room.getState().self.x,stopped.x);assert.equal(room.getState().self.z,stopped.z);assert.equal(renderer.scene.userData.regionId,'pangyo-west');assert.deepEqual(room.getPortals().flatMap(p=>p.cafes.map(c=>c.key)),['west-1']);
    for(let i=0;i<6;i++){const id=i%2?'pangyo-west':'pangyo-east';room.setRegion(id,i%2?west:east);dom.step();assert.equal(renderer.scene.userData.regionId,id);assert.equal(room.getState().stats.regionId,id);assert.equal(dom.pendingFrames(),1);}
    room.setZone('study',{pose:{...ENTRY,zoneEpoch:5}});dom.step();const studyScene=renderer.scene,studyPose={...room.getState().self};room.setRegion('pangyo-east',east);dom.step();assert.equal(renderer.scene,studyScene,'regional theme selection does not destroy the study interior');assert.deepEqual(room.getState().self,studyPose);room.setZone('plaza',{pose:{x:0,z:17,zoneEpoch:6}});dom.step();assert.equal(renderer.scene.userData.theme,'urban-station');
    room.setSelf({id:'me',pose:{...STUDY_PORTAL.door,zoneId:'plaza'},teleport:true});room.moveToStudy();assert.equal(room.getState().transitionPending,true);room.setRegion('pangyo-west',west);assert.equal(room.getState().transitionPending,false);assert.equal(room.moveTo(0,17),true);room.dispose();assert.equal(room.setRegion('pangyo-east'),false);assert.equal(dom.pendingFrames(),0);assert.equal(mount.children.length,0);
  }finally{dom.restore();}
});

test('speech bubbles are safe, local to visible current-zone peers and clear at every privacy boundary',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer();
  try{const pending=createCafeScene({mount,zoneId:'plaza',rendererFactory:()=>renderer});dom.step();const room=await pending;
    room.setSelf({id:'me',name:'나',pose:{x:-3,z:17,zoneId:'plaza'}});room.setParticipants([{id:'peer',name:'친구',pose:{x:3,z:17,zoneId:'plaza'}},{id:'study',pose:{x:0,z:17,zoneId:'study'}}]);
    const msg=(presenceId,text='안녕하세요')=>({presenceId,id:'message-'+presenceId,text,expiresAt:performance.now()+7000});
    room.setSpeechBubbles([msg('me','<img src=x onerror=alert(1)>'),msg('peer'),msg('study'),msg('missing')]);dom.step(6);
    assert.equal(room.getState().stats.speechBubbles,2);const host=mount.children.find(e=>e.className==='cafe-scene-labels'),bubbles=()=>host.children.filter(e=>e.className==='cafe-avatar-speech');
    assert(bubbles().length>0);assert(bubbles().some(e=>e.textContent==='<img src=x onerror=alert(1)>'));assert(bubbles().every(e=>e.children.length===1&&e.firstElementChild.children.length===0),'only the static clamp span exists; textContent never creates chat markup');
    room.setParticipants([]);assert.equal(room.getState().stats.speechBubbles,1);assert(!bubbles().some(e=>e.textContent==='안녕하세요'));room.setSpeechBubbles([]);assert.equal(bubbles().length,0);
    room.setSpeechBubbles([{...msg('me'),expiresAt:performance.now()+120}]);dom.step(20);assert.equal(room.getState().stats.speechBubbles,0);assert.equal(bubbles().length,0);
    room.setSpeechBubbles([msg('me')]);room.setZone('study');assert.equal(room.getState().stats.speechBubbles,0);
    room.setSpeechBubbles([msg('me')]);room.setRegion('pangyo-west');assert.equal(room.getState().stats.speechBubbles,0);
    room.setSpeechBubbles([msg('me')]);room.setSelf(null);assert.equal(room.getState().stats.speechBubbles,0);assert.equal(bubbles().length,0);room.dispose();assert.equal(mount.children.length,0);
  }finally{dom.restore();}
});

test('jump is emitted and lands in place; Space is map-only and ignores repeat, composition and modifiers',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),moves=[];
  try{const pending=createCafeScene({mount,zoneId:'plaza',rendererFactory:()=>renderer,onMove:p=>moves.push(p)});dom.step();const room=await pending;room.setSelf({id:'me',pose:{x:0,z:17,rotation:0,zoneId:'plaza',zoneEpoch:0}});
    for(const focused of [{tagName:'INPUT'},{tagName:'TEXTAREA'},{tagName:'BUTTON'},{tagName:'DIV',isContentEditable:true},null]){dom.document.activeElement=focused;const key=event('keydown',{key:' '});dom.window.dispatchEvent(key);assert.equal(key.defaultPrevented,false);assert.equal(room.getState().self.action,'idle');}
    room.canvas.focus();for(const extra of [{repeat:true},{isComposing:true},{keyCode:229},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true}]){const key=event('keydown',{key:' ',...extra});dom.window.dispatchEvent(key);assert.equal(key.defaultPrevented,false);assert.equal(room.getState().self.action,'idle');}
    dom.modal(true);dom.window.dispatchEvent(event('keydown',{key:' '}));assert.equal(room.getState().self.action,'idle');dom.modal(false);
    const before={...room.getState().self},key=event('keydown',{key:' '});dom.window.dispatchEvent(key);assert.equal(key.defaultPrevented,true);assert.equal(room.getState().self.action,'jump');assert.equal(moves.at(-1).action,'jump');assert.equal(room.emote('jump'),false,'same active action cannot restart invisibly');assert.equal(room.emote('fly'),false);
    dom.step(100);assert.equal(room.getState().self.action,'jump','server state survives ordinary polling');dom.step(160);assert.equal(room.getState().self.action,'idle');assert.equal(room.getState().self.x,before.x);assert.equal(room.getState().self.z,before.z);assert.equal(room.emote('jump'),true,'a completed jump can be repeated');room.pause();assert.equal(room.emote('dance'),false);room.resume();room.dispose();
  }finally{dom.restore();}
});

test('seated gestures return only to the same unoccupied seat and never survive zone or logout changes',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),interactions=[];
  try{const pending=createCafeScene({mount,rendererFactory:()=>renderer,onInteract:e=>interactions.push(e)});dom.step();const room=await pending;const seat=SEATS[0];
    room.setSelf({id:'me',pose:{x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'}});assert(room.emote('coffee'));dom.step(300);assert.equal(room.getState().self.action,'sit');
    assert(room.emote('wave'));room.setParticipants([{id:'peer',pose:{x:seat.x,z:seat.z,rotation:seat.rotation,action:'sit'}}]);dom.step(220);assert.equal(room.getState().self.action,'idle');assert.equal(interactions.at(-1).type,'occupied','gesture cannot silently reclaim another guest’s seat');room.setParticipants([]);
    room.setSelf({id:'me',pose:{action:'sit'}});assert(room.emote('jump'));dom.step(220);assert.equal(room.getState().self.action,'idle','jump explicitly stands instead of reserving the chair');
    room.setSelf({id:'me',pose:{action:'sit'}});room.emote('nod');room.setZone('plaza',{pose:{x:0,z:17,action:'idle'}});dom.step(220);assert.equal(room.getState().self.action,'idle');assert.equal(room.getState().self.z,17);
    room.setZone('interior',{pose:{x:seat.x,z:seat.z,action:'sit'}});room.emote('coffee');room.setSelf(null);room.setSelf({id:'new-user',pose:ENTRY});dom.step(300);assert.equal(room.getState().self.action,'idle');room.dispose();
  }finally{dom.restore();}
});

test('all 68 chairs support independent E targeting, exact sit facing and occupancy without stealing adjacent seats',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),selected=[],interactions=[];
  try{const pending=createCafeScene({mount,zoneId:'plaza',rendererFactory:()=>renderer,onSeat:value=>selected.push(value),onInteract:value=>interactions.push(value)});dom.step();const room=await pending;
    room.setSelf({id:'me',pose:{x:0,z:17,zoneId:'plaza'}});
    for(const seat of room.getSeats()){
      room.setSelf({id:'me',pose:{...seat,zoneId:'plaza',action:'idle'},teleport:true});room.interact();assert.equal(selected.at(-1)?.seatId,seat.id);
      room.setParticipants([{id:'other',pose:{...seat,zoneId:'plaza',action:'sit'}}]);assert.equal(room.moveToSeat(seat.id),false,seat.id);assert.equal(interactions.at(-1)?.targetId,seat.id);
      room.setParticipants([]);assert.equal(room.moveToSeat(seat.id),true,seat.id);assert.equal(room.getState().self.action,'sit');assert.equal(room.getState().self.rotation,seat.rotation);
    }
    room.revertPose({x:0,z:17,zoneId:'plaza',action:'sit'});assert.equal(room.getState().self.action,'idle','retired/unknown seats cannot retain a seated pose');room.dispose();
  }finally{dom.restore();}
});

test('physical signs have no duplicate name chips across zone, region and disposal',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer();
  try{
    const pending=createCafeScene({mount,zoneId:'plaza',rendererFactory:()=>renderer});dom.step();const room=await pending;dom.step(8);
    const host=mount.children.find(e=>e.className==='cafe-scene-labels');
    const chips=()=>host.children.filter(e=>e.className==='cafe-name-chip');
    assert.equal(chips().length,0);
    room.setZone('study');assert.equal(chips().length,0);dom.step(8);assert.equal(chips().length,0);
    room.setZone('plaza');dom.step(8);assert.equal(chips().length,0);
    room.setRegion('pangyo-west');assert.equal(chips().length,0);dom.step(8);assert.equal(chips().length,0);
    room.dispose();assert.equal(mount.children.length,0);assert.equal(dom.pendingFrames(),0);
  }finally{dom.restore();}
});

test('local NPCs never alter presence, emit movement, lease seats or enter speech bubbles',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),moves=[],seats=[],interactions=[],npcLines=[];
  try{
    const pending=createCafeScene({mount,zoneId:'plaza',regionId:'pangyo-west',rendererFactory:()=>renderer,onMove:p=>moves.push(p),onSeat:s=>seats.push(s),onInteract:i=>interactions.push(i),onNpcActivate:n=>npcLines.push(n)});dom.step();const room=await pending;
    assert.equal(room.getState().participants,0);assert.equal(room.getNpcs().length,8);assert.equal(room.getState().stats.npcDetailed,0);dom.step(60);assert.equal(room.getState().stats.npcVisible,8);assert.deepEqual(moves,[]);assert.deepEqual(seats,[]);assert.deepEqual(interactions,[]);assert.deepEqual(npcLines,[]);
    const id=room.getNpcs()[0].id;assert(room.activateNpc(id));assert.equal(npcLines.length,1);assert.equal(room.activateNpc('peer'),false);room.setSpeechBubbles([{presenceId:id,id:'fake',text:'should not display',expiresAt:performance.now()+5000}]);assert.equal(room.getState().stats.speechBubbles,0);
    room.setNpcsVisible(false);assert.equal(room.getNpcs().length,0);assert.equal(room.activateNpc(id),false);assert.equal(room.getState().stats.npcVisible,0);room.setRegion('pangyo-east');assert.equal(room.getNpcs().length,0);room.setNpcsVisible(true);assert.equal(room.getNpcs().length,8);dom.step();assert.equal(room.getState().stats.npcVisible,8);assert(room.getNpcs().every(n=>n.id.includes('pangyo-east')));assert.equal(room.activateNpc(id),false);
    room.setZone('study');dom.step();assert.equal(room.getNpcs().length,0);assert.equal(room.getSeats().length,16);assert.equal(room.getState().stats.npcVisible,0);assert.equal(room.getState().participants,0);room.setZone('plaza');dom.step();assert.equal(room.getNpcs().length,8);assert.equal(room.getState().stats.npcVisible,8);assert.equal(room.getSeats().length,68);
    room.pause();assert.equal(room.activateNpc(room.getNpcs()[0].id),false);room.resume();room.dispose();assert.deepEqual(room.getNpcs(),[]);assert.equal(dom.pendingFrames(),0);assert.equal(mount.children.length,0);
  }finally{dom.restore();}
});

test('touch selects NPC torso, respects occlusion, and has no hidden or suppressed NPC targets',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),lines=[],seats=[];
  try{
    const pending=createCafeScene({mount,zoneId:'plaza',regionId:'pangyo-east',rendererFactory:()=>renderer,onNpcActivate:n=>lines.push(n),onSeat:n=>seats.push(n)});dom.step();const room=await pending;room.setSelf({id:'me',pose:{x:0,z:17,zoneId:'plaza'}});dom.step();
    function tap(position){const p=position.clone().project(renderer.camera),props={pointerId:23,pointerType:'touch',clientX:(p.x*.5+.5)*1000,clientY:(-p.y*.5+.5)*700};room.canvas.dispatchEvent(event('pointerdown',props));room.canvas.dispatchEvent(event('pointerup',props));}
    // This fixture tests distant NPC picking from overview, not the new self close-up.
    room.resetView();dom.step(180);
    const npc=room.getNpcs().find(n=>n.role==='comic'),torso=new THREE.Vector3(npc.x,1.1,npc.z);tap(torso);assert.equal(lines.length,1,'torso, far below diamond, is touchable');assert.equal(lines[0].id,npc.id);assert.equal(seats.length,0);
    const direction=torso.clone().sub(renderer.camera.position).normalize(),blocker=new THREE.Mesh(new THREE.BoxGeometry(4,4,4),new THREE.MeshBasicMaterial());blocker.position.copy(renderer.camera.position).addScaledVector(direction,15);renderer.scene.add(blocker);renderer.scene.updateMatrixWorld();tap(torso);assert.equal(lines.length,1,'visible surface blocks body target');room.cancelMovement();renderer.scene.remove(blocker);blocker.geometry.dispose();blocker.material.dispose();
    room.setNpcsVisible(false);tap(torso);assert.equal(lines.length,1);room.cancelMovement();room.setNpcsVisible(true);dom.step();const fresh=room.getNpcs().find(n=>n.id===npc.id);room.setSelf({id:'me',pose:{x:fresh.x,z:fresh.z,zoneId:'plaza'},teleport:true});dom.step();tap(new THREE.Vector3(fresh.x,1.1,fresh.z));assert.equal(lines.length,1,'overlapped yielding NPC is not a ghost target');room.cancelMovement();
    room.setZone('study');dom.step();tap(torso);assert.equal(lines.length,1);room.dispose();
  }finally{dom.restore();}
});


test('NPCs have no floating names and keep moving during chat without moving the author',async()=>{
  const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer();
  try {
    const pending=createCafeScene({mount,zoneId:'plaza',regionId:'pangyo-west',rendererFactory:()=>renderer});dom.step();const room=await pending;
    room.setSelf({id:'me',name:'내 이름',pose:{x:0,z:17,zoneId:'plaza'}});
    room.setParticipants([{id:'peer',name:'친구 이름',pose:{x:2,z:17,zoneId:'plaza'}}]);
    dom.step(10);const host=mount.children.find(e=>e.className==='cafe-scene-labels');
    const labels=()=>host.children.filter(e=>e.className==='cafe-avatar-label'&&e.style.display!=='none');
    assert(labels().some(e=>e.textContent.includes('내 이름')));
    assert(labels().every(e=>!e.textContent.includes('NPC')));
    room.setSpeechBubbles([{presenceId:'me',id:'real-message',text:'대화는 그대로',expiresAt:performance.now()+10000}]);
    dom.step(8);assert.equal(room.getState().stats.speechBubbles,1);
    const before=new Map(room.getNpcs().filter(p=>p.role==='staff').map(p=>[p.id,{...p,travel:0}])),self={...room.getState().self};
    dom.document.activeElement={tagName:'TEXTAREA'};dom.window.dispatchEvent(event('keydown',{key:'w'}));
    for(let i=0;i<600;i++){dom.step();for(const p of room.getNpcs().filter(p=>p.role==='staff')){const b=before.get(p.id);b.travel+=Math.hypot(p.x-b.x,p.z-b.z);b.x=p.x;b.z=p.z;}}
    assert.equal(room.getState().self.x,self.x);assert.equal(room.getState().self.z,self.z);
    assert.equal(before.size,4);assert([...before.values()].every(p=>p.travel>2),'every staff patrols while chat is focused');
    assert(labels().every(e=>!e.textContent.includes('NPC')));
    room.setRegion('pangyo-east');dom.step(8);assert(labels().every(e=>!e.textContent.includes('NPC')));room.dispose();
  } finally { dom.restore(); }
});


test('plaza starts and resets closer without changing the study camera or navigation',async()=>{
 const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer();
 try {
  const pending=createCafeScene({mount,zoneId:'plaza',rendererFactory:()=>renderer});dom.step();const room=await pending;
  const target=new THREE.Vector3(0,.7,-.7);assert(Math.abs(renderer.camera.position.distanceTo(target)-60)<1e-6);
  room.canvas.dispatchEvent(event('wheel',{deltaY:-100}));dom.step();assert(renderer.camera.position.distanceTo(target)<60);
  room.resetView();dom.step();assert(Math.abs(renderer.camera.position.distanceTo(target)-60)<1e-6);
  room.setZone('study');dom.step();assert(Math.abs(renderer.camera.position.distanceTo(target)-30)<1e-6);
  room.setZone('plaza');dom.step();assert(Math.abs(renderer.camera.position.distanceTo(target)-60)<1e-6);room.dispose();
 } finally {dom.restore();}
});

test('physical Space key and legacy Spacebar jump only on unhandled canvas input',async()=>{
 const dom=installDom(),mount=new FakeElement(),renderer=new FakeRenderer(),moves=[];
 try {
  const pending=createCafeScene({mount,zoneId:'plaza',rendererFactory:()=>renderer,onMove:p=>moves.push(p)});dom.step();const room=await pending;room.setSelf({id:'me',pose:{x:0,z:17,zoneId:'plaza'}});room.canvas.focus();
  const prevented=event('keydown',{key:' ',code:'Space'});prevented.preventDefault();dom.window.dispatchEvent(prevented);assert.equal(room.getState().self.action,'idle');
  for(const key of [{key:'Unidentified',code:'Space'},{key:'Spacebar'}]){room.revertPose({x:0,z:17,action:'idle'});const e=event('keydown',key);dom.window.dispatchEvent(e);assert(e.defaultPrevented);assert.equal(room.getState().self.action,'jump');assert.equal(moves.at(-1).action,'jump');dom.step(300);}
  dom.document.activeElement={tagName:'TEXTAREA'};const input=event('keydown',{key:' ',code:'Space'});dom.window.dispatchEvent(input);assert.equal(input.defaultPrevented,false);assert.equal(room.getState().self.action,'idle');room.dispose();
 } finally {dom.restore();}
});

test('first self is centered and enlarged, repeated identity updates preserve view, overview and transitions remain available',async()=>{
 const dom=installDom(),renderer=new FakeRenderer();let room;
 try {
  const pending=createCafeScene({mount:new FakeElement(),zoneId:'plaza',rendererFactory:()=>renderer});dom.step();room=await pending;
  room.setSelf({id:'me',pose:{x:0,z:17,zoneId:'plaza'}});dom.step();
  const focus=()=>new THREE.Vector3(room.getState().self.x,.7,room.getState().self.z);
  assert(Math.abs(renderer.camera.position.distanceTo(focus())-24)<1e-6);
  assert(focus().project(renderer.camera).length()<1.01);const projected=focus().project(renderer.camera);assert(Math.abs(projected.x)<1e-6&&Math.abs(projected.y)<1e-6);
  const height=()=>Math.abs(new THREE.Vector3(0,2,17).project(renderer.camera).y-new THREE.Vector3(0,0,17).project(renderer.camera).y);
  const closeHeight=height();room.resetView();dom.step(180);const overviewHeight=height();assert(closeHeight>overviewHeight*2);
  const overview=renderer.camera.position.clone();room.setSelf({id:'me',name:'Updated identity'});dom.step(10);assert(renderer.camera.position.distanceTo(overview)<1e-7);room.setSelf({id:'authenticated-lease',pose:{x:0,z:17,zoneId:'plaza'}});dom.step(10);assert(renderer.camera.position.distanceTo(overview)<1e-7,'late authenticated identity preserves deliberate overview');
  room.recenter();dom.step(180);const close=renderer.camera.position.clone();room.setRegion('pangyo-west');dom.step();assert(renderer.camera.position.distanceTo(close)<1e-7);
  room.setZone('study');dom.step();assert(Math.abs(renderer.camera.position.distanceTo(focus())-20)<1e-6);room.resetView();dom.step(180);assert(Math.abs(renderer.camera.position.distanceTo(new THREE.Vector3(0,.7,-.7))-30)<1e-6);
  room.setZone('plaza');dom.step();assert(Math.abs(renderer.camera.position.distanceTo(focus())-24)<1e-6);
 }finally{room?.dispose();dom.restore();}
});
