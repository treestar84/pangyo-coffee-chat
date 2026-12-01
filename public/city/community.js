import {AREAS,STATUSES,nearestArea} from './status-areas.js';
import {noteAge,visibleNotes,noteColors,RequestEpoch} from './postit-state.js';
import {buildingLabel,tetherPath,eligibleMove,filterBuildings,movePayload} from './memo-anchor.js';

const $=s=>document.querySelector(s);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
let notes=[],offset=0,busy=false,available=false,lastRefresh=0,geoToken=0,expiryTimer,sessionEpoch=0,authRequired=false;
let selectedArea=null,selectedNote=null,collectionArea=null,collectionAnchor=null,lastTrigger=null,readerControlsKey=null;
let buildingAPI=null,selectedBuilding=null,moveNoteId=null,anchorDrag=null,flowEpoch=0,pendingWrite=null,pendingReadMutation=false,inflightWrite=null,inflightReadMutation=false;
let allowBuilding=true,suppressCloseFocus=false;
const PRESETS=['커피 한 잔의 여유 ☕','잠깐 쉬어 가요 🌿','판교에 인사 남겨요 👋'];
const tethers=new Map(),handles=new Map(),pins=new Map();
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)'),requestEpoch=new RequestEpoch();
const reactions={wave:'🙌',leaf:'🌿',coffee:'☕'};
const launcher=el('div','memo-launcher'),create=el('button','memo-create','위치 + 한마디');
create.id='communityButton';create.setAttribute('aria-haspopup','dialog');
const browse=el('button','memo-browse','메모 보기');browse.id='memoBrowse';
launcher.append(create);document.body.append(launcher);
const world=el('div','memo-world');world.id='memoWorld';world.setAttribute('aria-label','건물에 연결된 메모지');document.body.append(world);
const dialog=el('dialog','memo-dialog');dialog.id='communityDialog';dialog.setAttribute('aria-labelledby','memoTitle');
dialog.innerHTML=`<div class="memo-top"><h2 id="memoTitle">메모 한 장</h2><button id="memoClose" type="button" aria-label="메모 닫기">×</button></div>
<p id="memoFeedback" role="status" aria-live="polite"></p>
<a id="memoSignIn" class="visitor-signin" href="/signin-with-chatgpt?return_to=%2Fcity%2Findex.html" target="_top" hidden>ChatGPT로 로그인</a>
<section id="memoCompose"><form id="memoForm">
<div id="memoCoarsePicker"><div class="memo-area"><span id="memoAreaLabel">넓은 구역 선택</span><button type="button" id="memoChangeArea">구역 선택</button><button type="button" id="memoLocate" aria-describedby="memoDisclosure">현재 위치로 구역 찾기</button></div><label id="memoAreaPicker">구역<select id="memoArea"><option value="">구역 선택</option></select></label></div>
<p id="memoDisclosure" class="memo-disclosure">동네 구역만 · 정확한 GPS는 전송 안 함<br>24시간 · 로그인한 방문자에게 공유<span id="memoAudience"></span></p>
<div id="memoDraft"><div id="memoPresets" class="memo-presets" role="group" aria-label="한마디 후보"></div><label for="memoText" class="memo-write-label">직접 쓰기</label><textarea id="memoText" rows="2" placeholder="나만의 한마디 · 80자 이내" aria-label="메모 내용, 80자 이내" aria-describedby="memoDisclosure memoConsentLabel" maxlength="320" autocomplete="off"></textarea><div class="memo-meta"><span id="memoCount">0 / 80</span></div></div>
<div id="memoSavedPaper" class="memo-saved-paper" hidden></div>
<details id="memoBuildingPicker" hidden><summary>건물 직접 선택</summary><label for="memoBuildingSearch">건물 검색</label><input id="memoBuildingSearch" type="search" placeholder="이름 또는 지도 ID" autocomplete="off"><label for="memoBuilding">건물 선택</label><select id="memoBuilding"><option value="">건물 선택</option></select></details>
<p id="memoBuildingLabel" aria-live="polite" tabindex="-1" hidden></p><p id="memoConsentLabel" class="memo-consent" hidden></p>
<div id="memoInlineActions"><button id="memoPost" class="memo-primary" type="submit" disabled>멈춰서 구역·한마디 공유</button><button id="memoSkip" class="memo-text-button" type="button">나중에</button></div>
<button id="memoCheckRetry" class="memo-text-button" type="button" hidden>저장 결과 확인</button><p id="memoService" class="memo-service" role="status" aria-live="polite"></p></form></section>
<section id="memoCollection" class="hidden"><div id="memoList"></div><button id="memoRefresh" class="memo-text-button">새로고침 ↻</button></section>
<section id="memoInspect" class="hidden"><div id="memoInspectPaper" class="memo-inspect-paper"></div><details id="memoActions" class="memo-reader-menu"><summary aria-label="메모 더 보기">⋯</summary><div class="memo-reader-menu-content"><p id="memoReaderMeta"></p><div id="memoReactions"></div><div id="memoAnchorActions"></div><div id="memoSafety"></div><button id="memoReaderStack" type="button">같은 곳 메모</button><button id="memoReaderBrowse" type="button">전체 메모</button></div></details><button id="memoReaderRetry" class="memo-text-button" type="button" hidden>결과 확인</button></section>
<details class="memo-info"><summary>안내</summary><p>새 메모: 로그인한 방문자에게 공유. 이전 “나만 보기” 메모는 비공개로 유지돼요.</p><p>“현재 위치로 구역 찾기”를 누를 때 한 번 위치를 확인해 기기에서 넓은 구역으로 바꿔요. GPS 좌표는 저장·전송하지 않아요. 직접 구역 선택도 가능해요. 건물 연결은 이름·ID를 확인하고 완료하며 방문·거주 인증이 아니에요. 구역 메모는 실제 위치가 아닌 구역 중심에 표시돼요.</p><p>개인정보는 적지 마세요. 만남·동승·운전 중 사용은 지원하지 않으며 필터는 위험한 내용을 모두 막지 못해요.</p><p>만료 시 숨겨지며 서버 정리는 다음 로그인 사용자의 정상 조회·변경 때 이루어져요. 직접 삭제 성공 시 서버에서 지워져요. 백업·보안 로그는 별도일 수 있어요.</p><p>로그인 ID는 소유권·반응 중복 방지·작성자 숨김에 사용하며 이름·연락처는 공개하지 않아요. 요청 제한용 5분 기록도 다음 로그인 사용자의 정상 조회·변경 때 정리해요. 신고는 내 화면에서 숨기며 실시간 검토는 없어요.</p><div class="memo-manage"><button id="memoUnhide" type="button">숨긴 작성자 초기화</button><button id="memoErase" type="button">내 메모 데이터 삭제</button></div></details>`;
document.body.append(dialog);dialog.insertBefore(browse,dialog.querySelector('.memo-info'));
for(const area of AREAS){const o=el('option','',area.name);o.value=area.id;$('#memoArea').append(o)}

