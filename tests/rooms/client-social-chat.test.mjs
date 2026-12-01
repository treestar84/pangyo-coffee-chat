import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {ConfirmedSpeechBubbles,shouldSendOnEnter,shouldFocusComposer} from '../../public/city/interior/room-chat.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
const cut=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const connectionCode=()=>cut('function peopleDialogTarget(',"$$('[data-open]')")+cut('function peopleEntryBlocked(','function participateFromPeople(')+cut('function roomPresence(','function flattened(');
const person=(id,zone='plaza')=>({id,pose:{zoneId:zone}});
const message=(id='m',createdAt=100000,extra={})=>({id,presenceId:'peer',text:'반가워요 <script> literal',createdAt,expiresAt:createdAt+86400000,...extra});
function bubbles(){let now=100;const speech=new ConfirmedSpeechBubbles({now:()=>now}),base={scope:'east:s1',zone:'plaza',self:person('me'),participants:[person('peer')],messages:[],serverTime:100000};return {speech,base,tick:n=>now+=n,update:extra=>speech.update({...base,...extra})};}
test('initial snapshot is history-only; a subsequent confirmed message bubbles with text unmodified',()=>{const {speech,update}=bubbles();assert.deepEqual(update({messages:[message('old')]}),[]);const list=update({messages:[message('old'),message('fresh')]});assert.equal(list.length,1);assert.equal(list[0].id,'fresh');assert.equal(list[0].text,'반가워요 <script> literal');assert.equal(speech.current()[0].expiresAt,7100);});
test('repeated polls cannot renew speech, including after expired ID pruning',()=>{const {speech,update,tick}=bubbles();update({});update({messages:[message()]});tick(2000);assert.equal(update({messages:[message()],serverTime:102000})[0].expiresAt,7100);tick(5100);assert.deepEqual(speech.current(),[]);assert.deepEqual(update({messages:[message()],serverTime:107100}),[]);assert.equal(speech.seen.size,0);assert.deepEqual(update({messages:[message()],serverTime:109100}),[]);assert.deepEqual(update({messages:[message()],serverTime:100000}),[],'older snapshot clock cannot revive expired speech');});
test('delayed delivery consumes lifetime using serverTime, never device wall time',()=>{const {update,tick,speech}=bubbles();update({});const result=update({messages:[message()],serverTime:105000});assert.equal(result[0].expiresAt,2100);tick(2001);assert.deepEqual(speech.current(),[]);});
test('newly visible peer cannot replay already observed cross-zone message',()=>{const {update}=bubbles();update({});assert.deepEqual(update({participants:[person('peer','study')],messages:[message()]}),[]);assert.deepEqual(update({participants:[person('peer')],messages:[message()]}),[]);});
test('zone transition baselines all history and never carries bubbles to another zone',()=>{const {update}=bubbles();update({});assert.equal(update({messages:[message()]}).length,1);assert.deepEqual(update({zone:'study',self:person('me','study'),participants:[person('peer','study')],messages:[message(),message('during-transition')]}),[]);assert.deepEqual(update({messages:[message(),message('during-transition')]}),[]);});
test('region, session and auth clear boundaries cannot replay stale speech',()=>{const {update,speech}=bubbles();update({});update({messages:[message()]});assert.deepEqual(update({scope:'west:s2',messages:[message()]}),[]);update({messages:[message('new')]});speech.reset();assert.deepEqual(speech.current(),[]);assert.deepEqual(update({messages:[message('new')]}),[]);});
test('delete, report, block and departing peers clear bubbles immediately and do not revive them',()=>{for(const mode of ['delete','report','block','departure']){const {update}=bubbles();update({});update({messages:[message()]});assert.deepEqual(update(mode==='delete'||mode==='report'?{messages:[]}:{messages:[message()],participants:[]}),[],mode);assert.deepEqual(update({messages:[message()]}),[],mode+' no revival');}});
test('only newest confirmed message per person bubbles; own current presence is included',()=>{const {update}=bubbles();update({});const list=update({messages:[message('new',100000),message('older',99999),message('mine',100000,{presenceId:'me',own:true})]});assert.equal(list.length,2);assert.equal(list.find(m=>m.presenceId==='peer').id,'new');assert.equal(list.find(m=>m.presenceId==='me').id,'mine');});
test('malformed clocks and expiries cannot create immortal speech',()=>{for(const extra of [{expiresAt:NaN},{expiresAt:undefined},{createdAt:NaN},{expiresAt:99999},{createdAt:100001}]){const {update}=bubbles();update({});assert.deepEqual(update({messages:[message('m',100000,extra)]}),[]);}const {update}=bubbles();update({});assert.deepEqual(update({serverTime:undefined,messages:[message()]}),[]);});
test('Enter is explicit, IME safe, does not send repeats or Shift+Enter',()=>{assert.equal(shouldSendOnEnter({key:'Enter'}),true);for(const extra of [{shiftKey:true},{ctrlKey:true},{altKey:true},{metaKey:true},{defaultPrevented:true},{isComposing:true},{keyCode:229},{repeat:true}])assert.equal(shouldSendOnEnter({key:'Enter',...extra}),false);assert.equal(shouldSendOnEnter({key:'Enter'},true),false);});
test('composer shortcut is restricted to body/canvas/mount and never hijacks controls or dialogs',()=>{const body={},canvas={},mount={},button={},input={},cfg={body,canvas,mount};for(const target of [body,canvas,mount])assert.equal(shouldFocusComposer({key:'Enter',target},cfg),true);for(const target of [button,input])assert.equal(shouldFocusComposer({key:'Enter',target},cfg),false);for(const extra of [{ctrlKey:true},{altKey:true},{metaKey:true},{isComposing:true},{repeat:true},{shiftKey:true},{keyCode:229}])assert.equal(shouldFocusComposer({key:'Enter',target:body,...extra},cfg),false);assert.equal(shouldFocusComposer({key:'Enter',target:body},{...cfg,dialogOpen:true}),false);});
function composerSetup(){
 const nodes=new Map(),listeners=new Map();
 class Node{constructor(){this.value='';this.textContent='';this.children=[];this.dataset={};this.style={};this.attrs={};this.hidden=false;this.disabled=false;this.readOnly=false;this.scrollHeight=44;}getAttribute(k){return this.attrs[k]??null;}setAttribute(k,v){this.attrs[k]=v;}append(...items){this.children.push(...items);}replaceChildren(){this.children=[];this.textContent='';}contains(node){return node===this||this.children.includes(node);}focus(){context.document.activeElement=this;}blur(){context.document.activeElement=null;}addEventListener(type,fn){this[type]=fn;}requestSubmit(){this.submit?.({preventDefault(){}});}}
 const $=id=>{if(id==='dialog[open]')return null;if(id==='#chatFeedback button')return nodes.get('#chatFeedback')?.children[0]||null;if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
 const context={autoJoin:{suppressed:false,blocked:false,observe(){}},$,document:{activeElement:null,body:{classList:{toggle(){},contains(){return false;}}},createElement:()=>new Node(),addEventListener:(type,fn)=>listeners.set(type,fn)},network:{sessionId:'s1',state:'live',pendingMessage:null},sendBusy:false,selectionGeneration:1,selectedRegion:{id:'east'},drafts:new Map(),draftUncertain:new Set(),composing:false,compositionEnterHeld:false,performance:{now:()=>1000},shouldSendOnEnter,shouldFocusComposer,scene:null,gestureOpen:false,setGestureTray(){},clearSpeech(){},setTimeout,clearTimeout,fallbackEmoteTimer:null};
 vm.createContext(context);vm.runInContext(cut('function updateComposer(','let acceptedPose=')+cut("$('#chatInput').addEventListener('input'",'function openModeration('),context);return {context,$,listeners};
}
test('composer stays outside optional history and has explicit join path, named send, 280-code-point limit',()=>{const dock=html.indexOf('id="chatDock"'),history=html.indexOf('id="chatPanel"');assert.ok(dock<history);assert.ok(html.indexOf('id="chatForm"')<history);assert.match(html,/id="sendChat" type="submit"/);assert.match(html,/id="composerJoin"/);assert.match(html,/id="chatInput"[^>]*maxlength="560"/);const {context,$}=composerSetup();$('#chatInput').value='🙂'.repeat(280);context.updateComposer('live');assert.equal($('#sendChat').disabled,false);$('#chatInput').value+='🙂';context.updateComposer('live');assert.equal($('#sendChat').disabled,true);assert.equal($('#chatInput').attrs['aria-invalid'],'true');});
test('actual input handler suppresses Korean composition commit and preserves Shift+Enter',()=>{const {context,$}=composerSetup();let sends=0;$('#chatForm').requestSubmit=()=>sends++;const event=extra=>({key:'Enter',stopPropagation(){},preventDefault(){},...extra});$('#chatInput').compositionstart();$('#chatInput').keydown(event());assert.equal(sends,0);$('#chatInput').compositionend();$('#chatInput').keydown(event());assert.equal(sends,0);$('#chatInput').keyup(event());$('#chatInput').keydown(event({shiftKey:true}));assert.equal(sends,0);$('#chatInput').keydown(event());assert.equal(sends,1);});
test('composition committed without Enter allows immediate send; held/repeated Enter and pending outcomes do not resubmit',()=>{const {context,$}=composerSetup();let sends=0;$('#chatForm').requestSubmit=()=>sends++;const event=extra=>({key:'Enter',stopPropagation(){},preventDefault(){},...extra});$('#chatInput').compositionstart();$('#chatInput').compositionend();$('#chatInput').keydown(event());assert.equal(sends,1);$('#chatInput').keydown(event({repeat:true}));assert.equal(sends,1);$('#chatInput').readOnly=true;$('#chatInput').keydown(event());assert.equal(sends,1);$('#chatInput').readOnly=false;$('#chatInput').disabled=true;$('#chatInput').keydown(event());assert.equal(sends,1);$('#chatInput').disabled=false;$('#chatInput').compositionstart();$('#chatInput').keydown(event({keyCode:229}));$('#chatInput').blur();assert.equal(context.composing,false);assert.equal(context.compositionEnterHeld,false);$('#chatInput').keydown(event());assert.equal(sends,2);});
test('pending send keeps input and focus; success clears only the acknowledged draft',async()=>{const {context,$}=composerSetup();let resolve;context.network.send=()=>new Promise(r=>resolve=r);$('#chatInput').value='안녕하세요';$('#chatInput').focus();const pending=context.sendChat();assert.equal($('#chatInput').value,'안녕하세요');assert.equal($('#chatInput').readOnly,true);assert.equal($('#chatInput').disabled,false);assert.equal(context.document.activeElement,$('#chatInput'));resolve({message:{id:'confirmed'}});await pending;assert.equal($('#chatInput').value,'');assert.equal(context.drafts.get('east'),'');assert.equal($('#chatInput').readOnly,false);assert.equal(context.document.activeElement,$('#chatInput'));});
test('uncertain/rejected sends preserve draft; recovery is manual and uses same pending text',async()=>{const {context,$}=composerSetup();let calls=0;context.network.send=async text=>{calls++;context.network.pendingMessage={requestId:'original',text};throw {message:'lost',uncertain:true};};$('#chatInput').value='남겨 둘 글';await context.sendChat();assert.equal($('#chatInput').value,'남겨 둘 글');assert.equal($('#chatInput').readOnly,true);assert.equal(calls,1);const retry=$('#chatFeedback').children[0];assert.equal(retry.textContent,'전송 결과 확인');context.network.send=async text=>{calls++;assert.equal(text,'남겨 둘 글');context.network.pendingMessage=null;return {message:{id:'confirmed'}};};await retry.onclick();assert.equal(calls,2);assert.equal($('#chatInput').value,'');$('#chatInput').value='거절된 글';context.network.send=async()=>{throw {message:'rate limit'};};await context.sendChat();assert.equal($('#chatInput').value,'거절된 글');assert.equal($('#chatInput').readOnly,false);});
test('late old-region send result cannot erase a newer region draft or steal focus',async()=>{const {context,$}=composerSetup();let resolve;context.network.send=()=>new Promise(r=>resolve=r);$('#chatInput').value='east';$('#chatInput').focus();const pending=context.sendChat();context.selectionGeneration++;context.selectedRegion={id:'west'};context.sendBusy=false;$('#chatInput').value='west';const other={};context.document.activeElement=other;resolve({message:{id:'east-ack'}});await pending;assert.equal($('#chatInput').value,'west');assert.equal(context.document.activeElement,other);});
test('auth-loss state purges every region draft, while offline/paused/expired preserves it',()=>{const {context,$}=composerSetup();Object.assign(context,{authKnown:true,roomPhone:null,cafes:[{}],snapshot:null,renderLegacyControls(){},renderAvatarSharing(){},renderPeopleEntry(){},updateSignIn(){},navigator:{onLine:true}});vm.runInContext(connectionCode(),context);for(const state of ['offline','paused','expired']){$('#chatInput').value='보관';context.drafts.set('east','보관');context.drafts.set('west','다른 글');context.renderConnection(state);assert.equal($('#chatInput').value,'보관');assert.equal(context.drafts.size,2);}context.network.sessionId=null;context.renderConnection('guest');assert.equal($('#chatInput').value,'');assert.equal(context.drafts.size,0);assert.match($('#chatFeedback').textContent,/입력을 지웠어요/);});
test('new peer is materialized before its first confirmed speech is passed to scene',()=>{const body=cut('function receiveSnapshot(','function avatarMini(');assert.ok(body.indexOf('scene?.setParticipants')<body.indexOf('renderSpeech()'));assert.match(source,/function clearShared\(\)\{stopFallbackEmote\(\);clearSpeech\(\)/);assert.match(source,/zoneBusy=true;stopFallbackEmote\(\);speech.clear\(\)/);});
test('all six gestures are exposed, with jump and dance direct toolbar actions',()=>{const toolbar=html.slice(html.indexOf('id="roomToolbar"'),html.indexOf('</nav>',html.indexOf('id="roomToolbar"')));for(const id of ['jumpButton','danceButton'])assert.ok(toolbar.includes(id));for(const action of ['wave','nod','clap','jump','dance','coffee'])assert.ok(html.includes('id="'+action+'Button"'));assert.match(html,/Space로도 점프/);assert.match(source,/wave:3200,jump:3200,nod:3200,clap:3200/);assert.doesNotMatch(source,/localStorage\.setItem\([^)]*(?:draft|chat)/);});

test('two independent clients see only database-confirmed regional chat, with no local-send bubble or cross-zone replay',async t=>{
 const {SQLiteD1}=await import('../status/sqlite-d1.mjs');const {handleRoomsRequest}=await import('../../lib/rooms/handler.mjs');const {RoomConnection}=await import('../../public/city/interior/room-network.js');
 const db=new SQLiteD1();for(const file of ['0005_goofy_madame_hydra.sql','0006_tidy_unus.sql'])db.sqlite.exec(fs.readFileSync(new URL('../../drizzle/'+file,import.meta.url),'utf8'));
 const start=Date.parse('2026-11-07T12:00:00Z');let now=start,release,hold=false;
 const make=user=>{const speech=new ConfirmedSpeechBubbles({now:()=>now-start}),state={snapshots:[],speech};const client=new RoomConnection({now:()=>now,fetcher:async(url,options)=>{if(hold&&user==='qa-alice'&&url.endsWith('/messages')&&options.method==='POST')await new Promise(r=>release=r);const request=new Request('https://site.test'+url,{...options,headers:{...options.headers,'oai-authenticated-user-id':user,...(options.method!=='GET'?{origin:'https://site.test'}:{})}});return handleRoomsRequest(request,db,now);},onSnapshot:data=>{state.snapshots.push(data);speech.update({scope:data.cafeId+':'+data.sessionId,zone:data.self.pose.zoneId,participants:data.participants,self:data.self,messages:data.messages,serverTime:data.serverTime});},onClear:()=>speech.reset()});client.schedule=()=>{};state.client=client;return state;};
 const a=make('qa-alice'),b=make('qa-bob');t.after(()=>{for(const {client} of [a,b])client.invalidate();db.close();});const avatar={color:'mint',hair:'bob',accessory:'none'};
 for(const {client} of [a,b]){await client.select('pangyo-east');await client.join(avatar);}
 now+=1000;hold=true;const pending=a.client.send('광장에서 반가워요');assert.deepEqual(a.speech.current(),[]);assert.equal(db.rows('SELECT * FROM room_messages').length,0);await b.client.poll();assert.equal(b.snapshots.at(-1).messages.length,0);assert.deepEqual(b.speech.current(),[]);
 hold=false;release();const receipt=await pending;assert.ok(receipt.message.id);assert.equal(db.rows('SELECT * FROM room_messages').length,1);
 now+=2000;await b.client.poll();await a.client.poll();assert.equal(b.snapshots.at(-1).messages[0].id,receipt.message.id);assert.equal(a.snapshots.at(-1).messages[0].id,receipt.message.id);assert.equal(b.speech.current()[0].id,receipt.message.id);assert.equal(a.speech.current()[0].id,receipt.message.id);const expiry=b.speech.current()[0].expiresAt;
 now+=2000;await b.client.poll();assert.equal(b.speech.current()[0].expiresAt,expiry);
 await b.client.transition('study');assert.deepEqual(b.speech.current(),[]);now+=2000;const other=await a.client.send('광장에서는 계속 이야기해요');await b.client.poll();assert.ok(b.snapshots.at(-1).messages.some(m=>m.id===other.message.id),'regional history crosses zones');assert.deepEqual(b.speech.current(),[],'speech cannot cross zones');
 now+=2000;await b.client.transition('plaza');assert.deepEqual(b.speech.current(),[],'returning to plaza does not replay recent history');await b.client.poll();assert.deepEqual(b.speech.current(),[]);
 await b.client.moderate('/participants/'+a.client.sessionId+'/block','POST');await b.client.poll();assert.equal(b.snapshots.at(-1).messages.length,0);assert.equal(b.snapshots.at(-1).participants.length,1);assert.deepEqual(b.speech.current(),[]);
});

test('Safari compositionend before Enter229 does not submit, and next distinct Enter submits immediately',()=>{
 const {$}=composerSetup();let sends=0;$('#chatForm').requestSubmit=()=>sends++;const input=$('#chatInput'),event=extra=>({key:'Enter',stopPropagation(){},preventDefault(){},...extra});
 input.compositionstart();input.compositionend();input.keydown(event({isComposing:false,keyCode:229}));assert.equal(sends,0);input.keydown(event({keyCode:13}));assert.equal(sends,0);input.keyup(event({keyCode:13}));input.keydown(event({keyCode:13}));assert.equal(sends,1);
});
test('Process/Unidentified IME key before compositionend shields trailing Enter until physical release',()=>{
 for(const key of ['Process','Unidentified']){const {$}=composerSetup();let sends=0;$('#chatForm').requestSubmit=()=>sends++;const input=$('#chatInput'),event=extra=>({key:'Enter',stopPropagation(){},preventDefault(){},...extra});
 input.compositionstart();input.keydown(event({key,keyCode:229}));input.compositionend();input.keydown(event({isComposing:false,keyCode:13}));assert.equal(sends,0);input.keyup(event({key:'Unidentified',keyCode:0}));input.keydown(event({shiftKey:true}));assert.equal(sends,0);input.keyup(event());input.keydown(event());assert.equal(sends,1);}
});
test('pointer completion after released IME typing does not swallow next Enter or modified shortcuts',()=>{
 const {$}=composerSetup();let sends=0;$('#chatForm').requestSubmit=()=>sends++;const input=$('#chatInput'),event=extra=>({key:'Enter',stopPropagation(){},preventDefault(){},...extra});
 input.compositionstart();input.keydown(event({key:'Process',keyCode:229}));input.keyup(event({key:'Unidentified',keyCode:0}));input.compositionend();
 for(const extra of [{shiftKey:true},{ctrlKey:true},{metaKey:true},{altKey:true},{defaultPrevented:true}]){input.keydown(event(extra));assert.equal(sends,0);}
 input.keydown(event());assert.equal(sends,1);
});

test('masked composing Enter/NumpadEnter code shields commit and modifier release cannot clear it',()=>{
 for(const code of ['Enter','NumpadEnter']){const {$}=composerSetup();let sends=0;$('#chatForm').requestSubmit=()=>sends++;const input=$('#chatInput'),event=extra=>({key:'Enter',stopPropagation(){},preventDefault(){},...extra});
 input.compositionstart();input.keydown(event({key:'Process',code,isComposing:true,keyCode:0}));input.compositionend();input.keyup(event({key:'Shift'}));input.keydown(event({keyCode:13}));assert.equal(sends,0);input.keyup(event({code}));input.keydown(event());assert.equal(sends,1);}
});


test('explicit departure no longer advertises automatic rejoining in composer or people status',()=>{
 const {context,$}=composerSetup();Object.assign(context,{authKnown:true,roomPhone:null,snapshot:null,renderLegacyControls(){},renderAvatarSharing(){},renderPeopleEntry(){},updateSignIn(){},navigator:{onLine:true}});
 context.network.sessionId=null;context.autoJoin.suppressed=true;
 vm.runInContext(connectionCode(),context);
 for(const state of ['preview','ready','offline','paused']){
  context.renderConnection(state);
  assert.match($('#composerHint').textContent,/직접 선택/);assert.match($('#peopleStatus').textContent,/혼자 둘러봐요/);
  assert.doesNotMatch($('#composerHint').textContent,/자동 참여/);assert.doesNotMatch($('#peopleStatus').textContent,/자동으로 참여/);
 }
 context.autoJoin.suppressed=false;context.renderConnection('guest');assert.match($('#composerHint').textContent,/로그인한 뒤 직접 참여/);
 context.renderConnection('expired');assert.doesNotMatch($('#composerHint').textContent,/로그인/);assert.doesNotMatch($('#peopleStatus').textContent,/로그인/);
 context.network.sessionId='new';context.renderConnection('live');assert.match($('#composerHint').textContent,/Enter 전송/);
});


test('all visible reentry controls disable offline and restore on recovery without a new request',()=>{
 const {context,$}=composerSetup();Object.assign(context,{authKnown:true,roomPhone:null,snapshot:null,renderLegacyControls(){},renderAvatarSharing(){},renderPeopleEntry(){},updateSignIn(){},navigator:{onLine:true}});context.network.sessionId=null;
 vm.runInContext(connectionCode(),context);
 for(const state of ['checking','connecting','offline','paused']){context.renderConnection(state);for(const id of ['#joinButton','#composerJoin','#confirmJoin','#participationRetry'])assert.equal($(id).disabled,true,id+' '+state);}
 context.renderConnection('ready');for(const id of ['#joinButton','#composerJoin','#confirmJoin','#participationRetry'])assert.equal($(id).disabled,false,id);
 context.navigator.onLine=false;context.renderConnection('ready');assert.equal($('#composerJoin').disabled,true);
});


test('retained movement outcome remains visible but is only actionable on a recovered live connection',()=>{
 const {context,$}=composerSetup();Object.assign(context,{authKnown:true,roomPhone:null,snapshot:null,renderLegacyControls(){},renderAvatarSharing(){},renderPeopleEntry(){},updateSignIn(){},navigator:{onLine:true}});context.network.pendingTransition={zoneId:'study'};
 vm.runInContext(connectionCode(),context);
 for(const state of ['offline','paused','reconnecting']){context.renderConnection(state);assert.equal($('#retryTransition').hidden,false);assert.equal($('#retryTransition').disabled,true);assert.match($('#zoneStatus').textContent,/확인/);}
 context.renderConnection('live');assert.equal($('#retryTransition').disabled,false);context.network.transitioning=true;context.renderConnection('live');assert.equal($('#retryTransition').disabled,true);
});

test('the mobile chat participation panel names the actual next step without a false login prompt',()=>{
 const {context,$}=composerSetup(),action=$('#composerJoin'),note=$('#chatGuest span');
 context.network.sessionId=null;const calls=[];$('#joinButton').click=()=>calls.push('existing participation');
 vm.runInContext(cut("$('#composerJoin').onclick=","$('#chatInput').addEventListener('input'"),context);
 for(const [state,flag,label,reason] of [
  ['ready',null,'나도 여기 있기',/닉네임·아바타·가상 이동/],
  ['guest',null,'로그인',/로그인한 뒤 직접 참여.*닉네임·아바타·가상 이동/],
  ['error','joinRequest','입장 결과 확인',/이전 입장 결과/],
  ['ready','outstandingJoin','입장 결과 확인',/이전 입장 결과/],
  ['expired',null,'다시 참여',/닉네임·아바타·가상 이동/],
 ]){
  context.network.joinRequest=flag==='joinRequest'?{}:null;
  context.network.outstandingJoin=flag==='outstandingJoin'?{}:null;
  context.updateComposer(state);assert.equal(action.textContent,label,state);assert.match(note.textContent,reason);
  if(state!=='guest')assert.doesNotMatch(note.textContent,/로그인/);
  assert.deepEqual(calls,[]);
 }
 $('#joinButton').disabled=true;context.updateComposer('offline');assert.equal(action.disabled,true);
 $('#joinButton').disabled=false;context.updateComposer('ready');action.onclick();assert.deepEqual(calls,['existing participation']);
 assert.match(html,/<div id="chatGuest" class="chat-guest"><span(?: tabindex="-1")?>참여하면 내 닉네임·아바타·가상 이동이 이 지역에 보여요\.<\/span>/);
});

for(const [mode,state,hasSession,target] of [
 ['first','ready',false,'#chatGuest span'],
 ['guest','guest',false,'#chatGuest span'],
 ['pending message','live',true,'#chatFeedback'],
 ['still sending','live',true,'#chatDock'],
 ['paused session','paused',true,'#chatDock'],
 ['ordinary live','live',true,'#chatInput'],
]){
 test('the existing mobile chat launcher focuses an eligible surface on '+mode,()=>{
  const {context,$}=composerSetup();
  let joins=0,sends=0,retries=0;
  Object.assign(context,{stopMobileMovement(){},setMobileTools(){},updateKeyboardViewport(){},chatOpen:false});
  const setComposer=cut('function setMobileComposer(','function stopMobileMovement(');
  const launcher=cut("$('#mobileChatToggle').onclick=","document.addEventListener('keydown',event=>");
  vm.runInContext('let mobileComposerOpen=false;'+setComposer+launcher,context);
  context.network.state=state;context.network.sessionId=hasSession?'current':null;
  if(mode==='pending message')context.network.pendingMessage={requestId:'old',text:'남겨 둔 인사'};
  if(mode==='still sending')context.sendBusy=true;
  context.network.send=()=>{sends++;};$('#joinButton').click=()=>{joins++;};
  $('#chatInput').value='남겨 둔 인사';
  context.updateComposer(state);
  if(mode==='pending message')$('#chatFeedback button').onclick=()=>{retries++;};
  $('#mobileChatToggle').focus();$('#mobileChatToggle').onclick();
  assert.equal($('#mobileChatToggle').attrs['aria-expanded'],'true');
  assert.ok(context.document.activeElement===$(target),mode+' should focus '+target);
  assert.equal($('#chatInput').value,'남겨 둔 인사');
  assert.equal(joins+sends+retries,0);
  $('#closeComposer').onclick();
  assert.equal($('#mobileChatToggle').attrs['aria-expanded'],'false');
  assert.ok(context.document.activeElement===$('#mobileChatToggle'));
 });
}
test('mobile non-action landing targets are programmatically focusable without changing tab order',()=>{
 assert.match(html,/<section id="chatDock"[^>]*tabindex="-1"/);
 assert.match(html,/<div id="chatGuest" class="chat-guest"><span tabindex="-1">/);
 assert.match(html,/<span tabindex="-1">[^<]+<\/span><button id="composerJoin"/);
 assert.match(fs.readFileSync(new URL('../../public/city/interior/room.css',import.meta.url),'utf8'),/\.mobile-composer-open \.mobile-launchers\{display:none\}/);
});

for(const changed of ['message only','visible participant','unchanged']){
 test('local expiry never substitutes the displayed roster for total occupancy · '+changed,()=>{
  const {context,$}=composerSetup();let tick,receivers=0;
  Object.assign(context,{setInterval:cb=>{tick=cb;},renderSpeech(){},receiveSnapshot(){receivers++;}});
  context.network.checkLease=()=>{};context.network.serverNow=()=>100;
  context.snapshot={occupancy:2,participants:[{own:true,expiresAt:changed==='visible participant'?90:120}],messages:[message('old',1,{expiresAt:changed==='message only'?90:120})]};
  vm.runInContext(source.slice(source.lastIndexOf('setInterval(',source.indexOf('network.checkLease();renderSpeech();')),source.indexOf('function renderLegacyControls(')),context);
  tick();
  assert.equal(context.snapshot.occupancy,changed==='visible participant'?null:2);
  assert.equal(receivers,changed==='unchanged'?0:1);
  assert.equal(context.snapshot.messages.length,changed==='message only'?0:1);
 });
}
test('live status does not announce zero or null while a refreshed total is unknown',()=>{
 const {context,$}=composerSetup(),phone=[];
 Object.assign(context,{authKnown:true,roomPhone:{updatePresence:data=>phone.push(data)},cafes:[{}],snapshot:null,renderLegacyControls(){},renderAvatarSharing(){},renderPeopleEntry(){},updateSignIn(){},navigator:{onLine:true}});
 Object.assign(context.network,{cafeId:'east',selfExpiresAt:120,serverNow:()=>100});
 const self={...person('s1'),own:true};
 vm.runInContext(connectionCode(),context);
 for(const occupancy of [0,null,2]){
  context.snapshot={cafeId:'east',sessionId:'s1',self,occupancy,participants:[self]};context.renderConnection('live');
  assert.equal($('#connectionLabel').textContent,'나 여기 있어요');
  assert.equal($('#peopleCount').textContent,occupancy===2?'2':'—');
  if(occupancy===2)assert.match($('#peopleButton').ariaLabel,/참여자 2명/);
  else assert.doesNotMatch($('#peopleButton').ariaLabel,/0명|null/);
  assert.equal(phone.at(-1).occupancy,occupancy===2?2:null);
 }
});

test('People foreground explains who is visibly nearby, separately from verified total attendance',()=>{
 const {context,$}=composerSetup(),status=$('#peopleStatus');let reads=0,writes=0,note=status.textContent;
 Object.defineProperty(status,'textContent',{get(){reads++;return note;},set(v){writes++;note=v;}});
 Object.assign(context,{authKnown:true,roomPhone:null,renderLegacyControls(){},renderAvatarSharing(){},renderPeopleEntry(){},updateSignIn(){},navigator:{onLine:true},currentZone:'plaza'});
 Object.assign(context.network,{cafeId:'east',selfExpiresAt:120,serverNow:()=>100});
 const self={...person('s1'),own:true},peers=[self,person('same'),person('study','study')];
 const make=(more={})=>({cafeId:'east',sessionId:'s1',self,participants:peers,occupancy:8,...more});
 vm.runInContext(connectionCode(),context);
 context.snapshot=make();context.renderConnection('live');
 assert.equal(status.textContent,'이 공간에 보이는 다른 참여자 1명');
 assert.equal($('#peopleCount').textContent,'8');
 const prior=writes;context.renderConnection('live');context.renderConnection('live');assert.equal(writes,prior);
 context.snapshot=make({occupancy:null,participants:[self,person('study','study')]});context.renderConnection('live');
 assert.equal(status.textContent,'이 공간에 보이는 다른 참여자가 없어요.');
 assert.equal($('#peopleCount').textContent,'—');
 context.currentZone='study';context.renderConnection('live');assert.equal(status.textContent,'이 공간에 보이는 다른 참여자 1명');
 assert(reads>0);
});
test('People never presents a nearby number from a stale region, lease, unauthenticated roster, or paused connection',()=>{
 const {context,$}=composerSetup(),localSelf={...person('s1'),own:true},current={cafeId:'east',sessionId:'s1',self:localSelf,participants:[localSelf,person('other')],occupancy:7};
 Object.assign(context,{authKnown:true,roomPhone:null,renderLegacyControls(){},renderAvatarSharing(){},renderPeopleEntry(){},updateSignIn(){},navigator:{onLine:true},currentZone:'plaza'});
 Object.assign(context.network,{cafeId:'east',selfExpiresAt:120,serverNow:()=>100});
 vm.runInContext(connectionCode(),context);
 for(const wrong of [{cafeId:'west'},{sessionId:'old'},{self:person('wrong')},{participants:[person('other')]}]){
  context.snapshot={...current,...wrong};context.renderConnection('live');assert.equal($('#peopleStatus').textContent,'참여자 수를 확인하고 있어요.');
 }
 context.snapshot=current;context.network.selfExpiresAt=100;context.renderConnection('live');assert.equal($('#peopleStatus').textContent,'참여자 수를 확인하고 있어요.');
 context.network.selfExpiresAt=120;context.navigator.onLine=false;context.renderConnection('live');assert.equal($('#peopleStatus').textContent,'참여자 수를 확인하고 있어요.');
 context.renderConnection('offline');assert.equal($('#peopleStatus').textContent,'연결을 확인 중이에요.');
});

test('existing zoom-safe People presence status exposes the whole local count as one polite message, not a new control',()=>{
 const start=html.indexOf('<dialog id="peopleDialog"'),end=html.indexOf('</dialog>',start),people=html.slice(start,end);
 const status=people.match(/<p id="peopleStatus"[^>]*>/)?.[0];
 assert.match(status,/\brole="status"/);assert.match(status,/\baria-atomic="true"/);
 assert.doesNotMatch(status,/tabindex|aria-live="assertive"/);
 assert.equal([...people.matchAll(/id="peopleStatus"/g)].length,1);
 assert.match(source,/const peopleStatus=\$\('#peopleStatus'\)/);assert.match(source,/if\(peopleStatus\.textContent!==peopleNote\)peopleStatus\.textContent=peopleNote/);
 assert.match(source,/이 공간에 보이는 다른 참여자 '/);
 assert.doesNotMatch(status,/peopleCount|지금 근처/);
});

test('top People never shows a green live badge or stale regional attendance until the current lease includes self',()=>{
 const {context,$}=composerSetup(), phone=[];
 Object.assign(context,{authKnown:true,roomPhone:{updatePresence:data=>phone.push(data)},renderLegacyControls(){},renderAvatarSharing(){},renderPeopleEntry(){},updateSignIn(){},navigator:{onLine:true},currentZone:'plaza'});
 Object.assign(context.network,{cafeId:'east',selfExpiresAt:120,serverNow:()=>100});
 const self={...person('s1'),own:true},good={cafeId:'east',sessionId:'s1',self,occupancy:7,participants:[self,person('peer')]};
 vm.runInContext(connectionCode(),context);
 for(const invalid of [null,{...good,cafeId:'west'},{...good,sessionId:'old'},{...good,participants:[person('peer')]}]){
  context.snapshot=invalid;context.renderConnection('live');
  assert.equal($('#statusDot').dataset.state,'connecting');
  assert.equal($('#connectionLabel').textContent,'참여 확인 중');
  assert($('#peopleCount').hidden);
  assert.doesNotMatch($('#peopleButton').ariaLabel,/나 여기 있어요|참여자 7명/);
  assert.equal(phone.at(-1).occupancy,null);assert.equal(phone.at(-1).confirmedRoster,false);assert.equal($('#participationNotice').hidden,false);
 }
 context.snapshot=good;context.renderConnection('live');
 assert.equal($('#statusDot').dataset.state,'live');assert.equal($('#peopleCount').textContent,'7');
 assert.equal(phone.at(-1).confirmedRoster,true);assert.equal(phone.at(-1).occupancy,7);assert.equal($('#participationNotice').hidden,true);
 assert.equal($('#peopleCount').hidden,false);assert.match($('#peopleButton').ariaLabel,/나 여기 있어요, 참여자 7명/);
 context.network.selfExpiresAt=100;context.renderConnection('live');
 assert.equal($('#statusDot').dataset.state,'connecting');assert($('#peopleCount').hidden);
 assert.equal(phone.at(-1).occupancy,null);assert.equal($('#participationNotice').hidden,false);
 context.network.selfExpiresAt=120;context.network.paused=true;context.renderConnection('live');
 assert.equal($('#connectionLabel').textContent,'참여 확인 중');
 assert($('#peopleCount').hidden);
 context.renderConnection('paused');assert.equal($('#connectionLabel').textContent,'연결 일시중지');
});
