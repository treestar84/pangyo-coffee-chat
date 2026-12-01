import {seoulPlanTime,formatPlan} from './pocket-store.js';
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node};
const button=(text,fn,cls='')=>{const node=el('button',cls,text);node.type='button';node.onclick=fn;return node};
export const SHARE_AUDIENCE='로그인한 방문자에게 공유';
export const SIGN_IN_URL='/signin-with-chatgpt?return_to=%2Fcity%2Findex.html';
const authError=error=>error?.status===401||error?.status===403;
const staleError=()=>Object.assign(new Error('접근 상태가 바뀌었어요. 목록을 다시 확인해 주세요.'),{stale:true});
function signInLink(){const link=el('a','visitor-signin','ChatGPT로 로그인');link.href=SIGN_IN_URL;link.target='_top';return link}
export function planPayload(cafeId,input,minutes,now=Date.now()){
 if(typeof cafeId!=='string'||!cafeId||![30,60,90].includes(minutes))throw Error('카페와 소요 시간을 확인해 주세요.');
 return {cafeId,startsAt:seoulPlanTime(input,now),minutes,share:true,stopped:true};
}
export function planExpiry(plan){return Number.isFinite(plan.expiresAt)?Math.min(plan.endsAt,plan.expiresAt):plan.endsAt}
export function visiblePlans(plans,now,cafeId=null){return plans.filter(p=>p&&Number.isFinite(planExpiry(p))&&planExpiry(p)>now&&(!cafeId||p.cafeId===cafeId)).sort((a,b)=>a.startsAt-b.startsAt)}
// Mutations invalidate reads already in flight. Browser-private PocketStore is never read here.
export class SharedPlansClient{
 constructor(fetcher=(...args)=>fetch(...args),clock=()=>Date.now()){this.fetcher=fetcher;this.clock=clock;this.offset=0;this.generation=0;this.sessionGeneration=0;this.plans=[];this.ownCount=0;this.limit=5;this.hasMore=false;this.authRequired=false;this.onAuthLoss=null}
 now(){return this.clock()+this.offset}
 invalidateSession(authRequired=false){this.generation++;this.sessionGeneration++;this.plans=[];this.ownCount=0;this.limit=5;this.hasMore=false;this.offset=0;this.authRequired=authRequired}
 loseAuth(){this.invalidateSession(true);this.onAuthLoss?.()}
 async request(path='',method='GET',body){let response;try{response=await this.fetcher('/api/plans'+path,{method,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000),headers:method==='GET'?{}:{'Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body)})})}catch{throw Error('연결을 확인해 주세요. 처리 여부는 공유 목록을 새로고침해 확인할 수 있어요.')}
  let data;try{data=await response.json()}catch{throw Object.assign(new Error([401,403].includes(response.status)?'공유 일정은 로그인 후 이용할 수 있어요.':'서버 응답을 확인할 수 없어요. 목록을 새로고침해 주세요.'),{status:response.status})}
  if(!response.ok)throw Object.assign(new Error([401,403].includes(response.status)?'공유 일정은 로그인 후 이용할 수 있어요.':typeof data?.error==='string'?data.error:'요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'),{status:response.status});return data;
 }
 syncTime(data){if(Number.isFinite(data.serverTime))this.offset=data.serverTime-this.clock()}
 async refresh(){const version=++this.generation;try{const data=await this.request();if(version!==this.generation)return false;this.syncTime(data);this.plans=Array.isArray(data.plans)?data.plans:[];this.ownCount=data.ownActivePlanCount||0;this.limit=data.activePlanLimit||5;this.hasMore=data.hasMore===true;this.authRequired=false;return true}catch(error){if(version!==this.generation)return false;if(authError(error))this.loseAuth();throw error}}
 async mutate(path,method,body){const version=++this.generation,session=this.sessionGeneration;try{const data=await this.request(path,method,body);if(session!==this.sessionGeneration)throw staleError();++this.generation;this.syncTime(data);return data}catch(error){if(session!==this.sessionGeneration)throw staleError();if(authError(error)){if(version!==this.generation)throw staleError();this.loseAuth()}throw error}}
}
export function createSharedPlans({viewport,records,onCafe,onStatus}){
 const client=new SharedPlansClient();let cafeFilter=null,active=false,refreshVersion=0,pending=false,dialogVersion=0,dialogHeading=null,expiryTimer=null,pollTimer=null,suspended=false;
 const page=el('section','phone-page shared-plans-page');page.id='phoneShared';page.hidden=true;
 const heading=el('div','pocket-page-heading');heading.append(el('span','pocket-kicker','SHARED CALENDAR'),el('h2','','공유 일정'),el('p','',SHARE_AUDIENCE));
 page.append(heading,el('p','shared-explainer','공유한 일정만 표시해요. 내 계획은 기기 전용이며 예약·초대가 아니에요.'));
 const filter=el('p','shared-filter'),tools=el('div','shared-tools'),count=el('span',''),status=el('p','shared-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const list=el('div','shared-plan-list');list.id='sharedPlanList';
 const login=signInLink();login.hidden=true;
 const refresh=button('새로고침',()=>load()),all=button('모든 카페',()=>{cafeFilter=null;render()});tools.append(count,refresh,all);page.append(filter,tools,status,login,list,el('p','pocket-footnote','최대 5개 · 첫 공유 후 7일 또는 일정 종료 시 숨김'));const retention=el('details','pocket-details');retention.append(el('summary','','보관·삭제'),el('p','','공유 중인 같은 일정은 기간이 늘지 않아요. 만료 데이터·신고 기록은 다음 로그인 사용자의 정상 조회·변경 때 서버에서 정리돼요. 접속이 없으면 서버에 남을 수 있어요. 철회 성공 시 서버에서 삭제되며 다른 화면은 새로고침 때 반영돼요. 목록은 약 1분마다 갱신해요. 요청 제한용 5분 기록도 다음 로그인 사용자의 정상 조회·변경 때 정리해요.'));page.append(retention);viewport.append(page);
 const dialog=el('dialog','shared-plan-dialog');dialog.id='sharePlanDialog';dialog.setAttribute('aria-labelledby','sharePlanTitle');document.body.append(dialog);
 function authPrompt(){const version=modal('로그인이 필요해요');if(version===null)return;dialog.append(el('p','shared-explainer','메모와 공유 일정은 로그인한 방문자가 이용할 수 있어요.'),signInLink());const close=button('닫기',dismiss);dialog.append(close);dialog.showModal();dialogHeading?.focus({preventScroll:true})}
 function clearSessionUI(required=false){client.invalidateSession(required);refreshVersion++;refresh.disabled=false;dialogVersion++;pending=false;dialog.setAttribute('aria-busy','false');const wasOpen=dialog.open;dialog.close();dialog.replaceChildren();render();status.textContent=required?'공유 일정은 로그인 후 이용할 수 있어요.':'';if(wasOpen&&required)authPrompt()}
 client.onAuthLoss=()=>{clearSessionUI(true);dispatchEvent(new Event('pangyo-auth-required'))};
 addEventListener('pangyo-auth-required',()=>{if(!client.authRequired)clearSessionUI(true)});
 function dismiss(){if(pending)return;dialogVersion++;dialog.close();dialog.replaceChildren()}
 dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
 function modal(title){if(pending)return null;dialogVersion++;dialog.replaceChildren();const h=el('h2','',title);h.id='sharePlanTitle';h.tabIndex=-1;dialogHeading=h;dialog.append(h);return dialogVersion}
 function consent(text,id){const label=el('label','shared-consent'),input=el('input');input.type='checkbox';input.id=id;input.checked=false;label.append(input,el('span','',text));dialog.append(label);return input}
 function errorLine(){const e=el('p','shared-modal-status');e.setAttribute('role','status');e.setAttribute('aria-live','polite');dialog.append(e);return e}
 function finishControls(confirm,cancel){const row=el('div','shared-modal-actions');row.append(cancel,confirm);dialog.append(row);dialog.showModal();dialogHeading?.focus({preventScroll:true});dialog.scrollTop=0}
 function setPending(value,confirm,cancel){pending=value;confirm.disabled=value;cancel.disabled=value;dialog.setAttribute('aria-busy',String(value))}
 function openShare(cafeId,input,minutes){
  if(pending)return;if(client.authRequired){authPrompt();return}const cafe=records().find(c=>c.key===cafeId);if(!cafe){onStatus('카페 정보를 먼저 불러와 주세요.',true);return}
  let payload;try{payload=planPayload(cafeId,input,minutes,client.now())}catch(e){onStatus(e.message,true);return}
  const version=modal('일정 공유');if(version===null)return;
  dialog.append(el('strong','shared-modal-cafe',cafe.name),el('p','shared-modal-time',formatPlan(payload.startsAt)+' · KST · '+minutes+'분'),el('p','shared-audience',SHARE_AUDIENCE),el('p','shared-explainer','다른 로그인 방문자도 볼 수 있어요. 카페·날짜·시간·소요 시간만 서버에 전송해요. 첫 공유 후 최대 7일 또는 일정 종료 중 먼저 숨겨지며, 공유 중인 같은 일정은 기간이 늘지 않아요.'));
  dialog.append(el('p','shared-explainer','만료 데이터는 다음 로그인 사용자의 정상 조회·변경 때 서버에서 삭제돼요. 접속이 없으면 남아 있을 수 있어요.'));
  const share=consent('위 일정·공개 범위에 동의해요.','sharePlanConsent'),stopped=consent('안전한 곳에 멈췄어요.','sharePlanStopped'),error=errorLine();
  const cancel=button('취소',dismiss),submit=button('일정 공유',async()=>{
   if(pending||!share.checked||!stopped.checked||version!==dialogVersion)return;
   try{planPayload(cafeId,input,minutes,client.now())}catch(e){error.textContent=e.message;return}
   setPending(true,submit,cancel);error.textContent='공유하는 중…';
   try{const result=await client.mutate('','POST',payload);if(version!==dialogVersion)return;if(result.plan)client.plans=[...client.plans.filter(p=>p.id!==result.plan.id),result.plan];pending=false;dismiss();onStatus('일정을 공유했어요.');render();await load()}
   catch(e){if(version===dialogVersion){error.textContent=e.message;setPending(false,submit,cancel);submit.disabled=!(share.checked&&stopped.checked)}}
  },'pocket-primary');submit.disabled=true;const update=()=>submit.disabled=pending||!share.checked||!stopped.checked;share.onchange=update;stopped.onchange=update;finishControls(submit,cancel);
 }
 function moderate(plan,block=false){if(client.authRequired){authPrompt();return}const version=modal(block?'이 작성자를 24시간 숨길까요?':plan.own?'공유를 철회할까요?':'이 일정을 신고하고 숨길까요?');if(version===null)return;const cafe=records().find(c=>c.key===plan.cafeId);dialog.append(el('p','',`${cafe?.name||'카페'} · ${formatPlan(plan.startsAt)} · KST · ${plan.minutes}분`),el('p','',block?'이 작성자의 공유 일정과 동네 메모를 내 화면에서 24시간 숨겨요.':plan.own?'서버에서 삭제하며 다른 화면은 새로고침 때 반영돼요. 기기의 내 계획은 유지돼요.':'신고 사유를 전송하고 내 목록에서 숨겨요. 실시간 검토는 없어요.'));
  let select;if(!plan.own&&!block){const label=el('label','','신고 사유');select=el('select');for(const [value,text]of [['privacy','개인정보 노출'],['harassment','괴롭힘'],['spam','스팸'],['unsafe','안전 문제']]){const option=el('option','',text);option.value=value;select.append(option)}label.append(select);dialog.append(label)}
  const error=errorLine(),cancel=button('취소',dismiss),submit=button(block?'24시간 숨기기':plan.own?'공유 철회':'신고하고 숨기기',async()=>{if(pending||version!==dialogVersion)return;setPending(true,submit,cancel);error.textContent='처리 중…';try{await client.mutate('/'+encodeURIComponent(plan.id)+(block?'/block':plan.own?'':'/report'),plan.own?'DELETE':'POST',plan.own||block?{}:{reason:select.value});if(version!==dialogVersion)return;client.plans=block?[]:client.plans.filter(p=>p.id!==plan.id);if(block)dispatchEvent(new Event('pangyo-author-visibility-change'));pending=false;dismiss();render();onStatus(block?'이 작성자의 공유 일정과 메모를 24시간 숨겼어요.':plan.own?'공유를 철회했어요.':'신고하고 내 목록에서 숨겼어요.');await load()}catch(e){if(version===dialogVersion){error.textContent=e.message;setPending(false,submit,cancel)}}},'pocket-primary');finishControls(submit,cancel);
 }
 function scheduleExpiry(){clearTimeout(expiryTimer);const end=Math.min(...client.plans.map(planExpiry));if(Number.isFinite(end))expiryTimer=setTimeout(()=>{client.plans=visiblePlans(client.plans,client.now());render()},Math.min(2147483647,Math.max(1,end-client.now()+1)))}
 function render(){login.hidden=!client.authRequired;count.hidden=client.authRequired;client.plans=visiblePlans(client.plans,client.now());const allPlans=client.plans;scheduleExpiry();const plans=visiblePlans(allPlans,client.now(),cafeFilter);const cafe=records().find(c=>c.key===cafeFilter);filter.textContent=cafe?cafe.name+'의 공유 일정':'';filter.hidden=!cafeFilter;all.hidden=!cafeFilter;count.textContent='내 공유 '+allPlans.filter(p=>p.own).length+' / '+client.limit+(client.hasMore?' · 일부 일정만 표시':'');list.replaceChildren();if(!plans.length&&!client.authRequired)list.append(el('p','shared-empty','공유 일정이 없어요.'));
  for(const plan of plans){const cafe=records().find(c=>c.key===plan.cafeId);if(!cafe)continue;const card=el('article','shared-plan-card');card.dataset.planId=plan.id;const calendar=el('div','shared-calendar-date');calendar.setAttribute('aria-hidden','true');calendar.append(el('small','',new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'short'}).format(plan.startsAt)),el('strong','',new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',day:'numeric'}).format(plan.startsAt)));const body=el('div','shared-card-body');if(plan.own)body.append(el('span','shared-own','내 공유'));body.append(el('h3','',cafe.name),el('p','',formatPlan(plan.startsAt)),el('small','','KST · '+plan.minutes+'분'),el('p','shared-card-expiry','숨김 · '+formatPlan(planExpiry(plan))+' KST'));const actions=el('div','shared-card-actions');actions.append(button('카페 보기',()=>onCafe(plan.cafeId)),button(plan.own?'공유 철회':'신고·숨기기',()=>moderate(plan)));if(!plan.own)actions.append(button('작성자 숨기기',()=>moderate(plan,true)));body.append(actions);card.append(calendar,body);list.append(card)}
 }
 async function load(){const version=++refreshVersion;refresh.disabled=true;status.textContent='불러오는 중…';try{const applied=await client.refresh();if(version!==refreshVersion)return;if(applied){render();status.textContent=''}else status.textContent='목록이 변경됐어요. 새로고침해 확인해 주세요.'}catch(e){if(version===refreshVersion)status.textContent=e.message}finally{if(version===refreshVersion)refresh.disabled=false}}
 function schedulePoll(){clearTimeout(pollTimer);if(!active||suspended||document.visibilityState==='hidden')return;pollTimer=setTimeout(async()=>{if(active&&!suspended&&document.visibilityState!=='hidden'&&!pending&&!refresh.disabled)await load();schedulePoll()},60000)}
 addEventListener('pagehide',()=>{suspended=true;clearTimeout(pollTimer);clearTimeout(expiryTimer);clearSessionUI()});
 addEventListener('pageshow',()=>{suspended=false;clearSessionUI();if(active)load();schedulePoll()});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){clearSessionUI();if(active)load()}schedulePoll()});
 addEventListener('pangyo-author-visibility-change',()=>{client.generation++;refreshVersion++;refresh.disabled=false;status.textContent='';client.plans=[];render();if(active){render();load()}});
 return {page,openShare,show(cafeId=null){active=true;cafeFilter=cafeId;page.hidden=false;render();load();schedulePoll()},hide(){active=false;clearTimeout(pollTimer);page.hidden=true;refreshVersion++;client.generation++;refresh.disabled=false;if(dialog.open&&!pending)dismiss()},client};
}
