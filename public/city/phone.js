import {createCafePresence} from './cafe-presence.js';
import {openCafeProfile} from './cafe-profile.js';
import {createSharedPlans} from './shared-plans.js';
import {placeGuide} from './places.js';
import {loadingScreen} from './loading-screen.js';
import {safeURL} from './cafe-utils.js';
import {PocketStore,POCKET_KEY,formatPlan} from './pocket-store.js';
const $=s=>document.querySelector(s),el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const icons={plan:'<rect x="4" y="6" width="20" height="19" rx="3"/><path d="M9 3v6m10-6v6M4 12h20m-15 6h3m4 0h3"/>',coffee:'<path d="M6 8h13v8a5 5 0 0 1-5 5h-3a5 5 0 0 1-5-5Z"/><path d="M19 9h2a3 3 0 1 1 0 6h-2M5 24h17M10 3v2m5-2v2"/>',save:'<path d="M8 4h12v22l-6-4-6 4Z"/>',route:'<path d="M8 5h12a3 3 0 0 1 3 3v12H5V8a3 3 0 0 1 3-3Zm-3 8h18M9 20l-3 5m13-5 3 5M10 24h8"/><circle cx="9" cy="17" r=".7"/><circle cx="19" cy="17" r=".7"/>',memo:'<path d="M7 4h16v17l-6 5H7Z"/><path d="M17 26v-6h6M11 10h8m-8 5h8"/>',city:'<path d="M4 26V11h8v15m0 0V4h13v22M2 26h25M16 9h1m4 0h1m-6 5h1m4 0h1m-6 5h1m4 0h1M7 16h2m-2 5h2"/>',more:'<circle cx="14" cy="14" r="4"/><path d="m11 3-1 4-4 1-3 3 2 3-1 4 4 2 2 4h4l3 2 3-3 4-1 1-4-2-3 1-4-4-2-2-4Z"/>',search:'<circle cx="12" cy="12" r="7"/><path d="m17 17 7 7"/>',home:'<path d="m4 13 10-9 10 9v12h-7v-8h-6v8H4Z"/>'};
const icon=name=>`<svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]||icons.more}</svg>`;
const phone=el('section','coffee-phone');phone.id='coffeePhone';phone.setAttribute('aria-label','판교 커피챗 휴대폰 메뉴');phone.inert=false;
phone.innerHTML=`<div class="phone-hardware"><span class="phone-wordmark" id="phoneStatusClock">17:30</span><span class="phone-speaker" aria-hidden="true"><i></i></span><span class="phone-signal" aria-hidden="true"><svg viewBox="0 0 42 14"><path d="M1 12h2V9H1zm4 0h2V6H5zm4 0h2V3H9zm4 0h2V0h-2z"/><path d="M20 3q5-5 10 0l-5 7Z"/><rect x="33" y="2" width="7" height="11" rx="1"/><path d="M35 0h3v2h-3z"/></svg></span><button id="phoneClose" aria-label="휴대폰 메뉴 내리기">⌄</button></div><div class="phone-screen"><div class="phone-bar"><button id="phoneBack" aria-label="카페 목록으로 돌아가기" hidden>‹</button><strong id="phoneTitle" tabindex="-1">판교 커피챗</strong></div><div id="phoneViewport">
<section class="phone-page" id="phoneHome"><div class="phone-home-clock"><span id="phoneDate">11월 4일 수요일</span><strong id="phoneClock">17:30</strong></div><div class="phone-app-grid" aria-label="주요 바로가기"><button class="phone-app" data-pocket="cafes"><span class="app-icon app-coffee">${icon('coffee')}</span><strong>카페</strong></button><button class="phone-app" id="homeProposals" type="button" data-pocket="proposals" aria-label="커피챗 제안함"><span class="app-icon app-coffee">${icon('coffee')}</span><strong>제안함</strong></button><button class="phone-app" data-pocket="saved"><span class="app-icon app-save">${icon('save')}</span><strong>저장</strong><small id="homeSavedCount">0곳</small></button><button class="phone-app" id="homeRoom"><span class="app-icon app-room">${icon('coffee')}</span><strong>가상 카페</strong></button></div><details id="phoneHomeExtras" class="phone-home-extra"><summary>도구 더보기</summary><div class="phone-app-grid" aria-label="추가 바로가기"><button class="phone-app" data-pocket="transit"><span class="app-icon app-route">${icon('route')}</span><strong>교통</strong></button><button class="phone-app" id="homeMemo"><span class="app-icon app-memo">${icon('memo')}</span><strong>위치 메모</strong></button><button class="phone-app" data-pocket="city"><span class="app-icon app-city">${icon('city')}</span><strong>도시</strong></button><button class="phone-app" id="homePlans"><span class="app-icon app-plan"><svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="6" width="20" height="19" rx="3"/><path d="M9 3v6m10-6v6M4 12h20m-15 6h3m4 0h3"/></svg></span><strong>계획</strong></button><button class="phone-app" data-pocket="shared"><span class="app-icon app-shared">${icon('plan')}</span><strong>공유 일정</strong></button><button class="phone-app" id="homeMap"><span class="app-icon app-map">${icon('home')}</span><strong>지도 보기</strong></button><button class="phone-app" data-pocket="more"><span class="app-icon app-more">${icon('more')}</span><strong>설정·도구</strong></button></div></details><button class="phone-plan-widget" data-pocket="saved" hidden><span>다음 커피챗</span><strong id="homeNextPlan"></strong><b>›</b></button><button class="phone-home-search" data-pocket="cafes">${icon('search')}<span>판교 카페 검색</span><b id="phoneCafeCount" hidden aria-hidden="true"></b></button></section>
<section class="phone-page" id="phoneSaved" hidden><div class="pocket-page-heading"><h2>저장</h2><p>이 브라우저에만 저장</p></div><h3>저장한 카페 <span id="savedCount">0</span></h3><div id="pocketSavedList"></div><h3>내 계획 <span id="planCount">0</span></h3><div id="pocketPlanList"></div><p class="pocket-footnote">공용 기기 열람 가능 · 브라우저 데이터 삭제 시 소실</p><button id="clearPocket" class="pocket-text">장소·계획 모두 지우기</button></section>
<section class="phone-page" id="phoneTransit" hidden><div class="pocket-page-heading"><h2>교통</h2></div><div class="transit-illustration" aria-hidden="true"><span>${icon('route')}</span><i>········</i><span>${icon('coffee')}</span></div><button id="transitSelected" class="pocket-primary">카페부터 고르기 ↗</button></section>
<section class="phone-page" id="phoneBuilding" hidden><span id="buildingBadge" class="pocket-kicker"></span><h2 id="buildingName"></h2><p id="buildingDescription"></p><a id="buildingSource" class="pocket-text" target="_blank" rel="noopener noreferrer">확인 출처 ↗</a><h3>주변 카페</h3><p class="pocket-footnote">직선거리 · 입점 미확인</p><div id="buildingCafes"></div><button id="buildingCafeList" class="pocket-primary">주변 카페 목록 열기</button><details class="pocket-details"><summary>건물 정보</summary><p id="buildingAccuracy"></p></details></section><section class="phone-page" id="phoneMore" hidden><div class="pocket-page-heading"><h2>설정·도구</h2></div><p class="pocket-footnote">지도·카페는 누구나, 메모·공유 일정은 로그인 후 이용해요.</p><a class="visitor-signin" href="/signin-with-chatgpt?return_to=%2Fcity%2Findex.html" target="_top">ChatGPT로 로그인</a><button class="pocket-menu" id="pocketMemo"><span class="pocket-icon yellow">${icon('memo')}</span><span><strong>내 위치에 메모</strong></span><b>↗</b></button><button class="pocket-menu" id="pocketBrowse"><span class="pocket-icon peach">${icon('memo')}</span><span><strong>동네 메모 보기</strong></span><b>↗</b></button><button class="pocket-menu" id="pocketCity"><span class="pocket-icon mint">${icon('city')}</span><span><strong>도시 둘러보기</strong></span><b>↗</b></button><button class="pocket-menu" id="pocketMap"><span class="pocket-icon lilac">${icon('home')}</span><span><strong>지도 크게 보기</strong></span><b>↗</b></button><button class="pocket-menu" id="pocketInfo"><span class="pocket-icon mint">${icon('more')}</span><span><strong>모델·출처</strong></span><b>↗</b></button></section>
</div><p id="pocketStatus" role="status" aria-live="polite"></p><button id="pocketCatalogRetry" type="button" hidden>카페 목록 다시 불러오기</button><nav class="phone-nav" aria-label="커피챗 메뉴"><button data-pocket="home" aria-current="page"><span>${icon('home')}</span>홈</button><button data-pocket="cafes"><span>${icon('coffee')}</span>카페</button><button data-pocket="saved"><span>${icon('save')}</span>저장</button><button type="button" data-pocket="proposals" aria-label="커피챗 제안함"><span>${icon('coffee')}</span>제안함</button><button data-pocket="more"><span>${icon('more')}</span>도구</button></nav><button class="phone-homebar" id="phoneHomeGesture" aria-label="휴대폰 홈 화면"></button></div>`;
const dock=el('button','phone-dock');dock.id='phoneDock';dock.setAttribute('aria-controls','coffeePhone');dock.setAttribute('aria-expanded','false');dock.setAttribute('aria-label','커피챗 제안함 열기');dock.innerHTML='<span><strong>커피챗 제안함</strong></span><b aria-hidden="true">↑</b>';
phone.append(dock);document.body.append(phone);$('#phoneHome').insertBefore($('.phone-plan-widget'),$('.phone-app-grid'));$('#homeSavedCount').hidden=true;document.body.classList.add('pocket-ui','phone-shell-ui','android-ui');phone.classList.add('home-mode');$('.phone-screen').inert=true;$('#phoneClose').inert=true;
const viewport=$('#phoneViewport'),places=$('#places'),detail=$('#placeDetail');viewport.append(places,detail);places.hidden=true;
const saveActions=el('div','pocket-detail-actions');saveActions.innerHTML='<button id="saveCafe" type="button" aria-pressed="false">♡ 장소 저장</button><button id="planCafe" type="button">▦ 만남 계획</button>';detail.append(saveActions);
const planForm=el('form','pocket-plan-form');planForm.id='pocketPlanForm';planForm.hidden=true;planForm.innerHTML='<h3>내 계획</h3><p id="planCafeName"></p><label>날짜·시간 <small>한국 시간 (KST)</small><input id="planTime" type="datetime-local" required></label><label>시간<select id="planMinutes"><option value="30">30분</option><option value="60" selected>1시간</option><option value="90">1시간 30분</option></select></label><p>저장: 이 브라우저만 · 공유: 확인 후 로그인한 방문자에게. 예약·초대·알림 없음.</p><div><button type="submit" class="pocket-primary">내 계획 저장</button><button type="button" id="shareCafePlan">일정 공유</button><button type="button" id="cancelPlan" class="pocket-text">취소</button></div>';saveActions.after(planForm);const photoFigure=$('.detail-image');photoFigure.after(saveActions,planForm);
const photoCredits=el('details','pocket-details cafe-photo-credits');photoCredits.id='cafePhotoCredits';photoCredits.append(el('summary','','사진 출처·라이선스'));detail.append(photoCredits);const photoLicense=el('a','');photoLicense.id='detailPhotoLicense';photoLicense.target='_blank';photoLicense.rel='noopener noreferrer';const attribution=el('p','');attribution.id='detailAttribution';const trademark=el('p','');trademark.id='detailTrademark';photoCredits.append($('#detailPhotoCaption'),attribution,$('#detailPhotoSource'),photoLicense,$('#detailPhotoOriginal'),$('#detailUsage'),trademark);$('#placeNavigationStatus').hidden=true;const logoCredit=el('span','logo-credit-overlay');logoCredit.id='detailLogoCredit';logoCredit.hidden=true;$('#detailPhotoFrame').append(logoCredit);

