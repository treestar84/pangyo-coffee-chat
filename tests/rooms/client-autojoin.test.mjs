import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {RoomConnection} from '../../public/city/interior/room-network.js';
import {phonePresenceSummary,phonePeopleEntry} from '../../public/city/interior/room-phone.js';
import {RegionAutoJoin} from '../../public/city/interior/room-autojoin.js';
import {NICKNAME_STORAGE_KEY,normalizeNickname,randomNickname,readNicknameSetting,saveNicknameSetting} from '../../public/city/interior/room-profile.js';
import {nickname as serverNickname} from '../../lib/rooms/core.mjs';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
function fixture(){
 const frames=new Map(),joins=[],errors=[];let id=0;
 const state={visible:true,online:true,scene:true,notice:true,auth:true,dialog:false,session:false,joining:false,outstanding:false};
 const gate=new RegionAutoJoin({frame:fn=>{frames.set(++id,fn);return id;},cancelFrame:id=>frames.delete(id),canJoin:({deliberate})=>state.visible&&state.online&&state.scene&&state.notice&&state.auth&&!state.dialog&&!state.phone&&!state.session&&!state.joining&&(!state.outstanding||deliberate),join:async context=>{joins.push(context);},onError:e=>errors.push(e)});
 const frame=async()=>{const pending=[...frames.values()];frames.clear();for(const fn of pending)await fn();};
 return {gate,state,joins,errors,frames,frame,paint:async()=>{await frame();await frame();}};
}
test('one explicit activation waits for two frames and attempts once',async()=>{
 const f=fixture();f.gate.select('east');f.gate.observe('ready');assert.equal(f.frames.size,0);
 assert.equal(f.gate.request(),true);assert.equal(f.joins.length,0);
 await f.frame();assert.equal(f.joins.length,0);await f.frame();assert.equal(f.joins.length,1);
 for(let i=0;i<4;i++){f.gate.observe('ready');await f.paint();}assert.equal(f.joins.length,1);
});
test('guest, checking, hidden, offline, obscured notice, modal and unavailable scene cannot publish',async()=>{
 for(const state of ['guest','checking']){const f=fixture();f.gate.select('east');f.gate.observe(state);await f.paint();assert.equal(f.joins.length,0,state);}
 for(const key of ['visible','online','scene','notice','auth','dialog']){const f=fixture();f.gate.select('east');f.gate.observe('ready');const value=f.state[key];f.state[key]=!value;
 assert.equal(f.gate.request(),false,key);await f.paint();assert.equal(f.joins.length,0,key);
 f.state[key]=value;f.gate.observe('ready');await f.paint();assert.equal(f.joins.length,0,key);
 assert.equal(f.gate.request(),true,key);await f.paint();assert.equal(f.joins.length,1,key);}
});
test('hiding between either paint callback and POST cancels explicit activation instead of resuming it later',async()=>{
 for(const afterFirst of [false,true]){const f=fixture();f.gate.select('east');f.gate.observe('ready');f.gate.request();if(afterFirst)await f.frame();f.state.visible=false;f.gate.pause();await f.paint();assert.equal(f.joins.length,0);f.state.visible=true;f.gate.observe('ready');await f.paint();assert.equal(f.joins.length,0);f.gate.request();await f.paint();assert.equal(f.joins.length,1);}
});
test('explicit leave persists across every region selection, ready, pause, and restore until deliberate reentry',async()=>{
 const f=fixture();f.gate.select('east');f.gate.observe('ready');f.gate.request();await f.frame();f.gate.leave();for(const region of ['west','east','west']){f.gate.select(region);f.gate.observe('ready');f.gate.pause();f.gate.observe('ready');await f.paint();}assert.equal(f.joins.length,0);assert.equal(f.gate.suppressed,true);f.gate.request();await f.paint();assert.equal(f.joins.length,1);assert.equal(f.joins[0].region,'west');
});
test('changing regions fences an explicit activation queued for the earlier region',async()=>{
 const f=fixture();f.gate.select('east');f.gate.observe('ready');f.gate.request();await f.frame();f.gate.select('west');f.gate.observe('checking');await f.paint();f.gate.observe('ready');await f.paint();assert.equal(f.joins.length,0);f.gate.request();await f.paint();assert.deepEqual(f.joins.map(j=>j.region),['west']);
});
test('loss of identity or lease expires queued entry and requires deliberate authenticated reentry',async()=>{
 for(const state of ['guest','expired']){const f=fixture();f.gate.select('east');f.gate.observe('ready');f.gate.request();await f.frame();f.gate.observe(state);await f.paint();f.gate.observe('ready');await f.paint();assert.equal(f.joins.length,0);f.gate.request();await f.paint();assert.equal(f.joins.length,1);}
});
test('failed attempt never loops despite repeated ready callbacks; retry is deliberate',async()=>{
 const f=fixture();f.gate.join=async context=>{f.joins.push(context);throw Error('room full');};f.gate.select('east');f.gate.observe('ready');f.gate.request();await f.paint();assert.equal(f.errors.length,1);for(let i=0;i<5;i++){f.gate.observe('ready');await f.paint();}assert.equal(f.joins.length,1);f.gate.request();await f.paint();assert.equal(f.joins.length,2);
});
test('uncertain receipt holds across region changes; deliberate reconciliation alone may reuse it',async()=>{
 const f=fixture();f.gate.select('east');f.gate.observe('ready');f.gate.request();await f.paint();f.state.outstanding=true;f.gate.hold();f.gate.select('west');f.gate.observe('ready');await f.paint();assert.equal(f.joins.length,1);f.gate.request();await f.paint();assert.equal(f.joins.length,2);assert.equal(f.joins[1].region,'west');
});
test('repeated deliberate activation during the two-frame window cannot reset or duplicate the join',async()=>{
 const f=fixture();f.gate.select('east');f.gate.observe('ready');f.gate.request();await f.frame();assert.equal(f.frames.size,1);
 for(let i=0;i<4;i++){f.gate.request();f.gate.observe('ready');}assert.equal(f.frames.size,1);await f.frame();assert.equal(f.joins.length,1);
});
test('every generated Korean combination is server-safe, distinct and within the length bound',()=>{
 const names=new Set();for(let i=0;i<12;i++)for(let j=0;j<12;j++){let call=0;const name=randomNickname(()=>((call++?j:i)+.1)/12);assert.equal(normalizeNickname(name),name);assert.equal(serverNickname(name),name);assert.ok([...name].length<=20);names.add(name);}assert.equal(names.size,144);
});
test('saved editable nickname survives reload and unavailable storage remains safe',()=>{
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};const first=readNicknameSetting(storage,()=>0);assert.equal(values.get(NICKNAME_STORAGE_KEY),first);assert.equal(saveNicknameSetting(storage,'  별똥별  만두  '),true);assert.equal(readNicknameSetting(storage,()=>.99),'별똥별 만두');const denied={getItem(){throw Error('denied');},setItem(){throw Error('denied');}};assert.equal(readNicknameSetting(denied,()=>0),first);assert.equal(saveNicknameSetting(denied,'춤추는 만두'),false);assert.equal(saveNicknameSetting(storage,'@invalid'),false);assert.equal(readNicknameSetting(storage),'별똥별 만두');
});
test('nickname normalization mirrors server rejection, Unicode contact forms and threat/address screening',()=>{
 for(const value of ['좋은 별명','  좋은　별명 ','ＡＢ 만두','만두_대장','공원로 123','공원로_123','123_Main_St','telegram_me','kill_you','죽일거야','인스타 친구','010_1234_5678','٠١٠_١٢٣٤_٥٦٧٨','카톡 친구','DM 친구','@name','\u200b별명','별명\n','a','a'.repeat(21),'가'.repeat(20),'___',null,{}]){let expected;try{expected=serverNickname(value);}catch{expected=null;}assert.equal(normalizeNickname(value),expected,JSON.stringify(value));}
});
test('integration requires painted visible notice and real renderer readiness; no sign-in, chat or location side effects',()=>{
 const gate=source.slice(source.indexOf('const autoJoin='),source.indexOf('function icon('));assert.match(gate,/!document.hidden&&navigator.onLine/);assert.match(gate,/!!scene&&!sceneFailed&&!sceneStarting/);assert.match(gate,/!\$\('#fallbackRoom'\).hidden/);assert.match(gate,/rect.bottom<=innerHeight/);assert.match(gate,/rect.right<=innerWidth/);assert.match(gate,/!network.outstandingJoin\|\|deliberate/);assert.match(source,/finally\{if\(token===sceneLoadGeneration\).*autoJoin.observe\(network.state\)/);
 const join=source.slice(source.indexOf('async function joinRegion()'),source.indexOf('function renderAvatarSharing()'));assert.match(join,/network.join\(avatar,nickname\)/);assert.match(join,/autoJoin.leave\(\);network.leave\(\)/);assert.doesNotMatch(join,/network.send\(|geolocation|\.click\(|location\.href\s*=/);assert.match(html,/id="participationNotice"/);assert.match(html,/참여하면 닉네임·아바타·가상 이동이 이 지역에 보여요/);assert.doesNotMatch(html,/자동 참여|자동으로 참여/);
});

test('a pending deliberate activation is discarded if the connection becomes unavailable',async()=>{for(const state of ['checking','offline','paused']){const f=fixture();f.gate.select('east');f.gate.observe('ready');f.gate.request();await f.frame();f.gate.observe(state);await f.frame();assert.equal(f.joins.length,0,state);f.gate.observe('ready');f.gate.request();await f.paint();assert.equal(f.joins.length,1,'deliberate retry remains allowed');}});

test('phone opening cancels either paint stage and closing does not resume a canceled entry',async()=>{
 for(const afterFirst of [false,true]){const f=fixture();f.gate.select('east');f.gate.observe('ready');f.gate.request();if(afterFirst)await f.frame();f.state.phone=true;f.gate.pause();await f.paint();f.gate.observe('ready');await f.paint();assert.equal(f.joins.length,0);f.state.phone=false;f.gate.observe('ready');await f.paint();assert.equal(f.joins.length,0);f.gate.request();await f.paint();assert.equal(f.joins.length,1);}
});

test('open room phone does not tell its unjoined visitor to wait for automatic presence',async()=>{
 const f=fixture();f.gate.select('east');f.gate.observe('ready');await f.frame();
 assert.match(source,/room-phone-open',\(\)=>\{autoJoin\.pause\(\)/);
 f.state.phone=true;f.gate.pause();f.gate.observe('ready');await f.paint();
 assert.equal(f.joins.length,0);
 const view={state:f.gate.state,hasSession:false,hasPendingJoin:false};
 assert.equal(phonePresenceSummary(view).label,'아직 참여하지 않았어요');
 assert.equal(phonePeopleEntry(view).label,'나도 여기 있기');
 assert.match(phonePeopleEntry(view).note,/닉네임·아바타·가상 이동/);
 // This is the same deliberate action after the existing menu-close handoff,
 // not a transport or a sign-in issued by rendering the phone.
 f.state.phone=false;assert.equal(f.gate.request(),true);await f.paint();assert.equal(f.joins.length,1);
});

test('regional authenticated startup, navigation and restored document stay private until a fresh explicit join',async()=>{
 for(const lifecycle of ['startup','reload','history restore','return from background','region switch','open 2D guide']){
  const f=fixture();
  f.gate.select('east');
  if(lifecycle==='history restore'||lifecycle==='return from background'){f.gate.pause();f.gate.select('east');}
  if(lifecycle==='region switch')f.gate.select('west');
  if(lifecycle==='open 2D guide'){f.state.scene=false;f.gate.observe('ready');await f.paint();f.state.scene=true;}
  for(let i=0;i<3;i++){f.gate.observe('ready');await f.paint();}
  assert.equal(f.joins.length,0,lifecycle+' must not publish the visitor');
  assert.equal(f.gate.request(),true,lifecycle+' still allows a one-step explicit entry');
  await f.paint();
  assert.deepEqual(f.joins.map(x=>x.region),[lifecycle==='region switch'?'west':'east'],lifecycle);
 }
});

test('the real top-level button and restoration handlers yield one consented POST, no implicit join or greeting',async()=>{
 const calls=[],handlers={},elements=new Map(),frames=new Map();let ticket=0;
 const $=selector=>{
  if(selector==='dialog[open]')return null;
  if(!elements.has(selector))elements.set(selector,{hidden:selector==='#fallbackRoom',textContent:'',getBoundingClientRect:()=>({top:12,left:12,bottom:60,right:320,width:308,height:48})});
  return elements.get(selector);
 };
 const cut=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 const avatar={color:'mint',hair:'short',accessory:'none'},nickname='테스트 별명';
 let c;
 const network=new RoomConnection({
  onState:state=>{c.authKnown=state==='ready'||state==='live'||!!network.sessionId;c.gate.observe(state);},
  fetcher:async(url,{method,body})=>{
   calls.push({url,method,...body&&{body:JSON.parse(body)}});
   const cafeId=url.match(/rooms\/([^/?]+)/)?.[1];
   const data=url.endsWith('/join')?{cafeId,sessionId:'local-fixture',self:{pose:{zoneId:'plaza',zoneEpoch:0,x:0,z:17},avatar,label:nickname},participants:[],messages:[],occupancy:1}:{};
   return {ok:true,status:200,json:async()=>data};
  },
  uuid:()=> 'fixture-determined-request-id',
 });
 network.schedule=()=>{};
 c=vm.createContext({$,RegionAutoJoin,network,avatar,nickname,selectedRegion:{id:'east'},authKnown:false,selectionGeneration:0,avatarSelectionRevision:0,
  window:{addEventListener:(name,fn)=>handlers[name]=fn},document:{hidden:false,body:{classList:{contains:()=>false}},addEventListener:(name,fn)=>handlers[name]=fn},navigator:{onLine:true},innerHeight:600,innerWidth:320,getComputedStyle:()=>({visibility:'visible'}),
  requestAnimationFrame:fn=>{frames.set(++ticket,fn);return ticket;},cancelAnimationFrame:id=>frames.delete(id),scene:{},sceneFailed:false,sceneStarting:false,audioWanted:false,pauseConnection(){},leaveForMap(){},zoneBusy:false,mobileLayout:{matches:false},clearShared(){},
  renderConnection:state=>c.gate.observe(state),showDialog:id=>calls.push({dialog:id}),participateFromPeople(){},
 });
 vm.runInContext(cut('const autoJoin=','function icon(')+';globalThis.gate=autoJoin;',c);
 vm.runInContext(cut('async function joinRegion()','function renderAvatarSharing()'),c);
 vm.runInContext(cut('function resumeConnection()',"window.addEventListener('popstate'"),c);
 const paint=async()=>{for(let i=0;i<3;i++){const list=[...frames.values()];frames.clear();for(const fn of list)await fn();}};
 try{
  // Same production gate is called by selection/reload, visibility and persisted pageshow.
  c.gate.select('east');await network.select('east');await paint();
  await handlers.pageshow({persisted:true});await Promise.resolve();await new Promise(setImmediate);await paint();
  handlers.visibilitychange();await new Promise(setImmediate);await paint();
  c.selectedRegion={id:'west'};c.gate.select('west');await network.select('west');await paint();
  assert.equal(calls.some(x=>x.method==='POST'),false);
  assert.match(html,/<button id="participationRetry"[^>]*aria-describedby="participationScope"/);
  vm.runInContext('sceneStarting=true;',c);
  await $('#participationRetry').onclick();await paint();
  assert.equal(calls.some(x=>x.method==='POST'),false);
  assert.match($('#participationStatus').textContent,/화면이 열린 뒤/);
  vm.runInContext('sceneStarting=false;',c);
  c.gate.observe('ready');await paint();assert.equal(calls.some(x=>x.method==='POST'),false);
  await $('#participationRetry').onclick();await $('#participationRetry').onclick();await paint();
  assert.deepEqual(calls.filter(x=>x.method==='POST').map(x=>x.url),['/api/rooms/west/join']);
  assert.equal(network.sessionId,'local-fixture');assert.equal(calls.find(x=>x.method==='POST').body.share,true);
 }finally{network.invalidate();}
});

test('an unjoined greeting shortcut can show the consent dialog but cannot publish participation',()=>{
 const starts=[];
 const network={state:'ready',sessionId:null};
 const c=vm.createContext({network,$:()=>({click:()=>starts.push('guest login step')}),peopleEntryBlocked:()=>false,showDialog:id=>starts.push(id)});
 vm.runInContext(source.slice(source.indexOf('function beginRegionalGreeting()'),source.indexOf('function greetPerson(')),c);
 assert.equal(c.beginRegionalGreeting(),false);
 assert.deepEqual(starts,['joinDialog']);
 network.state='guest';assert.equal(c.beginRegionalGreeting(),false);
 assert.deepEqual(starts,['joinDialog','guest login step']);
});

async function entryFixture(){
 const calls=[],dialogs=[],handlers={},elements=new Map(),frames=new Map();let ticket=0,read=0,recover;
 const $=selector=>{
  if(selector==='dialog[open]')return c?.currentOpen||null;
  if(!elements.has(selector))elements.set(selector,{hidden:selector==='#fallbackRoom',textContent:'',getBoundingClientRect:()=>({top:12,left:12,bottom:60,right:320,width:308,height:48})});
  return elements.get(selector);
 };
 const cut=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 const avatar={color:'mint',hair:'short',accessory:'none'},nickname='테스트 별명';
 let c;
 const network=new RoomConnection({
  onState:state=>{c.authKnown=state==='ready'||state==='live'||!!network.sessionId;c.gate.observe(state);},
  fetcher:async(url,{method,body})=>{
   calls.push({url,method,...body&&{body:JSON.parse(body)}});
   const cafeId=url.match(/rooms\/([^/?]+)/)?.[1];
   const data=url.endsWith('/join')?{cafeId,sessionId:'local-fixture',self:{pose:{zoneId:'plaza',zoneEpoch:0,x:0,z:17},avatar,label:nickname},participants:[],messages:[],occupancy:1}:{};
   if(method==='GET'){
    const response=++read===1?{status:503}:await new Promise(resolve=>{recover=resolve;});
    const {status,preflightRoom=cafeId}=response;
    return {ok:status===200,status,json:async()=>status===200?{authenticated:true,cafeId:preflightRoom,joinRequired:true}:{error:'fixture failure'}};
   }
   return {ok:true,status:200,json:async()=>data};
  },
  uuid:()=> 'fixture-determined-request-id',
 });
 network.schedule=()=>{};
 c=vm.createContext({$,RegionAutoJoin,network,avatar,nickname,selectedRegion:{id:'pangyo-west'},authKnown:false,selectionGeneration:0,walkRequest:0,entrySurfaceRevision:0,avatarSelectionRevision:0,
  window:{addEventListener:(name,fn)=>handlers[name]=fn},document:{hidden:false,body:{classList:{contains:()=>false}},addEventListener:(name,fn)=>handlers[name]=fn},navigator:{onLine:true},innerHeight:600,innerWidth:320,getComputedStyle:()=>({visibility:'visible'}),
  requestAnimationFrame:fn=>{frames.set(++ticket,fn);return ticket;},cancelAnimationFrame:id=>frames.delete(id),scene:{},sceneFailed:false,sceneStarting:false,audioWanted:false,pauseConnection(){},leaveForMap(){},zoneBusy:false,mobileLayout:{matches:false},clearShared(){},
  renderConnection:state=>c.gate.observe(state),showDialog:id=>dialogs.push(id),participateFromPeople(){},
 });
 vm.runInContext(cut('const autoJoin=','function icon(')+';globalThis.gate=autoJoin;',c);
 vm.runInContext(cut('async function joinRegion()','function renderAvatarSharing()'),c);
 c.document.body.id='body';
 c.document.activeElement=$('#participationRetry');
 c.gate.select(c.selectedRegion.id);await network.select(c.selectedRegion.id);
 assert.equal(network.state,'error');
 const paint=async()=>{for(let i=0;i<3;i++){const list=[...frames.values()];frames.clear();for(const fn of list)await fn();}};
 return {$,c,network,calls,dialogs,paint,recover:(status,preflightRoom)=>recover({status,preflightRoom})};
}

test('the first deliberate presence click completes a recovered same-region preflight only once',async()=>{
 const f=await entryFixture();
 try{
  const click=f.$('#participationRetry').onclick();
  assert.deepEqual(f.calls.map(x=>x.method),['GET','GET']);
  await f.$('#participationRetry').onclick();
  await f.paint();assert.equal(f.calls.some(x=>x.method==='POST'),false);
  f.recover(200);await click;await f.paint();
  assert.deepEqual(f.calls.map(x=>[x.method,x.url]),[
   ['GET','/api/rooms/pangyo-west'],['GET','/api/rooms/pangyo-west'],['POST','/api/rooms/pangyo-west/join'],
  ]);
  assert.equal(f.calls[2].body.share,true);assert.equal(f.network.sessionId,'local-fixture');
 }finally{f.network.invalidate();}
});

test('a current preflight guest response immediately shows the existing login step, without sign-in or a presence write',async()=>{
 for(const status of [401,403]){
  const f=await entryFixture();
  try{
   const click=f.$('#participationRetry').onclick();f.recover(status);await click;await f.paint();
   assert.deepEqual(f.dialogs,['joinDialog']);assert.deepEqual(f.calls.map(x=>x.method),['GET','GET']);
   assert.equal(f.network.sessionId,null);
  }finally{f.network.invalidate();}
 }
});

test('failed, interrupted or no-longer-current preflight cannot replay the old participation click',async()=>{
 for(const scenario of ['503','region','background','focus','dialog','interrupted surface','graphics','mismatched readback']){
  const f=await entryFixture();
  try{
   const click=f.$('#participationRetry').onclick();
   if(scenario==='region'){f.c.selectedRegion={id:'pangyo-east'};f.c.selectionGeneration++;f.network.invalidate();}
   if(scenario==='background'){f.c.document.hidden=true;f.network.suspend('paused');}
   if(scenario==='focus')f.c.document.activeElement={id:'different-control'};
   if(scenario==='dialog')f.c.currentOpen={id:'different-dialog'};
   if(scenario==='interrupted surface')f.c.entrySurfaceRevision++;
   if(scenario==='graphics')f.c.sceneStarting=true;
   f.recover(scenario==='503'?503:scenario==='dialog'?401:200,scenario==='mismatched readback'?'pangyo-east':undefined);await click;await f.paint();
   assert.equal(f.calls.some(x=>x.method==='POST'),false,scenario);
   assert.deepEqual(f.dialogs,[],scenario);
   if(scenario==='graphics')assert.match(f.$('#participationStatus').textContent,/화면이 열린 뒤/);
  }finally{f.network.invalidate();}
 }
});

async function detachedJoinFixture(destination,{keepRequest=false,verifyStatus=200}={}){
 const calls=[],frames=[],nodes=new Map();
 let resolveVerification,verifyStarted;
 const verification=new Promise(resolve=>resolveVerification=resolve);
 const started=new Promise(resolve=>verifyStarted=resolve);
 let sequence=0,first=true,verify=true,gateAvailable=true;
 const avatar={color:'mint',hair:'short',accessory:'none'},nickname='테스트 별명';
 const network=new RoomConnection({uuid:()=> 'fixture-request-'+(++sequence),fetcher:async(url,{method,body})=>{
  const key=url.match(/rooms\/([^/?]+)/)?.[1],payload=body&&JSON.parse(body);
  calls.push({method,url,body:payload});
  if(url.endsWith('/join')&&first){first=false;throw Error('unknown result');}
  if(url.endsWith('/join')&&verify){verify=false;verifyStarted();await verification;if(verifyStatus!==200)return {ok:false,status:verifyStatus,json:async()=>({error:'fixture offline'})};}
  const data=url.endsWith('/join')?{cafeId:key,sessionId:'fake-'+key,self:{pose:{zoneId:'plaza',zoneEpoch:0,x:0,z:17},avatar,label:nickname},participants:[],messages:[],occupancy:1}:
   {authenticated:true,cafeId:key,joinRequired:true};
  return {ok:true,status:200,json:async()=>data};
 }});
 network.schedule=()=>{};
 await network.select('pangyo-east');await assert.rejects(network.join(avatar,nickname));
 const old=network.outstandingJoin;
 assert.ok(old?.body?.requestId);
 if(keepRequest)assert.deepEqual(network.joinRequest,old.body);
 else{await network.select(destination);assert.equal(network.joinRequest,null);}
 const node=id=>{if(id==='dialog[open]')return null;if(!nodes.has(id))nodes.set(id,{open:false,hidden:false,textContent:''});return nodes.get(id);};
 const autoJoin=new RegionAutoJoin({frame:fn=>frames.push(fn),canJoin:()=>gateAvailable,join:()=>ctx.joinRegion()});
 const ctx=vm.createContext({network,autoJoin,avatar,nickname,authKnown:true,selectedRegion:{id:destination},selectionGeneration:0,walkRequest:0,entrySurfaceRevision:0,avatarSelectionRevision:0,
  navigator:{onLine:true},document:{hidden:false,body:{classList:{contains:()=>false}}},$:node,scene:{},sceneFailed:false,sceneStarting:false,mobileLayout:{matches:false},
  renderConnection:state=>autoJoin.observe(state),showDialog(){},participateFromPeople(){}});
 autoJoin.select(destination);autoJoin.observe(network.state);
 vm.runInContext(source.slice(source.indexOf('async function joinRegion()'),source.indexOf('function renderAvatarSharing()')),ctx);
 const paint=async()=>{while(frames.length)await frames.shift()();};
 return {network,ctx,node,old,calls,paint,started,closeGate:()=>{gateAvailable=false;},release:()=>resolveVerification()};
}
for(const destination of ['pangyo-west','pangyo-east'])test('detached entry confirmation cannot publish a fresh join · '+destination,async t=>{
 const f=await detachedJoinFixture(destination);
 t.after(()=>{f.release();f.network.invalidate();});
 const click=f.node('#participationRetry').onclick;
 const confirmation=click();const frameWork=f.paint();await f.started;
 const repeat=click();f.release();await Promise.all([confirmation,frameWork,repeat]);await f.paint();
 const posts=()=>f.calls.filter(c=>c.method==='POST');
 assert.deepEqual(posts().map(c=>c.url),['/api/rooms/pangyo-east/join','/api/rooms/pangyo-east/join','/api/rooms/pangyo-east/leave'],'confirm and clean up only the prior exact request');
 assert.deepEqual(posts()[1].body,posts()[0].body);
 assert.equal(f.network.sessionId,null);assert.equal(f.network.outstandingJoin,null);
 assert.match(f.node('#participationStatus').textContent,/참여하려면.*직접/);
 const newEntry=click();await f.paint();await newEntry;
 assert.equal(posts().length,4);assert.equal(posts()[3].url,'/api/rooms/'+destination+'/join');
 assert.notEqual(posts()[3].body.requestId,f.old.body.requestId);
 assert.equal(f.network.sessionId,'fake-'+destination);
});


test('an attached same-view retry still confirms the same entry without an extra cleanup',async t=>{
 const f=await detachedJoinFixture('pangyo-east',{keepRequest:true});
 t.after(()=>{f.release();f.network.invalidate();});
 const confirm=f.node('#participationRetry').onclick(),painting=f.paint();await f.started;f.release();await confirm;await painting;
 const posts=f.calls.filter(c=>c.method==='POST');
 assert.deepEqual(posts.map(c=>c.url),['/api/rooms/pangyo-east/join','/api/rooms/pangyo-east/join']);
 assert.deepEqual(posts.map(c=>c.body.requestId),[f.old.body.requestId,f.old.body.requestId]);
 assert.equal(f.network.sessionId,'fake-pangyo-east');assert.equal(f.network.outstandingJoin,null);
});
test('failed detached verification never starts a fresh join or drops the exact pending intent',async t=>{
 const f=await detachedJoinFixture('pangyo-west',{verifyStatus:503});
 t.after(()=>{f.release();f.network.invalidate();});
 const confirmation=f.node('#participationRetry').onclick(),painting=f.paint();await f.started;f.release();await confirmation;await painting;
 const posts=f.calls.filter(c=>c.method==='POST');
 assert.deepEqual(posts.map(c=>c.url),['/api/rooms/pangyo-east/join','/api/rooms/pangyo-east/join']);
 assert.deepEqual(posts.map(c=>c.body.requestId),[f.old.body.requestId,f.old.body.requestId]);
 assert.equal(f.network.sessionId,null);assert.deepEqual(f.network.outstandingJoin,f.old);
 assert.match(f.node('#participationStatus').textContent,/결과를 확인하지 못했어요/);
});


test('detached result checking still obeys the existing participation frame gate',async t=>{
 const f=await detachedJoinFixture('pangyo-west');
 t.after(()=>{f.release();f.network.invalidate();});
 await f.node('#participationRetry').onclick();
 f.closeGate();await f.paint();
 assert.deepEqual(f.calls.filter(c=>c.method==='POST').map(c=>c.url),['/api/rooms/pangyo-east/join']);
 assert.deepEqual(f.network.outstandingJoin,f.old);
 assert.equal(f.network.sessionId,null);
});

test('a fresh explicit People entry reaches the roster after matching join only; detached or stale results stay put',async()=>{
 const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('async function requestParticipation('),source.indexOf("$('#peopleJoin').onclick="));
 for(const mode of ['matching','old region','old selection','walk changed','other panel','uncertain result','wrong identity','expired','hidden','plain entry','canceled']){
  const frames=[],shown=[],launcher={}, selectedRegion={id:'east'},network={state:'ready',cafeId:'east',serverNow:()=>20,selfExpiresAt:50};
  let complete;const joining=new Promise(r=>complete=r);
  const autoJoin=new RegionAutoJoin({frame:cb=>frames.push(cb),canJoin:()=>true,join:()=>joining});
  autoJoin.select('east');autoJoin.observe('ready');
  const ctx={network,selectedRegion,selectionGeneration:2,walkRequest:0,entrySurfaceRevision:0,autoJoin,authKnown:true,
   navigator:{onLine:true},document:{hidden:false},$:key=>key==='#peopleButton'?launcher:key==='dialog[open]'?null:{open:false},
   renderConnection(){},showDialog(name,opts){shown.push({name,trigger:opts.returnFocus});}};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  await ctx.requestParticipation(mode==='plain entry'?undefined:{showJoinedPeople:true});
  assert.equal(shown.length,0,mode);assert.equal(frames.length,1,mode);
  frames.shift()();const pending=frames.shift()();
  const receipt={cafeId:'east',sessionId:'s',self:{id:'s',own:true}};
  network.sessionId='s';network.state='live';
  if(mode==='old region')ctx.selectedRegion={id:'west'};
  if(mode==='old selection')ctx.selectionGeneration++;
  if(mode==='other panel')ctx.entrySurfaceRevision++;
  if(mode==='walk changed')ctx.walkRequest++;
  if(mode==='wrong identity')receipt.self.id='peer';
  if(mode==='expired')network.selfExpiresAt=20;
  if(mode==='hidden')ctx.document.hidden=true;
  if(mode==='canceled')autoJoin.cancel();
  complete(mode==='uncertain result'?true:receipt);await pending;
  assert.deepEqual(shown,mode==='matching'?[{name:'peopleDialog',trigger:launcher}]:[],mode);
 }
});