for(const text of PRESETS){const preset=button(text,()=>{if(busy||pendingWrite)return;$('#memoText').value=text;$('#memoText').dispatchEvent(new Event('input'));},'memo-preset');$('#memoPresets').append(preset)}

function now(){return Date.now()+offset}
function isReader(){return dialog.open&&dialog.classList.contains('memo-sticky-reader')}
function isEditor(){return dialog.open&&dialog.classList.contains('memo-sticky-editor')}
function feedback(text,error=false){$('#memoFeedback').textContent=text;$('#memoFeedback').classList.toggle('error',error)}
function left(expires,created){const duration=Math.max(0,expires-created),remaining=Math.min(expires-now(),duration);const m=Math.ceil(Math.max(0,remaining)/60000);return m<1?'곧 사라져요':m<60?m+'분 뒤 사라져요':Math.ceil(m/60)+'시간 뒤 사라져요'}
function uncertainError(message){const error=new Error(message);error.uncertain=true;return error}
async function api(path='',method='GET',data){
 if(method==='DELETE'&&data===undefined)data={};let response;
 try{response=await fetch('/api/status'+path,{method,credentials:'same-origin',cache:'no-store',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(12000)})}
 catch{if(method!=='GET')throw uncertainError('저장 결과가 아직 불확실해요. 다시 보내기 전에 결과를 확인해 주세요.');throw new Error('메모를 불러오지 못했어요. 다시 시도해 주세요.')}
 let dataOut;try{dataOut=await response.json()}catch{const error=uncertainError(response.status===401?'로그인하면 메모를 볼 수 있어요.':response.status===403?'이 메모에 접근할 수 없어요.':'결과를 확인하지 못했어요. 다시 확인해 주세요.');error.status=response.status;error.uncertain=method!=='GET'&&(response.ok||response.status>=500);throw error}
 if(!response.ok){const error=new Error(response.status===401?'로그인하면 메모를 남길 수 있어요.':typeof dataOut.error==='string'?dataOut.error:dataOut.error?.message||'요청을 완료하지 못했어요.');error.status=response.status;error.uncertain=method!=='GET'&&response.status>=500;throw error}
 return dataOut;
}
function clearSession(required=false,preserveLocation=false){
 sessionEpoch++;requestEpoch.invalidate();if(!preserveLocation)geoToken++;flowEpoch++;available=false;authRequired=required;notes=[];pendingWrite=pendingWrite||inflightWrite;pendingReadMutation=pendingReadMutation||inflightReadMutation;inflightWrite=null;inflightReadMutation=false;busy=false;cancelDrag();selectedBuilding=null;buildingAPI?.highlight?.(null);for(const id of ['memoSavedPaper','memoInspectPaper','memoReaderMeta','memoReactions','memoAnchorActions','memoSafety','memoBuildingLabel'])$('#'+id).replaceChildren();readerControlsKey=null;$('#memoActions').hidden=true;$('#memoActions').open=false;render();updateAction();
 if(required){$('#memoService').textContent='메모는 로그인 후 이용할 수 있어요.';feedback('메모는 로그인 후 이용할 수 있어요.',true)}
}
function loseAuth(){clearSession(true);dispatchEvent(new Event('pangyo-auth-required'))}
addEventListener('pangyo-auth-required',()=>{if(!authRequired)clearSession(true)});
function updateAction(){
 $('#memoSignIn').hidden=!authRequired;$('#memoUnhide').disabled=busy||!available;$('#memoErase').disabled=busy||!available;
 const moving=!!moveNoteId,note=moving?notes.find(n=>n.id===moveNoteId):null;
 $('#memoReaderRetry').hidden=!pendingReadMutation&&available;$('#memoReaderRetry').disabled=busy;
 $('#memoPost').disabled=busy||!available||!!pendingWrite||(moving?(!selectedBuilding||!eligibleMove(note,now())):!selectedArea);
 $('#memoPost').hidden=moving&&!selectedBuilding;
 $('#memoSkip').disabled=busy;$('#memoCheckRetry').hidden=!pendingWrite&&available;$('#memoCheckRetry').disabled=busy;$('#memoCheckRetry').textContent=pendingWrite?'저장 결과 확인':'다시 불러오기';
 $('#memoLocate').disabled=busy;$('#memoChangeArea').disabled=busy;
 $('#memoArea').disabled=busy;$('#memoText').readOnly=busy;for(const preset of $('#memoPresets').children)preset.disabled=busy||!!pendingWrite;
 $('#memoBuildingSearch').disabled=busy;$('#memoBuilding').disabled=busy;
}
async function refresh(quiet=false,force=false){
 if(busy&&!force)return false;const request=requestEpoch.next();
 try{const data=await api();if(!requestEpoch.current(request))return false;
  if(!Array.isArray(data.notes))throw new Error('메모 목록을 확인하지 못했어요. 다시 시도해 주세요.');
  const recovering=!available;notes=visibleNotes(data.notes,data.serverTime||Date.now());offset=(data.serverTime||Date.now())-Date.now();available=true;authRequired=false;$('#memoService').textContent='';lastRefresh=Date.now();if(!quiet||(recovering&&isReader()&&!pendingReadMutation))feedback('');render();updateAction();return true;
 }catch(error){if(!requestEpoch.current(request))return false;available=false;$('#memoService').textContent=error.message;if(error.status===401||error.status===403)loseAuth();if(!quiet||isReader())feedback(error.message,true);updateAction();return false}
}
function section(name,title){
 const composing=name==='Compose';browse.hidden=name==='Collection'||name==='Inspect';dialog.querySelector('.memo-info').hidden=composing||name==='Inspect';
 $('#memoTitle').textContent=title;for(const key of ['Compose','Collection','Inspect'])$('#memo'+key).classList.toggle('hidden',key!==name);dialog.scrollTop=0;
}
function show(name,title){
 const composing=name==='Compose',reading=name==='Inspect';if(!dialog.open||(!dialog.contains(document.activeElement)&&document.activeElement!==document.body))lastTrigger=document.activeElement;
 if(dialog.open)dialog.close();section(name,title);dialog.classList.toggle('memo-sticky-editor',composing);dialog.classList.toggle('memo-sticky-reader',reading);document.body.classList.toggle('memo-editing',composing);document.body.classList.toggle('memo-reading',reading);$('#memoActions').open=false;if(!reading){dialog.style.backgroundColor='';dialog.style.removeProperty('--wear');dialog.removeAttribute('data-age');dialog.classList.remove('latest')}
 if(composing||reading){dialog.removeAttribute('aria-modal');dialog.show()}else{dialog.setAttribute('aria-modal','true');dialog.showModal()}
 dispatchEvent(new Event('pangyo-community-open'));
 if(!composing)$('#memoClose').focus();
}
function buildingOptions(){
 const select=$('#memoBuilding'),records=filterBuildings(buildingAPI?.list?.()||[],$('#memoBuildingSearch').value);
 select.replaceChildren(new Option(records.length?'건물 선택':'일치하는 건물이 없어요',''));
 for(const b of records)select.append(new Option(buildingLabel(b),b.id));
 if(selectedBuilding&&!records.some(b=>b.id===selectedBuilding.id))select.append(new Option(buildingLabel(selectedBuilding),selectedBuilding.id));select.value=selectedBuilding?.id||'';
}
function chooseBuilding(building){
 // Only canonical registry records may become a staged exact-location target.
 selectedBuilding=building?.id?buildingAPI?.get?.(building.id)||null:null;
 buildingAPI?.highlight?.(selectedBuilding);
 const note=notes.find(n=>n.id===moveNoteId),privateNote=note?.visibility!=='site';
 dialog.dataset.stage=selectedBuilding?'target':'ready';$('#memoBuildingLabel').hidden=!selectedBuilding;
 $('#memoBuildingLabel').textContent=selectedBuilding?buildingLabel(selectedBuilding):'';
 $('#memoConsentLabel').hidden=false;$('#memoConsentLabel').textContent=selectedBuilding?
  (privateNote?'기존 나만 보기 유지':'건물 ID · 로그인한 방문자에게 공유'):
  '꼬리를 건물로 끌어 연결';
 $('#memoPost').textContent=privateNote?'멈춰서 나만 보기로 연결':'멈춰서 연결·공유';
 $('#memoSkip').textContent=selectedBuilding?'연결 취소':note?.buildingId?'그대로 둘게요':'구역에 둘게요';buildingOptions();updateAction();
}
function focusBuildingAction(){const post=$('#memoPost');if(!post.disabled&&!post.hidden)post.focus();else $('#memoBuildingLabel').focus()}
function selectArea(area){
 selectedArea=area;$('#memoArea').value=area?.id||'';$('#memoAreaLabel').textContent=area?area.name:'넓은 구역 선택';
 $('#memoChangeArea').textContent=area?'바꾸기':'구역 선택';$('#memoAreaPicker').hidden=!!area;
 updateAction();
}
function locate(){
 if(busy||moveNoteId)return;const token=++geoToken;selectArea(null);$('#memoAreaPicker').hidden=true;$('#memoAreaLabel').textContent='구역 확인 중…';
 const fallback=message=>{if(token!==geoToken||!isEditor()||moveNoteId)return;selectArea(null);feedback(message)};
 if(!navigator.geolocation){fallback('위치를 확인할 수 없어요. 구역을 직접 골라 주세요.');return}
 navigator.geolocation.getCurrentPosition(position=>{
  if(token!==geoToken||!isEditor()||moveNoteId)return;
  const area=nearestArea(position.coords.latitude,position.coords.longitude,position.coords.accuracy);
  if(area){selectArea(area);feedback('');$('#memoText').focus()}else fallback('지정 구역 밖이거나 위치가 흐릿해요. 직접 구역을 골라 주세요.');
 },()=>fallback('위치 허용 없이도 구역을 골라 남길 수 있어요.'),{enableHighAccuracy:false,timeout:8000,maximumAge:0});
}
function compose(building=null,noteId=null){
 if(busy||noteId&&!allowBuilding)return;if(noteId&&!eligibleMove(notes.find(n=>n.id===noteId),now()))return;
 cancelDrag();geoToken++;flowEpoch++;moveNoteId=noteId;show('Compose',noteId?'메모 한 장':'위치 + 한마디');
 $('#memoDraft').hidden=!!noteId;$('#memoSavedPaper').hidden=!noteId;$('#memoCoarsePicker').hidden=!!noteId;$('#memoBuildingPicker').hidden=!noteId;
 $('#memoBuildingPicker').open=false;$('#memoBuildingSearch').value='';$('#memoText').required=!noteId;
 $('#memoDisclosure').hidden=!!noteId;$('#memoBuildingLabel').hidden=true;
 if(noteId){paperContents(notes.find(n=>n.id===noteId),$('#memoSavedPaper'));chooseBuilding(building);feedback('');}
 else{selectedBuilding=null;buildingAPI?.highlight?.(null);dialog.dataset.stage='writing';selectArea(selectedArea);$('#memoConsentLabel').textContent='';$('#memoConsentLabel').hidden=true;$('#memoPost').textContent='멈춰서 구역·한마디 공유';$('#memoSkip').textContent='취소';feedback(pendingWrite?'앞선 저장 결과를 먼저 확인해 주세요.':'');$('#memoPresets').children[0]?.focus();}
 updateAction();refresh(true);
}
function readyNote(id){
 if(!allowBuilding){inspect(id);feedback('공유했어요 · 24시간 뒤 사라져요.');return}

 moveNoteId=id;geoToken++;$('#memoDraft').hidden=true;$('#memoSavedPaper').hidden=false;$('#memoCoarsePicker').hidden=true;$('#memoDisclosure').hidden=true;$('#memoText').required=false;$('#memoBuildingPicker').hidden=false;$('#memoBuildingPicker').open=false;
 const note=notes.find(n=>n.id===id);if(note)paperContents(note,$('#memoSavedPaper'));$('#memoTitle').textContent='메모 한 장';chooseBuilding(null);
 feedback('');
}
function restoreFocus(){
 for(const target of [lastTrigger,create,$('#phoneDock')]){
  if(!target?.isConnected||target.closest('[inert]')||getComputedStyle(target).visibility==='hidden'||!target.getClientRects().length)continue;
  target.focus();if(document.activeElement===target)return;
 }
}
create.onclick=()=>compose();$('#memoLocate').onclick=locate;
addEventListener('pangyo-pocket-open',()=>{if((isEditor()||isReader())&&!busy)dialog.close()});
$('#memoChangeArea').onclick=()=>{if(busy)return;geoToken++;$('#memoAreaPicker').hidden=false;$('#memoArea').focus()};
$('#memoArea').onchange=()=>{if(busy)return;geoToken++;selectArea(AREAS.find(a=>a.id===$('#memoArea').value)||null);feedback('')};
browse.onclick=()=>{if(busy)return;cancelDrag();moveNoteId=null;flowEpoch++;collectionArea=null;collectionAnchor=null;show('Collection','동네 메모지');render();refresh()};
$('#memoClose').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{if(dialog.open)return;cancelDrag();buildingAPI?.highlight?.(null);geoToken++;flowEpoch++;moveNoteId=null;selectedBuilding=null;document.body.classList.remove('memo-editing','memo-reading');dispatchEvent(new Event('pangyo-community-close'));$('#memoActions').open=false;selectedNote=null;const closedEpoch=flowEpoch,skipFocus=suppressCloseFocus;suppressCloseFocus=false;requestAnimationFrame(()=>requestAnimationFrame(()=>{const active=document.activeElement;if(!skipFocus&&!dialog.open&&flowEpoch===closedEpoch&&(active===document.body||dialog.contains(active)||active===lastTrigger))restoreFocus()}))});
$('#memoBuildingSearch').oninput=()=>{if(busy)return;chooseBuilding(null);feedback('')};
$('#memoBuilding').onchange=()=>{if(busy)return;chooseBuilding(buildingAPI?.get?.($('#memoBuilding').value)||null);feedback('');if(selectedBuilding){$('#memoBuildingPicker').open=false;focusBuildingAction()}};
$('#memoText').oninput=()=>{for(const preset of $('#memoPresets').children)preset.setAttribute('aria-pressed',preset.textContent===$('#memoText').value);const n=Array.from($('#memoText').value).length;$('#memoCount').textContent=n+' / 80';$('#memoCount').classList.toggle('error',n>80)};
$('#memoSkip').onclick=()=>{if(busy)return;if(moveNoteId&&selectedBuilding){chooseBuilding(null);feedback('건물 연결을 취소했어요.');}else dialog.close()};
function clearSavedDraft(write){if($('#memoText').value.trim().normalize('NFC')===write.note){$('#memoText').value='';$('#memoText').dispatchEvent(new Event('input'))}}
function validCreatedNote(note,write){return note&&typeof note.id==='string'&&!write.beforeIds.includes(note.id)&&note.own===true&&note.visibility==='site'&&note.areaId===write.areaId&&!note.buildingId&&note.note===write.note&&Number.isFinite(note.createdAt)&&Number.isFinite(note.expiresAt)&&note.expiresAt>now()&&note.expiresAt-note.createdAt===write.ttlHours*3600000}
$('#memoForm').onsubmit=async event=>{
 event.preventDefault();if(busy||pendingWrite||!isEditor())return;
 const moving=moveNoteId,building=selectedBuilding,note=$('#memoText').value.trim().normalize('NFC'),area=selectedArea,ttlHours=24,token=flowEpoch,session=sessionEpoch;
 if(moving&&(!building||!eligibleMove(notes.find(n=>n.id===moving),now()))){feedback('연결할 건물을 골라 주세요. 만료된 메모는 연결할 수 없어요.',true);return}
 if(!moving&&(!area||!note||Array.from(note).length>80)){feedback(!area?'구역을 골라 주세요.':'메모를 1~80자로 적어 주세요.',true);return}
 if(!available){const refreshed=await refresh();if(!refreshed||!available||busy||pendingWrite||token!==flowEpoch||!isEditor())return}
 if(busy||pendingWrite||token!==flowEpoch||!isEditor())return;
 if(moving&&(moveNoteId!==moving||selectedBuilding?.id!==building.id||!eligibleMove(notes.find(n=>n.id===moving),now())))return;
 if(!moving&&(selectedArea?.id!==area.id||$('#memoText').value.trim().normalize('NFC')!==note))return;
 const write=moving?{kind:'move',id:moving,buildingId:building.id}:{kind:'create',note,areaId:area.id,ttlHours,beforeIds:notes.map(n=>n.id)};
 const payload=moving?movePayload(building,true):{areaId:write.areaId,status:'rest',note,ttlHours:write.ttlHours,share:true,stopped:true,visibility:'site'};
 inflightWrite=write;busy=true;geoToken++;requestEpoch.invalidate();updateAction();feedback(moving?'연결하는 중…':'공유하는 중…');
 try{
  const saved=await api(moving?'/notes/'+encodeURIComponent(moving)+'/move':'/notes','POST',payload);if(session!==sessionEpoch)return;requestEpoch.invalidate();
  if(moving){
   if(saved.note?(saved.note.id!==moving||saved.note.buildingId!==building.id):saved.ok!==true||saved.buildingId!==building.id)throw uncertainError('연결 결과를 확인하지 못했어요. 저장 결과를 확인해 주세요.');
   notes=notes.map(n=>n.id===moving&&eligibleMove(n,now())?{...n,buildingId:building.id,buildingName:building.name}:n);
   if(token===flowEpoch&&isEditor()){dialog.close();dispatchEvent(new CustomEvent('pangyo-building-focus',{detail:building.id}));}
  }else{
   if(!validCreatedNote(saved.note,write))throw uncertainError('공유 결과를 확인하지 못했어요. 저장 결과를 확인해 주세요.');
   notes=[saved.note,...notes.filter(n=>n.id!==saved.note.id)];clearSavedDraft(write);
   if(token===flowEpoch&&isEditor()){readyNote(saved.note.id);dispatchEvent(new CustomEvent('pangyo-area-focus',{detail:write.areaId}));}
  }
  render();await refresh(true,true);
 }catch(error){if(session!==sessionEpoch)return;if(error.status===401||error.status===403){inflightWrite=null;loseAuth();}else if(error.uncertain)pendingWrite=write;feedback(error.message,true);}
 finally{if(session===sessionEpoch){inflightWrite=null;busy=false;updateAction();}if(!moving&&token===flowEpoch&&isEditor()&&moveNoteId)$('#memoSkip').focus();}
};
$('#memoCheckRetry').onclick=async()=>{
 if(busy)return;if(!pendingWrite){await refresh();return}const write=pendingWrite,token=flowEpoch,session=sessionEpoch;busy=true;requestEpoch.invalidate();updateAction();feedback('저장된 메모를 확인하는 중…');
 try{
  if(!await refresh(true,true)){if(session!==sessionEpoch)return;feedback('아직 확인하지 못했어요. 글은 남겨 두었어요. 다시 결과를 확인해 주세요.',true);return}
  const found=write.kind==='create'?notes.find(n=>validCreatedNote(n,write)):notes.find(n=>n.id===write.id&&n.buildingId===write.buildingId&&eligibleMove(n,now()));
  pendingWrite=null;
  if(found){
   if(write.kind==='create'){clearSavedDraft(write);if(token===flowEpoch&&isEditor())readyNote(found.id)}
   else if(token===flowEpoch&&isEditor()&&moveNoteId===write.id){dialog.close();dispatchEvent(new CustomEvent('pangyo-building-focus',{detail:write.buildingId}));}
   else feedback('앞선 건물 연결이 저장된 것을 확인했어요.');
  }else feedback('목록에서 저장을 확인하지 못했어요. 내용을 확인한 뒤 다시 완료할 수 있어요. 중복이 보이면 삭제해 주세요.',true);
 }finally{if(session===sessionEpoch){busy=false;updateAction();}if(write.kind==='create'&&token===flowEpoch&&isEditor()&&notes.some(n=>n.id===moveNoteId&&validCreatedNote(n,write)))$('#memoSkip').focus();}
};

