import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {matchCafe} from '../../public/city/cafe-utils.js';
const source=fs.readFileSync(process.env.PANGYO_PHONE_SOURCE??new URL('../../public/city/phone.js',import.meta.url),'utf8');
const cafe={key:'fixture-cafe',name:'가상 테스트 카페',brand:'',image:{kind:'generic'}};
function setup(homeButtons=[]){
 const calls=[],nodes=new Map(),handlers={},globalHandlers={},placeGuide={records:[cafe],isOpen:false,nodes:new Map()};
 const make=()=>{const attrs={},classes=new Set(),events={};return{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle:(x,on)=>on?classes.add(x):classes.delete(x)},attrs,hidden:false,isConnected:true,getClientRects(){return this.hidden?[]:[{}];},setAttribute:(k,v)=>attrs[k]=v,focus(options){this.focusOptions=options;ui.document.activeElement=this;},addEventListener(name,fn){events[name]=fn;},emit(name,event){events[name]?.(event);},setPointerCapture(){},append(){},after(){},previousElementSibling:null};};
 const $=sel=>{if(!nodes.has(sel))nodes.set(sel,make());return nodes.get(sel);};
 const viewport={scrollTop:0},cafeUI={hide:()=>calls.push('presence:hide'),showInbox:()=>{calls.push('presence:read-inbox');return ui.inboxRead?.();},showCafe:(p,options)=>{ui.cafeDetailOptions=options;calls.push(['presence:read-cafe',p.key]);}};
 Object.assign(placeGuide,{open(key,trigger){const p=this.records.find(c=>c.key===key);if(p){this.selected=p;this.trigger=trigger;this.isOpen=true;$('#detailName').textContent=p.name;this.onShown(p);this.focusDetail();}},close(){this.isOpen=false;this.onClosed?.();},setTab(){}});
 const phone=make();phone.querySelectorAll=(selector)=>selector==='[data-pocket]'?homeButtons:[];phone.addEventListener=(name,cb)=>handlers[name]=cb;
 const ui={getComputedStyle:node=>({visibility:node.styleVisibility??'visible'}),placeGuide,phone,$,el:make,icon:()=>'',viewport,detail:make(),places:make(),saveActions:make(),logoCredit:make(),photoCredits:make(),planForm:make(),dock:make(),document:{body:make(),querySelector:()=>null,addEventListener:(type,cb)=>globalHandlers['document:'+type]=cb},Event:class{},dispatchEvent(){},addEventListener:(type,fn)=>{globalHandlers[type]=fn;},createSharedPlans:()=>({hide(){},show(){}}),createCafePresence:opts=>{ui.presenceActions=opts;return cafeUI;},renderSaved(){},openCafeProfile(){}};
 vm.createContext(ui);vm.runInContext(source.slice(source.indexOf("let current='home'"),source.indexOf('function attempt(')),ui);
 const key=(name,properties={})=>handlers.keydown({key:name,preventDefault(){},stopPropagation(){},...properties});
 return {ui,$,calls,key,placeGuide,viewport,globalHandlers};
}
for(const action of ['back button','Escape']){
 test('a cafe opened from a proposal returns to the proposal inbox by '+action,()=>{
  const h=setup();h.ui.navigate('proposals');h.ui.presenceActions.onCafe(cafe.key);
  assert.equal(h.$('#phoneTitle').textContent,'카페 정보');
  const label=h.$('#phoneBack').attrs['aria-label'];
  if(action==='Escape')h.key('Escape');else h.$('#phoneBack').onclick();
  assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
  assert.equal(label,'커피챗 제안함으로 돌아가기');
  assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,2);
  assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
  assert.equal(h.placeGuide.isOpen,false);
 });
}
test('ordinary directory return and explicit navigation do not inherit an inbox destination',()=>{
 const h=setup();h.ui.navigate('proposals');h.ui.presenceActions.onCafe(cafe.key);h.ui.navigate('cafes');h.placeGuide.open(cafe.key);
 h.$('#phoneBack').onclick();
 assert.equal(h.$('#phoneTitle').textContent,'카페');
 assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,1);
 assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
});


test('the three-column phone home puts a native inbox beside the café shortcut without an extra tap',()=>{
 const template=source.slice(source.indexOf('<div class="phone-app-grid"'),source.indexOf('<button class="phone-plan-widget"'));
 const visibleButtons=[...template.matchAll(/<button\b([^>]*)>/g)].map(([,attributes])=>({
  id:attributes.match(/\bid="([^"]+)"/)?.[1],
  label:attributes.match(/\baria-label="([^"]+)"/)?.[1],
  dataset:{pocket:attributes.match(/\bdata-pocket="([^"]+)"/)?.[1]},
 }));
 assert.deepEqual(visibleButtons.slice(0,3).map(b=>b.dataset.pocket),['cafes','proposals','saved']);
 const inbox=visibleButtons[1];assert.equal(inbox.id,'homeProposals');assert.equal(inbox.label,'커피챗 제안함');
 assert.equal(visibleButtons.filter(b=>b.dataset.pocket==='proposals').length,1);
 assert.match(fs.readFileSync(new URL('../../public/city/phone.css',import.meta.url),'utf8'),/\.phone-app-grid\{[^}]*grid-template-columns:repeat\(3,1fr\)/);
 const h=setup([inbox]);inbox.onclick();
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
 assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,1);
 assert.ok(!h.calls.some(x=>Array.isArray(x)&&x[0]==='presence:read-cafe'));
});


test('returning from a cafe picked in results restores its visible originating row and scroll',()=>{
 for(const action of ['back button','Escape']){
  const h=setup(),row=h.$('#cafeFixtureRow');h.ui.navigate('cafes');
  h.placeGuide.nodes.set(cafe.key,row);h.viewport.scrollTop=480;row.focus();
  h.placeGuide.open(cafe.key,row);assert.equal(h.viewport.scrollTop,0);
  assert.equal(h.ui.document.activeElement,h.$('#detailName'));
  if(action==='Escape')h.key('Escape');else h.$('#phoneBack').onclick();
  assert.equal(h.viewport.scrollTop,480);assert.equal(h.ui.document.activeElement,row);assert.equal(row.focusOptions.preventScroll,true);
  assert.equal(h.$('#phoneTitle').textContent,'카페');
  assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe').length,1);
 }
});

test('back does not focus a filtered cafe row or a map-pin opener outside the phone',()=>{
 for(const origin of ['filtered','map','CSS-hidden']){
  const h=setup(),row=h.$('#cafeFixtureRow'),mapPin=h.$('#outsideMapPin');
  h.ui.navigate('cafes');h.placeGuide.nodes.set(cafe.key,row);
  h.placeGuide.open(cafe.key,origin==='map'?mapPin:row);
  if(origin==='filtered')row.hidden=true;
  if(origin==='CSS-hidden')row.styleVisibility='hidden';
  h.$('#phoneBack').onclick();
  assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
 }
});

