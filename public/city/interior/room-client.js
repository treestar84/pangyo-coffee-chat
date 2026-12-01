import { initCafeProfile } from '../cafe-profile.js';
import { initRoomNpcs } from './room-npcs.js';
import { getRegionalCafeConcept, getRegionalStudyConcept } from './regional-cafe-concepts.js';
import {initRoomPhone} from './room-phone.js';
import { RoomConnection } from './room-network.js';
import { AVATAR_PRESETS, AVATAR_OUTFIT_COLORS, getAvatarPreset } from './avatar-presets.js';
import { DEFAULT_AVATAR, normalizeLocalAvatar, readAvatarSetting, saveAvatarSetting } from './avatar-selection.js';
import { readNicknameSetting, saveNicknameSetting, randomNickname, normalizeNickname } from './room-profile.js';
import { RegionAutoJoin } from './room-autojoin.js';
import { ConfirmedSpeechBubbles, shouldSendOnEnter, shouldFocusComposer } from './room-chat.js';
import { getZoneSeats, getCafePortals, getPortalByCafe, boundsForZone, nearestWalkable, ENTRY, PLAZA_ENTRY } from './world.js';
import { REGIONS, DEFAULT_REGION_ID, STUDY_ZONE_ID, regionForCafe, getRegion, cafesForRegion } from './regions.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const COLORS={mint:['세이지','#8ba892'],cream:['오트','#ddcbaa'],coral:['클레이','#c88770'],sky:['하늘','#8caebd'],violet:['라일락','#a79bbb'],charcoal:['차콜','#5e6c63']};
const HAIR={short:'숏 헤어',bob:'단발',curly:'컬리'}, ACCESSORIES={none:'없음',cap:'캡',beanie:'비니',headphones:'헤드폰'};
let avatar;try{avatar=readAvatarSetting(localStorage);}catch{avatar={...DEFAULT_AVATAR};}
let nickname;try{nickname=readNicknameSetting(localStorage);}catch{nickname=randomNickname();}
let nicknameUpdatePending=false;
let roomPhone=null,entrySurfaceRevision=0;
let community=null,communityLoad=null,memoOpening=false,memoOpenEpoch=0;
let legacyAvatar=avatar.preset?{...DEFAULT_AVATAR}:{...avatar},avatarSelectionRevision=0,avatarUpdatePending=false;
let destinationCafe=null,arcadeFilter=-1,legacySelectedCafeId='',legacyDeleteBusy=false,legacyDeleteEpoch=0;
let selectedRegion=null,currentZone='plaza',catalogPage=0,portalPage=0,zoneBusy=false,zoneRequest=0,walkRequest=0;
const PAGE_SIZE=24;
const speech=new ConfirmedSpeechBubbles(),drafts=new Map(),draftUncertain=new Set();
let composing=false,compositionEnterHeld=false,gestureOpen=false,fallbackEmoteTimer=null;
function renderSpeech(){scene?.setSpeechBubbles?.(speech.current());}
function clearSpeech(){speech.reset();scene?.setSpeechBubbles?.([]);}
function updateComposer(state){
 const input=$('#chatInput'),live=state==='live',hasSession=!!network.sessionId,pending=!!network.pendingMessage;
 const n=[...input.value.trim().normalize('NFC')].length;
 input.disabled=!live;input.readOnly=sendBusy||pending;input.setAttribute('aria-busy',String(sendBusy));
 $('#sendChat').disabled=!live||sendBusy||pending||!input.value.trim()||n>280;
 $('#chatForm').hidden=!hasSession;$('#chatGuest').hidden=hasSession;
 $('#chatCount').textContent=n+' / 280';$('#chatCount').hidden=n<240;input.setAttribute('aria-invalid',String(n>280));
 if(pending&&!sendBusy&&!$('#chatFeedback button')){$('#chatFeedback').textContent='입력한 글은 보관 중이에요. 앞선 전송 결과를 직접 확인해 주세요.';const retry=document.createElement('button');retry.type='button';retry.className='text-button';retry.textContent='전송 결과 확인';retry.onclick=sendChat;$('#chatFeedback').append(retry);}
 $('#composerHint').textContent=sendBusy?'전달 확인 중…':pending?'앞선 전송 확인 필요':live?'Enter 전송 · Shift+Enter 줄바꿈':hasSession?'연결을 확인 중이에요':autoJoin.suppressed?'참여 종료 · 다시 참여는 직접 선택':state==='guest'?'로그인한 뒤 직접 참여':'참여한 뒤 인사를 보낼 수 있어요';
 const join=$('#composerJoin'),guest=state==='guest',joinPending=!guest&&!!(network.joinRequest||network.outstandingJoin);
 const sharing='내 닉네임·아바타·가상 이동이 이 지역에 보여요.';
 join.disabled=$('#joinButton').disabled;
 join.textContent=guest?'로그인':joinPending?'입장 결과 확인':autoJoin.suppressed||state==='expired'?'다시 참여':'나도 여기 있기';
 $('#chatGuest span').textContent=guest?'로그인한 뒤 직접 참여할 수 있어요 · '+sharing:joinPending?'이전 입장 결과를 먼저 확인해요.':'참여하면 '+sharing;
 input.placeholder=live?'지금 여기, 가볍게 한마디':'연결되면 이어서 입력할 수 있어요';
 document.body.classList.toggle('room-participating',hasSession);
 $('#mobileChatLabel').textContent=hasSession?'말 걸기':'대화 참여';$('#mobileChatToggle .mobile-chat-note').textContent=live?'같은 지역에 보내기':hasSession?'연결 상태 확인':'혼자 둘러보는 중';
}
function rememberDraft(){if(selectedRegion){drafts.set(selectedRegion.id,$('#chatInput').value);if(network.pendingMessage)draftUncertain.add(selectedRegion.id);}}
function stopFallbackEmote(){clearTimeout(fallbackEmoteTimer);fallbackEmoteTimer=null;$('#fallbackAvatar').dataset.action='idle';}
function resizeComposer(){const input=$('#chatInput');input.style.height='auto';input.style.height=Math.min(90,Math.max(44,input.scrollHeight))+'px';}

