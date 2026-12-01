import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {rememberPublicView,readPublicView,PUBLIC_VIEWS} from '../../public/city/world-navigation.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
test('map restoration stores only fixed public viewpoints, never GPS or arbitrary content',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 for(const name of PUBLIC_VIEWS){rememberPublicView(name,storage);assert.equal(readPublicView(storage),name);}
 for(const value of ['current-location','sample-cafe','[127.1,37.4]',{lat:37}]){rememberPublicView(value,storage);assert.equal(readPublicView(storage),'overview');}
 storage.getItem=()=>'{"x":127}';assert.equal(readPublicView(storage),'overview');
 assert.equal(readPublicView({getItem(){throw Error();}}),'overview');
});
test('both pages expose same-origin single-click destinations without join action',()=>{
 for(const file of ['index.html','interior/index.html']){const html=fs.readFileSync(new URL('../../public/city/'+file,import.meta.url),'utf8');const nav=html.match(/<nav class="world-switch"[^>]*>(.*?)<\/nav>/s)?.[1];assert.ok(nav);const suffix=file==='index.html'?'&amp;entry=map':'';for(const url of ['/city/','/city/interior/?region=pangyo-east'+suffix,'/city/interior/?region=pangyo-west'+suffix])assert.ok(nav.includes('href="'+url+'"'));assert.doesNotMatch(nav,/join|https:\/\//);}
});
test('map exit fences UI work, clears drafts and suspends the old room immediately',()=>{
 const calls=[],nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{hidden:false,textContent:'old',value:'old'});return nodes.get(id);};
 const context={document:{hidden:false},$:id=>id==='dialog[open]'?null:$(id), $$:()=>[{close(){calls.push('close');}}],selectionGeneration:3,zoneRequest:2,walkRequest:1,zoneBusy:true,sendBusy:true,rememberDraft(){calls.push('remember');},cancelLegacyDeletion(){calls.push('cancel-delete');},stopFallbackEmote(){},setGestureTray(){},scene:{cancelZoneChange(){},resume(){calls.push('resume');},pause(){calls.push('pause');}},network:{leave(){calls.push('leave');},suspend(){calls.push('suspend');}},drafts:new Map([['east','private']]),draftUncertain:new Set(['east']),stopSound(){}};
 context.autoJoin??={leave(){},observe(){},select(){},hold(){},pause(){}};vm.createContext(context);vm.runInContext(slice('function resetNavigationUI()',"$('#backToCity').href"),context);context.leaveForMap();
 assert.equal(context.selectionGeneration,4);assert.equal(context.zoneRequest,3);assert.equal(context.walkRequest,2);assert.equal(context.sendBusy,false);assert.equal(context.zoneBusy,false);assert.ok(calls.includes('resume'),'cancelled transition does not leave the new region paused');assert.equal(context.drafts.size,0);assert.equal(context.draftUncertain.size,0);assert.equal($('#chatInput').value,'');assert.ok(calls.indexOf('leave')<calls.indexOf('pause'));assert.equal($('#retryTransition').hidden,true);
});
test('ordinary links keep modified clicks native and browser history never autojoins',()=>{
 const context={};context.autoJoin??={leave(){},observe(){},select(){},hold(){},pause(){}};vm.createContext(context);vm.runInContext(slice('function ordinaryNavigation(','function resetNavigationUI('),context);
 assert.equal(context.ordinaryNavigation({button:0}),true);for(const key of ['metaKey','ctrlKey','altKey','shiftKey'])assert.equal(context.ordinaryNavigation({button:0,[key]:true}),false);assert.equal(context.ordinaryNavigation({button:1}),false);
 const lifecycle=slice("window.addEventListener('pagehide'","document.addEventListener('focusin'");assert.match(lifecycle,/pagehide',leaveForMap/);assert.match(lifecycle,/pageshow/);assert.match(lifecycle,/popstate.*resetNavigationUI/s);assert.doesNotMatch(lifecycle,/\.join\(/);
});

test('blocked sessionStorage getter cannot fail map initialization',()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,get(){throw new Error('blocked');}});
 try{assert.equal(readPublicView(),'overview');assert.doesNotThrow(()=>rememberPublicView('station'));}finally{if(descriptor)Object.defineProperty(globalThis,'sessionStorage',descriptor);else delete globalThis.sessionStorage;}
});
test('map clears GPS camera before BFCache even when clearing marker resets active name',()=>{
 const app=fs.readFileSync(new URL('../../public/city/app.js',import.meta.url),'utf8');
 const code=app.slice(app.indexOf('function prepareWorldNavigation()'),app.indexOf('for(const link of document.querySelectorAll'));
 const calls=[],context={active:'current-location',ready:true,rememberPublicView:id=>calls.push(id),currentLocation:{cancel(){context.active='';}},goView:id=>calls.push(id),keys:new Set(['w']),drag:{},tween:{},controls:{autoRotate:true}};
 context.autoJoin??={leave(){},observe(){},select(){},hold(){},pause(){}};vm.createContext(context);vm.runInContext(code,context);context.prepareWorldNavigation();assert.deepEqual(calls,['current-location','overview']);assert.equal(context.keys.size,0);assert.equal(context.controls.autoRotate,false);
});

test('BFCache always restores whitelisted viewpoint even if earlier GPS clear erased active name',()=>{
 const app=fs.readFileSync(new URL('../../public/city/app.js',import.meta.url),'utf8');const callbacks={},calls=[];
 const context={addEventListener:(name,fn)=>callbacks[name]=fn,ready:true,active:'',keys:new Set(['w']),drag:{},needsRender:false,readPublicView:()=> 'overview',goView:(...args)=>calls.push(args)};
 context.autoJoin??={leave(){},observe(){},select(){},hold(){},pause(){}};vm.createContext(context);vm.runInContext(app.slice(app.lastIndexOf("addEventListener('pageshow'"),app.indexOf("async function init(")),context);callbacks.pageshow({persisted:true});assert.equal(calls[0][0],'overview');assert.equal(context.keys.size,0);
});

test('current map click avoids reload while modifier and new-tab clicks remain native',()=>{
 const app=fs.readFileSync(new URL('../../public/city/app.js',import.meta.url),'utf8'),handlers=new Map();
 const links=['map','pangyo-east','pangyo-west'].map(world=>({dataset:{world},addEventListener:(_,handler)=>handlers.set(world,handler)}));
 let prepares=0;const context={document:{querySelectorAll:()=>links},prepareWorldNavigation:()=>prepares++};context.autoJoin??={leave(){},observe(){},select(){},hold(){},pause(){}};vm.createContext(context);
 vm.runInContext(app.slice(app.indexOf("for(const link of document.querySelectorAll('.world-switch a'))"),app.indexOf("addEventListener('pagehide',prepareWorldNavigation)")),context);
 let prevented=0;handlers.get('map')({button:0,preventDefault:()=>prevented++});assert.equal(prevented,1);assert.equal(prepares,0);
 for(const flag of ['metaKey','ctrlKey','shiftKey','altKey'])handlers.get('map')({button:0,[flag]:true,preventDefault:()=>prevented++});handlers.get('map')({button:1,preventDefault:()=>prevented++});assert.equal(prevented,1);
 handlers.get('pangyo-east')({button:0,preventDefault:()=>prevented++});assert.equal(prepares,1);assert.equal(prevented,1);
});