test('explicit home café search starts across the catalog, while ordinary café browsing preserves filters',()=>{
 const h=setup();
 const guideSource=fs.readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8');
 const specific=guideSource.slice(guideSource.indexOf(' setTab(tab'),guideSource.indexOf(' openCluster('));
 const visibleKeys=new Set();
 const methods=vm.runInNewContext('(class { '+specific+' }).prototype',{$:h.$,matchCafe});
 const filters={'#placeSearch':'서쪽','#cafeArea':'서판교','#cafeBrand':'가나다'};
 for(const [selector,value] of Object.entries(filters))h.$(selector).value=value;
 h.placeGuide.clusterKeys=new Set(['west']);
 const guide={catalogState:'ready',cityTab:h.$('#cityTab'),sampleTab:h.$('#sampleTab'),list:h.$('#sampleList'),visibleKeys,filter:methods.filter,setTab:methods.setTab,
  records:[{key:'west',name:'서쪽 카페',area:'서판교',brand:'가나다'},{key:'east',name:'동쪽 카페',area:'동판교',brand:'라마바'}]};
 Object.assign(h.placeGuide,guide);for(const p of guide.records)h.placeGuide.nodes.set(p.key,h.$('#'+p.key));
 h.ui.navigate('cafes');assert.deepEqual([...visibleKeys],['west']);
 h.ui.navigate('home');h.$('.phone-home-search').onclick();
 assert.deepEqual([...visibleKeys],['west','east']);assert.equal(h.placeGuide.clusterKeys,null);
 for(const selector of Object.keys(filters))assert.equal(h.$(selector).value,'');
 assert.equal(h.ui.document.activeElement,h.$('#placeSearch'));
 h.$('#placeSearch').value='동쪽';h.placeGuide.filter();assert.deepEqual([...visibleKeys],['east']);
 assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe').length,0);
 assert.equal(h.calls.includes('presence:read-inbox'),false);
});

test('cafe search distinguishes delayed or failed catalog loading from an actual empty result',async()=>{
 const guideSource=fs.readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
 for(const result of ['offline','invalid','empty']){
  const h=setup(),callLog=[];let deliver;
  const response=new Promise(resolve=>deliver=resolve);
  const context={document:{querySelector:h.$},matchCafe,AbortSignal,addEventListener(){},console:{error(){}},fetch(url){callLog.push(url);return response;}};
  const guide=vm.runInNewContext(guideSource+'\nplaceGuide;',context);
  for(const id of ['#placeSearch','#cafeArea','#cafeBrand'])h.$(id).value='';
  const pending=guide.load();
  assert.deepEqual(callLog,['cafes/cafes.json']);
  assert.match(h.$('#sampleStatus').textContent,/불러오는 중/);
  assert.equal(h.$('#sampleEmpty').classList.contains('hidden'),true);
  h.$('#placeSearch').value='미입력 아닌 검색';guide.filter();
  assert.equal(h.$('#sampleEmpty').classList.contains('hidden'),true);
  deliver(result==='offline'?{ok:false,status:503}:{ok:true,status:200,json:async()=>result==='empty'?{cafes:[]}:{error:'unexpected body'}});
  await pending;
  if(result==='empty'){
   assert.equal(h.$('#sampleEmpty').classList.contains('hidden'),false);
   assert.equal(h.$('#sampleStatus').textContent,'0 / 0곳');
  }else{
   assert.match(h.$('#sampleStatus').textContent,/목록.*(실패|불러오지 못했어요)/);
   assert.equal(h.$('#sampleEmpty').classList.contains('hidden'),true);
   guide.filter();
   assert.match(h.$('#sampleStatus').textContent,/목록.*(실패|불러오지 못했어요)/);
   assert.equal(h.$('#sampleEmpty').classList.contains('hidden'),true);
  }
  assert.deepEqual(callLog,['cafes/cafes.json']);
 }
});

test('Escape inside a native proposal dialog never closes the café page behind it',async()=>{
 const guideSource=fs.readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
 const h=setup(),listeners=new Map();let modal=true,closed=0;
 const ctx={document:{querySelector:selector=>selector==='dialog[open]'?(modal?{}:null):h.$(selector)},matchCafe,AbortSignal,
  addEventListener:(name,fn)=>listeners.set(name,fn),console:{error(){}},fetch:async()=>({ok:true,json:async()=>({cafes:[]})})};
 for(const selector of ['#placeSearch','#cafeArea','#cafeBrand'])h.$(selector).value='';
 const guide=vm.runInNewContext(guideSource+'\nplaceGuide;',ctx);await guide.load();guide.isOpen=true;
 guide.close=()=>closed++;
 const event={key:'Escape',defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
 listeners.get('keydown')(event);assert.equal(closed,0);assert.equal(event.defaultPrevented,false);
 modal=false;
 listeners.get('keydown')({...event,isComposing:true});assert.equal(closed,0);
 listeners.get('keydown')({...event,defaultPrevented:true});assert.equal(closed,0);
 listeners.get('keydown')(event);assert.equal(closed,1);assert.equal(event.defaultPrevented,true);
});

test('Escape while composing a Korean café search does not close the phone',()=>{
 const h=setup();h.ui.navigate('cafes');const search=h.$('#placeSearch');search.focus();
 let consumed=false;
 h.key('Escape',{isComposing:true,preventDefault(){consumed=true;}});
 assert.equal(consumed,false);assert.equal(h.ui.document.activeElement,search);
 assert.equal(h.$('.phone-screen').inert,false);
 h.key('Escape');
 assert.equal(h.$('.phone-screen').inert,true);
});

test('inbox cafe opener explains a delayed or failed catalog, then opens only on a deliberate second tap',()=>{
 const h=setup();h.ui.navigate('proposals');h.placeGuide.records=[];
 for(const [catalogState,message] of [['loading',/불러오는 중/],['failed',/불러오지 못했어요/],['ready',/현재 카페 목록에서.*찾을 수 없어요/]]){
  h.placeGuide.catalogState=catalogState;
  if(catalogState==='failed')h.placeGuide.records=[cafe];else h.placeGuide.records=[];
  h.ui.presenceActions.onCafe(cafe.key);
  assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
  assert.match(h.$('#pocketStatus').textContent,message);
  assert.equal(h.placeGuide.isOpen,false);
  assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe').length,0);
 }
 h.placeGuide.records=[cafe];
 assert.equal(h.placeGuide.isOpen,false,'late catalog never navigates on its own');
 h.ui.presenceActions.onCafe(cafe.key);
 assert.equal(h.$('#phoneTitle').textContent,'카페 정보');
 assert.equal(h.$('#pocketStatus').textContent,'');
 assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe').length,1);
 h.$('#phoneBack').onclick();assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
});

test('the existing 3D fallback opens café search directly, without diverting an explicit inbox link',()=>{
 for(const entry of [null,'proposals','unsupported']){
  const h=setup(),listeners=new Map();
  h.ui.addEventListener=(type,fn)=>listeners.set(type,fn);
  h.ui.entryPhoneView=entry;h.$('#phoneTitle').textContent='판교 커피챗';
  const fallback=source.slice(source.indexOf("addEventListener('pangyo-fallback-open'"),source.indexOf('function updatePhoneClock'));
  vm.runInContext(fallback,h.ui);
  const open=()=>listeners.get('pangyo-fallback-open')();
  if(entry==='proposals'){
   open();
   assert.equal(h.calls.length,0,'the requested view is handled once, after the loading overlay goes away');
   const location=new URL('https://fixture.invalid/city/?phone=proposals');
   Object.assign(h.ui,{URL,URLSearchParams,location,history:{replaceState(){}},MutationObserver:class{}});
   h.ui.document.getElementById=()=>null;
   vm.runInContext(source.slice(source.indexOf('// Same-origin room phone entry.')),h.ui);
   assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
   assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,1);
  }else{
   h.$('#placeSearch').value='previous filter';
   h.ui.placeGuide.setTab=(tab,options)=>{
    assert.equal(tab,'samples');
    if(options.freshCafeSearch)h.$('#placeSearch').value='';
   };
   open();
   assert.equal(h.$('#phoneTitle').textContent==='카페',true,'fallback lands in cafe search, not the home grid');
   assert.equal(h.$('#placeSearch').value,'');
   assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'),'do not automatically pop up the mobile keyboard');
   assert.equal(h.$('.phone-screen').inert,false);
   assert.equal(h.placeGuide.isOpen,false,'do not select a venue or write for the user');
   assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,0);
   assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe').length,0);
  }
 }
});

