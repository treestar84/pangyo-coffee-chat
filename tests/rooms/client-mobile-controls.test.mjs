import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// These are controller/DOM contract tests with a mock scene, not GPU or device QA.
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../../public/city/interior/room.css',import.meta.url),'utf8');
const cut=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const classes=()=>{const values=new Set();return {add:(...names)=>names.forEach(n=>values.add(n)),remove:(...names)=>names.forEach(n=>values.delete(n)),contains:n=>values.has(n),toggle(n,force){const on=force??!values.has(n);if(on)values.add(n);else values.delete(n);return on;}};};
function setup(){
 const nodes=new Map(),calls=[],events=new Map(),windowEvents=new Map();let dialog=null;
 class Element{
  constructor(id){this.id=id;this.hidden=true;this.disabled=false;this.textContent='';this.style={setProperty(k,v){this[k]=v;}};this.classList=classes();this.attrs={};this.events=new Map();this.value='';this.capture=null;}
  addEventListener(name,handler){if(!this.events.has(name))this.events.set(name,[]);this.events.get(name).push(handler);}
  fire(name,event={}){for(const handler of this.events.get(name)||[])handler(event);}
  setAttribute(k,v){this.attrs[k]=v;}focus(){context.document.activeElement=this;calls.push(['focus',this.id]);}blur(){context.document.activeElement=null;this.fire('blur');}
  getBoundingClientRect(){return {left:12,top:450,width:108,height:108};}
  setPointerCapture(id){this.capture=id;}hasPointerCapture(id){return id===this.capture;}releasePointerCapture(){this.capture=null;}
  replaceChildren(){this.empty=true;}
 }
 const $=id=>{if(id==='dialog[open]')return dialog;if(!nodes.has(id))nodes.set(id,new Element(id));return nodes.get(id);};
 const media={matches:true,addEventListener(name,fn){this[name]=fn;}};
 const scene={canvas:$('#sceneCanvas'),setMoveInput(v){calls.push(['move',v]);},cancelMovement(){calls.push(['cancel']);},resize(){calls.push(['resize']);}};
 const context={nickname:'춤추는 감자대장',autoJoin:{pause(){},hold(){},observe(){}},$, $$:()=>[$('#east'),$('#west'),$('#map')],scene,sceneFailed:false,sceneStarting:false,zoneBusy:false,network:{state:'guest',pendingTransition:null},chatOpen:false,gestureOpen:false,composing:false,innerHeight:844,
  document:{hidden:false,activeElement:null,body:{classList:classes()},documentElement:$('#root'),addEventListener(name,fn){if(!events.has(name))events.set(name,[]);events.get(name).push(fn);}},
  window:{matchMedia:()=>media,visualViewport:{height:844,offsetTop:0},addEventListener(name,fn){if(!windowEvents.has(name))windowEvents.set(name,[]);windowEvents.get(name).push(fn);}},
  setGestureTray(){},toggleChat(open){context.chatOpen=open;calls.push(['chat',open]);}
 };
 const fire=(map,name,event={})=>(map.get(name)||[]).forEach(fn=>fn(event));
 vm.createContext(context);vm.runInContext(cut('function updateKeyboardViewport()','window.visualViewport?.addEventListener')+cut('const mobileLayout=','function selectFromURL('),context);
 return {context,$,calls,media,scene,dialog:value=>dialog=value,fireDocument:(name,event)=>fire(events,name,event),fireWindow:(name,event)=>fire(windowEvents,name,event)};
}
const pointer=(id=1,x=66,y=504)=>({pointerId:id,button:0,clientX:x,clientY:y,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}});
const moves=calls=>calls.filter(c=>c[0]==='move').map(c=>c[1]);
const zero=v=>v.x===0&&v.z===0;

