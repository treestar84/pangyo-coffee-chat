import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root=new URL('../../public/city/interior/',import.meta.url);
const html=fs.readFileSync(new URL('index.html',root),'utf8');
const css=fs.readFileSync(new URL('room.css',root),'utf8');
const js=fs.readFileSync(new URL('room-client.js',root),'utf8');
const dialog=html.slice(html.indexOf('<dialog id="channelDialog"'),html.indexOf('</dialog>',html.indexOf('<dialog id="channelDialog"')));
test('compact picker presents search, short plaza controls and list without long copy or select',()=>{
 assert.ok(dialog.indexOf('id="channelSearch"')<dialog.indexOf('id="regionChoices"'));
 assert.ok(dialog.indexOf('id="regionChoices"')<dialog.indexOf('id="channelList"'));
 assert.doesNotMatch(dialog,/<select|CHOOSE YOUR NEXT STOP|오픈 카페 4곳|전체 278개/);
 assert.match(dialog,/id="channelTitle" class="sr-only" tabindex="-1" autofocus/);
 assert.doesNotMatch(dialog,/<input[^>]+autofocus/);
 assert.match(dialog,/aria-label="카페 목록 닫기"/);
 assert.match(css,/#channelDialog \.region-choice\{[^}]*min-width:44px;min-height:44px/);
 assert.match(css,/@media\(max-width:740px\),\(pointer:coarse\)\{#channelDialog \.search-field input\{font-size:16px\}\}/);
});
test('virtual-only picker keeps legacy filter hidden and actions keyboard labelled',()=>{
 assert.match(dialog,/id="catalogFilter"[^>]*hidden/);
 assert.match(js,/\$\('#catalogFilter'\)\.hidden=true/);
 assert.match(js,/\$\('#clearCatalogFilter'\)\.onclick=\(\)=>\{arcadeFilter=-1;catalogPage=0;renderChannels\(\);\$\('#channelList'\)\.scrollTop=0;\$\('#channelTitle'\)\.focus/);
 assert.match(js,/walk.textContent='이동'/);
 assert.match(js,/walk\.ariaLabel=c.name\+' 가상 카페로 이동'/);
});

test('failed initial catalog fetch exposes concise status; retry retains search and clears status on success',async()=>{
 const {default:vm}=await import('node:vm');
 const elements=new Map(),$=selector=>{if(!elements.has(selector))elements.set(selector,{hidden:false,value:'',textContent:''});return elements.get(selector);};
 let succeed=false,resolveFetch;
 const context={$,selectionGeneration:0,zoneRequest:0,walkRequest:0,renderChannels(){},catalogGeneration:0,URLSearchParams,location:{search:"?cafe=legacy"},cafes:[],AbortSignal,fetch:()=>new Promise(resolve=>{resolveFetch=()=>resolve({ok:succeed,json:async()=>({cafes:[{key:'test-cafe',name:'카페'}]})});}),regionForCafe:()=>true,selectFromURL:async()=>{},toast(){},renderConnection(){},network:{state:'offline'}};
 vm.createContext(context);vm.runInContext(js.slice(js.indexOf('async function loadCatalog('),js.indexOf("$('#retryCatalog').onclick")),context);
 $('#channelSearch').value='유지할 검색';
 let pending=context.loadCatalog({initial:true});assert.equal($('#catalogLoadStatus').hidden,false);assert.equal($('#catalogLoadStatus').textContent,'이전 카페 링크 불러오는 중…');resolveFetch();await pending;
 assert.equal($('#catalogLoadStatus').hidden,false);assert.equal($('#catalogLoadStatus').textContent,'이전 카페 링크를 불러오지 못했어요. 가상 카페는 이용할 수 있어요.');assert.equal($('#retryCatalog').hidden,false);assert.equal($('#channelSearch').value,'유지할 검색');
 succeed=true;pending=context.loadCatalog();assert.equal($('#retryCatalog').hidden,true);assert.equal($('#catalogLoadStatus').textContent,'이전 카페 링크 불러오는 중…');resolveFetch();await pending;
 assert.equal($('#catalogLoadStatus').hidden,true);assert.equal($('#catalogLoadStatus').textContent,'');assert.equal($('#channelSearch').value,'유지할 검색');assert.equal(context.cafes.length,1);
});

test('older delayed selection cannot hide a newer catalog failure',async()=>{
 const {default:vm}=await import('node:vm');
 const elements=new Map(),$=selector=>{if(!elements.has(selector))elements.set(selector,{hidden:false,value:'',textContent:''});return elements.get(selector);};
 let finishSelection,selectionStarted;
 const started=new Promise(resolve=>{selectionStarted=resolve;});let request=0;
 const context={$,selectionGeneration:0,zoneRequest:0,walkRequest:0,renderChannels(){},catalogGeneration:0,URLSearchParams,location:{search:"?cafe=legacy"},cafes:[],AbortSignal,fetch:async()=>({ok:++request===1,json:async()=>({cafes:[{key:'test-cafe',name:'카페'}]})}),regionForCafe:()=>true,selectFromURL:()=>{selectionStarted();return new Promise(resolve=>{finishSelection=resolve;});},toast(){},renderConnection(){},network:{state:'offline'}};
 vm.createContext(context);vm.runInContext(js.slice(js.indexOf('async function loadCatalog('),js.indexOf("$('#retryCatalog').onclick")),context);
 $('#channelSearch').value='유지할 검색';const older=context.loadCatalog();await started;await context.loadCatalog();
 assert.equal($('#catalogLoadStatus').textContent,'이전 카페 링크를 불러오지 못했어요. 가상 카페는 이용할 수 있어요.');finishSelection();await older;
 assert.equal($('#catalogLoadStatus').hidden,false);assert.equal($('#catalogLoadStatus').textContent,'이전 카페 링크를 불러오지 못했어요. 가상 카페는 이용할 수 있어요.');assert.equal($('#retryCatalog').hidden,false);assert.equal($('#channelSearch').value,'유지할 검색');
});
