import {readNicknameSetting,normalizeNickname,NICKNAME_STORAGE_KEY} from './interior/room-profile.js';
import {getCafeViewer,getCafeViewerEpoch,observeCafeViewer,invalidateCafeViewer} from './cafe-session.js';

export const CHECKIN_CONSENT='cafe-nickname-keywords:site-authenticated:2h:v1';
export const PROPOSAL_CONSENT='private-coffee-proposal:v1';
export const PROPOSAL_LIMIT=140;
// Match the API's format/length contract without altering what the user typed.
function proposalInput(value){
 const clean=String(value||'').trim(),length=Array.from(clean.normalize('NFKC').trim()).length;
 const format=/[\r\n\p{Zl}\p{Zp}]/u.test(clean)?'줄바꿈 없이 한 줄로 적어 주세요.':
  /[\p{C}]/u.test(clean)?'보이지 않는 특수문자를 빼고 적어 주세요.':'';
 return {clean,length,format};
}
const API='/api/checkins';
const el=(tag,cls='',text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,action,cls='')=>{const n=el('button',cls,text);n.type='button';n.onclick=action;return n;};
const authError=e=>e?.status===401||e?.status===403;
const staleError=()=>Object.assign(Error('화면이 바뀌었어요. 결과는 새로고침해 확인해 주세요.'),{stale:true});
const time=value=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(value);
const validOwnCheckin=p=>p?.own===true&&typeof p.id==='string'&&!!p.id&&typeof p.cafeId==='string'&&!!p.cafeId&&
 Number.isFinite(p.expiresAt)&&Math.abs(p.expiresAt)<=8.64e15;
export const liveCheckins=(items,now)=>Array.isArray(items)?items.filter(p=>p&&typeof p.id==='string'&&typeof p.cafeId==='string'&&Number.isFinite(p.expiresAt)&&p.expiresAt>now):[];
export const liveProposals=(items,now)=>Array.isArray(items)?items.filter(p=>p&&typeof p.id==='string'&&Number.isFinite(p.expiresAt)&&p.expiresAt>now):[];
const isBlock=op=>op?.kind==='presence-block'||(op?.kind==='moderate'&&op.action==='block');
const BLOCK_UNKNOWN='차단 여부를 확인하지 못했어요.';
const matchesProposalReceipt=(receipt,request,now)=>typeof receipt?.id==='string'&&!!receipt.id&&receipt.direction==='sent'&&
 receipt.checkinId===request.checkinId&&receipt.requestId===request.requestId&&
 Number.isFinite(receipt.expiresAt)&&receipt.expiresAt>now&&receipt.expiresAt<=8.64e15;
function retentionNotice(){const details=el('details','cafe-presence-retention');details.append(el('summary','','보관 안내'),el('p','','체크인·제안은 종료되거나 최대 2시간 뒤 만료되면 숨겨요.'),el('p','','만료된 서버 기록은 이후 유효한 요청 때 정리돼요. 만료 시각에 바로 삭제되지는 않아요.'),el('p','','중복 방지 기록은 24시간, 차단은 30일간 유효해요. 소개는 저장 후 180일에 만료되며 설정에서 직접 지울 수 있어요.'));return details;}
function loginLink({cafeDetail=false}={}){
 const a=el('a','visitor-signin','ChatGPT로 로그인');
 // Keep the flow, not the selected café, in the sign-in redirect.
 const returnTo=cafeDetail?'/city/index.html?phone=cafes':'/city/index.html?phone=proposals';
 a.href='/signin-with-chatgpt?return_to='+encodeURIComponent(returnTo);a.target='_top';return a;
}