let acceptedPose={...PLAZA_ENTRY,zoneId:'plaza',zoneEpoch:0,rotation:0,action:'idle'};
let followingLatest=true,historyTop=0,historyAnchor=null;
let cafes=[],selectedCafe=null,scene=null,localPose={...PLAZA_ENTRY,zoneId:'plaza',zoneEpoch:0,rotation:0,action:'idle'},snapshot=null,chatOpen=false,unread=0,toastTimer,selectionGeneration=0,authKnown=false,sceneFailed=false,selectedMessage=null,moderationBusy=false,moderationEpoch=0,sendBusy=false,lastMessages=[],lastMessageKey='',lastParticipantsKey='',firstSnapshot=true,audioContext=null,audioNodes=[],audioWanted=false,soundTimer=null,dialogTriggers=new Map();
const npcUI=initRoomNpcs({document,getScene:()=>scene});
const network=new RoomConnection({onState:renderConnection,onSnapshot:receiveSnapshot,onClear:clearShared,onError:e=>{if(e.code==='seat_occupied'||e.code==='invalid_seat'){let safePose=network.acceptedPose||acceptedPose;if(safePose.action==='sit'&&!getZoneSeats(safePose.zoneId||currentZone).some(s=>Math.hypot(s.x-safePose.x,s.z-safePose.z)<.08)){safePose={...safePose,...nearestWalkable(safePose,undefined,safePose.zoneId||currentZone),action:'idle'};}localPose={...safePose};updateFallbackPose();scene?.revertPose?.(safePose);network.update(safePose,avatar,nickname);}if(e.status!==401&&e.status!==403&&e.code!=='session_expired')toast(e.message);}});
const autoJoin=new RegionAutoJoin({frame:callback=>requestAnimationFrame(callback),cancelFrame:ticket=>cancelAnimationFrame(ticket),canJoin:({deliberate=false}={})=>{
 const notice=$('#participationNotice'),rect=notice.getBoundingClientRect();
 return !!selectedRegion&&authKnown&&!document.hidden&&navigator.onLine&&!network.paused&&!network.sessionId&&!network.joining&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening')&&(!!scene&&!sceneFailed&&!sceneStarting||!$('#fallbackRoom').hidden)&&(!network.outstandingJoin||deliberate)&&rect.width>0&&rect.height>0&&rect.top>=0&&rect.bottom<=innerHeight&&rect.left>=0&&rect.right<=innerWidth&&getComputedStyle(notice).visibility!=='hidden';
},join:()=>joinRegion(),onError:()=>{}});
function icon(id){const node=document.createElementNS('http://www.w3.org/2000/svg','svg');node.setAttribute('aria-hidden','true');const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#i-'+id);node.append(use);return node;}
function toast(message){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,4500);}
function canonicalPath(){return '/city/interior/'+(currentZone===STUDY_ZONE_ID&&selectedRegion?'?region='+encodeURIComponent(selectedRegion.id)+'&zone='+STUDY_ZONE_ID:(selectedCafe||destinationCafe)?'?cafe='+encodeURIComponent((selectedCafe||destinationCafe).key):selectedRegion?'?region='+encodeURIComponent(selectedRegion.id):'');}
function updateSignIn(){
 const path=canonicalPath(),returnTo=path+(path.includes('?')?'&':'?')+'entry=signin';
 $('#signInLink').href='/signin-with-chatgpt?return_to='+encodeURIComponent(returnTo);
}
function showDialog(id,{returnFocus}={}){if(typeof npcUI!=='undefined')npcUI.clear();if(typeof npcUI!=='undefined')npcUI.refresh();stopMobileMovement();setMobileTools(false);setGestureTray(false);const d=$('#'+id);if(!d||d.open)return;entrySurfaceRevision++;const trigger=returnFocus??(document.activeElement?.closest?.('#moreToolsDialog')?$('#moreToolsButton'):document.activeElement);for(const open of $$('dialog[open]'))open.close();dialogTriggers.set(d,trigger);scene?.pause?.();scene?.setJoystick?.({x:0,z:0});d.showModal();}
function closeDialog(d,{returnFocus}={}){if(returnFocus)dialogTriggers.set(d,returnFocus);d.close();}
// Guests have no roster to show before signing in. Open the existing privacy
// and sign-in gate directly; an authenticated visitor still opens People.
function peopleDialogTarget(state){
 return state==='guest'&&!network.sessionId&&!peopleEntryBlocked(state)?'joinDialog':'peopleDialog';
}
$$('[data-open]').forEach(b=>b.addEventListener('click',()=>showDialog(b.id==='peopleButton'?peopleDialogTarget(network.state):b.dataset.open)));
$$('[data-close]').forEach(b=>b.addEventListener('click',()=>closeDialog(b.closest('dialog'))));
$$('dialog').forEach(d=>{d.addEventListener('close',()=>{if(d.id==='moreToolsDialog')$('#mapReturnFeedback').textContent='';if(d.id==='legacyDialog')cancelLegacyDeletion();if(d.id==='moderationDialog'){moderationEpoch++;selectedMessage=null;$('#moderationPreview').textContent='';$('#moderationFeedback').textContent='';}if(!document.hidden&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening')&&!zoneBusy&&!network.pendingTransition)scene?.resume?.();if($('dialog[open]'))return;const trigger=dialogTriggers.get(d);if(trigger?.isConnected&&trigger.getClientRects().length)trigger.focus({preventScroll:true});else (chatOpen?$('#closeChat'):$('#roomToolbar button')).focus({preventScroll:true});autoJoin.observe(network.state);});d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();});});
$('#moreToolsDialog').addEventListener('click',event=>{if(event.target.closest?.('#recenterButton,#photoButton,#roomMemoButton'))$('#moreToolsDialog').close();},true);
// Links retain native keyboard/new-tab behavior. Region switches reuse this renderer.
function ordinaryNavigation(event){return event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey;}
function resetNavigationUI(){
 if(typeof npcUI!=='undefined')npcUI.clear();
 globalThis.dispatchEvent?.(new Event('plaza-memo-cancel'));
 selectionGeneration++;zoneRequest++;walkRequest++;zoneBusy=false;sendBusy=false;
 cancelLegacyDeletion();stopFallbackEmote();setGestureTray(false);scene?.cancelZoneChange?.();scene?.cancelMovement?.();
 $('#retryTransition').hidden=true;$('#zoneStatus').textContent='';
 for(const dialog of $$('dialog[open]'))dialog.close();
 if(!document.hidden&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening'))scene?.resume?.();
}
function leaveForPhoneDestination(onBlocked=toast){
 if(sendBusy||network.pendingMessage){onBlocked('광장 인사의 전송 결과를 먼저 확인해 주세요. 확인 전에는 화면을 떠나지 않아요.');return false;}
 const hasOtherDraft=[...drafts].some(([regionId,text])=>regionId!==selectedRegion?.id&&text.trim());
 if(($('#chatInput').value.trim()||hasOtherDraft)&&!window.confirm('다른 지역에 남겨 둔 내용을 포함해 작성 중인 광장 인사는 새 화면에 가져가지 않아요. 이 초안들을 버리고 이동할까요?'))return false;
 leaveForMap();return true;
}
function leaveForMap(){
 rememberDraft();autoJoin.leave();resetNavigationUI();network.leave();network.suspend('paused');
 drafts.clear();draftUncertain.clear();$('#chatInput').value='';stopSound();scene?.pause?.();
}
$('#backToCity').href='/city/';
$('#backToCity').addEventListener('click',event=>{
 if(!ordinaryNavigation(event))return;
 const feedback=$('#mapReturnFeedback');feedback.textContent='';
 if(!leaveForPhoneDestination(message=>{feedback.textContent=message;}))event.preventDefault();
});
$$('.world-switch a').forEach(link=>link.addEventListener('click',event=>{
 if(!ordinaryNavigation(event))return;
 if(link.dataset.world==='map'){if(!leaveForPhoneDestination())event.preventDefault();return;}
 event.preventDefault();const region=getRegion(link.dataset.world);if(!region)return;
 if(region.id===selectedRegion?.id)return;
 resetNavigationUI();chooseRegion(region,{historyMode:'push'});
}));
function syncWorldSwitch(){for(const link of $$('.world-switch a')){if(link.dataset.world===selectedRegion?.id)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}}

function roomPresence(state){
 const hasSession=!!network.sessionId;
 // A live transport label can precede a current presence snapshot.
 const confirmedRoster=!!(state==='live'&&hasSession&&selectedRegion?.id&&!network.paused&&!document.hidden&&navigator.onLine&&
    network.cafeId===selectedRegion?.id&&snapshot?.cafeId===selectedRegion?.id&&snapshot.sessionId===network.sessionId&&
    snapshot.self?.id===network.sessionId&&snapshot.self.own===true&&Array.isArray(snapshot.participants)&&
    network.selfExpiresAt>network.serverNow()&&snapshot.participants.some(p=>p.own&&p.id===network.sessionId));
 const occupancy=confirmedRoster&&Number.isSafeInteger(snapshot?.occupancy)&&snapshot.occupancy>0?snapshot.occupancy:null;
 return {state,regionLabel:selectedRegion?.label||'',confirmedRoster,occupancy,hasSession,hasPendingJoin:!!(network.joinRequest||network.outstandingJoin),checkingPreviousJoin:!!network.detachedEntryCheck};
}

function updateParticipationNotice(confirmed){
 const notice=$('#participationNotice');
 if(notice.hidden===confirmed)return;
 if(confirmed&&!document.hidden&&notice.contains(document.activeElement))$('#peopleButton').focus({preventScroll:true});
 notice.hidden=confirmed;
}
function renderConnection(state){
 const lostAuth=state==='guest'&&authKnown;
 if(lostAuth)globalThis.dispatchEvent?.(new Event('pangyo-auth-required'));
 if(state==='guest'){const hadDraft=$('#chatInput').value||[...drafts.values()].some(Boolean);drafts.clear();draftUncertain.clear();$('#chatInput').value='';clearSpeech();if(hadDraft)$('#chatFeedback').textContent='로그인이 해제되어 이전 입력을 지웠어요. 다시 로그인해 주세요.';}
 const live=state==='live',hasSession=!!network.sessionId;
 authKnown=state==='ready'||live||hasSession?true:state==='guest'?false:authKnown;
 const entryBlocked=network.joining||!!network.detachedEntryCheck||network.paused||document.hidden||!navigator.onLine||['checking','connecting','offline','paused'].includes(state);
 const presence=roomPresence(state),{confirmedRoster,occupancy}=presence;
 const labels={preview:autoJoin.suppressed?'참여 종료':'둘러보기',checking:'광장 확인 중',ready:'둘러보기',guest:'로그인 필요',connecting:'입장하는 중',live:'나 여기 있어요',reconnecting:'재연결 중',offline:'오프라인',paused:'연결 일시중지',expired:'입장 만료',error:'연결 확인 필요'};
 const statusLabel=live&&!confirmedRoster?'참여 확인 중':labels[state]||'둘러보기';
 const connectionLabel=$('#connectionLabel');
 if(connectionLabel.textContent!==statusLabel)connectionLabel.textContent=statusLabel;
 $('#statusDot').dataset.state=confirmedRoster?'live':live||state==='connecting'||state==='reconnecting'?'connecting':state==='offline'||state==='error'?'offline':'preview';
 const peopleCount=$('#peopleCount');peopleCount.textContent=occupancy===null?'—':String(occupancy);peopleCount.hidden=occupancy===null;const peopleButton=$('#peopleButton');
 peopleButton.ariaLabel='사람 보기 · '+statusLabel+(occupancy===null?'':', 참여자 '+occupancy+'명');
 const peopleTarget=peopleDialogTarget(state);
 if(peopleButton.getAttribute('aria-controls')!==peopleTarget)peopleButton.setAttribute('aria-controls',peopleTarget);
 $('#joinButton').disabled=!selectedRegion||entryBlocked;
 $('#leaveButton').hidden=!hasSession;$('#confirmJoin').hidden=state==='guest';$('#signInLink').hidden=state!=='guest';$('#confirmJoin').disabled=!selectedRegion||entryBlocked;$('#confirmJoin').textContent=network.joinRequest||network.outstandingJoin?'입장 결과 확인':autoJoin.suppressed||state==='expired'?'다시 참여':'나도 여기 있기';
 $('#eraseMyChat').disabled=!selectedRegion||!authKnown||network.paused||!navigator.onLine||state==='connecting'||state==='checking';$('#manageLegacyChat').disabled=!authKnown||network.paused||!navigator.onLine||state==='checking'||state==='connecting';
 updateParticipationNotice(confirmedRoster);
 const retry=$('#participationRetry');retry.hidden=hasSession||(!autoJoin.suppressed&&!autoJoin.blocked&&!['guest','ready','error','expired'].includes(state)&&!network.joinRequest&&!(autoJoin.attempted&&$('#participationStatus').textContent));retry.disabled=entryBlocked;retry.textContent=state==='guest'?'로그인':network.joinRequest||network.outstandingJoin?'입장 결과 확인':autoJoin.suppressed||state==='expired'?'다시 참여':'나도 여기 있기';
 if(live)$('#participationStatus').textContent='';else if(autoJoin.suppressed)$('#participationStatus').textContent='참여를 끝냈어요.';
 if(network.pendingTransition){$('#retryTransition').hidden=false;$('#retryTransition').disabled=network.paused||network.transitioning||state!=='live';$('#zoneStatus').textContent='이동 결과 확인이 필요해요.';}
 renderLegacyControls();updateComposer(state);renderAvatarSharing();renderPeopleEntry(state,presence);
 roomPhone?.updatePresence(presence);
 const peopleStatus=$('#peopleStatus');
 let peopleNote='참여자 수를 확인하고 있어요.';
 // The toolbar retains the authoritative regional number. The dialog talks
 // only about other people already present in the rendered, filtered roster.
 if(confirmedRoster){
  const visibleHere=snapshot.participants.filter(p=>!p.own&&p.id!==network.sessionId&&(p.pose?.zoneId||'plaza')===currentZone).length;
  peopleNote=visibleHere?'이 공간에 보이는 다른 참여자 '+visibleHere+'명':'이 공간에 보이는 다른 참여자가 없어요.';
 }
 if(!live)peopleNote=hasSession?'연결을 확인 중이에요.':autoJoin.suppressed?'참여를 끝냈어요. 다시 참여하기 전까지 혼자 둘러봐요.':state==='guest'?'로그인한 뒤 직접 참여할 수 있어요.':'참여 상태가 확인되면 함께 있는 사람이 보여요.';
 if(peopleStatus.textContent!==peopleNote)peopleStatus.textContent=peopleNote;
 if(state==='guest'||state==='expired')$('#joinFeedback').textContent=state==='guest'?'로그인만으로는 참여가 표시되지 않아요.':'입장이 만료됐어요. 다시 참여할 수 있어요.';
 updateSignIn();autoJoin.observe(state);
}
// A delayed server snapshot must not visually undo a newer local selection.
function flattened(p){
 let appearance=p.avatar,name=p.label;
 if(p.own||p.id===network.sessionId){
  if(nicknameUpdatePending)name=nickname;else if(network.acceptedNickname&&network.acceptedSeq>(p.seq??-1))name=network.acceptedNickname;
  if(avatarUpdatePending)appearance=avatar;
  else if(network.acceptedAvatar&&network.acceptedSeq>(p.seq??-1))appearance=network.acceptedAvatar;
 }
 return {...p,...p.pose,name,avatar:appearance};
}
function clearShared(){stopFallbackEmote();clearSpeech();setGestureTray(false);snapshot=null;lastMessages=[];lastMessageKey='';lastParticipantsKey='';firstSnapshot=true;unread=0;followingLatest=true;historyTop=0;historyAnchor=null;updateHistoryControls();$('#unreadBadge').hidden=true;$('#mobileUnreadBadge').hidden=true;$('#peopleCount').textContent='—';$('#peopleCount').hidden=true;renderPeople([]);renderMessages([]);scene?.setParticipants?.([]);localPose={...(currentZone==='plaza'?PLAZA_ENTRY:ENTRY),zoneId:currentZone,zoneEpoch:0,rotation:0,action:'idle'};scene?.setSelf?.({id:'local-preview',name:nickname,...localPose,avatar,teleport:true});rememberDraft();$('#moderationPreview').textContent='';$('#moderationFeedback').textContent='';$('#eraseFeedback').textContent='';$('#chatFeedback').replaceChildren();if(draftUncertain.has(selectedRegion?.id))$('#chatFeedback').textContent='이전 메시지의 전송 결과가 불확실해요. 대화 내역을 확인한 뒤 같은 내용을 다시 보내 주세요.';selectedMessage=null;if($('#moderationDialog').open)$('#moderationDialog').close();if($('#eraseDialog').open)$('#eraseDialog').close();}
function receiveSnapshot(data){
 if(data.cafeId!==selectedRegion?.id||data.sessionId!==network.sessionId)return;
 snapshot=data;acceptedPose={...data.self.pose};
 const zoneChanged=currentZone!==data.self.pose.zoneId;
 if(zoneChanged||firstSnapshot){currentZone=data.self.pose.zoneId||'plaza';selectedCafe=cafes.find(c=>c.key===currentZone)||null;localPose={...data.self.pose};scene?.setZone?.(currentZone,{pose:localPose});scene?.setSelf?.({...flattened(data.self),teleport:true});updateLocation();}
 const here=data.participants.filter(p=>(p.pose?.zoneId||'plaza')===currentZone);
 speech.update({scope:data.cafeId+':'+data.sessionId,zone:currentZone,participants:data.participants,self:data.self,messages:data.messages,serverTime:data.serverTime});
 scene?.setParticipants?.(here.filter(p=>!p.own).map(flattened));renderSpeech();
 const participantKey=JSON.stringify(data.participants.map(p=>[p.id,p.label,p.avatar,p.own,p.pose?.zoneId,p.pose?.action]));
 if(participantKey!==lastParticipantsKey||zoneChanged){lastParticipantsKey=participantKey;renderPeople(data.participants);}
 const messageKey=JSON.stringify(data.messages.map(m=>[m.id,m.text]));if(lastMessageKey!==messageKey){const oldIds=new Set(lastMessages.map(m=>m.id));if(!firstSnapshot&&(!chatOpen||!followingLatest))unread+=data.messages.filter(m=>!m.own&&!oldIds.has(m.id)).length;lastMessageKey=messageKey;lastMessages=data.messages;renderMessages(data.messages);}
 firstSnapshot=false;updateHistoryControls();renderConnection(network.state);
 if(!network.pendingTransition&&!network.transitioning&&!zoneBusy){const retry=$('#retryTransition'),restoreFocus=document.activeElement===retry;retry.hidden=true;$('#zoneStatus').textContent='';if(!document.hidden&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening')){scene?.resume?.();if(restoreFocus)(currentZone==='plaza'?$('#studyButton'):$('#returnPlaza')).focus({preventScroll:true});}}
}
function avatarMini(a){const span=document.createElement('span');span.className='avatar-mini';updateAvatarMini(span,a);span.ariaHidden='true';return span;}
function updateAvatarMini(span,a){
 const preset=getAvatarPreset(a?.preset);span.dataset.preset=preset?.id||'';
 span.style.setProperty('--avatar',preset?.color||COLORS[a?.color]?.[1]||COLORS.mint[1]);
 span.style.setProperty('--avatar-image',preset?'url("'+preset.thumbnail+'")':'none');
 span.dataset.hair=a?.hair||'short';span.dataset.accessory=a?.accessory||'none';
}
function zoneLabel(zoneId){return zoneId==='plaza'?'광장 · 오픈 카페':zoneId===STUDY_ZONE_ID?getRegionalStudyConcept(selectedRegion?.id).name+' · '+getRegionalStudyConcept(selectedRegion?.id).subtitle:'이전 스터디 실내 · '+(cafes.find(c=>c.key===zoneId)?.name||'이전 카페');}
function renderPeopleEntry(state,{confirmedRoster}=roomPresence(state)){
 const actions=$$('#peopleList [data-person-action="greet"],#peopleList [data-person-action="move"],#peopleList [data-person-action="block"]');
 const inactive=!confirmedRoster,list=$('#peopleList'),focus=document.activeElement;
 // A restored transport is not authority to show rows from an old snapshot.
 // Preserve row identity, but remove the stale list from view and tab order.
 if(inactive&&!document.hidden&&focus&&!focus.disabled&&(actions.includes(focus)||list?.contains(focus))&&$('#peopleDialog').open)
  $('#peopleDialog [data-close]').focus({preventScroll:true});
 if(list){
  if(list.hidden!==inactive)list.hidden=inactive;
  if(list.inert!==inactive)list.inert=inactive;
 }
 const label=inactive?'연결이 돌아오면 다시 이용할 수 있어요.':'';
 for(const action of actions){
  if(action.disabled!==inactive)action.disabled=inactive;
  if(action.title!==label)action.title=label;
 }
 const button=$('#peopleJoin'),hint=$('#peopleEntryHint'),hasSession=!!network.sessionId;
 button.hidden=state==='live'||hasSession;
 const pending=!!(network.joinRequest||network.outstandingJoin);
 button.disabled=peopleEntryBlocked(state);
 const actionText=state==='guest'?'로그인하고 나도 참여':pending?'입장 결과 확인':'나도 여기 있기';
 if(button.textContent!==actionText)button.textContent=actionText;
 // A filtered participant list is not a count of everyone in the region.
 const roster=snapshot?.participants,solo=confirmedSoloRoster(state);
 const greeting=$('#peopleSoloGreeting'),showGreeting=solo&&canOpenSoloDraft();
 if(!showGreeting&&!greeting.hidden&&document.activeElement===greeting)$('#peopleDialog [data-close]').focus({preventScroll:true});
 if(greeting.hidden===showGreeting)greeting.hidden=!showGreeting;
 if(greeting.disabled===showGreeting)greeting.disabled=!showGreeting;
 const liveHint=!confirmedRoster?'함께 있는 사람을 확인하고 있어요.':roster?.some(p=>!p.own)?'광장 인사는 초안만 열어요. 직접 보내야 이 지역 모두에게 보여요. 개인 커피 제안은 제안함에서 확인해요.'
  :!roster?.some(p=>p.own)?'함께 있는 사람을 확인하고 있어요.'
  :solo?'지금은 나만 참여 중이에요. 내 존재는 표시되고 있어요.'
  :'지금 목록에는 나만 보여요. 광장 인사는 직접 보내야 공유돼요.';
 const guidance=state==='live'?liveHint
  :hasSession?'다시 연결되면 참여자 목록이 돌아와요.':pending&&state!=='guest'?'이전 입장 결과를 확인해요.':'참여하면 닉네임·아바타·가상 이동이 이 지역에 보여요. 인사는 직접 보내야 공유돼요.';
 // People status reports live changes. Keep this supplementary help static when its meaning is unchanged.
 if(hint.textContent!==guidance)hint.textContent=guidance;
 const inbox=$('#peopleProposalInbox');
 if(inbox){
  const show=canOpenPeopleProposalInbox(state);
  if(!show&&!document.hidden&&!inbox.hidden&&document.activeElement===inbox&&$('#peopleDialog').open)$('#peopleDialog [data-close]').focus({preventScroll:true});
  inbox.hidden=!show;
  if(!show){const status=$('#peopleProposalStatus');status.textContent='';status.hidden=true;}
 }
}
// Same guarded map hand-off as the phone inbox. It does not create, send,
// select a person, or retry any public or private message.
function canOpenPeopleProposalInbox(state=network.state){
 const region=selectedRegion?.id;
 return state==='live'&&!!network.sessionId&&!!region&&network.cafeId===region&&
  !network.paused&&!document.hidden&&navigator.onLine&&network.selfExpiresAt>network.serverNow();
}
function openPeopleProposalInbox(){
 const dialog=$('#peopleDialog'),button=$('#peopleProposalInbox'),status=$('#peopleProposalStatus');
 if(!dialog.open||!button.isConnected||button.hidden||button.disabled||!canOpenPeopleProposalInbox())return false;
 status.textContent='';status.hidden=true;
 if(!leaveForPhoneDestination(message=>{status.hidden=false;status.textContent=message;}))return false;
 location.assign('/city/?phone=proposals');return true;
}
function confirmedSoloRoster(state){
 const session=network.sessionId,region=selectedRegion?.id,people=snapshot?.participants;
 return state==='live'&&!!session&&!!region&&network.cafeId===region&&snapshot?.cafeId===region&&snapshot.sessionId===session&&
  snapshot.self?.id===session&&snapshot.self.own===true&&snapshot.occupancy===1&&people?.length===1&&people[0]?.id===session&&people[0].own===true&&
  !network.paused&&!document.hidden&&navigator.onLine&&network.selfExpiresAt>network.serverNow();
}
function canOpenSoloDraft(){
 const input=$('#chatInput');
 return !network.joinRequest&&!network.outstandingJoin&&!network.pendingMessage&&!sendBusy&&!input.disabled&&!input.readOnly;
}
function peopleEntryBlocked(state){
 return !!(network.joining||network.detachedEntryCheck||network.paused||document.hidden||!selectedRegion||!navigator.onLine||['checking','connecting','offline','paused'].includes(state));
}
function participateFromPeople(){
 if($('#peopleJoin').disabled||network.sessionId||peopleEntryBlocked(network.state))return false;
 $('#peopleDialog').close();
 requestParticipation({showJoinedPeople:true});
 return true;
}
function canBeginPeopleEntry(){return !!network.sessionId||!peopleEntryBlocked(network.state);}
function beginPeopleEntry(){
 if(!canBeginPeopleEntry())return false;
 if(network.sessionId){showDialog('peopleDialog');return true;}
 requestParticipation({showJoinedPeople:true});return true;
}
function beginRegionalGreeting(){
 if(network.state!=='live'&&!network.sessionId){if(network.state==='guest')$('#joinButton').click();else if(!peopleEntryBlocked(network.state))showDialog('joinDialog');return false;}
 if(mobileLayout.matches)setMobileComposer(true);setGestureTray(false);
 if(network.pendingMessage){
  // The existing result notice is a safe landing spot; never focus its retry
  // button, which could retry if the original key repeats.
  const feedback=$('#chatFeedback');if(feedback.textContent.trim())feedback.focus({preventScroll:true});
  return false;
 }
 if(network.state!=='live'){
  $('#chatFeedback').textContent='연결을 확인 중이에요. 작성 중인 광장 인사는 그대로 두고, 연결이 돌아오면 이어서 보낼 수 있어요.'+(draftUncertain.has(selectedRegion?.id)?' 이전 메시지의 전송 결과가 불확실해요. 다시 보내기 전에 대화 내역을 확인해 주세요.':'');
  return false;
 }
 const input=$('#chatInput');if(input.disabled||input.readOnly)return false;
 return focusRegionalGreetingDraft(input);
}
function focusRegionalGreetingDraft(input){
 $('#chatFeedback').textContent='같은 지역 모두에게 보내는 인사예요. 개인 메시지는 아니에요.'+(draftUncertain.has(selectedRegion?.id)?' 이전 메시지의 전송 결과가 불확실해요. 다시 보내기 전에 대화 내역을 확인해 주세요.':'');
 input.focus({preventScroll:true});return true;
}
function beginSoloGreeting(){
 const dialog=$('#peopleDialog');
 if(!dialog.open||$('#peopleSoloGreeting').disabled||!confirmedSoloRoster(network.state)||!canOpenSoloDraft())return false;
 const input=$('#chatInput');
 closeDialog(dialog,{returnFocus:input});
 if(mobileLayout.matches)setMobileComposer(true);setGestureTray(false);
 return focusRegionalGreetingDraft(input);
}
function greetPerson(person){
 const session=network.sessionId,region=selectedRegion?.id;
 // The row is a UI hint; the current regional roster is the authority.
 if(network.state!=='live'||!session||!region||network.cafeId!==region||
    snapshot?.cafeId!==region||snapshot.sessionId!==session||snapshot.self?.id!==session||snapshot.self.own!==true||!Array.isArray(snapshot.participants)||
    !person?.id||person.own||person.id===session||sendBusy||network.paused||document.hidden||!navigator.onLine||
    !(network.selfExpiresAt>network.serverNow()))return false;
 const peer=snapshot.participants.find(p=>p.id===person.id&&!p.own);
 if(!peer)return false;
 if(network.pendingMessage){
  // Surface the previous result, without drafting for this person or retrying.
  const feedback=$('#chatFeedback');if(!feedback.textContent?.trim())return false;
  if(mobileLayout.matches)setMobileComposer(true);
  closeDialog($('#peopleDialog'),{returnFocus:feedback});
  feedback.focus({preventScroll:true});return false;
 }
 const input=$('#chatInput');if(input.disabled||input.readOnly)return false;
 // Do not replace any existing draft, even when it is spacing only.
 const hasDraft=input.value!=='';
 if(!hasDraft)input.value=String(peer.label||'').slice(0,40)+'님, 잠깐 커피 이야기 나눌까요?';
 if(mobileLayout.matches)setMobileComposer(true);
 closeDialog($('#peopleDialog'),{returnFocus:input});
 rememberDraft();resizeComposer();updateComposer(network.state);
 $('#chatFeedback').textContent=(hasDraft?'작성 중인 글을 그대로 열었어요. ':'인사 초안이에요. ')+'보내기를 누르면 같은 지역 모두에게 보여요. 개인 메시지는 아니에요.'+(draftUncertain.has(selectedRegion?.id)?' 이전 메시지의 전송 결과가 불확실해요. 다시 보내기 전에 대화 내역을 확인해 주세요.':'');
 input.focus({preventScroll:true});return true;
}
function createPersonRow(person){
 const row=document.createElement('div');row.className='person';row.dataset.personId=person.id;row.roomPerson=person;
 const avatar=avatarMini(person.avatar),text=document.createElement('div'),name=document.createElement('strong'),sub=document.createElement('small'),actions=document.createElement('div');
 actions.className='person-actions';text.append(name,sub);
 const greet=document.createElement('button');greet.className='person-action person-greet';greet.dataset.personAction='greet';greet.textContent='광장에 인사';greet.onclick=()=>{
  // Delayed activation must still come from the visible People dialog. A
  // retained DOM callback cannot close another panel or focus the composer.
  if(!$('#peopleDialog').open||!row.isConnected||row.parentElement!==$('#peopleList')||
     actions.hidden||greet.hidden||greet.disabled)return false;
  return greetPerson(row.roomPerson);
 };
 const move=document.createElement('button'),block=document.createElement('button');move.className=block.className='person-action';move.dataset.personAction='move';block.dataset.personAction='block';move.textContent='함께 가기';block.textContent='숨기기';
 move.onclick=()=>moveWithPerson(row,move);
 block.onclick=()=>hideFromPeople(row,block);
 actions.append(greet,move,block);row.append(avatar,text,actions);row.personElements={avatar,name,sub,actions,greet,move,block};return row;
}
function hideFromPeople(row,button){
 const dialog=$('#peopleDialog'),shown=row.roomPerson,region=selectedRegion?.id,session=network.sessionId;
 // This path only opens the existing confirmation surface. An old row
 // cannot replace another dialog or supply a different region's person.
 if(!dialog.open||!row.isConnected||row.parentElement!==$('#peopleList')||
    row.personElements.actions.hidden||button.hidden||button.disabled||!shown?.id||shown.own||shown.id===session||
    !region||!session||network.state!=='live'||network.cafeId!==region||snapshot?.cafeId!==region||
    snapshot.sessionId!==session||snapshot.self?.id!==session||snapshot.self.own!==true||
    network.paused||document.hidden||!navigator.onLine||!(network.selfExpiresAt>network.serverNow()))return false;
 const peer=Array.isArray(snapshot.participants)&&snapshot.participants.find(p=>p.id===shown.id&&!p.own);
 if(!peer)return false;
 openModeration({presenceId:peer.id,label:peer.label,own:false},{returnFocus:$('#peopleButton')});return true;
}
function moveWithPerson(row,button){
 const dialog=$('#peopleDialog'),person=row.roomPerson,region=selectedRegion?.id,session=network.sessionId;
 // "Go together" is valid only for the person and destination actually
 // presented by this still-open live roster. Never fall through to a local
 // preview move or retry an old transition after a disconnected press.
 if(!dialog.open||!row.isConnected||row.parentElement!==$('#peopleList')||button.hidden||button.disabled||
    !person?.id||person.own||person.id===session||!region||!session||network.state!=='live'||
    network.cafeId!==region||snapshot?.cafeId!==region||snapshot.sessionId!==session||
    snapshot.self?.id!==session||snapshot.self.own!==true||!Array.isArray(snapshot.participants)||
    network.paused||network.joining||network.pendingTransition||zoneBusy||document.hidden||!navigator.onLine||
    !(network.selfExpiresAt>network.serverNow()))return false;
 const peer=snapshot.participants.find(p=>p.id===person.id&&!p.own);
 const shown=person.pose?.zoneId||'plaza',zoneId=peer?.pose?.zoneId||'plaza';
 if(!peer||shown!==zoneId||zoneId===currentZone||!['plaza',STUDY_ZONE_ID].includes(zoneId))return false;
 dialog.close();changeZone(zoneId);return true;
}
function renderPeople(people){
 const list=$('#peopleList'),focused=document.activeElement,focusedRow=focused?.closest?.('[data-person-id]'),focusWasHere=focusedRow?.parentElement===list,previousTop=list.scrollTop;
 const wanted=new Set(people.map(p=>p.id)),existing=new Map([...list.children].map(row=>[row.dataset.personId,row]));
 for(const [id,row] of existing)if(!wanted.has(id)){row.roomPerson=null;row.remove();existing.delete(id);}
 // Keep confirmation of my own presence visible, then put people already
 // in this space first; preserve server order within each group.
 const me=[],same=[],other=[];
 for(const p of people)(p.own?me:(p.pose?.zoneId||'plaza')===currentZone?same:other).push(p);
 let cursor=list.firstElementChild;
 for(const person of [...me,...same,...other]){
  const row=existing.get(person.id)||createPersonRow(person),parts=row.personElements,zoneId=person.pose?.zoneId||'plaza';row.roomPerson=person;
  updateAvatarMini(parts.avatar,person.avatar);parts.name.textContent=(person.own?flattened(person).name:person.label)+(person.own?' · 나':'');parts.sub.textContent=zoneLabel(zoneId)+(zoneId===currentZone?' · 같은 공간':' · 다른 공간');
  parts.actions.hidden=!!person.own;parts.greet.ariaLabel='광장에 인사 · 공개 초안 열기 ('+person.label+' 님)';parts.move.hidden=zoneId===currentZone||!['plaza',STUDY_ZONE_ID].includes(zoneId);parts.move.ariaLabel=person.label+' 님이 있는 '+zoneLabel(zoneId)+'로 이동';
  if(row!==cursor)list.insertBefore(row,cursor);cursor=row.nextElementSibling;
 }
 list.scrollTop=previousTop;
 if(focusWasHere&&$('#peopleDialog').open){
  const available=focused.isConnected&&!focused.hidden&&!focused.closest('.person-actions')?.hidden;
  if(!available)$('#peopleDialog [data-close]').focus({preventScroll:true});
  else if(document.activeElement!==focused)focused.focus({preventScroll:true});
 }
}
function createMessageRow(message){
 const article=document.createElement('article');article.className='chat-message'+(message.own?' own':'');article.dataset.messageId=message.id;article.roomMessage=message;
 article.append(avatarMini(snapshot?.participants.find(p=>p.id===message.presenceId)?.avatar));
 const body=document.createElement('div');body.className='message-body';const meta=document.createElement('div');meta.className='message-meta';
 const name=document.createElement('strong');name.textContent=message.label+(message.own?' · 나':'');const time=document.createElement('time');const date=new Date(message.createdAt);time.dateTime=date.toISOString();time.textContent=date.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});
 const more=document.createElement('button');more.className='message-actions';more.textContent='···';more.ariaLabel=message.own?'내 메시지 관리':'메시지 신고 또는 참여자 숨기기';more.addEventListener('click',()=>openModeration(article.roomMessage));
 meta.append(name,time,more);const text=document.createElement('p');text.className='message-text';text.textContent=message.text;body.append(meta,text);article.append(body);return article;
}
function renderMessages(messages){
 const list=$('#chatMessages'),nearBottom=followingLatest,previousTop=chatOpen?list.scrollTop:historyTop;
 const focusedRow=document.activeElement?.closest?.('[data-message-id]'),focusWasHere=focusedRow?.parentElement===list;
 const anchor=chatOpen?[...list.children].find(row=>row.dataset.messageId&&row.offsetTop+row.offsetHeight>previousTop):null,anchorId=anchor?.dataset.messageId||historyAnchor?.id,anchorOffset=anchor?anchor.offsetTop-previousTop:(historyAnchor?.offset||0);
 if(!messages.length){
  if(!list.querySelector('.chat-empty')){for(const row of list.children)row.roomMessage=null;list.replaceChildren();const empty=document.createElement('div');empty.className='chat-empty';const title=document.createElement('strong'),p=document.createElement('p');title.textContent='첫 인사는 가볍게.';empty.append(icon('chat'),title,p);list.append(empty);}
  list.querySelector('.chat-empty p').textContent=network.sessionId?'아직 대화가 없어요. 오늘의 안부를 건네보세요.':'광장에 참여하면 실내에서도 같은 지역 사람들과 이야기할 수 있어요.';
  if(focusWasHere&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening'))list.focus({preventScroll:true});return;
 }
 list.querySelector('.chat-empty')?.remove();
 const wanted=new Set(messages.map(m=>m.id)),existing=new Map([...list.children].filter(row=>row.dataset.messageId).map(row=>[row.dataset.messageId,row]));
 for(const [id,row] of existing)if(!wanted.has(id)){row.roomMessage=null;row.remove();existing.delete(id);}
 let cursor=list.firstElementChild;
 for(const message of messages){
  let row=existing.get(message.id);if(!row)row=createMessageRow(message);else{row.roomMessage=message;const text=row.querySelector('.message-text');if(text.textContent!==message.text)text.textContent=message.text;}
  if(row!==cursor)list.insertBefore(row,cursor);cursor=row.nextElementSibling;
 }
 if(chatOpen){if(nearBottom||firstSnapshot)list.scrollTop=list.scrollHeight;else{const keptAnchor=anchorId&&[...list.children].find(row=>row.dataset.messageId===anchorId);list.scrollTop=keptAnchor?keptAnchor.offsetTop-anchorOffset:previousTop;}rememberHistoryPosition();}
 if(focusWasHere&&!focusedRow.isConnected&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening'))list.focus({preventScroll:true});
}
function rememberHistoryPosition(){
 const list=$('#chatMessages');historyTop=list.scrollTop;
 const row=[...list.children].find(row=>row.dataset.messageId&&row.offsetTop+row.offsetHeight>historyTop);
 historyAnchor=row?{id:row.dataset.messageId,offset:row.offsetTop-historyTop}:null;
}
function updateHistoryControls(){
 for(const id of ['unreadBadge','mobileUnreadBadge']){const badge=$('#'+id);badge.hidden=!unread;badge.textContent=unread>99?'99+':String(unread);}
 const latest=$('#chatLatest');latest.hidden=followingLatest&&!unread;
 latest.textContent=unread?'새 대화 '+(unread>99?'99+':unread)+'개 · 최신 ↓':'최신 대화 ↓';
 const status=chatOpen&&unread?'새 대화 '+unread+'개':'';if($('#chatUnreadStatus').textContent!==status)$('#chatUnreadStatus').textContent=status;
 $('#chatMessages').setAttribute('aria-live',chatOpen&&followingLatest?'polite':'off');
}
function toggleChat(open=!chatOpen){
 if(chatOpen)rememberHistoryPosition();
 chatOpen=open;$('#chatPanel').hidden=!open;$('#chatToggle').setAttribute('aria-expanded',String(open));$('#mobileHistoryToggle').setAttribute('aria-expanded',String(open));document.body.classList.toggle('chat-open',open);
 if(open){if(mobileLayout.matches)setMobileComposer(true);setGestureTray(false);const list=$('#chatMessages');
  if(followingLatest){list.scrollTop=list.scrollHeight;unread=0;}else{const anchor=[...list.children].find(row=>row.dataset.messageId===historyAnchor?.id);list.scrollTop=anchor?anchor.offsetTop-historyAnchor.offset:historyTop;}
  $('#closeChat').focus({preventScroll:true});
 }else $('#chatToggle').focus({preventScroll:true});
 updateHistoryControls();scene?.resize?.();
}
$('#chatToggle').onclick=()=>toggleChat();$('#closeChat').onclick=()=>toggleChat(false);
$('#chatLatest').onclick=()=>{followingLatest=true;unread=0;$('#chatMessages').scrollTop=$('#chatMessages').scrollHeight;rememberHistoryPosition();$('#chatMessages').focus({preventScroll:true});updateHistoryControls();};
$('#chatMessages').addEventListener('scroll',()=>{if(!chatOpen)return;const list=$('#chatMessages');followingLatest=list.scrollHeight-list.scrollTop-list.clientHeight<24;if(followingLatest)unread=0;rememberHistoryPosition();updateHistoryControls();},{passive:true});
$('#chatMessages').addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();toggleChat(false);}});
$('#composerJoin').onclick=()=>$('#joinButton').click();
$('#chatInput').addEventListener('input',()=>{rememberDraft();resizeComposer();updateComposer(network.state);});
$('#chatInput').addEventListener('compositionstart',()=>{composing=true;});
$('#chatInput').addEventListener('compositionend',()=>{composing=false;});
// Track IME keys (including Safari 229 / Process) until release. A timer would drop a fast second Enter.
$('#chatInput').addEventListener('keydown',e=>{e.stopPropagation();if(e.keyCode===229||(e.key==='Enter'||e.code==='Enter'||e.code==='NumpadEnter')&&(composing||e.isComposing))compositionEnterHeld=true;if(shouldSendOnEnter(e,composing||compositionEnterHeld)){e.preventDefault();if(!$('#chatInput').readOnly&&!$('#chatInput').disabled)$('#chatForm').requestSubmit();}else if(e.key==='Escape'&&!composing&&!e.isComposing){e.preventDefault();$('#chatInput').blur();scene?.canvas?.focus?.();}});
$('#chatInput').addEventListener('keyup',e=>{e.stopPropagation();if(!['Shift','Control','Alt','Meta'].includes(e.key))compositionEnterHeld=false;});
$('#chatInput').addEventListener('blur',()=>{composing=false;compositionEnterHeld=false;});
document.addEventListener('keydown',e=>{if(shouldFocusComposer(e,{body:document.body,canvas:scene?.canvas,mount:$('#sceneMount'),dialogOpen:!!$('dialog[open]')||document.body?.classList?.contains('room-phone-open')})){e.preventDefault();e.stopPropagation();if(network.state==='live'){setGestureTray(false);if(typeof mobileLayout!=='undefined'&&mobileLayout.matches)setMobileComposer(true);$('#chatInput').focus({preventScroll:true});}else $('#composerJoin').click();}else if(e.key==='Escape'&&gestureOpen){e.preventDefault();setGestureTray(false,true);}},true);
async function sendChat(){
 if(sendBusy||network.state!=='live'||composing)return;
 const input=$('#chatInput'),text=network.pendingMessage?.text||input.value.trim().normalize('NFC');if(!text||[...text].length>280)return;
 const restoreFocus=document.activeElement===input||document.activeElement===$('#sendChat');sendBusy=true;const gen=selectionGeneration;$('#chatFeedback').replaceChildren();updateComposer(network.state);
 try{const data=await network.send(text);if(gen!==selectionGeneration||!data)return;input.value='';draftUncertain.delete(selectedRegion?.id);rememberDraft();resizeComposer();$('#chatFeedback').textContent='';}
 catch(e){if(gen!==selectionGeneration)return;if(e.uncertain&&network.state!=='guest')draftUncertain.add(selectedRegion?.id);$('#chatFeedback').textContent=network.state==='guest'?'로그인이 해제되어 이전 입력을 지웠어요. 다시 로그인해 주세요.':!network.pendingMessage&&draftUncertain.has(selectedRegion?.id)?e.message+' 이전 메시지의 전송 결과는 아직 불확실해요. 다시 보내기 전에 대화 내역을 확인해 주세요.':e.uncertain?'입력한 글은 보관 중이에요. 같은 요청으로 전송 결과를 확인하면 중복되지 않아요.':e.message;if(e.uncertain&&network.pendingMessage){const retry=document.createElement('button');retry.type='button';retry.className='text-button';retry.textContent='전송 결과 확인';retry.onclick=sendChat;$('#chatFeedback').append(retry);}}
 finally{if(gen===selectionGeneration){sendBusy=false;updateComposer(network.state);if(restoreFocus&&network.state==='live'&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening')&&(document.activeElement===input||document.activeElement===$('#sendChat')))input.focus({preventScroll:true});}}
}
$('#chatForm').addEventListener('submit',e=>{e.preventDefault();if(!composing)sendChat();});
function openModeration(message,options){if(network.state!=='live')return;moderationEpoch++;selectedMessage=message;$('#moderationPreview').textContent=message.text||message.label;$('#reportChoices').hidden=!!message.own||!message.id;$('#deleteMessage').hidden=!message.own;$('#blockPerson').hidden=!!message.own;$('#moderationFeedback').textContent='';showDialog('moderationDialog',options);}
async function moderate(action){if(moderationBusy||!selectedMessage)return;const message={...selectedMessage},gen=selectionGeneration,modalEpoch=moderationEpoch;moderationBusy=true;$$('#moderationDialog button:not([data-close])').forEach(b=>b.disabled=true);try{const path=action==='block'?'/participants/'+encodeURIComponent(message.presenceId)+'/block':'/messages/'+encodeURIComponent(message.id)+(action==='report'?'/report':'');const result=await network.moderate(path,action==='delete'?'DELETE':'POST',action==='report'?{reason:$('#reportReason').value}:{});if(gen!==selectionGeneration||!result)return;if(snapshot){snapshot.messages=snapshot.messages.filter(m=>action==='block'?m.presenceId!==message.presenceId:m.id!==message.id);if(action==='block'){snapshot.messages=[];snapshot.participants=[];snapshot.occupancy=0;}receiveSnapshot(snapshot);}if(modalEpoch===moderationEpoch)$('#moderationDialog').close();toast(action==='delete'?'내 메시지를 삭제했어요.':action==='block'?'이 지역 전체에서 24시간 서로의 아바타와 대화를 숨겨요.':'신고를 기록하고 이 메시지를 나에게 숨겼어요.');}catch(e){if(gen===selectionGeneration&&modalEpoch===moderationEpoch)$('#moderationFeedback').textContent=e.message;}finally{moderationBusy=false;$$('#moderationDialog button:not([data-close])').forEach(b=>b.disabled=false);}}
$('#reportMessage').onclick=()=>moderate('report');$('#blockPerson').onclick=()=>moderate('block');$('#deleteMessage').onclick=()=>moderate('delete');
function regionCafes(){return selectedRegion?cafesForRegion(cafes,selectedRegion.id):[];}
function updateLocation({historyMode='none'}={}){
 if(typeof npcUI!=='undefined')npcUI.refresh((selectedRegion?.id||'')+':'+currentZone);
 syncWorldSwitch();
 const label=selectedRegion?.label||'판교 광장',place=zoneLabel(currentZone),study=getRegionalStudyConcept(selectedRegion?.id);
 $('#studyButton').textContent=study.name+' · 스터디';$('#studyButton').ariaLabel=study.name+' · '+study.subtitle+' 별도 실내로 입장';$('#sceneMount').ariaLabel='3D 광장. 바닥을 눌러 오픈 카페로 이동해요. 위쪽 '+study.name+' · '+study.subtitle+'만 별도 실내예요. E 키 또는 스터디 버튼으로 입장할 수 있어요.';
 $('#roomName').textContent=label;$('#roomArea').textContent='현재 위치 · '+place;$('#joinCafeName').textContent=label;
 $('#chatTitle').textContent=label+' 대화';$('#composerLabel').textContent=label+'에 바로 말하기';$('#composerScope').textContent=label+' 지역에 공유';$('#chatScope').textContent='광장 · 스터디 카페 함께 · 최근 대화 최대 80개';
 $('#currentPlace').textContent=place;$('#returnPlaza').hidden=currentZone==='plaza';$('#studyButton').hidden=currentZone!=='plaza';$('#portalControls').hidden=currentZone!=='plaza';$('#legacyZoneNote').hidden=currentZone==='plaza'||currentZone===STUDY_ZONE_ID;
 $('#joinDestination').textContent='광장에서 시작해요. 오픈 카페와 스터디 카페에서도 이 지역 대화가 이어져요.';$('#destinationCard').hidden=!destinationCafe||currentZone!=='plaza';const destinationPortal=destinationCafe&&getPortalByCafe(regionCafes(),destinationCafe.key),destinationConcept=destinationPortal&&getRegionalCafeConcept(selectedRegion?.id,destinationPortal.id);$('#destinationName').textContent=destinationCafe?destinationCafe.name+' · 가상 만남 장소 '+(destinationConcept?.name||'광장'):'';
 updateFallbackTheme();$('#fallbackPlace').textContent=currentZone==='plaza'?'광장 · 오픈 카페 4곳':place+' · 분리된 가상 실내';$('#fallbackRoom').dataset.zone=currentZone==='plaza'?'plaza':'study';$('#fallbackRoom .plan-counter').textContent=study.name+' · '+(currentZone==='plaza'?'스터디 카페 · 별도 실내':'STUDY BAR');$('#fallbackRoom .plan-window').textContent='창가';$('#fallbackRoom .plan-sofa').textContent='LOUNGE';updateFallbackPose();
 document.title=label+' · '+place;
 if(historyMode!=='none')history[historyMode==='replace'?'replaceState':'pushState']({region:selectedRegion?.id,zone:currentZone},'',canonicalPath());
 updateSignIn();renderPortalPages();renderChannels();
}
function renderPortalPages(){$('#portalPageLabel').textContent='오픈 카페 '+getCafePortals(regionCafes()).length+'곳 · 같은 광장';$('#portalPrevious').hidden=true;$('#portalNext').hidden=true;}
function setPortalPage(){renderPortalPages();}
function renderRegions(){
 const list=$('#regionChoices'),existing=new Map([...list.children].map(button=>[button.dataset.regionId,button]));
 for(const region of REGIONS){let button=existing.get(region.id);if(!button){button=document.createElement('button');button.className='region-choice';button.dataset.regionId=region.id;button.textContent=region.area||region.label.replace(' 광장','');button.ariaLabel=region.label+'으로 이동';button.title=region.label;button.onclick=()=>chooseRegion(region,{historyMode:'push'});list.append(button);}button.ariaPressed=String(region.id===selectedRegion?.id);}
}
function renderChannels(){
 renderRegions();
 const regionId=selectedRegion?.id,gen=selectionGeneration;
 const groups=getCafePortals([]).map(group=>({...group,...getRegionalCafeConcept(regionId,group.id),portalId:group.id,kind:'open'}));
 const study={...getRegionalStudyConcept(regionId),kind:'study'};
 const term=$('#channelSearch').value.trim().toLocaleLowerCase();
 const matches=[...groups,study].filter(c=>[c.name,c.tagline,c.subtitle].join(' ').toLocaleLowerCase().includes(term));
 $('#catalogFilter').hidden=true;$('#catalogFilterName').textContent='';
 $('#catalogPrevious').disabled=true;$('#catalogNext').disabled=true;$('#catalogPageLabel').textContent='';
 $('#channelResults').textContent=(selectedRegion?.label||'광장')+' · 가상 카페 '+matches.length+'곳';
 const list=$('#channelList');list.replaceChildren();for(const c of matches){
  const row=document.createElement('div');row.className='channel-option';row.setAttribute('role','listitem');
  const mark=document.createElement('span');mark.className='option-icon';mark.append(icon('cup'));
  const text=document.createElement('span'),title=document.createElement('strong'),small=document.createElement('small');title.textContent=c.name;small.textContent=c.kind==='study'?'스터디 카페 · 별도 실내':'오픈 카페 · '+c.tagline;text.append(title,small);
  const actions=document.createElement('span');actions.className='cafe-actions';const walk=document.createElement('button');walk.className='person-action';walk.textContent='이동';walk.ariaLabel=c.name+' 가상 카페로 이동';
  walk.onclick=()=>{if(gen!==selectionGeneration||regionId!==selectedRegion?.id)return;$('#channelDialog').close();walkToVirtualCafe(c,regionId,gen);};
  actions.append(walk);row.append(mark,text,actions);list.append(row);
 }
 if(!matches.length){const empty=document.createElement('p');empty.className='empty-note';empty.textContent='검색 결과 없음';list.append(empty);}
}
async function walkToVirtualCafe(cafe,regionId,gen){
 if(!cafe||regionId!==selectedRegion?.id||gen!==selectionGeneration)return false;
 if(zoneBusy||network.joining||network.pendingTransition){toast('앞선 이동 결과를 먼저 확인해 주세요.');return false;}
 if(currentZone!=='plaza'){
  if(cafe.kind==='study'&&currentZone===STUDY_ZONE_ID){ $('#returnPlaza').focus({preventScroll:true});return true; }
  await changeZone('plaza',{historyMode:'none'});if(currentZone!=='plaza'||gen!==selectionGeneration)return false;
 }
 const request=++walkRequest,zoneToken=zoneRequest;
 await new Promise(resolve=>requestAnimationFrame(resolve));
 if(gen!==selectionGeneration||regionId!==selectedRegion?.id||request!==walkRequest||zoneToken!==zoneRequest||zoneBusy||network.joining||network.pendingTransition||$('dialog[open]')||document.hidden||document.body?.classList?.contains('room-phone-open')||document.body?.classList?.contains('memo-opening'))return false;
 const portal=getCafePortals([]).find(p=>p.id===cafe.portalId);if(cafe.kind!=='study'&&!portal)return false;
 if(scene){scene.resume?.();scene.canvas?.focus?.();if(!(cafe.kind==='study'?scene.moveToStudy?.():scene.moveTo?.(portal.target))){toast('지금은 이동할 수 없어요. 잠시 뒤 다시 골라 주세요.');return false;}}
 else if(cafe.kind==='study'){return changeZone(STUDY_ZONE_ID);}
 else{localPose={...localPose,...portal.target,zoneId:'plaza',action:'idle'};network.update(localPose,avatar,nickname);updateFallbackPose();$('#browseCafes').focus({preventScroll:true});}
 destinationCafe=null;selectedCafe=null;updateLocation({historyMode:'push'});toast(cafe.name+' 가상 카페로 이동해요.');return true;
}
async function walkToCafe(cafe){
 if(!cafe||!regionCafes().some(c=>c.key===cafe.key))return false;
 if(zoneBusy||network.joining||network.pendingTransition){toast('앞선 이동 결과를 먼저 확인해 주세요.');return false;}
 const gen=selectionGeneration;
 if(currentZone!=='plaza'){await changeZone('plaza',{historyMode:'none'});if(currentZone!=='plaza'||gen!==selectionGeneration)return false;}
 const request=++walkRequest,zoneToken=zoneRequest;
 await new Promise(resolve=>requestAnimationFrame(resolve));
 if(gen!==selectionGeneration||request!==walkRequest||zoneToken!==zoneRequest||zoneBusy||network.pendingTransition||$('dialog[open]')||document.hidden)return false;
 const portal=getPortalByCafe(regionCafes(),cafe.key);if(!portal)return false;
 if(scene){if(document.body?.classList?.contains('room-phone-open'))return false;scene.resume?.();scene.canvas?.focus?.();if(!scene.moveToCafe?.(cafe.key)){toast('지금은 이동할 수 없어요. 잠시 뒤 다시 골라 주세요.');return false;}}
 else{localPose={...localPose,...portal.target,zoneId:'plaza',action:'idle'};network.update(localPose,avatar,nickname);updateFallbackPose();$('#browseCafes').focus({preventScroll:true});}
 destinationCafe=cafe;selectedCafe=null;updateLocation({historyMode:'push'});
 toast(cafe.name+' 목록의 가상 만남 장소 '+(getRegionalCafeConcept(selectedRegion?.id,portal.id)?.name||'오픈 카페 '+String(portal.index+1).padStart(2,'0'))+'로 이동해요. 광장과 같은 공간이에요.');return true;
}
async function chooseRegion(region,{historyMode='push',zoneId='plaza',destination=null}={}){
 if(!region)return;const changed=region.id!==selectedRegion?.id;if(!changed&&(zoneBusy||network.pendingTransition)){toast('앞선 이동 결과를 먼저 확인해 주세요.');updateLocation({historyMode:'replace'});return false;}walkRequest++;zoneId=zoneId===STUDY_ZONE_ID?STUDY_ZONE_ID:'plaza';destinationCafe=destination;
 if(!changed){if(zoneId!==currentZone)await changeZone(zoneId,{historyMode});else updateLocation({historyMode});return;}
 if(network.joining||network.outstandingJoin)autoJoin.hold();autoJoin.select(region.id);
 rememberDraft();clearSpeech();setGestureTray(false);selectionGeneration++;zoneRequest++;zoneBusy=false;sendBusy=false;authKnown=false;selectedRegion=region;$('#chatInput').value=drafts.get(region.id)||'';resizeComposer();currentZone=zoneId;selectedCafe=cafes.find(c=>c.key===zoneId)||null;catalogPage=0;portalPage=0;arcadeFilter=-1;
 localPose={...(zoneId==='plaza'?PLAZA_ENTRY:ENTRY),zoneId,zoneEpoch:0,rotation:0,action:'idle'};
 scene?.setRegion?.(region.id,regionCafes());scene?.setZone?.(zoneId,{pose:localPose});$('#joinFeedback').textContent='';updateLocation({historyMode});await network.select(region.id);
}
async function changeZone(zoneId,{historyMode='push'}={}){
 if(zoneBusy||network.joining)return false;if(zoneId!=='plaza'&&zoneId!==STUDY_ZONE_ID)return false;if(network.pendingTransition&&network.pendingTransition.zoneId!==zoneId){toast('앞선 이동 결과를 먼저 확인해 주세요.');return false;}walkRequest++;
 if(typeof npcUI!=='undefined')npcUI.clear();
 const token=++zoneRequest,gen=selectionGeneration,trigger=document.activeElement;zoneBusy=true;stopFallbackEmote();speech.clear();renderSpeech();setGestureTray(false);scene?.pause?.();scene?.setJoystick?.({x:0,z:0});$('#zoneStatus').textContent='이동하는 중…';
 try{
  if(network.sessionId){if(network.paused||network.state!=='live'&&!network.pendingTransition){toast('연결을 확인한 뒤 이동해 주세요.');return false;}const result=await network.transition(zoneId);if(gen!==selectionGeneration||token!==zoneRequest)return false;if(!result&&currentZone!==zoneId)return false;}
  else{currentZone=zoneId;selectedCafe=cafes.find(c=>c.key===zoneId)||null;localPose={...(zoneId==='plaza'?PLAZA_ENTRY:ENTRY),zoneId,zoneEpoch:0,rotation:0,action:'idle'};scene?.setZone?.(zoneId,{pose:localPose});scene?.setSelf?.({id:'local-preview',name:nickname,...localPose,avatar,teleport:true});}
  updateLocation({historyMode});if(typeof mobileLayout!=='undefined'&&mobileLayout.matches)scene?.recenter?.();$('#zoneStatus').textContent='';if(!document.hidden&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening')&&trigger?.hidden)(currentZone==='plaza'?$('#studyButton'):$('#returnPlaza')).focus({preventScroll:true});return true;
 }catch(e){if(gen!==selectionGeneration||token!==zoneRequest)return false;$('#zoneStatus').textContent=e.uncertain?'이동 결과 확인이 필요해요.':e.message;if(e.uncertain){$('#retryTransition').hidden=false;}else scene?.cancelZoneChange?.();return false;
 }finally{if(gen===selectionGeneration&&token===zoneRequest){zoneBusy=false;if(!network.pendingTransition){$('#retryTransition').hidden=true;scene?.cancelZoneChange?.();if(!document.hidden&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening'))scene?.resume?.();}}}
}
$('#retryTransition').onclick=()=>{if(network.pendingTransition)changeZone(network.pendingTransition.zoneId);};
$('#portalPrevious').onclick=()=>setPortalPage(portalPage-1);$('#portalNext').onclick=()=>setPortalPage(portalPage+1);
$('#catalogPrevious').onclick=()=>{catalogPage--;renderChannels();$('#channelList').scrollTop=0;};$('#catalogNext').onclick=()=>{catalogPage++;renderChannels();$('#channelList').scrollTop=0;};
$('#destinationEnter').onclick=()=>{arcadeFilter=-1;renderChannels();showDialog('channelDialog');};$('#destinationWalk').onclick=()=>{if(destinationCafe)walkToCafe(destinationCafe);};
$('#studyButton').onclick=()=>changeZone(STUDY_ZONE_ID);$('#returnPlaza').onclick=()=>changeZone('plaza');$('#portalInteract').onclick=()=>scene?.interact?.();
$('#channelSearch').addEventListener('input',()=>{catalogPage=0;renderChannels();});$('#channelButton').onclick=()=>{renderChannels();showDialog('channelDialog');};
$('#clearCatalogFilter').onclick=()=>{arcadeFilter=-1;catalogPage=0;renderChannels();$('#channelList').scrollTop=0;$('#channelTitle').focus({preventScroll:true});};
$('#browseCafes').onclick=()=>{arcadeFilter=-1;renderChannels();showDialog('channelDialog');};
async function joinRegion(){
 if(!selectedRegion||network.detachedEntryCheck||network.joining||document.hidden||!navigator.onLine)return;
 const detached=network.outstandingJoin;
 if(detached?.body?.requestId&&
  (detached.cafeId!==selectedRegion.id||detached.body.requestId!==network.joinRequest?.requestId)){
  // Confirming the previous request after navigation is not a new join.
  const scope=network.context(),selection=selectionGeneration;
  const check=network.settleOutstanding();network.detachedEntryCheck=check;
  renderConnection(network.state);
  $('#participationStatus').textContent='이전 입장 결과를 확인하는 중이에요.';
  let confirmed=false;
  try{await check;confirmed=true;}catch{/* Keep the existing request available for another check. */}
  finally{if(network.detachedEntryCheck===check)network.detachedEntryCheck=null;}
  if(!document.hidden&&!network.paused){
   // Reflect current readiness even if this action's feedback no longer belongs here.
   renderConnection(network.state);
   if(network.current(scope)&&selection===selectionGeneration)
    $('#participationStatus').textContent=confirmed?
     '아직 현재 지역에는 참여하지 않았어요. 참여하려면 나도 여기 있기를 직접 눌러 주세요.':
     '이전 입장 결과를 확인하지 못했어요. 연결을 확인한 뒤 다시 눌러 주세요.';
  }
  return confirmed;
 }
 const gen=selectionGeneration,revision=avatarSelectionRevision;
 if(network.joinRequest){avatarUpdatePending=JSON.stringify(network.joinRequest.avatar)!==JSON.stringify(avatar);nicknameUpdatePending=network.joinRequest.nickname!==nickname;}
 $('#joinFeedback').textContent='';$('#participationStatus').textContent='';
 try{
  const result=await network.join(avatar,nickname);
  if(gen!==selectionGeneration||!result)return;
  if(revision!==avatarSelectionRevision||JSON.stringify(result.self.avatar)!==JSON.stringify(avatar)||result.self.label!==nickname){avatarUpdatePending=true;nicknameUpdatePending=true;network.update(null,avatar,nickname);}
  if($('#joinDialog').open)$('#joinDialog').close();if(mobileLayout.matches)scene?.recenter?.();
  return result;
 }catch(e){
  if(gen!==selectionGeneration)return;
  if(e.uncertain)autoJoin.hold();
  const message=e.uncertain?'입장 결과가 불확실해요. 같은 요청으로 확인해 주세요.':e.message;
  $('#joinFeedback').textContent=message;$('#participationStatus').textContent=message;renderConnection(network.state);
 }
}
async function requestParticipation(options){
 if(network.detachedEntryCheck)return false;
 if(!network.sessionId&&(network.joining||network.paused||document.hidden||!navigator.onLine||['checking','connecting','offline','paused'].includes(network.state)))return false;
 if(!selectedRegion){showDialog('channelDialog');return;}
 if(network.sessionId){showDialog('peopleDialog');return;}
 if(network.state==='guest'){showDialog('joinDialog');return;}
 if($('#joinDialog').open)$('#joinDialog').close();
 if(!authKnown&&!network.joinRequest){
  // This continuity applies only to an already activated, still current control,
  // never to the background auth check, sign-in return, or browsing.
  const regionId=selectedRegion.id,selection=selectionGeneration,walk=walkRequest,surface=entrySurfaceRevision,trigger=document.activeElement;
  const preflight=network.select(regionId),connection=network.generation;
  const result=await preflight;
  if(selection!==selectionGeneration||walk!==walkRequest||surface!==entrySurfaceRevision||regionId!==selectedRegion?.id||connection!==network.generation||
   document.hidden||!navigator.onLine||network.paused||network.sessionId||
   (document.activeElement!==trigger&&document.activeElement!==document.body)||$('dialog[open]')||
   document.body?.classList?.contains('room-phone-open')||document.body?.classList?.contains('memo-opening'))return false;
  if(network.state==='guest'){showDialog('joinDialog');return;}
  if(result?.authenticated!==true||result.cafeId!==regionId||result.joinRequired!==true||network.state!=='ready'||!authKnown)return false;
 }
 let afterJoin;
 if(options?.showJoinedPeople===true){
  const region=selectedRegion.id,selection=selectionGeneration,walk=walkRequest,surface=entrySurfaceRevision;
  afterJoin=result=>{
   const id=network.sessionId;
   if(!id||result?.self?.id!==id||result.cafeId!==region||result.sessionId!==id||result.self.own!==true||
      network.state!=='live'||network.cafeId!==region||!(network.selfExpiresAt>network.serverNow())||
      selection!==selectionGeneration||walk!==walkRequest||surface!==entrySurfaceRevision||region!==selectedRegion?.id||
      network.paused||document.hidden||!navigator.onLine||$('dialog[open]')||
      document.body?.classList?.contains('room-phone-open')||document.body?.classList?.contains('memo-opening'))return;
   showDialog('peopleDialog',{returnFocus:$('#peopleButton')});
  };
 }
 const accepted=autoJoin.request(afterJoin);
 if(accepted===false&&$('#fallbackRoom').hidden&&(!scene||sceneStarting||sceneFailed)){
  $('#participationStatus').textContent=sceneFailed?'3D를 다시 시도하거나 2D 안내를 연 뒤 참여해 주세요.':'화면이 열린 뒤 참여할 수 있어요.';
 }
 renderConnection(network.state);
}
$('#peopleJoin').onclick=participateFromPeople;
$('#joinButton').onclick=requestParticipation;
$('#confirmJoin').onclick=requestParticipation;
$('#participationRetry').onclick=requestParticipation;
$('#leaveButton').onclick=()=>{rememberDraft();autoJoin.leave();network.leave();$('#peopleDialog').close();toast('참여를 끝냈어요. 다른 화면에서는 최대 45초 뒤 사라져요.');};
function renderAvatarSharing(){
 const settled=!network.dirty&&!network.moving&&!network.transitioning&&!network.pendingTransition;
 if(avatarUpdatePending&&settled&&network.acceptedAvatar&&JSON.stringify(network.acceptedAvatar)===JSON.stringify(avatar))avatarUpdatePending=false;
 if(nicknameUpdatePending&&settled&&network.acceptedNickname===nickname)nicknameUpdatePending=false;
}
function renderAvatar({persist=false}={}){
 const preset=getAvatarPreset(avatar.preset),figure=$('#avatarFigure');
 if(!preset)legacyAvatar={...avatar};
 figure.style.setProperty('--avatar',COLORS[legacyAvatar.color][1]);figure.dataset.hair=legacyAvatar.hair;figure.dataset.accessory=legacyAvatar.accessory;
 updateAvatarMini($('#fallbackAvatar'),avatar);
 $$('[data-avatar-preset]').forEach(b=>b.setAttribute('aria-pressed',String(avatar.preset===b.dataset.avatarPreset)));
 $$('[data-avatar-key]').forEach(b=>b.setAttribute('aria-pressed',String(!preset&&avatar[b.dataset.avatarKey]===b.dataset.value)));
 $$('[data-outfit]').forEach(b=>{b.setAttribute('aria-pressed',String((avatar.outfit||'original')===b.dataset.outfit));if(b.dataset.outfit==='original')b.style.setProperty('--outfit',preset?.color||COLORS[legacyAvatar.color][1]);});
 $('#outfitField').hidden=!preset;$('#legacyAvatarEditor').hidden=!!preset;
 scene?.setAvatar?.(avatar);
 if(persist){let saved;try{saved=saveAvatarSetting(localStorage,avatar);}catch{saved=false;}if(!saved)toast('이 화면에 적용했어요. 기기 저장은 사용할 수 없어요.');if(network.sessionId||network.joining)network.update(null,avatar,nickname);}
 $('#avatarSelectionStatus').textContent=(preset?.name||'직접 꾸민 아바타')+' 선택';
 renderAvatarSharing();
}
function selectAvatar(value){avatar=normalizeLocalAvatar(value);avatarSelectionRevision++;avatarUpdatePending=!!network.sessionId||network.joining;renderAvatar({persist:true});}
function selectNickname(value){
 const next=normalizeNickname(value);
 if(!next){$('#nicknameFeedback').textContent='2~20자의 별명을 써 주세요. 연락처·주소·위협 문구는 사용할 수 없어요.';$('#nicknameInput').setAttribute('aria-invalid','true');return false;}
 nickname=next;avatarSelectionRevision++;nicknameUpdatePending=!!network.sessionId||network.joining;
 $('#nicknameInput').value=nickname;$('#nicknameInput').setAttribute('aria-invalid','false');
 let saved;try{saved=saveNicknameSetting(localStorage,nickname);}catch{saved=false;}
 $('#nicknameFeedback').textContent=saved?'':'이 화면에만 적용했어요. 기기 저장은 사용할 수 없어요.';
 scene?.setSelf?.({id:network.sessionId||'local-preview',name:nickname,avatar});
 if(network.sessionId||network.joining)network.update(null,avatar,nickname);
 if(snapshot)renderPeople(snapshot.participants);return true;
}
$('#nicknameInput').value=nickname;
$('#nicknameForm').addEventListener('submit',event=>{event.preventDefault();selectNickname($('#nicknameInput').value);});
$('#randomNickname').onclick=()=>selectNickname(randomNickname());
for(const color of [{id:'original',label:'기본',hex:'#f1eee4'},...AVATAR_OUTFIT_COLORS]){
 const button=document.createElement('button');button.type='button';button.className='outfit-option';button.dataset.outfit=color.id;button.textContent=color.label;button.ariaLabel=color.label+' 옷 색상';button.style.setProperty('--outfit',color.hex);
 button.onclick=()=>{if(avatar.preset)selectAvatar({preset:avatar.preset,...(color.id==='original'?{}:{outfit:color.id})});};$('#outfitOptions').append(button);
}
function renderAvatarPresets(){
 const list=$('#avatarPresets');
 for(const preset of AVATAR_PRESETS){
  const button=document.createElement('button'),image=document.createElement('img'),name=document.createElement('strong'),check=document.createElement('span'),art=document.createElement('span');
  button.type='button';button.className='avatar-preset';button.dataset.avatarPreset=preset.id;button.style.setProperty('--preset-color',preset.color);button.setAttribute('aria-pressed','false');button.ariaLabel=preset.name+' 선택';
  art.className='avatar-preset-art';image.src=preset.thumbnail;image.alt='';image.width=160;image.height=180;image.decoding='async';image.draggable=false;art.append(image);
  name.className='avatar-preset-name';name.textContent=preset.name;
  check.className='avatar-preset-check';check.textContent='✓';check.setAttribute('aria-hidden','true');button.append(art,name,check);button.onclick=()=>selectAvatar({preset:preset.id});list.append(button);
 }
 // Native buttons keep Tab/Enter/Space. Arrow/Home/End keys offer an optional
 // quicker path without selecting or sending anything until activation.
 list.addEventListener('keydown',event=>{
  const buttons=[...list.querySelectorAll('[data-avatar-preset]')],index=buttons.indexOf(document.activeElement);
  if(index<0||event.altKey||event.ctrlKey||event.metaKey)return;
  let next=index;
  if(event.key==='ArrowRight'||event.key==='ArrowDown')next=(index+1)%buttons.length;
  else if(event.key==='ArrowLeft'||event.key==='ArrowUp')next=(index+buttons.length-1)%buttons.length;
  else if(event.key==='Home')next=0;else if(event.key==='End')next=buttons.length-1;else return;
  event.preventDefault();buttons[next].focus();
 });
}
renderAvatarPresets();
for(const [key,values,target] of [['color',COLORS,'colorOptions'],['hair',HAIR,'hairOptions'],['accessory',ACCESSORIES,'accessoryOptions']]){for(const [value,label] of Object.entries(values)){const b=document.createElement('button');b.type='button';b.className=key==='color'?'color-option':'choice-button';b.dataset.avatarKey=key;b.dataset.value=value;if(key==='color'){b.style.setProperty('--color',label[1]);b.ariaLabel=label[0];b.title=label[0];}else b.textContent=label;b.onclick=()=>selectAvatar({...legacyAvatar,[key]:value});$('#'+target).append(b);}}
renderAvatar();
function updateFallbackPose(){const bounds=boundsForZone(currentZone);$('#fallbackAvatar').style.left=(6+88*(localPose.x-bounds.minX)/(bounds.maxX-bounds.minX))+'%';$('#fallbackAvatar').style.top=(6+88*(localPose.z-bounds.minZ)/(bounds.maxZ-bounds.minZ))+'%';}
updateFallbackPose();
$('#standButton').onclick=()=>{scene?.emote?.('idle');localPose.action='idle';network.update(localPose,avatar,nickname);toast('가볍게 일어났어요. 바닥을 눌러 걸어가 보세요.');};
const EMOTE_LABELS={wave:'반가워요! 손을 살짝 흔들어요.',jump:'폴짝! 제자리에서 가볍게 뛰어요.',nod:'맞아요, 고개를 끄덕여요.',clap:'잘했어요! 함께 박수 쳐요.',dance:'기분 좋게 살랑살랑 춤춰요.',coffee:'따뜻한 커피 한 모금, 잠깐 쉬어요.'};
const EMOTE_MS={wave:3200,jump:3200,nod:3200,clap:3200,dance:6000,coffee:4500};
function setGestureTray(open,restoreFocus=false){const wasOpen=gestureOpen;gestureOpen=open;$('#gestureTray').hidden=!open;$('#gestureToggle').setAttribute('aria-expanded',String(open));if(restoreFocus&&wasOpen)$('#gestureToggle').focus({preventScroll:true});}
function emote(action){
 if(!scene&&$('#fallbackRoom').hidden){toast('3D 화면이 연결되면 동작할 수 있어요.');return;}
 if(zoneBusy||network.pendingTransition){toast('이동이 끝나면 동작을 할 수 있어요.');return;}
 clearTimeout(fallbackEmoteTimer);if(scene?.emote?.(action)===false){setGestureTray(false);return;}
 if(!scene){const seated=localPose.action==='sit';localPose.action=action;network.update(localPose,avatar,nickname);$('#fallbackAvatar').dataset.action=action;const gen=selectionGeneration,zone=currentZone;fallbackEmoteTimer=setTimeout(()=>{if(gen!==selectionGeneration||zone!==currentZone)return;localPose.action=seated?'sit':'idle';network.update(localPose,avatar,nickname);$('#fallbackAvatar').dataset.action='idle';},EMOTE_MS[action]);}
 setGestureTray(false,true);toast((scene?'':'2D 아바타 · ')+EMOTE_LABELS[action]+(!network.sessionId?' 나만 보이는 연습이에요.':''));
}
$('#gestureToggle').onclick=()=>{setGestureTray(!gestureOpen);if(gestureOpen)$('#nodButton').focus({preventScroll:true});};
for(const action of ['wave','nod','clap','jump','dance','coffee'])$('#'+action+'Button').onclick=()=>emote(action);
document.addEventListener('pointerdown',e=>{if(gestureOpen&&!e.target.closest('#gestureTray,#gestureToggle'))setGestureTray(false);});
$('#recenterButton').onclick=()=>{if(mobileLayout.matches)scene?.recenter?.();else scene?.resetView?.();toast(scene?(mobileLayout.matches?'내 아바타를 중심으로 봐요.':'처음 시점으로 돌아왔어요.'):'3D 화면이 연결되면 시점을 바꿀 수 있어요.');};
$('#photoButton').onclick=async()=>{if(!scene){toast('2D 보기에서는 사진 저장을 지원하지 않아요.');return;}try{const data=await scene.screenshot();if(typeof data!=='string'||!data.startsWith('data:image/'))throw new Error();const a=document.createElement('a');a.href=data;a.download='pangyo-coffee-room-'+new Date().toISOString().slice(0,10)+'.png';document.body.append(a);a.click();a.remove();toast('룸 풍경을 이 기기에 저장했어요. 채팅은 포함되지 않아요.');}catch{toast('이 기기에서는 사진을 저장하지 못했어요.');}};
let roomLinkCopyAttempt=0;
$('#copyRoomLink').onclick=async()=>{
 // Ordinary visits always start in the East plaza. Do not embed the
 // sender's current cafe or study position in a link that ignores them.
 const url=new URL('/city/interior/',location.origin).href,field=$('#roomLinkFallback');
 const dialog=$('#settingsDialog');if(!dialog.open||document.hidden)return;
 const attempt=++roomLinkCopyAttempt,surface=entrySurfaceRevision;
 const current=()=>attempt===roomLinkCopyAttempt&&surface===entrySurfaceRevision&&dialog.open&&!document.hidden;
 field.hidden=true;
 try{await navigator.clipboard.writeText(url);if(current())toast('동판교 광장 링크를 복사했어요.');}
 catch{if(!current())return;field.value=url;field.hidden=false;field.select();toast('자동 복사를 사용할 수 없어요. 선택된 링크를 직접 복사해 주세요.');}
};
function stopSound(){clearInterval(soundTimer);soundTimer=null;for(const node of audioNodes){try{node.stop?.();node.disconnect?.();}catch{}}audioNodes=[];audioContext?.suspend?.();}
async function startSound(){if(!audioWanted||document.hidden)return;try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw new Error();audioContext??=new Audio();await audioContext.resume();const play=()=>{if(!audioWanted||document.hidden)return;const now=audioContext.currentTime;for(const [i,hz] of [130.81,164.81,196,261.63].entries()){const oscillator=audioContext.createOscillator(),gain=audioContext.createGain();oscillator.type='sine';oscillator.frequency.value=hz;gain.gain.setValueAtTime(0,now+i*.3);gain.gain.linearRampToValueAtTime(.007,now+2+i*.3);gain.gain.exponentialRampToValueAtTime(.0001,now+8+i*.3);oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start(now+i*.3);oscillator.stop(now+9+i*.3);audioNodes.push(oscillator,gain);oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();audioNodes=audioNodes.filter(n=>n!==oscillator&&n!==gain);};}};play();clearInterval(soundTimer);soundTimer=setInterval(play,11000);}catch{audioWanted=false;$('#soundToggle').checked=false;toast('이 기기에서는 공간 소리를 재생할 수 없어요.');}}
$('#soundToggle').onchange=()=>{audioWanted=$('#soundToggle').checked;if(audioWanted)startSound();else stopSound();};$('#shadowToggle').onchange=()=>scene?.setShadows?.($('#shadowToggle').checked);
function sceneRegionId(){const params=new URLSearchParams(location.search);return selectedRegion?.id||(regionForCafe(params.get('cafe')||params.get('cafeId'))||getRegion(params.get('region'))||getRegion(DEFAULT_REGION_ID)).id;}
function updateFallbackTheme(){const id=sceneRegionId(),east=id==='pangyo-east';$('#fallbackRoom').dataset.region=id;$('#fallbackLandmark').textContent=east?'판교역 모티프':'정원 산책길';const concepts=['west-1','west-2','east-1','east-2'].map(slot=>getRegionalCafeConcept(id,slot));for(let i=0;i<concepts.length;i++){const label=$('#fallbackRoom .plan-open-'+(i+1)+' span');if(label)label.textContent=concepts[i].name;}$('#fallbackRoom').ariaLabel=(currentZone==='plaza'?(east?'동판교 도시 광장':'서판교 정원 광장'):getRegionalStudyConcept(id).name+' · '+getRegionalStudyConcept(id).subtitle)+' · 2D 가상 배치도'+(currentZone==='plaza'?' · '+concepts.map(c=>c.name+' · '+c.description).join(' / '):'');}
function fallback(){if(sceneFailed)return;sceneFailed=true;if(typeof npcUI!=='undefined')npcUI.clear();autoJoin.pause();if(network.joining||network.sessionId){autoJoin.hold();network.leave();$('#participationStatus').textContent='화면 연결이 끊겨 참여를 멈췄어요.';renderConnection(network.state);}updateFallbackTheme();stopMobileMovement();scene?.dispose?.();scene=null;if(typeof npcUI!=='undefined')npcUI.refresh();$('#sceneMount').replaceChildren();$('#fallbackRoom').hidden=true;$('#graphicsUnavailable').hidden=false;$('#roomLoading').hidden=true;document.body.classList.add('gpu-fallback');document.body.classList.remove('scene-ready','information-open');$('#photoButton').disabled=true;$('#shadowToggle').disabled=true;$('#sceneHint').hidden=true;}
let sceneLoadGeneration=0,sceneStarting=false;
async function initScene(){
 if(sceneStarting)return;sceneStarting=true;const token=++sceneLoadGeneration;sceneFailed=false;$('#retryScene').disabled=true;$('#backTo3D').disabled=true;
 try{
  const {createCafeScene}=await import('./scene.js');
  const candidate=await createCafeScene({mount:$('#sceneMount'),regionId:sceneRegionId(),zoneId:currentZone,cafes:regionCafes(),onNpcActivate:npc=>npcUI.activate(npc),onZoneChange:event=>changeZone(event.zoneId),onMove:pose=>{if(zoneBusy||network.pendingTransition)return;localPose={...pose,zoneId:currentZone,zoneEpoch:network.pose.zoneEpoch||0};network.update(localPose,avatar,nickname);},onSeat:event=>scene?.moveToSeat?.(event.seatId),onInteract:event=>{if(event.type==='arcade'){arcadeFilter=event.arcadeIndex??event.index;catalogPage=0;$('#channelSearch').value='';renderChannels();showDialog('channelDialog');}else if(event.type==='coffee')emote('coffee');else if(event.type==='invite')beginRegionalGreeting();else if(event.type==='occupied')toast('다른 사람이 앉아 있어요. 옆자리를 골라 주세요.');else if(event.type==='nearby')toast('조금 더 가까이 가서 눌러 보세요.');},onError:()=>{if(token===sceneLoadGeneration)fallback();}});
  if(token!==sceneLoadGeneration||sceneFailed){candidate?.dispose?.();return;}
  scene=candidate;scene?.setRegion?.(sceneRegionId(),regionCafes());scene?.setZone?.(currentZone,{pose:localPose});
  scene?.setSelf?.(network.sessionId&&snapshot?.self?{...flattened(snapshot.self),teleport:true}:{id:'local-preview',name:nickname,...localPose,avatar,teleport:true});
  if(snapshot)scene?.setParticipants?.(snapshot.participants.filter(p=>!p.own&&(p.pose?.zoneId||'plaza')===currentZone).map(flattened));
  if(typeof npcUI!=='undefined'){npcUI.attach();npcUI.refresh((selectedRegion?.id||'')+':'+currentZone);}
  renderSpeech();if(mobileLayout.matches)scene?.recenter?.();
  $('#roomLoading').hidden=true;$('#graphicsUnavailable').hidden=true;$('#fallbackRoom').hidden=true;document.body.classList.remove('gpu-fallback','information-open');document.body.classList.add('scene-ready');$('#photoButton').disabled=false;$('#shadowToggle').disabled=false;$('#sceneHint').hidden=false;
  if(document.hidden||$('dialog[open]')||document.body?.classList?.contains('room-phone-open')||document.body?.classList?.contains('memo-opening')||zoneBusy||network.pendingTransition)scene.pause();
 }catch{if(token===sceneLoadGeneration)fallback();}
 finally{if(token===sceneLoadGeneration){sceneStarting=false;$('#retryScene').disabled=false;$('#backTo3D').disabled=false;autoJoin.observe(network.state);}}
}
function retryScene(){if(sceneStarting)return;if(typeof npcUI!=='undefined')npcUI.clear();autoJoin.pause();stopMobileMovement();scene?.dispose?.();scene=null;if(typeof npcUI!=='undefined')npcUI.refresh();$('#sceneMount').replaceChildren();$('#fallbackRoom').hidden=true;$('#graphicsUnavailable').hidden=true;$('#roomLoading').hidden=false;document.body.classList.remove('scene-ready','information-open');return initScene();}
$('#retryScene').onclick=retryScene;$('#backTo3D').onclick=retryScene;
$('#showFallback').onclick=()=>{if(!sceneFailed)return;$('#graphicsUnavailable').hidden=true;$('#fallbackRoom').hidden=false;document.body.classList.add('information-open');$('#backTo3D').focus({preventScroll:true});autoJoin.observe(network.state);};
setInterval(()=>{network.checkLease();renderSpeech();
 if(!snapshot)return;
 const now=network.serverNow(),participants=snapshot.participants.filter(p=>p.expiresAt>now),messages=snapshot.messages.filter(m=>m.expiresAt>now);
 const rosterChanged=participants.length!==snapshot.participants.length;
 if(rosterChanged||messages.length!==snapshot.messages.length){
  // The visible roster can exclude members. Only the server supplies its total.
  snapshot={...snapshot,participants,messages,occupancy:rosterChanged?null:snapshot.occupancy};receiveSnapshot(snapshot);
 }
},1000);
function renderLegacyControls(){
 const cafe=cafes.find(c=>c.key===legacySelectedCafeId);$('#legacySelectedCafe').textContent=cafe?.name||'카페를 먼저 선택해 주세요';
 $('#legacyDelete').disabled=!cafe||!authKnown||network.paused||!navigator.onLine||legacyDeleteBusy;$('#legacyDelete').textContent=legacyDeleteBusy?'삭제 결과 확인 중…':'선택한 이전 카페의 내 대화 삭제';$('#legacyCafeSearch').disabled=legacyDeleteBusy;$('#legacyCafeSelect').disabled=legacyDeleteBusy;
}
function renderLegacyCafes(){
 const term=$('#legacyCafeSearch').value.trim().toLocaleLowerCase(),matches=cafes.filter(c=>[c.name,c.area,c.address].join(' ').toLocaleLowerCase().includes(term)),select=$('#legacyCafeSelect');select.replaceChildren();
 const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=matches.length?'삭제할 이전 카페를 선택하세요':'검색 결과가 없어요';select.append(placeholder);
 for(const cafe of matches){const option=document.createElement('option');option.value=cafe.key;option.textContent=cafe.name+' · '+cafe.area;select.append(option);}
 if(!matches.some(c=>c.key===legacySelectedCafeId))legacySelectedCafeId='';select.value=legacySelectedCafeId;$('#legacyCafeCount').textContent=matches.length+'개 카페 · 현재 광장과 별도로 관리해요';renderLegacyControls();
}
function cancelLegacyDeletion(){
 if(!legacyDeleteBusy)return;legacyDeleteEpoch++;network.cancelLegacyErase();legacyDeleteBusy=false;
 $('#legacyDeleteFeedback').textContent='이전 삭제 요청의 결과를 확인하지 못했어요. 서버에 전달된 삭제는 이미 완료됐을 수 있어요. 다시 삭제하려면 카페 이름을 확인하고 직접 선택해 주세요.';renderLegacyControls();
}
$('#manageLegacyChat').onclick=()=>{renderLegacyCafes();showDialog('legacyDialog');};
$('#legacyCafeSearch').addEventListener('input',renderLegacyCafes);$('#legacyCafeSelect').onchange=()=>{legacySelectedCafeId=$('#legacyCafeSelect').value;renderLegacyControls();};
$('#legacyDelete').onclick=async()=>{
 const cafe=cafes.find(c=>c.key===legacySelectedCafeId);if(!cafe||legacyDeleteBusy||!authKnown||network.paused)return;
 const gen=selectionGeneration,epoch=++legacyDeleteEpoch;legacyDeleteBusy=true;$('#legacyDeleteFeedback').textContent='';renderLegacyControls();
 try{const result=await network.eraseLegacyOwn(cafe.key);if(gen!==selectionGeneration||epoch!==legacyDeleteEpoch||!result)return;$('#legacyDeleteFeedback').textContent=cafe.name+'의 이전 내 대화를 삭제했어요. 현재 광장 참여와 대화는 그대로예요.';}
 catch(error){if(gen===selectionGeneration&&epoch===legacyDeleteEpoch)$('#legacyDeleteFeedback').textContent=error.uncertain?cafe.name+'의 삭제 결과를 확인하지 못했어요. 이미 삭제됐을 수 있으며, 다시 요청하려면 이름을 확인하고 삭제 버튼을 직접 눌러 주세요.':error.message;}
 finally{if(epoch===legacyDeleteEpoch){legacyDeleteBusy=false;renderLegacyControls();}}
};
$('#eraseMyChat').onclick=()=>{$('#eraseFeedback').textContent='';showDialog('eraseDialog');};
$('#confirmErase').onclick=async()=>{if(!selectedRegion||!authKnown||network.paused)return;const gen=selectionGeneration;$('#confirmErase').disabled=true;try{const result=await network.eraseOwn();if(gen!==selectionGeneration||!result)return;if(snapshot){snapshot.messages=snapshot.messages.filter(m=>!m.own);receiveSnapshot(snapshot);}$('#eraseDialog').close();toast('이 광장에 남아 있던 내 메시지를 모두 삭제했어요.');}catch(e){if(gen===selectionGeneration)$('#eraseFeedback').textContent=e.message;}finally{$('#confirmErase').disabled=false;}};
function pauseConnection(reason){autoJoin.pause();if(network.joining)autoJoin.hold();stopMobileMovement();setGestureTray(false);network.suspend(reason);scene?.pause?.();stopSound();}
function resumeConnection(){
 if(document.hidden||!navigator.onLine)return;
 network.resume();if(!zoneBusy&&!network.pendingTransition&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening'))scene?.resume?.();
 if(!network.sessionId&&selectedRegion&&!autoJoin.suppressed&&!autoJoin.blocked&&!autoJoin.attempted&&!network.joinRequest&&!network.outstandingJoin)network.select(selectedRegion.id);
 else autoJoin.observe(network.state);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseConnection('paused');else{resumeConnection();if(audioWanted)startSound();}});
window.addEventListener('offline',()=>pauseConnection('offline'));
window.addEventListener('online',resumeConnection);
window.addEventListener('pagehide',leaveForMap);
window.addEventListener('pageshow',event=>{if(event.persisted){selectionGeneration++;clearShared();network.resume();if(selectedRegion){autoJoin.select(selectedRegion.id);network.select(selectedRegion.id);}if(!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening'))scene?.resume?.();}});
window.addEventListener('popstate',()=>{resetNavigationUI();selectFromURL({historyMode:'none'});});
document.addEventListener('focusin',e=>{if(e.target.matches('input,textarea,select,[contenteditable]')){stopMobileMovement();scene?.cancelMovement?.();setGestureTray(false);}});
if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>document.documentElement.style.setProperty('--participation-height',$('#participationNotice').offsetHeight+'px')).observe($('#participationNotice'));
if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>document.documentElement.style.setProperty('--composer-height',$('#chatDock').offsetHeight+'px')).observe($('#chatDock'));
function updateKeyboardViewport(){const v=window.visualViewport,inputActive=document.activeElement===$('#chatInput'),covered=v?Math.max(0,innerHeight-v.height-v.offsetTop):0;document.body.classList.toggle('composer-keyboard',inputActive&&covered>120);document.documentElement.style.setProperty('--keyboard-inset',inputActive?covered+'px':'0px');document.documentElement.style.setProperty('--visible-height',(v?.height||innerHeight)+'px');}
window.visualViewport?.addEventListener('resize',updateKeyboardViewport);window.visualViewport?.addEventListener('scroll',updateKeyboardViewport);$('#chatInput').addEventListener('focus',updateKeyboardViewport);$('#chatInput').addEventListener('blur',updateKeyboardViewport);
// Mobile changes only the controls. It always uses the same scene and movement path.
const mobileLayout=window.matchMedia('(max-width:740px), (pointer:coarse) and (max-width:1100px), (max-height:500px) and (max-width:1100px)');
let mobileComposerOpen=false,mobileToolsOpen=false,stickPointer=null,stickOrigin=null;
const stickKeys=new Set(),stick=$('#moveStick');
function setMobileTools(open){mobileToolsOpen=open;document.body.classList.toggle('mobile-tools-open',open);$('#mobileToolsToggle').setAttribute('aria-expanded',String(open));if(open){stopMobileMovement();setGestureTray(false);}}
function setMobileComposer(open,{focus=false}={}){
 mobileComposerOpen=open;document.body.classList.toggle('mobile-composer-open',open);$('#mobileChatToggle').setAttribute('aria-expanded',String(open));
 if(open){
  stopMobileMovement();scene?.cancelMovement?.();setMobileTools(false);setGestureTray(false);
  if(focus){
   const input=$('#chatInput'),feedback=$('#chatFeedback');
   // Opening the mobile dock hides its launcher. Land on existing text rather
   // than a write action unless there is an editable live composer.
   const target=!$('#chatGuest').hidden?$('#chatGuest span'):
    network.pendingMessage&&feedback.textContent.trim()?feedback:
    network.state==='live'&&!input.disabled&&!input.readOnly?input:$('#chatDock');
   target.focus({preventScroll:true});
  }
 }
 else{if(document.activeElement===$('#chatInput'))$('#chatInput').blur();if(chatOpen)toggleChat(false);$('#mobileChatToggle').focus({preventScroll:true});}
 updateKeyboardViewport();
}
function stopMobileMovement(){
 const pointer=stickPointer;stickPointer=null;stickOrigin=null;stickKeys.clear();
 scene?.setMoveInput?.({x:0,z:0});$('#moveThumb').style.transform='translate(-50%,-50%)';stick.classList.remove('is-moving');
 if(pointer!==null&&stick.hasPointerCapture?.(pointer)){try{stick.releasePointerCapture(pointer);}catch{}}
}
function mobileMovementAvailable(){return mobileLayout.matches&&!!scene&&!sceneFailed&&!sceneStarting&&!document.hidden&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening')&&!document.body.classList.contains('composer-keyboard')&&document.activeElement!==$('#chatInput')&&!zoneBusy&&!network.pendingTransition;}
function updateStick(x,z){
 const length=Math.hypot(x,z),scale=length>1?1/length:1;x*=scale;z*=scale;
 // A small neutral area keeps resting thumbs from moving the avatar.
 const active=Math.hypot(x,z)>.12;scene?.setMoveInput?.(active?{x,z}:{x:0,z:0});
 $('#moveThumb').style.transform=`translate(calc(-50% + ${x*30}px),calc(-50% + ${z*30}px))`;stick.classList.toggle('is-moving',active);
}
stick.addEventListener('pointerdown',event=>{
 if(!mobileMovementAvailable()||stickPointer!==null||event.button>0)return;
 event.preventDefault();event.stopPropagation();setMobileTools(false);setGestureTray(false);scene.cancelMovement?.();scene.canvas?.focus?.({preventScroll:true});
 const rect=stick.getBoundingClientRect();stickOrigin={x:rect.left+rect.width/2,z:rect.top+rect.height/2};stickPointer=event.pointerId;
 try{stick.setPointerCapture?.(event.pointerId);}catch{}updateStick((event.clientX-stickOrigin.x)/36,(event.clientY-stickOrigin.z)/36);
});
stick.addEventListener('pointermove',event=>{if(event.pointerId!==stickPointer)return;event.preventDefault();if(!mobileMovementAvailable()){stopMobileMovement();return;}updateStick((event.clientX-stickOrigin.x)/36,(event.clientY-stickOrigin.z)/36);});
const finishStick=event=>{if(event.pointerId===stickPointer)stopMobileMovement();};
for(const type of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(type,finishStick);
for(const type of ['pointerup','pointercancel'])window.addEventListener(type,finishStick);
stick.addEventListener('keydown',event=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)||!mobileMovementAvailable())return;event.preventDefault();event.stopPropagation();stickKeys.add(event.key);updateStick(Number(stickKeys.has('ArrowRight'))-Number(stickKeys.has('ArrowLeft')),Number(stickKeys.has('ArrowDown'))-Number(stickKeys.has('ArrowUp')));});
stick.addEventListener('keyup',event=>{if(!stickKeys.has(event.key))return;event.preventDefault();event.stopPropagation();stickKeys.delete(event.key);updateStick(Number(stickKeys.has('ArrowRight'))-Number(stickKeys.has('ArrowLeft')),Number(stickKeys.has('ArrowDown'))-Number(stickKeys.has('ArrowUp')));});
stick.addEventListener('blur',stopMobileMovement);window.addEventListener('blur',stopMobileMovement);window.addEventListener('pagehide',stopMobileMovement);window.addEventListener('popstate',stopMobileMovement);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMobileMovement();});
document.addEventListener('pointerdown',event=>{if(!event.target.closest('#mobileMove,#sceneMount'))stopMobileMovement();if(mobileToolsOpen&&!event.target.closest('#roomToolbar,#mobileToolsToggle,.view-tools,#gestureTray'))setMobileTools(false);});
for(const link of $$('.world-switch a'))link.addEventListener('click',stopMobileMovement);
$('#mobileToolsToggle').onclick=()=>setMobileTools(!mobileToolsOpen);
$('#mobileChatToggle').onclick=()=>setMobileComposer(!mobileComposerOpen,{focus:true});$('#closeComposer').onclick=()=>setMobileComposer(false);$('#mobileHistoryToggle').onclick=()=>toggleChat();
document.addEventListener('keydown',event=>{if(event.key!=='Escape'||event.isComposing||composing||$('dialog[open]'))return;if(mobileToolsOpen){setMobileTools(false);$('#mobileToolsToggle').focus({preventScroll:true});}else if(mobileLayout.matches&&mobileComposerOpen){setMobileComposer(false);}});
function syncMobileLabels(){const label=mobileLayout.matches?'내 아바타 중심으로 보기':'처음 시점으로';$('#recenterButton').setAttribute('aria-label',label);$('#recenterButton').title=label;}
mobileLayout.addEventListener('change',()=>{stopMobileMovement();setMobileTools(false);syncMobileLabels();scene?.resize?.();updateKeyboardViewport();});
syncMobileLabels();
window.addEventListener('resize',()=>{stopMobileMovement();updateKeyboardViewport();});
updateKeyboardViewport();
function selectFromURL({historyMode='replace'}={}){const params=new URLSearchParams(location.search),key=params.get('cafe')||params.get('cafeId'),cafe=cafes.find(c=>c.key===key),region=cafe?regionForCafe(cafe):getRegion(params.get('region'))||getRegion(DEFAULT_REGION_ID);if(key&&!cafe)toast('등록된 카페를 찾지 못해 광장으로 안내해요.');return chooseRegion(region,{historyMode,zoneId:!cafe&&params.get('zone')===STUDY_ZONE_ID?STUDY_ZONE_ID:'plaza',destination:cafe||null});}
let catalogGeneration=0;
async function loadCatalog({initial=false,scenePromise=Promise.resolve()}={}){const token=++catalogGeneration,selectionToken=selectionGeneration,zoneToken=zoneRequest,walkToken=walkRequest,legacyEntry=!!new URLSearchParams(location.search).get('cafe')||!!new URLSearchParams(location.search).get('cafeId');$('#legacyRetryCatalog').hidden=true;$('#retryCatalog').hidden=true;$('#catalogLoadStatus').hidden=!legacyEntry;$('#catalogLoadStatus').textContent=legacyEntry?'이전 카페 링크 불러오는 중…':'';try{const response=await fetch('cafes.json',{cache:'no-cache',signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error();const data=await response.json();if(token!==catalogGeneration)return;cafes=(data.cafes||[]).filter(c=>typeof c.key==='string'&&typeof c.name==='string'&&regionForCafe(c));if(!cafes.length)throw new Error();if(selectionToken===selectionGeneration&&zoneToken===zoneRequest&&walkToken===walkRequest)await selectFromURL();if(token!==catalogGeneration)return;$('#catalogLoadStatus').hidden=true;$('#catalogLoadStatus').textContent='';if(initial)await scenePromise;}catch{if(token!==catalogGeneration)return;$('#catalogLoadStatus').hidden=!legacyEntry;$('#catalogLoadStatus').textContent=legacyEntry?'이전 카페 링크를 불러오지 못했어요. 가상 카페는 이용할 수 있어요.':'';$('#retryCatalog').hidden=!legacyEntry;$('#legacyRetryCatalog').hidden=false;renderChannels();}if(token===catalogGeneration)renderConnection(network.state);}
$('#retryCatalog').onclick=()=>loadCatalog();
$('#legacyRetryCatalog').onclick=async()=>{await loadCatalog();renderLegacyCafes();};
// Ordinary fresh visits start at East plaza. Consume explicit map or sign-in
// intent once, without restoring a session or a virtual indoor position.
function resetStartupLocation(){
 const params=new URLSearchParams(location.search),key=params.get('cafe')||params.get('cafeId');
 const entry=params.get('entry'),intent=entry==='map'||entry==='signin';
 const entryCafe=intent&&key&&regionForCafe(key)?key:null;
 const entryRegion=intent&&getRegion(params.get('region'));
 const path=entryCafe?'?cafe='+encodeURIComponent(entryCafe):'?region='+encodeURIComponent(entryRegion?.id||DEFAULT_REGION_ID);
 history.replaceState(null,'','/city/interior/'+path);
}
async function init(){resetStartupLocation();const scenePromise=initScene();const startupParams=new URLSearchParams(location.search);const regionPromise=chooseRegion(regionForCafe(startupParams.get('cafe')||startupParams.get('cafeId'))||getRegion(startupParams.get('region'))||getRegion(DEFAULT_REGION_ID),{historyMode:'none'});
 // The regional choice is set synchronously. The private availability read
 // and static café catalog can then proceed independently.
 await Promise.all([regionPromise,loadCatalog({initial:true,scenePromise})]);await scenePromise;if(!navigator.onLine)pauseConnection('offline');}
init();

// Optional real-cafe introduction stays in avatar settings, never in the chat composer.
const cafeProfile=initCafeProfile({getNickname:()=>nickname,onOpen(){
 entrySurfaceRevision++;stopMobileMovement();setMobileTools(false);setGestureTray(false);npcUI.clear();
 for(const open of $$('dialog[open]'))open.close();
 autoJoin.pause();scene?.pause?.();scene?.setJoystick?.({x:0,z:0});
},onClose(){
 if(!document.hidden&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening')&&!zoneBusy&&!network.pendingTransition){scene?.resume?.();$('#roomToolbar button')?.focus({preventScroll:true});}
 autoJoin.observe(network.state);
}});
const cafeProfileEntry=document.createElement('button');cafeProfileEntry.type='button';cafeProfileEntry.id='cafeProfileSettings';cafeProfileEntry.className='button secondary wide cafe-profile-entry';cafeProfileEntry.textContent='내 소개 키워드 · 선택 사항';cafeProfileEntry.onclick=()=>cafeProfile.open();
$('#avatarCustomizeDialog').insertBefore(cafeProfileEntry,$('#avatarCustomizeDialog .avatar-switch'));
$('#peopleSoloGreeting').onclick=beginSoloGreeting;
$('#peopleProposalInbox').onclick=openPeopleProposalInbox;
roomPhone=initRoomPhone({onPeople:beginPeopleEntry,canOpenPeople:canBeginPeopleEntry,onGreet:beginRegionalGreeting,onMap:leaveForPhoneDestination,onMemo:()=>openLocationMemo(),getSeats:()=>getZoneSeats(currentZone),getRegionId:()=>selectedRegion?.id,onSeat:id=>{if(scene)scene.moveToSeat?.(id);else toast('좌석 이동은 3D 화면에서 이용할 수 있어요.');},beforeOpen(){globalThis.dispatchEvent?.(new Event('plaza-memo-cancel'));stopMobileMovement();scene?.cancelMovement?.();setMobileTools(false);setGestureTray(false);}});
roomPhone.updatePresence(roomPresence(network.state));

document.addEventListener('room-phone-open',()=>{autoJoin.pause();scene?.pause?.();entrySurfaceRevision++;});
document.addEventListener('room-phone-close',()=>{autoJoin.observe(network.state);if(!document.hidden&&!$('dialog[open]')&&!document.body?.classList?.contains('room-phone-open')&&!document.body?.classList?.contains('memo-opening')&&!zoneBusy&&!network.pendingTransition)scene?.resume?.();});

// One shared note composer, in this document. Virtual avatar poses never enter it.
function pauseForMemo(){
 for(const control of $$('#roomStage,#roomToolbar,.view-tools,#mobileMove,.portal-controls,.location-bar,#destinationCard'))control.inert=true;
 autoJoin.pause();stopMobileMovement();stopFallbackEmote();setMobileTools(false);setGestureTray(false);
 scene?.cancelMovement?.();scene?.pause?.();
}
function resumeAfterMemo(){
 if(!community?.isOpen)for(const control of $$('#roomStage,#roomToolbar,.view-tools,#mobileMove,.portal-controls,.location-bar,#destinationCard'))control.inert=false;
 if(document.hidden||!navigator.onLine||$('dialog[open]')||document.body.classList.contains('room-phone-open')||document.body?.classList?.contains('memo-opening')||zoneBusy||network.pendingTransition)return;
 scene?.resume?.();autoJoin.observe(network.state);
}
async function loadLocationMemo(){
 if(!communityLoad)communityLoad=import('../community.js').then(module=>{
  community=module.community;
  community.configure({allowBuilding:false,hideLauncher:true,audience:'owner-private',returnTo:canonicalPath()});
  return community;
 }).catch(error=>{communityLoad=null;throw error;});
 return communityLoad;
}
async function openLocationMemo(){
 if(memoOpening)return;
 memoOpening=true;entrySurfaceRevision++;const epoch=++memoOpenEpoch;document.body.classList.add('memo-opening');pauseForMemo();
 try{
  const memo=await loadLocationMemo();
  // The phone or navigation may have superseded the async opening.
  if(!memoOpening||epoch!==memoOpenEpoch)return;
  for(const d of $$('dialog[open]'))d.close();
  memo.configure({allowBuilding:false,hideLauncher:true,audience:'owner-private',returnTo:canonicalPath()});
  $('#roomMemoButton').focus({preventScroll:true});memo.open();
 }catch{toast('위치 한마디를 열지 못했어요. 다시 눌러 주세요.');}
 finally{if(epoch===memoOpenEpoch){memoOpening=false;document.body.classList.remove('memo-opening');if(!community?.isOpen)resumeAfterMemo();}}
}
$('#roomMemoButton').onclick=openLocationMemo;
window.addEventListener('pangyo-community-open',pauseForMemo);
window.addEventListener('pangyo-community-close',resumeAfterMemo);
// Authentication loss invalidates both views, but never echoes endlessly.
window.addEventListener('pangyo-auth-required',()=>{
 if(network.state==='guest')return;
 authKnown=false;autoJoin.pause();network.handleError({status:401,message:'다시 로그인해 주세요.'});
});

window.addEventListener('plaza-memo-cancel',()=>{memoOpening=false;memoOpenEpoch++;document.body.classList.remove('memo-opening');community?.close({restoreFocus:false});if(!community?.isOpen)resumeAfterMemo();});