function button(text,fn,cls=''){const b=el('button',cls,text);b.type='button';b.onclick=fn;return b}
function paperContents(n,paper){const area=AREAS.find(a=>a.id===n.areaId);paper.replaceChildren();paper.append(el('small','memo-paper-area',n.buildingId?buildingLabel({id:n.buildingId,name:n.buildingName}):area?.name||'선택한 구역'),el('p','memo-paper-note',n.note||STATUSES[n.status]||'한마디'),el('span','memo-paper-time',(n.visibility==='site'?(n.own?'내 공유 메모 · ':'공유 메모 · '):'나만 보기 · 이전 메모 · ')+left(n.expiresAt,n.createdAt)))}
function stylePaper(n,paper,index,worldPaper=false){const age=noteAge(n,now());paper.style.backgroundColor=noteColors(age.progress,index===0&&age.fresh);paper.style.setProperty('--wear',age.progress);paper.classList.toggle('latest',index===0&&age.fresh);if(worldPaper)paper.style.opacity=age.opacity;paper.setAttribute('data-age',age.progress.toFixed(3))}
function openArea(areaId,anchor=null){if(busy)return;moveNoteId=null;flowEpoch++;collectionArea=areaId;collectionAnchor=anchor;show('Collection',(AREAS.find(a=>a.id===areaId)?.name||'동네')+' · 메모');render();refresh(true)}
function render(){
 clearTimeout(expiryTimer);notes=visibleNotes(notes,now());if(notes.length)expiryTimer=setTimeout(render,Math.max(25,Math.min(...notes.map(n=>n.expiresAt-now()))+25));
 browse.textContent='동네 한마디 보기 · '+notes.length;const list=$('#memoList');list.replaceChildren();
 if(!notes.some(n=>(!collectionArea||n.areaId===collectionArea)&&(!collectionAnchor||(n.buildingId||n.areaId)===collectionAnchor)))list.append(el('p','memo-empty',available?'아직 메모가 없어요.':authRequired?'로그인하면 동네 메모를 볼 수 있어요.':'메모를 불러오지 못했어요. 새로고침해 주세요.'));
 for(const [i,n]of notes.entries()){
  const p=button('',()=>inspect(n.id),'memo-list-paper');paperContents(n,p);stylePaper(n,p,i);if((!collectionArea||n.areaId===collectionArea)&&(!collectionAnchor||(n.buildingId||n.areaId)===collectionAnchor))list.append(p);
  let pin=pins.get(n.id);
  if(!pin){pin=button('',()=>{inspect(n.id)},'memo-pin');pin.style.display='none';world.append(pin);pins.set(n.id,pin);addAnchor(n)}
  paperContents(n,pin);const group=notes.filter(item=>(item.buildingId||item.areaId)===(n.buildingId||n.areaId));
  if(group.length>1&&group[0]?.id===n.id)pin.append(el('span','memo-stack-count',group.length+'장'));
  stylePaper(n,pin,i,true);pin.setAttribute('aria-label',(n.note||STATUSES[n.status])+(group.length>1&&group[0]?.id===n.id?' · 같은 곳 '+group.length+'장':'')+' · '+(n.buildingId?buildingLabel({id:n.buildingId,name:n.buildingName}):AREAS.find(a=>a.id===n.areaId)?.name||''));
 }
 for(const [id,pin]of pins)if(!notes.some(n=>n.id===id)){if(anchorDrag?.id===id)cancelDrag();pin.remove();pins.delete(id);tethers.get(id)?.remove();tethers.delete(id);handles.get(id)?.remove();handles.delete(id)}
 if(moveNoteId){const note=notes.find(n=>n.id===moveNoteId);if(eligibleMove(note,now()))paperContents(note,$('#memoSavedPaper'));else{cancelDrag();selectedBuilding=null;buildingAPI?.highlight?.(null);$('#memoSavedPaper').replaceChildren(el('p','memo-paper-note','이 메모는 사라졌어요.'));$('#memoBuildingPicker').hidden=true;$('#memoBuildingLabel').hidden=true;$('#memoConsentLabel').textContent='만료되었거나 더 이상 접근할 수 없는 메모예요.';$('#memoSkip').textContent='닫기';feedback('메모가 만료되었거나 삭제되어 연결할 수 없어요.',true)}}
 if(selectedNote&&isReader())inspect(selectedNote,false);
 updateAction();
}
async function mutate(path,method,data,success){
 if(busy||pendingReadMutation||authRequired)return;const token=flowEpoch,session=sessionEpoch;inflightReadMutation=true;busy=true;requestEpoch.invalidate();updateAction();
 try{await api(path,method,data);if(session!==sessionEpoch)return;requestEpoch.invalidate();const detached=path.match(/^\/notes\/([^/]+)\/detach$/);if(detached)notes=notes.map(n=>n.id===decodeURIComponent(detached[1])?{...n,buildingId:null,buildingName:null}:n);const changed=path.match(/^\/notes\/([^/]+)(?:\/(report|block|reaction))?$/);if(changed&&(method==='DELETE'||['report','block'].includes(changed[2])))notes=notes.filter(n=>n.id!==decodeURIComponent(changed[1]));if(changed?.[2]==='block')notes=[];if(changed?.[2]==='block'||path==='/blocks')dispatchEvent(new Event('pangyo-author-visibility-change'));if(path==='/mine')notes=notes.filter(n=>!n.own);render();const refreshed=await refresh(true,true);if(token===flowEpoch)feedback(refreshed?success:success+' 목록은 다시 확인해 주세요.');}catch(error){if(session!==sessionEpoch)return;if(error.uncertain)pendingReadMutation=true;if(error.status===401||error.status===403)loseAuth();else if(error.status===404){const missing=path.match(/^\/notes\/([^/]+)/);if(missing){notes=notes.filter(n=>n.id!==decodeURIComponent(missing[1]));render();}}if(token===flowEpoch)feedback(error.message,true)}finally{if(session===sessionEpoch){inflightReadMutation=false;busy=false;updateAction();$('#memoReaderRetry').hidden=!pendingReadMutation&&available;$('#memoReaderRetry').disabled=false;}}
}
function inspect(id,open=true){
 const n=notes.find(n=>n.id===id&&n.expiresAt>now());selectedNote=id;
 if(open){cancelDrag();moveNoteId=null;flowEpoch++;feedback(pendingReadMutation?'앞선 요청 결과를 먼저 확인해 주세요.':!available?'메모 목록을 다시 확인해 주세요.':'',pendingReadMutation||!available);show('Inspect','메모지')}
 $('#memoActions').hidden=!n;$('#memoReaderRetry').hidden=!pendingReadMutation&&available;
 if(!n){const lostFocus=$('#memoActions').contains(document.activeElement);readerControlsKey=null;$('#memoReaderMeta').textContent='';$('#memoInspectPaper').replaceChildren(el('p','memo-paper-note memo-paper-empty',authRequired?'로그인 후 다시 확인해 주세요.':'이 메모는 사라졌어요.'));$('#memoActions').open=false;$('#memoReactions').replaceChildren();$('#memoAnchorActions').replaceChildren();$('#memoSafety').replaceChildren();if(lostFocus)$('#memoClose').focus();return}
 paperContents(n,$('#memoInspectPaper'));stylePaper(n,$('#memoInspectPaper'),notes.indexOf(n));stylePaper(n,dialog,notes.indexOf(n));
 const group=notes.filter(item=>(item.buildingId||item.areaId)===(n.buildingId||n.areaId));$('#memoReaderStack').hidden=group.length<2;$('#memoReaderStack').textContent='같은 곳 '+group.length+'장 보기';$('#memoReaderStack').onclick=()=>openArea(n.areaId,n.buildingId||n.areaId);$('#memoReaderMeta').textContent=$('#memoInspectPaper').querySelector('.memo-paper-area').textContent+' · '+$('#memoInspectPaper').querySelector('.memo-paper-time').textContent;
 const key=JSON.stringify([id,n.own,n.buildingId]);if(!open&&readerControlsKey===key){for(const [i,[reaction,icon]]of Object.entries(reactions).entries()){const b=$('#memoReactions').children[i];if(b){b.textContent=icon+' '+(n.reactions?.[reaction]||0);b.setAttribute('aria-pressed',n.myReaction===reaction)}}return}readerControlsKey=key;
 const r=$('#memoReactions');r.replaceChildren();for(const [key,icon]of Object.entries(reactions)){const b=button(icon+' '+(n.reactions?.[key]||0),()=>{const current=notes.find(item=>item.id===id);if(current)mutate('/notes/'+id+'/reaction','POST',{reaction:current.myReaction===key?null:key},'반응을 남겼어요.')});b.setAttribute('aria-label',({wave:'응원',leaf:'산뜻해요',coffee:'공감해요'})[key]);b.setAttribute('aria-pressed',n.myReaction===key);r.append(b)}
 const anchorActions=$('#memoAnchorActions');anchorActions.replaceChildren();if(n.own&&allowBuilding)anchorActions.append(button(n.buildingId?'연결 건물 바꾸기':'건물 연결',()=>compose(null,n.id),'memo-text-button'));
 const safety=$('#memoSafety');safety.replaceChildren();
 if(n.own){if(n.buildingId&&allowBuilding)safety.append(button('건물 연결 해제',()=>{const area=AREAS.find(a=>a.id===n.areaId);if(confirm(`건물 연결을 해제할까요? “${area?.name||'기존 구역'}”에 표시되며 내용·만료·공유 범위는 유지돼요.`))mutate('/notes/'+encodeURIComponent(n.id)+'/detach','POST',{stopped:true},'건물 연결을 해제했어요.')}));safety.append(button('내 메모 삭제',()=>{if(confirm('이 메모를 지울까요?'))mutate('/notes/'+n.id,'DELETE',{},'메모를 지웠어요.')}));}
 else{const select=el('select');select.setAttribute('aria-label','신고 사유');for(const [value,label]of [['privacy','개인정보'],['harassment','괴롭힘·위협'],['spam','광고·연락 유도'],['unsafe','위험한 내용']]){const o=el('option','',label);o.value=value;select.append(o)}safety.append(select,button('신고하고 내 화면에서 숨기기',()=>mutate('/notes/'+n.id+'/report','POST',{reason:select.value},'신고를 저장하고 내 화면에서 숨겼어요.')),button('이 작성자 24시간 숨기기',()=>mutate('/notes/'+n.id+'/block','POST',{},'이 작성자를 내 화면에서 24시간 숨겨요.')))}
}
$('#memoReaderBrowse').onclick=()=>browse.onclick();
$('#memoReaderRetry').onclick=async()=>{if(busy)return;$('#memoReaderRetry').disabled=true;const ok=await refresh();if(ok){pendingReadMutation=false;feedback('목록을 확인했어요.');}$('#memoReaderRetry').disabled=false;$('#memoReaderRetry').hidden=ok;};
$('#memoRefresh').onclick=()=>refresh();$('#memoUnhide').onclick=()=>{if(confirm('숨긴 작성자를 다시 표시할까요?'))mutate('/blocks','DELETE',{},'작성자 숨김을 초기화했어요.')};$('#memoErase').onclick=()=>{if(confirm('내 메모·반응·신고·숨김을 삭제할까요? 되돌릴 수 없어요. 공유 일정은 별도로 철회해야 해요.'))mutate('/mine','DELETE',{},'내 메모 데이터를 삭제했어요.')};