// A read generation and a session generation fence every response. No personal state is persisted.
export class CafePresenceClient {
 constructor({fetcher=(...args)=>fetch(...args),clock=()=>Date.now(),uuid=()=>crypto.randomUUID()}={}){
  this.fetcher=fetcher;this.clock=clock;this.uuid=uuid;this.generation=0;this.session=0;this.offset=0;this.controllers=new Set();this.busy=false;this.writeSequence=0;this.pending=null;this.authRequired=false;this.viewerBinding=null;this.onAuthLoss=null;this.resetData();
 }
 resetData(){this.checkins=[];this.ownCheckin=null;this.received=[];this.sent=[];this.keywords=[];this.keywordOptions=[];this.checkinProfileRevision=undefined;this.hasMore=false;this.ready=false;}
 now(){return this.clock()+this.offset;}
 cancel({session=false,auth=false}={}){this.generation++;if(session){this.session++;this.pending=null;this.offset=0;this.viewerBinding=null;this.busy=false;this.writeSequence++;}for(const controller of this.controllers)controller.abort();this.controllers.clear();this.resetData();this.authRequired=auth;if(this.pending)this.pending.uncertain=true;}
 async request(path='',method='GET',body){
  const isRead=method==='GET';const controller=new AbortController();this.controllers.add(controller);const timeout=setTimeout(()=>controller.abort(),12000);let response,data;
  try{
   response=await this.fetcher(API+path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:method==='GET'?{}:{'Content-Type':'application/json','X-Checkin-Viewer-Binding':this.viewerBinding||''},...(method==='GET'?{}:{body:JSON.stringify(body)})});
   try{data=await response.json();}catch{throw Object.assign(Error(isRead?'목록 응답을 확인하지 못했어요. 새로고침해 주세요.':'응답을 확인하지 못했어요. 결과를 새로고침해 주세요.'),{status:response.status,uncertain:!isRead});}
   if(!response.ok)throw Object.assign(Error(authError(response)?'로그인 후 이용할 수 있어요.':typeof data?.error==='string'?data.error:'요청을 처리하지 못했어요.'),{status:response.status,code:data?.code,uncertain:method!=='GET'&&response.status>=500});
   return data;
  }catch(error){if(!Number.isFinite(error.status))error=Object.assign(Error(isRead?'목록을 불러오지 못했어요. 연결을 확인하고 새로고침해 주세요.':'연결이 끊겼어요. 처리 결과를 새로고침해 확인해 주세요.'),{uncertain:!isRead});throw error;}
  finally{clearTimeout(timeout);this.controllers.delete(controller);}
 }
 loseAuth(){this.cancel({session:true,auth:true});this.onAuthLoss?.();}
 prune(){const now=this.now();this.checkins=liveCheckins(this.checkins,now);if(this.ownCheckin?.expiresAt<=now)this.ownCheckin=null;this.received=liveProposals(this.received,now);this.sent=liveProposals(this.sent,now);}
 refresh(){
  if(this.busy)return Promise.resolve(false);
  if(this.refreshFlight?.generation===this.generation)return this.refreshFlight.promise;
  const promise=this.refreshOnce();
  const flight={generation:this.generation,promise};this.refreshFlight=flight;
  const clear=()=>{if(this.refreshFlight===flight)this.refreshFlight=null;};
  promise.then(clear,clear);return promise;
 }
 async refreshOnce(){
  if(this.busy)return false;const version=++this.generation,session=this.session,viewerEpoch=getCafeViewerEpoch();
  try{
   const [feed,profile,inbox]=await Promise.all([this.request(),this.request('/profile'),this.request('/proposals')]);
   if(version!==this.generation||session!==this.session)return false;
   if(viewerEpoch!==getCafeViewerEpoch()&&feed.viewerBinding!==getCafeViewer()){this.cancel({session:true});return false;}
   if(typeof feed.viewerBinding!=='string'||!feed.viewerBinding||feed.viewerBinding.length>256||feed.viewerBinding!==profile.viewerBinding||feed.viewerBinding!==inbox.viewerBinding){invalidateCafeViewer();this.cancel({session:true});throw staleError();}
   if(observeCafeViewer(feed.viewerBinding)){this.cancel({session:true});return false;}
   if(!Array.isArray(feed.checkins)||!Array.isArray(profile.keywords)||!Array.isArray(profile.keywordOptions)||!Array.isArray(inbox.received)||!Array.isArray(inbox.sent)||
    !Object.hasOwn(feed,'ownCheckin')||(feed.ownCheckin!==null&&!validOwnCheckin(feed.ownCheckin)))
    throw Error('목록 응답을 확인하지 못했어요. 새로고침해 주세요.');
   this.viewerBinding=feed.viewerBinding;
   if(Number.isFinite(feed.serverTime))this.offset=feed.serverTime-this.clock();
   this.checkins=Array.isArray(feed.checkins)?feed.checkins:[];this.ownCheckin=feed.ownCheckin;
   this.received=Array.isArray(inbox.received)?inbox.received.filter(p=>p.direction==='received'):[];this.sent=Array.isArray(inbox.sent)?inbox.sent.filter(p=>p.direction==='sent'):[];
   this.checkinProfileRevision=profile.checkinProfileRevision===null||Number.isSafeInteger(profile.checkinProfileRevision)&&profile.checkinProfileRevision>=0?profile.checkinProfileRevision:undefined;
   this.keywords=Array.isArray(profile.keywords)?profile.keywords.slice(0,5):[];this.keywordOptions=Array.isArray(profile.keywordOptions)?profile.keywordOptions:[];this.hasMore=feed.hasMore===true;this.authRequired=false;this.ready=true;this.prune();this.reconcile(feed.serverTime);return true;
  }catch(error){if(version!==this.generation||session!==this.session)return false;this.resetData();if(authError(error))this.loseAuth();throw error;}
 }
 reconcile(serverNow){
  const p=this.pending;
  // A target can disappear by ending, expiring or falling outside these limited lists.
  // A 30-day block requires a write receipt; neither list proves it.
  if(!p?.uncertain||isBlock(p))return;
  const done=p.kind==='checkin'?this.ownCheckin?.cafeId===p.body.cafeId:p.kind==='proposal'?this.sent.some(item=>matchesProposalReceipt(item,p.body,this.now())):p.kind==='end'?!this.checkins.some(item=>item.id===p.id)&&this.ownCheckin?.id!==p.id:p.action==='decline'?this.received.some(item=>item.id===p.id&&item.status==='declined')||!this.received.some(item=>item.id===p.id):![...this.sent,...this.received].some(item=>item.id===p.id);
  if(done){this.pending=null;return;}
  // The server never extends this exact check-in ID. After an authorized
  // server read confirms its expiry and the target is no longer live, the
  // proposal can no longer be acted on even if the old send went through.
  if(p.kind==='proposal'&&Number.isSafeInteger(p.targetExpiresAt)&&Number.isSafeInteger(serverNow)&&
     serverNow>=p.targetExpiresAt&&!this.checkins.some(c=>c.id===p.body.checkinId)){
   p.expiredWithoutReceipt=true;this.pending=null;
  }
 }
 async mutate(operation,{retry=false}={}){
  if(!this.viewerBinding||!this.ready)throw Error('새로고침 후 다시 선택해 주세요.');
  if(this.busy||(this.pending&&!(retry&&this.pending===operation&&operation.uncertain)))throw Error('앞선 요청의 처리 결과를 먼저 새로고침해 확인해 주세요.');
  if(retry&&operation.viewerBinding!==this.viewerBinding){invalidateCafeViewer();this.cancel({session:true});throw staleError();}
  operation.viewerBinding=this.viewerBinding;const write=++this.writeSequence,version=++this.generation,session=this.session,viewerEpoch=getCafeViewerEpoch();for(const c of this.controllers)c.abort();this.controllers.clear();this.pending=operation;this.busy=true;
  try{const data=await this.request(operation.path,operation.method,operation.body);if(session!==this.session||version!==this.generation)throw staleError();if(typeof data?.viewerBinding!=='string'||!data.viewerBinding||data.viewerBinding.length>256)throw Object.assign(Error('응답을 확인하지 못했어요. 같은 요청의 결과를 다시 확인해 주세요.'),{uncertain:true});if(viewerEpoch!==getCafeViewerEpoch()&&data.viewerBinding!==getCafeViewer()){this.cancel({session:true});throw staleError();}if(observeCafeViewer(data.viewerBinding)){this.cancel({session:true});throw staleError();}const serverNow=Number.isFinite(data.serverTime)?data.serverTime:this.now();
   const receipt=data.checkin;
   if(operation.kind==='checkin'&&(!validOwnCheckin(receipt)||receipt.cafeId!==operation.body.cafeId||receipt.expiresAt<=serverNow))
    throw Object.assign(Error('체크인 응답을 확인하지 못했어요. 새로고침해 확인해 주세요.'),{uncertain:true});
   if(operation.kind==='proposal'&&!matchesProposalReceipt(data.proposal,operation.body,serverNow))
    throw Object.assign(Error('제안 응답을 확인하지 못했어요. 결과를 새로고침해 주세요.'),{uncertain:true});
   if(operation.kind==='end'&&data.ok!==true)
    throw Object.assign(Error('체크인 종료를 확인하지 못했어요. 결과를 새로고침해 주세요.'),{uncertain:true});
   if(isBlock(operation)&&(data.ok!==true||data.hidden!==true||!Number.isFinite(data.expiresAt)||data.expiresAt<=serverNow))
    throw Object.assign(Error(BLOCK_UNKNOWN+' 최신 목록을 확인해 주세요.'),{uncertain:true});
   if(Number.isFinite(data.serverTime))this.offset=data.serverTime-this.clock();this.pending=null;this.resetData();return data;}
  catch(error){if(session!==this.session)throw staleError();if(version!==this.generation){if(this.pending)this.pending.uncertain=true;throw staleError();}if(authError(error)){this.loseAuth();throw error;}if(error.code==='viewer_changed'){invalidateCafeViewer();this.cancel({session:true});throw Object.assign(Error('로그인 계정이 바뀌었어요. 새로고침 후 다시 선택해 주세요.'),{code:'viewer_changed'});}if(error.uncertain){operation.uncertain=true;this.resetData();}else this.pending=null;throw error;}
  finally{if(write===this.writeSequence){this.busy=false;this.generation++;}}
 }
 retryPending(){if(!this.pending?.uncertain)return Promise.reject(Error('다시 확인할 요청이 없어요.'));return this.mutate(this.pending,{retry:true});}
 checkIn(cafeId,nickname){return this.mutate({kind:'checkin',path:'',method:'POST',body:{cafeId,nickname,requestId:this.uuid(),requestedAt:this.now(),consent:CHECKIN_CONSENT,expectedOwnCheckinId:this.ownCheckin?.id??null,...(this.checkinProfileRevision===undefined?{}:{expectedProfileRevision:this.checkinProfileRevision})}});}
 end(id){return this.mutate({kind:'end',id,path:'/'+encodeURIComponent(id),method:'DELETE',body:{}});}
 propose(checkinId,nickname,text){const {clean,length,format}=proposalInput(text);if(format||!length||length>PROPOSAL_LIMIT)return Promise.reject(Error(format||'제안은 1~140자로 적어 주세요.'));const targetExpiresAt=this.checkins.find(p=>p.id===checkinId&&!p.own)?.expiresAt;return this.mutate({kind:'proposal',path:'/proposals',method:'POST',targetExpiresAt,body:{checkinId,nickname,text:clean,requestId:this.uuid(),requestedAt:this.now(),consent:PROPOSAL_CONSENT}});}
 moderate(id,action,reason,presence=false){if(!['withdraw','decline','delete','report','block'].includes(action))return Promise.reject(Error('지원하지 않는 동작이에요.'));return this.mutate({kind:presence?'presence-block':'moderate',id,action,path:(presence?'':'/proposals')+'/'+encodeURIComponent(id)+'/'+action,method:'POST',body:action==='report'?{reason}: {}});}
}

