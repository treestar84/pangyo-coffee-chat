import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {REGIONS,DEFAULT_REGION_ID,STUDY_ZONE_ID,getRegion,regionForCafe} from '../../public/city/interior/regions.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
function setup(search){
 const location={search},calls=[],replacements=[];
 const cafes=REGIONS.flatMap(r=>r.cafeIds.map(key=>({key})));
 const context={location,URLSearchParams,encodeURIComponent,DEFAULT_REGION_ID,STUDY_ZONE_ID,getRegion,regionForCafe,cafes,toast(){},chooseRegion:(region,options)=>calls.push({region,options}),history:{replaceState(state,title,path){replacements.push(path);location.search=new URL(path,'https://example.test').search;}}};
 vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf('function resetStartupLocation()'),source.indexOf('async function init(){')),context);
 vm.runInContext(source.slice(source.indexOf('function selectFromURL('),source.indexOf('let catalogGeneration=')),context);
 return {context,calls,replacements};
}
test('ordinary fresh entries reset West, study, cafe, and invalid URLs to East plaza before scene boot',async()=>{
 for(const search of ['', '?region=pangyo-west','?region=pangyo-west&zone=study','?cafe='+encodeURIComponent(REGIONS[1].cafeIds[0]),'?cafeId='+encodeURIComponent(REGIONS[1].cafeIds[0]),'?region=invalid&zone=study']){
  const {context,calls,replacements}=setup(search);context.resetStartupLocation();await context.selectFromURL();assert.equal(calls[0].region.id,'pangyo-east');assert.equal(calls[0].options.zoneId,'plaza');assert.equal(calls[0].options.destination,null);assert.deepEqual(replacements,['/city/interior/?region=pangyo-east']);
 }
 assert.match(source,/async function init\(\)\{resetStartupLocation\(\);const scenePromise=initScene\(\)/);
});
test('explicit map cafe entry is consumed once, preserves the intended region, and reload defaults East',async()=>{
 const key=REGIONS[1].cafeIds[0],{context,calls}=setup('?cafe='+encodeURIComponent(key)+'&entry=map&zone=study');context.resetStartupLocation();assert.equal(new URLSearchParams(context.location.search).has('entry'),false);await context.selectFromURL();assert.equal(calls[0].region.id,REGIONS[1].id);assert.equal(calls[0].options.destination.key,key);assert.equal(calls[0].options.zoneId,'plaza');context.resetStartupLocation();await context.selectFromURL();assert.equal(calls[1].region.id,'pangyo-east');
 const invalid=setup('?cafe=missing&entry=map');invalid.context.resetStartupLocation();assert.equal(invalid.context.location.search,'?region=pangyo-east');
});
test('runtime Back/Forward and selected study/cafe URLs remain respected after initial reset',async()=>{
 const {context,calls}=setup('');context.resetStartupLocation();context.location.search='?region=pangyo-west&zone=study';await context.selectFromURL({historyMode:'none'});assert.equal(calls[0].region.id,'pangyo-west');assert.equal(calls[0].options.zoneId,'study');assert.equal(calls[0].options.historyMode,'none');
 const key=REGIONS[1].cafeIds[0];context.location.search='?cafe='+encodeURIComponent(key);await context.selectFromURL({historyMode:'none'});assert.equal(calls[1].options.destination.key,key);assert.match(source,/popstate',\(\)=>\{resetNavigationUI\(\);selectFromURL\(\{historyMode:'none'\}\)/);
});

test('explicit map region links retain their selected plaza for one entry only',async()=>{const {context,calls}=setup('?region=pangyo-west&entry=map&zone=study');context.resetStartupLocation();assert.equal(context.location.search,'?region=pangyo-west');await context.selectFromURL();assert.equal(calls[0].region.id,'pangyo-west');assert.equal(calls[0].options.zoneId,'plaza');context.resetStartupLocation();assert.equal(context.location.search,'?region=pangyo-east');});
test('actual map links mark explicit destination intent and copied room links do not',()=>{
 const map=fs.readFileSync(new URL('../../public/city/index.html',import.meta.url),'utf8'),phone=fs.readFileSync(new URL('../../public/city/phone.js',import.meta.url),'utf8');
 const links=[...map.matchAll(/href="(\/city\/interior\/\?region=[^"]+)"/g)].map(match=>match[1].replaceAll('&amp;','&'));
 assert.equal(links.length,4);
 for(const link of links){const params=new URL(link,'https://example.test').searchParams;assert.equal(params.get('entry'),'map');assert.ok(getRegion(params.get('region')));}
 assert.match(phone,/cafeRoomLink\.href='\/city\/interior\/\?cafe='\+encodeURIComponent\(p\.key\)\+'&entry=map'/);
 const canonical=source.slice(source.indexOf('function canonicalPath()'),source.indexOf('function updateSignIn()'));
 assert.doesNotMatch(canonical,/entry=map/);assert.match(source,/동판교 광장 링크를 복사했어요/);
});

for(const mode of ['West plaza','selected café','West study']){
 test('existing login link returns once to the selected regional entry · '+mode,async()=>{
  const s=setup(''),{context,calls}=s,signInLink={},chosen=REGIONS[1].cafeIds[0];
  Object.assign(context,{selectedRegion:REGIONS[1],selectedCafe:null,destinationCafe:mode==='selected café'?{key:chosen}:null,
   currentZone:mode==='West study'?STUDY_ZONE_ID:'plaza',$:id=>{assert.equal(id,'#signInLink');return signInLink;}});
  const regionSource=source.slice(source.indexOf('function canonicalPath()'),source.indexOf('function showDialog('));
  vm.runInContext(regionSource,context);context.updateSignIn();
  const signIn=new URL(signInLink.href,'https://example.test');
  assert.equal(signIn.pathname,'/signin-with-chatgpt');
  const returnTo=new URL(signIn.searchParams.get('return_to'),signIn.origin);
  assert.equal(returnTo.origin,signIn.origin);assert.equal(returnTo.pathname,'/city/interior/');
  context.location.search=returnTo.search;context.resetStartupLocation();
  assert.equal(new URLSearchParams(context.location.search).has('entry'),false);
  await context.selectFromURL();
  assert.equal(calls[0].region.id,'pangyo-west','an explicit west sign-in must not drop the user into the east plaza');
  assert.equal(calls[0].options.zoneId,'plaza','login does not initiate an indoor movement');
  assert.equal(calls[0].options.destination?.key,mode==='selected café'?chosen:undefined);
  context.resetStartupLocation();await context.selectFromURL();
  assert.equal(calls[1].region.id,'pangyo-east','ordinary reload still defaults to the East plaza');
  assert.doesNotMatch(context.canonicalPath(),/entry=/,'copied links and runtime history never carry the sign-in hint');
 });
}
test('unrecognized sign-in return hints cannot select an invalid destination',async()=>{
 const {context,calls}=setup('?cafe=https%3A%2F%2Fexample.test%2F&region=unknown&entry=signin&zone=study');
 context.resetStartupLocation();await context.selectFromURL();
 assert.equal(context.location.search,'?region=pangyo-east');assert.equal(calls[0].region.id,'pangyo-east');
 assert.equal(calls[0].options.destination,null);assert.equal(calls[0].options.zoneId,'plaza');
});

test('fresh plaza has no retired marketing card and retains only the hidden internal entry proxy',()=>{
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/id="welcome(?:Card|Note)"|광장 대화 참여하기/);
 assert.match(html,/<button id="joinButton" type="button" hidden disabled>참여 안내<\/button>/);
 assert.match(html,/id="participationRetry"[^>]+hidden/);
 assert.match(source,/\$\('#joinButton'\)\.onclick=requestParticipation/);
 assert.match(source,/\$\('#composerJoin'\)\.onclick=\(\)=>\$\('#joinButton'\)\.click\(\)/);
});

test('confirmed participation retires the large opt-in notice without hiding earlier privacy or recovery guidance',()=>{
 const text=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 const css=fs.readFileSync(new URL('../../public/city/interior/room.css',import.meta.url),'utf8');
 const start=text.indexOf('function updateParticipationNotice('),end=text.indexOf('function renderConnection(',start);
 assert.ok(start>=0&&end>start);assert.match(text,/updateParticipationNotice\(confirmedRoster\);/);
 assert.match(css,/\.participation-notice\[hidden\]\{display:none\}/);
 const events=[],retry={},unrelated={},notice={hidden:false,contains:node=>node===retry};
 const document={hidden:false,activeElement:retry};
 const people={focus(options){assert.equal(options.preventScroll,true);assert.equal(notice.hidden,false);document.activeElement=people;events.push('focus');}};
 const nodes={'#participationNotice':notice,'#peopleButton':people};
 const ctx=vm.createContext({document,$:key=>nodes[key]});
 vm.runInContext(text.slice(start,end),ctx);
 ctx.updateParticipationNotice(false);assert.equal(notice.hidden,false);assert.deepEqual(events,[]);
 ctx.updateParticipationNotice(true);assert.equal(notice.hidden,true);assert.equal(document.activeElement,people);
 ctx.updateParticipationNotice(true);assert.deepEqual(events,['focus']);
 document.activeElement=unrelated;ctx.updateParticipationNotice(false);assert.equal(notice.hidden,false);assert.equal(document.activeElement,unrelated);
 ctx.updateParticipationNotice(true);assert.equal(notice.hidden,true);assert.deepEqual(events,['focus']);
});

test('an explicit west map café link starts catalog and scene without waiting for room availability',async()=>{
 const key=REGIONS[1].cafeIds[0];
 const {context}=setup('?cafe='+encodeURIComponent(key)+'&entry=map');
 const requests=[];
 const deferred=()=>{let resolve;const pending=new Promise(r=>{resolve=r;});return {resolve,pending};};
 const room=deferred(),catalog=deferred(),scene=deferred();
 Object.assign(context,{
  initScene(){requests.push(['scene']);return scene.pending;},
  chooseRegion(region,opts){requests.push(['room',region.id,opts.historyMode]);return room.pending;},
  loadCatalog(opts){assert.equal(opts.initial,true);assert.equal(opts.scenePromise,scene.pending);requests.push(['catalog',context.location.search]);return catalog.pending;},
  navigator:{onLine:true},
  pauseConnection(){assert.fail('an online visit must not be paused');},
 });
 vm.runInContext(source.slice(source.indexOf('async function init(){'),source.indexOf('\ninit();')),context);
 const start=context.init();
 try{
  assert.deepEqual(requests,[['scene'],['room','pangyo-west','none'],['catalog','?cafe='+encodeURIComponent(key)]]);
 }finally{
  room.resolve();catalog.resolve();scene.resolve();await start;
 }
});

test('copy control names and copies the general East plaza, not the current private room context',async()=>{
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 const label=html.match(/id="copyRoomLink"[^>]*>[\s\S]*?<\/button>/)?.[0];
 assert.match(label,/동판교 광장 링크 복사/);assert.doesNotMatch(label,/현재 위치/);
 const field={hidden:true,readOnly:true,select(){this.selections=(this.selections||0)+1;}},button={},dialog={open:true},copied=[],notices=[];
 assert.match(html,/<input\b(?=[^>]*id="roomLinkFallback")(?=[^>]*readonly)(?=[^>]*hidden)[^>]*>/);
 let restricted=false;
 const context=vm.createContext({entrySurfaceRevision:0,document:{hidden:false},selectedRegion:REGIONS[1],currentZone:STUDY_ZONE_ID,location:{origin:'https://preview.example'},
 canonicalPath:()=>'/city/interior/?region=pangyo-west&zone=study',URL,
 navigator:{clipboard:{async writeText(url){if(restricted)throw new Error('clipboard denied');copied.push(url);}}},
 $:id=>({'#copyRoomLink':button,'#settingsDialog':dialog,'#roomLinkFallback':field}[id]),toast:notice=>notices.push(notice),showDialog:()=>assert.fail('general link does not need a region selection')});
 const handler=source.slice(source.indexOf('let roomLinkCopyAttempt='),source.indexOf('function stopSound('));
 vm.runInContext(handler,context);
 await button.onclick();
 assert.deepEqual(copied,['https://preview.example/city/interior/']);assert.equal(field.hidden,true);
 context.selectedRegion=null;restricted=true;await button.onclick();await button.onclick();
 assert.equal(field.value,copied[0]);assert.equal(field.hidden,false);assert.equal(field.selections,2);
 assert.match(notices.at(-1),/직접 복사/);
 restricted=false;await button.onclick();assert.equal(field.hidden,true);
 restricted=true;dialog.open=false;await button.onclick();assert.equal(field.hidden,true);assert.equal(field.selections,2);
});

test('delayed clipboard results cannot steal focus after settings reopen or replace a newer attempt',async()=>{
 const requests=[],notices=[],button={},dialog={open:true},field={hidden:true,select(){this.focused=true;}};
 const c=vm.createContext({entrySurfaceRevision:1,document:{hidden:false},URL,location:{origin:'https://preview.example'},
  navigator:{clipboard:{writeText:()=>new Promise((resolve,reject)=>requests.push({resolve,reject}))}},
  $:id=>({'#copyRoomLink':button,'#settingsDialog':dialog,'#roomLinkFallback':field}[id]),toast:v=>notices.push(v)});
 const start=source.indexOf('let roomLinkCopyAttempt=');
 vm.runInContext(source.slice(start<0?source.indexOf("$('#copyRoomLink').onclick="):start,source.indexOf('function stopSound(')),c);
 const former=button.onclick();dialog.open=false;c.entrySurfaceRevision++;dialog.open=true;
 requests[0].reject(Error('denied'));await former;
 assert.equal(field.hidden,true);assert.equal(field.focused,undefined);assert.deepEqual(notices,[]);
 const older=button.onclick(),newer=button.onclick();requests[2].resolve();await newer;requests[1].reject(Error('denied'));await older;
 assert.equal(field.hidden,true);assert.equal(field.focused,undefined);assert.deepEqual(notices,['동판교 광장 링크를 복사했어요.']);
 const hidden=button.onclick();c.document.hidden=true;requests[3].reject(Error('denied'));await hidden;
 assert.equal(field.hidden,true);assert.equal(field.focused,undefined);assert.equal(notices.length,1);
});