const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('memo-strings');svg.setAttribute('aria-hidden','true');world.prepend(svg);
function cancelDrag(suppressClick=true){
 if(!anchorDrag)return;const d=anchorDrag;anchorDrag=null;
 if(suppressClick||d.moved)handles.get(d.id)?.setAttribute('data-dragged','yes');
 try{handles.get(d.id)?.releasePointerCapture(d.pointerId)}catch{}
 buildingAPI?.lock?.(false);buildingAPI?.highlight?.(selectedBuilding);document.body.classList.remove('memo-dragging');
}
function addAnchor(n){
 const path=document.createElementNS(svg.namespaceURI,'path');svg.append(path);tethers.set(n.id,path);if(!n.own)return;
 const h=button('⌁',()=>{
  if(h.dataset.dragged==='yes'){h.dataset.dragged='';return}
  const note=notes.find(x=>x.id===n.id);if(busy||!eligibleMove(note,now()))return;
  if(!isEditor()||moveNoteId!==n.id)compose(null,n.id);$('#memoBuildingPicker').open=true;$('#memoBuilding').focus();
 },'memo-anchor-handle');
 h.setAttribute('aria-label','메모 꼬리 끌기 또는 눌러서 건물 선택');h.style.display='none';world.append(h);handles.set(n.id,h);
 h.addEventListener('pointerdown',event=>{
  if(anchorDrag){cancelDrag();return}if(event.isPrimary===false||event.button!==0||busy||pendingWrite||!eligibleMove(notes.find(x=>x.id===n.id),now()))return;
  event.preventDefault();event.stopPropagation();if(!isEditor()||moveNoteId!==n.id)compose(null,n.id);
  h.dataset.dragged='';anchorDrag={id:n.id,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,moved:false,target:null};
  try{h.setPointerCapture(event.pointerId)}catch{cancelDrag();return}buildingAPI?.lock?.(true);dispatchEvent(new Event('pangyo-community-open'));document.body.classList.add('memo-dragging');
 });
 h.addEventListener('pointermove',event=>{
  const d=anchorDrag;if(!d||d.pointerId!==event.pointerId)return;event.preventDefault();event.stopPropagation();d.x=event.clientX;d.y=event.clientY;d.moved||=Math.hypot(d.x-d.startX,d.y-d.startY)>8;
  if(!d.moved)return;d.target=buildingAPI?.pick?.(d.x,d.y)||null;buildingAPI?.highlight?.(d.target);feedback(d.target?buildingLabel(d.target)+' · 놓은 뒤 완료':'건물 위에 놓으세요 · Esc로 취소');
 });
 h.addEventListener('pointerup',event=>{
  const d=anchorDrag;if(!d||d.pointerId!==event.pointerId)return;event.stopPropagation();const target=d.moved?buildingAPI?.pick?.(event.clientX,event.clientY):null;
  cancelDrag(false);h.dataset.dragged=d.moved?'yes':'';
  if(d.moved&&eligibleMove(notes.find(x=>x.id===n.id),now())){chooseBuilding(target);feedback(target?'이 건물에 연결할까요?':'건물에 닿지 않았어요. 다시 끌거나 직접 골라 주세요.');if(target)focusBuildingAction();}
 });
 for(const type of ['pointercancel','lostpointercapture'])h.addEventListener(type,event=>{if(anchorDrag?.pointerId===event.pointerId){cancelDrag();feedback('연결을 취소했어요.')}});
}
addEventListener('pointerdown',event=>{if(anchorDrag&&event.pointerId!==anchorDrag.pointerId){event.preventDefault();event.stopImmediatePropagation();cancelDrag();feedback('연결을 취소했어요.')}},true);
addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 if(anchorDrag){event.preventDefault();event.stopImmediatePropagation();cancelDrag();feedback('연결을 취소했어요.');return}
 if(isReader()){event.preventDefault();event.stopImmediatePropagation();if($('#memoActions').open){$('#memoActions').open=false;$('#memoActions').querySelector('summary').focus()}else dialog.close();return}
 if(isEditor()){event.preventDefault();event.stopImmediatePropagation();if(moveNoteId&&selectedBuilding&&!busy){chooseBuilding(null);feedback('연결을 취소했어요.')}else dialog.close();}
},true);
addEventListener('blur',()=>cancelDrag());addEventListener('pagehide',()=>{clearSession();dialog.close()});addEventListener('visibilitychange',()=>{if(document.hidden)cancelDrag()});addEventListener('pangyo-building-hidden',()=>{cancelDrag();if(isEditor()&&moveNoteId&&selectedBuilding){chooseBuilding(null);feedback('건물이 숨겨져 연결 선택을 취소했어요.')}});