let current='home',isOpen=false,store=null,trigger=null,directoryScroll=0,detailFromInbox=false,inboxReturn=null,inboxCafeOrigin=null,inboxBrowseOrigin=null,accountContextVersion=0,inboxCatalogRetry=null,queuedInboxCafe=null,navigationVersion=0,feedbackVersion=0,dismissGesture=null;placeGuide.onLayout=()=>{viewport.scrollTop=0};
const sharedPlans=createSharedPlans({viewport,records:()=>placeGuide.records,onCafe:key=>placeGuide.open(key,$('#phoneTitle')),onStatus:feedback});
const sharedCafeLink=el('button','shared-detail-link','공유 일정');sharedCafeLink.type='button';sharedCafeLink.onclick=()=>{const key=placeGuide.selected?.key;navigate('shared');sharedPlans.show(key)};saveActions.after(sharedCafeLink);
const cafePresence=createCafePresence({viewport,detail,onInbox:openInboxFromCafe,onCafe:openProposalCafe,onBrowseCafes:openCatalogFromInbox,onOpenCheckedInCafe:openCurrentCheckedInCafe,cafeName:key=>placeGuide.catalogState==='ready'?placeGuide.records.find(c=>c.key===key)?.name:null,onStatus:feedback});
function openCurrentCheckedInCafe(key){
 // The presence panel alone authorizes this exact read-only catalogue key.
 if(!isOpen||current!=='cafes'||!placeGuide.isOpen||detailFromInbox||
  document.visibilityState==='hidden'||document.querySelector('dialog[open]')||
  placeGuide.catalogState!=='ready'||placeGuide.selected?.key===key||
  !placeGuide.records.some(cafe=>cafe.key===key))return;
 placeGuide.open(key,placeGuide.nodes.get(key)||$('#phoneTitle'));
}
function renderCatalogBack(){
 const back=$('#phoneBack');
 back.hidden=!inboxBrowseOrigin;
 if(inboxBrowseOrigin)back.setAttribute('aria-label','커피챗 제안함으로 돌아가기');
}
function openCatalogFromInbox(){
 if(!isOpen||current!=='proposals'||document.visibilityState==='hidden')return;
 const origin={scrollTop:viewport.scrollTop};
 navigate('cafes',true,{freshCafeSearch:true});
 inboxBrowseOrigin=origin;renderCatalogBack();
 // Browse is not the explicit Home search action. Keep title focus so
 // the list stays visible and the mobile keyboard does not cover it.
}
function clearInboxBrowseOrigin(restoreFocus=false){
 if(!inboxBrowseOrigin)return;
 inboxBrowseOrigin=null;
 if(current!=='cafes'||placeGuide.isOpen)return;
 const focused=document.activeElement===$('#phoneBack');renderCatalogBack();
 if(focused&&restoreFocus&&isOpen)$('#phoneTitle').focus({preventScroll:true});
}
function returnToBrowseInbox(){
 const origin=inboxBrowseOrigin,reading=navigate('proposals'),version=navigationVersion,context=accountContextVersion,title=$('#phoneTitle');
 return Promise.resolve(reading).then(()=>{
  if(!isOpen||current!=='proposals'||version!==navigationVersion||context!==accountContextVersion||
    document.visibilityState==='hidden'||document.activeElement!==title||viewport.scrollTop!==0)return;
  const browse=$('#browseProposalCafes');
  if(!browse?.isConnected||browse.hidden||browse.disabled||!browse.getClientRects().length)return;
  viewport.scrollTop=origin.scrollTop;browse.focus({preventScroll:true});
 });
}
function openInboxFromCafe(){
 if(detailFromInbox)return backFromCafe();
 if(!placeGuide.isOpen||!placeGuide.selected)return navigate('proposals');
 // Only a public catalogue key and its local directory position travel with this view.
 const origin={key:placeGuide.selected.key,trigger:placeGuide.trigger,scrollTop:directoryScroll};
 const reading=navigate('proposals');
 inboxCafeOrigin=origin;
 const back=$('#phoneBack');back.hidden=false;back.setAttribute('aria-label','카페 정보로 돌아가기');
 return reading;
}
function clearInboxCafeOrigin(restoreFocus=false){
 if(!inboxCafeOrigin)return;
 inboxCafeOrigin=null;
 if(current==='proposals'&&!placeGuide.isOpen){
  const back=$('#phoneBack'),focused=document.activeElement===back;
  back.hidden=true;
  if(restoreFocus&&focused&&isOpen)$('#phoneTitle').focus({preventScroll:true});
 }
}
for(const event of ['pangyo-auth-changed','pangyo-account-changed','pangyo-cafe-viewer-change','pangyo-auth-required'])addEventListener(event,()=>{accountContextVersion++;clearQueuedInboxCafe();clearInboxCafeOrigin(true);clearInboxCatalogRetry(true);clearInboxBrowseOrigin(true);});
function goBack(){
 if(placeGuide.isOpen)return backFromCafe();
 if(current==='cafes'&&inboxBrowseOrigin)return returnToBrowseInbox();
 const origin=inboxCafeOrigin;
 if(current!=='proposals'||!origin)return;
 clearInboxCafeOrigin();
 if(!placeGuide.records.some(cafe=>cafe.key===origin.key)){
  $('#phoneTitle').focus({preventScroll:true});feedback('현재 카페 목록에서 이 장소를 찾을 수 없어요.',true);return;
 }
 navigate('cafes',false);placeGuide.open(origin.key,origin.trigger);directoryScroll=origin.scrollTop;
}
const catalogRetryControl=$('#pocketCatalogRetry');
function clearInboxCatalogRetry(moveFocus=false){
 const previous=inboxCatalogRetry;inboxCatalogRetry=null;
 const hadFocus=document.activeElement===catalogRetryControl;
 catalogRetryControl.hidden=true;catalogRetryControl.setAttribute('aria-busy','false');previous?.dismiss?.();
 if(moveFocus&&hadFocus&&isOpen&&current==='proposals')$('#phoneTitle').focus({preventScroll:true});
}
function currentInboxTarget(request){
 if(request!==inboxCatalogRetry||!isOpen||current!=='proposals'||document.visibilityState==='hidden')return null;
 const row=request.resolveReturn();
 return row?.isConnected&&!row.hidden&&row.getClientRects().length?row:null;
}
catalogRetryControl.onclick=async()=>{
 const request=inboxCatalogRetry;
 if(!request||request.pending)return;
 if(!currentInboxTarget(request)){clearInboxCatalogRetry(true);return;}
 request.pending=true;catalogRetryControl.setAttribute('aria-busy','true');
 request.dismiss=feedback('카페 목록을 다시 불러오는 중이에요.');
 const statusVersion=feedbackVersion;
 await placeGuide.retryCatalog({fromInbox:true});
 if(request!==inboxCatalogRetry)return;
 const target=currentInboxTarget(request);
 if(!target){clearInboxCatalogRetry(true);return;}
 const ownsStatus=statusVersion===feedbackVersion;
 if(placeGuide.catalogState==='failed'){
  request.pending=false;catalogRetryControl.setAttribute('aria-busy','false');
  if(ownsStatus)request.dismiss=feedback('카페 목록을 불러오지 못했어요. 연결을 확인하고 다시 눌러 주세요.',true);
  return;
 }
 const retainedFocus=document.activeElement===catalogRetryControl;
 clearInboxCatalogRetry();
 if(retainedFocus)target.focus({preventScroll:true});
 if(ownsStatus&&placeGuide.catalogState==='ready'){
  if(placeGuide.records.some(cafe=>cafe.key===request.key))feedback('목록을 불러왔어요. 카페를 열려면 카페 보기를 눌러 주세요.');
  else feedback('현재 카페 목록에서 이 장소를 찾을 수 없어요.',true);
 }
};
function clearQueuedInboxCafe(){
 const previous=queuedInboxCafe;queuedInboxCafe=null;previous?.dismiss();
}
addEventListener('pagehide',clearQueuedInboxCafe);
document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='hidden')clearQueuedInboxCafe();});
function waitForInitialProposalCafe(key,resolveReturn){
 if(placeGuide.catalogRetrying||!placeGuide.pending||!isOpen||current!=='proposals'||document.visibilityState==='hidden')return null;
 const row=resolveReturn?.();
 if(!row?.isConnected||row.hidden||row.disabled||row.inert||!row.getClientRects().length||document.querySelector('dialog[open]'))return null;
 clearQueuedInboxCafe();
 const request={row,focus:document.activeElement,scroll:viewport.scrollTop,dismiss:feedback('카페 목록을 불러오는 중이에요.')};
 queuedInboxCafe=request;
 const unchanged=()=>queuedInboxCafe===request&&isOpen&&current==='proposals'&&document.visibilityState!=='hidden'&&
  !document.querySelector('dialog[open]')&&document.activeElement===request.focus&&viewport.scrollTop===request.scroll&&
  resolveReturn()===row&&row.isConnected&&!row.hidden&&!row.disabled&&!row.inert&&row.getClientRects().length;
 return Promise.resolve(placeGuide.pending).then(()=>{
  const ok=unchanged();
  if(queuedInboxCafe===request)clearQueuedInboxCafe();
  if(ok&&placeGuide.catalogState!=='loading')openProposalCafe(key,resolveReturn);
 },()=>{
  const ok=unchanged();
  if(queuedInboxCafe===request)clearQueuedInboxCafe();
  if(ok)feedback('카페 목록을 불러오지 못했어요. 카페 목록에서 다시 확인해 주세요.',true);
 });
}
function openProposalCafe(key,resolveReturn){
 if(placeGuide.catalogState==='loading'){
  if(inboxCatalogRetry&&(inboxCatalogRetry.key!==key||currentInboxTarget(inboxCatalogRetry)!==resolveReturn?.()))clearInboxCatalogRetry(true);
  return waitForInitialProposalCafe(key,resolveReturn)??feedback('카페 목록을 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요.');
 }
 clearQueuedInboxCafe();
 if(placeGuide.catalogState==='failed'){
  if(current==='proposals'&&isOpen&&typeof resolveReturn==='function'&&placeGuide.canRetryCatalog?.()){
   const request={key,resolveReturn,pending:false};inboxCatalogRetry=request;
   const target=currentInboxTarget(request);
   if(target){
    catalogRetryControl.hidden=false;
    if(document.activeElement===target)catalogRetryControl.focus({preventScroll:true});
    request.dismiss=feedback('카페 목록을 열지 못했어요. 카페 목록 다시 불러오기를 눌러 주세요.',true);return;
   }
   clearInboxCatalogRetry();
  }
  return feedback('카페 목록을 불러오지 못했어요. 카페 목록에서 다시 확인해 주세요.',true);
 }
 if(!placeGuide.records.some(cafe=>cafe.key===key))return feedback('현재 카페 목록에서 이 장소를 찾을 수 없어요.',true);
 if(current==='proposals'&&typeof resolveReturn==='function')inboxReturn={key,resolveReturn,scrollTop:viewport.scrollTop,viewer:accountContextVersion};
 feedback('');placeGuide.open(key,$('#phoneTitle'));
}
const profileMenu=el('button','pocket-menu');profileMenu.id='pocketCafeProfile';profileMenu.innerHTML='<span class="pocket-icon mint">'+icon('more')+'</span><span><strong>내 소개 설정</strong></span><b>↗</b>';profileMenu.onclick=()=>openCafeProfile();$('#phoneMore').append(profileMenu);
const cafeRoomLink=el('a','cafe-room-entry','가상 카페 입장 ↗');cafeRoomLink.id='enterCafeRoom';cafeRoomLink.href='/city/interior/';sharedCafeLink.after(cafeRoomLink);
$('#shareCafePlan').onclick=()=>sharedPlans.openShare(placeGuide.selected?.key,$('#planTime').value,Number($('#planMinutes').value));
function feedback(text,error=false){
 const version=++feedbackVersion,status=$('#pocketStatus');status.textContent=text;status.classList.toggle('error',error);
 // Let the originating panel remove its own receipt, never a newer phone message.
 return ()=>{if(version===feedbackVersion)feedback('');};
}
function open(view=current,focus=true){if(!isOpen){const target=document.activeElement;trigger=target&&target!==document.body?target:null;}isOpen=true;$('.phone-screen').inert=false;$('#phoneClose').inert=false;phone.classList.add('open');document.body.classList.add('phone-open');dock.setAttribute('aria-expanded','true');dock.inert=true;dispatchEvent(new Event('pangyo-pocket-open'));if(view!==current)navigate(view,false);if(focus)$('#phoneTitle').focus({preventScroll:true})}
function close(restoreFocus=true){const wasOpen=isOpen;dismissGesture=null;clearQueuedInboxCafe();clearInboxCafeOrigin();clearInboxCatalogRetry();clearInboxBrowseOrigin();cafePresence.hide();sharedPlans.hide();placeGuide.close(false);planForm.hidden=true;isOpen=false;$('.phone-screen').inert=true;$('#phoneClose').inert=true;phone.classList.remove('open');document.body.classList.remove('phone-open');dock.inert=false;dock.setAttribute('aria-expanded','false');const returnTarget=trigger;trigger=null;if(restoreFocus!==false){
 const eligible=returnTarget?.isConnected&&!returnTarget.disabled&&!returnTarget.hidden&&!returnTarget.inert&&
   !returnTarget.closest?.('[inert],[hidden]')&&returnTarget.getClientRects?.().length&&
   getComputedStyle(returnTarget).visibility==='visible'&&typeof returnTarget.focus==='function';
 (eligible?returnTarget:dock).focus({preventScroll:true});
}if(wasOpen)dispatchEvent(new Event('pangyo-city-request'));}
addEventListener('pangyo-community-open',()=>{if(isOpen)close(false)});
function navigate(view,focus=true,{freshCafeSearch=false}={}){if(!['home','cafes','saved','transit','more','city','building','shared','proposals'].includes(view))return;if(view==='city'&&placeGuide.failed){feedback('3D 사용 불가 · 카페·길찾기 이용 가능',true);return;}if(view!=='proposals')dispatchEvent(new Event('pangyo-city-request'));dismissGesture=null;navigationVersion++;clearQueuedInboxCafe();clearInboxCafeOrigin();clearInboxCatalogRetry();clearInboxBrowseOrigin();cafePresence.hide();sharedPlans.hide();placeGuide.close(false);planForm.hidden=true;current=view;phone.classList.toggle('home-mode',view==='home');if(view==='home')$('#phoneHomeExtras').open=false;feedback('');for(const [id,key]of [['phoneHome','home'],['phoneSaved','saved'],['phoneTransit','transit'],['phoneMore','more'],['phoneBuilding','building']])$('#'+id).hidden=key!==view;places.hidden=!['cafes','city'].includes(view);if(!places.hidden){places.classList.remove('collapsed');placeGuide.setTab(view==='city'?'city':'samples',{freshCafeSearch})}$('#phoneTitle').textContent=({home:'판교 커피챗',cafes:'카페',saved:'저장',transit:'교통',more:'설정·도구',city:'도시 둘러보기',building:'건물·주변 카페',shared:'공유 일정',proposals:'커피챗 제안함'})[view];$('#phoneBack').hidden=true;for(const b of phone.querySelectorAll('.phone-nav button'))b.setAttribute('aria-current',b.dataset.pocket===(['city','building'].includes(view)?'more':view)?'page':'false');viewport.scrollTop=0;renderSaved();if(view==='shared')sharedPlans.show();const reading=view==='proposals'?cafePresence.showInbox():null;if(focus){open(view,false);$('#phoneTitle').focus({preventScroll:true})}return reading;}
function backFromCafe(){
 if(detailFromInbox){
  const restore=inboxReturn,reading=navigate('proposals'),version=navigationVersion,title=$('#phoneTitle');
  if(restore)return Promise.resolve(reading).then(()=>{
   if(!isOpen||current!=='proposals'||version!==navigationVersion||restore.viewer!==accountContextVersion||
      document.visibilityState==='hidden'||document.activeElement!==title||viewport.scrollTop!==0)return;
   const target=restore.resolveReturn();
   if(!target?.isConnected||target.hidden||target.disabled||target.inert||!target.getClientRects().length||getComputedStyle(target).visibility!=='visible')return;
   viewport.scrollTop=restore.scrollTop;target.focus({preventScroll:true});
  });
  return;
 }
 const origin=placeGuide.trigger,listed=placeGuide.nodes.get(placeGuide.selected?.key);
 placeGuide.close(false);
 const target=origin&&origin===listed&&origin.isConnected&&!origin.hidden&&origin.getClientRects().length&&getComputedStyle(origin).visibility==='visible'?origin:$('#phoneTitle');
 target.focus({preventScroll:true});
}
for(const b of phone.querySelectorAll('[data-pocket]'))b.onclick=()=>navigate(b.dataset.pocket);$('.phone-home-search').onclick=()=>{navigate('cafes',true,{freshCafeSearch:true});$('#placeSearch').focus({preventScroll:true})};dock.onclick=()=>navigate('proposals');$('#phoneClose').onclick=close;$('#phoneHomeGesture').onclick=()=>navigate('home');$('#phoneBack').onclick=goBack;$('#pocketMap').onclick=close;$('#homeMap').onclick=close;$('#homeRoom').onclick=()=>location.assign('/city/interior/');$('#homePlans').onclick=()=>{navigate('saved');$('#pocketPlanList').previousElementSibling?.scrollIntoView({block:'start',behavior:'auto'})};$('#pocketCity').onclick=()=>navigate('city');$('#pocketInfo').onclick=()=>{$('#infoDialog').showModal();dispatchEvent(new Event('pangyo-pocket-open'))};$('#pocketMemo').onclick=()=>$('#communityButton')?.click();$('#pocketBrowse').onclick=()=>$('#memoBrowse')?.click();$('#homeMemo').onclick=()=>$('#communityButton')?.click();$('#transitSelected').onclick=()=>placeGuide.selected?placeGuide.open(placeGuide.selected.key,$('#transitSelected')):navigate('cafes');
phone.addEventListener('keydown',e=>{
 if(!isOpen||e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.keyCode===229||document.querySelector('dialog[open]'))return;
 // One physical press owns one navigation step. The next repeat must not
 // close the panel just reached, or escape to the map behind the panel.
 e.preventDefault();e.stopPropagation();
 if(e.repeat)return;
 if(placeGuide.isOpen||inboxCafeOrigin||inboxBrowseOrigin)goBack();else close();
});
const hardware=$('.phone-hardware');
hardware.addEventListener('pointerdown',e=>{
 if(!isOpen||dismissGesture||e.button!==0||e.isPrimary===false||!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY)||e.target.closest?.('button'))return;
 try{
  if(typeof hardware.setPointerCapture!=='function')return;
  hardware.setPointerCapture(e.pointerId);
  if(typeof hardware.hasPointerCapture==='function'&&!hardware.hasPointerCapture(e.pointerId))return;
 }catch{return;}
 dismissGesture={x:e.clientX,y:e.clientY,id:e.pointerId};
});
hardware.addEventListener('pointerup',e=>{
 if(e.pointerId!==dismissGesture?.id)return;
 const start=dismissGesture;dismissGesture=null;
 // Do not leave a visible proposal because a mostly sideways drag also
 // drifted downward. Closing remains the clearly downward gesture.
 const dy=e.clientY-start.y,dx=Math.abs(e.clientX-start.x);
 if(isOpen&&Number.isFinite(dx)&&Number.isFinite(dy)&&dy>Math.max(65,dx*1.25))close();
});
for(const event of ['pointercancel','lostpointercapture'])hardware.addEventListener(event,e=>{if(e.pointerId===dismissGesture?.id)dismissGesture=null;});
// Land inside the named detail; an immediate repeated Enter must not activate Back.
placeGuide.focusDetail=()=>$('#detailName').focus({preventScroll:true});
placeGuide.onFocusPlace=success=>{
 if(!isOpen||!placeGuide.isOpen)return;
 if(success)close();
 else feedback('지금 지도에서 카페 위치를 표시할 수 없어요.',true);
};
placeGuide.onShown=p=>{clearInboxCafeOrigin();clearInboxCatalogRetry();if(inboxBrowseOrigin&&(current!=='cafes'||!placeGuide.trigger?.isConnected||placeGuide.trigger!==placeGuide.nodes.get(p.key)))clearInboxBrowseOrigin();if(inboxReturn?.key!==p.key)inboxReturn=null;if(!phone.classList.contains('detail-mode'))detailFromInbox=current==='proposals';$('#phoneBack').setAttribute('aria-label',detailFromInbox?'커피챗 제안함으로 돌아가기':'카페 목록으로 돌아가기');sharedPlans.hide();cafePresence.showCafe(p,{showInboxShortcut:!detailFromInbox});cafeRoomLink.href='/city/interior/?cafe='+encodeURIComponent(p.key)+'&entry=map';cafeRoomLink.setAttribute('aria-label',p.name+' 가상 카페 입장');const logo=p.image.kind==='logo';$('#detailPhotoFrame').classList.toggle('logo-frame',logo);logoCredit.hidden=!logo;logoCredit.textContent=logo?('로고 · 매장 사진 아님 | '+(p.image.caption.split(' · ').at(-1)||p.brand)+' · '+(p.image.license.startsWith('Public domain')?'PD':p.image.license)):'';if(logo)$('#detailPhotoCaption').hidden=true;if(!phone.classList.contains('detail-mode'))directoryScroll=viewport.scrollTop;$('#saveCafe').innerHTML=icon('save')+'<span>저장</span>';$('#planCafe').innerHTML=icon('plan')+'<span>계획</span>';viewport.scrollTop=0;current='cafes';phone.classList.remove('home-mode');for(const id of ['phoneHome','phoneSaved','phoneTransit','phoneMore','phoneBuilding'])$('#'+id).hidden=true;places.hidden=false;phone.classList.add('detail-mode');photoCredits.open=false;photoCredits.hidden=p.image.kind==='generic';open('cafes',false);$('#phoneBack').hidden=false;$('#phoneTitle').textContent='카페 정보';for(const b of phone.querySelectorAll('.phone-nav button'))b.setAttribute('aria-current',b.dataset.pocket==='cafes'?'page':'false');planForm.hidden=true;renderSaved();};
placeGuide.onClosed=()=>{detailFromInbox=false;inboxReturn=null;cafePresence.hide();phone.classList.remove('detail-mode');viewport.scrollTop=directoryScroll;$('#phoneBack').hidden=true;if(current==='cafes'){$('#phoneTitle').textContent='카페';renderCatalogBack();}};
placeGuide.onList=()=>navigate('cafes');
function attempt(fn,message){try{fn();renderSaved();feedback(message)}catch(e){feedback(e.message,true)}}
$('#saveCafe').onclick=()=>{if(!store||!placeGuide.selected)return;const exists=store.value.saved.includes(placeGuide.selected.key);attempt(()=>store.toggle(placeGuide.selected.key),exists?'저장한 장소에서 뺐어요.':'이 브라우저에 장소를 저장했어요.')};
$('#planCafe').onclick=()=>{planForm.hidden=!planForm.hidden;$('#planCafeName').textContent=placeGuide.selected?.name||'';if(!planForm.hidden){$('#planTime').focus();planForm.scrollIntoView({block:'nearest',behavior:'smooth'})}};$('#cancelPlan').onclick=()=>{planForm.hidden=true;$('#planCafe').focus()};
planForm.onsubmit=e=>{e.preventDefault();if(!store||!placeGuide.selected)return;try{store.addPlan(placeGuide.selected.key,$('#planTime').value,Number($('#planMinutes').value));planForm.hidden=true;$('#planTime').value='';navigate('saved');feedback('내 계획 저장됨 · 예약·초대 없음')}catch(error){feedback(error.message,true)}};
$('#clearPocket').onclick=()=>{if(store&&confirm('이 브라우저의 저장한 장소와 만남 계획을 모두 지울까요? 동네 메모와 공유 일정은 그대로예요.'))attempt(()=>store.clear(),'이 브라우저의 장소와 계획만 지웠어요. 공유 일정은 그대로예요.')};
function makeCupIcon(){const n=el('span','saved-cup');n.innerHTML=icon('coffee');return n}
function smallButton(text,fn,cls=''){const b=el('button',cls,text);b.type='button';b.onclick=fn;return b}
function renderHomeNextPlan(sorted,now=Date.now()){
 const widget=$('.phone-plan-widget'),label=$('#homeNextPlan');
 const next=sorted.find(plan=>Date.parse(plan.at)>=now&&placeGuide.records.some(c=>c.key===plan.cafeKey));
 const cafe=next&&placeGuide.records.find(c=>c.key===next.cafeKey);
 if(!cafe&&!widget.hidden&&document.activeElement===widget&&isOpen&&current==='home')$('#phoneTitle').focus({preventScroll:true});
 widget.hidden=!cafe;
 const text=cafe?formatPlan(next.at)+'\n'+cafe.name:'';
 if(label.textContent!==text)label.textContent=text;
}
function renderSaved(){if(!store)return;const previousFocus=document.activeElement;const {saved,plans}=store.value;$('#homeSavedCount').textContent=String(saved.length);$('#homeSavedCount').hidden=saved.length===0;$('#savedCount').textContent=saved.length;$('#planCount').textContent=plans.length;$('#saveCafe').setAttribute('aria-pressed',saved.includes(placeGuide.selected?.key));$('#saveCafe').innerHTML=icon('save')+'<span>'+(saved.includes(placeGuide.selected?.key)?'저장됨':'저장')+'</span>';$('#transitSelected').textContent=placeGuide.selected?placeGuide.selected.name+' 길찾기 보기 ↗':'카페부터 고르기 ↗';const list=$('#pocketSavedList');list.replaceChildren();if(!saved.length){const empty=el('div','pocket-empty');empty.append(el('span','','♡'),el('p','','저장한 카페 없음'),smallButton('카페 찾아보기 →',()=>navigate('cafes')));list.append(empty)}for(const key of saved){const p=placeGuide.records.find(p=>p.key===key);if(!p)continue;const row=el('div','saved-cafe'),b=smallButton('',()=>placeGuide.open(key,b),'saved-cafe-open');b.append(makeCupIcon(),el('span','',p.name));const remove=smallButton('×',()=>attempt(()=>store.toggle(key),'저장한 장소에서 뺐어요.'),'saved-remove');remove.setAttribute('aria-label',p.name+' 저장 해제');row.append(b,remove);list.append(row)}const planList=$('#pocketPlanList');planList.replaceChildren();const sorted=[...plans].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));if(!plans.length)planList.append(el('p','pocket-empty-text','저장한 계획 없음'));for(const p of sorted){const cafe=placeGuide.records.find(c=>c.key===p.cafeKey);if(!cafe)continue;const item=el('article','saved-plan');const past=Date.parse(p.at)+p.minutes*60000<Date.now();item.append(el('small','',past?'지난 계획 · 나만 보기':'만남 계획 · 나만 보기'),el('strong','',formatPlan(p.at)),el('p','',cafe.name+' · '+p.minutes+'분'));const actions=el('div','');actions.append(smallButton('장소·길찾기 ↗',()=>placeGuide.open(p.cafeKey,actions)),smallButton('기기에서 삭제',()=>attempt(()=>store.removePlan(p.id),'내 계획 삭제됨 · 공유 일정은 별도 철회')));if(Date.parse(p.at)>Date.now())actions.append(smallButton('일정 공유',()=>sharedPlans.openShare(p.cafeKey,p.at.slice(0,16),p.minutes),'share-saved-plan'));item.append(actions);planList.append(item)}renderHomeNextPlan(sorted);if(store.error)feedback(store.error,true);if(previousFocus&&!previousFocus.isConnected&&isOpen)$('#phoneTitle').focus({preventScroll:true})}
function initializeCatalogStore(){
 if(store||placeGuide.catalogState!=='ready')return;
 let storage=null;try{storage=localStorage}catch{}
 store=new PocketStore(storage,new Set(placeGuide.records.map(p=>p.key)));$('#clearPocket').disabled=false;
 renderSaved();addEventListener('storage',e=>{if(e.key===POCKET_KEY||e.key===null){store.load();renderSaved()}});
}
$('#clearPocket').disabled=true;
function applyPublicCafeCatalog(){
 // Use only the existing, verified public payload; never advertise an
 // old count before the directory is ready or after a failed load.
 const badge=$('#phoneCafeCount'),count=placeGuide.catalogState==='ready'?placeGuide.records.length:0;
 badge.textContent=count?count+'곳':'';badge.hidden=!count;
 initializeCatalogStore();cafePresence.updatePublicCafeNames();
}
addEventListener('pangyo-cafe-catalog-recovered',applyPublicCafeCatalog);
placeGuide.load().then(applyPublicCafeCatalog);
addEventListener('pangyo-fallback-open',()=>{
 // Explicit phone deep links are opened by the entry handoff after loading is removed.
 if(['cafes','saved','shared','proposals'].includes(entryPhoneView))return;
 navigate('cafes',false,{freshCafeSearch:true});open('cafes');
});addEventListener('pagehide',()=>{planForm.hidden=true});