test('an explicit home café search starts at the first result in both phone scroll containers',()=>{
 const h=setup();
 const guideSource=fs.readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8');
 const fragment=guideSource.slice(guideSource.indexOf(' setTab(tab'),guideSource.indexOf(' openCluster('));
 const methods=vm.runInNewContext('(class { '+fragment+' }).prototype',{$:h.$,matchCafe});
 const list=h.$('#sampleList');
 Object.assign(h.placeGuide,{catalogState:'ready',cityTab:h.$('#cityTab'),sampleTab:h.$('#sampleTab'),list,visibleKeys:new Set(),filter:methods.filter,setTab:methods.setTab});
 h.placeGuide.nodes.set(cafe.key,h.$('#result'));
 for(const id of ['placeSearch','cafeArea','cafeBrand'])h.$('#'+id).value='';
 h.ui.navigate('cafes');list.scrollTop=960;
 h.ui.navigate('home');h.ui.navigate('cafes');
 assert.equal(list.scrollTop,960,'ordinary catalog navigation preserves its inner reading position');
 h.ui.navigate('home');h.viewport.scrollTop=240;
 h.$('.phone-home-search').onclick();
 assert.equal(h.viewport.scrollTop,0);
 assert.equal(list.scrollTop,0,'reset the independently scrolling results, not only their parent');
 assert.equal(h.ui.document.activeElement,h.$('#placeSearch'));
 assert.equal(h.placeGuide.isOpen,false);
 assert.ok(!h.calls.some(x=>Array.isArray(x)&&x[0]==='presence:read-cafe'));
});

test('phone only resolves the previous check-in venue from a ready catalog by exact key',()=>{
 const h=setup(),name=h.ui.presenceActions.cafeName;
 assert.equal(name(cafe.key),null,'the loading catalog does not supply a name');
 h.placeGuide.catalogState='ready';
 assert.equal(name(cafe.key),cafe.name);
 assert.equal(name(cafe.key+'-unrecognized'),undefined);
 assert.equal(name(cafe.name),undefined,'a displayed name is not an identifier');
 assert.equal(h.calls.length,0);
});

test('returning from inbox café detail finds the exact surviving offer without overriding new focus',async()=>{
 for(const mode of ['survives','removed','new focus','navigate away','scrolled']){
  const h=setup(),sourceLink=h.$('#originalOffer'),reloadedLink=h.$('#freshSameOffer');
  h.ui.navigate('proposals');sourceLink.focus();h.viewport.scrollTop=420;
  h.ui.presenceActions.onCafe(cafe.key,()=>mode==='removed'?null:reloadedLink);
  assert.equal(h.$('#phoneTitle').textContent,'카페 정보');assert.equal(h.viewport.scrollTop,0);
  let finish;
  const reading=new Promise(resolve=>finish=resolve);h.ui.inboxRead=()=>reading;
  const returning=h.$('#phoneBack').onclick();
  assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
  assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
  if(mode==='new focus')h.$('#manualChoice').focus();
  if(mode==='navigate away')h.ui.navigate('home');
  if(mode==='scrolled')h.viewport.scrollTop=80;
  finish();await reading;await returning;
  assert.equal(h.ui.document.activeElement=== (mode==='survives'?reloadedLink:mode==='new focus'?h.$('#manualChoice'):h.$('#phoneTitle')),true,mode);
  assert.equal(h.viewport.scrollTop,mode==='survives'?420:mode==='scrolled'?80:0);
 }
});

for(const action of ['back button','Escape']){
 test('a café-opened inbox returns to the same café by '+action+' without looking it up again',()=>{
  const h=setup(),row=h.$('#originalCafeRow');
  h.ui.navigate('cafes');h.placeGuide.nodes.set(cafe.key,row);h.viewport.scrollTop=540;
  h.placeGuide.open(cafe.key,row);
  h.ui.presenceActions.onInbox();
  assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
  assert.equal(h.$('#phoneBack').hidden,false,'reuse the existing Back control');
  assert.equal(h.$('#phoneBack').attrs['aria-label'],'카페 정보로 돌아가기');
  if(action==='Escape'){
   h.key('Escape',{isComposing:true});assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
   h.key('Escape');
  }else h.$('#phoneBack').onclick();
  assert.equal(h.$('#phoneTitle').textContent,'카페 정보');
  assert.equal(h.placeGuide.selected.key,cafe.key);
  assert.equal(h.ui.document.activeElement,h.$('#detailName'));
  assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,1);
  assert.deepEqual(h.calls.filter(x=>Array.isArray(x)).map(x=>x[1]),[cafe.key,cafe.key]);
  h.$('#phoneBack').onclick();
  assert.equal(h.$('#phoneTitle').textContent,'카페');
  assert.equal(h.ui.document.activeElement,row);
  assert.equal(h.viewport.scrollTop,540,'the original directory scroll still applies');
 });
}