function configure(options={}){
 if('hideLauncher' in options)launcher.hidden=!!options.hideLauncher;
 if('audience' in options)$('#memoAudience').textContent=options.audience==='owner-private'?' · 현재 사이트는 소유자만 볼 수 있어요.':'';
 if(typeof options.allowBuilding==='boolean'){allowBuilding=options.allowBuilding;world.hidden=!allowBuilding;readerControlsKey=null;}
 // Only same-site absolute paths can be used after sign-in.
 if(typeof options.returnTo==='string'&&options.returnTo.startsWith('/')&&!options.returnTo.startsWith('//')&&!/[\\\r\n]/.test(options.returnTo))$('#memoSignIn').setAttribute('href','/signin-with-chatgpt?return_to='+encodeURIComponent(options.returnTo));
}
export const community={
 configure,
 open(options){if(busy)return;configure(options);compose();},
 browse(options){if(busy)return;configure(options);browse.onclick();},
 close(options={}){if(!dialog.open)return;suppressCloseFocus=options.restoreFocus===false;dialog.close();},
 configureBuildings(api){buildingAPI=api;buildingOptions();},
 update(project,visible=true){
  if(!allowBuilding)return;
  const editor=isEditor(),reader=isReader(),activeNote=editor&&moveNoteId;
  const occupied=[...document.querySelectorAll('#places,.view-tools,.right-tools,.location-chip,#placeDetail,.memo-launcher,#coffeePhone,#phoneDock')].filter(n=>getComputedStyle(n).display!=='none'&&getComputedStyle(n).visibility!=='hidden').map(n=>n.getBoundingClientRect());
  if(editor||reader)occupied.push(dialog.getBoundingClientRect());const placed=[],perAnchor=new Map();
  for(const n of notes){
   const pin=pins.get(n.id),building=n.buildingId?buildingAPI?.get?.(n.buildingId):null,area=AREAS.find(a=>a.id===n.areaId),path=tethers.get(n.id),handle=handles.get(n.id);if(!pin)continue;
   const dragging=anchorDrag?.id===n.id,d=dragging?anchorDrag:null;
   if(activeNote===n.id){
    pin.style.display='none';const rect=dialog.getBoundingClientRect(),paper={x:rect.left+rect.width/2,y:rect.bottom-4};
    const target=selectedBuilding?.world?project(selectedBuilding.world):null;
    const targetVisible=target&&target.z>-1&&target.z<1&&target.x>24&&target.x<innerWidth-24&&target.y>24&&target.y<innerHeight-24;
    const endpoint=d||(targetVisible?target:{x:paper.x+28,y:Math.min(innerHeight-30,paper.y+58)});
    const show=eligibleMove(n,now());if(path){path.style.display=show?'block':'none';path.setAttribute('d',tetherPath(endpoint,paper,performance.now(),reducedMotion.matches))}
    if(handle){handle.style.display=show?'block':'none';handle.style.left=endpoint.x+'px';handle.style.top=endpoint.y+'px'}continue;
   }
   const anchor=building?.world||(!n.buildingId?area?.world:null);if(!anchor){pin.style.display='none';if(path)path.style.display='none';if(handle)handle.style.display='none';continue}
   const key=n.buildingId||n.areaId,count=perAnchor.get(key)||0;perAnchor.set(key,count+1);
   const p=project(anchor),x=p.x+(count%2?100:-90),y=p.y-80-Math.floor(count/2)*155,w=pin.offsetWidth||174,h=pin.offsetHeight||150;
   let show=visible&&(!dialog.open||reader)&&!(reader&&selectedNote===n.id)&&count<2&&p.z>-1&&p.z<1&&x-w/2>6&&x+w/2<innerWidth-6&&y-h>75&&y<innerHeight-85;
   const rect={left:x-w/2,right:x+w/2,top:y-h,bottom:y};if(show&&!dragging&&[...occupied,...placed].some(r=>rect.left<r.right+4&&rect.right>r.left-4&&rect.top<r.bottom+4&&rect.bottom>r.top-4))show=false;
   if(show){pin.style.left=x+'px';pin.style.top=y+'px';placed.push(rect)}pin.style.display=show?'block':'none';
   if(path){path.style.display=show?'block':'none';path.setAttribute('d',tetherPath(d||p,{x,y},performance.now(),reducedMotion.matches))}
   if(handle){handle.style.display=show?'block':'none';handle.style.left=(d?.x??p.x)+'px';handle.style.top=(d?.y??p.y)+'px'}
   const age=noteAge(n,now());pin.style.opacity=age.opacity;if(age.expired){pin.style.display='none';if(dragging)cancelDrag();queueMicrotask(render)}
  }
 },
 get isOpen(){return dialog.open},
 get isInteracting(){return !!anchorDrag||(dialog.open&&(!isEditor()||!moveNoteId))},
 get notes(){return notes}
};
setInterval(()=>{if(document.visibilityState==='visible'){render();if(Date.now()-lastRefresh>=60000&&!busy)refresh(true)}},15000);
addEventListener('pageshow',event=>{if(event.persisted){clearSession();refresh(true)}});
addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){clearSession(false,true);refresh(true)}});refresh(true);
addEventListener('pangyo-author-visibility-change',()=>{requestEpoch.invalidate();notes=[];render();refresh(true)});
