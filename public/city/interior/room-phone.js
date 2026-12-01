import {getRegionalCafeConcept} from './regional-cafe-concepts.js';
export function seatOptionLabel(seat,seats,regionId){
 const concept=regionId&&seat.areaId&&getRegionalCafeConcept(regionId,seat.areaId);
 if(concept)seat={...seat,label:concept.name+seat.label.slice(seat.label.indexOf(' ·'))};
 const number=seat.tableId.match(/(?:table|bench)-(\d+)$/)?.[1];
 if(number)return seat.label.replace('벤치 ·','벤치 '+number+' ·').replace('인 테이블 ·','인 테이블 '+number+' ·');
 const names={'table-oat':'오트','table-moss':'모스','table-clay':'클레이','table-window':'햇살 창가','table-lounge':'라운지','table-shared':'커뮤니티'};
 return (names[seat.tableId]||'스터디')+' · '+seat.label+' · '+(seats.filter(s=>s.tableId===seat.tableId).findIndex(s=>s.id===seat.id)+1)+'번';
}
// Presentation adapted from ../android-ui.css + ../theme.css; shared wallpaper asset.
// The map phone's Android shell, adapted to existing plaza controls.
// No map renderer, iframe, independent connection, or second room session.
export const PRIMARY_COFFEE_ACTIONS=Object.freeze([
 ['people','users','함께 있는 사람','지금 같은 지역에 참여한 사람'],
 ['greet','chat','광장에 인사','같은 지역 모두에게 · 직접 전송'],
 ['proposals','cup','커피챗 제안함','광장을 나가 상대와 나만 보는 제안 확인']
].map(item=>Object.freeze(item)));
export function phonePresenceSummary({state='preview',regionLabel='',occupancy=null,hasSession=false,hasPendingJoin=false,confirmedRoster=false}={}){
 const live=state==='live'&&confirmedRoster===true;
 const labels={live:'나 여기 있어요',guest:'로그인하면 참여할 수 있어요',checking:'참여 상태 확인 중',connecting:'광장에 들어가는 중',reconnecting:'연결을 다시 확인 중',offline:'오프라인 · 연결 확인 필요',paused:'참여 일시중지',expired:'참여가 만료됐어요',error:'연결 확인이 필요해요',ready:hasPendingJoin||hasSession?'참여 결과를 아직 확인하지 못했어요':'아직 참여하지 않았어요',preview:'혼자 둘러보는 중'};
 const count=Number.isSafeInteger(occupancy)&&occupancy>=1?occupancy:null;
 return {live,label:state==='live'&&!live?'참여 확인 중':labels[state]||labels.preview,detail:live
  ?[regionLabel,count===1?'현재 나만 참여 중':count?('나 포함 '+count+'명 참여 중'):'참여 중','내 아바타 표시'].filter(Boolean).join(' · ')
  :hasSession||hasPendingJoin?'이전 참여 표시가 남아 있을 수 있어요 · 연결 후 확인해요.':''};
}
export function phonePeopleEntry({state='preview',hasSession=false,hasPendingJoin=false,confirmedRoster=false,checkingPreviousJoin=false}={}){
 if(hasSession)return {label:'함께 있는 사람',note:state==='live'&&confirmedRoster===true?'지금 같은 지역에 참여한 사람':'연결 상태와 참여자 확인',disabled:false};
 if(checkingPreviousJoin)return {label:'이전 입장 확인 중',note:'결과를 확인한 뒤 참여하거나 인사할 수 있어요',disabled:true};
 const unavailable={checking:['참여 상태 확인 중','확인되면 참여할 수 있어요'],connecting:['광장에 들어가는 중','입장이 끝나면 참여자를 볼 수 있어요'],offline:['오프라인','인터넷에 연결되면 참여할 수 있어요'],paused:['참여 일시중지','참여가 다시 활성화되면 시작할 수 있어요']}[state];
 if(unavailable)return {label:unavailable[0],note:unavailable[1],disabled:true};
 if(hasPendingJoin&&state!=='guest')return {label:'입장 결과 확인',note:'이전 입장 결과부터 확인해요 · 아직 참여 여부는 미확인',disabled:false};
 if(state==='guest')return {label:'로그인 안내',note:'로그인만으로는 참여가 표시되지 않아요.',disabled:false};
 return {label:'나도 여기 있기',note:'내 닉네임·아바타·가상 이동이 이 지역에 보여요',disabled:false};
}
// Reopening the menu starts at its three core actions, not an old tools scroll.
// Presentation only: do not reset inputs, drafts, presence or selected seats.
export function resetPhoneHome(phone){
 for(const detail of phone.querySelectorAll('details[open]'))detail.removeAttribute('open');
 phone.querySelector('.rp-viewport').scrollTop=0;
 phone.querySelector('#roomPhoneTitle').focus({preventScroll:true});
}
export function initRoomPhone({onPeople=()=>document.querySelector('#peopleButton').click(),canOpenPeople=()=>true,onGreet=()=>{},beforeOpen=()=>{},getSeats=()=>[],getRegionId=()=>null,onMap=()=>{},onSeat=()=>{},onMemo=()=>{}}={}){
 const phone=document.createElement('section');phone.id='roomPhone';phone.className='room-phone';phone.hidden=true;phone.setAttribute('aria-label','커피챗 휴대폰 메뉴');
 phone.innerHTML=`<div class="rp-hardware"><time class="rp-status-clock"></time><span class="rp-camera" aria-hidden="true"><i></i></span><span class="rp-signal" aria-hidden="true"><svg viewBox="0 0 42 14"><path d="M1 12h2V9H1zm4 0h2V6H5zm4 0h2V3H9zm4 0h2V0h-2zM20 3q5-5 10 0l-5 7Z"/><rect x="33" y="2" width="7" height="10" rx="1"/><path d="M35 0h3v2h-3z"/></svg></span></div><div class="rp-screen"><div class="rp-viewport"><header><strong tabindex="-1" id="roomPhoneTitle">판교 커피챗</strong><small>광장 도구</small></header><div class="rp-presence" role="status" aria-live="polite"><strong></strong><small></small></div><div class="rp-primary" aria-label="커피챗 시작"></div><details class="rp-extra"><summary>꾸미기 · 카페 · 더보기</summary><div class="rp-clock"><span class="rp-date"></span><strong class="rp-time"></strong></div><details class="rp-seats"><summary>키보드로 좌석 이동 <span aria-hidden="true">⌄</span></summary><label for="rpSeatSelect">좌석</label><select id="rpSeatSelect"></select><button id="rpSeatGo">이 좌석으로 이동</button></details><div class="rp-apps" aria-label="광장 도구"></div></details></div><p class="rp-navigation-status" role="status"></p><nav aria-label="광장으로 돌아가기"><button data-rp="return" class="rp-return"><span>광장으로 돌아가기</span></button></nav><button class="rp-homebar" aria-label="휴대폰 홈 화면"></button></div>`;
 const launcher=document.createElement('button');launcher.id='roomPhoneLauncher';launcher.className='room-phone-launcher';launcher.setAttribute('aria-controls','roomPhone');launcher.setAttribute('aria-expanded','false');launcher.setAttribute('aria-label','커피챗 시작 · 참여자, 인사, 제안함 메뉴 열기');launcher.innerHTML='<span class="rp-mini-phone" aria-hidden="true">▦</span><span class="rp-launcher-label">커피챗 시작</span><b class="rp-launcher-arrow" aria-hidden="true">↑</b>';
 document.body.append(phone,launcher);
 function openMapDestination(view){
  const url=view==='proposals'?'/city/?phone=proposals':view==='cafes'?'/city/?phone=cafes':null;
  if(!url)return false;
  const status=phone.querySelector('.rp-navigation-status');
  status.textContent='';
  // These links open separate pages. When the browser knows it is offline,
  // do not leave the plaza or offer to discard drafts for a failed navigation.
  if(navigator.onLine===false){
   status.textContent=view==='proposals'?'인터넷에 다시 연결된 뒤 제안함을 열 수 있어요.':'인터넷에 다시 연결된 뒤 실제 카페와 일정을 열 수 있어요.';
   return false;
  }
  // The existing guard owns the send/draft decision. Keep its reason visible
  // in this panel even if the scrollable menu is at the bottom.
  if(onMap(message=>{status.textContent=message;})===false)return false;
  location.assign(url);
 }
 const actions={greet:onGreet,proposals:()=>openMapDestination('proposals'),real:()=>openMapDestination('cafes'),memo:onMemo,cafes:()=>document.querySelector('#browseCafes').click(),chat:()=>document.querySelector('#chatToggle').click(),avatar:()=>document.querySelector('[data-open="avatarDialog"]').click(),profile:()=>document.querySelector('#customizeAvatar').click(),people:onPeople,settings:()=>document.querySelector('[data-open="settingsDialog"]').click(),stand:()=>document.querySelector('#standButton').click(),help:()=>document.querySelector('[data-open="helpDialog"]').click()};
 const apps=[['memo','chat','위치 한마디'],['cafes','cup','가상 카페'],['real','cup','실제 카페·일정'],['chat','chat','대화'],['avatar','user','아바타'],['profile','settings','꾸미기'],['stand','seat','일어나기'],['help','info','이용 방법'],['settings','settings','설정·도구']];
 for(const [key,icon,label,note]of PRIMARY_COFFEE_ACTIONS){const b=document.createElement('button');b.className='rp-primary-action';b.dataset.rp=key;b.innerHTML=`<svg aria-hidden="true"><use href="#i-${icon}"/></svg><span><strong>${label}</strong><small>${note}</small></span><span aria-hidden="true">›</span>`;phone.querySelector('.rp-primary').append(b);}
 for(const [key,icon,label]of apps){const b=document.createElement('button');b.className='rp-app';b.dataset.rp=key;b.innerHTML=`<span class="rp-app-icon rp-${key}"><svg aria-hidden="true"><use href="#i-${icon}"/></svg></span><strong>${label}</strong>`;phone.querySelector('.rp-apps').append(b);}
 function updatePresence(value){
  const summary=phonePresenceSummary(value),node=phone.querySelector('.rp-presence');
  const entry=phonePeopleEntry(value),peopleMode=value?.hasSession?'roster':value?.checkingPreviousJoin?'verifying-previous':value?.state==='guest'?'signin':value?.hasPendingJoin?'verify':'entry';
  let button=phone.querySelector('[data-rp="people"]');
  if(button.dataset.peopleMode!==peopleMode){
   // Opening a roster, sign-in guide, or result check cannot inherit a fresh entry.
   if(button.dataset.peopleMode){
    if(!phone.hidden&&document.activeElement===button)phone.querySelector('#roomPhoneTitle').focus({preventScroll:true});
    const fresh=button.cloneNode(true);button.disabled=true;button.replaceWith(fresh);button=fresh;
   }
   button.dataset.peopleMode=peopleMode;
  }
  let greet=phone.querySelector('[data-rp="greet"]');
  // A touch or key started on a greeting draft must not finish as a join
  // action, or vice versa, after connection/participation changes.
  const greetingMode=value?.hasSession?'composer':entry.disabled?'unavailable'
   :value?.state==='guest'?'hidden-guest':value?.hasPendingJoin?'verify':value?.state==='live'?'composer':'entry';
  if(greet.dataset.greetingMode!==greetingMode){
   if(greet.dataset.greetingMode){
    if(!phone.hidden&&document.activeElement===greet)phone.querySelector('#roomPhoneTitle').focus({preventScroll:true});
    const fresh=greet.cloneNode(true);greet.disabled=true;greet.replaceWith(fresh);greet=fresh;
   }
   greet.dataset.greetingMode=greetingMode;
  }
  // The sign-in guide already covers both actions for guests. Keep the
  // proposal inbox visible and restore the greeting once it has a distinct path.
  const hideGreeting=greetingMode==='hidden-guest';
  if(greet.hidden!==hideGreeting)greet.hidden=hideGreeting;
  const greetingLabel=greet.querySelector('strong'),greetingNote=greet.querySelector('small');
  // For someone not in the plaza, the first greeting click opens the
  // existing participation step, not the composer.
  const greetLabel=entry.disabled||value?.state==='live'||value?.hasSession?PRIMARY_COFFEE_ACTIONS[1][2]
   :greetingMode==='verify'?'입장 확인 후 광장에 인사':'참여 후 광장에 인사';
  // Keep the draft available to an existing participant even when sending
  // is suspended. Without a session these states cannot open even a draft.
  const greetNote=entry.disabled?entry.note:value?.hasSession&&value.state!=='live'
   ?'연결 확인 중 · 작성 중인 초안은 그대로'
   :greetingMode==='verify'?'이전 입장 결과부터 확인해요'
   :PRIMARY_COFFEE_ACTIONS[1][3];
  for(const action of [button,greet]){
   // Keep the keyboard in the open menu before disabling its active control.
   if(entry.disabled&&!action.disabled&&!phone.hidden&&document.activeElement===action){
    phone.querySelector('#roomPhoneTitle').focus({preventScroll:true});
   }
   action.disabled=entry.disabled||(action===greet&&hideGreeting);
  }
  if(greetingLabel.textContent!==greetLabel)greetingLabel.textContent=greetLabel;
  if(greetingNote.textContent!==greetNote)greetingNote.textContent=greetNote;
  for(const [selector,text]of [['strong',entry.label],['small',entry.note]]){const part=button.querySelector(selector);if(part.textContent!==text)part.textContent=text;}
  // Polling the same snapshot must not repeatedly mutate the polite live region.
  if(node.dataset.live!==String(summary.live))node.dataset.live=String(summary.live);
  for(const [selector,text]of [['strong',summary.label],['small',summary.detail]]){
   const part=node.querySelector(selector);if(part.textContent!==text)part.textContent=text;
  }
 }
 updatePresence();
 function setLauncherState(open){
  launcher.setAttribute('aria-expanded',String(open));
  launcher.setAttribute('aria-label',open?'커피챗 메뉴 닫고 광장으로 돌아가기':'커피챗 시작 · 참여자, 인사, 제안함 메뉴 열기');
  launcher.querySelector('.rp-launcher-label').textContent=open?'광장으로':'커피챗 시작';
  launcher.querySelector('.rp-launcher-arrow').textContent=open?'↓':'↑';
 }
 function close({focus=true}={}){if(phone.hidden)return;stopClock();phone.hidden=true;setLauncherState(false);phone.querySelector('.rp-navigation-status').textContent='';document.body.classList.remove('room-phone-open');document.dispatchEvent(new Event('room-phone-close'));if(focus)launcher.focus({preventScroll:true});}
 function open(){if(!phone.hidden)return;document.body.classList.add('room-phone-open');beforeOpen();const select=phone.querySelector('#rpSeatSelect');select.replaceChildren();const seats=getSeats();for(const seat of seats){const o=document.createElement('option');o.value=seat.id;o.textContent=seatOptionLabel(seat,seats,getRegionId());select.append(o);}phone.querySelector('#rpSeatGo').disabled=!select.options.length;phone.hidden=false;setLauncherState(true);document.body.classList.add('room-phone-open');document.dispatchEvent(new Event('room-phone-open'));resetPhoneHome(phone);startClock();}
 phone.querySelector('#rpSeatGo').onclick=()=>{if(phone.hidden||phone.querySelector('#rpSeatGo').disabled)return;const id=phone.querySelector('#rpSeatSelect').value;close();onSeat(id);};
 launcher.onclick=()=>phone.hidden?open():close();phone.querySelector('.rp-homebar').onclick=()=>resetPhoneHome(phone);
 phone.addEventListener('click',e=>{if(phone.hidden)return;const b=e.target.closest('[data-rp]');if(!b||b.disabled||b.hidden)return;if(['people','greet'].includes(b.dataset.rp)&&!canOpenPeople())return;if(b.dataset.rp==='return'){close();return;}if(['proposals','real'].includes(b.dataset.rp)){if(actions[b.dataset.rp]?.()!==false)close();return;}close();actions[b.dataset.rp]?.();});
 document.addEventListener('pointerdown',e=>{
  if(phone.hidden||e.button!==0||e.isPrimary===false||typeof e.target?.closest!=='function')return;
  if(!e.target.closest('#roomPhone,#roomPhoneLauncher'))close({focus:false});
 });
 phone.addEventListener('keydown',e=>{if(phone.hidden)return;e.stopPropagation();if(e.defaultPrevented||e.isComposing||e.keyCode===229)return;if(e.key==='Escape'){e.preventDefault();if(!e.repeat)close();return;}if(e.key==='Tab'){const buttons=[...phone.querySelectorAll('button,summary,select')].filter(el=>!el.disabled&&el.getClientRects().length&&(!el.closest('details:not([open])')||el.tagName==='SUMMARY'));if(e.shiftKey&&(document.activeElement===buttons[0]||document.activeElement.id==='roomPhoneTitle')){e.preventDefault();buttons.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){e.preventDefault();buttons[0].focus();}}});
 const clock=()=>{const date=new Date();const time=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);phone.querySelector('.rp-status-clock').textContent=time;phone.querySelector('.rp-time').textContent=time;phone.querySelector('.rp-date').textContent=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long'}).format(date);};
 let clockTimer=null;
 function startClock(){if(clockTimer!==null)return;clock();clockTimer=setInterval(clock,60000);}
 function stopClock(){if(clockTimer===null)return;clearInterval(clockTimer);clockTimer=null;}
 addEventListener('pagehide',()=>close({focus:false}));
 return {open,close,updatePresence};
}