test('a café return route is not inherited after phone close, explicit navigation or account change',()=>{
 for(const interruption of ['close','home','pangyo-auth-changed','pangyo-account-changed','pangyo-cafe-viewer-change','pangyo-auth-required']){
  const h=setup();h.ui.navigate('cafes');h.placeGuide.open(cafe.key);
  h.ui.presenceActions.onInbox();
  assert.equal(h.$('#phoneBack').hidden,false);
  if(interruption==='close')h.$('#phoneClose').onclick();
  else if(interruption==='home')h.ui.navigate('home');
  else{
   h.$('#phoneBack').focus();h.globalHandlers[interruption]();
   assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
  }
  if(interruption==='close'||interruption==='home')h.ui.navigate('proposals');
  assert.equal(h.$('#phoneBack').hidden,true);
  h.key('Escape');
  assert.equal(h.$('.phone-screen').inert,true);
  assert.equal(h.calls.filter(x=>Array.isArray(x)).length,1);
 }
});

test('a missing return café is never substituted with a different catalogue result',()=>{
 const h=setup();h.ui.navigate('cafes');h.placeGuide.open(cafe.key);
 h.ui.presenceActions.onInbox();
 h.placeGuide.records=[{...cafe,key:'somewhere-else'}];
 h.$('#phoneBack').onclick();
 assert.equal(h.placeGuide.isOpen,false);
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.match(h.$('#pocketStatus').textContent,/찾을 수 없어요/);
 assert.equal(h.calls.filter(x=>Array.isArray(x)).length,1);
});

test('the café inbox shortcut reuses the exact inbox return when a proposal opened the café',async()=>{
 const h=setup();h.placeGuide.catalogState='ready';h.ui.navigate('proposals');
 h.viewport.scrollTop=120;const target=h.$('#exactOffer');h.ui.presenceActions.onCafe(cafe.key,()=>target);
 await h.ui.presenceActions.onInbox();
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.equal(h.$('#phoneBack').hidden,true);
 assert.equal(h.ui.document.activeElement,target);assert.equal(h.viewport.scrollTop,120);
});

for(const mode of ['success','empty','retry failure','account change','new focus','other row same café','removed row']){
 test('failed proposal catalogue open offers a read-only in-place retry: '+mode,async()=>{
  const h=setup(),row=h.$('#exactOffer'),retry=h.$('#pocketCatalogRetry'),other=h.$('#anotherOffer');
  const attempts=[];let finish,valid=true;
  h.placeGuide.catalogState='failed';h.placeGuide.records=[];
  h.placeGuide.canRetryCatalog=()=>h.placeGuide.catalogState==='failed';
  h.placeGuide.retryCatalog=options=>{
   attempts.push(options);h.placeGuide.catalogState='loading';
   return new Promise(resolve=>finish=()=>{
    h.placeGuide.catalogState=mode==='retry failure'?'failed':'ready';
    h.placeGuide.records=mode==='empty'||mode==='retry failure'?[]:[cafe];
    resolve(h.placeGuide.records);
   });
  };
  h.ui.navigate('proposals');h.viewport.scrollTop=415;
  row.focus();h.ui.presenceActions.onCafe(cafe.key,()=>valid?row:null);
  assert.equal(h.ui.document.activeElement,retry);
  assert.equal(retry.hidden,false);assert.deepEqual(attempts,[]);assert.equal(h.placeGuide.isOpen,false);
  assert.match(h.$('#pocketStatus').textContent,/다시 불러오기/);
  const attempt=retry.onclick(),again=retry.onclick();
  assert.equal(attempts.length,1);assert.equal(attempts[0].fromInbox,true);
  if(mode==='account change'){valid=false;h.globalHandlers['pangyo-account-changed']();other.focus();}
  if(mode==='new focus')other.focus();
  if(mode==='other row same café'){other.focus();h.ui.presenceActions.onCafe(cafe.key,()=>other);}
  if(mode==='removed row'){valid=false;row.isConnected=false;}
  finish();await attempt;await again;
  assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');assert.equal(h.viewport.scrollTop,415);
  assert.equal(h.placeGuide.isOpen,false);
  assert.deepEqual(h.calls.filter(x=>x==='presence:read-inbox'),['presence:read-inbox']);
  assert.equal(h.calls.filter(x=>Array.isArray(x)).length,0);
  if(mode==='retry failure'){
   assert.equal(retry.hidden,false);assert.equal(h.ui.document.activeElement,retry);return;
  }
  assert.equal(retry.hidden,true);
  assert.equal(h.ui.document.activeElement,mode==='account change'||mode==='new focus'||mode==='other row same café'?other:mode==='removed row'?h.$('#phoneTitle'):row);
  if(mode==='other row same café')assert.match(h.$('#pocketStatus').textContent,/불러오는 중/);
  if(mode==='empty')assert.match(h.$('#pocketStatus').textContent,/이 장소를 찾을 수 없어요/);
  if(mode==='account change'||mode==='removed row')assert.equal(h.$('#pocketStatus').textContent,'');
  if(mode==='success'){
   h.ui.presenceActions.onCafe(cafe.key,()=>row);
   assert.equal(h.placeGuide.isOpen,true);
   assert.deepEqual(h.calls.filter(x=>Array.isArray(x)),[['presence:read-cafe',cafe.key]]);
  }
 });
}

test('keyboard café entry lands on the exact café name, not the Back button',()=>{
 const h=setup(),row=h.$('#chosenCafeRow');
 h.ui.navigate('cafes');h.placeGuide.nodes.set(cafe.key,row);row.focus();
 h.placeGuide.open(cafe.key,row);
 assert.equal(h.ui.document.activeElement,h.$('#detailName'));
 assert.equal(h.$('#detailName').focusOptions.preventScroll,true);
 assert.equal(h.$('#detailName').textContent,cafe.name);
 h.key('Enter',{repeat:true});assert.equal(h.placeGuide.isOpen,true);
 assert.equal(h.$('#phoneBack').hidden,false);
 assert.match(fs.readFileSync(new URL('../../public/city/index.html',import.meta.url),'utf8'),/<h2 id="detailName" tabindex="-1">/);
 assert.match(fs.readFileSync(new URL('../../public/city/cafe-presence.js',import.meta.url),'utf8'),/const anchor=cafeTitle\|\|legacyAnchor;if\(anchor\)anchor\.after\(section\)/);
 h.key('Escape');assert.equal(h.ui.document.activeElement,row);
 assert.equal(h.calls.filter(x=>Array.isArray(x)).length,1);
});

