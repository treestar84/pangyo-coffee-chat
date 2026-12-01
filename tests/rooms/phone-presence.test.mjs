import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {RegionAutoJoin} from '../../public/city/interior/room-autojoin.js';
import {phonePresenceSummary,phonePeopleEntry,PRIMARY_COFFEE_ACTIONS} from '../../public/city/interior/room-phone.js';
test('only confirmed live state claims presence and includes self in count',()=>{assert.deepEqual(phonePresenceSummary({state:'live',confirmedRoster:true,regionLabel:'서판교',occupancy:3}),{live:true,label:'나 여기 있어요',detail:'서판교 · 나 포함 3명 참여 중 · 내 아바타 표시'});assert.match(phonePresenceSummary({state:'live',confirmedRoster:true,occupancy:1}).detail,/나만 참여/);});
test('non-live states hide stale occupancy and never claim avatar presence',()=>{for(const state of ['guest','checking','connecting','ready','offline','reconnecting','paused','expired','error','preview','unknown']){const s=phonePresenceSummary({state,regionLabel:'서판교',occupancy:99});assert.equal(s.live,false,state);assert.doesNotMatch(s.detail,/99|서판교|내 아바타 표시/);assert.notEqual(s.label,'나 여기 있어요');}});
test('invalid or absent counts never invent participants',()=>{for(const occupancy of [null,undefined,0,-1,Infinity,NaN,1.5,'2'])assert.equal(phonePresenceSummary({state:'live',confirmedRoster:true,occupancy}).detail,'참여 중 · 내 아바타 표시');});
test('phone status is updated through existing connection rendering without polling or second session',()=>{const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');const phone=fs.readFileSync(new URL('../../public/city/interior/room-phone.js',import.meta.url),'utf8');assert.match(source,/roomPhone\?\.updatePresence\(presence\)/);assert.match(phone,/class="rp-presence" role="status" aria-live="polite"/);assert.match(phone,/return \{open,close,updatePresence\}/);assert.doesNotMatch(phone,/fetch\(|new RoomConnection/);});

function presenceDOM(){
 const mutations=[];const part=name=>{let text='';return {get textContent(){return text;},set textContent(value){text=value;mutations.push([name,value]);}};};
 const strong=part('strong'),small=part('small');let live;
 const dataset={get live(){return live;},set live(value){live=value;mutations.push(['live',value]);}};
 const node={dataset,querySelector:s=>s==='strong'?strong:small};
 const document={activeElement:null},focuses=[],title={focus(options){focuses.push(options);document.activeElement=this;}};
 const listeners={},marks=[];
 const phone={hidden:false,querySelector:s=>s==='[data-rp="people"]'?button:s==='[data-rp="greet"]'?greet:s==='#roomPhoneTitle'?title:node,
  contains:b=>b===button||b===greet,addEventListener:(name,listener)=>listeners[name]=listener};
 function makeButton(data={}){
  const strong={textContent:''},small={textContent:''};
  const item={disabled:false,dataset:{rp:'people',...data},querySelector:s=>s==='strong'?strong:small,replaceWith(next){if(button===this)button=next;},cloneNode(){return makeButton(this.dataset);}};
  return item;
 }
 let button=makeButton();
 const greetingNote=part('greetingNote'),greetingLabel=part('greetingLabel');greetingLabel.textContent=PRIMARY_COFFEE_ACTIONS[1][2];mutations.pop();
 function makeGreeting(data={}){
  return {hidden:false,disabled:false,dataset:{rp:'greet',...data},querySelector:s=>s==='strong'?greetingLabel:greetingNote,
   cloneNode(){return makeGreeting(this.dataset);},replaceWith(next){if(this===greet)greet=next;}};
 }
 let greet=makeGreeting();
 const context={phonePresenceSummary,phonePeopleEntry,phone,document,PRIMARY_COFFEE_ACTIONS};
 const source=fs.readFileSync(new URL('../../public/city/interior/room-phone.js',import.meta.url),'utf8');
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function updatePresence('),source.indexOf(' updatePresence();')),context);
 Object.assign(context,{actions:{},close:()=>marks.push('close'),canOpenPeople:()=>true});
 vm.runInContext(source.split('\n').find(line=>line.includes("phone.addEventListener('click'")),context);
 return {update:context.updatePresence,mutations,strong,small,dataset,document,phone,get button(){return button;},title,focuses,get greet(){return greet;},greetingNote,greetingLabel,context,marks,activate:b=>listeners.click({target:{closest:()=>b}})};
}
test('identical presence snapshots do not rewrite the polite live region',()=>{const t=presenceDOM(),value={state:'live',confirmedRoster:true,regionLabel:'서판교',occupancy:2};t.update(value);assert.equal(t.mutations.filter(x=>!['greetingNote','greetingLabel'].includes(x[0])).length,3);t.mutations.length=0;for(let i=0;i<10;i++)t.update({...value});assert.deepEqual(t.mutations,[]);});
test('count changes update only the detail while disconnect clears stale confirmed presence',()=>{const t=presenceDOM();t.update({state:'live',confirmedRoster:true,regionLabel:'서판교',occupancy:1});t.mutations.length=0;t.update({state:'live',confirmedRoster:true,regionLabel:'서판교',occupancy:2});assert.equal(t.mutations.length,1);assert.equal(t.mutations[0][0],'small');assert.match(t.small.textContent,/나 포함 2명/);t.mutations.length=0;t.update({state:'offline',regionLabel:'서판교',occupancy:2});assert.equal(t.dataset.live,'false');assert.doesNotMatch(t.small.textContent,/2명|아바타/);assert.equal(t.mutations.filter(x=>!['greetingNote','greetingLabel'].includes(x[0])).length,3);t.mutations.length=0;t.update({state:'offline',occupancy:99});assert.deepEqual(t.mutations,[]);});

test('primary people action names direct participation until a session exists',()=>{assert.match(phonePeopleEntry({state:'guest'}).label,/로그인/);for(const state of ['ready','expired','preview','error']){const entry=phonePeopleEntry({state});assert.equal(entry.label,'나도 여기 있기');assert.equal(entry.disabled,false);assert.match(entry.note,/이 지역에 보여요/);}for(const state of ['checking','connecting','offline','paused'])assert.equal(phonePeopleEntry({state}).disabled,true);for(const state of ['live','offline','reconnecting']){const entry=phonePeopleEntry({state,hasSession:true});assert.equal(entry.label,'함께 있는 사람');assert.equal(entry.disabled,false);}});


test('unresolved entry shows result confirmation rather than a fresh participation label',()=>{
 for(const state of ['error','ready','expired','preview']){
  const entry=phonePeopleEntry({state,hasPendingJoin:true});assert.equal(entry.label,'입장 결과 확인');assert.match(entry.note,/미확인/);assert.equal(entry.disabled,false);
 }
 for(const state of ['checking','connecting','offline','paused'])assert.equal(phonePeopleEntry({state,hasPendingJoin:true}).disabled,true);
 assert.match(phonePeopleEntry({state:'guest',hasPendingJoin:true}).label,/로그인/);
 assert.equal(phonePeopleEntry({state:'live',hasSession:true,hasPendingJoin:true}).label,'함께 있는 사람');
 assert.equal(phonePeopleEntry({state:'preview',hasPendingJoin:false}).label,'나도 여기 있기');
});
test('phone result-confirmation state derives from existing transport receipts only',()=>{
 const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 assert.ok(source.includes('hasPendingJoin:!!(network.joinRequest||network.outstandingJoin)'));
});


test('uncertain existing or pending participation warns that prior presence may remain',()=>{
 for(const state of ['offline','paused','reconnecting','error','checking','connecting','preview']){
  for(const flags of [{hasSession:true},{hasPendingJoin:true}]){
   const summary=phonePresenceSummary({state,occupancy:99,regionLabel:'서판교',...flags});
   assert.equal(summary.live,false);assert.match(summary.detail,/남아 있을 수/);assert.doesNotMatch(summary.detail,/99|서판교|표시돼요/);
  }
 }
 assert.equal(phonePresenceSummary({state:'preview'}).detail,'');
 assert.match(phonePresenceSummary({state:'live',confirmedRoster:true,hasSession:true,hasPendingJoin:true,occupancy:1}).detail,/나만 참여/);
});
test('clearing the old session and receipt clears the uncertainty warning',()=>{
 const t=presenceDOM();t.update({state:'offline',hasSession:true});assert.match(t.small.textContent,/남아 있을 수/);
 t.update({state:'preview',hasSession:false,hasPendingJoin:false});assert.doesNotMatch(t.small.textContent,/남아 있을 수/);
});

test('unavailable participation gives the real reason instead of showing a disabled join invitation',()=>{
 const labels={checking:'참여 상태 확인 중',connecting:'광장에 들어가는 중',offline:'오프라인',paused:'참여 일시중지'};
 for(const [state,label] of Object.entries(labels))for(const hasPendingJoin of [true,false]){
  const entry=phonePeopleEntry({state,hasPendingJoin});assert.equal(entry.label,label);assert.equal(entry.disabled,true);
  assert.notEqual(entry.note,'연결 상태를 확인한 뒤 참여할 수 있어요');
 }
 assert.match(phonePeopleEntry({state:'offline'}).note,/인터넷/);
 assert.equal(phonePeopleEntry({state:'offline',hasSession:true}).disabled,false);
});

test('phone initial paint shares the checked current session and lease, not only the transport',()=>{
 const s=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 const firstRender=s.match(/^roomPhone\.updatePresence\([^\n]+\);$/m)?.[0];
 assert.equal(firstRender,'roomPhone.updatePresence(roomPresence(network.state));');
 const projection=s.slice(s.indexOf('function roomPresence('),s.indexOf('function renderConnection('));
 const values=[],ctx={selectedRegion:{id:'west',label:'서판교'},network:{state:'error',sessionId:null,outstandingJoin:true,cafeId:'west',serverNow:()=>100,selfExpiresAt:101},snapshot:{occupancy:99},navigator:{onLine:true},document:{hidden:false},roomPhone:{updatePresence(data){values.push(data);}}};
 vm.createContext(ctx);const paint=()=>{vm.runInContext(firstRender,ctx);return values.at(-1);};
 vm.runInContext(projection,ctx);
 const first=paint();assert.equal(first.occupancy,null);assert.equal(phonePeopleEntry(first).label,'입장 결과 확인');assert.match(phonePresenceSummary(first).detail,/남아 있을 수/);
 ctx.network.outstandingJoin=false;ctx.network.sessionId='confirmed';ctx.network.state='live';
 const good={cafeId:'west',sessionId:'confirmed',occupancy:2,self:{id:'confirmed',own:true},participants:[{id:'confirmed',own:true}]};
 const phone=presenceDOM();
 for(const stale of [null,{...good,cafeId:'east'},{...good,sessionId:'old'},{...good,participants:[]}]){
  ctx.snapshot=stale;const value=paint();phone.update(value);
  assert.equal(value.occupancy,null);assert.equal(phone.dataset.live,'false');assert.equal(phone.strong.textContent,'참여 확인 중');
  assert.doesNotMatch(phone.small.textContent,/2명|아바타/);assert.match(phone.button.querySelector('small').textContent,/연결 상태/);
 }
 ctx.snapshot=good;const active=paint();phone.update(active);
 assert.equal(active.occupancy,2);assert.equal(phone.dataset.live,'true');assert.match(phone.small.textContent,/2명/);
 ctx.network.selfExpiresAt=100;phone.update(paint());assert.equal(phone.dataset.live,'false');assert.doesNotMatch(phone.small.textContent,/2명|아바타/);
 assert.equal(phonePresenceSummary({state:'live',occupancy:99}).live,false);
});


test('an unavailable focused presence action keeps keyboard focus safely inside the open menu',()=>{
 const t=presenceDOM();
 t.update({state:'error',hasPendingJoin:true});
 t.document.activeElement=t.button;
 t.update({state:'checking',hasPendingJoin:true});
 assert.equal(t.button.disabled,true);
 assert.equal(t.document.activeElement,t.title);
 assert.equal(t.focuses.length,1);
 assert.equal(t.focuses[0].preventScroll,true);
 t.update({state:'offline',hasPendingJoin:true});
 assert.equal(t.focuses.length,1);
 t.update({state:'live',confirmedRoster:true,hasSession:true});
 assert.equal(t.button.disabled,false);
 assert.equal(t.focuses.length,1); // never steals focus back on reconnect
 const other={};t.document.activeElement=other;
 t.update({state:'paused'});
 assert.equal(t.document.activeElement,other);
 t.update({state:'guest'});t.phone.hidden=true;const hiddenGuest=t.button;t.document.activeElement=hiddenGuest;
 t.update({state:'offline'});
 assert.equal(t.document.activeElement,hiddenGuest);
 assert.equal(t.focuses.length,1);
});

test('first-time room-phone participation shows one clear action and its disclosure without repeating a passive detail paragraph',()=>{
 const t=presenceDOM(),newUser={state:'preview',hasSession:false,hasPendingJoin:false};
 t.update(newUser);
 assert.equal(t.strong.textContent,'혼자 둘러보는 중');
 assert.equal(t.small.textContent,'');
 const action=phonePeopleEntry(newUser);
 assert.deepEqual(action,{label:'나도 여기 있기',note:'내 닉네임·아바타·가상 이동이 이 지역에 보여요',disabled:false});
 const css=fs.readFileSync(new URL('../../public/city/interior/room-phone.css',import.meta.url),'utf8');
 assert.match(css,/\.room-phone \.rp-presence small:empty\{display:none\}/);
 t.update({state:'error',hasPendingJoin:true});
 assert.match(t.small.textContent,/남아 있을 수/);
 t.update(newUser);
 assert.equal(t.small.textContent,'');
 t.update({state:'live',confirmedRoster:true,hasSession:true,regionLabel:'서판교',occupancy:2});
 assert.match(t.small.textContent,/서판교.*나 포함 2명/);
});

test('unavailable no-session greeting explains the reason and moves focus before the control is disabled',()=>{
 const t=presenceDOM();
 t.update({state:'preview'});assert.equal(t.greet.disabled,false);assert.match(t.greetingNote.textContent,/모두에게/);
 t.document.activeElement=t.greet;
 t.update({state:'offline'});
 assert.equal(t.greet.disabled,true);assert.equal(t.document.activeElement,t.title);
 assert.match(t.greetingNote.textContent,/인터넷/);
 for(const state of ['checking','connecting','paused']){
  t.update({state});assert.equal(t.greet.disabled,true,state);assert.doesNotMatch(t.greetingNote.textContent,/직접 전송/);
 }
 t.update({state:'offline',hasSession:true});
 assert.equal(t.greet.disabled,false);assert.match(t.greetingNote.textContent,/초안/);
 t.update({state:'live',confirmedRoster:true,hasSession:true});assert.match(t.greetingNote.textContent,/모두에게/);
 assert.equal(t.focuses.length,1);
});
test('if readiness changes between the display and a greeting click, keep the phone open',()=>{
 const phone=fs.readFileSync(new URL('../../public/city/interior/room-phone.js',import.meta.url),'utf8');
 const marks=[],button={disabled:false,dataset:{rp:'greet'}};
 let listener;const context={phone:{addEventListener:(name,fn)=>{assert.equal(name,'click');listener=fn;}},actions:{greet:()=>marks.push('composer')},close:()=>marks.push('close'),canOpenPeople:()=>false};
 vm.createContext(context);vm.runInContext(phone.split('\n').find(line=>line.includes("phone.addEventListener('click'")),context);
 listener({target:{closest:()=>button}});assert.deepEqual(marks,[]);
 context.canOpenPeople=()=>true;listener({target:{closest:()=>button}});assert.deepEqual(marks,['close','composer']);
});


test('the first greeting click promises participation first until the existing composer is reachable',()=>{
 const t=presenceDOM();
 for(const state of ['preview','ready','expired']){
  t.update({state,hasSession:false});assert.equal(t.greetingLabel.textContent,'참여 후 광장에 인사');
  assert.equal(t.greet.disabled,false);assert.equal(t.greetingNote.textContent,'같은 지역 모두에게 · 직접 전송');
 }
 t.update({state:'error',hasSession:false,hasPendingJoin:true});assert.equal(t.greetingLabel.textContent,'입장 확인 후 광장에 인사');
 t.update({state:'offline',hasSession:false});assert.equal(t.greet.disabled,true);assert.match(t.greetingNote.textContent,/인터넷/);
 for(const state of ['reconnecting','live']){
  t.update({state,hasSession:true});assert.equal(t.greetingLabel.textContent,'광장에 인사');assert.equal(t.greet.disabled,false);
 }
 assert.match(t.greetingNote.textContent,/모두에게.*직접 전송/);
});

test('ready in the room phone separates not joined from unresolved participation without exposing counts',()=>{
 const t=presenceDOM();
 t.update({state:'ready',hasSession:false,regionLabel:'서판교',occupancy:9});
 assert.equal(t.strong.textContent,'아직 참여하지 않았어요');assert.equal(t.small.textContent,'');
 t.update({state:'ready',hasPendingJoin:true,regionLabel:'서판교',occupancy:9});
 assert.equal(t.strong.textContent,'참여 결과를 아직 확인하지 못했어요');
 assert.match(t.small.textContent,/남아 있을 수/);
 assert.doesNotMatch(t.small.textContent,/9명|서판교/);assert.equal(t.greetingLabel.textContent,'입장 확인 후 광장에 인사');
});


for(const scope of ['focused','independent focus'])test('an expired room-phone roster action cannot become a fresh presence publication · '+scope,async()=>{
 const t=presenceDOM(),source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 const frames=[],joins=[],selectedRegion={id:'pangyo-west'},network={state:'live',sessionId:'owned-session'};
 const autoJoin=new RegionAutoJoin({frame:fn=>frames.push(fn),canJoin:()=>true,join:r=>joins.push(r)});
 autoJoin.select(selectedRegion.id);autoJoin.observe('live');
 Object.assign(t.context,{network,navigator:{onLine:true},selectedRegion,authKnown:true,autoJoin,selectionGeneration:1,walkRequest:0,entrySurfaceRevision:0,
  $:()=>({open:false}),showDialog:name=>t.marks.push(name),renderConnection(){},scene:{},sceneFailed:false,sceneStarting:false});
 vm.runInContext(source.slice(source.indexOf('function peopleEntryBlocked('),source.indexOf('function beginRegionalGreeting('))+
  source.slice(source.indexOf('async function requestParticipation('),source.indexOf("$('#peopleJoin').onclick=")),t.context);
 t.context.canOpenPeople=t.context.canBeginPeopleEntry;t.context.actions.people=t.context.beginPeopleEntry;
 t.update({state:'live',confirmedRoster:true,hasSession:true,occupancy:2});
 const roster=t.button;assert.equal(roster.querySelector('strong').textContent,'함께 있는 사람');
 t.update({state:'live',confirmedRoster:true,hasSession:true,occupancy:3});assert.equal(t.button,roster,'regular roster updates retain the original native action');
 const unrelated={};t.document.activeElement=scope==='focused'?roster:unrelated;
 // Native touch/keyboard activation can finish after the session expires.
 network.sessionId=null;network.state='expired';autoJoin.observe('expired');
 t.update({state:'expired',hasSession:false});
 const write=t.button;assert.equal(write.querySelector('strong').textContent,'나도 여기 있기');
 t.activate(roster);
 assert.equal(frames.length,0,'the old read target cannot schedule publication');assert.equal(joins.length,0);
 assert.deepEqual(t.marks,[],'the old read target does not close the menu');
 assert.notEqual(t.button,roster);
 assert.equal(t.document.activeElement,scope==='focused'?t.title:unrelated);
 t.activate(write);
 assert.deepEqual(t.marks,['close']);assert.equal(frames.length,1);
 while(frames.length)await frames.shift()();
 assert.deepEqual(joins.map(x=>x.region),[selectedRegion.id],'a new explicit action can still join exactly once');
});

test('the guest phone action advertises and opens only the existing sign-in guidance',async()=>{
 const t=presenceDOM(),source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 const frames=[],joins=[],selectedRegion={id:'pangyo-west'},network={state:'guest',sessionId:null};
 const autoJoin=new RegionAutoJoin({frame:fn=>frames.push(fn),canJoin:()=>true,join:r=>joins.push(r)});
 autoJoin.select(selectedRegion.id);autoJoin.observe('guest');
 Object.assign(t.context,{network,navigator:{onLine:true},selectedRegion,authKnown:false,autoJoin,selectionGeneration:1,walkRequest:0,entrySurfaceRevision:0,
  $:()=>({open:false}),showDialog:name=>t.marks.push(name),renderConnection(){},scene:{},sceneFailed:false,sceneStarting:false});
 vm.runInContext(source.slice(source.indexOf('function peopleEntryBlocked('),source.indexOf('function beginRegionalGreeting('))+
  source.slice(source.indexOf('async function requestParticipation('),source.indexOf("$('#peopleJoin').onclick=")),t.context);
 t.context.canOpenPeople=t.context.canBeginPeopleEntry;t.context.actions.people=t.context.beginPeopleEntry;
 t.update({state:'guest'});
 const guest=t.button;
 t.activate(guest);
 assert.deepEqual(t.marks,['close','joinDialog']);assert.equal(frames.length,0);assert.equal(joins.length,0);
 assert.equal(guest.querySelector('strong').textContent,'로그인 안내');
 assert.match(guest.querySelector('small').textContent,/로그인만으로는 참여가 표시되지 않아요/);
});

test('a pending activation of the phone sign-in guide cannot adopt a later publish action',async()=>{
 const t=presenceDOM(),source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 const frames=[],joins=[],selectedRegion={id:'pangyo-west'},network={state:'guest',sessionId:null};
 const autoJoin=new RegionAutoJoin({frame:fn=>frames.push(fn),canJoin:()=>true,join:r=>joins.push(r)});
 autoJoin.select(selectedRegion.id);autoJoin.observe('guest');
 Object.assign(t.context,{network,navigator:{onLine:true},selectedRegion,authKnown:false,autoJoin,selectionGeneration:1,walkRequest:0,entrySurfaceRevision:0,
  $:()=>({open:false}),showDialog:name=>t.marks.push(name),renderConnection(){},scene:{},sceneFailed:false,sceneStarting:false});
 vm.runInContext(source.slice(source.indexOf('function peopleEntryBlocked('),source.indexOf('function beginRegionalGreeting('))+
  source.slice(source.indexOf('async function requestParticipation('),source.indexOf("$('#peopleJoin').onclick=")),t.context);
 t.context.canOpenPeople=t.context.canBeginPeopleEntry;t.context.actions.people=t.context.beginPeopleEntry;
 t.update({state:'guest'});const guest=t.button;t.document.activeElement=guest;
 // The same phone renders a later ready snapshot before the old activation finishes.
 network.state='ready';t.context.authKnown=true;autoJoin.observe('ready');t.update({state:'ready'});
 assert.equal(frames.length,0,'readiness does not publish participation');
 t.activate(guest);
 assert.equal(frames.length,0,'the earlier sign-in intent must not schedule a publication');assert.equal(joins.length,0);
 assert.deepEqual(t.marks,[]);assert.equal(t.document.activeElement,t.title);assert.notEqual(t.button,guest);
 assert.equal(t.button.querySelector('strong').textContent,'나도 여기 있기');
 assert.match(t.button.querySelector('small').textContent,/내 닉네임·아바타·가상 이동/);
 t.activate(t.button);assert.equal(frames.length,1);
 while(frames.length)await frames.shift()();
 assert.deepEqual(joins.map(j=>j.region),[selectedRegion.id]);
});


test('the old phone result-check button is invalidated when a fresh explicit entry becomes available',()=>{
 const t=presenceDOM();t.context.actions.people=()=>t.marks.push('people');
 t.update({state:'ready',hasPendingJoin:true});
 const verify=t.button;t.document.activeElement=verify;
 assert.equal(verify.querySelector('strong').textContent,'입장 결과 확인');
 t.update({state:'ready',hasPendingJoin:false});
 assert.equal(t.button.querySelector('strong').textContent,'나도 여기 있기');
 t.activate(verify);assert.deepEqual(t.marks,[]);
 assert.equal(t.document.activeElement,t.title);
 t.activate(t.button);assert.deepEqual(t.marks,['close','people']);
});


test('a greeting pressed under a former presence state cannot become a different action after the view updates',()=>{
 const t=presenceDOM(),draft={text:'작성 중인 광장 인사'};
 let state='live';t.context.actions.greet=()=>t.marks.push(state==='live'?['composer',draft.text]:'participation dialog');
 t.update({state:'live',hasSession:true,confirmedRoster:true,occupancy:2});const prior=t.greet;t.document.activeElement=prior;
 t.update({state:'live',hasSession:true,confirmedRoster:true,occupancy:3});assert.equal(t.greet,prior);
 t.update({state:'reconnecting',hasSession:true});assert.equal(t.greet,prior,'temporary reconnect keeps the same existing composer');
 state='expired';t.update({state:'expired'});
 assert.notEqual(t.greet,prior);
 assert.equal(prior.disabled,true);assert.equal(t.document.activeElement,t.title);
 t.activate(prior);assert.deepEqual(t.marks,[]);
 t.activate(t.greet);assert.deepEqual(t.marks,['close','participation dialog']);
 assert.equal(draft.text,'작성 중인 광장 인사');
});
test('an old join-result greeting cannot open a newly reachable composer; an explicit tap still can',()=>{
 const t=presenceDOM();let state='verify';
 t.context.actions.greet=()=>t.marks.push(state);
 t.update({state:'error',hasPendingJoin:true});const verify=t.greet;
 const other={};t.document.activeElement=other;
 state='composer';t.update({state:'live',hasSession:true,confirmedRoster:true,occupancy:1});
 t.activate(verify);assert.deepEqual(t.marks,[]);assert.equal(t.document.activeElement,other);
 t.activate(t.greet);assert.deepEqual(t.marks,['close','composer']);
});

test('the phone stays open while an earlier regional entry result is being checked',()=>{
 const t=presenceDOM(),network={state:'ready',sessionId:null,outstandingJoin:{}};
 const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
 Object.assign(t.context,{network,selectedRegion:{id:'east',label:'동판교'},snapshot:null,navigator:{onLine:true},requestParticipation:()=>t.marks.push('request')});
 vm.runInContext(source.slice(source.indexOf('function roomPresence('),source.indexOf('function renderConnection('))+
  source.slice(source.indexOf('function peopleEntryBlocked('),source.indexOf('function beginRegionalGreeting(')),t.context);
 t.context.canOpenPeople=t.context.canBeginPeopleEntry;t.context.actions.people=t.context.beginPeopleEntry;
 t.update(t.context.roomPresence('ready'));
 const prior=t.button;assert.equal(prior.disabled,false);
 network.detachedEntryCheck=Promise.resolve();
 t.activate(prior);assert.deepEqual(t.marks,[],'a stale tap must not close the phone or schedule another attempt');
 t.update(t.context.roomPresence('ready'));
 assert.equal(t.button.disabled,true);assert.equal(t.greet.disabled,true);
 assert.equal(t.button.querySelector('strong').textContent,'이전 입장 확인 중');
 assert.match(t.greetingNote.textContent,/결과를 확인한 뒤/);
 t.activate(t.button);assert.deepEqual(t.marks,[]);
 network.detachedEntryCheck=null;network.outstandingJoin=null;t.update(t.context.roomPresence('ready'));
 assert.equal(t.button.disabled,false);assert.equal(t.button.querySelector('strong').textContent,'나도 여기 있기');
 t.activate(t.button);assert.deepEqual(t.marks,['close','request']);
});

test('greeting shortcut gives non-participants the actual next step before entering the composer',()=>{
 const t=presenceDOM();
 for(const [state,hasPendingJoin,label,note] of [
  ['ready',true,'입장 확인 후 광장에 인사',/이전 입장 결과부터 확인/],
  ['ready',false,'참여 후 광장에 인사',/같은 지역 모두에게/],
 ]){
  t.update({state,hasPendingJoin,hasSession:false});assert.equal(t.greet.disabled,false);
  assert.equal(t.greetingLabel.textContent,label);assert.match(t.greetingNote.textContent,note);
 }
 t.update({state:'live',hasSession:true,confirmedRoster:true});
 assert.equal(t.greetingLabel.textContent,'광장에 인사');assert.match(t.greetingNote.textContent,/모두에게.*직접 전송/);
});

test('the signed-out phone offers one sign-in path and restores the greeting only on a distinct path',()=>{
 const t=presenceDOM();t.context.actions.greet=()=>t.marks.push('greeting');
 t.update({state:'ready'});const previous=t.greet;t.document.activeElement=previous;
 t.update({state:'guest'});
 assert.equal(t.document.activeElement,t.title);
 assert.equal(t.greet.hidden,true);assert.equal(t.greet.disabled,true);
 assert.equal(t.button.disabled,false);
 t.activate(previous);const guest=t.greet;t.activate(guest);assert.deepEqual(t.marks,[]);
 t.update({state:'guest',hasPendingJoin:true});assert.equal(t.greet,guest);
 t.update({state:'ready',hasPendingJoin:true});
 assert.equal(t.greet.hidden,false);assert.equal(t.greet.disabled,false);
 t.activate(guest);assert.deepEqual(t.marks,[]);
 t.activate(t.greet);assert.deepEqual(t.marks,['close','greeting']);
});