test('touch stick uses the existing object API, normalizes diagonals, and never joins',()=>{
 const {$,calls,context}=setup();context.network.join=()=>{throw Error('no autojoin');};
 const down=pointer(1,102,540);$('#moveStick').fire('pointerdown',down);const v=moves(calls).at(-1);
 assert.ok(Math.abs(Math.hypot(v.x,v.z)-1)<1e-10);assert.ok(v.x>0&&v.z>0);assert.equal(down.prevented,true);assert.equal(down.stopped,true);
 assert.ok(calls.findIndex(c=>c[0]==='focus'&&c[1]==='#sceneCanvas')<calls.findIndex(c=>c[0]==='move'));
 $('#moveStick').fire('pointermove',pointer(1,67,505));assert.ok(zero(moves(calls).at(-1)),'resting-thumb dead zone');
});
test('joystick plus a second canvas finger keeps walking; UI taps cancel it',()=>{
 const {$,calls,fireDocument}=setup();$('#moveStick').fire('pointerdown',pointer(1,102,504));
 const before=moves(calls).length;fireDocument('pointerdown',{target:{closest:selector=>selector.includes('#sceneMount')?{}:null}});
 assert.equal(moves(calls).length,before,'looking with another finger does not reset joystick');
 fireDocument('pointerdown',{target:{closest:()=>null}});assert.ok(zero(moves(calls).at(-1)));assert.equal($('#moveStick').capture,null);
});
test('unrelated pointer releases cannot stop the held joystick, own release/cancel/lost capture do',()=>{
 for(const name of ['pointerup','pointercancel','lostpointercapture']){const {$,calls}=setup();$('#moveStick').fire('pointerdown',pointer(3,102,504));const before=moves(calls).length;$('#moveStick').fire(name,pointer(4));assert.equal(moves(calls).length,before);$('#moveStick').fire(name,pointer(3));assert.ok(zero(moves(calls).at(-1)));assert.equal($('#moveThumb').style.transform,'translate(-50%,-50%)');}
});
test('capture failure or missing capture still stops on an outside own-pointer release',()=>{
 for(const capture of ['throws','missing'])for(const event of ['pointerup','pointercancel']){const {$,calls,fireWindow}=setup();$('#moveStick').setPointerCapture=capture==='throws'?()=>{throw Error('capture unavailable');}:undefined;assert.doesNotThrow(()=>$('#moveStick').fire('pointerdown',pointer(1,102,504)));const before=moves(calls).length;fireWindow(event,pointer(2));assert.equal(moves(calls).length,before);fireWindow(event,pointer(1));assert.ok(zero(moves(calls).at(-1)));}
});
test('a second joystick pointer cannot replace the active pointer or its origin',()=>{
 const {$,calls}=setup();$('#moveStick').fire('pointerdown',pointer(1,102,504));const before=moves(calls).length;$('#moveStick').fire('pointerdown',pointer(2,30,504));$('#moveStick').fire('pointermove',pointer(2,30,540));assert.equal(moves(calls).length,before);assert.equal($('#moveStick').capture,1);
});
test('blur, page exit, history navigation, region click and hidden state clear capture and input',()=>{
 for(const event of ['blur','pagehide','popstate']){const {$,calls,fireWindow}=setup();$('#moveStick').fire('pointerdown',pointer(1,102,504));fireWindow(event);assert.ok(zero(moves(calls).at(-1)));assert.equal($('#moveStick').capture,null);}
 const {$,calls,context,fireDocument}=setup();$('#moveStick').fire('pointerdown',pointer(1,102,504));$('#east').fire('click');assert.ok(zero(moves(calls).at(-1)));$('#moveStick').fire('pointerdown',pointer(2,102,504));context.document.hidden=true;fireDocument('visibilitychange');assert.ok(zero(moves(calls).at(-1)));
});
test('scene absence, renderer failure, transitions, dialogs and background never start movement',()=>{
 for(const state of ['absent','failed','starting','zone','transition','hidden','dialog']){const {context,$,calls,dialog}=setup();if(state==='absent')context.scene=null;if(state==='failed')context.sceneFailed=true;if(state==='starting')context.sceneStarting=true;if(state==='zone')context.zoneBusy=true;if(state==='transition')context.network.pendingTransition={};if(state==='hidden')context.document.hidden=true;if(state==='dialog')dialog({});$('#moveStick').fire('pointerdown',pointer(1,102,504));assert.equal(moves(calls).length,0,state);}
});
test('keyboard stick is scoped to its focused control, supports combinations and releases to zero',()=>{
 const {$,calls}=setup(),key=key=>({key,preventDefault(){},stopPropagation(){}});$('#moveStick').fire('keydown',key('ArrowUp'));$('#moveStick').fire('keydown',key('ArrowRight'));const v=moves(calls).at(-1);assert.ok(v.x>0&&v.z<0);$('#moveStick').fire('keyup',key('ArrowUp'));assert.equal(moves(calls).at(-1).z,0);$('#moveStick').fire('keyup',key('ArrowRight'));assert.ok(zero(moves(calls).at(-1)));const before=moves(calls).length;$('#moveStick').fire('keydown',key('a'));assert.equal(moves(calls).length,before);
});
test('mobile composer opens without autojoin, guest never focuses disabled input, and close preserves draft',()=>{
 const {$,context,calls}=setup();$('#chatInput').value='unsent draft';context.setMobileComposer(true,{focus:true});assert.equal(context.document.body.classList.contains('mobile-composer-open'),true);assert.notEqual(context.document.activeElement,$('#chatInput'));assert.ok(zero(moves(calls).at(-1)));context.setMobileComposer(false);assert.equal($('#chatInput').value,'unsent draft');assert.equal(context.document.activeElement,$('#mobileChatToggle'));
 context.network.state='live';context.setMobileComposer(true,{focus:true});assert.equal(context.document.activeElement,$('#chatInput'));
});
test('soft keyboard viewport tracks visible height and inset without persistent resize or scroll locks',()=>{
 const {$,context}=setup();context.document.activeElement=$('#chatInput');context.window.visualViewport={height:430,offsetTop:10};context.updateKeyboardViewport();assert.equal(context.document.body.classList.contains('composer-keyboard'),true);assert.equal($('#root').style['--keyboard-inset'],'404px');assert.equal($('#root').style['--visible-height'],'430px');context.document.activeElement=null;context.updateKeyboardViewport();assert.equal($('#root').style['--keyboard-inset'],'0px');assert.equal(context.document.body.classList.contains('composer-keyboard'),false);
});
function sceneSetup(create){
 const state=setup(),{context,$}=state;context.scene=null;context.selectedRegion={id:'pangyo-east'};context.currentZone='plaza';context.localPose={x:3,z:4,zoneId:'plaza',action:'idle'};context.avatar={color:'mint'};context.snapshot=null;
 Object.assign(context,{createCafeScene:create,sceneRegionId:()=>context.selectedRegion.id,regionCafes:()=>[],updateFallbackTheme(){},flattened:p=>({...p,...p.pose,name:p.label}),renderSpeech(){},toast(){},changeZone(){},stopMobileMovement(){}});
 vm.runInContext(cut('function fallback()','setInterval(()=>{network.checkLease()').replace("const {createCafeScene}=await import('./scene.js');",''),context);return state;
}
function mockScene(calls){return {setRegion:(...a)=>calls.push(['region',...a]),setZone:(...a)=>calls.push(['zone',...a]),setSelf:(...a)=>calls.push(['self',...a]),setParticipants:(...a)=>calls.push(['peers',...a]),recenter:()=>calls.push(['recenter']),pause:()=>calls.push(['pause']),dispose:()=>calls.push(['dispose'])};}
test('WebGL failure shows an honest error; the 2D plan requires a separate explicit click',async()=>{
 const {context,$}=sceneSetup(async()=>{throw Error('WebGL unavailable');});await context.initScene();assert.equal($('#graphicsUnavailable').hidden,false);assert.equal($('#fallbackRoom').hidden,true);assert.equal($('#roomLoading').hidden,true);assert.equal(context.document.body.classList.contains('scene-ready'),false);$('#showFallback').onclick();assert.equal($('#fallbackRoom').hidden,false);assert.equal($('#graphicsUnavailable').hidden,true);assert.equal(context.document.body.classList.contains('information-open'),true);
});
test('repeated retry clicks have one renderer attempt and only expose a completed frame',async()=>{
 let resolve,attempts=0;const calls=[],pending=new Promise(r=>resolve=r);const {context,$}=sceneSetup(()=>{attempts++;return pending;});
 const work=context.retryScene();context.retryScene();context.initScene();assert.equal(attempts,1);assert.equal($('#retryScene').disabled,true);assert.equal($('#roomLoading').hidden,false);assert.equal(context.document.body.classList.contains('scene-ready'),false);
 resolve(mockScene(calls));await work;assert.equal(context.document.body.classList.contains('scene-ready'),true);assert.equal($('#graphicsUnavailable').hidden,true);assert.equal($('#fallbackRoom').hidden,true);assert.equal($('#retryScene').disabled,false);assert.equal(calls.filter(c=>c[0]==='recenter').length,1);
});
test('joined retry restores server-confirmed identity, zone, action and matching peers without join/send',async()=>{
 const calls=[],{context,$}=sceneSetup(async()=>mockScene(calls));context.network.sessionId='self-session';context.network.join=()=>{throw Error('must not join');};context.network.send=()=>{throw Error('must not send');};context.currentZone='study';context.localPose={x:2,z:5,zoneId:'study',action:'dance'};context.snapshot={self:{id:'self-session',label:'나',avatar:{color:'coral'},pose:context.localPose},participants:[{id:'self-session',own:true,pose:{zoneId:'study'}},{id:'same',pose:{zoneId:'study'}},{id:'outside',pose:{zoneId:'plaza'}}]};$('#chatInput').value='보관한 입력';await context.retryScene();const self=calls.find(c=>c[0]==='self')[1];assert.equal(self.id,'self-session');assert.equal(self.zoneId,'study');assert.equal(self.action,'dance');assert.equal(self.avatar.color,'coral');assert.deepEqual(calls.find(c=>c[0]==='peers')[1].map(p=>p.id),['same']);assert.equal($('#chatInput').value,'보관한 입력');
});
test('late obsolete initialization disposes its renderer and cannot expose it',async()=>{
 let resolve,options;const calls=[],{context}=sceneSetup(o=>{options=o;return new Promise(r=>resolve=r);});const work=context.initScene();vm.runInContext('sceneLoadGeneration++',context);options.onError();assert.equal(context.sceneFailed,false);resolve(mockScene(calls));await work;assert.equal(context.scene,null);assert.equal(context.document.body.classList.contains('scene-ready'),false);assert.equal(calls.filter(c=>c[0]==='dispose').length,1);
});
test('runtime context loss removes the canvas and success state without auto-opening information',async()=>{
 let options;const calls=[],{context,$}=sceneSetup(async o=>{options=o;return mockScene(calls);});await context.initScene();options.onError();assert.equal(context.scene,null);assert.equal($('#sceneMount').empty,true);assert.equal($('#fallbackRoom').hidden,true);assert.equal($('#graphicsUnavailable').hidden,false);assert.equal(context.document.body.classList.contains('scene-ready'),false);
});
test('actual HTML and final CSS keep viewport full-bleed and controls accessible without hiding consent',()=>{
 for(const id of ['moveStick','mobileChatToggle','closeComposer','mobileHistoryToggle','retryScene','showFallback','backTo3D'])assert.ok(html.includes(`id="${id}"`),id);
 assert.match(html,/이동 스틱\. 끌거나 방향키를 사용하세요/);assert.match(html,/2D 안내는 3D 광장 체험이 아니에요/);assert.match(html,/같은 지역의 현재·이후 로그인 참여자가 볼 수 있어요/);
 const mobile=css.slice(css.indexOf('/* Thumb controls'));assert.match(mobile,/#roomStage,#sceneMount,\.gpu-fallback #roomStage\{position:fixed;inset:0;width:100%;height:100%/);assert.match(mobile,/\.chat-dock,\.chat-open \.chat-dock\{display:none/);assert.match(mobile,/\.mobile-composer-open \.chat-dock\{display:block/);assert.match(mobile,/env\(safe-area-inset-left\)/);assert.match(mobile,/env\(safe-area-inset-right\)/);assert.match(mobile,/font-size:16px/);
 assert.doesNotMatch(cut('function fallback()','let sceneLoadGeneration'),/fallbackRoom'\)\.hidden=false/);
});

test('the opened 2D guide starts below the full live participation notice in each viewport',()=>{
 const source=css.replace(/\/\*[\s\S]*?\*\//g,'');
 // Narrow source-based cascade for exact affected rules, not a renderer.
 const rules=[];function walk(text,media=[]){let from=0;while(from<text.length){const open=text.indexOf('{',from);if(open<0)break;let end=open+1,depth=1;while(depth&&end<text.length){if(text[end]==='{')depth++;if(text[end]==='}')depth--;end++;}const head=text.slice(from,open).trim(),body=text.slice(open+1,end-1);if(head.startsWith('@media'))walk(body,[...media,head.slice(6)]);else if(!head.startsWith('@'))rules.push({head,body,media});from=end;}}walk(source);
 const matches=(media,w,h)=>media.split(',').some(branch=>Array.from(branch.matchAll(/\((max|min)-(width|height):\s*(\d+)px\)/g)).every(([,limit,axis,n])=>limit==='max'?(axis==='width'?w:h)<=Number(n):(axis==='width'?w:h)>=Number(n))&&!/prefers-|pointer:coarse/.test(branch));
 const read=(selector,w,h)=>Object.assign({},...rules.filter(rule=>rule.head.split(',').map(x=>x.trim()).includes(selector)&&rule.media.every(query=>matches(query,w,h))).map(({body})=>Object.fromEntries(body.split(';').map(v=>v.trim()).filter(v=>v.includes(':')).map(v=>[v.slice(0,v.indexOf(':')).trim(),v.slice(v.indexOf(':')+1).trim()]))));
 function position(raw,vars,inset){let value=raw.replace(/env\(safe-area-inset-top\)/g,inset+'px');for(let i=0;i<12&&value.includes('var(');i++)value=value.replace(/var\((--[\w-]+)(?:,\s*([^()]+))?\)/g,(_m,key,fallback)=>vars[key]??fallback);value=value.replace(/env\(safe-area-inset-top\)/g,inset+'px').replace(/calc|\(|\)|\s/g,'');assert.match(value,/^-?\d+px(?:[+-]\d+px)*$/);return [...value.matchAll(/[+-]?\d+(?=px)/g)].reduce((sum,m)=>sum+Number(m[0]),0);}
 const stage='.gpu-fallback.information-open #roomStage';
 assert.match(source,/\.gpu-fallback #roomStage\{inset:0;overflow:auto/);
 assert.match(html,/<section id="fallbackRoom"[^>]*hidden[^>]*>[\s\S]*?id="backTo3D"/);
 const observation=cut("if(typeof ResizeObserver!=='undefined')new ResizeObserver", 'function updateKeyboardViewport');
 assert.match(observation,/--participation-height[^;]+#participationNotice'\)\.offsetHeight/);
 const conflicts=[];
 for(const [width,height] of [[320,740],[390,844],[844,390],[1280,800]]){
  const notice=read('.participation-notice',width,height), layout=read(stage,width,height), button=read('.participation-notice .person-action',width,height), vars=read(':root',width,height);
  const padding=Number(notice.padding.match(/^\d+/)[0]), stroke=Number(notice.border.match(/^\d+/)[0]);
  const minNotice=2*(padding+stroke)+parseInt(button['min-height'],10);
  const paddingTop=layout['padding-top']||layout.padding.replace(/\s+\d+px\s+\d+px$/,'');
  for(const [measured,inset] of [[0,0],[minNotice,0],[minNotice+24,24],[minNotice+60,24]]){
   if(measured)vars['--participation-height']=measured+'px';
   const top=position(notice.top,vars,inset), contents=position(paddingTop,vars,inset), bottom=top+(measured||minNotice);
   if(contents<bottom+8)conflicts.push(`${width}×${height} (inset ${inset}px): guide starts at ${contents}px while notice reaches ${bottom}px`);
  }
 }
 assert.deepEqual(conflicts,[]);
});