test('only a successfully requested café map view folds the phone to reveal it',()=>{
 const h=setup(),row=h.$('#mapCafeRow');h.ui.navigate('cafes');h.placeGuide.open(cafe.key,row);
 assert.equal(h.$('.phone-screen').inert,false);assert.equal(h.placeGuide.isOpen,true);
 assert.equal(typeof h.placeGuide.onFocusPlace,'function');
 h.placeGuide.onFocusPlace(false);
 assert.equal(h.$('.phone-screen').inert,false);assert.equal(h.placeGuide.isOpen,true);
 assert.match(h.$('#pocketStatus').textContent,/지도에서.*표시할 수 없어요/);
 const before=h.calls.filter(x=>Array.isArray(x)).length;
 h.placeGuide.onFocusPlace(true);
 assert.equal(h.$('.phone-screen').inert,true);assert.equal(h.placeGuide.isOpen,false);
 assert.equal(h.ui.document.activeElement,h.ui.dock);
 assert.equal(h.calls.filter(x=>Array.isArray(x)).length,before);
});


test('inbox-to-catalog browsing leaves search keyboard closed and returns to the inbox, not home',async()=>{
 const h=setup(),browse=h.$('#browseProposalCafes'),row=h.$('#cafeFixtureRow');
 h.ui.navigate('proposals');h.viewport.scrollTop=112;
 h.ui.presenceActions.onBrowseCafes();
 assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
 assert.equal(h.$('#phoneTitle').textContent,'카페');
 assert.equal(h.$('#phoneBack').attrs['aria-label'],'커피챗 제안함으로 돌아가기');
 assert.equal(h.$('#phoneBack').hidden,false);
 h.placeGuide.nodes.set(cafe.key,row);h.placeGuide.open(cafe.key,row);
 h.key('Escape');
 assert.equal(h.$('#phoneTitle').textContent,'카페');
 assert.equal(h.ui.document.activeElement,row);
 assert.equal(h.$('#phoneBack').attrs['aria-label'],'커피챗 제안함으로 돌아가기');
 await h.$('#phoneBack').onclick();
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.equal(h.viewport.scrollTop,112);
 assert.equal(h.ui.document.activeElement,browse);
 assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,2);
});

test('ordinary navigation and account invalidation retire inbox-to-catalog history',()=>{
 for(const mode of ['ordinary','account']){
  const h=setup();
  h.ui.navigate('proposals');h.ui.presenceActions.onBrowseCafes();
  assert.equal(h.$('#phoneBack').hidden,false);
  if(mode==='ordinary')h.ui.navigate('cafes');else h.globalHandlers['pangyo-auth-changed']();
  assert.equal(h.$('#phoneBack').hidden,true);
  h.$('#phoneBack').onclick();
  assert.equal(h.$('#phoneTitle').textContent,'카페');
  assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,1);
 }
});

test('an inbox reread never steals focus after the reader moves or the account changes',async()=>{
 for(const mode of ['focus','account']){
  const h=setup(),other=h.$('#unrelated');
  h.ui.navigate('proposals');h.viewport.scrollTop=112;h.ui.presenceActions.onBrowseCafes();
  let finish;h.ui.inboxRead=()=>new Promise(r=>{finish=r;});
  const pending=h.$('#phoneBack').onclick();assert.equal(typeof finish,'function');
  if(mode==='focus')other.focus();else h.globalHandlers['pangyo-auth-changed']();
  finish();await pending;
  assert.equal(h.ui.document.activeElement,mode==='focus'?other:h.$('#phoneTitle'));
  assert.equal(h.viewport.scrollTop,0);
 }
});

