import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {getZoneSeats} from '../../public/city/interior/world.js';
import {seatOptionLabel} from '../../public/city/interior/room-phone.js';
const read=name=>fs.readFileSync(new URL('../../public/city/interior/'+name,import.meta.url),'utf8');
const source=read('room-client.js'),phone=read('room-phone.js'),css=read('room-phone.css'),html=read('index.html');
test('plaza phone is an independent lightweight launcher, not another map or session',()=>{
 assert.match(html,/room-phone.css/);assert.match(source,/initRoomPhone/);
 assert.doesNotMatch(phone,/\bfetch\(|new RoomConnection|<iframe|from.*phone\.js|from.*scene\.js/);
 for(const target of ['browseCafes','chatToggle','customizeAvatar','peopleButton','standButton'])assert.ok(phone.includes(target));
 assert.ok(phone.includes('settingsDialog'));assert.ok(phone.includes('helpDialog'));assert.ok(html.includes('moderationDialog'));assert.ok(html.includes('leaveButton'));
});
test('phone pause and sharing guard survive snapshots and initial scene readiness',()=>{
 const snapshot=source.slice(source.indexOf('function receiveSnapshot('),source.indexOf('function avatarMini('));
 assert.match(snapshot,/room-phone-open/);assert.match(source,/if\(document.hidden\|\|\$\('dialog\[open\]'\)\|\|document.body\?\.classList\?\.contains\('room-phone-open'\)/);
 const gate=source.slice(source.indexOf('canJoin:'),source.indexOf('function icon('));assert.match(gate,/room-phone-open/);
 assert.match(source,/room-phone-open',\(\)=>\{autoJoin.pause\(\);scene\?\.pause/);
 assert.match(source,/room-phone-close',\(\)=>\{autoJoin.observe\(network.state\)/);
 assert.match(phone,/e.stopPropagation\(\)/);assert.match(phone,/e.key==='Escape'/);assert.match(phone,/e.key==='Tab'/);
});
test('every current zone seat has a unique keyboard target without the old picker',()=>{
 assert.doesNotMatch(html,/seatDialog|마음[이에] 가는 자리/);
 for(const zone of ['plaza','study']){const seats=getZoneSeats(zone);assert.ok(seats.length);assert.equal(new Set(seats.map(s=>seatOptionLabel(s,seats))).size,seats.length);for(const s of seats)assert.ok(!seatOptionLabel(s,seats).includes(s.id));assert.equal(new Set(seats.map(s=>s.id)).size,seats.length);for(const s of seats)assert.ok(s.label);}
 assert.match(source,/getSeats:\(\)=>getZoneSeats\(currentZone\)/);assert.match(phone,/o.value=seat.id/);assert.match(phone,/onSeat\(id\)/);
});
test('mobile joystick can coexist with composer, but not focused typing, keyboard or phone',()=>{
 const fn=source.slice(source.indexOf('function mobileMovementAvailable()'),source.indexOf('function updateStick('));
 const flags=new Set(),input={},doc={hidden:false,activeElement:null,body:{classList:{contains:x=>flags.has(x)}}};const context={document:doc,mobileLayout:{matches:true},scene:{},sceneFailed:false,sceneStarting:false,zoneBusy:false,network:{pendingTransition:null},$:s=>s==='#chatInput'?input:null};vm.createContext(context);vm.runInContext(fn,context);
 assert.equal(context.mobileMovementAvailable(),true);flags.add('mobile-composer-open');assert.equal(context.mobileMovementAvailable(),true);doc.activeElement=input;assert.equal(context.mobileMovementAvailable(),false);doc.activeElement=null;
 for(const flag of ['room-phone-open','composer-keyboard']){flags.add(flag);assert.equal(context.mobileMovementAvailable(),false);flags.delete(flag);}
});
test('phone has motion fallback, 44px return and home, chat left anchors',()=>{
 assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/\.rp-return\{width:100%;min-height:44px\}/);assert.match(css,/\.rp-homebar\{min-height:44px\}/);assert.match(css,/\.chat-dock,\.chat-open \.chat-dock\{left:18px;right:auto/);
});
test('room reuses the map Android presentation without inheriting map runtime or global CSS',()=>{
 const android=fs.readFileSync(new URL('../../public/city/android-ui.css',import.meta.url),'utf8');
 const theme=fs.readFileSync(new URL('../../public/city/theme.css',import.meta.url),'utf8');
 assert.match(android,/width:356px;height:min\(750px/);
 assert.match(css,/width:328px;height:min\(680px/);
 for(const color of ['#bdc2c9','#14283d','#1f3b51'])assert.ok(android.includes(color)&&css.includes(color));
 for(const color of ['#faf7ef','#e7d5bd','#536d5d','#a56549','#fff0ad'])assert.ok(theme.includes(color)&&css.includes(color));
 assert.ok(fs.existsSync(new URL('../../public/city/ui/android-wallpaper.svg',import.meta.url)));
 assert.match(css,/url\('\.\.\/ui\/android-wallpaper.svg'\)/);
 assert.match(css,/\.rp-viewport\{flex:1;min-height:0;overflow:auto/);
 assert.match(phone,/class="rp-viewport"/);
 assert.doesNotMatch(phone,/import.*(?:phone\.css|android-ui|theme\.css|phone\.js)/);
});
test('phone focus cycle excludes disabled buttons and collapsed seating controls',()=>{
 assert.match(phone,/filter\(el=>!el.disabled&&el.getClientRects\(\).length/);
 assert.ok(phone.includes("el.closest('details:not([open])')||el.tagName==='SUMMARY'"));
 assert.match(phone,/launcher.focus\(\{preventScroll:true\}\)/);
 assert.match(css,/\.room-phone \.rp-app-icon\{width:48px;height:48px/);
 assert.match(css,/@media\(max-height:500px\)/);
 assert.match(css,/forced-colors:active/);
});

test('phone shortcuts remain outside the scrolling app viewport',()=>{
 assert.match(phone,/<div class="rp-apps" aria-label="광장 도구"><\/div><\/details><\/div><p class="rp-navigation-status" role="status"><\/p><nav/);
 assert.match(phone,/<\/nav><button class="rp-homebar"/);
 assert.match(css,/\.room-phone \.rp-screen nav\{flex:0 0 auto;/);
});

function syntheticPhoneDispatch({permission=true,disabled=false,action='people',hidden=false,taps=1}={}){
 const record=[],b={dataset:{rp:action},disabled},c={phone:{hidden,addEventListener(type,fn){assert.equal(type,'click');this.dispatch=fn;}},canOpenPeople(){record.push('availability');return permission;},actions:{people(){record.push('people');},greet(){record.push('greet');},real(){record.push('real');return false;},proposals(){record.push('proposals');return true;}},close(){record.push('close');c.phone.hidden=true;}};
 const a=phone.indexOf("phone.addEventListener('click'"),z=phone.indexOf("document.addEventListener('pointerdown'",a);
 vm.createContext(c);vm.runInContext(phone.slice(a,z),c);for(let i=0;i<taps;i++)c.phone.dispatch({target:{closest(){return b;}}});
 return record;
}
test('a stale people button keeps the phone visible and does not attempt participation if availability changed',()=>{
 assert.deepEqual(syntheticPhoneDispatch({permission:false}),['availability']);
 assert.deepEqual(syntheticPhoneDispatch({disabled:true}),[]);
});
test('valid participants handoff closes exactly once before requesting the existing action; other taps stay unchanged',()=>{
 assert.deepEqual(syntheticPhoneDispatch(),['availability','close','people']);
 assert.deepEqual(syntheticPhoneDispatch({action:'greet'}),['availability','close','greet']);
 assert.deepEqual(syntheticPhoneDispatch({action:'real'}),['real']);
 assert.deepEqual(syntheticPhoneDispatch({action:'proposals'}),['proposals','close']);
 assert.match(source,/canOpenPeople:canBeginPeopleEntry/);
});

test('the plaza phone dismisses only for an intentional primary press outside the sheet and launcher',()=>{
 const a=phone.indexOf("document.addEventListener('pointerdown'"),z=phone.indexOf("phone.addEventListener('keydown'",a);
 assert(a!==-1&&z>a);
 function audit({hidden=false,button=0,isPrimary=true,inside=false,nonElement=false}={}){
  const events=[],context={phone:{hidden},document:{addEventListener(type,fn){assert.equal(type,'pointerdown');this.dispatch=fn;}},close(options){events.push(options.focus);}};
  vm.createContext(context);vm.runInContext(phone.slice(a,z),context);
  const target=nonElement?{}:{closest:selector=>{assert.equal(selector,'#roomPhone,#roomPhoneLauncher');return inside?{}:null;}};
  context.document.dispatch({button,isPrimary,target});
  return events;
 }
 assert.deepEqual(audit(),[false]);
 for(const options of [{hidden:true},{inside:true},{button:2},{button:1},{isPrimary:false},{nonElement:true}])assert.deepEqual(audit(options),[],JSON.stringify(options));
});

test('closed plaza phone sleeps, and each open including after pagehide restarts its clock exactly once',()=>{
 const a=phone.indexOf(' function close('),z=phone.indexOf(' return {open,close,updatePresence};');
 const expected=[], handlers={}, elements=new Map(), listeners={};
 function el(key){if(!elements.has(key))elements.set(key,{addEventListener(){},replaceChildren(){},focus(){},options:[]});return elements.get(key);}
 const sheet={hidden:true,querySelector:el,addEventListener(){}};
 const d={querySelector:el,addEventListener(){},dispatchEvent(e){expected.push(e.type);},body:{classList:{add(){},remove(){}}}};
 const ctx={phone:sheet,launcher:{focus(){}},document:d,Event, setLauncherState(){},beforeOpen(){},getSeats:()=>[],resetPhoneHome(){},addEventListener:(type,cb)=>listeners[type]=cb,setInterval(cb,ms){expected.push(ms);handlers[0]=cb;return 0;},clearInterval(id){assert.equal(id,0);delete handlers[0];expected.push('clear');}};
 vm.createContext(ctx);vm.runInContext(phone.slice(a,z),ctx);
 assert.deepEqual(expected,[]);assert.ok(!handlers[0]);
 ctx.open();ctx.open();assert.deepEqual(expected,['room-phone-open',60000]);assert.ok(handlers[0]);
 listeners.pagehide();listeners.pagehide();assert.equal(sheet.hidden,true);assert.ok(!handlers[0]);
 ctx.open();assert.equal(sheet.hidden,false);assert.ok(handlers[0]);ctx.close();
 assert.deepEqual(expected,['room-phone-open',60000,'clear','room-phone-close','room-phone-open',60000,'clear','room-phone-close']);
});

test('a blocked map hand-off keeps its reason visible inside the phone without navigating or leaving',()=>{
 const calls=[],status={textContent:''},sheet={querySelector(selector){assert.equal(selector,'.rp-navigation-status');return status;}};
 const testContext={phone:sheet,navigator:{onLine:true},onMap(report){calls.push('guard');report('전송 결과를 먼저 확인해 주세요.');return false;},
  location:{assign(url){calls.push(url);}}};
 const a=phone.indexOf(' function openMapDestination('),z=phone.indexOf(' const actions=',a);
 assert(a>=0&&z>a,'the same navigation guard must expose its reason in the phone');
 assert.match(phone,/<p class="rp-navigation-status" role="status"><\/p><nav/);
 assert.match(css,/\.room-phone \.rp-navigation-status\{flex:0 0 auto/);
 vm.createContext(testContext);vm.runInContext(phone.slice(a,z),testContext);
 assert.equal(testContext.openMapDestination('proposals'),false);
 assert.deepEqual(calls,['guard']);assert.match(status.textContent,/전송 결과/);
 // Cancelling a draft discard emits no current block reason and never navigates.
 testContext.onMap=()=>false;assert.equal(testContext.openMapDestination('cafes'),false);
 assert.equal(status.textContent,'');assert.deepEqual(calls,['guard']);
 testContext.navigator.onLine=false;
 testContext.onMap=()=>{calls.push('unguarded');return true;};
 assert.equal(testContext.openMapDestination('proposals'),false);
 assert.match(status.textContent,/연결.*제안함/);assert.deepEqual(calls,['guard']);
 testContext.navigator.onLine=true;
 testContext.onMap=()=>true;testContext.openMapDestination('proposals');
 assert.equal(status.textContent,'');
 assert.deepEqual(calls,['guard','/city/?phone=proposals']);
});

test('plaza phone uses the labeled fixed footer as its one in-panel exit and preserves the Home reset',()=>{
 const markup=phone.split('phone.innerHTML=')[1].split('`;')[0];
 assert.equal((markup.match(/>광장으로 돌아가기</g)||[]).length,1);
 assert.doesNotMatch(markup,/rp-close|휴대폰 메뉴 내리기/);
 assert.deepEqual(syntheticPhoneDispatch({action:'return'}),['close']);
 assert.match(phone,/rp-homebar'\)\.onclick=\(\)=>resetPhoneHome\(phone\)/);
 assert.match(phone,/if\(e.key==='Escape'\)/);
});

test('the open plaza phone dismisses on a fresh Escape only, keeping composition and repeated keys local',()=>{
 const start=phone.indexOf(" phone.addEventListener('keydown'"),end=phone.indexOf(' const clock=',start);
 const calls=[],listeners={},sheet={hidden:false,addEventListener(type,fn){listeners[type]=fn;}};
 const ctx={phone:sheet,close(){calls.push('close');sheet.hidden=true;}};
 vm.runInNewContext(phone.slice(start,end),ctx);
 const press=extra=>{const events=[];listeners.keydown({key:'Escape',preventDefault(){events.push('prevent');},stopPropagation(){events.push('stop');},...extra});return events;};
 for(const extra of [{defaultPrevented:true},{isComposing:true},{keyCode:229},{repeat:true}]){
  const events=press(extra);
  assert.deepEqual(calls,[]);assert.equal(sheet.hidden,false);
  assert.equal(events.includes('prevent'),!!extra.repeat);
 }
 assert.ok(press({}).includes('prevent'));assert.deepEqual(calls,['close']);
 assert.deepEqual(press({repeat:true}),[]);assert.deepEqual(calls,['close']);
});

test('a delayed activation from a closed plaza phone cannot join, compose, navigate or move seats',()=>{
 for(const action of ['people','greet','proposals','real','return'])assert.deepEqual(syntheticPhoneDispatch({action,hidden:true}),[],action);
 for(const [action,one] of [['people',['availability','close','people']],['greet',['availability','close','greet']],['proposals',['proposals','close']]])assert.deepEqual(syntheticPhoneDispatch({action,taps:2}),one,action);
 const a=phone.indexOf(" phone.querySelector('#rpSeatGo').onclick"),z=phone.indexOf(' launcher.onclick=',a);
 const calls=[],move={disabled:false};const sheet={hidden:true,querySelector(s){return s==='#rpSeatSelect'?{value:'chair'}:move;}};
 vm.runInNewContext(phone.slice(a,z),{phone:sheet,close(){calls.push('close');sheet.hidden=true;},onSeat(id){calls.push(id);}});
 move.onclick();assert.deepEqual(calls,[]);
 sheet.hidden=false;move.disabled=true;move.onclick();assert.deepEqual(calls,[]);
 move.disabled=false;move.onclick();move.onclick();assert.deepEqual(calls,['close','chair']);
});

test('known offline real-café navigation stays in the plaza and only retries on a fresh tap',()=>{
 const a=phone.indexOf(' function openMapDestination('),z=phone.indexOf(' const actions=',a);
 const order=[],status={textContent:''},navigator={onLine:false};
 const ctx={phone:{querySelector:()=>status},navigator,onMap(){order.push('leave-guard');return true;},location:{assign(url){order.push(url);}}};
 vm.runInNewContext(phone.slice(a,z),ctx);
 assert.equal(ctx.openMapDestination('cafes'),false);
 assert.match(status.textContent,/연결.*실제 카페/);
 assert.deepEqual(order,[],'must not invoke the guard that can clear chat drafts and leave the room');
 navigator.onLine=true;
 assert.deepEqual(order,[],'reconnect does not replay an earlier click');
 ctx.openMapDestination('cafes');assert.equal(status.textContent,'');
 assert.deepEqual(order,['leave-guard','/city/?phone=cafes']);
});