function updatePhoneClock(){const now=new Date(),time=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);$('#phoneClock').textContent=time;$('#phoneStatusClock').textContent=time;$('#phoneDate').textContent=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long'}).format(now)}updatePhoneClock();setInterval(updatePhoneClock,60000);

addEventListener('pangyo-building-select',e=>{const {hit,nearby=[]}=e.detail||{};if(!hit?.building)return;navigate('building');$('#buildingBadge').textContent=hit.identityVerified?'확인된 거점':'지도 건물';$('#buildingName').textContent=hit.name;$('#buildingDescription').textContent=hit.identityVerified?(hit.landmark?.sub||''):'이름·용도·입점 미확인';$('#buildingAccuracy').textContent=hit.modelStatus;const url=safeURL(hit.sourceUrls?.[0]);$('#buildingSource').hidden=!url;if(url)$('#buildingSource').href=url;else $('#buildingSource').removeAttribute('href');const list=$('#buildingCafes');list.replaceChildren();if(!nearby.length)list.append(el('p','pocket-empty-text','700m 내 수록 카페 없음'));for(const item of nearby){const b=smallButton('',()=>placeGuide.open(item.cafe.key,b),'building-cafe');b.append(makeCupIcon(),el('strong','',item.cafe.name),el('small','',item.distance<10?'바로 주변':Math.round(item.distance/10)*10+'m'));list.append(b)}$('#buildingCafeList').hidden=!nearby.length;$('#buildingCafeList').onclick=()=>placeGuide.openCluster(nearby.map(x=>x.cafe.key));});