test('existing map dock opens the proposal inbox from a single click and Home stays available',()=>{
 const home={dataset:{pocket:'home'}},h=setup([home]);
 assert(!h.calls.length);
 h.ui.dock.onclick();
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
 assert.equal(h.ui.dock.attrs['aria-expanded'],'true');
 assert(h.ui.dock.inert);
 assert.deepEqual(h.calls.filter(c=>c.startsWith?.('presence:read')),['presence:read-inbox']);
 home.onclick();
 assert.equal(h.$('#phoneTitle').textContent,'판교 커피챗');
 assert.equal(h.calls.filter(c=>c==='presence:read-inbox').length,1);
 h.key('Escape');
 assert.equal(h.ui.document.activeElement,h.ui.dock);
 assert.equal(h.ui.dock.attrs['aria-expanded'],'false');
 assert(!h.ui.dock.inert);
 h.ui.dock.onclick();
 assert.equal(h.calls.filter(c=>c==='presence:read-inbox').length,2);
});
test('map dock reopens a fresh view even when the previous inbox was closed mid-read',()=>{
 const h=setup();let firstResolve;
 h.ui.inboxRead=()=>new Promise(resolve=>{firstResolve=resolve;});
 const first=h.ui.dock.onclick();
 h.key('Escape');
 h.ui.inboxRead=()=>Promise.resolve('second');
 const second=h.ui.dock.onclick();
 firstResolve('stale');
 assert.notEqual(first,second);
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
 assert.equal(h.calls.filter(c=>c==='presence:read-inbox').length,2);
 assert(!h.calls.some(c=>c.startsWith?.('presence:read-cafe')));
});
test('map dock exposes one accurate accessible label without adding a second control',()=>{
 assert.equal((source.match(/dock\.id='phoneDock'/g)||[]).length,1);
 assert.match(source,/dock\.innerHTML='<span><strong>커피챗 제안함<\/strong>/,'the visible label must name the inbox, not imply a new chat');
 assert.match(source,/dock\.setAttribute\('aria-label','커피챗 제안함 열기'\)/);
 assert.match(source,/<nav class="phone-nav".*?<button data-pocket="home"/s);
 const action=source.match(/dock\.onclick=([^;]+);/)[1];
 assert.equal(action,"()=>navigate('proposals')");
});

test('bottom navigation has a one-tap proposal inbox, retaining the Home transit shortcut',()=>{
 const nav=source.match(/<nav class="phone-nav"[^>]*>(.*?)<\/nav>/s)[1];
 assert.deepEqual([...nav.matchAll(/data-pocket="([^"]+)"/g)].map(m=>m[1]),['home','cafes','saved','proposals','more']);
 assert.match(nav,/data-pocket="proposals" aria-label="커피챗 제안함"/);
 assert.match(source,/<button class="phone-app" data-pocket="transit"/);
 const h=setup();
 h.ui.navigate('cafes');h.calls.length=0;
 h.ui.navigate('proposals');
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.deepEqual(h.calls.filter(c=>c.startsWith?.('presence:read')),['presence:read-inbox']);
});


const swipe=(hw,type,id,y,props={})=>hw.emit(type,{pointerId:id,clientX:20,clientY:y,button:0,isPrimary:true,target:{closest(){return null;}},...props});
test('a secondary touch release does not cancel the intended primary phone close swipe',()=>{
 const h=setup();h.ui.navigate('proposals');
 const hw=h.$('.phone-hardware');
 swipe(hw,'pointerdown',1,20);
 swipe(hw,'pointerdown',2,90,{isPrimary:false});
 swipe(hw,'pointerup',2,160,{isPrimary:false});
 assert.equal(h.$('#phoneClose').inert,false);
 swipe(hw,'pointerup',1,90);
 assert.equal(h.$('#phoneClose').inert,true);
});
test('lost capture or changing the view neutralizes an old phone swipe',()=>{
 for(const cause of ['lost','cancel','view','close-and-reopen']){
  const h=setup();h.ui.navigate('proposals');
  const hw=h.$('.phone-hardware');
  swipe(hw,'pointerdown',1,20);
  if(cause==='lost')swipe(hw,'lostpointercapture',1,50);
  if(cause==='cancel')swipe(hw,'pointercancel',1,50);
  if(cause==='view')h.ui.navigate('cafes');
  if(cause==='close-and-reopen'){h.ui.close();h.ui.navigate('proposals');}
  swipe(hw,'pointerup',1,140);
  assert.equal(h.$('#phoneClose').inert,false,cause);
  swipe(hw,'pointerdown',3,20);
  swipe(hw,'pointerup',3,140);
  assert.equal(h.$('#phoneClose').inert,true,cause);
 }
});
test('a rejected capture and a click on a phone header button cannot arm a swipe',()=>{
 for(const cause of ['throws','silent','button']){
  const h=setup();h.ui.navigate('proposals');const hw=h.$('.phone-hardware');
  if(cause==='throws')hw.setPointerCapture=()=>{throw Error('unavailable');};
  if(cause==='silent')hw.hasPointerCapture=()=>false;
  swipe(hw,'pointerdown',1,20,cause==='button'?{target:{closest:()=>({})}}:{});
  swipe(hw,'pointerup',1,140);
  assert.equal(h.$('#phoneClose').inert,false,cause);
 }
});

test('closing the phone returns to a visible map launcher after visiting another phone tab',()=>{
 const h=setup(),launcher=h.$('#mapLauncher');launcher.focus();
 h.ui.navigate('building');h.ui.navigate('cafes');
 assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
 h.$('#phoneClose').onclick();
 assert.equal(h.ui.document.activeElement,launcher);
 assert.equal(launcher.focusOptions.preventScroll,true);
});
test('invalid or inaccessible map launchers use the usual phone dock fallback',()=>{
 for(const mode of ['detached','hidden','disabled','css','inert']){
  const h=setup(),launcher=h.$('#mapLauncher');launcher.focus();
  h.ui.navigate('building');
  if(mode==='detached')launcher.isConnected=false;
  if(mode==='hidden')launcher.hidden=true;
  if(mode==='disabled')launcher.disabled=true;
  if(mode==='css')launcher.styleVisibility='hidden';
  if(mode==='inert')launcher.inert=true;
  h.key('Escape');
  assert.equal(h.ui.document.activeElement,h.ui.dock,mode);
 }
});

test('the proposal round-trip has one café detail return shortcut; ordinary cafés keep their one-tap inbox',()=>{
 const h=setup();
 h.ui.navigate('proposals');h.ui.presenceActions.onCafe(cafe.key);
 assert.equal(h.$('#phoneTitle').textContent,'카페 정보');
 assert.equal(h.$('#phoneBack').hidden,false);
 assert.equal(h.$('#phoneBack').attrs['aria-label'],'커피챗 제안함으로 돌아가기');
 assert.equal(h.ui.cafeDetailOptions?.showInboxShortcut,false);
 h.$('#phoneBack').onclick();
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,2);
 h.ui.navigate('cafes');h.placeGuide.open(cafe.key);
 assert.equal(h.ui.cafeDetailOptions?.showInboxShortcut,true);
 assert.equal(h.$('#phoneBack').attrs['aria-label'],'카페 목록으로 돌아가기');
 h.ui.presenceActions.onInbox();
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
 assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,3);
 assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe').length,2);
});

test('an Escape carrying the IME legacy signal does not dismiss phone search or undo its query',()=>{
 const h=setup();h.ui.navigate('cafes');const search=h.$('#placeSearch');search.value='카페 랄로';search.focus();
 const before=h.calls.slice();let prevented=0,stopped=0;
 const handlers={preventDefault(){prevented++;},stopPropagation(){stopped++;}};
 h.key('Escape',{...handlers,isComposing:false,keyCode:229,target:search});
 assert.equal(h.$('.phone-screen').inert,false,'IME-only Escape must not close the phone');
 assert.equal(h.ui.document.activeElement,search);assert.equal(search.value,'카페 랄로');
 assert.equal(prevented,0);assert.equal(stopped,0);assert.deepEqual(h.calls,before);
 h.key('Escape',{...handlers,isComposing:false,keyCode:27,target:search});
 assert.equal(h.$('.phone-screen').inert,true);
 assert.equal(prevented,1);assert.equal(stopped,1);
});

test('the map-level detail escape handler also leaves the IME key untouched',async()=>{
 const raw=fs.readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
 const h=setup(),listeners=new Map(),requests=[];let closes=0,prevented=0;
 for(const id of ['#placeSearch','#cafeArea','#cafeBrand'])h.$(id).value='';
 const guide=vm.runInNewContext(raw+'\nplaceGuide;',{
  document:{querySelector:selector=>selector==='dialog[open]'?null:h.$(selector)},matchCafe,AbortSignal,
  addEventListener:(name,fn)=>listeners.set(name,fn),console:{error(){}},fetch:async(path,options)=>{requests.push([path,options?.method||'GET']);return {ok:true,json:async()=>({cafes:[]})};}
 });
 await guide.load();guide.isOpen=true;guide.close=()=>{closes++;};
 const keydown=listeners.get('keydown'),event={key:'Escape',isComposing:false,preventDefault(){prevented++;}};
 keydown({...event,keyCode:229});assert.equal(closes,0);assert.equal(prevented,0);
 keydown({...event,keyCode:27});assert.equal(closes,1);assert.equal(prevented,1);
 assert.deepEqual(requests,[['cafes/cafes.json','GET']]);
});

