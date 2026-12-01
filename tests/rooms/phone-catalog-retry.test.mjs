import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {POCKET_KEY,PocketStore} from '../../public/city/pocket-store.js';
import {matchCafe} from '../../public/city/cafe-utils.js';
const city=new URL('../../public/city/',import.meta.url),read=file=>readFileSync(new URL(file,city),'utf8');
const guideSource=read('places.js').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const phone=read('phone.js'),app=read('app.js');
const cafe={key:'exact-cafe',name:'테스트 블루보틀',area:'동판교',brand:'블루보틀',position:[1,2,3],target:[4,5,6],image:{kind:'generic',src:'fixture.svg'}};
for(const mode of ['return while focused','another tab','account changed','renderer unavailable','from inbox','repeat failure','genuinely empty']){
 test('explicit catalogue retry after 503: '+mode,async()=>{
  const nodes=new Map(),calls=[],listeners=new Map(),events=[],visible=new Set(),views={};
  let focus=null,readbacks=0,writes=0,phoneShows=0,needsRender=false;
  const make=()=>{const classes=new Set();return {children:[],dataset:{},style:{},textContent:'',value:'',hidden:false,
   classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),toggle:(x,v)=>v?classes.add(x):classes.delete(x),contains:x=>classes.has(x)},
   setAttribute(){},removeAttribute(){},addEventListener(){},focus(){focus=this;},append(...x){this.children.push(...x);},
   getClientRects(){return this.hidden?[]:[{}];},closest(){return null;},
  };};
  const $=key=>{if(!nodes.has(key))nodes.set(key,make());return nodes.get(key);};
  const existing=JSON.stringify({version:1,saved:[cafe.key],plans:[]});let persisted=existing;
  const storage={
   getItem(key){assert.equal(key,POCKET_KEY);readbacks++;return persisted;},
   setItem(_key,value){writes++;persisted=value;},
   removeItem(){writes++;persisted=null;},
  };
  const document={body:make(),querySelector:$,createElement:make,get activeElement(){return focus;}};
  const context=vm.createContext({document,views,ready:mode!=='renderer unavailable',graphicsLost:false,window:{},get needsRender(){return needsRender;},set needsRender(v){needsRender=v;},
   matchCafe,photoCropStyle:()=>null,kakaoDestination:()=>null,safeURL:()=>null,AbortSignal,Event:class{constructor(type){this.type=type;}},
   addEventListener(type,cb){const list=listeners.get(type)||[];list.push(cb);listeners.set(type,list);},
   dispatchEvent(event){events.push(event.type);for(const cb of listeners.get(event.type)||[])cb(event);},
   fetch(url,init){return new Promise(resolve=>calls.push({url,init,resolve}));},
   cafePresence:{updatePublicCafeNames(){}},console:{error(){}},PocketStore,POCKET_KEY,localStorage:storage,renderSaved(){phoneShows++;},
  });
  vm.runInContext(guideSource+'\nlet store=null;globalThis.guide=placeGuide;',context);
  const guide=context.guide;guide.onShown=()=>{throw Error('retry must not open a cafe');};
  const phoneLoad=phone.slice(phone.indexOf('function initializeCatalogStore('),phone.indexOf("addEventListener('pangyo-fallback-open'"));
  const appLoad=app.slice(app.indexOf('function setupCuratedPlaces('),app.indexOf('function setupLabels('));
  vm.runInContext(appLoad,context);vm.runInContext(phoneLoad,context);
  const initial=guide.load();assert.equal(calls.length,1);
  calls[0].resolve({ok:false,status:503});await initial;await Promise.resolve();
  assert.equal(guide.catalogState,'failed');assert.equal(readbacks,0);assert.equal(writes,0);assert.equal(persisted,existing);assert.equal($('#clearPocket').disabled,true);
  const control=$('#retryCafeCatalog');assert.equal(control.hidden,false);control.focus();
  $('#placeSearch').value='블루보틀';$('#cafeArea').value='동판교';
  if(mode==='from inbox'){guide.setTab('city');$('#cityTab').focus();}
  const retry=mode==='from inbox'?guide.retryCatalog({fromInbox:true}):control.onclick();
  const duplicate=mode==='from inbox'?guide.retryCatalog({fromInbox:true}):control.onclick();
  assert.equal(calls.length,2,'clicking twice during the retry cannot start another read');
  if(mode==='another tab'){guide.setTab('city');$('#cityTab').focus();}
  if(mode==='account changed'){
   context.dispatchEvent(new context.Event('pangyo-account-changed'));
   $('#loginAction').focus();
  }
  calls[1].resolve(mode==='repeat failure'?{ok:false,status:503}:{ok:true,status:200,json:async()=>({cafes:mode==='genuinely empty'?[]:[cafe]})});
  await retry;await duplicate;
  assert.deepEqual(calls.map(c=>c.url),['cafes/cafes.json','cafes/cafes.json']);
  assert.ok(calls.every(c=>c.init.method===undefined||c.init.method==='GET'));
  assert.deepEqual(calls.map(c=>c.init.cache),[undefined,'reload']);
  assert.equal(guide.selected,null);assert.equal(writes,0);assert.equal(persisted,existing);
  assert.equal($('#cafeArea').value,'동판교');
  if(mode==='repeat failure'){
   assert.equal(guide.catalogState,'failed');assert.equal(control.hidden,false);assert.equal(phoneShows,0);assert.equal(readbacks,0);
   assert.equal(focus,control);assert.deepEqual(Object.keys(views),[]);
  }else{
   assert.equal(guide.catalogState,'ready');assert.equal(control.hidden,true);assert.equal(readbacks,1);
   assert.deepEqual(Array.from(vm.runInContext('store.value.saved',context)),mode==='genuinely empty'?[]:[cafe.key]);assert.equal($('#clearPocket').disabled,false);
   assert.equal(events.filter(e=>e==='pangyo-cafe-catalog-recovered').length,1);
   assert.equal(views['sample-'+cafe.key]?.cafeKey,mode==='genuinely empty'?undefined:cafe.key);assert.equal(needsRender,mode!=='renderer unavailable');
   assert.equal($('#placeSearch').value,'블루보틀');assert.deepEqual([...guide.visibleKeys],mode==='genuinely empty'?[]:[cafe.key]);
   assert.equal(focus,mode==='another tab'||mode==='from inbox'?$('#cityTab'):mode==='account changed'?$('#loginAction'):$('#placeSearch'));
   assert.equal(phoneShows,1);
  }
 });
}