// Ordinary map arrival can deliberately use the café directory before the first frame.
// Only supported explicit phone routes have their own handoff.
if(!['cafes','saved','shared','proposals'].includes(new URLSearchParams(location.search).get('phone'))){
 loadingScreen.offerCafeEntry(()=>{navigate('cafes',false,{freshCafeSearch:true});open('cafes');});
}

// Same-origin room phone entry. Only known views are accepted; no URL destinations.
const entryPhoneView=new URLSearchParams(location.search).get('phone');
if(['cafes','saved','shared','proposals'].includes(entryPhoneView)){
 let triedFallback=false,entryFinished=false,entrySuspended=false;
 const finishPhoneEntry=()=>{
  if(entryFinished)return true;
  if(entrySuspended)return false;
  let loading=document.getElementById('load');
  // The catalog and inbox can load independently of the 3D city.
  if(loading?.dataset.state==='loading'&&['cafes','proposals'].includes(entryPhoneView)&&
     loadingScreen.releaseForPhoneEntry(entryPhoneView))loading=null;
  if(loading){
   const fallback=document.getElementById('loadFallback');
   if(!triedFallback&&loading.dataset.state==='failed'&&fallback&&!fallback.hidden&&!fallback.disabled){
    // A failed handoff changes the DOM and re-enables this button. Let the user retry.
    triedFallback=true;fallback.click();
   }
   return false;
  }
  entryFinished=true;
  navigate(entryPhoneView,false);open(entryPhoneView);
  const cleanURL=new URL(location.href);cleanURL.searchParams.delete('phone');history.replaceState(history.state,'',cleanURL.pathname+cleanURL.search+cleanURL.hash);
  return true;
 };
 if(!finishPhoneEntry()){
  const entryObserver=new MutationObserver(()=>{if(finishPhoneEntry())entryObserver.disconnect();});
  const observe=()=>entryObserver.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-state','hidden']});
  observe();
  addEventListener('pagehide',()=>{entrySuspended=true;entryObserver.disconnect();});
  addEventListener('pageshow',event=>{
   if(!event.persisted||entryFinished||!entrySuspended)return;
   entrySuspended=false;
   if(!finishPhoneEntry())observe();
  });
 }
}