test('café detail Back never restores the old proposal focus or scroll after the viewer changes',async()=>{
 for(const phase of ['while viewing the café','during inbox read']){
  for(const signal of ['pangyo-account-changed','pangyo-cafe-viewer-change','pangyo-auth-required']){
   const h=setup(),row=h.$('#oldSameCaféOffer');h.placeGuide.catalogState='ready';h.ui.navigate('proposals');h.viewport.scrollTop=630;
   let resolveCalls=0;
   h.ui.presenceActions.onCafe(cafe.key,()=>{resolveCalls++;return row;});
   let finish;h.ui.inboxRead=()=>new Promise(resolve=>finish=resolve);
   if(phase==='while viewing the café')h.globalHandlers[signal]();
   const back=h.$('#phoneBack').onclick();assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
   if(phase==='during inbox read')h.globalHandlers[signal]();
   finish();await back;
   assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'),phase+' '+signal);
   assert.equal(h.viewport.scrollTop,0);assert.equal(resolveCalls,0);
   assert.equal(h.calls.filter(c=>c==='presence:read-inbox').length,2);
  }
 }
});
test('café detail Back does not jump to a hidden tab or now unusable proposal control',async()=>{
 for(const mode of ['hidden tab','disabled row','hidden style']){
  const h=setup(),row=h.$('#survivingOffer');h.placeGuide.catalogState='ready';h.ui.navigate('proposals');h.viewport.scrollTop=453;
  h.ui.presenceActions.onCafe(cafe.key,()=>row);
  let finish;h.ui.inboxRead=()=>new Promise(resolve=>finish=resolve);
  const pending=h.$('#phoneBack').onclick();
  if(mode==='hidden tab')h.ui.document.visibilityState='hidden';
  else if(mode==='disabled row')row.disabled=true;
  else row.styleVisibility='hidden';
  finish();await pending;
  assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'),mode);assert.equal(h.viewport.scrollTop,0);
 }
});