export function createCafePresence({viewport,detail,onInbox,onCafe,onBrowseCafes,onOpenCheckedInCafe,cafeName=()=>null,onStatus=()=>{},client=new CafePresenceClient(),nickname=(()=>{let saved;return ()=>{try{saved=normalizeNickname(localStorage.getItem(NICKNAME_STORAGE_KEY))||saved||readNicknameSetting(localStorage);}catch{}return saved||'커피 친구';};})()}){
 let selected=null,active=false,inboxActive=false,suspended=false,loadVersion=0,foregroundLoad=null,pollTimer=null,expiryTimer=null,modalVersion=0,modalTarget=null,restoreFocus=null,syncProposal=null,syncModeration=null;
 const drafts=new Map(),alreadyOffered=new Map(),renderedProposals=new WeakMap(),renderedProposalCards=new WeakMap();let renderedPeople=null,renderedPersonCards=new Map(),personRowSequence=0,dismissReceipt=null,checkinNoticeExpiry=null,awaitingCheckinRead=false,lastPending=null,backgroundError=null,deferredRead=false,displayNickname=nickname();
 const section=el('section','cafe-presence');section.id='cafePresence';section.hidden=true;section.setAttribute('aria-labelledby','cafePresenceTitle');
 const heading=el('h3','','카페 체크인');heading.id='cafePresenceTitle';heading.tabIndex=-1;const disclosure=el('p','presence-disclosure'),identity=el('p','presence-identity');disclosure.id='cafeCheckinAudience';identity.id='cafeCheckinIdentity';
 const confirmed=el('p','presence-identity');confirmed.id='cafeCheckinConfirmed';confirmed.tabIndex=-1;confirmed.hidden=true;
 const tools=el('div','presence-actions');
 let end=endAction(),endTargetId=null;
 function endAction(){
  const control=button('체크인 끝내기',()=>{
   if(control!==end||!endTargetId||!active||inboxActive||suspended||document.visibilityState==='hidden'||!selected||control.hidden||control.disabled)return;
   return endCheckin(endTargetId);
  });
  control.id='cafeCheckinEnd';return control;
 }
 function syncEndAction(){
  const id=client.ownCheckin?.id;
  // Keep the previous binding while hidden, so A → hidden → B also replaces it.
  if(!id||id===endTargetId)return;
  if(endTargetId){
   const previous=end;
   // Replace the native action before a release can adopt a different receipt.
   end=endAction();previous.hidden=true;
   tools.insertBefore(end,previous);previous.remove();
  }
  endTargetId=id;
 }
 let checkin=checkinAction(),checkinConsentSource;
 function checkinAction(){
  const control=button('나 여기 있어',()=>{
   if(control!==checkin||!active||inboxActive||suspended||document.visibilityState==='hidden'||!selected||control.hidden||control.disabled)return;
   return run(()=>client.checkIn(selected.key,displayNickname),'체크인 등록을 확인했어요.',{acknowledgeCheckin:true});
  },'presence-primary');
  control.id='cafeCheckin';control.setAttribute('aria-describedby',disclosure.id+' '+identity.id);return control;
 }
 function replaceCheckinAction(){
  const previous=checkin;checkin=checkinAction();
  // A press began on the previous consent surface. Do not keep its native target alive.
  tools.insertBefore(checkin,previous);previous.remove();
 }
 const inboxLink=button('커피챗 제안함',()=>{if(!inboxLink.hidden)return onInbox();});const retry=button('같은 요청 다시 확인',()=>retryRequest());retry.hidden=true;const refresh=button('새로고침',()=>refreshFromAction(refresh));const status=el('p','presence-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const login=loginLink({cafeDetail:true}),people=el('div','presence-people');people.id='cafePresencePeople';
 tools.append(checkin,end,inboxLink,refresh,retry);section.append(heading,disclosure,identity,confirmed,tools,status,login,people,retentionNotice());const cafeTitle=detail.querySelector('#detailName'),legacyAnchor=detail.querySelector('.detail-image')||detail.querySelector('.pocket-detail-actions');
 // The selected café is named first. Put consent and the deliberate action before optional media.
 const anchor=cafeTitle||legacyAnchor;if(anchor)anchor.after(section);else detail.append(section);
 const page=el('section','phone-page cafe-proposals');page.id='phoneProposals';page.hidden=true;const pageHeading=el('div','pocket-page-heading'),inboxTitle=el('h2','','커피챗 제안함');inboxTitle.id='cafeProposalsTitle';inboxTitle.tabIndex=-1;pageHeading.append(inboxTitle,el('p','','상대와 나만 보는 짧은 제안'));const pageStatus=el('p','presence-status');pageStatus.setAttribute('role','status');pageStatus.setAttribute('aria-live','polite');const pageRefresh=button('새로고침',()=>refreshFromAction(pageRefresh)),pageRetry=button('같은 요청 다시 확인',()=>retryRequest()),pageLogin=loginLink(),received=el('div','proposal-list'),sent=el('div','proposal-list');received.id='receivedProposals';sent.id='sentProposals';
 // Catalog navigation is an ordinary read-only step, never check-in or proposal.
 const canBrowse=()=>active&&inboxActive&&!suspended&&document.visibilityState!=='hidden'&&!client.pending&&!client.busy;
 const browse=button('카페 찾아보기',()=>{if(!browse.hidden&&canBrowse())onBrowseCafes?.();});
 browse.id='browseProposalCafes';browse.hidden=typeof onBrowseCafes!=='function';
 let ownCafeAction=null,ownCafeKey=null;
 function ownInboxCafe(){
  if(!canBrowse()||!client.ready||client.authRequired||typeof onCafe!=='function')return null;
  const receipt=client.ownCheckin;
  if(!receipt||receipt.expiresAt<=client.now())return null;
  const name=cafeName(receipt.cafeId);
  return name?{receipt,name}:null;
 }
 function syncOwnInboxCafe(){
  const own=ownInboxCafe(),key=own?JSON.stringify([client.session,own.receipt.id,own.receipt.cafeId,own.receipt.expiresAt,own.name]):null;
  const old=ownCafeAction,focused=document.activeElement;
  browse.hidden=key!==null||typeof onBrowseCafes!=='function';
  if(key===ownCafeKey)return;
  old?.remove();ownCafeAction=null;ownCafeKey=key;
  if(own){
   const {id,cafeId}=own.receipt,session=client.session;
   const stillCurrent=()=>{
    const fresh=ownInboxCafe()?.receipt;
    return client.session===session&&fresh?.id===id&&fresh.cafeId===cafeId;
   };
   const control=button('내 체크인 카페 보기',()=>{
    if(ownCafeAction!==control||!control.isConnected||control.hidden||control.disabled||dialog.open)return;
    if(!stillCurrent()){render({keepUnchangedLists:true});return;}
    return onCafe(cafeId,()=>stillCurrent()?ownCafeAction:null);
   });
   control.id='openMyCheckedInCafe';
   control.setAttribute('aria-label','내 체크인 카페 보기: '+own.name);
   ownCafeAction=control;page.insertBefore(control,browse);
  }
  if((old&&focused===old||focused===browse&&browse.hidden)&&active&&inboxActive&&!suspended&&document.visibilityState!=='hidden')
   inboxTitle.focus({preventScroll:true});
 }
 const inboxEmpty=el('p','presence-empty','받거나 보낸 제안이 없어요.'),inboxLists=el('div','proposal-inbox-lists');
 inboxEmpty.id='proposalInboxEmpty';inboxLists.id='proposalInboxLists';inboxEmpty.hidden=inboxLists.hidden=true;
 inboxLists.append(el('h3','','받은 제안'),received,el('h3','','보낸 제안'),sent);
 page.append(pageHeading,el('p','presence-disclosure','1회 제안만 주고받아요. 약속 확정·대화방·외부 알림은 없어요. 상대 체크인이 끝나면 제안도 숨겨져요.'),inboxEmpty,pageRefresh,browse,pageRetry,pageStatus,pageLogin,inboxLists,retentionNotice());viewport.append(page);
 function syncInboxSummary(){
  const verified=client.ready&&!client.authRequired;
  const hasRows=client.received.length>0||client.sent.length>0;
  inboxLists.hidden=!verified||!hasRows;
  // An unresolved write or an unchecked account is not an empty inbox.
  inboxEmpty.hidden=!verified||hasRows||client.busy||!!client.pending;
 }
 const dialog=el('dialog','cafe-proposal-dialog');dialog.id='cafeProposalDialog';dialog.setAttribute('aria-labelledby','cafeProposalTitle');document.body.append(dialog);
 const setStatus=text=>{backgroundError=null;if(status.textContent!==text)status.textContent=text;if(pageStatus.textContent!==text)pageStatus.textContent=text;};
 function clearReceipt(){checkinNoticeExpiry=null;awaitingCheckinRead=false;const dismiss=dismissReceipt;dismissReceipt=null;if(typeof dismiss==='function')dismiss();}
 function announceReceipt(message){checkinNoticeExpiry=null;awaitingCheckinRead=false;dismissReceipt=onStatus(message);}
 function acknowledgeCheckinReceipt(receipt){
  const isCurrent=active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden'&&receipt.cafeId===selected?.key;
  if(isCurrent){
   announceReceipt('체크인 등록을 확인했어요.');
   checkinNoticeExpiry=receipt.expiresAt;awaitingCheckinRead=true;
  }else announceReceipt('앞선 요청의 처리를 확인했어요.');
  render();
 }
 function stopTimers(){clearTimeout(pollTimer);clearTimeout(expiryTimer);}
 function dismiss({forget=false,restore=true}={}){modalVersion++;modalTarget=null;syncProposal=null;syncModeration=null;if(forget)drafts.clear();const wasOpen=dialog.open;if(wasOpen)dialog.close();dialog.replaceChildren();if(restore&&wasOpen&&active&&!suspended&&!client.authRequired&&document.visibilityState!=='hidden'){
   const key=restoreFocus?.dataset?.presenceAction;
   const replacement=key?[...people.querySelectorAll('button'),...page.querySelectorAll('button')].find(n=>n.dataset.presenceAction===key&&!n.disabled):null;
   const target=restoreFocus?.isConnected&&!restoreFocus.hidden&&!restoreFocus.disabled?restoreFocus:replacement||(inboxActive?pageRefresh:refresh);
   if(target?.isConnected&&!target.hidden&&!target.disabled)target.focus({preventScroll:true});
  }restoreFocus=null;}
 dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss();});
 function modal(title){dismiss();restoreFocus=document.activeElement;const h=el('h2','',title);h.id='cafeProposalTitle';h.tabIndex=-1;dialog.append(h);return {version:modalVersion,heading:h};}
 function present(h){dialog.showModal();h.focus({preventScroll:true});}
 function labelCheckin(){
  // A check-in invitation is meaningful only after reading the current profile.
  const label=client.ready?(client.ownCheckin?'이 카페로 체크인 옮기기':'나 여기 있어'):
   foregroundLoad!==null?'체크인 확인 중':'체크인 상태 미확인';
  if(checkin.textContent!==label)checkin.textContent=label;
 }
 function updateControls(){labelCheckin();syncInboxSummary();syncOwnInboxCafe();syncCurrentCafeAction();const unavailable=client.busy||!!client.pending||!client.ready||client.authRequired;checkin.disabled=unavailable||client.ownCheckin?.cafeId===selected?.key;end.disabled=unavailable||!client.ownCheckin;refresh.disabled=client.busy;browse.disabled=!canBrowse();pageRefresh.disabled=client.busy;retry.hidden=pageRetry.hidden=!client.pending?.uncertain;retry.disabled=pageRetry.disabled=client.busy||!client.ready;}
 function spentOffer(id){return alreadyOffered.has(id)||client.sent.some(p=>p.checkinId===id);}
 function rememberSentOffer(receipt){
  if(receipt.expiresAt>client.now())alreadyOffered.set(receipt.checkinId,receipt.expiresAt);
 }
 function rememberOneOffConflict(error,id){
  if(error.status!==409||error.code!=='proposal_already_sent')return false;
  const expiry=client.checkins.find(p=>p.id===id&&!p.own)?.expiresAt;
  if(expiry>client.now())alreadyOffered.set(id,expiry);
  return true;
 }
 function keywordLabels(ids){return ids.map(id=>client.keywordOptions.find(option=>option.id===id)?.label||id).join(' · ');}
 function confirmedElsewhere(now=client.now()){
  const own=client.ownCheckin;
  return active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden'&&client.ready&&!client.authRequired&&
   selected&&own&&own.cafeId!==selected.key&&own.expiresAt>now&&!awaitingCheckinRead?own:null;
 }
 let currentCafeAction=null,currentCafeKey=null;
 function knownCheckedInCafe(){
  if(inboxLink.hidden||client.busy||client.pending||typeof onOpenCheckedInCafe!=='function')return null;
  const own=confirmedElsewhere();
  const name=own&&cafeName(own.cafeId);
  return name?{own,name,scope:JSON.stringify([client.session,selected.key,own.id,own.cafeId,own.expiresAt,name])}:null;
 }
 function syncCurrentCafeAction(){
  const verified=knownCheckedInCafe(),key=verified?.scope??null;
  if(key===currentCafeKey)return;
  const old=currentCafeAction,focused=document.activeElement===old;
  old?.remove();currentCafeAction=null;currentCafeKey=key;
  if(verified){
   const control=button('내 체크인 카페 보기',()=>{
    if(currentCafeAction!==control||!control.isConnected||control.hidden||control.disabled||dialog.open)return;
    if(knownCheckedInCafe()?.scope!==key){render({keepUnchangedLists:true});return;}
    return onOpenCheckedInCafe(verified.own.cafeId);
   });
   control.id='openCurrentCheckedInCafe';
   control.setAttribute('aria-describedby',confirmed.id);
   control.setAttribute('aria-label','내 체크인 카페 보기: '+verified.name);
   currentCafeAction=control;tools.insertBefore(control,end);
  }
  if(focused&&active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden')heading.focus({preventScroll:true});
 }
 function ownCafeLine(own){
  return (cafeName(own.cafeId)||'다른 카페')+'에 체크인 중 · '+time(own.expiresAt)+' KST까지';
 }
 function render({keepUnchangedLists=false}={}){
  client.prune();const now=client.now(),focused=document.activeElement,focusKey=focused?.dataset?.presenceAction;
  for(const [id,expiry] of alreadyOffered)if(expiry<=now)alreadyOffered.delete(id);
  login.hidden=!client.authRequired;pageLogin.hidden=!client.authRequired;
  const isHere=!!selected&&client.ownCheckin?.cafeId===selected.key;
  if(selected){
   displayNickname=nickname();
   disclosure.textContent=selected.name+' · 카페·별명·소개는 이 사이트에 접근 권한이 있는 로그인 사용자에게만 최대 2시간 보여요.';
   if(client.ready&&client.ownCheckin&&!isHere){
    const previousCafe=cafeName(client.ownCheckin.cafeId);
    disclosure.textContent+=previousCafe?' '+previousCafe+' 체크인은 끝나요.':' 이전 체크인은 끝나요.';
   }
   // A profile edit is for the next check-in. Do not present it as already shared.
   let sharing='';
   if(client.ready){
    const current=client.ownCheckin;
    if(isHere)sharing=typeof current.nickname==='string'&&current.nickname&&Array.isArray(current.keywords)?
     '공유 중 · '+current.nickname+' · '+(keywordLabels(current.keywords.slice(0,5))||'소개 없음'):
     '현재 공유 내용을 확인하지 못했어요.';
    else sharing='새 체크인에 사용 · '+displayNickname+' · '+(keywordLabels(client.keywords)||'소개 없음');
   }
   identity.textContent=(sharing?sharing+'\n':'')+'직접 표시 · GPS 미사용 · 모임 아님\n현재 미리보기는 소유자만 볼 수 있어요.';
  }
  if(checkinNoticeExpiry!==null&&checkinNoticeExpiry<=now)clearReceipt();
  const awaitingOwner=awaitingCheckinRead&&!isHere;
  if(client.ready&&selected){
   const source=JSON.stringify([selected.key,client.ownCheckin?.id??null,displayNickname,client.keywords,keywordLabels(client.keywords)]);
   if(checkinConsentSource!==undefined&&source!==checkinConsentSource&&!isHere&&!checkin.hidden){
    const hadFocus=focused===checkin;
    // A refresh can change the move or the exact profile shown to the user.
    // A press that began on the previous disclosure must not send it.
    replaceCheckinAction();
    if(hadFocus&&active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden')heading.focus({preventScroll:true});
   }
   checkinConsentSource=source;
  }
  const previousEnd=end;syncEndAction();
  end.hidden=!client.ownCheckin;end.textContent=isHere?'체크인 끝내기':'다른 카페 체크인 끝내기';
  checkin.hidden=client.authRequired||isHere||awaitingOwner;
  const elsewhere=confirmedElsewhere(now);
  confirmed.hidden=!isHere&&!awaitingOwner&&!elsewhere;
  confirmed.textContent=isHere?'이 카페에 체크인 중 · '+time(client.ownCheckin.expiresAt)+' KST까지':
   awaitingOwner?'체크인 등록 확인 · 등록 당시 종료 예정 '+time(checkinNoticeExpiry)+' KST':elsewhere?ownCafeLine(elsewhere):'';
  if(isHere||elsewhere)end.setAttribute('aria-describedby',confirmed.id);else end.removeAttribute('aria-describedby');
  // Other-café changes must not detach a touch or keyboard target in this café.
  const rows=client.checkins.filter(p=>p.cafeId===selected?.key&&!p.own&&p.id!==client.ownCheckin?.id)
   .map(person=>({person,offered:spentOffer(person.id)}));
  const nextPeople=JSON.stringify([selected?.key,client.ready,client.hasMore,isHere,!!client.pending,client.busy,client.keywordOptions,rows]);
  if(!keepUnchangedLists||nextPeople!==renderedPeople){
   const children=[],cards=new Map();
   if(client.ready&&!rows.length)children.push(el('p','presence-empty',client.hasMore?'현재 표시 목록에는 없어요. 전체 중 일부만 불러왔어요.':isHere?'아직 다른 체크인이 없어요.':'아직 체크인한 사람이 없어요.'));
   for(const {person,offered} of rows){
    // Preserve only the exact actionable card during quiet updates in this café.
    const signature=JSON.stringify([selected?.key,client.session,client.ready,!!client.pending,client.busy,client.keywordOptions,person,offered]);
    const previous=keepUnchangedLists&&renderedPersonCards.get(person.id);
    if(previous?.signature===signature){children.push(previous.card);cards.set(person.id,previous);continue;}
    const card=el('article','presence-person');card.dataset.checkinId=person.id;
    const displayedCheckin=el('small','','직접 표시 · '+time(person.expiresAt)+' KST까지');
    displayedCheckin.id='cafePresentRowStatus-'+(++personRowSequence);
    card.append(el('strong','',person.nickname),el('p','presence-keywords',keywordLabels(Array.isArray(person.keywords)?person.keywords.slice(0,5):[])),displayedCheckin);
    const row=el('div','presence-actions'),proposal=button(offered?'이미 제안했어요':'커피챗 제안',()=>{
     if(proposal.isConnected&&!proposal.disabled)openProposal(person);
    }),block=button('차단',()=>openModeration(person,'block',true));
    proposal.dataset.presenceAction='proposal-'+person.id;block.dataset.presenceAction='presence-block-'+person.id;
    proposal.setAttribute('aria-label',proposal.textContent+': '+person.nickname);block.setAttribute('aria-label',block.textContent+': '+person.nickname);
    // Distinguish already-visible status on focus without exposing any new identity.
    proposal.setAttribute('aria-describedby',displayedCheckin.id);
    proposal.disabled=offered||((!!client.pending||client.busy)&&!draftingDuringCheckin());block.disabled=!!client.pending||client.busy;
    row.append(proposal,block);card.append(row);children.push(card);cards.set(person.id,{signature,card});
   }
   if(client.hasMore&&rows.length)children.push(el('p','presence-empty','전체 중 일부만 표시돼요.'));
   updateListChildren(people,children,keepUnchangedLists);
   renderedPersonCards=cards;renderedPeople=nextPeople;
  }
  renderProposals(received,client.received,'received',keepUnchangedLists);renderProposals(sent,client.sent,'sent',keepUnchangedLists);updateControls();
  if(active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden'){
   const endTargetChanged=focused===previousEnd&&previousEnd!==end;
   const focusedStatusRemoved=(focused===confirmed&&confirmed.hidden)||(focused===end&&end.hidden);
   // Expiry can remove the read-only confirmation while it still owns focus.
   // Only use an available action, and never activate it or steal focus.
   const replacement=endTargetChanged?heading:(focused===checkin&&checkin.hidden)||(focused===retry&&retry.hidden&&awaitingOwner)?
    (!login.hidden?login:confirmed):focused===login&&login.hidden?
    (!confirmed.hidden?confirmed:!checkin.hidden&&!checkin.disabled?checkin:refresh):focusedStatusRemoved?
    (!checkin.hidden&&!checkin.disabled?checkin:!login.hidden?login:refresh):null;
   if(replacement&&!replacement.disabled&&!replacement.hidden)replacement.focus({preventScroll:true});
  }
  if(active&&!suspended&&document.visibilityState!=='hidden'&&focused&&!focused.isConnected&&focusKey){const visiblePanel=inboxActive?page:people;const replacement=[...visiblePanel.querySelectorAll('button')].find(n=>n.dataset.presenceAction===focusKey&&!n.hidden&&!n.disabled);const refreshAction=inboxActive?pageRefresh:refresh;const fallback=refreshAction.hidden||refreshAction.disabled?(inboxActive?inboxTitle:heading):refreshAction;const target=replacement||fallback;if(target.isConnected&&!target.hidden&&!target.disabled&&(document.activeElement===focused||document.activeElement===document.body))target.focus({preventScroll:true});}
  if(modalTarget?.kind==='proposal'&&(modalTarget.expiresAt<=now||(client.ready&&!confirmedProposalPeer(modalTarget.id,selected?.key,now))||client.authRequired)){
   drafts.delete(modalTarget.id);dismiss();setStatus('상대의 체크인이 끝났어요. 목록을 다시 확인해 주세요.');
  }
  if(modalTarget?.kind==='moderation'&&!client.busy&&
   (modalTarget.expiresAt<=now||(client.ready&&!moderationAvailable(modalTarget,now))))dismissStaleModeration();
  syncProposal?.();syncModeration?.();
  scheduleExpiry(now);
 }
 function scheduleExpiry(now){
  // Expire affected rows without detaching a still-current action in another list.
  // The authorized owner field can still expire even if not in the shared feed.
  clearTimeout(expiryTimer);if(active&&!suspended&&document.visibilityState!=='hidden'){const next=Math.min(...[...client.checkins,...client.received,...client.sent].map(p=>p.expiresAt),client.ownCheckin?.expiresAt??Infinity,checkinNoticeExpiry??Infinity,modalTarget&&modalTarget.expiresAt>now?modalTarget.expiresAt:Infinity);if(Number.isFinite(next))expiryTimer=setTimeout(()=>render({keepUnchangedLists:true}),Math.max(1,Math.min(2147483647,next-now+1)));}
 }
 function openInboxCafe(item,direction){
  if(!active||!inboxActive||suspended||document.visibilityState==='hidden'||!client.ready||client.authRequired)return;
  const list=direction==='sent'?client.sent:client.received,now=client.now();
  // A tap can arrive after expiry but before the scheduled repaint.
  if(!list.some(current=>current.id===item.id&&current.cafeId===item.cafeId&&current.expiresAt>now)){
   render({keepUnchangedLists:true});setStatus('이 제안은 더 이상 현재 목록에 없어요.');return;
  }
  const session=client.session,{id,cafeId}=item;
  onCafe(cafeId,()=>{
   // Return only to an exact offer in the same still-authorized session.
   if(client.session!==session||!active||!inboxActive||suspended||!client.ready||client.authRequired)return null;
   const items=direction==='sent'?client.sent:client.received;
   if(!items.some(current=>current.id===id&&current.cafeId===cafeId&&current.expiresAt>client.now()))return null;
   const panel=direction==='sent'?sent:received;
   return [...panel.querySelectorAll('button')].find(button=>button.dataset.presenceAction==='cafe-'+id)||null;
  });
 }
 function updateListChildren(list,children,keepUnchanged){
  if(!keepUnchanged){list.replaceChildren(...children);return;}
  const retained=new Set(children);
  for(const node of [...list.children])if(!retained.has(node))node.remove();
  // Insert new rows without moving retained siblings or their focus.
  children.forEach((node,index)=>{
   const before=list.children[index];
   if(node!==before)list.insertBefore(node,before||null);
  });
 }
 function updateProposalCafeLabels({cafeControl,metadata,receiptText},item){
  const name=cafeName(item.cafeId);
  const context=[name,item.nickname].filter(Boolean).join(' · ');
  const label=context?'카페 보기: '+context:'카페 보기';
  if(cafeControl.getAttribute('aria-label')!==label)cafeControl.setAttribute('aria-label',label);
  const summary=name?name+' · '+receiptText:receiptText;
  if(metadata.textContent!==summary)metadata.textContent=summary;
 }
 function updatePublicCafeNames(){
  if(!active||suspended||document.visibilityState==='hidden'||!client.ready||client.authRequired)return;
  if(!inboxActive){
   const own=confirmedElsewhere();
   if(own&&!confirmed.hidden){const line=ownCafeLine(own);if(confirmed.textContent!==line)confirmed.textContent=line;}
   syncCurrentCafeAction();return;
  }
  syncOwnInboxCafe();
  for(const [list,items] of [[received,client.received],[sent,client.sent]]){
   const cards=renderedProposalCards.get(list);
   for(const item of items){
    const entry=cards?.get(item.id);
    if(entry?.cafeControl.isConnected&&item.expiresAt>client.now())updateProposalCafeLabels(entry,item);
   }
  }
 }
 function renderProposals(list,items,direction,keepUnchanged){
  const scope=[client.session,client.ready,!!client.pending,client.busy],next=JSON.stringify([...scope,items]);
  if(keepUnchanged&&renderedProposals.get(list)===next)return;
  const before=keepUnchanged?renderedProposalCards.get(list):null,children=[],cards=new Map();
  if(client.ready&&!items.length)children.push(el('p','presence-empty',direction==='received'?'받은 제안이 없어요.':'보낸 제안이 없어요.'));
  for(const item of items){
   const signature=JSON.stringify([...scope,item]),previous=before?.get(item.id);
   // Same cafe/name alone is not enough to reuse a private proposal action.
   if(previous?.signature===signature){updateProposalCafeLabels(previous,item);children.push(previous.card);cards.set(item.id,previous);continue;}
   const card=el('article','proposal-card');card.dataset.proposalId=item.id;
   const metadata=el('small'),receiptText=time(item.expiresAt)+' KST까지 · '+(item.status==='declined'?'거절됨':'제안 전달됨');
   card.append(el('strong','',item.nickname),el('p','proposal-text',item.text),metadata);
   const actions=el('div','presence-actions'),cafe=button('카페 보기',()=>{
    // A previous page or removed row cannot act on a freshly restored card.
    if(cafe.isConnected)openInboxCafe(item,direction);
   });
   const entry={signature,card,cafeControl:cafe,metadata,receiptText};
   cafe.dataset.presenceAction='cafe-'+item.id;updateProposalCafeLabels(entry,item);actions.append(cafe);
   const controls=direction==='sent'?[['withdraw','제안 철회']]:item.status==='declined'?[['delete','목록에서 지우기'],['report','신고'],['block','차단']]:[['decline','거절'],['delete','목록에서 지우기'],['report','신고'],['block','차단']];
   for(const [action,label]of controls){
    const b=button(label,()=>openModeration(item,action));b.dataset.presenceAction=action+'-'+item.id;
    b.disabled=!!client.pending||client.busy;actions.append(b);
   }
   card.append(actions);children.push(card);cards.set(item.id,entry);
  }
  updateListChildren(list,children,keepUnchanged);
  renderedProposals.set(list,next);renderedProposalCards.set(list,cards);
 }
 // Only held for the duration of this read. Identical quiet reads must not replace
 // a DOM button between the user's press and release.
 const snapshot=()=>JSON.stringify([client.checkins,client.ownCheckin,client.received,client.sent,client.keywords,client.keywordOptions,client.hasMore]);
 const displayedRefreshReads=new WeakMap();
 function clearRefreshIndicators(){
  for(const control of [refresh,pageRefresh]){
   if(displayedRefreshReads.delete(control))control.setAttribute('aria-busy','false');
  }
 }
 async function refreshFromAction(control){
  if(!active||suspended||document.visibilityState==='hidden'||control.disabled||
   control!==(inboxActive?pageRefresh:refresh)||foregroundLoad!==null)return;
  const retain=document.activeElement===control&&!client.busy;
  const marker={};displayedRefreshReads.set(control,marker);control.setAttribute('aria-busy','true');
  const reading=load(),version=loadVersion;
  try{await reading;}
  finally{
   if(displayedRefreshReads.get(control)===marker){
    displayedRefreshReads.delete(control);control.setAttribute('aria-busy','false');
   }
  }
  // Some browsers move focus to the page while disabling the active refresh.
  if(retain&&version===loadVersion&&active&&!suspended&&document.visibilityState!=='hidden'&&
   control===(inboxActive?pageRefresh:refresh)&&control.isConnected&&!control.disabled&&document.activeElement===document.body)
   control.focus({preventScroll:true});
 }
 async function load({background=false}={}){
  if(!active||suspended||document.visibilityState==='hidden')return;
  // Never replace the live region or focus owned by a deliberate read. The
  // quiet timer re-arms without issuing another request.
  if(background&&foregroundLoad!==null)return;
  if(client.busy){
   if(!background){deferredRead=true;setStatus('앞선 요청을 처리하는 중이에요. 끝나면 이 목록을 불러와요.');}
   return;
  }
  deferredRead=false;
  const version=++loadVersion;
  if(!background){foregroundLoad=version;labelCheckin();}
  const previous=background&&client.ready&&!client.authRequired&&!client.pending&&!lastPending&&backgroundError===null?snapshot():null;
  // A routine poll should not announce loading or disable a focused manual control.
  if(!background){setStatus(awaitingCheckinRead?'현재 체크인 상태를 확인하는 중…':'불러오는 중…');refresh.disabled=pageRefresh.disabled=true;}
  try{
   const applied=await client.refresh();if(version!==loadVersion||!active)return;
   if(applied){
    awaitingCheckinRead=false;
    schedule();
    if(lastPending&&!client.pending){
     if(lastPending.kind==='proposal'){
      const receipt=client.sent.find(item=>matchesProposalReceipt(item,lastPending.body,client.now()));
      if(receipt)rememberSentOffer(receipt);
      drafts.delete(lastPending.body.checkinId);if(modalTarget?.id===lastPending.body.checkinId)dismiss();
     }
     // A presence read can satisfy the intent without proving which request created it.
     if(lastPending.expiredWithoutReceipt)setStatus('상대의 체크인이 끝났어요. 앞선 제안이 전달됐는지는 확인하지 못했어요.');
     else if(lastPending.kind==='checkin')setStatus(!inboxActive&&selected?.key===client.ownCheckin?.cafeId?
      '현재 체크인을 확인했어요. 앞선 요청의 처리 여부는 알 수 없어요.':'최신 상태를 확인했어요.');
     else setStatus('앞선 요청의 처리 결과를 확인했어요.');
     lastPending=null;
    }else if(client.pending)setStatus(isBlock(client.pending)?BLOCK_UNKNOWN+' 같은 차단 요청으로 다시 시도할 수 있어요.':'처리 결과가 아직 확실하지 않아요. 다시 보내지 말고 새로고침해 확인해 주세요.');
    else if(!background||backgroundError!==null)setStatus('');
    client.prune();
    const now=client.now(),same=previous!==null&&client.ready&&!client.authRequired&&!client.pending&&
     (!selected||nickname()===displayNickname)&&(!modalTarget||modalTarget.expiresAt>now)&&previous===snapshot();
    if(same)scheduleExpiry(now);
    else render({keepUnchangedLists:previous!==null});
   }
  }catch(error){
   if(version===loadVersion){
    render();setStatus(error.message);
    if(background)backgroundError=error.message;
   }
  }finally{if(foregroundLoad===version)foregroundLoad=null;if(version===loadVersion)updateControls();}
 }
 function schedule(){clearTimeout(pollTimer);if(!active||suspended||document.visibilityState==='hidden'||client.authRequired)return;pollTimer=setTimeout(async()=>{await load({background:true});schedule();},15000);}
 // A newly selected visible panel must not wait for the next routine poll
 // solely because the outgoing panel was finishing a mutation.
 function settleWrite(){updateControls();if(deferredRead&&!client.busy&&active&&!suspended&&!client.authRequired&&document.visibilityState!=='hidden')void load();}
 function endMissing(error){return error.status===404&&error.code==='not_found';}
 async function refreshMissingEnd(id){
  // Only read the latest owner state; never act on a replacement check-in.
  clearReceipt();client.resetData();render();
  const read=load(),version=loadVersion;await read;
  // A fresh read can confirm absence, but not that this DELETE succeeded.
  if(version===loadVersion&&active&&!suspended&&document.visibilityState!=='hidden'&&
   client.ready&&!client.authRequired&&client.ownCheckin?.id!==id)
   setStatus('이전 체크인은 현재 목록에 없어요. 현재 표시된 체크인 상태를 확인해 주세요.');
 }
 function endCheckin(expectedId){
  if(client.busy||client.pending||!client.ready||client.authRequired)return;
  const own=client.ownCheckin;
  if(!own||own.id!==expectedId)return;
  if(own.expiresAt<=client.now()){clearReceipt();render();setStatus('체크인이 이미 끝났어요.');return;}
  return run(()=>client.end(own.id),'체크인을 끝냈어요.',{missingEndId:own.id});
 }
 async function run(action,success,{missingEndId=null,acknowledgeCheckin=false}={}){
  const version=loadVersion,hadCheckinFocus=acknowledgeCheckin&&document.activeElement===checkin;
  const hadEndFocus=missingEndId&&document.activeElement===end;
  setStatus('처리 중…');const result=action();updateControls();
  try{
   const data=await result;if(version!==loadVersion)return;
   // The existing phone footer owns the action receipt. The inline region
   // separately reports the following readback, not the same completion twice.
   if(acknowledgeCheckin){
    acknowledgeCheckinReceipt(data.checkin);
    // Recover focus only if disabling the originating action left it on the page.
    if(hadCheckinFocus&&!confirmed.hidden&&document.activeElement===document.body)confirmed.focus({preventScroll:true});
   }else{
    announceReceipt(success);
    // Keep the end action's keyboard position in the visible section without
    // focusing another action that an immediate repeat key could activate.
    if(hadEndFocus&&active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden'&&
     (document.activeElement===end||document.activeElement===document.body))heading.focus({preventScroll:true});
    // The confirmed end invalidates the previous presence before the fresh read returns.
    render();
   }
   await load();
  }
  catch(error){
   if(version!==loadVersion)return;
   if(missingEndId&&endMissing(error)){await refreshMissingEnd(missingEndId);return;}
   if(acknowledgeCheckin&&error.status===409&&['checkin_changed','profile_changed'].includes(error.code)){
    client.resetData();render();
    const refreshing=load(),readVersion=loadVersion;await refreshing;
    if(readVersion===loadVersion&&client.ready)setStatus(error.message);
    return;
   }
   // An already-open draft from a failed check-in still needs a fresh recipient list.
   if(acknowledgeCheckin&&modalTarget?.draftedDuringCheckin&&!client.pending)client.resetData();
   lastPending=client.pending;render();setStatus(error.message);
   // Some browsers discard focus when the action disables during the write.
   // An uncertain result can be read again; never return lost focus to a write.
   if(hadCheckinFocus&&active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden'&&document.activeElement===document.body){
    const safe=client.pending?.uncertain&&!refresh.disabled?refresh:heading;
    safe.focus({preventScroll:true});
   }
  }finally{settleWrite();}
 }
 async function retryRequest(){
  const operation=client.pending;
  if(!operation?.uncertain||client.busy||!client.ready)return;
  const version=loadVersion;setStatus('같은 요청의 결과를 확인하는 중…');
  try{
   const request=client.retryPending();updateControls();const data=await request;
   if(version!==loadVersion)return;
   if(operation.kind==='proposal'){rememberSentOffer(data.proposal);drafts.delete(operation.body.checkinId);dismiss();}
   lastPending=null;
   if(operation.kind==='checkin')acknowledgeCheckinReceipt(data.checkin);
   else{announceReceipt('앞선 요청의 처리를 확인했어요.');if(operation.kind==='proposal'||operation.kind==='end')render();}
   await load();
  }catch(error){
   if(version!==loadVersion)return;
   if(operation.kind==='end'&&endMissing(error)){lastPending=null;await refreshMissingEnd(operation.id);return;}
   if(operation.kind==='proposal')rememberOneOffConflict(error,operation.body.checkinId);
   lastPending=client.pending;setStatus(isBlock(operation)&&endMissing(error)?BLOCK_UNKNOWN+' 대상이 더 이상 목록에 없어요.':error.message);render();
  }
  finally{settleWrite();}
 }
 function draftingDuringCheckin(){
  return active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden'&&client.ready&&!client.authRequired&&
   client.busy&&client.pending?.kind==='checkin'&&!client.pending.uncertain&&client.pending.body.cafeId===selected?.key;
 }
 function confirmedProposalPeer(id,cafeId,now=client.now()){
  return !!cafeId&&id!==client.ownCheckin?.id&&client.checkins.some(p=>p.id===id&&!p.own&&p.cafeId===cafeId&&p.expiresAt>now);
 }
 function openProposal(person){
  if(!active||inboxActive||suspended||document.visibilityState==='hidden'||person.own||spentOffer(person.id)||!client.ready||((client.busy||client.pending)&&!draftingDuringCheckin()))return;
  const now=client.now(),visiblePeers=client.checkins.filter(p=>!p.own&&p.id!==client.ownCheckin?.id&&p.cafeId===selected?.key&&p.expiresAt>now);
  if(!visiblePeers.some(p=>p.id===person.id)){
   render({keepUnchangedLists:true});setStatus('상대의 체크인이 끝났어요. 목록을 다시 확인해 주세요.');return;
  }
  const ownNickname=nickname(),{version,heading:h}=modal('커피챗 제안');modalTarget={kind:'proposal',id:person.id,expiresAt:person.expiresAt,draftedDuringCheckin:draftingDuringCheckin()};const target=el('strong','',person.nickname+' · '+selected.name),note=el('p','presence-disclosure','내 별명 '+ownNickname+' · 아래 제안만 이 사람과 나에게 보여요. 상대 체크인이 끝나면 숨겨져요. 약속 확정·대화방·외부 알림은 없어요.');
  // Carry over only a same-row time that actually distinguishes this visible alias.
  const sameAlias=visiblePeers.filter(p=>p.id!==person.id&&p.nickname===person.nickname);
  if(sameAlias.length){
   const until=time(person.expiresAt);
   if(sameAlias.every(p=>time(p.expiresAt)!==until)){
    target.textContent+=' · '+until+' KST까지';target.id='cafeProposalRecipientContext';
    h.setAttribute('aria-describedby',target.id);
   }
  }
  const form=el('form'),label=el('label','','짧은 제안'),input=el('textarea');input.id='cafeProposalText';input.rows=3;input.maxLength=PROPOSAL_LIMIT*2;input.placeholder='여기서 잠깐 커피 이야기 나눌까요?';input.value=drafts.get(person.id)||'';label.htmlFor=input.id;label.append(input);const count=el('p','proposal-count'),feedback=el('p','presence-status');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');const actions=el('div','presence-actions'),cancel=button('닫기',()=>dismiss()),send=el('button','presence-primary','이 사람에게 제안 보내기');send.type='submit';
  count.id='cafeProposalLength';input.setAttribute('aria-describedby',count.id);
  let alreadySent=false,checkingResult=false,failedRead=false;
  const unavailableText='이 체크인에는 이미 제안했어요. 이 초안은 보내지 않아요.';
  const readUnavailableText='최신 목록을 새로고침해 상대의 체크인을 확인한 뒤 보낼 수 있어요.';
  const readFailedText='최신 목록을 불러오지 못했어요. 연결을 확인하고 다시 눌러 주세요.';
  const waitingForCheckin='체크인 확인 중이에요. 초안을 적을 수 있지만 아직 보내지는 않아요.';
  const verifyCheckin='체크인 결과를 먼저 확인해야 보내기를 계속할 수 있어요.';
  const exactPendingProposal=()=>client.pending?.uncertain&&client.pending.kind==='proposal'&&client.pending.body.checkinId===person.id;
  const offerCafe=selected?.key,offerSession=client.session;
  const composerCurrent=()=>version===modalVersion&&active&&!inboxActive&&!suspended&&
   document.visibilityState!=='hidden'&&offerCafe===selected?.key&&offerSession===client.session;
  const peerStillAvailable=(now=client.now())=>person.expiresAt>now&&confirmedProposalPeer(person.id,offerCafe,now);
  // Filling an empty local draft is already allowed while this café's
  // explicit check-in is on the wire. Match typing without relaxing Send.
  const draftSuggestionAvailable=()=>composerCurrent()&&client.ready&&!client.authRequired&&
   ((!client.busy&&!client.pending)||draftingDuringCheckin())&&
   !alreadySent&&!spentOffer(person.id)&&!input.disabled&&!input.value&&peerStillAvailable();
  const useSuggestion=button('예시 문장 넣기',()=>{
   if(!useSuggestion.isConnected||useSuggestion.hidden||!draftSuggestionAvailable())return;
   input.value=input.placeholder;inputState(true);
  });
  useSuggestion.id='cafeProposalQuickDraft';
  useSuggestion.setAttribute('aria-controls',input.id);

  function inputState(suggestionChosen=false){
   alreadySent||=spentOffer(person.id);
   const pending=client.pending;
   const exactRetry=exactPendingProposal(),waiting=pending?.kind==='checkin';
   // The recovery control uses the original payload, never an edited draft.
   input.readOnly=!!exactRetry;
   if(exactRetry&&input.value!==pending.body.text)input.value=pending.body.text;
   const {length,format}=proposalInput(input.value),label=length+' / '+PROPOSAL_LIMIT+
    (exactRetry?' · 처음 요청한 문장만 다시 확인할 수 있어요.':format?' · '+format:'');
   if(count.textContent!==label)count.textContent=label;
   send.disabled=!composerCurrent()||alreadySent||client.busy||!!client.pending||!client.ready||client.authRequired||!peerStillAvailable()||!!format||!length||length>PROPOSAL_LIMIT;
   const needsRead=!client.ready&&!client.authRequired&&!alreadySent&&!client.pending;
   if(!needsRead)failedRead=false;
   const readMessage=failedRead?readFailedText:readUnavailableText;
   const hideCheck=(waiting&&client.busy)||(!client.pending&&!needsRead);
   const restoreInput=hideCheck&&document.activeElement===checkResult;
   checkResult.hidden=hideCheck;
   checkResult.textContent=client.pending?'결과 새로고침':'최신 목록 새로고침';
   retryResult.hidden=!exactRetry;
   retryResult.disabled=!client.ready||client.busy;
   if(restoreInput&&!input.disabled)input.focus({preventScroll:true});
   if(waiting){
    const message=client.busy?waitingForCheckin:verifyCheckin;
    if(feedback.textContent!==message)feedback.textContent=message;
   }else if(feedback.textContent===waitingForCheckin||feedback.textContent===verifyCheckin)feedback.textContent='';
   if(alreadySent&&!client.pending&&feedback.textContent!==unavailableText)feedback.textContent=unavailableText;
   else if(needsRead&&feedback.textContent!==readMessage)feedback.textContent=readMessage;
   else if(!needsRead&&(feedback.textContent===readUnavailableText||feedback.textContent===readFailedText))feedback.textContent='';
   const recoverSuggestionFocus=document.activeElement===useSuggestion;
   useSuggestion.hidden=!draftSuggestionAvailable();
   if(suggestionChosen===true&&!send.disabled)send.focus({preventScroll:true});
   else if(useSuggestion.hidden&&recoverSuggestionFocus)h.focus({preventScroll:true});
   if(!exactRetry)drafts.set(person.id,input.value);
  }
  syncProposal=inputState;
  const retryResult=button('같은 요청 다시 확인',async()=>{if(!exactPendingProposal())return;await retryRequest();if(version===modalVersion){inputState();if(!alreadySent||client.pending)feedback.textContent=status.textContent;}});retryResult.hidden=true;
  const checkResult=button('결과 새로고침',async()=>{
   if(checkingResult||client.busy)return;
   checkingResult=true;checkResult.setAttribute('aria-busy','true');
   try{await load();if(version===modalVersion){
    failedRead=!client.ready&&!client.authRequired&&!client.pending;
    inputState();if(client.pending)feedback.textContent='아직 처리 결과가 확실하지 않아요. 다시 보내지 말고 확인해 주세요.';
   }}
   finally{checkingResult=false;checkResult.setAttribute('aria-busy','false');}
  });checkResult.hidden=true;
  input.addEventListener('input',inputState);inputState();actions.append(cancel,useSuggestion,checkResult,retryResult,send);form.append(label,count,feedback,actions);dialog.append(target,note,form);present(h);
  form.onsubmit=async event=>{
   event.preventDefault();
   if(!composerCurrent())return;
   const now=client.now();
   if(person.expiresAt<=now||(client.ready&&!peerStillAvailable(now))){render({keepUnchangedLists:true});return;}
   inputState();if(send.disabled)return;
   const panelVersion=loadVersion,session=client.session,cafeId=selected?.key;
   const sameVisibleCafe=()=>active&&!inboxActive&&!suspended&&document.visibilityState!=='hidden'&&
    loadVersion===panelVersion&&client.session===session&&selected?.key===cafeId;
   const hadActionFocus=document.activeElement===input||document.activeElement===send;
   const text=input.value;drafts.set(person.id,text);feedback.textContent='보내는 중…';
   const pending=client.propose(person.id,ownNickname,text);send.disabled=true;input.disabled=true;updateControls();
   try{
    const data=await pending;if(!sameVisibleCafe())return;
    // Closing the composer does not cancel a write already submitted in this café.
    rememberSentOffer(data.proposal);drafts.delete(person.id);
    let focusAfterReceipt=null;
    if(version===modalVersion){
     const focused=document.activeElement;
     focusAfterReceipt=focused===document.body||dialog.contains(focused)?heading:focused;
     dismiss({restore:false});
    }
    announceReceipt('제안을 보냈어요. 약속이 확정된 것은 아니에요.');render();
    // A sent offer's original action is gone. Stay at a non-action heading,
    // rather than focusing a refresh control that the next read disables.
    if(focusAfterReceipt?.isConnected&&!focusAfterReceipt.hidden&&!focusAfterReceipt.disabled&&document.activeElement!==focusAfterReceipt)
     focusAfterReceipt.focus({preventScroll:true});
    await load();
   }catch(error){
    if(!sameVisibleCafe())return;
    if(error.status===404&&error.code==='not_found'){
     // This exact recipient is unavailable. Never carry the draft into a replacement check-in.
     client.checkins=client.checkins.filter(p=>p.id!==person.id);
     render();
     const refreshing=load();const panelVersion=loadVersion;await refreshing;
     if(panelVersion===loadVersion&&active&&!suspended&&client.ready)setStatus('이 체크인에는 더 이상 제안할 수 없어요.');
     return;
    }
    lastPending=client.pending;if(rememberOneOffConflict(error,person.id))alreadySent=true;
    if(version!==modalVersion){render();setStatus(error.message);return;}
    feedback.textContent=error.message;input.disabled=false;inputState();render();
    // Some browsers move focus to the page when the active action is disabled.
    // In the same open composer, recover only that lost focus, not a user's new choice.
    if(hadActionFocus&&version===modalVersion&&dialog.open&&document.activeElement===document.body){
     const next=!checkResult.hidden&&!checkResult.disabled?checkResult:input;
     next.focus({preventScroll:true});
    }
   }finally{settleWrite();}
  };
 }
 function moderationAvailable(target,now=client.now()){
  const list=target.presence?client.checkins:[...client.received,...client.sent];
  return target.expiresAt>now&&list.some(item=>item.id===target.id&&item.expiresAt>now&&
   (!target.presence||(!item.own&&item.cafeId===selected?.key))&&(target.action!=='decline'||item.status!=='declined'));
 }
 function dismissStaleModeration(){
  const blockPending=isBlock(client.pending)&&client.pending.id===modalTarget?.id;
  dismiss();setStatus(blockPending?BLOCK_UNKNOWN+' 같은 차단 요청으로 다시 시도할 수 있어요.':'이 항목은 더 이상 현재 목록에 없어요.');
 }
 function openModeration(item,action,presence=false){
  if(!active||suspended||inboxActive===presence||client.authRequired||client.busy||client.pending||!client.ready)return;
  const target={kind:'moderation',id:item.id,expiresAt:item.expiresAt,presence,action};
  // A press can reach a still-visible row before the scheduled expiry repaint.
  if(!moderationAvailable(target)){render();setStatus('이 항목은 더 이상 현재 목록에 없어요.');return;}
  const {version,heading:h}=modal(({withdraw:'제안을 철회할까요?',decline:'제안을 거절할까요?',delete:'제안을 목록에서 지울까요?',report:'제안을 신고할까요?',block:'이 사람을 30일 차단할까요?'})[action]);modalTarget=target;
  dialog.append(el('strong','',item.nickname||'내 체크인'),el('p','presence-disclosure',action==='block'?'30일간 이 기능에서 서로의 체크인을 숨기고 제안을 막아요. 가상 카페 대화·메모에는 적용되지 않아요.':action==='report'?'제안 내용을 지우고 양쪽 제안함에서 숨겨요. 신고 사유를 기록하며 실시간 검토는 없어요.':action==='withdraw'?'상대의 제안함에서도 숨겨요.':action==='decline'?'상대에게 거절됨으로 표시해요.': '제안 내용을 지우고 양쪽 제안함에서 숨겨요.'));
  let reason;if(action==='report'){const label=el('label','','신고 사유');reason=el('select');for(const [value,text]of [['privacy','개인정보 노출'],['harassment','괴롭힘'],['spam','스팸'],['unsafe','안전 문제']]){const o=el('option','',text);o.value=value;reason.append(o);}label.append(reason);dialog.append(label);}
  const feedback=el('p','presence-status');feedback.setAttribute('role','status');
  const controls=el('div','presence-actions'),cancel=button('취소',()=>dismiss());
  const actionLabel=({withdraw:'철회',decline:'거절',delete:'목록에서 지우기',report:'신고하고 숨기기',block:'30일 차단'})[action];
  let reading=false,submit,readMode=false;
  const makeAction=asRead=>{
   const control=button(asRead?'최신 목록 새로고침':actionLabel,()=>activate(control,asRead),'presence-primary');
   return control;
  };
  async function activate(control,asRead){
   if(control!==submit||reading||client.busy||client.pending||version!==modalVersion)return;
   // A read action never becomes a write, even if readiness changes before activation.
   if(asRead){
    reading=true;control.setAttribute('aria-busy','true');feedback.textContent='최신 목록을 불러오는 중이에요.';
    try{
     await load();
     if(version!==modalVersion)return;
     feedback.textContent=client.ready?'최신 목록을 확인했어요. 계속하려면 동작을 다시 선택해 주세요.':'목록을 불러오지 못했어요. 연결을 확인하고 다시 눌러 주세요.';
    }finally{
     reading=false;control.setAttribute('aria-busy','false');
     if(version===modalVersion)syncModeration?.();
    }
    return;
   }
   if(!client.ready)return;
   if(!moderationAvailable(target)){render();return;}
   const request=client.moderate(item.id,action,reason?.value,presence);
   control.disabled=true;feedback.textContent='처리 중…';updateControls();
   try{await request;if(version!==modalVersion)return;dismiss();announceReceipt('처리했어요.');await load();}
   catch(error){if(version!==modalVersion)return;lastPending=client.pending;feedback.textContent=error.message;control.disabled=!!client.pending;render();}
   finally{settleWrite();}
  }
  submit=makeAction(false);
  syncModeration=()=>{
   const nextRead=reading||(!client.ready&&!client.pending);
   if(nextRead===readMode)return;
   const previous=submit,hadFocus=document.activeElement===previous;
   readMode=nextRead;submit=makeAction(nextRead);submit.disabled=previous.disabled;
   // A late release on the previous native button cannot pick up a new intent.
   controls.insertBefore(submit,previous);previous.remove();
   if(hadFocus)(nextRead?submit:h).focus({preventScroll:true});
  };
  controls.append(cancel,submit);dialog.append(feedback,controls);present(h);
 }
 function clear({session=false,auth=false}={}){clearRefreshIndicators();clearReceipt();if(session){lastPending=null;alreadyOffered.clear();}deferredRead=false;foregroundLoad=null;loadVersion++;stopTimers();client.cancel({session,auth});dismiss({forget:session});setStatus('');render();}
 const dialogOwnsFocus=()=>dialog.open&&dialog.contains(document.activeElement);
 function authGuidance(restoreDialogFocus){
  setStatus('로그인 후 이용할 수 있어요.');
  // The prior private row is gone. Keep keyboard recovery in the visible panel
  // without targeting an action or stealing focus from outside the dialog.
  if(restoreDialogFocus&&active&&!suspended&&document.visibilityState!=='hidden'){
   const guidance=inboxActive?pageStatus:status;
   guidance.tabIndex=-1;guidance.focus({preventScroll:true});
  }
 }
 client.onAuthLoss=()=>{const restore=dialogOwnsFocus();clearRefreshIndicators();clearReceipt();alreadyOffered.clear();foregroundLoad=null;loadVersion++;stopTimers();dismiss({forget:true});lastPending=null;render();authGuidance(restore);dispatchEvent(new Event('pangyo-auth-required'));};
 addEventListener('pangyo-cafe-viewer-change',()=>{clear({session:true});setStatus('로그인 계정이 바뀌었어요. 새로고침 후 다시 선택해 주세요.');});
 for(const event of ['pangyo-auth-changed','pangyo-account-changed'])addEventListener(event,()=>{clear({session:true});setStatus('로그인 상태가 바뀌었어요. 새로고침해 주세요.');});
 addEventListener('pangyo-auth-required',()=>{if(!client.authRequired){const restore=dialogOwnsFocus();clear({session:true,auth:true});authGuidance(restore);}});
 addEventListener('pangyo-checkin-profile-change',()=>{if(active){clear();load();schedule();}});
 addEventListener('pagehide',()=>{suspended=true;clear({session:true});});
 // The first pageshow is not a return from pagehide. A deep-linked café
 // may already be waiting for its first authorized read at that point.
 addEventListener('pageshow',event=>{if(!suspended&&!event?.persisted)return;suspended=false;clear({session:true});if(active)load();schedule();});
 document.addEventListener('visibilitychange',()=>{clear({session:true});if(document.visibilityState==='visible'&&active)load();schedule();});
 return {page,section,client,updatePublicCafeNames,showCafe(cafe,{showInboxShortcut=true}={}){clear();inboxLink.hidden=!showInboxShortcut;checkinConsentSource=undefined;replaceCheckinAction();selected=cafe;active=true;inboxActive=false;section.hidden=false;page.hidden=true;render();load();schedule();},showInbox(){clear();selected=null;active=true;inboxActive=true;section.hidden=true;page.hidden=false;render();const reading=load();schedule();return reading;},hide(){active=false;inboxActive=false;section.hidden=true;page.hidden=true;clear();},refresh:load};
}