test('one deliberate proposal cafe tap waits for an already loading catalogue without a second tap or write',async()=>{
 const h=setup(),p=h.placeGuide,row=h.$('#awaitingRow');
 let ready;p.pending=new Promise(r=>ready=r);p.catalogState='loading';p.records=[];
 h.ui.navigate('proposals');row.focus();h.viewport.scrollTop=171;
 const opened=h.ui.presenceActions.onCafe(cafe.key,()=>row);
 assert.equal(p.isOpen,false);assert.match(h.$('#pocketStatus').textContent,/불러오는 중/);
 p.records=[cafe];p.catalogState='ready';ready(p.records);
 await opened;await Promise.resolve();
 assert.equal(p.isOpen,true);
 assert.deepEqual(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe'),[['presence:read-cafe',cafe.key]]);
 assert.equal(h.ui.document.activeElement,h.$('#detailName'));
 await h.$('#phoneBack').onclick();
 assert.equal(h.ui.document.activeElement,row);assert.equal(h.viewport.scrollTop,171);
});

for(const changed of ['navigation','account','further input','proposal expiry','another dialog','scroll','pagehide','tab hidden and returned']){
 test('a pending proposal cafe selection does not open after '+changed,async()=>{
  const h=setup(),p=h.placeGuide,row=h.$('#awaitingRow');
  let ready,live=true;p.pending=new Promise(r=>ready=r);p.catalogState='loading';p.records=[];
  h.ui.navigate('proposals');row.focus();
  const opened=h.ui.presenceActions.onCafe(cafe.key,()=>live?row:null);
  if(changed==='navigation')h.ui.navigate('saved');
  if(changed==='account')h.globalHandlers['pangyo-account-changed']();
  if(changed==='further input')h.$('#anotherInput').focus();
  if(changed==='proposal expiry')live=false;
  if(changed==='another dialog')h.ui.document.querySelector=s=>s==='dialog[open]'?{}:null;
  if(changed==='scroll')h.viewport.scrollTop=33;
  if(changed==='pagehide')h.globalHandlers.pagehide?.();
  if(changed==='tab hidden and returned'){
   h.ui.document.visibilityState='hidden';h.globalHandlers['document:visibilitychange']();
   h.ui.document.visibilityState='visible';
  }
  p.records=[cafe];p.catalogState='ready';ready(p.records);
  await opened;await Promise.resolve();
  assert.equal(p.isOpen,false);
  assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe').length,0);
 });
}

test('latest explicit cafe selection wins before the catalog resolves',async()=>{
 const h=setup(),p=h.placeGuide,a=h.$('#pendingA'),b=h.$('#pendingB'),second={...cafe,key:'fixture-b'};
 let yes;p.pending=new Promise(r=>yes=r);p.catalogState='loading';p.records=[];
 h.ui.navigate('proposals');a.focus();
 const prior=h.ui.presenceActions.onCafe(cafe.key,()=>a);
 b.focus();const latest=h.ui.presenceActions.onCafe(second.key,()=>b);
 p.records=[cafe,second];p.catalogState='ready';yes(p.records);
 await prior;await latest;
 assert.equal(p.selected.key,second.key);
 assert.deepEqual(h.calls.filter(x=>Array.isArray(x)&&x[0]==='presence:read-cafe'),[['presence:read-cafe',second.key]]);
});

test('initial load failure brings up the existing retry, never starts a request by itself',async()=>{
 const h=setup(),p=h.placeGuide,row=h.$('#pendingA');
 let yes;p.pending=new Promise(r=>yes=r);p.catalogState='loading';p.records=[];
 p.canRetryCatalog=()=>true;p.retryCatalog=()=>assert.fail('retry must be deliberate');
 h.ui.navigate('proposals');row.focus();
 const read=h.ui.presenceActions.onCafe(cafe.key,()=>row);
 p.catalogState='failed';yes([]);
 await read;
 assert.equal(p.isOpen,false);
 assert.equal(h.$('#pocketCatalogRetry').hidden,false);
 assert.equal(h.ui.document.activeElement,h.$('#pocketCatalogRetry'));
});

test('one physical Escape backs out only one phone layer even with hardware keyboard auto-repeat',async()=>{
 const h=setup(),launch=h.$('#mapLauncher'),row=h.$('#proposalCafeLink');
 let prevented=0,stopped=0;const tracked={preventDefault(){prevented++;},stopPropagation(){stopped++;}};
 launch.focus();h.ui.dock.onclick();h.viewport.scrollTop=159;row.focus();
 await h.ui.presenceActions.onCafe(cafe.key,()=>row);
 assert.equal(h.ui.document.activeElement,h.$('#detailName'));
 let finish;h.ui.inboxRead=()=>new Promise(r=>{finish=r;});
 h.key('Escape',tracked);
 assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');assert.equal(h.$('.phone-screen').inert,false);
 for(let i=0;i<4;i++)h.key('Escape',{...tracked,repeat:true});
 assert.equal(h.$('.phone-screen').inert,false,'held key must not close the second layer');
 assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
 finish();await new Promise(setImmediate);
 assert.equal(h.ui.document.activeElement,row);assert.equal(h.viewport.scrollTop,159);
 assert.equal(h.calls.filter(r=>r==='presence:read-inbox').length,2);
 assert.equal(prevented,5);assert.equal(stopped,5);
 h.key('Escape',tracked);assert.equal(h.$('.phone-screen').inert,true);assert.equal(h.ui.document.activeElement,launch);
});

test('Escape on the closed dock is left to the surrounding map, without re-closing or grabbing focus',()=>{
 const h=setup();h.ui.dock.focus();h.ui.dock.onclick();h.key('Escape');
 const before=h.calls.slice(),focused=h.ui.document.activeElement;
 let prevented=0,stopped=0;const tracked={preventDefault(){prevented++;},stopPropagation(){stopped++;}};
 h.key('Escape',{...tracked,repeat:true});h.key('Escape',tracked);
 assert.equal(prevented,0);assert.equal(stopped,0);assert.equal(h.ui.document.activeElement,focused);
 assert.deepEqual(h.calls,before);
});

test('an accidental sideways swipe keeps the phone, same proposal focus and scroll open',()=>{
 const h=setup();h.ui.navigate('proposals');const row=h.$('#proposal'),hw=h.$('.phone-hardware');row.focus();h.viewport.scrollTop=174;
 for(const x of [124,-80]){
  swipe(hw,'pointerdown',21,45);swipe(hw,'pointerup',21,120,{clientX:x});
  assert.equal(h.$('.phone-screen').inert,false);
  assert.equal(h.ui.document.activeElement,row);
  assert.equal(h.viewport.scrollTop,174);
 }
 assert.equal(h.calls.filter(o=>o==='presence:read-inbox').length,1);
 swipe(hw,'pointerdown',22,45);swipe(hw,'pointerup',22,122,{clientX:38});
 assert.equal(h.$('.phone-screen').inert,true);
});

test('phone home exposes four primary actions and preserves seven other shortcuts under one closed tools disclosure',()=>{
 const home=source.match(/<section class="phone-page" id="phoneHome">([\s\S]*?)<\/section>/)[1];
 const group=home.match(/<div class="phone-app-grid"[^>]*>([\s\S]*?)<\/div><details\b/)[1];
 const extras=home.match(/<details id="phoneHomeExtras" class="phone-home-extra"><summary>도구 더보기<\/summary><div class="phone-app-grid"[^>]*>([\s\S]*?)<\/div><\/details>/)[1];
 const buttons=section=>[...section.matchAll(/<button class="phone-app"(.*?)>/g)].map(([,attrs])=>attrs.match(/\bid="([^"]+)"/)?.[1]??attrs.match(/\bdata-pocket="([^"]+)"/)?.[1]);
 assert.deepEqual(buttons(group),['cafes','homeProposals','saved','homeRoom']);
 assert.deepEqual(buttons(extras),['transit','homeMemo','city','homePlans','shared','homeMap','more']);
 assert.match(home,/class="phone-home-search"/);
 assert.match(home,/class="phone-plan-widget"/);
 const h=setup(),details=h.$('#phoneHomeExtras');details.open=true;
 h.ui.navigate('cafes');assert.equal(details.open,true,'leaving home does not alter other controls');
 h.ui.navigate('home');assert.equal(details.open,false);
 assert.equal(h.ui.document.activeElement,h.$('#phoneTitle'));
 assert(!h.calls.some(x=>x==='presence:read-inbox'),'disclosure is not a data request');
});

test('returning to the known checked-in café reuses the catalogue detail without breaking an inbox return',()=>{
 const h=setup(),other={...cafe,key:'other',name:'다른 카페'},row=h.$('#checkedInCatalogRow');
 h.placeGuide.catalogState='ready';h.placeGuide.records.push(other);h.placeGuide.nodes.set(cafe.key,row);
 h.ui.navigate('cafes');h.viewport.scrollTop=53;h.placeGuide.open(other.key);
 const directly=h.ui.presenceActions.onOpenCheckedInCafe;
 directly('unknown');assert.equal(h.placeGuide.selected,other);
 h.placeGuide.catalogState='failed';directly(cafe.key);assert.equal(h.placeGuide.selected,other);
 h.placeGuide.catalogState='ready';directly(cafe.key);
 assert.equal(h.placeGuide.selected,cafe);assert.equal(h.ui.document.activeElement,h.$('#detailName'));
 h.$('#phoneBack').onclick();assert.equal(h.viewport.scrollTop,53);
 assert.equal(h.ui.document.activeElement,row);
 h.ui.navigate('proposals');h.ui.presenceActions.onCafe(other.key);directly(cafe.key);
 assert.equal(h.placeGuide.selected,other);
 h.$('#phoneBack').onclick();assert.equal(h.$('#phoneTitle').textContent,'커피챗 제안함');
});

test('map phone keeps an empty, expired, or unresolved next-plan card out of the primary view',()=>{
 assert.match(source,/<button class="phone-plan-widget"[^>]*\bhidden\b/);
 const now=Date.parse('2026-11-30T12:00:00+09:00'),start=source.indexOf('function renderHomeNextPlan(');
 assert.ok(start>=0);
 const h=setup(),card=h.$('.phone-plan-widget'),title=h.$('#phoneTitle'),label=h.$('#homeNextPlan');
 Object.assign(h.ui,{formatPlan:at=>at,Date});
 vm.runInContext(source.slice(start,source.indexOf('function renderSaved(',start)),h.ui);
 const known={at:'2026-11-30T12:01:00+09:00',cafeKey:cafe.key},unknown={at:'2026-11-30T12:00:00+09:00',cafeKey:'unknown'},past={...known,at:'2026-11-30T11:59:00+09:00'};
 h.ui.navigate('home');h.ui.renderHomeNextPlan([],now);assert.equal(card.hidden,true);
 h.ui.renderHomeNextPlan([past,unknown],now);assert.equal(card.hidden,true);
 h.ui.renderHomeNextPlan([past,unknown,known],now);assert.equal(card.hidden,false);assert.equal(label.textContent,known.at+'\n'+cafe.name);
 assert.equal(h.ui.document.activeElement,title);
 card.focus();h.ui.renderHomeNextPlan([known],now+120000);assert.equal(card.hidden,true);
 assert.equal(label.textContent,'');assert.equal(h.ui.document.activeElement,title);assert.equal(title.focusOptions.preventScroll,true);
 assert.equal(h.calls.filter(x=>x==='presence:read-inbox').length,0);
});
