import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {database,CAFE,CAFE2,CAFE3,T,profile,checkin,call,propose,action} from './helpers.mjs';
import {handleCheckinsRequest} from '../../lib/checkins/handler.mjs';
import {proposalText} from '../../lib/checkins/core.mjs';
const source=fs.readFileSync(new URL('../../public/city/cafe-presence.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const phone=fs.readFileSync(new URL('../../public/city/phone.js',import.meta.url),'utf8');
const session=fs.readFileSync(new URL('../../public/city/cafe-session.js',import.meta.url),'utf8').replace(/export /g,'');
const NOW=1_000_000;
const peer={id:'peer',cafeId:'real-cafe-a',nickname:'다른 사람',keywords:['coffee'],createdAt:NOW,expiresAt:NOW+7200000,own:false};
const own={...peer,id:'mine',nickname:'내 별명',own:true};
const proposal={id:'proposal-peer',checkinId:'peer',cafeId:'real-cafe-a',nickname:'다른 사람',text:'잠깐 커피 어때요?',createdAt:NOW,expiresAt:NOW+7200000,status:'pending'};
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
function setup({checkins=[peer,own],sent=[],received=[],ownCheckin=own,realFooter=false,blurDisabled=false,nativeCloseRestoresFocus=false,currentNickname=()=> '내 별명',detailLayout=false,cafeName,onOpenCheckedInCafe,browseCafes=false}={}){
 let now=NOW,viewer='private-a';const statusWrites=[];const document={activeElement:null,visibilityState:'visible',listeners:new Map()};
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.parentElement=null;this.dataset={};this.attributes={};this.className='';this._text='';this.hidden=false;this._disabled=false;this.listeners=new Map();this.value='';this.open=false;}
  get disabled(){return this._disabled;}set disabled(value){this._disabled=value;if(blurDisabled&&value&&document.activeElement===this)document.activeElement=document.body;}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}set textContent(v){this._text=String(v);this.children=[];if(this.attributes.role==='status')statusWrites.push({element:this,text:this._text});}
  get isConnected(){return this===body||!!this.parentElement?.isConnected;}
  contains(n){for(;n;n=n.parentElement)if(n===this)return true;return false;}
  append(...nodes){for(const n of nodes){if(n.parentElement)n.remove();n.parentElement=this;this.children.push(n);}}
  insertBefore(n,before){if(n===before)return n;if(n.parentElement)n.remove();const index=before?this.children.indexOf(before):this.children.length;if(index<0)throw Error('reference is not a child');n.parentElement=this;this.children.splice(index,0,n);return n;}
  after(...nodes){const siblings=this.parentElement.children,index=siblings.indexOf(this);for(const n of nodes)n.parentElement=this.parentElement;siblings.splice(index+1,0,...nodes);}
  remove(){if(!this.parentElement)return;this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;}
  replaceChildren(...nodes){for(const c of this.children)c.parentElement=null;this.children=[];this._text='';this.append(...nodes);}
  setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k];}removeAttribute(k){delete this.attributes[k];}
  addEventListener(k,fn){this.listeners.set(k,fn);}dispatchEvent(e){this.listeners.get(e.type)?.(e);}
  focus(){if(this.disabled||!this.isConnected)return;for(let n=this;n;n=n.parentElement)if(n.hidden)return;document.activeElement=this;}showModal(){this.open=true;if(nativeCloseRestoresFocus)this.modalPrevious=document.activeElement;}close(){this.open=false;if(nativeCloseRestoresFocus)this.modalPrevious?.focus();}
  querySelectorAll(selector){const matches=n=>selector==='button'?n.tagName==='button':selector.startsWith('#')?n.id===selector.slice(1):selector.startsWith('.')?n.className.split(' ').includes(selector.slice(1)):n.tagName===selector;return this.children.flatMap(n=>[...(matches(n)?[n]:[]),...n.querySelectorAll(selector)]);}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
  click(event={}){if(!this.disabled)return this.onclick?.({preventDefault(){},...event});}
 }
 const body=new Element('body');document.body=body;document.createElement=tag=>new Element(tag);document.activeElement=body;document.addEventListener=(k,fn)=>document.listeners.set(k,fn);document.getElementById=id=>body.querySelector('#'+id);
 const listeners=new Map(),timers=new Map();let timerId=0;const calls=[];let handler=null;
 const fetcher=async(url,options)=>{const path=url.replace('/api/checkins','');calls.push({path,options,body:options.body&&JSON.parse(options.body)});if(handler){const result=await handler(path,options);if(result)return result;}
 const data={viewerBinding:viewer,serverTime:now,...(options.method==='POST'&&path===''?{checkin:own}:path==='/profile'?{keywords:['coffee'],keywordOptions:[{id:'coffee',label:'커피'}]}:path==='/proposals'?{sent,received}:{checkins,ownCheckin})};return {ok:true,status:200,json:async()=>data};};
 const context={document,console,Intl,AbortController,Event:class{constructor(type){this.type=type;}},setTimeout:(fn,delay)=>{timers.set(++timerId,{fn,delay});return timerId;},clearTimeout:id=>timers.delete(id),addEventListener:(key,fn)=>{const handlers=listeners.get(key)||[];handlers.push(fn);listeners.set(key,handlers);},dispatchEvent:event=>{for(const fn of listeners.get(event.type)||[])fn(event);},readNicknameSetting:()=> '내 별명',localStorage:{},crypto:{randomUUID:()=> 'request-1'}};
 vm.createContext(context);vm.runInContext(session+'\n'+source+'\nglobalThis.Client=CafePresenceClient;globalThis.create=createCafePresence;',context);
 const client=new context.Client({fetcher,clock:()=>now,uuid:()=> 'request-1'}),viewport=new Element('div'),detail=new Element('section');body.append(viewport,detail);
 if(detailLayout){const title=new Element('h2');title.id='detailName';const photo=new Element('figure');photo.className='detail-image';const tools=new Element('div');tools.className='pocket-detail-actions';detail.append(title,photo,tools);}
 const statuses=[],navigations=[],returnTargets=[],footer=new Element('p');footer.classList={toggle(){}};body.append(footer);
 if(realFooter){context.$=id=>id==='#pocketStatus'?footer:null;const helper=phone.slice(phone.indexOf('function feedback('),phone.indexOf('function open('));vm.runInContext('let feedbackVersion=0;'+helper,context);}
 const ui=context.create({viewport,detail,client,nickname:currentNickname,cafeName,onOpenCheckedInCafe,onInbox:()=>navigations.push('inbox'),onBrowseCafes:browseCafes?()=>{navigations.push('cafes');ui.hide();}:undefined,onCafe:(id,resolve)=>{navigations.push(id);returnTargets.push(resolve);},onStatus:text=>{statuses.push(text);return realFooter?context.feedback(text):undefined;}});
 const cafe={key:'real-cafe-a',name:'실제 카페 A'};
 return {client,ui,cafe,body,document,footer,calls,context,timers,statuses,statusWrites,navigations,returnTargets,byId:id=>body.querySelector('#'+id),buttons:root=>root.querySelectorAll('button'),setHandler:fn=>handler=fn,setViewer:v=>viewer=v,setNow:value=>now=value,emit:type=>context.dispatchEvent(new context.Event(type)),visible(value){document.visibilityState=value;document.listeners.get('visibilitychange')();}};
}
test('actual detail renders disclosure before one deliberate action; selection alone sends no writes',async()=>{const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();assert.match(h.ui.section.textContent,/실제 카페 A/);assert.match(h.ui.section.textContent,/로그인.*2시간/);assert.match(h.ui.section.textContent,/GPS/);assert.match(h.ui.section.textContent,/내 별명/);assert.match(h.ui.section.textContent,/커피/);assert.equal(h.calls.length,3);assert.ok(h.calls.every(c=>c.options.method==='GET'));assert.equal(h.byId('cafeCheckin').disabled,false);await h.byId('cafeCheckin').click();assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);assert.equal(h.calls.find(c=>c.options.method==='POST').body.cafeId,'real-cafe-a');h.ui.hide();});
test('only others appear with proposal/block controls and only own checkin gets end control',async()=>{const h=setup();h.ui.showCafe(h.cafe);await flush();const cards=h.byId('cafePresencePeople').children;assert.equal(cards.length,1);assert.equal(cards[0].querySelectorAll('button').length,2);assert.equal(h.byId('cafeCheckinEnd').hidden,false);assert.equal(h.byId('cafeCheckin').disabled,true);h.ui.hide();});
test('proposal composer contains no tags/settings, has private target disclosure, preserves draft on definitive failure',async()=>{const h=setup();h.ui.showCafe(h.cafe);await flush();h.buttons(h.byId('cafePresencePeople'))[0].click();const dialog=h.byId('cafeProposalDialog');assert.equal(dialog.open,true);assert.match(dialog.textContent,/이 사람과 나/);assert.match(dialog.textContent,/약속 확정/);assert.doesNotMatch(dialog.textContent,/태그|소개 설정|키워드/);const input=h.byId('cafeProposalText');input.value='잠깐 이야기해요';input.dispatchEvent({type:'input'});h.setHandler((path,options)=>options.method==='POST'?{ok:false,status:429,json:async()=>({error:'잠시 뒤 보내 주세요.'})}:null);await dialog.querySelector('form').onsubmit({preventDefault(){}});assert.equal(input.value,'잠깐 이야기해요');assert.equal(input.disabled,false);assert.equal(dialog.open,true);assert.match(dialog.textContent,/잠시 뒤/);h.ui.hide();});
test('uncertain proposal blocks a second submission and does not claim delivery or erase text',async()=>{const h=setup();h.ui.showCafe(h.cafe);await flush();h.buttons(h.byId('cafePresencePeople'))[0].click();const input=h.byId('cafeProposalText'),dialog=h.byId('cafeProposalDialog');input.value='확인 중인 제안';input.dispatchEvent({type:'input'});h.setHandler((path,options)=>{if(options.method==='POST')throw Error('lost');});await dialog.querySelector('form').onsubmit({preventDefault(){}});assert.equal(input.value,'확인 중인 제안');const submit=dialog.querySelectorAll('button').find(b=>b.type==='submit');assert.equal(submit.disabled,true);await dialog.querySelector('form').onsubmit({preventDefault(){}});assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);assert.equal(h.statuses.length,0);h.ui.hide();});
test('ownership-safe inbox never offers acceptance/DM, sender gets withdraw and recipient gets dismissal/report/block',async()=>{const h=setup({sent:[{...proposal,id:'sent',direction:'sent'}],received:[{...proposal,id:'received',direction:'received'}]});h.ui.showInbox();await flush();const sendButtons=h.buttons(h.byId('sentProposals')).map(b=>b.textContent),receiveButtons=h.buttons(h.byId('receivedProposals')).map(b=>b.textContent);assert.deepEqual(sendButtons,['카페 보기','제안 철회']);assert.deepEqual(receiveButtons,['카페 보기','거절','목록에서 지우기','신고','차단']);assert.doesNotMatch(h.ui.page.textContent,/수락|대화 시작|DM/);h.ui.hide();});
test('account-change and auth events clear people, inbox, modal and private draft',async()=>{const h=setup({received:[{...proposal,direction:'received'}]});h.ui.showCafe(h.cafe);await flush();h.buttons(h.byId('cafePresencePeople'))[0].click();h.byId('cafeProposalText').value='A의 비공개 초안';h.byId('cafeProposalText').dispatchEvent({type:'input'});h.emit('pangyo-cafe-viewer-change');assert.equal(h.byId('cafeProposalDialog').open,false);assert.equal(h.byId('cafePresencePeople').children.length,0);assert.equal(h.byId('receivedProposals').children.length,0);await h.ui.refresh();h.buttons(h.byId('cafePresencePeople'))[0].click();assert.equal(h.byId('cafeProposalText').value,'');h.emit('pangyo-auth-required');assert.equal(h.byId('cafeProposalDialog').open,false);assert.equal(h.byId('cafeCheckin').disabled,true);h.ui.hide();});
test('selection change and pagehide abort pending read signals; late responses cannot render old selected cafe',async()=>{const h=setup();const gates=[];h.setHandler((path,o)=>new Promise(resolve=>gates.push({resolve,path,signal:o.signal})));h.ui.showCafe(h.cafe);h.ui.showCafe({key:'real-cafe-b',name:'실제 카페 B'});assert.ok(gates.slice(0,3).every(g=>g.signal.aborted));h.emit('pagehide');assert.ok(gates.every(g=>g.signal.aborted));for(const g of gates)g.resolve({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer],ownCheckin:own,keywords:[],keywordOptions:[],sent:[],received:[]})});await flush();assert.equal(h.byId('cafePresencePeople').children.length,0);assert.equal(h.byId('cafeCheckin').disabled,true);});
test('polling is bounded and exists only while visible, active and not pagehidden',async()=>{const h=setup();h.ui.showCafe(h.cafe);await flush();assert.ok([...h.timers.values()].some(t=>t.delay===15000));h.visible('hidden');assert.equal(h.timers.size,0);h.visible('visible');await flush();assert.ok([...h.timers.values()].some(t=>t.delay===15000));h.ui.hide();assert.equal(h.timers.size,0);});

for(const status of [401,403])for(const json of [true,false]){
 test(`polling stops after ${status} ${json?'JSON':'non-JSON'} and deliberate successful refresh can resume it`,async()=>{
  const h=setup({received:[{...proposal,direction:'received'}]});
  if(status===401)h.ui.showCafe(h.cafe);else h.ui.showInbox();
  await flush();
  h.setHandler(()=>({ok:false,status,json:async()=>{if(!json)throw Error('HTML sign-in page');return {error:'로그인 필요'};}}));
  const timer=[...h.timers.entries()].find(([,t])=>t.delay===15000);assert.ok(timer);
  h.timers.delete(timer[0]);await timer[1].fn();await flush();
  assert.equal(h.client.authRequired,true);assert.equal(h.client.ready,false);
  assert.equal(h.client.checkins.length,0);assert.equal(h.client.received.length,0);
  assert.equal(h.byId('receivedProposals').children.length,0);
  assert.equal(h.timers.size,0,'auth loss must not re-arm the completed poll');
  assert.match((status===401?h.ui.section:h.ui.page).textContent,/로그인 후 이용/);
  assert.equal(h.calls.length,6);assert.ok(h.calls.every(c=>c.options.method==='GET'));
  h.setHandler(null);await h.ui.refresh();await flush();
  assert.equal(h.client.authRequired,false);assert.equal(h.client.ready,true);
  assert.equal(h.calls.length,9);assert.equal([...h.timers.values()].filter(t=>t.delay===15000).length,1);
  h.ui.hide();assert.equal(h.timers.size,0);
 });
}
for(const status of [200,500]){
 test(`polling remains active after ${status} without changing write behavior`,async()=>{
  const h=setup();h.ui.showCafe(h.cafe);await flush();
  if(status===500)h.setHandler(()=>({ok:false,status,json:async()=>({error:'일시적 오류'})}));
  const timer=[...h.timers.entries()].find(([,t])=>t.delay===15000);assert.ok(timer);
  h.timers.delete(timer[0]);await timer[1].fn();await flush();
  assert.equal(h.client.authRequired,false);
  assert.equal([...h.timers.values()].filter(t=>t.delay===15000).length,1);
  assert.equal(h.calls.length,6);assert.ok(h.calls.every(c=>c.options.method==='GET'));
  h.ui.hide();assert.equal(h.timers.size,0);
 });
}
test('local expiry drops people and closes a stale recipient composer even without a successful poll',async()=>{const h=setup();h.ui.showCafe(h.cafe);await flush();h.buttons(h.byId('cafePresencePeople'))[0].click();h.setNow(NOW+7200001);const expiry=[...h.timers.values()].find(t=>t.delay>15000);expiry.fn();assert.equal(h.byId('cafeProposalDialog').open,false);assert.equal(h.byId('cafePresencePeople').querySelectorAll('button').length,0);h.ui.hide();});
test('hostile nickname/proposal strings are text nodes, not injected HTML',async()=>{const h=setup({checkins:[{...peer,nickname:'<img src=x onerror=alert(1)>'}],ownCheckin:null,received:[{...proposal,direction:'received',text:'<script>bad()</script>'}]});h.ui.showCafe(h.cafe);await flush();assert.match(h.byId('cafePresencePeople').textContent,/<img/);assert.equal(h.byId('cafePresencePeople').querySelectorAll('img').length,0);h.ui.showInbox();await flush();assert.match(h.byId('receivedProposals').textContent,/<script>/);assert.equal(h.byId('receivedProposals').querySelectorAll('script').length,0);h.ui.hide();});

test('bounded empty-feed copy does not claim absence beyond the returned page',async()=>{const h=setup({checkins:[],ownCheckin:null});h.setHandler((path,options)=>path===''&&options.method==='GET'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[],ownCheckin:null,hasMore:true})}:null);h.ui.showCafe(h.cafe);await flush();assert.match(h.byId('cafePresencePeople').textContent,/현재 표시 목록에는 없어요/);assert.doesNotMatch(h.byId('cafePresencePeople').textContent,/아직 체크인한 사람이 없어요/);h.ui.hide();});
test('moderation copy states 30-day feature-only blocking and report deletion from both inboxes',async()=>{const h=setup({received:[{...proposal,direction:'received'}]});h.ui.showInbox();await flush();const list=h.byId('receivedProposals');h.buttons(list).find(b=>b.textContent==='신고').click();assert.match(h.byId('cafeProposalDialog').textContent,/제안 내용을 지우고 양쪽 제안함에서 숨겨요/);assert.match(h.byId('cafeProposalDialog').textContent,/신고 사유를 기록하며 실시간 검토는 없어요/);h.buttons(h.byId('cafeProposalDialog')).find(b=>b.textContent==='취소').click();h.buttons(list).find(b=>b.textContent==='차단').click();assert.match(h.byId('cafeProposalDialog').textContent,/30일간 이 기능에서/);assert.match(h.byId('cafeProposalDialog').textContent,/가상 카페 대화·메모에는 적용되지 않아요/);h.ui.hide();});

test('retention is collapsed, accessible in detail and inbox, and absent from the message composer',async()=>{const h=setup();h.ui.showCafe(h.cafe);await flush();for(const root of [h.ui.section,h.ui.page]){const notice=root.querySelector('.cafe-presence-retention');assert.ok(notice);assert.equal(notice.open,false);assert.equal(notice.querySelector('summary').textContent,'보관 안내');assert.match(notice.textContent,/최대 2시간/);assert.match(notice.textContent,/이후 유효한 요청 때 정리/);assert.match(notice.textContent,/바로 삭제되지는 않아요/);assert.match(notice.textContent,/24시간/);assert.match(notice.textContent,/30일간/);assert.match(notice.textContent,/저장 후 180일에 만료/);assert.match(notice.textContent,/설정에서 직접 지울 수/);}h.buttons(h.byId('cafePresencePeople'))[0].click();assert.equal(h.byId('cafeProposalDialog').querySelector('.cafe-presence-retention'),null);assert.doesNotMatch(h.byId('cafeProposalDialog').textContent,/보관 안내/);h.ui.hide();const css=fs.readFileSync(new URL('../../public/city/cafe-presence.css',import.meta.url),'utf8');assert.match(css,/cafe-presence-retention>summary\{[^}]*min-height:44px/);});

test('closing a proposal after polling returns focus to the replacement action',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 const trigger=h.buttons(h.byId('cafePresencePeople'))[0];trigger.focus();trigger.click();
 await h.ui.refresh();await flush();assert.equal(trigger.isConnected,false);
 h.buttons(h.byId('cafeProposalDialog')).find(b=>b.textContent==='닫기').click();
 const replacement=h.buttons(h.byId('cafePresencePeople'))[0];
 assert.equal(h.document.activeElement,replacement);assert.equal(replacement.isConnected,true);
 h.ui.hide();
});
test('expired proposal target returns focus to refresh without sending anything',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();const trigger=h.buttons(h.byId('cafePresencePeople'))[0];trigger.focus();trigger.click();
 h.setNow(NOW+7200001);await h.ui.refresh();await flush();
 assert.equal(h.byId('cafeProposalDialog').open,false);assert.equal(h.document.activeElement.textContent,'새로고침');assert.equal(h.document.activeElement.isConnected,true);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});
test('hiding proposal screen does not move focus back into hidden content',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();const trigger=h.buttons(h.byId('cafePresencePeople'))[0];trigger.focus();trigger.click();
 h.body.focus();h.ui.hide();assert.equal(h.document.activeElement,h.body);assert.equal(h.byId('cafeProposalDialog').open,false);
});

test('refresh disables an open draft only after its exact target already has a sent proposal',async()=>{
 const sent=[],h=setup({sent});h.ui.showCafe(h.cafe);await flush();
 h.buttons(h.byId('cafePresencePeople'))[0].click();
 const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText'),submit=h.buttons(dialog).find(b=>b.type==='submit');
 input.value='아직 보내지 않은 초안';input.dispatchEvent({type:'input'});
 sent.push({...proposal,checkinId:'different-peer',direction:'sent'});await h.ui.refresh();assert.equal(submit.disabled,false);
 sent.push({...proposal,direction:'sent'});await h.ui.refresh();
 assert.equal(dialog.open,true);assert.equal(submit.disabled,true);assert.match(dialog.textContent,/이미 제안했어요/);assert.equal(input.value,'아직 보내지 않은 초안');
 // One-time proposal stays spent even if a later inbox no longer returns it.
 sent.pop();await h.ui.refresh();await dialog.querySelector('form').onsubmit({preventDefault(){}});
 assert.equal(submit.disabled,true);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});
test('server duplicate conflict disables further submission without losing the draft',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();h.buttons(h.byId('cafePresencePeople'))[0].click();
 const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText'),form=dialog.querySelector('form'),submit=h.buttons(dialog).find(b=>b.type==='submit');
 input.value='보낼 수 없는 초안';input.dispatchEvent({type:'input'});
 h.setHandler((path,options)=>options.method==='POST'?{ok:false,status:409,json:async()=>({code:'proposal_already_sent',error:'이 체크인에는 이미 제안했어요.'})}:null);
 await form.onsubmit({preventDefault(){}});assert.equal(submit.disabled,true);assert.equal(input.value,'보낼 수 없는 초안');
 await form.onsubmit({preventDefault(){}});assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);h.ui.hide();
});

test('a focused offer action that becomes disabled after refresh falls back to this cafe refresh',async()=>{
 const sent=[],h=setup({sent});h.ui.showCafe(h.cafe);await flush();
 const action=h.buttons(h.byId('cafePresencePeople'))[0];action.focus();
 assert.equal(h.document.activeElement,action);
 sent.push({...proposal,direction:'sent'});
 await h.ui.refresh();await flush();
 assert.equal(action.isConnected,false);
 assert.equal(h.buttons(h.byId('cafePresencePeople'))[0].disabled,true);
 const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');
 assert.equal(h.document.activeElement,refresh);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});

test('same-target receipt while composing preserves modal focus and closes onto cafe refresh',async()=>{
 const sent=[],h=setup({sent});h.ui.showCafe(h.cafe);await flush();
 const trigger=h.buttons(h.byId('cafePresencePeople'))[0];trigger.focus();trigger.click();
 const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
 input.value='이 탭에서 보내지 않은 초안';input.dispatchEvent({type:'input'});input.focus();
 sent.push({...proposal,direction:'sent'});await h.ui.refresh();
 assert.equal(dialog.open,true);assert.equal(h.document.activeElement,input,'refresh must not steal focus out of the active composer');
 assert.equal(input.value,'이 탭에서 보내지 않은 초안');
 assert.equal(h.buttons(dialog).find(b=>b.type==='submit').disabled,true);
 assert.equal(trigger.isConnected,false);assert.equal(h.buttons(h.byId('cafePresencePeople'))[0].disabled,true);
 await dialog.querySelector('form').onsubmit({preventDefault(){}});
 h.buttons(dialog).find(b=>b.textContent==='닫기').click();
 const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');
 assert.equal(dialog.open,false);assert.equal(h.document.activeElement,refresh);
 assert.equal(refresh.disabled,false);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});

test('failed presence poll pauses an unsent draft and offers an in-dialog read-only recovery',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 h.buttons(h.byId('cafePresencePeople'))[0].click();
 const dialog=h.byId('cafeProposalDialog'),form=dialog.querySelector('form'),input=h.byId('cafeProposalText');
 const send=h.buttons(dialog).find(b=>b.type==='submit');
 input.value='초안은 그대로';input.dispatchEvent({type:'input'});input.focus();
 h.setHandler((_p,o)=>o.method==='GET'?{ok:false,status:500,json:async()=>({error:'일시적 읽기 실패'})}:null);
 const poll=[...h.timers.entries()].find(([,t])=>t.delay===15000);assert.ok(poll);
 h.timers.delete(poll[0]);await poll[1].fn();
 assert.equal(h.client.ready,false);assert.equal(dialog.open,true);
 assert.equal(send.disabled,true,'no enabled submit without a verified snapshot');
 assert.match(dialog.textContent,/최신 목록.*확인.*보낼 수 있어요/);
 assert.equal(input.value,'초안은 그대로');assert.equal(h.document.activeElement,input);
 await form.onsubmit({preventDefault(){}});
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
 const recovery=h.buttons(dialog).find(b=>b.textContent==='최신 목록 새로고침');assert.ok(recovery&&!recovery.hidden);
 recovery.focus();h.setHandler(null);await recovery.click();
 assert.equal(h.client.ready,true);assert.equal(dialog.open,true);assert.equal(send.disabled,false);
 assert.equal(input.value,'초안은 그대로');assert.equal(h.document.activeElement,input);
 assert.equal(recovery.hidden,true);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});

test('recovering from a read failure never auto-sends nor re-enables a now-missing recipient',async()=>{
 const checkins=[peer,own],h=setup({checkins});h.ui.showCafe(h.cafe);await flush();
 const trigger=h.buttons(h.byId('cafePresencePeople'))[0];trigger.focus();trigger.click();
 const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
 input.value='만료되기 전 초안';input.dispatchEvent({type:'input'});
 h.setHandler(()=>({ok:false,status:503,json:async()=>({error:'일시적인 읽기 실패'})}));await h.ui.refresh();
 const recovery=h.buttons(dialog).find(b=>b.textContent==='최신 목록 새로고침');
 assert.ok(recovery&&!recovery.hidden);recovery.focus();
 checkins.shift();h.setHandler(null);await recovery.click();
 assert.equal(dialog.open,false);
 assert.match(h.ui.section.textContent,/상대의 체크인이 끝났어요/);
 assert.equal(h.document.activeElement.textContent,'새로고침');
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});

test('unknown write outcome still uses exact replay, not the read-failure recovery',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 h.buttons(h.byId('cafePresencePeople'))[0].click();
 const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText'),form=dialog.querySelector('form');
 input.value='같은 요청의 초안';input.dispatchEvent({type:'input'});
 h.setHandler((_p,o)=>{if(o.method==='POST')throw Error('response lost');});
 await form.onsubmit({preventDefault(){}});
 const fresh=h.buttons(dialog).find(b=>b.textContent==='결과 새로고침'),retry=h.buttons(dialog).find(b=>b.textContent==='같은 요청 다시 확인');
 assert.ok(fresh&&!fresh.hidden&&retry&&!retry.hidden);
 assert.equal(retry.disabled,true);assert.equal(input.value,'같은 요청의 초안');
 assert.equal(h.buttons(dialog).find(b=>b.type==='submit').disabled,true);
 assert.ok(!h.buttons(dialog).some(b=>b.textContent==='최신 목록 새로고침'&&!b.hidden));
 h.setHandler(null);await fresh.click();
 assert.equal(retry.disabled,false);assert.equal(dialog.open,true);
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 h.setHandler((_p,o)=>o.method==='POST'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,proposal:{...proposal,...JSON.parse(o.body),direction:'sent'}})}:null);
 await retry.click();
 const writes=h.calls.filter(c=>c.options.method==='POST');
 assert.equal(writes.length,2);assert.deepEqual(writes[0].body,writes[1].body);
 assert.equal(dialog.open,false);
 h.ui.hide();
});

const firePresencePoll=h=>{
 const next=[...h.timers.entries()].find(([,t])=>t.delay===15000);assert.ok(next);
 h.timers.delete(next[0]);return next[1].fn();
};

test('routine inbox poll leaves the focusable refresh control and live region quiet while reads finish',async()=>{
 const h=setup({received:[{...proposal,direction:'received'}]});h.ui.showInbox();await flush();
 const refresh=h.buttons(h.ui.page).find(b=>b.textContent==='새로고침');
 const status=h.ui.page.querySelector('.presence-status');refresh.focus();h.statusWrites.length=0;
 let release;const gate=new Promise(resolve=>release=resolve);
 h.setHandler(async()=>{await gate;return null;});
 const read=firePresencePoll(h);await flush();
 assert.equal(refresh.disabled,false,'automatic GET must not disable a focused manual control');
 assert.deepEqual(h.statusWrites.filter(e=>e.element===status).map(e=>e.text),[]);
 release();await read;
 assert.equal(h.document.activeElement,refresh);assert.equal(h.client.ready,true);
 assert.deepEqual(h.statusWrites.filter(e=>e.element===status).map(e=>e.text),[]);
 assert.equal(h.calls.length,6);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 assert.equal([...h.timers.values()].filter(t=>t.delay===15000).length,1);
 h.ui.hide();
});

test('background network failure is announced once, recovery clears it, and manual refresh is still announced',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 const status=h.ui.section.querySelector('.presence-status');h.statusWrites.length=0;
 h.setHandler(()=>({ok:false,status:500,json:async()=>({error:'일시적 연결 문제'})}));
 await firePresencePoll(h);await firePresencePoll(h);
 assert.equal(h.client.ready,false);
 assert.deepEqual(h.statusWrites.filter(e=>e.element===status).map(e=>e.text),['일시적 연결 문제']);
 h.setHandler(null);await firePresencePoll(h);
 assert.equal(h.client.ready,true);assert.equal(status.textContent,'');
 h.statusWrites.length=0;
 await h.ui.refresh();
 assert.deepEqual(h.statusWrites.filter(e=>e.element===status).map(e=>e.text),['불러오는 중…','']);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('manual refresh can join an already running background GET without duplicate requests or timers',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침'),status=h.ui.section.querySelector('.presence-status');
 let release;const gate=new Promise(resolve=>release=resolve);h.setHandler(async()=>{await gate;return null;});
 const poll=firePresencePoll(h);await flush();
 const manual=refresh.click();assert.equal(status.textContent,'불러오는 중…');
 release();await Promise.all([manual,poll]);assert.equal(status.textContent,'');
 assert.equal(h.calls.length,6);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 assert.equal([...h.timers.values()].filter(t=>t.delay===15000).length,1);h.ui.hide();
});

test('quiet poll still announces definitive reconciliation and never sends a second proposal',async()=>{
 const sent=[],h=setup({sent});h.ui.showCafe(h.cafe);await flush();
 h.buttons(h.byId('cafePresencePeople'))[0].click();
 const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText'),status=h.ui.section.querySelector('.presence-status');
 input.value='정확한 원 요청';input.dispatchEvent({type:'input'});
 h.setHandler((_p,o)=>{if(o.method==='POST')throw Error('result lost');});
 await dialog.querySelector('form').onsubmit({preventDefault(){}});
 const first=h.calls.find(c=>c.options.method==='POST');assert.equal(dialog.open,true);
 assert.ok(h.client.pending?.uncertain);
 h.setHandler(null);h.statusWrites.length=0;
 sent.push({...proposal,direction:'sent',requestId:first.body.requestId});
 await firePresencePoll(h);
 assert.equal(dialog.open,false);assert.equal(h.client.pending,null);
 assert.deepEqual(h.statusWrites.filter(e=>e.element===status).map(e=>e.text),['앞선 요청의 처리 결과를 확인했어요.']);
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 assert.equal(h.buttons(h.byId('cafePresencePeople'))[0].disabled,true);
 h.ui.hide();
});

test('quiet poll with unchanged cafe results keeps a native action available on the same DOM node',async()=>{
 const checkins=[peer,own],h=setup({checkins});h.ui.showCafe(h.cafe);await flush();
 const people=h.byId('cafePresencePeople'),trigger=h.buttons(people)[0];trigger.focus();
 await firePresencePoll(h);
 assert.equal(h.buttons(people)[0],trigger,'an identical background snapshot must not disconnect a pressed/focused button');
 assert.equal(h.document.activeElement,trigger);
 assert.ok(trigger.isConnected&&!trigger.disabled);
 assert.equal(h.calls.length,6);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 trigger.click();assert.equal(h.byId('cafeProposalDialog').open,true);
 h.ui.hide();
});

test('quiet inbox retains the original button only while the action remains identical',async()=>{
 const items=[{...proposal,direction:'received'}],h=setup({received:items});h.ui.showInbox();await flush();
 const inbox=h.byId('receivedProposals'),findDecline=()=>h.buttons(inbox).find(b=>b.textContent==='거절'),original=findDecline();
 assert.ok(original);original.focus();await firePresencePoll(h);assert.equal(findDecline(),original);
 items[0]={...items[0],status:'declined'};await firePresencePoll(h);
 assert.equal(findDecline(),undefined);assert.equal(original.isConnected,false);
 assert.equal(h.document.activeElement.textContent,'새로고침');assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});

test('unchanged rows keep the newly server-adjusted local expiry schedule',async()=>{
 const h=setup({checkins:[{...peer,expiresAt:NOW+90000}],ownCheckin:null});h.ui.showCafe(h.cafe);await flush();
 const trigger=h.buttons(h.byId('cafePresencePeople'))[0];
 const expiry=()=>[...h.timers.values()].find(t=>t.delay>15000);
 assert.equal(expiry()?.delay,90001);
 h.setHandler((path,o)=>path===''&&o.method==='GET'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW+45000,checkins:[{...peer,expiresAt:NOW+90000}],ownCheckin:null})}:null);
 await firePresencePoll(h);
 assert.equal(h.buttons(h.byId('cafePresencePeople'))[0],trigger);
 assert.equal(expiry()?.delay,45001,'retained rows still follow the refreshed server clock');
 h.setNow(NOW+45001);expiry().fn();
 assert.equal(trigger.isConnected,false);
 assert.equal(h.buttons(h.byId('cafePresencePeople')).length,0);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('open inbox moderation stops exposing an expired private target without any writes',async()=>{
 const item={...proposal,direction:'received',expiresAt:NOW+90000};
 const h=setup({received:[item]});h.ui.showInbox();await flush();
 const trigger=h.buttons(h.byId('receivedProposals')).find(b=>b.textContent==='신고');trigger.focus();trigger.click();
 const dialog=h.byId('cafeProposalDialog');assert.equal(dialog.open,true);assert.match(dialog.textContent,/다른 사람/);
 const old=h.buttons(dialog).find(b=>b.textContent==='신고하고 숨기기');
 h.setNow(NOW+90001);[...h.timers.values()].find(t=>t.delay>15000).fn();
 assert.equal(dialog.open,false);assert.doesNotMatch(dialog.textContent,/다른 사람/);
 assert.equal(h.document.activeElement.textContent,'새로고침');
 await old.click();assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('reconciled missing cafe checkin dismisses its pending block confirmation without a write',async()=>{
 const entries=[peer,own],h=setup({checkins:entries});h.ui.showCafe(h.cafe);await flush();
 const trigger=h.buttons(h.byId('cafePresencePeople')).find(b=>b.textContent==='차단');trigger.focus();trigger.click();
 const dialog=h.byId('cafeProposalDialog');assert.equal(dialog.open,true);
 entries.shift();await firePresencePoll(h);
 assert.equal(dialog.open,false);assert.doesNotMatch(dialog.textContent,/다른 사람/);
 assert.equal(h.document.activeElement.textContent,'새로고침');
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('a moderation confirmation cannot send an expired target before its timer has fired',async()=>{
 const h=setup({received:[{...proposal,direction:'received',expiresAt:NOW+30000}]});
 h.ui.showInbox();await flush();
 h.buttons(h.byId('receivedProposals')).find(b=>b.textContent==='거절').click();
 const dialog=h.byId('cafeProposalDialog'),submit=h.buttons(dialog).at(-1);
 let invoked=0;h.client.moderate=async()=>{invoked++;throw Error('test guard');};
 h.setNow(NOW+35000);await submit.click();
 assert.equal(invoked,0);assert.equal(dialog.open,false);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('a cafe selected while the preceding check-in finishes reads immediately after the write settles',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();
 let release,committed=false;const gate=new Promise(resolve=>release=resolve);
 h.setHandler((path,o)=>o.method==='POST'?gate.then(()=>{committed=true;return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin:own})};}):
  path===''&&committed?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,own],ownCheckin:own})}:null);
 const writing=h.byId('cafeCheckin').click();await flush();assert.equal(h.client.busy,true);
 h.ui.showCafe({key:'real-cafe-b',name:'실제 카페 B'});await flush();
 assert.equal(h.byId('cafeCheckin').disabled,true);
 const readsBefore=h.calls.filter(c=>c.options.method==='GET').length;
 release();await writing;await flush();
 assert.equal(h.calls.filter(c=>c.options.method==='GET').length,readsBefore+3);
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 assert.equal(h.byId('cafeCheckin').disabled,false);
 assert.match(h.ui.section.textContent,/실제 카페 B/);
 assert.doesNotMatch(h.ui.section.textContent,/화면이 바뀌었어요/);
 h.ui.hide();
});

test('a view hidden before the preceding mutation settles does not start a deferred read',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();
 let release;const gate=new Promise(resolve=>release=resolve);
 h.setHandler((path,o)=>o.method==='POST'?gate.then(()=>({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW})})):null);
 const writing=h.byId('cafeCheckin').click();await flush();
 h.ui.showInbox();h.ui.hide();
 const readsBefore=h.calls.filter(c=>c.options.method==='GET').length;
 release();await writing;await flush();
 assert.equal(h.calls.filter(c=>c.options.method==='GET').length,readsBefore);
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 assert.equal(h.timers.size,0);
});

test('a retry finishing on the old cafe leaves no stale message in a newly chosen panel',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();
 h.setHandler((_path,o)=>{if(o.method==='POST')throw new Error('brief loss');});
 await h.byId('cafeCheckin').click();await h.ui.refresh();
 assert.ok(h.client.pending?.uncertain);assert.equal(h.client.ready,true);
 let release;const gate=new Promise(resolve=>release=resolve);
 h.setHandler((_path,o)=>o.method==='POST'?gate.then(()=>({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW})})):null);
 const retry=h.buttons(h.ui.section).find(b=>b.textContent==='같은 요청 다시 확인');
 const pending=retry.click();await flush();h.ui.showInbox();
 h.statusWrites.length=0;
 release();await pending;await flush();
 assert.equal(h.client.ready,true);assert.ok(h.client.pending?.uncertain);
 assert.ok(!h.statusWrites.some(e=>e.text.includes('화면이 바뀌었어요')));
 assert.match(h.ui.page.querySelector('.presence-status').textContent,/다시 보내지 말고/);
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,2,'initial and explicit retry only');
 h.ui.hide();
});

test('deferred read follows only the final panel after two switches before the write settles',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();
 let release;const gate=new Promise(resolve=>release=resolve);
 h.setHandler((_path,o)=>o.method==='POST'?gate.then(()=>({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW})})):null);
 const write=h.byId('cafeCheckin').click();await flush();
 h.ui.showCafe({key:'real-cafe-b',name:'실제 카페 B'});h.ui.showInbox();
 assert.equal(h.ui.page.hidden,false);assert.equal(h.ui.section.hidden,true);
 const readsBefore=h.calls.filter(c=>c.options.method==='GET').length;release();await write;await flush();
 assert.equal(h.calls.filter(c=>c.options.method==='GET').length,readsBefore+3);
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 assert.equal(h.ui.page.hidden,false);assert.equal(h.ui.section.hidden,true);assert.equal(h.client.ready,true);
 assert.equal([...h.timers.values()].filter(t=>t.delay===15000).length,1);h.ui.hide();
});

test('auth loss prevents any deferred background read or retry from the old check-in',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();
 let release;const gate=new Promise(resolve=>release=resolve);
 h.setHandler((_path,o)=>o.method==='POST'?gate.then(()=>({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW})})):null);
 const write=h.byId('cafeCheckin').click();await flush();h.ui.showInbox();
 h.emit('pangyo-auth-required');const readsBefore=h.calls.filter(c=>c.options.method==='GET').length;
 release();await write;await flush();
 assert.equal(h.client.authRequired,true);assert.equal(h.client.pending,null);
 assert.equal(h.calls.filter(c=>c.options.method==='GET').length,readsBefore);
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 assert.equal(h.timers.size,0);h.ui.hide();
});

test('an already active check-in reports its real deadline instead of falsely adding two hours',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();
 const receipt={...own,createdAt:NOW-7140000,expiresAt:NOW+60000};
 let committed=false;
 h.setHandler((path,o)=>{
  if(o.method==='POST'){committed=true;return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin:receipt})};}
  if(path===''&&committed)return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,receipt],ownCheckin:receipt})};
 });
 await h.byId('cafeCheckin').click();
 const actual=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(receipt.expiresAt);
 assert.deepEqual(h.statuses,['체크인 등록을 확인했어요.']);
 assert.match(h.byId('cafeCheckinConfirmed').textContent,new RegExp(actual+' KST까지'));
 assert.equal(h.byId('cafeCheckin').hidden,true);assert.match(h.byId('cafeCheckinConfirmed').textContent,/이 카페에 체크인 중/);
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 h.ui.hide();
});

test('an incomplete successful check-in response never announces success or automatically posts again',async()=>{
 for(const checkin of [undefined,{...own,cafeId:'real-cafe-b'},{...own,own:false},{...own,expiresAt:NOW}]){
  const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();
  h.setHandler((_path,o)=>o.method==='POST'?{ok:true,status:201,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin})}:null);
  await h.byId('cafeCheckin').click();
  assert.deepEqual(h.statuses,[]);
  assert.equal(h.client.pending?.uncertain,true);
  assert.match(h.ui.section.querySelector('.presence-status').textContent,/응답을 확인하지 못했어요/);
  assert.equal(h.byId('cafeCheckin').disabled,true);
  await h.ui.refresh();
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  assert.deepEqual(h.statuses,[]);
  h.ui.hide();
 }
});

test('real phone footer never carries an old check-in receipt to a new cafe or after account loss',async()=>{
 for(const leave of [h=>h.ui.showCafe({key:'real-cafe-b',name:'실제 카페 B'}),h=>h.emit('pangyo-auth-required'),h=>h.ui.hide()]){
  const h=setup({ownCheckin:null,checkins:[peer],realFooter:true});h.ui.showCafe(h.cafe);await flush();
  await h.byId('cafeCheckin').click();
  assert.match(h.footer.textContent,/체크인 등록을 확인했어요/);
  leave(h);await flush();
  assert.equal(h.footer.textContent,'');
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  h.ui.hide();
 }
});

test('discarding the check-in receipt does not clear newer feedback from another phone action',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer],realFooter:true});h.ui.showCafe(h.cafe);await flush();
 await h.byId('cafeCheckin').click();assert.match(h.footer.textContent,/체크인 등록을 확인했어요/);
 h.context.feedback('저장한 장소에서 뺐어요.');
 h.ui.hide();
 assert.equal(h.footer.textContent,'저장한 장소에서 뺐어요.');
});

test('a completed moderation cannot paint an old receipt after auth loss during its readback',async()=>{
 const h=setup({received:[{...proposal,direction:'received'}],realFooter:true});h.ui.showInbox();await flush();
 h.buttons(h.byId('receivedProposals')).find(b=>b.textContent==='거절').click();
 let release,wrote=false;
 const gate=new Promise(resolve=>release=resolve);
 h.setHandler((path,o)=>{
  if(o.method==='POST'){wrote=true;return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,ok:true})};}
  if(wrote&&path==='')return gate;
 });
 const submit=h.buttons(h.byId('cafeProposalDialog')).at(-1).click();await flush();
 assert.equal(wrote,true);assert.equal(h.client.busy,false);
 h.emit('pangyo-auth-required');release({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[],ownCheckin:null})});
 await submit;assert.equal(h.footer.textContent,'');
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 h.ui.hide();
});

test('pressing end after the current check-in expires but before its local timer sends no delete',async()=>{
 const expiring={...own,expiresAt:NOW+30000};
 const h=setup({checkins:[peer,expiring],ownCheckin:expiring,realFooter:true});h.ui.showCafe(h.cafe);await flush();
 const end=h.byId('cafeCheckinEnd');assert.equal(end.hidden,false);
 h.setNow(NOW+30000);await end.click();
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
 assert.equal(end.hidden,true);
 assert.equal(h.byId('cafeCheckin').disabled,false);
 assert.equal(h.footer.textContent,'');
 h.ui.hide();
});

test('the end button refreshes a vanished check-in after 404 and preserves a newer different cafe check-in',async()=>{
 const h=setup({realFooter:true});h.ui.showCafe(h.cafe);await flush();
 const replacement={...own,id:'mine-new',cafeId:'real-cafe-b'};
 let disappeared=false;
 h.setHandler((path,o)=>{
  if(o.method==='DELETE'){disappeared=true;return {ok:false,status:404,json:async()=>({code:'not_found',error:'현재 이용할 수 없는 체크인 또는 제안입니다.',viewerBinding:'private-a'})};}
  if(disappeared&&o.method==='GET'&&path==='')return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,replacement],ownCheckin:replacement})};
 });
 await h.byId('cafeCheckinEnd').click();
 assert.deepEqual(h.calls.filter(c=>c.options.method!=='GET').map(c=>[c.path,c.options.method]),[['/mine','DELETE']]);
 assert.equal(h.calls.filter(c=>c.options.method==='GET').length,6);
 assert.equal(h.client.ownCheckin?.id,'mine-new');
 assert.equal(h.byId('cafeCheckin').textContent,'이 카페로 체크인 옮기기');
 assert.doesNotMatch(h.footer.textContent,/끝냈어요/);
 h.ui.hide();
});

test('a focused proposal composer cannot submit a recipient who expired before its timer runs',async()=>{
 const h=setup({checkins:[{...peer,expiresAt:NOW+30000},own],realFooter:true});h.ui.showCafe(h.cafe);await flush();
 const offer=h.buttons(h.byId('cafePresencePeople'))[0];offer.focus();offer.click();
 const dialog=h.byId('cafeProposalDialog'),form=dialog.querySelector('form'),input=h.byId('cafeProposalText');
 input.value='잠깐 커피 어때요?';input.dispatchEvent({type:'input'});
 h.setNow(NOW+30000);await form.onsubmit({preventDefault(){}});
 assert.ok(h.calls.every(c=>c.options.method==='GET'));assert.equal(dialog.open,false);
 assert.equal(h.document.activeElement.textContent,'새로고침');
 assert.match(h.ui.section.querySelector('.presence-status').textContent,/상대의 체크인이 끝났어요/);
 assert.equal(h.footer.textContent,'');h.ui.hide();
});

test('a definitive unavailable-recipient reply closes stale composer without resending or retargeting',async()=>{
 const h=setup({realFooter:true});h.ui.showCafe(h.cafe);await flush();
 const offer=h.buttons(h.byId('cafePresencePeople'))[0];offer.focus();offer.click();
 const dialog=h.byId('cafeProposalDialog'),form=dialog.querySelector('form'),input=h.byId('cafeProposalText');
 input.value='첫 제안';input.dispatchEvent({type:'input'});
 const replacement={...peer,id:'peer-new'};let gone=false;
 h.setHandler((path,o)=>{
  if(o.method==='POST'){gone=true;return {ok:false,status:404,json:async()=>({code:'not_found',error:'현재 이용할 수 없는 체크인 또는 제안입니다.',viewerBinding:'private-a'})};}
  if(gone&&path===''&&o.method==='GET')return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[replacement,own],ownCheckin:own})};
 });
 await form.onsubmit({preventDefault(){}});
 assert.equal(dialog.open,false);assert.equal(h.document.activeElement.textContent,'새로고침');
 assert.match(h.ui.section.querySelector('.presence-status').textContent,/이 체크인에는 더 이상 제안할 수 없어요/);
 assert.equal(h.calls.filter(c=>c.options.method==='GET').length,6);
 assert.deepEqual(h.calls.filter(c=>c.options.method==='POST').map(c=>c.body.checkinId),['peer']);
 assert.equal(h.footer.textContent,'');
 const newOffer=h.buttons(h.byId('cafePresencePeople'))[0];newOffer.click();
 assert.equal(h.byId('cafeProposalText').value,'');
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 h.ui.hide();
});

test('login from a cafe returns to cafe search, while inbox login keeps its own destination',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 const detailLink=h.ui.section.querySelector('.visitor-signin'),inboxLink=h.ui.page.querySelector('.visitor-signin');
 assert.equal(detailLink.hidden,true);assert.equal(inboxLink.hidden,true);
 h.emit('pangyo-auth-required');
 const signinDestination=a=>{
  const link=new URL(a.href,'https://fixture.invalid');
  assert.equal(link.origin,'https://fixture.invalid');assert.equal(link.pathname,'/signin-with-chatgpt');assert.equal(a.target,'_top');
  assert.equal([...link.searchParams.keys()].join(','),'return_to');
  return link.searchParams.get('return_to');
 };
 assert.equal(detailLink.hidden,false);assert.equal(signinDestination(detailLink),'/city/index.html?phone=cafes');
 assert.equal(signinDestination(inboxLink),'/city/index.html?phone=proposals');
 // Run the exact landing dispatcher with the link produced by this fixture, without a real login.
 for(const [link,view] of [[detailLink,'cafes'],[inboxLink,'proposals']]){
  const location=new URL(signinDestination(link),'https://fixture.invalid'),actions=[];
  const history={state:null,replaceState:(_state,_title,path)=>actions.push(['clean',path])};
  const landing={URL,URLSearchParams,location,history,document:{getElementById:()=>null},navigate:(v,focus)=>actions.push(['navigate',v,focus]),open:v=>actions.push(['open',v])};
  vm.runInNewContext(phone.slice(phone.indexOf('// Same-origin room phone entry.')),landing);
  assert.deepEqual(actions,[['navigate',view,false],['open',view],['clean','/city/index.html']]);
 }
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('confirmed presence reads as a status, not as a disabled extra action, and restores the check-in on expiry',async()=>{
 const expiring={...own,expiresAt:NOW+30000};
 const h=setup({checkins:[peer,expiring],ownCheckin:expiring});h.ui.showCafe(h.cafe);await flush();
 const checkin=h.byId('cafeCheckin'),end=h.byId('cafeCheckinEnd');
 const confirmation=h.byId('cafeCheckinConfirmed');
 assert.equal(checkin.hidden,true);assert.equal(end.hidden,false);assert.equal(end.disabled,false);
 assert.equal(confirmation.hidden,false);assert.match(confirmation.textContent,/이 카페에 체크인 중 · .* KST까지/);
 assert.equal(end.getAttribute('aria-describedby'),confirmation.id);
 end.focus();h.setNow(NOW+30001);[...h.timers.values()].find(t=>t.delay===30001).fn();
 assert.equal(confirmation.hidden,true);assert.equal(end.hidden,true);
 assert.equal(checkin.hidden,false);assert.equal(checkin.disabled,false);assert.equal(checkin.textContent,'나 여기 있어');
 assert.equal(h.document.activeElement,checkin);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('presence in a different cafe leaves the move action visible with the existing explicit disclosure',async()=>{
 const h=setup();h.ui.showCafe({...h.cafe,key:'real-cafe-b',name:'실제 카페 B'});await flush();
 const checkin=h.byId('cafeCheckin'),end=h.byId('cafeCheckinEnd');
 assert.equal(checkin.hidden,false);assert.equal(checkin.disabled,false);assert.equal(checkin.textContent,'이 카페로 체크인 옮기기');
 assert.equal(end.hidden,false);assert.equal(end.getAttribute('aria-describedby'),'cafeCheckinConfirmed');
 assert.match(h.byId('cafeCheckinConfirmed').textContent,/다른 카페에 체크인 중/);
 assert.match(h.ui.section.querySelector('.presence-disclosure').textContent,/이전 체크인은 끝나요/);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});


test('a read-confirmed check-in preserves keyboard continuity when it replaces the focused action',async()=>{
 const h=setup({checkins:[peer],ownCheckin:null});h.ui.showCafe(h.cafe);await flush();
 h.byId('cafeCheckin').focus();
 h.setHandler((path,o)=>path===''&&o.method==='GET'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,own],ownCheckin:own})}:null);
 await firePresencePoll(h);
 assert.equal(h.byId('cafeCheckin').hidden,true);
 assert.equal(h.document.activeElement,h.byId('cafeCheckinConfirmed'));
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('successful check-in hands surviving button focus to noninteractive status without overriding independent focus',async()=>{
 for(const moved of [false,true]){
  const h=setup({checkins:[peer],ownCheckin:null});h.ui.showCafe(h.cafe);await flush();
  const checkin=h.byId('cafeCheckin'),inbox=h.buttons(h.ui.section).find(b=>b.textContent==='커피챗 제안함');
  let release,posted=false;const gate=new Promise(resolve=>release=resolve);
  h.setHandler((path,o)=>o.method==='POST'?gate.then(()=>{posted=true;return {ok:true,status:201,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin:own})};}):
   (posted&&path===''&&o.method==='GET'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,own],ownCheckin:own})}:null));
  checkin.focus();const posting=checkin.click();await flush();
  if(moved)inbox.focus();
  release();await posting;
  assert.equal(checkin.hidden,true);
  assert.equal(h.document.activeElement,moved?inbox:h.byId('cafeCheckinConfirmed'));
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  h.ui.hide();
 }
});

test('confirmed status keeps keyboard continuity if it expires while focused, without resending',async()=>{
 for(const moved of [false,true]){
  const mine={...own,expiresAt:NOW+30000},h=setup({checkins:[peer,mine],ownCheckin:mine});
  h.ui.showCafe(h.cafe);await flush();
  const status=h.byId('cafeCheckinConfirmed'),checkin=h.byId('cafeCheckin'),inbox=h.buttons(h.ui.section).find(b=>b.textContent==='커피챗 제안함');
  status.focus();assert.equal(h.document.activeElement,status);
  if(moved)inbox.focus();
  h.setNow(NOW+30001);[...h.timers.values()].find(t=>t.delay===30001).fn();
  assert.equal(status.hidden,true);assert.equal(checkin.disabled,false);
  assert.equal(h.document.activeElement,moved?inbox:checkin);
  assert.equal(h.calls.length,3);assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
 }
});

test('if a failed refresh removes focused confirmed status, use the read-only refresh action',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 const status=h.byId('cafeCheckinConfirmed'),refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침'),checkin=h.byId('cafeCheckin');
 status.focus();assert(refresh);assert.equal(h.document.activeElement,status);
 h.setHandler(()=>({ok:false,status:503,json:async()=>({error:'일시적 오류'})}));
 await firePresencePoll(h);await flush();
 assert.equal(status.hidden,true);assert.equal(checkin.disabled,true);
 assert.equal(h.document.activeElement,refresh);
 assert.equal(h.calls.length,6);assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('confirmed check-in POST remains a read-only acknowledgment while readback waits or fails',async()=>{
 const previous={...own,id:'other-cafe',cafeId:'real-cafe-b'};
 const h=setup({ownCheckin:previous,checkins:[peer,previous],realFooter:true});h.ui.showCafe(h.cafe);await flush();
 let release,wrote=false;const waiting=new Promise(resolve=>release=resolve);
 h.setHandler((path,o)=>{
  if(o.method==='POST'){wrote=true;return {ok:true,status:201,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin:own})};}
  if(wrote&&path===''&&o.method==='GET')return waiting;
 });
 const checkin=h.byId('cafeCheckin'),end=h.byId('cafeCheckinEnd'),status=h.byId('cafeCheckinConfirmed');
 assert.equal(end.hidden,false);assert.match(end.textContent,/다른 카페/);
 const pending=checkin.click();await flush();
 assert.equal(status.hidden,false);assert.match(status.textContent,/체크인 등록 확인/);assert.equal(checkin.hidden,true);
 assert.equal(end.hidden,true);assert.equal(end.disabled,true);assert.equal(h.client.ownCheckin,null);
 assert.doesNotMatch(h.byId('cafePresencePeople').textContent,/체크인한 사람이 없어요/);
 release({ok:false,status:503,json:async()=>({error:'목록 읽기 일시 실패'})});
 await pending;assert.equal(status.hidden,false);assert.match(status.textContent,/체크인 등록 확인/);
 assert.match(h.ui.section.querySelector('.presence-status').textContent,/목록 읽기 일시 실패/);
 assert.equal(end.hidden,true);
 const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');assert.equal(refresh.disabled,false);
 h.setHandler((path,o)=>path===''&&o.method==='GET'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,own],ownCheckin:own})}:null);
 await refresh.click();assert.match(status.textContent,/이 카페에 체크인 중/);
 const currentEnd=h.byId('cafeCheckinEnd');assert.equal(currentEnd.hidden,false);assert.equal(currentEnd.disabled,false);
 assert.equal(end.isConnected,false,'the old other-café control must not reappear with a new target');
 assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,1);h.ui.hide();
});

test('read-only acknowledgment expires, clears on viewer or cafe change, and yields only to authoritative owner state',async()=>{
 for(const action of ['expire','switch','account','current','no longer current']){
  const h=setup({ownCheckin:null,checkins:[peer],realFooter:true});h.ui.showCafe(h.cafe);await flush();
  let release,wrote=false;const waiting=new Promise(resolve=>release=resolve);
  const mine={...own,expiresAt:NOW+30000,nickname:'응답의 사적인 별명'};
  h.setHandler((path,o)=>{
   if(o.method==='POST'){wrote=true;return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin:mine})};}
   if(wrote&&path===''&&o.method==='GET')return waiting;
  });
  const posting=h.byId('cafeCheckin').click();await flush();const state=h.byId('cafeCheckinConfirmed'),end=h.byId('cafeCheckinEnd');
  assert.equal(state.hidden,false);assert.doesNotMatch(state.textContent,/응답의 사적인 별명/);
  if(action==='expire'){
   h.setNow(NOW+30001);[...h.timers.values()].find(t=>t.delay===30001).fn();assert.equal(state.hidden,true);assert.equal(h.footer.textContent,'');
  }else if(action==='switch'){
   h.ui.showCafe({key:'real-cafe-b',name:'실제 카페 B'});assert.equal(state.hidden,true);assert.equal(h.footer.textContent,'');
  }else if(action==='account'){
   h.emit('pangyo-auth-required');assert.equal(state.hidden,true);assert.equal(h.footer.textContent,'');
  }
  const current=action==='current'?mine:null;
  release({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:current?[peer,current]:[peer],ownCheckin:current})});
  await posting;await flush();
  assert.equal(state.hidden,!current);assert.equal(end.hidden,!current);
  if(current)assert.match(state.textContent,/이 카페에 체크인 중/);
  if(action==='no longer current'){
   assert.equal(h.byId('cafeCheckin').hidden,false);assert.equal(h.byId('cafeCheckin').disabled,false);
   assert.equal(h.footer.textContent,'체크인 등록을 확인했어요.');
  }else if(!current)assert.equal(h.footer.textContent,'');
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,1);h.ui.hide();
 }
});

test('explicit exact check-in retry shows the validated receipt but never a termination control before fresh owner read',async()=>{
 for(const scope of ['same cafe','other cafe','inbox']){
  const sameCafe=scope==='same cafe';
  const h=setup({ownCheckin:null,checkins:[peer],realFooter:true});h.ui.showCafe(h.cafe);await flush();
  let posts=0,release;const waiting=new Promise(resolve=>release=resolve);
  h.setHandler((path,o)=>{
   if(o.method==='POST'){
    if(++posts===1)throw Error('Lost check-in response');
    return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin:own})};
   }
   if(posts===2&&path===''&&o.method==='GET')return waiting;
  });
  await h.byId('cafeCheckin').click();
  if(scope==='inbox'){h.ui.showInbox();await flush();}
  else if(!sameCafe){h.ui.showCafe({key:'real-cafe-b',name:'실제 카페 B'});await flush();}
  else await h.ui.refresh();
  const retry=h.buttons(scope==='inbox'?h.ui.page:h.ui.section).find(b=>b.textContent==='같은 요청 다시 확인');
  assert.equal(retry.hidden,false);assert.equal(retry.disabled,false);retry.focus();
  const next=retry.click();await flush();
  const status=h.byId('cafeCheckinConfirmed'),end=h.byId('cafeCheckinEnd');
  assert.equal(status.hidden,!sameCafe);
  if(sameCafe){assert.match(status.textContent,/체크인 등록 확인/);assert.equal(h.document.activeElement,status);}
  else assert.equal(h.footer.textContent,'앞선 요청의 처리를 확인했어요.');
  assert.equal(end.hidden,true);assert.equal(h.client.ownCheckin,null);
  const writes=h.calls.filter(c=>c.options.method!=='GET');
  assert.equal(writes.length,2);assert.equal(writes[0].options.body,writes[1].options.body);
  release({ok:false,status:503,json:async()=>({error:'목록 읽기 일시 실패'})});
  await next;
  assert.equal(status.hidden,!sameCafe);assert.equal(end.hidden,true);
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,2);h.ui.hide();
 }
});

test('an unverified successful proposal response keeps the draft and never falsely confirms sending',async()=>{
 const exact={...proposal,direction:'sent',requestId:'request-1'};
 for(const receipt of [undefined,{...exact,checkinId:'other-checkin'},{...exact,requestId:'other-request'},{...exact,direction:'received'},{...exact,expiresAt:NOW}]){
  const h=setup({realFooter:true});h.ui.showCafe(h.cafe);await flush();
  h.buttons(h.byId('cafePresencePeople'))[0].click();
  const dialog=h.byId('cafeProposalDialog'),form=dialog.querySelector('form'),input=h.byId('cafeProposalText');
  const text='아직 보낸 것으로 확정하면 안 되는 초안';input.value=text;input.dispatchEvent({type:'input'});
  h.setHandler((path,o)=>o.method==='POST'?{ok:true,status:201,json:async()=>({viewerBinding:'private-a',serverTime:NOW,proposal:receipt})}:null);
  await form.onsubmit({preventDefault(){}});
  assert.equal(dialog.open,true);assert.equal(input.value,text);
  assert.equal(h.client.pending?.uncertain,true);
  assert.equal(h.footer.textContent,'');assert.deepEqual(h.statuses,[]);
  assert.match(dialog.textContent,/제안 응답을 확인하지 못했어요/);
  const send=h.buttons(dialog).find(b=>b.type==='submit');assert.equal(send.disabled,true);
  await form.onsubmit({preventDefault(){}});
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  // Read-only reconciliation succeeds only when the exact sent proposal appears.
  let current={...exact,checkinId:'other-checkin'};
  h.setHandler((path,o)=>path==='/proposals'&&o.method==='GET'?
   {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,received:[],sent:[current]})}:null);
  const refresh=h.buttons(dialog).find(b=>b.textContent==='결과 새로고침');
  await refresh.click();assert.equal(dialog.open,true);assert.equal(input.value,text);assert.equal(h.client.pending?.uncertain,true);
  current=exact;
  await refresh.click();
  assert.equal(dialog.open,false);assert.equal(h.client.pending,null);
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);h.ui.hide();
 }
});

test('a definitive one-off conflict prevents reopening the same offer but not new checkins or a new session',async()=>{
 const items=[peer,own],h=setup({checkins:items});h.ui.showCafe(h.cafe);await flush();
 const findOffer=()=>h.buttons(h.byId('cafePresencePeople'))[0];
 findOffer().click();
 const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
 input.value='새로 나누고 싶은 이야기';input.dispatchEvent({type:'input'});
 h.setHandler((path,o)=>o.method==='POST'?{ok:false,status:409,json:async()=>({code:'proposal_already_sent',error:'이 체크인에는 이미 제안했어요.',viewerBinding:'private-a'})}:null);
 await dialog.querySelector('form').onsubmit({preventDefault(){}});
 assert.equal(dialog.open,true);assert.equal(input.value,'새로 나누고 싶은 이야기');
 h.buttons(dialog).find(b=>b.textContent==='닫기').click();
 assert.equal(findOffer().disabled,true);assert.equal(findOffer().textContent,'이미 제안했어요');
 await h.ui.refresh();findOffer().click();
 assert.equal(dialog.open,false);assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 items.unshift({...peer,id:'fresh-checkin'});await h.ui.refresh();
 assert.equal(findOffer().disabled,false);findOffer().click();
 assert.equal(h.byId('cafeProposalText').value,'');
 h.buttons(dialog).find(b=>b.textContent==='닫기').click();items.shift();
 h.emit('pangyo-cafe-viewer-change');await h.ui.refresh();
 assert.equal(findOffer().disabled,false);findOffer().click();
 assert.equal(h.byId('cafeProposalText').value,'');
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);h.ui.hide();
});

test('one-off rejection during exact retry does not turn a pending offer into a fresh send',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 const findOffer=()=>h.buttons(h.byId('cafePresencePeople'))[0];
 findOffer().click();const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
 input.value='첫 번째 제안';input.dispatchEvent({type:'input'});
 let attempt=0;
 h.setHandler((path,o)=>{
  if(o.method!=='POST')return null;
  if(++attempt===1)throw Error('lost');
  return {ok:false,status:409,json:async()=>({code:'proposal_already_sent',error:'이 체크인에는 이미 제안했어요.',viewerBinding:'private-a'})};
 });
 await dialog.querySelector('form').onsubmit({preventDefault(){}});
 await h.buttons(dialog).find(b=>b.textContent==='결과 새로고침').click();
 await h.buttons(dialog).find(b=>b.textContent==='같은 요청 다시 확인').click();
 assert.equal(dialog.open,true);assert.equal(input.value,'첫 번째 제안');
 assert.equal(h.buttons(dialog).find(b=>b.type==='submit').disabled,true);
 h.buttons(dialog).find(b=>b.textContent==='닫기').click();assert.equal(findOffer().disabled,true);
 const posts=h.calls.filter(c=>c.options.method==='POST');
 assert.equal(posts.length,2);assert.equal(posts[0].options.body,posts[1].options.body);h.ui.hide();
});

test('each visible proposal and block action names its own recipient without adding an action or a write',async()=>{
 const second={...peer,id:'peer-2',nickname:'달빛 친구'};
 const h=setup({checkins:[peer,second,own]});h.ui.showCafe(h.cafe);await flush();
 const cards=h.byId('cafePresencePeople').children,[firstCard,secondCard]=cards;
 for(const [card,who] of [[firstCard,peer],[secondCard,second]]){
  const [offer,block]=h.buttons(card);
  assert.equal(offer.textContent,'커피챗 제안');assert.equal(block.textContent,'차단');
  assert.equal(offer.getAttribute('aria-label'),'커피챗 제안: '+who.nickname);
  assert.equal(block.getAttribute('aria-label'),'차단: '+who.nickname);
  assert.equal(h.buttons(card).length,2);
 }
 assert.equal(cards.length,2);
 h.buttons(secondCard)[0].click();
 const dialog=h.byId('cafeProposalDialog');assert.match(dialog.textContent,/달빛 친구/);
 assert.doesNotMatch(dialog.textContent,/다른 사람/);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.emit('pangyo-auth-required');
 assert.equal(dialog.open,false);assert.equal(h.buttons(h.byId('cafePresencePeople')).length,0);h.ui.hide();
});

test('two independent phone contexts browse, check in, resolve a lost offer with a read, and honor check-in end',async t=>{
 const db=database(t),cafe={key:CAFE,name:'테스트 카페'},now=T;
 const writes=[];
 function actor(viewer,{loseOffer=false}={}){
  const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();
  h.setHandler(async(path,options)=>{
   const url=new URL('/api/checkins'+path,'https://site.test');
   const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id',viewer);
   if(options.method!=='GET')headers.set('origin',url.origin);
   const response=await handleCheckinsRequest(new Request(url,{...options,headers}),db,now);
   if(options.method!=='GET')writes.push({viewer,method:options.method,path,status:response.status,body:JSON.parse(options.body)});
   if(loseOffer&&path==='/proposals'&&options.method==='POST'&&response.status===201){loseOffer=false;throw Error('Simulated loss after local SQLite commit');}
   return response;
  });
  t.after(()=>h.ui.hide());return h;
 }
 const alice=actor('alice'),bob=actor('bob',{loseOffer:true});
 for(const h of [alice,bob]){h.ui.showCafe(cafe);await h.ui.refresh();}
 assert.equal(writes.length,0);assert.equal(alice.byId('cafeCheckin').disabled,false);assert.equal(bob.byId('cafeCheckin').disabled,false);
 await alice.byId('cafeCheckin').click();
 assert.equal(alice.byId('cafeCheckinEnd').hidden,false);assert.equal(bob.byId('cafeCheckinEnd').hidden,true);
 await bob.ui.refresh();
 assert.equal(bob.byId('cafeCheckinEnd').hidden,true);
 const people=bob.byId('cafePresencePeople'),proposalButton=bob.buttons(people).find(b=>b.textContent==='커피챗 제안');
 assert.ok(proposalButton&&!proposalButton.disabled);
 assert.doesNotMatch(people.textContent,/alice|bob/);
 proposalButton.click();
 const dialog=bob.byId('cafeProposalDialog'),input=bob.byId('cafeProposalText');
 input.value='여기서 잠깐 이야기 나눌까요?';input.dispatchEvent({type:'input'});
 await dialog.querySelector('form').onsubmit({preventDefault(){}});
 assert.equal(dialog.open,true);assert.equal(input.value,'여기서 잠깐 이야기 나눌까요?');assert.equal(bob.client.pending?.uncertain,true);assert.equal(bob.footer.textContent,'');
 assert.deepEqual(writes.map(w=>[w.viewer,w.method,w.path,w.status]),[['alice','POST','',201],['bob','POST','/proposals',201]]);
 assert.deepEqual(Object.keys(writes[0].body).sort(),['cafeId','consent','expectedOwnCheckinId','expectedProfileRevision','nickname','requestId','requestedAt']);
 assert.deepEqual(Object.keys(writes[1].body).sort(),['checkinId','consent','nickname','requestId','requestedAt','text']);
 assert.notEqual(alice.client.viewerBinding,bob.client.viewerBinding);
 await bob.buttons(dialog).find(b=>b.textContent==='결과 새로고침').click();
 assert.equal(dialog.open,false);assert.equal(bob.client.pending,null);
 assert.equal(writes.length,2,'read-only reconciliation never repeats the committed offer');
 alice.ui.showInbox();await alice.ui.refresh();
 bob.ui.showInbox();await bob.ui.refresh();
 assert.match(alice.byId('receivedProposals').textContent,/여기서 잠깐 이야기 나눌까요/);
 assert.doesNotMatch(alice.byId('sentProposals').textContent,/여기서 잠깐/);
 assert.match(bob.byId('sentProposals').textContent,/여기서 잠깐 이야기 나눌까요/);
 assert.doesNotMatch(bob.byId('receivedProposals').textContent,/여기서 잠깐/);
 const cafeLink=alice.buttons(alice.byId('receivedProposals')).find(b=>b.textContent==='카페 보기');
 cafeLink.click();assert.deepEqual(alice.navigations,[CAFE]);assert.equal(writes.length,2);
 alice.ui.showCafe(cafe);await alice.ui.refresh();await alice.byId('cafeCheckinEnd').click();
 alice.ui.showInbox();await alice.ui.refresh();await bob.ui.refresh();
 assert.doesNotMatch(alice.byId('receivedProposals').textContent,/여기서 잠깐/);
 assert.doesNotMatch(bob.byId('sentProposals').textContent,/여기서 잠깐/);
 assert.equal(writes.length,3);assert.equal(writes[2].viewer,'alice');assert.equal(writes[2].method,'DELETE');assert.equal(writes[2].status,200);
});

test('before an explicit check-in the audience disclosure distinguishes site access from login alone',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await flush();
 const disclosure=h.ui.section.querySelector('.presence-disclosure'),identity=h.ui.section.querySelector('.presence-identity');
 assert.match(disclosure.textContent,/이 사이트에 접근 권한이 있는 로그인 사용자에게만 최대 2시간/);
 assert.match(identity.textContent,/현재 미리보기는 소유자만 볼 수 있어요/);
 assert.doesNotMatch(disclosure.textContent,/로그인한 사이트 방문자에게/);
 assert.equal(h.byId('cafeCheckin').disabled,false);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('a proposal failure restores genuinely lost dialog focus without overriding a deliberate move',async()=>{
 for(const mode of ['rejected','uncertain','moved']){
  const h=setup({blurDisabled:true});h.ui.showCafe(h.cafe);await flush();h.buttons(h.byId('cafePresencePeople'))[0].click();
  const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
  input.value='다시 확인할 초안';input.dispatchEvent({type:'input'});
  const send=h.buttons(dialog).find(b=>b.type==='submit'),close=h.buttons(dialog).find(b=>b.textContent==='닫기');
  let release,reject;const waiting=new Promise((yes,no)=>{release=yes;reject=no;});
  h.setHandler((path,o)=>o.method==='POST'?waiting:null);
  send.focus();
  const posting=dialog.querySelector('form').onsubmit({preventDefault(){}});await flush();
  assert.equal(h.document.activeElement,h.body);
  if(mode==='moved')close.focus();
  if(mode==='uncertain')reject(Error('lost'));
  else release({ok:false,status:429,json:async()=>({error:'잠시 뒤 보내 주세요.'})});
  await posting;
  const next=mode==='moved'?close:mode==='uncertain'?h.buttons(dialog).find(b=>b.textContent==='결과 새로고침'):input;
  assert.equal(h.document.activeElement,next);
  assert.equal(dialog.open,true);assert.equal(input.value,'다시 확인할 초안');
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);h.ui.hide();
 }
});

test('successful check-in restores focus lost when its primary button was disabled, without overriding another choice',async()=>{
 for(const mode of ['keyboard','moved','unfocused']){
  const h=setup({checkins:[peer],ownCheckin:null,blurDisabled:true});h.ui.showCafe(h.cafe);await flush();
  const checkin=h.byId('cafeCheckin'),status=h.byId('cafeCheckinConfirmed'),inbox=h.buttons(h.ui.section).find(b=>b.textContent==='커피챗 제안함');
  let release,wrote=false;
  const waiting=new Promise(resolve=>release=resolve);
  h.setHandler((path,o)=>{
   if(o.method==='POST')return waiting.then(()=>{wrote=true;return {ok:true,status:201,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin:own})};});
   if(wrote&&path===''&&o.method==='GET')return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,own],ownCheckin:own})};
  });
  if(mode!=='unfocused')checkin.focus();
  const open=checkin.click();await flush();assert.equal(h.document.activeElement,h.body);
  if(mode==='moved')inbox.focus();
  release();await open;
  assert.equal(checkin.hidden,true);
  assert.equal(h.document.activeElement,mode==='keyboard'?status:mode==='moved'?inbox:h.body);
  assert.equal(h.calls.filter(x=>x.options.method==='POST').length,1);
  assert.equal(h.calls.filter(x=>x.options.method==='DELETE').length,0);h.ui.hide();
 }
});

test('a confirmed check-in end does not keep showing active presence during slow or failed readback',async()=>{
 const h=setup({realFooter:true});h.ui.showCafe(h.cafe);await flush();
 const end=h.byId('cafeCheckinEnd'),status=h.byId('cafeCheckinConfirmed'),checkin=h.byId('cafeCheckin');
 assert.equal(status.hidden,false);assert.equal(end.disabled,false);
 let ended=false,release;const waiting=new Promise(resolve=>release=resolve);
 h.setHandler((path,o)=>{
  if(o.method==='DELETE'){ended=true;return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,ok:true})};}
  if(ended&&path===''&&o.method==='GET')return waiting;
 });
 const deletion=end.click();await flush();
 assert.match(h.footer.textContent,/체크인을 끝냈어요/);
 assert.equal(status.hidden,true);assert.equal(end.hidden,true);assert.equal(checkin.disabled,true);
 assert.doesNotMatch(h.byId('cafePresencePeople').textContent,/내 별명/);
 release({ok:false,status:503,json:async()=>({error:'목록 읽기 일시 실패'})});await deletion;
 assert.equal(status.hidden,true);assert.equal(end.hidden,true);
 assert.match(h.ui.section.querySelector('.presence-status').textContent,/목록 읽기 일시 실패/);
 assert.deepEqual(h.calls.filter(c=>c.options.method!=='GET').map(c=>c.options.method),['DELETE']);h.ui.hide();
});

test('a verified sent offer leaves no fresh send action if a later inbox omits that exact offer',async()=>{
 const items=[peer,own],h=setup({checkins:items,realFooter:true});h.ui.showCafe(h.cafe);await flush();
 const offer=()=>h.buttons(h.byId('cafePresencePeople'))[0];
 offer().click();const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
 input.value='오늘 이야기해요';input.dispatchEvent({type:'input'});
 h.setHandler((path,o)=>o.method==='POST'?{ok:true,status:201,json:async()=>({viewerBinding:'private-a',serverTime:NOW,proposal:{...proposal,...JSON.parse(o.body),direction:'sent'}})}:null);
 await dialog.querySelector('form').onsubmit({preventDefault(){}});
 assert.equal(dialog.open,false);assert.match(h.footer.textContent,/제안을 보냈어요/);
 assert.equal(offer().disabled,true);assert.equal(offer().textContent,'이미 제안했어요');
 offer().click();assert.equal(dialog.open,false);
 items.unshift({...peer,id:'new-checkin'});await h.ui.refresh();
 assert.equal(offer().disabled,false);offer().click();assert.equal(h.byId('cafeProposalText').value,'');
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);h.ui.hide();
});

test('read-only or exact retry-confirmed offers stay one-off for the live check-in after omission',async()=>{
 for(const method of ['read','retry']){
  const h=setup();h.ui.showCafe(h.cafe);await flush();
  const offer=()=>h.buttons(h.byId('cafePresencePeople'))[0];
  offer().click();const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
  input.value='전송 확인';input.dispatchEvent({type:'input'});
  const receipt={...proposal,requestId:'request-1',direction:'sent'};let posts=0,showRead=false;
  h.setHandler((path,o)=>{
   if(o.method==='POST'){
    if(++posts===1)throw Error('신호 유실');
    return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,proposal:receipt})};
   }
   if(showRead&&path==='/proposals')return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,received:[],sent:[receipt]})};
  });
  await dialog.querySelector('form').onsubmit({preventDefault(){}});
  showRead=method==='read';
  await h.buttons(dialog).find(b=>b.textContent==='결과 새로고침').click();
  if(method==='retry')await h.buttons(dialog).find(b=>b.textContent==='같은 요청 다시 확인').click();
  showRead=false;await h.ui.refresh();
  assert.equal(dialog.open,false);assert.equal(offer().disabled,true);
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,method==='retry'?2:1);h.ui.hide();
 }
});

test('a successful-status response without explicit end confirmation never claims sharing stopped',async()=>{
 for(const ok of [undefined,false,'true']){
  const h=setup({realFooter:true});h.ui.showCafe(h.cafe);await flush();
  let isActuallyEnded=false;
  h.setHandler((path,o)=>{
   if(o.method==='DELETE')return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,ok})};
   if(path===''&&isActuallyEnded)return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer],ownCheckin:null})};
  });
  await h.byId('cafeCheckinEnd').click();
  assert.doesNotMatch(h.footer.textContent,/체크인을 끝냈어요/);assert.equal(h.client.pending?.uncertain,true);
  await h.ui.refresh();
  assert.equal(h.client.pending?.uncertain,true);assert.equal(h.byId('cafeCheckinEnd').disabled,true);
  assert.match(h.byId('cafeCheckinConfirmed').textContent,/이 카페에 체크인 중/);
  assert.doesNotMatch(h.footer.textContent,/체크인을 끝냈어요/);
  isActuallyEnded=true;await h.ui.refresh();
  assert.equal(h.client.pending,null);assert.equal(h.byId('cafeCheckinEnd').hidden,true);
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,1);h.ui.hide();
 }
});

test('an explicit end retry clears stale owner controls and refreshes without deleting a replacement',async()=>{
 for(const replayStatus of [200,404]){
  const h=setup({realFooter:true});h.ui.showCafe(h.cafe);await flush();
  const end=h.byId('cafeCheckinEnd'),status=h.byId('cafeCheckinConfirmed');let deletes=0,release;
  const waiting=new Promise(resolve=>release=resolve),replacement={...own,id:'new-checkin',cafeId:'real-cafe-b'};
  h.setHandler((path,o)=>{
   if(o.method==='DELETE'){
    if(++deletes===1)throw Error('lost');
    return {ok:replayStatus===200,status:replayStatus,json:async()=>({viewerBinding:'private-a',serverTime:NOW,...(replayStatus===200?{ok:true}:{code:'not_found',error:'이미 종료'})})};
   }
   if(deletes===2&&path==='')return waiting;
  });
  await end.click();await h.ui.refresh();
  const retry=h.buttons(h.ui.section).find(b=>b.textContent==='같은 요청 다시 확인');assert.equal(retry.disabled,false);
  const explicit=retry.click();await flush();
  assert.equal(status.hidden,true);assert.equal(end.hidden,true);
  release({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,replacement],ownCheckin:replacement})});
  await explicit;
  assert.equal(h.client.ownCheckin.id,'new-checkin');assert.match(end.textContent,/다른 카페/);
  assert.deepEqual(h.calls.filter(c=>c.options.method!=='GET').map(c=>[c.path,c.options.method]),[['/mine','DELETE'],['/mine','DELETE']]);
  if(replayStatus===404)assert.doesNotMatch(h.footer.textContent,/처리를 확인했어요/);
  h.ui.hide();
 }
});

test('an unusable owner snapshot never breaks the café panel or lets a new check-in overwrite unknown sharing',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 const current=h.byId('cafeCheckinConfirmed'),end=h.byId('cafeCheckinEnd'),checkin=h.byId('cafeCheckin');
 for(const invalid of [{...own,expiresAt:'bad time'},{...own,expiresAt:9e15},{...own,id:''},{...own,cafeId:''},{...own,own:false}]){
  h.setHandler((path,o)=>path===''&&o.method==='GET'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer],ownCheckin:invalid})}:null);
  await h.ui.refresh();
  assert.equal(h.client.ready,false);assert.equal(current.hidden,true);assert.equal(end.hidden,true);
  assert.equal(checkin.disabled,true);
  assert.match(h.ui.section.querySelector('.presence-status').textContent,/목록 응답을 확인하지 못했어요/);
  await checkin.click();assert.ok(h.calls.every(c=>c.options.method==='GET'));
 }
 h.setHandler(null);await h.ui.refresh();
 assert.equal(h.client.ready,true);assert.equal(current.hidden,false);assert.equal(end.disabled,false);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

test('tapping an offer whose recipient just expired before render removes the stale action and explains why',async()=>{
 const old={...peer,expiresAt:NOW+30000},other={...peer,id:'other-current'};
 const h=setup({checkins:[old,other,own]});h.ui.showCafe(h.cafe);await flush();
 const people=h.byId('cafePresencePeople'),offer=h.buttons(people)[0];
 offer.focus();h.setNow(NOW+30000); // Timer has not run yet.
 await offer.click();
 assert.equal(h.byId('cafeProposalDialog').open,false);
 assert.equal(offer.isConnected,false);
 assert.match(h.ui.section.querySelector('.presence-status').textContent,/상대의 체크인이 끝났어요/);
 assert.equal(h.document.activeElement.textContent,'새로고침');
 assert.equal(people.children.some(card=>card.dataset.checkinId==='other-current'),true);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});

test('an omitted owner field never resolves an uncertain end as if the server explicitly returned null',async()=>{
 const h=setup({realFooter:true});h.ui.showCafe(h.cafe);await flush();
 let haveExplicitNull=false;
 h.setHandler((path,o)=>{
  if(o.method==='DELETE')throw Error('lost');
  if(path==='')return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer],...(haveExplicitNull?{ownCheckin:null}:{})})};
 });
 await h.byId('cafeCheckinEnd').click();
 await h.ui.refresh();
 assert.equal(h.client.ready,false);assert.equal(h.client.pending?.uncertain,true);
 assert.equal(h.byId('cafeCheckin').disabled,true);
 assert.match(h.ui.section.querySelector('.presence-status').textContent,/목록 응답을 확인하지 못했어요/);
 assert.doesNotMatch(h.ui.section.querySelector('.presence-status').textContent,/처리 결과를 확인했어요/);
 haveExplicitNull=true;await h.ui.refresh();
 assert.equal(h.client.ready,true);assert.equal(h.client.pending,null);
 assert.equal(h.byId('cafeCheckin').disabled,false);
 assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,1);h.ui.hide();
});

test('confirmed end preserves keyboard focus at a non-action through slow readback without stealing focus',async()=>{
 for(const mode of ['focus-retained','focus-blurred','moved','unfocused','switched']){
  const h=setup({blurDisabled:mode!=='focus-retained'});h.ui.showCafe(h.cafe);await flush();
  const end=h.byId('cafeCheckinEnd'),heading=h.byId('cafePresenceTitle');
  const inbox=h.buttons(h.ui.section).find(b=>b.textContent==='커피챗 제안함');
  let finishWrite,finishRead,ended=false;
  const pending=new Promise(resolve=>finishWrite=resolve),readback=new Promise(resolve=>finishRead=resolve);
  h.setHandler((path,o)=>{
   if(o.method==='DELETE')return pending.then(()=>{ended=true;return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,ok:true})};});
   if(ended&&path===''&&o.method==='GET')return readback;
  });
  if(mode!=='unfocused')end.focus();
  const ending=end.click();await flush();
  if(mode==='moved')inbox.focus();
  if(mode==='switched')h.ui.showInbox();
  finishWrite();await flush();
  const expected=mode==='moved'?inbox:['unfocused','switched'].includes(mode)?h.body:heading;
  assert.equal(h.document.activeElement===expected,true,mode+' keeps correct focus while loading');
  if(expected===heading)assert.equal(heading.tabIndex,-1,'no extra tab stop');
  finishRead({ok:false,status:503,json:async()=>({error:'목록 읽기 일시 실패'})});await ending;await flush();
  assert.equal(h.document.activeElement===expected,true,mode+' keeps correct focus after failure');
  assert.deepEqual(h.calls.filter(c=>c.options.method!=='GET').map(c=>c.options.method),['DELETE']);h.ui.hide();
 }
});

test('a disappearing check-in or proposal never falsely confirms an interrupted 30-day block',async t=>{
 for(const entry of ['people','inbox'])for(const target of ['ended','still active','already committed']){
  await t.test(entry+' / '+target,async st=>{
   const db=database(st),cafe={key:CAFE,name:'테스트 카페'},writes=[];
   let now=T,lost=false;
   function actor(viewer){
    const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();
    h.setHandler(async(path,options)=>{
     if(target!=='already committed'&&viewer==='owner-a'&&path.endsWith('/block')&&!lost){
      lost=true;writes.push({path,method:options.method,body:options.body,status:'offline'});
      throw Error('Synthetic delivery loss before calling the local handler');
     }
     const url=new URL('/api/checkins'+path,'https://site.test'),headers=new Headers(options.headers);
     headers.set('oai-authenticated-user-id',viewer);
     if(options.method!=='GET')headers.set('origin',url.origin);
     const response=await handleCheckinsRequest(new Request(url,{...options,headers}),db,now);
     if(options.method!=='GET')writes.push({path,method:options.method,body:options.body,status:response.status});
     if(target==='already committed'&&viewer==='owner-a'&&path.endsWith('/block')&&!lost&&response.status===200){
      lost=true;writes.at(-1).status='lost after commit';throw Error('Synthetic loss of a committed block response');
     }
     return response;
    });
    st.after(()=>h.ui.hide());return h;
   }
   const alice=actor('owner-a'),bob=actor('visitor-b');
   alice.ui.showCafe(cafe);bob.ui.showCafe(cafe);await Promise.all([alice.ui.refresh(),bob.ui.refresh()]);
   await alice.byId('cafeCheckin').click();await bob.ui.refresh();
   if(entry==='inbox'){
    bob.buttons(bob.byId('cafePresencePeople')).find(b=>b.textContent==='커피챗 제안').click();
    const input=bob.byId('cafeProposalText');input.value='합성 테스트 메시지';input.dispatchEvent({type:'input'});
    await bob.byId('cafeProposalDialog').querySelector('form').onsubmit({preventDefault(){}});
    alice.ui.showInbox();await alice.ui.refresh();
   }else{await bob.byId('cafeCheckin').click();await alice.ui.refresh();}
   const panel=entry==='inbox'?alice.ui.page:alice.ui.section;
   const origin=entry==='inbox'?alice.byId('receivedProposals'):alice.byId('cafePresencePeople');
   const oldFooter=alice.footer.textContent;
   alice.buttons(origin).find(b=>b.textContent==='차단').click();
   const dialog=alice.byId('cafeProposalDialog');
   await alice.buttons(dialog).find(b=>b.textContent==='30일 차단').click();
   assert.equal(lost,true);assert.equal(alice.client.pending?.uncertain,true);
   const priorBlocks=db.rows('SELECT expires_at FROM cafe_checkin_blocks');
   assert.equal(priorBlocks.length,target==='already committed'?1:0);
   if(target==='already committed'){now+=60_000;alice.setNow(now);}
   if(target==='ended'){
    // The inbox target is tied to Alice's check-in. End from a separate synthetic device.
    const ending=entry==='inbox'?actor('owner-a'):bob;
    if(entry==='inbox'){ending.ui.showCafe(cafe);await ending.ui.refresh();}
    await ending.byId('cafeCheckinEnd').click();
   }
   if(dialog.open)alice.buttons(dialog).find(b=>b.textContent==='취소').click();
   const count=writes.length;
   await alice.ui.refresh();
   assert.equal(writes.length,count,'read only, never retries by itself');
   assert.equal(alice.client.pending?.uncertain,true,'bounded or disappearing reads cannot prove the block');
   assert.match(panel.querySelector('.presence-status').textContent,/차단 여부를 확인하지 못했어요/);
   assert.equal(alice.footer.textContent,oldFooter,'no new confirmation from the read or missing-target error');
   const retry=alice.buttons(panel).find(b=>b.textContent==='같은 요청 다시 확인');
   assert.ok(retry&&!retry.hidden&&!retry.disabled);
   await retry.click();
   assert.equal(writes.length,count+1);
   const first=writes.find(w=>w.status==='offline'||w.status==='lost after commit'),replay=writes.at(-1);
   assert.deepEqual([replay.path,replay.method,replay.body],[first.path,first.method,first.body]);
   assert.equal(alice.client.pending,null);
   if(target==='ended'){
    assert.equal(replay.status,404);
    assert.match(panel.querySelector('.presence-status').textContent,/차단 여부를 확인하지 못했어요/);
    assert.equal(alice.footer.textContent,oldFooter,'no new confirmation from the read or missing-target error');
    assert.equal(db.rows('SELECT * FROM cafe_checkin_blocks').length,0);
   }else{
    assert.equal(replay.status,200);
    const blocks=db.rows('SELECT expires_at FROM cafe_checkin_blocks');
    assert.equal(blocks.length,1);
    if(target==='already committed')assert.deepEqual(blocks,priorBlocks,'the exact retry never extends a live block');
    assert.match(alice.footer.textContent,/처리를 확인했어요/);
   }
  });
 }
});

test('the same-café privacy line shows what the server shares now, not the next check-in identity',async t=>{
 const db=database(t),cafe={key:CAFE,name:'합성 카페'},nextCafe={key:CAFE2,name:'다른 합성 카페'},now=T+3;
 assert.equal((await profile(db,['books'],{now:T})).status,200);
 assert.equal((await checkin(db,{nickname:'체크인 때 별명'},{now:T+1})).status,201);
 // Profile settings can change without expanding an existing check-in.
 assert.equal((await profile(db,['music'],{now:T+2})).status,200);
 const h=setup({currentNickname:()=> '새로 바꾼 별명'});
 let viewer='alice';
 h.setNow(now);h.setHandler((path,options)=>{
  const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id',viewer);
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
 });
 t.after(()=>h.ui.hide());
 const identity=h.ui.section.querySelector('.presence-identity');
 h.ui.showCafe(cafe);await h.ui.refresh();
 assert.equal(h.byId('cafeCheckin').hidden,true);
 assert.match(identity.textContent,/공유 중 · 체크인 때 별명 · 책/);
 assert.doesNotMatch(identity.textContent,/새로 바꾼 별명|음악/);
 assert.match(identity.textContent,/GPS 미사용/);
 h.ui.showCafe(nextCafe);await h.ui.refresh();
 assert.equal(h.byId('cafeCheckin').disabled,false);
 assert.match(identity.textContent,/새 체크인에 사용 · 새로 바꾼 별명 · 음악/);
 assert.doesNotMatch(identity.textContent,/체크인 때 별명|책/);
 h.ui.showCafe(cafe);await h.ui.refresh();viewer='bob';h.emit('pangyo-account-changed');
 assert.doesNotMatch(identity.textContent,/체크인 때 별명|책|음악|새로 바꾼 별명/);
 assert.ok(h.calls.every(c=>c.options.method==='GET'),'displaying and switching identities sends no writes');
});

test('show my sharing once and retain a separate invitation for another person with the same alias',async t=>{
 const db=database(t),cafe={key:CAFE,name:'합성 카페'},now=T+3;
 const myRecord=await checkin(db,{nickname:'같은 별명'},{now:T});
 assert.equal(myRecord.status,201);
 const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
 h.setHandler((path,options)=>{
  const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id','alice');
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
 });
 h.ui.showCafe(cafe);await h.ui.refresh();
 const people=h.byId('cafePresencePeople'),identity=h.ui.section.querySelector('.presence-identity');
 assert.match(identity.textContent,/공유 중 · 같은 별명/);
 assert.equal(h.byId('cafeCheckinConfirmed').hidden,false);
 assert.equal(h.byId('cafeCheckinEnd').hidden,false);
 assert.equal(people.querySelectorAll('article').length,0);
 assert.match(people.textContent,/아직 다른 체크인이 없어요/);
 const other=await checkin(db,{nickname:'같은 별명'},{user:'bob',now:T+1});
 assert.equal(other.status,201);await h.ui.refresh();
 const cards=people.querySelectorAll('article');
 assert.equal(cards.length,1);
 assert.equal(cards[0].dataset.checkinId,other.data.checkin.id);
 assert.notEqual(cards[0].dataset.checkinId,myRecord.data.checkin.id);
 const proposalAction=h.buttons(cards[0]).find(b=>b.textContent==='커피챗 제안');
 assert.equal(proposalAction.disabled,false);proposalAction.click();
 assert.equal(h.byId('cafeProposalDialog').open,true);
 assert.ok(h.calls.every(c=>c.options.method==='GET'),'opening the correct proposal composer never sends');
});

test('café detail puts the deliberate check-in and invitations before its photo and optional tools',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer],detailLayout:true});
 h.ui.showCafe(h.cafe);await h.ui.refresh();
 const name=h.byId('detailName'),section=h.ui.section,detail=name.parentElement;
 assert.equal(detail.children[detail.children.indexOf(name)+1],section,'the main flow starts right after the café title');
 const photo=detail.querySelector('.detail-image'),tools=detail.querySelector('.pocket-detail-actions');
 assert.ok(detail.children.indexOf(section)<detail.children.indexOf(photo));
 assert.ok(detail.children.indexOf(photo)<detail.children.indexOf(tools));
 assert.match(section.querySelector('.presence-disclosure').textContent,/접근 권한이 있는 로그인 사용자에게만/);
 assert.equal(h.byId('cafeCheckin').textContent,'나 여기 있어');
 assert.equal(h.byId('cafeCheckin').disabled,false);
 assert.equal(h.buttons(h.byId('cafePresencePeople')).filter(b=>b.textContent==='커피챗 제안').length,1);
 assert.ok(h.calls.every(c=>c.options.method==='GET'),'opening detail shows disclosure but never checks in or sends automatically');
 h.ui.hide();
});

test('a café poll preserves the pressed invite target when only another café changes',async t=>{
 const db=database(t),cafe={key:CAFE,name:'합성 카페'},now=T+3;
 const here=await checkin(db,{nickname:'같은 카페 친구'},{user:'bob',now:T});
 assert.equal(here.status,201);
 const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
 h.setHandler((path,options)=>{
  const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id','alice');
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
 });
 h.ui.showCafe(cafe);await h.ui.refresh();
 const people=h.byId('cafePresencePeople'),invite=()=>h.buttons(people).find(b=>b.textContent==='커피챗 제안'),original=invite();
 assert.ok(original&&!original.disabled);original.focus();
 const elsewhere=await checkin(db,{cafeId:CAFE2,nickname:'다른 카페 친구'},{user:'charlie',now:T+1});
 assert.equal(elsewhere.status,201);
 await firePresencePoll(h);
 assert.ok(h.client.checkins.some(x=>x.id===elsewhere.data.checkin.id),'the actual remote snapshot changed');
 assert.equal(invite()===original,true,'the same native button must survive an unrelated poll');
 assert.equal(h.document.activeElement,original);
 original.click();
 assert.equal(h.byId('cafeProposalDialog').open,true);
 assert.match(h.byId('cafeProposalDialog').textContent,/같은 카페 친구/);
 assert.equal((await call(db,{user:'bob',method:'DELETE',path:'/api/checkins/'+here.data.checkin.id,now})).status,200);
 await firePresencePoll(h);
 assert.equal(original.isConnected,false,'an actual target change must still remove the old action');
 assert.equal(h.byId('cafeProposalDialog').open,false);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
});

test('an unrelated café check-in does not interrupt an inbox card’s café link while polling',async t=>{
 const db=database(t),now=T+3;
 const own=await checkin(db,{}, {now:T});
 assert.equal(own.status,201);
 const offer=await propose(db,own.data.checkin.id,{}, {now:T+1});
 assert.equal(offer.status,201);
 const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
 h.setHandler((path,options)=>{
  const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id','alice');
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
 });
 h.ui.showInbox();await h.ui.refresh();
 const inbox=h.byId('receivedProposals'),cafeLink=()=>h.buttons(inbox).find(b=>b.textContent==='카페 보기'),original=cafeLink();
 assert.ok(original);original.focus();
 const somewhere=await checkin(db,{cafeId:CAFE2},{user:'charlie',now:T+2});
 assert.equal(somewhere.status,201);
 await firePresencePoll(h);
 assert.ok(h.client.checkins.some(x=>x.id===somewhere.data.checkin.id));
 assert.equal(cafeLink()===original,true,'an unchanged proposal retains its actionable native node');
 assert.equal(h.document.activeElement,original);
 original.click();assert.deepEqual(h.navigations,[CAFE]);
 const withdraw=await action(db,offer.data.proposal.id,'withdraw',{user:'bob',now});
 assert.equal(withdraw.status,200);
 await firePresencePoll(h);
 assert.equal(original.isConnected,false);
 assert.equal(cafeLink(),undefined);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
});

test('check-in move names the authoritative previous café before one explicit action',async t=>{
 const db=database(t),previous={key:CAFE,name:'이전 합성 카페'},target={key:CAFE2,name:'새 합성 카페'};
 const original=await checkin(db,{}, {now:T});
 assert.equal(original.status,201);
 const h=setup({cafeName:key=>key===previous.key?previous.name:null});let actor='alice';
 h.setNow(T+3);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
 h.setHandler((path,options)=>{
  const url=new URL('/api/checkins'+path,'https://site.test'),headers=new Headers(options.headers);
  headers.set('oai-authenticated-user-id',actor);
  if(options.method!=='GET')headers.set('origin',url.origin);
  return handleCheckinsRequest(new Request(url,{...options,headers}),db,T+3);
 });
 h.ui.showCafe(target);await h.ui.refresh();
 const scope=h.ui.section.querySelector('.presence-disclosure'),move=h.byId('cafeCheckin');
 assert.equal(move.textContent,'이 카페로 체크인 옮기기');
 assert.match(scope.textContent,/이전 합성 카페 체크인은 끝나요/);
 assert.deepEqual(move.getAttribute('aria-describedby').split(' '),[scope.id,'cafeCheckinIdentity']);
 assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
 await move.click();
 assert.deepEqual(h.calls.filter(c=>c.options.method!=='GET').map(c=>[c.options.method,c.body.cafeId]),[['POST',target.key]]);
 assert.doesNotMatch(scope.textContent,/이전 합성 카페/);
 assert.equal(h.byId('cafeCheckinConfirmed').hidden,false);
 actor='bob';h.emit('pangyo-account-changed');h.ui.showCafe(previous);await h.ui.refresh();
 assert.doesNotMatch(scope.textContent,/새 합성 카페|이전 체크인은 끝나요/);
 assert.equal(move.isConnected,false);
 assert.equal(h.byId('cafeCheckin').textContent,'체크인 상태 미확인');
 assert.equal(h.byId('cafeCheckin').disabled,true);
 await h.ui.refresh();
 assert.equal(h.byId('cafeCheckin').textContent,'나 여기 있어');
 assert.equal(h.byId('cafeCheckin').disabled,false);
});

test('a tap on a just-expired café or inbox moderation action never opens a dead confirmation',async t=>{
 for(const entry of ['people','inbox'])await t.test(entry,async st=>{
  const db=database(st),cafe={key:CAFE,name:'합성 카페'},now=T+5;
  const owner=await checkin(db,{}, {now:T});
  assert.equal(owner.status,201);
  const other=entry==='inbox'?await propose(db,owner.data.checkin.id,{}, {now:T+1}):await checkin(db,{}, {user:'bob',now:T+1});
  assert.equal(other.status,201);
  const deadline=(other.data.checkin||other.data.proposal).expiresAt;
  const h=setup();h.setNow(now);st.after(()=>h.ui.hide());
  h.setHandler((path,options)=>{
   const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id','alice');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
  });
  if(entry==='inbox')h.ui.showInbox();else h.ui.showCafe(cafe);
  await h.ui.refresh();
  const list=entry==='inbox'?h.byId('receivedProposals'):h.byId('cafePresencePeople');
  const trigger=h.buttons(list).find(b=>b.textContent==='차단');
  assert.ok(trigger&&!trigger.disabled);trigger.focus();
  h.setNow(deadline+1); // The browser's expiry timer has not run after the clock advances.
  trigger.click();
  const panel=entry==='inbox'?h.ui.page:h.ui.section;
  assert.equal(h.byId('cafeProposalDialog').open,false);
  assert.equal(trigger.isConnected,false);
  assert.equal(h.document.activeElement.textContent,'새로고침');
  assert.match(panel.querySelector('.presence-status').textContent,/이 항목은 더 이상 현재 목록에 없어요/);
  assert.ok(h.calls.every(c=>c.options.method==='GET'));
  assert.equal(db.rows('SELECT * FROM cafe_checkin_blocks').length,0);
 });
});

test('signed-out café detail presents sign-in rather than an unavailable check-in action',async()=>{
 for(const mode of ['check-in focus','independent focus']){
  const h=setup({ownCheckin:null,checkins:[peer]});h.ui.showCafe(h.cafe);await h.ui.refresh();
  const checkin=h.byId('cafeCheckin'),login=h.ui.section.querySelector('a');
  const other=h.buttons(h.ui.section).find(b=>b.textContent==='커피챗 제안함');
  const current=mode==='check-in focus'?checkin:other;
  current.focus();assert.equal(checkin.hidden,false);assert.equal(login.hidden,true);
  h.setHandler(()=>({ok:false,status:401,json:async()=>({error:'로그인 필요'})}));
  await firePresencePoll(h);
  assert.equal(checkin.hidden,true,'do not show an impossible check-in beside the sign-in action');
  assert.equal(checkin.disabled,true);assert.equal(login.hidden,false);
  assert.equal(h.document.activeElement,mode==='check-in focus'?login:other);
  assert.match(login.href,/^\/signin-with-chatgpt\?return_to=/);
  h.setHandler(null);await h.ui.refresh();
  assert.equal(login.hidden,true);assert.equal(checkin.hidden,false);assert.equal(checkin.disabled,false);
  assert.equal(h.document.activeElement,current);
  assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
 }
});

test('a new café or inbox explains a pending load while the previous deliberate check-in settles',async t=>{
 const db=database(t),cafe={key:CAFE,name:'합성 카페'},other={key:CAFE2,name:'다른 합성 카페'};
 const h=setup();h.setNow(T);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
 let release;
 const gate=new Promise(resolve=>release=resolve);
 h.setHandler(async(path,options)=>{
  const url=new URL('/api/checkins'+path,'https://site.test'),headers=new Headers(options.headers);
  headers.set('oai-authenticated-user-id','alice');
  if(options.method!=='GET'){await gate;headers.set('origin',url.origin);}
  return handleCheckinsRequest(new Request(url,{...options,headers}),db,T);
 });
 h.ui.showCafe(cafe);await h.ui.refresh();
 const write=h.byId('cafeCheckin').click();await flush();
 const reads=h.calls.filter(c=>c.options.method==='GET').length;
 h.ui.showCafe(other);
 assert.match(h.ui.section.querySelector('.presence-status').textContent,/앞선 요청.*이 목록을 불러와요/);
 assert.equal(h.byId('cafeCheckin').disabled,true);
 h.ui.showInbox();
 const status=h.ui.page.querySelector('.presence-status');
 assert.match(status.textContent,/앞선 요청.*이 목록을 불러와요/);
 const readMore=h.buttons(h.ui.page).find(b=>b.textContent==='새로고침');
 assert.equal(readMore.disabled,true);
 await firePresencePoll(h);
 assert.match(status.textContent,/앞선 요청.*이 목록을 불러와요/);
 assert.equal(h.calls.filter(c=>c.options.method==='GET').length,reads);
 release();await write;await h.client.refresh();await flush();
 assert.equal(h.ui.page.hidden,false);
 assert.equal(status.textContent,'');
 assert.equal(readMore.disabled,false);
 assert.equal(h.calls.filter(c=>c.options.method==='GET').length,reads+3);
 assert.deepEqual(h.calls.filter(c=>c.options.method!=='GET').map(c=>[c.options.method,c.body.cafeId]),[['POST',cafe.key]]);
});

test('first café read outage does not imply a check-in was submitted and recovers only on a deliberate action',async()=>{
 for(const mode of ['offline','non-JSON']){
  const h=setup({ownCheckin:null,checkins:[]});
  h.setHandler(()=>{if(mode==='offline')throw Error('fixture offline');return {ok:true,status:200,json:async()=>{throw Error('fixture non-JSON');}};});
  h.ui.showCafe(h.cafe);await h.ui.refresh();
  const area=h.ui.section.querySelector('.presence-status'),checkin=h.byId('cafeCheckin');
  assert.match(area.textContent,/목록.*새로고침/);
  assert.doesNotMatch(area.textContent,/처리 결과|결과를/);
  assert.equal(h.client.pending,null);
  assert.equal(checkin.disabled,true);
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
  h.setHandler(null);
  const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');
  await refresh.click();
  assert.equal(checkin.disabled,false);
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0,'refresh alone cannot register presence');
  h.setHandler((_path,o)=>{if(o.method==='POST')throw Error('fixture response lost');});
  await checkin.click();
  assert.match(area.textContent,/처리 결과.*새로고침/);
  assert.equal(h.client.pending?.uncertain,true);
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  h.ui.hide();
 }
});

test('a failed deliberate check-in recovers lost keyboard focus without risking another write',async()=>{
 for(const uncertain of [true,false])for(const moved of [false,true]){
  const h=setup({ownCheckin:null,checkins:[peer],blurDisabled:true});h.ui.showCafe(h.cafe);await h.ui.refresh();
  const checkin=h.byId('cafeCheckin'),heading=h.byId('cafePresenceTitle');
  const inbox=h.buttons(h.ui.section).find(b=>b.textContent==='커피챗 제안함');
  const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');
  let release;const gate=new Promise(resolve=>release=resolve);
  h.setHandler(async(_path,o)=>{
   if(o.method!=='POST')return;
   await gate;
   if(uncertain)throw Error('synthetic lost response');
   return {ok:false,status:429,json:async()=>({error:'잠시 뒤 다시 시도해 주세요.'})};
  });
  checkin.focus();const write=checkin.click();await flush();
  assert.equal(h.document.activeElement,h.body,'model browsers that blur a disabled button');
  if(moved)inbox.focus();
  release();await write;
  assert.equal(h.document.activeElement=== (moved?inbox:uncertain?refresh:heading),true,'restore a safe focus only if it was lost');
  assert.equal(Boolean(h.client.pending),uncertain);
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  h.ui.hide();
 }
});

test('a just-expired inbox café link does not leave the inbox for an outdated proposal',async t=>{
 const db=database(t),now=T+3;
 const receiver=await checkin(db,{}, {now:T});
 assert.equal(receiver.status,201);
 const response=await propose(db,receiver.data.checkin.id,{}, {now:T+1});
 assert.equal(response.status,201);
 for(const [actor,listId] of [['alice','receivedProposals'],['bob','sentProposals']]){
  const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
  h.setHandler((path,options)=>{
   const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id',actor);
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
  });
  h.ui.showInbox();await h.ui.refresh();
  const card=h.byId(listId),link=h.buttons(card).find(b=>b.textContent==='카페 보기');
  assert.ok(link);link.click();assert.deepEqual(h.navigations,[CAFE],'a current offer still visits the exact café');
  h.navigations.length=0;link.focus();h.setNow(response.data.proposal.expiresAt+1);
  link.click(); // emulate a click before the scheduled expiry repaint
  assert.deepEqual(h.navigations,[],'do not leave the inbox for an expired offer');
  assert.equal(link.isConnected,false);assert.equal(h.ui.page.hidden,false);
  assert.equal(h.document.activeElement.textContent,'새로고침');
  assert.match(h.ui.page.querySelector('.presence-status').textContent,/제안은 더 이상 현재 목록에 없어요/);
  assert.ok(h.calls.every(c=>c.options.method==='GET'));
 }
});

test('manual read-only refresh keeps keyboard recovery in the same view even if disabling caused blur',async()=>{
 for(const entry of ['café','inbox'])for(const mode of ['success','failure','moved','switched']){
  const h=setup({blurDisabled:true});if(entry==='café')h.ui.showCafe(h.cafe);else h.ui.showInbox();
  await h.ui.refresh();
  const panel=entry==='café'?h.ui.section:h.ui.page,refresh=h.buttons(panel).find(b=>b.textContent==='새로고침');
  let release;
  const gate=new Promise(resolve=>release=resolve);h.setHandler((path,o)=>!path&&o.method==='GET'?gate:undefined);
  refresh.focus();const reading=refresh.click();await flush();
  assert.equal(h.document.activeElement,h.body);
  const outside=h.byId('cafePresenceTitle');
  if(mode==='moved')h.footer.focus();
  if(mode==='switched')h.ui.hide();
  const outcome=mode==='failure'?{ok:false,status:503,json:async()=>({error:'임시 목록 오류'})}:
   {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,own],ownCheckin:own})};
  release(outcome);await reading;await flush();
  assert.equal(h.document.activeElement===(mode==='moved'?h.footer:mode==='switched'?h.body:refresh),true,entry+' '+mode);
  assert.notEqual(h.document.activeElement,outside);
  assert.ok(h.calls.every(c=>c.options.method==='GET'));
  h.ui.hide();
 }
});

test('only the same authorized proposal row can be the return focus target after café detail',async t=>{
 const db=database(t),cafe={key:CAFE,name:'합성 카페'},now=T+3;
 const check=await checkin(db,{}, {now:T});assert.equal(check.status,201);
 const offer=await propose(db,check.data.checkin.id,{}, {now:T+1});assert.equal(offer.status,201);
 const h=setup();h.setNow(now);t.after(()=>h.ui.hide());let actor='alice';
 h.setHandler((path,options)=>{
  const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id',actor);
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
 });
 await h.ui.showInbox();
 const current=()=>h.buttons(h.byId('receivedProposals')).find(b=>b.textContent==='카페 보기');
 const old=current();old.click();
 const resolve=h.returnTargets[0];assert.equal(typeof resolve,'function');assert.equal(resolve(),old);
 h.ui.showCafe(cafe);assert.equal(resolve(),null);
 await h.ui.showInbox();assert.notEqual(current(),old);assert.equal(resolve(),current());
 actor='charlie';h.emit('pangyo-account-changed');
 await h.ui.showInbox();assert.equal(resolve(),null);assert.equal(current(),undefined);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
});

for(const mode of ['café','받은 제안','보낸 제안']){
 test('expiry keeps an unchanged '+mode+' action mounted through press and release',async t=>{
  const db=database(t);
  const keepSent=mode==='보낸 제안';
  const first=await checkin(db,{cafeId:CAFE2},{user:keepSent?'alice':'charlie',now:T});
  const later=await checkin(db,{cafeId:CAFE},{user:keepSent?'dave':'alice',now:T+60000});
  assert.equal(first.status,201);assert.equal(later.status,201);
  const deadline=first.data.checkin.expiresAt;
  let now=deadline-4000;
  if(mode!=='café'){
   const keep=await propose(db,later.data.checkin.id,{}, {user:keepSent?'alice':'bob',now:T+60001});
   const drop=await propose(db,first.data.checkin.id,{}, {user:keepSent?'bob':'alice',now:T+60002});
   assert.equal(keep.status,201);assert.equal(drop.status,201);
   assert.equal(drop.data.proposal.expiresAt,deadline);
   assert.ok(keep.data.proposal.expiresAt>deadline);
  }
  const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
  const actor=mode==='café'?'bob':'alice';
  h.setHandler((path,options)=>{
   const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id',actor);
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
  });
  if(mode==='café'){h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();}
  else await h.ui.showInbox();
  const panel=mode==='café'?'cafePresencePeople':mode==='받은 제안'?'receivedProposals':'sentProposals';
  const target=()=>h.buttons(h.byId(panel)).find(b=>b.textContent===(mode==='café'?'커피챗 제안':'카페 보기'));
  const control=target();assert.ok(control);
  control.focus();assert.equal(h.document.activeElement,control);
  const initialCalls=h.calls.length;
  const timer=[...h.timers.entries()].find(([,timer])=>timer.delay===4001);
  assert.ok(timer);h.timers.delete(timer[0]);
  now=deadline+1;h.setNow(now);timer[1].fn();
  assert.equal(h.client.checkins.some(row=>row.id===first.data.checkin.id),false);
  if(mode!=='café')assert.equal(h.buttons(h.byId(keepSent?'receivedProposals':'sentProposals')).length,0);
  assert.equal(control.isConnected,true,'expiry elsewhere must not remove the pressed node');
  assert.equal(target(),control);assert.equal(h.document.activeElement,control);
  control.click();
  if(mode==='café')assert.equal(h.byId('cafeProposalDialog').open,true);
  else assert.deepEqual(h.navigations,[CAFE]);
  assert.equal(h.calls.length,initialCalls,'expiry and opening the still-current control add no reads');
  assert.ok(h.calls.every(c=>c.options.method==='GET'),'opening the control must not write');
 });
}

test('another arrival at the same café keeps the exact intended coffee proposal action mounted',async t=>{
 const db=database(t),cafe={key:CAFE,name:'합성 카페'};
 let now=T+1000;
 const first=await checkin(db,{nickname:'같은 별명'}, {user:'alice',now:T});
 assert.equal(first.status,201);
 const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
 h.setHandler((path,options)=>{
  const headers=new Headers(options.headers);headers.set('oai-authenticated-user-id','bob');
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...options,headers}),db,now);
 });
 h.ui.showCafe(cafe);await h.ui.refresh();
 const people=h.byId('cafePresencePeople');
 const offerFor=id=>h.buttons(people).find(b=>b.dataset.presenceAction==='proposal-'+id);
 const control=offerFor(first.data.checkin.id);assert.ok(control);control.focus();
 const arrival=await checkin(db,{nickname:'같은 별명'}, {user:'charlie',now:T+2000});
 assert.equal(arrival.status,201);
 now=T+3000;h.setNow(now);await firePresencePoll(h);
 assert.deepEqual(people.children.map(card=>card.dataset.checkinId),[arrival.data.checkin.id,first.data.checkin.id],'newest-first order still applies');
 assert.equal(control.isConnected,true,'the intended mounted target survives a new arrival at the same café');
 assert.equal(offerFor(first.data.checkin.id),control);assert.equal(h.document.activeElement,control);
 control.click();const dialog=h.byId('cafeProposalDialog');
 assert.equal(dialog.open,true);
 const ended=await call(db,{user:'alice',method:'DELETE',path:'/api/checkins/'+first.data.checkin.id,now:T+4000});
 assert.equal(ended.status,200);
 now=T+5000;h.setNow(now);await firePresencePoll(h);
 assert.equal(control.isConnected,false,'removed target must become stale, even if another uses the same alias');
 assert.equal(dialog.open,false);
 assert.ok(offerFor(arrival.data.checkin.id));
 assert.equal(h.document.activeElement.textContent,'새로고침');
 control.click();assert.equal(dialog.open,false);
 assert.ok(h.calls.every(c=>c.options.method==='GET'),'navigation and refresh do not send anything');
});

for(const outcome of ['response','lost response','changed café','changed account']){
 test('closing a submitted coffee proposal before its '+outcome+' preserves the correct result scope',async t=>{
  const db=database(t),now=T+10;
  const alice=await checkin(db,{}, {user:'alice',now:T});
  assert.equal(alice.status,201);
  let actor='bob',release,recordCommit;const gate=new Promise(resolve=>release=resolve);
  const committed=new Promise(resolve=>recordCommit=resolve);
  const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler(async(path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id',actor);
   if(o.method!=='GET')headers.set('origin','https://site.test');
   const actual=await handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
   if(path==='/proposals'&&o.method==='POST'){
    recordCommit(actual.status);await gate;
    if(outcome==='lost response')throw Error('Synthetic connection loss after commit');
   }
   return actual;
  });
  h.ui.showCafe({key:CAFE,name:'합성 카페 A'});await h.ui.refresh();
  const original=h.buttons(h.byId('cafePresencePeople')).find(b=>b.textContent==='커피챗 제안');
  original.focus();original.click();
  const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
  input.value='내가 선택한 사람에게만 보낸 글';input.dispatchEvent({type:'input'});
  const sending=dialog.querySelector('form').onsubmit({preventDefault(){}});
  assert.equal(await committed,201);
  h.buttons(dialog).find(b=>b.textContent==='닫기').click();
  assert.equal(dialog.open,false);
  if(outcome==='changed café')h.ui.showCafe({key:CAFE2,name:'합성 카페 B'});
  if(outcome==='changed account'){actor='charlie';h.emit('pangyo-account-changed');}
  release();await sending;await flush();
  const status=h.ui.section.querySelector('.presence-status'),proposals=()=>h.calls.filter(c=>c.path==='/proposals'&&c.options.method==='POST');
  assert.equal(dialog.open,false,'an already closed composer must never reopen');
  assert.equal(proposals().length,1,'never repeat the write on close or callback');
  if(outcome==='response'){
   assert.match(h.footer.textContent,/제안을 보냈어요/);
   assert.ok(h.buttons(h.byId('cafePresencePeople')).some(b=>b.disabled&&b.textContent==='이미 제안했어요'));
  }else if(outcome==='lost response'){
   assert.match(status.textContent,/처리 결과.*새로고침/);
   assert.equal(h.client.pending?.uncertain,true);
   assert.equal(h.buttons(h.ui.section).find(b=>b.textContent==='같은 요청 다시 확인').hidden,false);
   const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');
   await refresh.click();
   assert.equal(h.client.pending,null);
   assert.match(status.textContent,/처리 결과를 확인했어요/);
   assert.equal(proposals().length,1);
  }else{
   assert.equal(h.footer.textContent,'');
   assert.doesNotMatch(status.textContent,/내가 선택한|제안을 보냈어요|앞선 요청의 처리 결과를 확인/);
  }
  assert.equal(db.rows('SELECT id FROM cafe_checkin_proposals').length,1);
 });
}

for(const [example,invalid,hint] of [
 ['line break','잠깐 커피\n이야기 나눌까요?',/줄바꿈 없이/],
 ['normalization-expanding text','가'.repeat(139)+'㍿',/143 \/ 140/],
]){
 test('draft containing '+example+' is checked before the coffee proposal write',async t=>{
  assert.throws(()=>proposalText(invalid)); // Borrow the actual server policy, not a fixture guess.
  const db=database(t),now=T+10;
  const target=await checkin(db,{}, {user:'alice',now:T});assert.equal(target.status,201);
  const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler((path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','bob');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();
  h.buttons(h.byId('cafePresencePeople')).find(b=>b.textContent==='커피챗 제안').click();
  const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText'),form=dialog.querySelector('form');
  const submit=h.buttons(dialog).find(b=>b.type==='submit');input.focus();
  input.value=invalid;input.dispatchEvent({type:'input',isComposing:true});
  assert.equal(input.value,invalid,'input including a composing draft is not rewritten');
  assert.equal(h.document.activeElement,input);
  assert.equal(submit.disabled,true,'the server-rejected draft must not look sendable');
  assert.match(dialog.querySelector('.proposal-count').textContent,hint);
  await form.onsubmit({preventDefault(){}});
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
  assert.equal(db.rows('SELECT id FROM cafe_checkin_proposals').length,0);
  input.value='잠깐 커피 이야기 나눌까요?';input.dispatchEvent({type:'input',isComposing:false});
  assert.equal(submit.disabled,false);
  await form.onsubmit({preventDefault(){}});
  const writes=h.calls.filter(c=>c.options.method==='POST');assert.equal(writes.length,1);
  assert.equal(writes[0].body.text,'잠깐 커피 이야기 나눌까요?');
  assert.equal(writes[0].body.checkinId,target.data.checkin.id);
  assert.match(h.footer.textContent,/제안을 보냈어요/);
  assert.equal(db.rows('SELECT id FROM cafe_checkin_proposals').length,1);
 });
}

test('a different tab at the same café confirms current presence, not the uncertain request',async t=>{
 const db=database(t);let now=T;
 const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
 h.setHandler((path,o)=>{
  if(o.method==='POST')throw Error('The first request never reached the handler.');
  const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
 });
 h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();
 await h.byId('cafeCheckin').click();
 assert.equal(h.client.pending?.uncertain,true);
 assert.equal(db.rows('SELECT id FROM cafe_checkins').length,0);
 const failedRequest=h.calls.find(c=>c.options.method==='POST').body.requestId;
 const actual=await checkin(db,{nickname:'다른 탭에서 등록'},{user:'alice',now:T+100});
 assert.equal(actual.status,201);
 now=T+200;h.setNow(now);await h.ui.refresh();
 const status=h.ui.section.querySelector('.presence-status');
 assert.equal(h.client.ownCheckin?.id,actual.data.checkin.id);
 assert.match(h.byId('cafeCheckinConfirmed').textContent,/이 카페에 체크인 중/);
 assert.equal(h.byId('cafeCheckin').hidden,true);
 assert.match(status.textContent,/현재 체크인을 확인/);
 assert.doesNotMatch(status.textContent,/앞선 요청의 처리 결과를 확인/);
 assert.equal(h.client.pending,null);
 assert.equal(h.footer.textContent,'');
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 assert.equal(db.rows("SELECT request_id FROM cafe_checkin_receipts WHERE kind='checkin'").some(r=>r.request_id===failedRequest),false);
});

for(const before of ['known café','no café']){
 test('stale arrival consent never ends a newer unseen check-in: '+before,async t=>{
  const db=database(t),target={key:CAFE3,name:'도착하려는 카페'};
  let now=T+100;
  const original=before==='known café'?await checkin(db,{cafeId:CAFE},{user:'alice',now:T}):null;
  if(original)assert.equal(original.status,201);
  const h=setup({realFooter:true,cafeName:key=>({[CAFE]:'처음 본 카페',[CAFE2]:'새로운 다른 카페'})[key]});
  h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler((path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe(target);await h.ui.refresh();
  assert.equal(h.client.ownCheckin?.id,original?.data.checkin.id);
  const control=h.byId('cafeCheckin');
  assert.equal(control.textContent,original?'이 카페로 체크인 옮기기':'나 여기 있어');
  const other=await checkin(db,{cafeId:CAFE2},{user:'alice',now:T+200});
  assert.equal(other.status,201);
  now=T+300;h.setNow(now);
  await control.click();
  assert.equal((await call(db,{user:'alice',now})).data.ownCheckin.id,other.data.checkin.id,'an unseen prior check-in cannot be ended on stale consent');
  assert.equal(h.client.ownCheckin.id,other.data.checkin.id);
  assert.match(h.ui.section.textContent,/새로운 다른 카페 체크인은 끝나요/);
  assert.match(h.ui.section.querySelector('.presence-status').textContent,/체크인 상태가 바뀌었어요/);
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  assert.equal(h.footer.textContent,'');
  now=T+400;h.setNow(now);
  await h.byId('cafeCheckin').click();
  assert.equal((await call(db,{user:'alice',now})).data.ownCheckin.cafeId,CAFE3);
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,2);
  assert.match(h.footer.textContent,/등록을 확인했어요/);
 });
}

for(const actionMode of ['recover','withdrawn elsewhere','another focus','scheduled recovery','retry still offline']){
 test('inbox decline can safely refresh in its own confirmation after a failed poll: '+actionMode,async t=>{
  const db=database(t),now=T+10;
  const present=await checkin(db,{}, {user:'alice',now:T});assert.equal(present.status,201);
  const offer=await propose(db,present.data.checkin.id,{}, {user:'bob',now:T+1});assert.equal(offer.status,201);
  const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
  let offline=false;
  h.setHandler((path,o)=>{
   if(offline&&o.method==='GET')return {ok:false,status:503,json:async()=>({error:'합성 읽기 실패'})};
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  await h.ui.showInbox();
  const trigger=h.buttons(h.byId('receivedProposals')).find(b=>b.textContent==='거절');
  trigger.focus();trigger.click();
  const dialog=h.byId('cafeProposalDialog'),title=h.byId('cafeProposalTitle');
  const submit=h.buttons(dialog).find(b=>b.textContent==='거절'),cancel=h.buttons(dialog).find(b=>b.textContent==='취소');
  submit.focus();
  offline=true;await firePresencePoll(h);
  const read=h.buttons(dialog).find(b=>b.textContent==='최신 목록 새로고침');
  assert.ok(dialog.open&&read);assert.equal(submit.isConnected,false);
  assert.equal(h.document.activeElement,read);
  if(actionMode==='withdrawn elsewhere')assert.equal((await action(db,offer.data.proposal.id,'withdraw',{user:'bob',now})).status,200);
  offline=actionMode==='retry still offline';
  const initialCalls=h.calls.length;
  if(actionMode==='scheduled recovery')await firePresencePoll(h);
  else{
   const repair=read.click(),repeat=read.click();
   if(actionMode==='another focus')cancel.focus();
   await repair;await repeat;
  }
  assert.equal(h.calls.length-initialCalls,3,'one GET group, duplicate key/click cannot add writes or reads');
  assert.ok(h.calls.every(c=>c.options.method==='GET'));
  if(actionMode==='retry still offline'){
   assert.ok(dialog.open&&read.isConnected);assert.equal(read.textContent,'최신 목록 새로고침');
   assert.equal(h.document.activeElement,read);return;
  }
  if(actionMode==='withdrawn elsewhere'){
   assert.equal(dialog.open,false);assert.equal(h.document.activeElement.textContent,'새로고침');return;
  }
  const updated=h.buttons(dialog).find(b=>b.textContent==='거절');
  assert.ok(dialog.open&&updated);assert.equal(read.isConnected,false);
  assert.equal(h.document.activeElement,actionMode==='another focus'?cancel:title);
  assert.equal((await call(db,{user:'alice',path:'/api/checkins/proposals',now})).data.received[0].status,'pending');
  await updated.click();
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  assert.equal((await call(db,{user:'alice',path:'/api/checkins/proposals',now})).data.received[0].status,'declined');
 });
}

for(const mode of ['different café','same café replaced then reopened','normal refresh','keyboard after navigation']){
 test('a completed check-in activation belongs to the intended visible café: '+mode,async t=>{
  const db=database(t),cafeA={key:CAFE,name:'카페 A'},cafeB={key:CAFE2,name:'카페 B'};
  const h=setup({realFooter:true});h.setNow(T);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler((path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,T);
  });
  h.ui.showCafe(cafeA);await h.ui.refresh();
  const join=h.byId('cafeCheckin');
  join.dispatchEvent({type:'pointerdown',button:0,pointerId:12,isPrimary:true});
  const change=mode!=='normal refresh';
  if(change)h.ui.showCafe(cafeB);
  if(mode==='same café replaced then reopened')h.ui.showCafe(cafeA);
  await h.ui.refresh();
  const current=h.byId('cafeCheckin');
  assert.equal(current.disabled,false,'simulates the read finishing before the original pointer click');
  const click=()=>current.click({detail:1,pointerId:12});
  const oldTap=mode==='different café'||mode==='same café replaced then reopened';
  if(oldTap){
   await join.onclick({detail:1,pointerId:12});
   assert.equal(h.calls.filter(c=>c.options.method==='POST').length,0);
   assert.equal(db.rows('SELECT id FROM cafe_checkins').length,0);
   assert.equal(h.footer.textContent,'');
   assert.equal(join.isConnected,false);
   current.dispatchEvent({type:'pointerdown',button:0,pointerId:12,isPrimary:true});
  }
  if(mode==='normal refresh')assert.equal(current,join);
  if(mode==='keyboard after navigation')await current.click({detail:0,pointerId:-1});
  else await click();
  const writes=h.calls.filter(c=>c.options.method==='POST');
  assert.equal(writes.length,1);
  assert.equal(writes[0].body.cafeId,mode==='different café'||mode==='keyboard after navigation'?CAFE2:CAFE);
  assert.equal(db.rows('SELECT id FROM cafe_checkins').length,1);
 });
}

for(const mode of ['changed introduction','introductions cleared']){
 test('a check-in only shares the introduction the user last reviewed: '+mode,async t=>{
  const db=database(t);let now=T+100;
  assert.equal((await profile(db,['coffee'],{user:'alice',now:T})).status,200);
  const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler((path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();
  assert.match(h.ui.section.textContent,/새 체크인에 사용 · 내 별명 · 커피/);
  const touched=mode==='changed introduction'?await profile(db,['music'],{user:'alice',now:T+200}):
   await call(db,{method:'DELETE',path:'/api/checkins/profile',user:'alice',body:{requestId:crypto.randomUUID(),requestedAt:T+200},now:T+200});
  assert.equal(touched.status,200);
  now=T+300;h.setNow(now);
  const control=h.byId('cafeCheckin');await control.click();
  assert.equal(db.rows('SELECT id FROM cafe_checkins').length,0,'do not broadcast unreviewed profile data, including a just-cleared introduction');
  assert.equal(db.rows("SELECT kind FROM cafe_checkin_receipts WHERE kind='checkin'").length,0);
  assert.match(h.ui.section.querySelector('.presence-status').textContent,/소개 설정이 바뀌었어요/);
  assert.match(h.ui.section.textContent,mode==='changed introduction'?/새 체크인에 사용 · 내 별명 · 음악/:/새 체크인에 사용 · 내 별명 · 소개 없음/);
  assert.equal(h.footer.textContent,'');
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  now=T+400;h.setNow(now);
  await control.onclick({detail:1,pointerId:47});
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  const reviewed=h.byId('cafeCheckin');assert.notEqual(reviewed,control);
  await reviewed.click();
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,2);
  assert.deepEqual((await call(db,{user:'alice',now})).data.ownCheckin.keywords,mode==='changed introduction'?['music']:[]);
  assert.match(h.footer.textContent,/등록을 확인했어요/);
 });
}

for(const how of ['unconfirmed','definite rejection']){
 test('the proposal composer keeps the exact retry text distinct from an editable draft: '+how,async t=>{
  const db=database(t),now=T+10;
  const target=await checkin(db,{}, {user:'alice',now:T});assert.equal(target.status,201);
  const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  let attempted=false;
  h.setHandler((path,o)=>{
   if(o.method==='POST'&&!attempted){
    attempted=true;
    if(how==='unconfirmed')throw Error('First submission disconnected before reaching the handler.');
    return {ok:false,status:429,json:async()=>({error:'잠시 뒤 다시 보내 주세요.'})};
   }
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','bob');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();
  h.buttons(h.byId('cafePresencePeople')).find(b=>b.textContent==='커피챗 제안').click();
  const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText'),form=dialog.querySelector('form');
  const original='잠깐 커피 이야기 나눌까요?',replacement='다른 문장으로 고칠게요.';
  input.value=original;input.dispatchEvent({type:'input'});input.focus();
  await form.onsubmit({preventDefault(){}});
  const writes=()=>h.calls.filter(c=>c.options.method==='POST');
  const again=h.buttons(dialog).find(b=>b.textContent==='같은 요청 다시 확인');
  assert.equal(dialog.open,true);assert.equal(writes().length,1);
  assert.equal(input.value,original);assert.equal(input.disabled,false);
  assert.equal(Boolean(input.readOnly),how==='unconfirmed');
  if(how==='unconfirmed'){
   assert.match(dialog.querySelector('.proposal-count').textContent,/처음 보낸 문장|처음 요청한 문장/);
   const read=h.buttons(dialog).find(b=>b.textContent==='결과 새로고침');
   assert.ok(read&&!read.hidden);await read.click();
   assert.equal(input.readOnly,true);assert.equal(writes().length,1);
   assert.equal(again.hidden,false);assert.equal(again.disabled,false);
   await again.click();
   assert.equal(writes().length,2);assert.deepEqual(writes()[1].body,writes()[0].body,'on explicit retry, exact request only');
  }else{
   assert.equal(again.hidden,true);
   input.value=replacement;input.dispatchEvent({type:'input'});
   await form.onsubmit({preventDefault(){}});
   assert.equal(writes().length,2);assert.notEqual(writes()[1].body.requestId,writes()[0].body.requestId);
  }
  assert.equal(db.rows('SELECT text FROM cafe_checkin_proposals').length,1);
  assert.equal(db.rows('SELECT text FROM cafe_checkin_proposals')[0].text,how==='unconfirmed'?original:replacement);
 });
}

for(const scenario of ['ready after check-in','recipient leaves','check-in remains uncertain','check-in rejected'])for(const draftMethod of ['typing','quick example']){
 test('a user can draft an exact coffee offer while deliberate same-café check-in settles: '+scenario+' / '+draftMethod,async t=>{
  const db=database(t);let now=T+10;
  const target=await checkin(db,{}, {user:'alice',now:T});assert.equal(target.status,201);
  let release,arrived;const gate=new Promise(resolve=>release=resolve),started=new Promise(resolve=>arrived=resolve);
  const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler(async(path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','bob');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   if(path===''&&o.method==='POST'){
    arrived();await gate;
    if(scenario==='check-in remains uncertain')throw Error('Synthetic disconnected check-in request');
    if(scenario==='check-in rejected')return {ok:false,status:429,json:async()=>({error:'체크인 잠시 제한'})};
   }
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();
  const offering=h.buttons(h.byId('cafePresencePeople')).find(b=>b.textContent==='커피챗 제안');
  const checkingIn=h.byId('cafeCheckin').click();await started;
  t.after(release);
  offering.click();
  const dialog=h.byId('cafeProposalDialog');
  assert.equal(dialog.open,true,'the existing visibly actionable button must open the composer');
  const input=h.byId('cafeProposalText'),form=dialog.querySelector('form'),send=h.buttons(dialog).find(b=>b.type==='submit');
  const quick=h.byId('cafeProposalQuickDraft');
  const message=draftMethod==='quick example'?input.placeholder:'잠깐 커피 이야기 나눌까요?';
  if(draftMethod==='quick example'){
   assert.equal(quick.hidden,false,'the local-only example works while deliberate check-in is on the wire');
   let focusedInput=0;const originalFocus=input.focus.bind(input);
   input.focus=()=>{focusedInput++;originalFocus();};
   quick.focus();quick.click();
   assert.equal(input.value,message);assert.equal(quick.hidden,true);
   assert.equal(focusedInput,0,'using an example must not open the mobile keyboard');
   assert.equal(h.document.activeElement,h.byId('cafeProposalTitle'),'do not focus the disabled Send action');
   assert(h.calls.filter(c=>c.options.method==='POST').every(c=>c.path===''));
  }else{input.value=message;input.dispatchEvent({type:'input'});}
  assert.equal(input.disabled,false);assert.equal(send.disabled,true);
  const offerWrites=()=>h.calls.filter(c=>c.path==='/proposals'&&c.options.method==='POST');
  await form.onsubmit({preventDefault(){}});assert.equal(offerWrites().length,0);
  if(scenario==='recipient leaves')assert.equal((await call(db,{method:'DELETE',path:'/api/checkins/'+target.data.checkin.id,user:'alice',now})).status,200);
  release();await checkingIn;await flush();
  assert.equal(offerWrites().length,0,'settling a check-in must not send the prepared offer');
  if(scenario==='recipient leaves'){assert.equal(dialog.open,false);return;}
  assert.equal(dialog.open,true);assert.equal(input.value,message);
  if(scenario==='check-in remains uncertain'){
   assert.equal(send.disabled,true);
   assert.equal(quick.hidden,true);
   assert.equal(h.buttons(dialog).find(b=>b.textContent==='같은 요청 다시 확인').hidden,true,'do not replay a check-in inside an offer composer');
   return;
  }
  if(scenario==='check-in rejected'){
   assert.equal(send.disabled,true);
   const refresh=h.buttons(dialog).find(b=>b.textContent==='최신 목록 새로고침');
   assert.equal(refresh.hidden,false);await refresh.click();
   assert.equal(offerWrites().length,0);assert.equal(input.value,message);
  }
  assert.equal(send.disabled,false);
  await form.onsubmit({preventDefault(){}});
  assert.equal(offerWrites().length,1);assert.equal(offerWrites()[0].body.checkinId,target.data.checkin.id);
  assert.deepEqual(db.rows('SELECT text FROM cafe_checkin_proposals').map(r=>r.text),[message]);
 });
}

for(const mode of ['join becomes move','known source changes','stable update']){
 test('same-panel check-in activation cannot silently pick up a changed consent target: '+mode,async t=>{
  const db=database(t),target={key:CAFE3,name:'체크인할 곳'};
  let now=T+100,actor='alice';
  const first=mode==='known source changes'?(await checkin(db,{cafeId:CAFE},{user:actor,now:T})).data.checkin:null;
  const h=setup({realFooter:true,cafeName:key=>({[CAFE]:'첫 카페',[CAFE2]:'최근 카페'})[key]});
  h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler((path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id',actor);
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe(target);await h.ui.refresh();
  const prior=h.byId('cafeCheckin');
  assert.equal(prior.textContent,first?'이 카페로 체크인 옮기기':'나 여기 있어');
  prior.focus();
  const same=mode==='stable update';
  const latest=same?null:await checkin(db,{cafeId:CAFE2},{user:actor,now:T+200});
  if(latest)assert.equal(latest.status,201);
  now=T+300;h.setNow(now);await firePresencePoll(h);
  const current=h.byId('cafeCheckin');
  if(!same){
   assert.match(h.ui.section.textContent,/최근 카페 체크인은 끝나요/);
   await prior.onclick({detail:1,pointerId:12}); // delayed completion of the old button activation
   assert.equal(h.calls.filter(c=>c.options.method==='POST').length,0);
   assert.equal(prior.isConnected,false);assert.equal(h.document.activeElement,h.byId('cafePresenceTitle'));
   assert.equal((await call(db,{user:actor,now})).data.ownCheckin.id,latest.data.checkin.id);
  }else{
   assert.equal(current,prior);assert.equal(h.document.activeElement,prior);
  }
  now=T+400;h.setNow(now);await current.click({detail:0});
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  assert.equal((await call(db,{user:actor,now})).data.ownCheckin.cafeId,CAFE3);
 });
}

for(const mode of ['check in','end']){
 test('an exact '+mode+' receipt changes only one visible live region',async t=>{
  const db=database(t),now=T+10;
  if(mode==='end')assert.equal((await checkin(db,{}, {user:'alice',now:T})).status,201);
  const h=setup({realFooter:true});h.footer.setAttribute('role','status');h.setNow(now);
  h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler((path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();
  const status=h.ui.section.querySelector('.presence-status');
  await h.byId(mode==='end'?'cafeCheckinEnd':'cafeCheckin').click();
  const message=mode==='end'?'체크인을 끝냈어요.':'체크인 등록을 확인했어요.';
  const announcements=h.statusWrites.filter(e=>(e.element===status||e.element===h.footer)&&e.text===message);
  assert.equal(announcements.length,1,'one action receipt, not a duplicate on both visible live regions');
  assert.equal(announcements[0].element,h.footer);
  assert.equal(h.footer.textContent,message);
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,1);
  assert.equal(Boolean((await call(db,{user:'alice',now})).data.ownCheckin),mode==='check in');
  assert.equal(h.byId('cafeCheckinConfirmed').hidden,mode==='end');
 });
}

for(const lane of ['received','sent']){
 test('another proposal in the same '+lane+' list does not detach the exact café action',async t=>{
  const db=database(t),sent=lane==='sent';
  const receiver=(await checkin(db,{}, {user:sent?'bob':'alice',now:T})).data.checkin;
  const second=sent?(await checkin(db,{}, {user:'charlie',now:T})).data.checkin:receiver;
  const first=await propose(db,receiver.id,{}, {user:sent?'alice':'bob',now:T+1});assert.equal(first.status,201);
  let now=T+5;
  const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
  h.setHandler((path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  await h.ui.showInbox();
  const list=h.byId(lane+'Proposals'),forId=id=>h.buttons(list).find(b=>b.dataset.presenceAction==='cafe-'+id);
  const current=forId(first.data.proposal.id);assert.ok(current);current.focus();
  const arriving=await propose(db,second.id,{}, {user:sent?'alice':'charlie',now:T+10});assert.equal(arriving.status,201);
  now=T+20;h.setNow(now);await firePresencePoll(h);
  assert.deepEqual(list.children.map(card=>card.dataset.proposalId),[arriving.data.proposal.id,first.data.proposal.id]);
  assert.equal(current.isConnected,true,'keep the exact still-authorized card available while a different offer arrives');
  assert.equal(h.document.activeElement,current);assert.equal(forId(first.data.proposal.id),current);
  current.click();assert.deepEqual(h.navigations,[CAFE]);assert.equal(h.returnTargets[0](),current);
  const dropped=await action(db,first.data.proposal.id,'withdraw',{user:sent?'alice':'bob',now:T+30});assert.equal(dropped.status,200);
  now=T+40;h.setNow(now);await firePresencePoll(h);
  assert.equal(current.isConnected,false);assert.equal(h.returnTargets[0](),null);
  assert.ok(forId(arriving.data.proposal.id));
  current.click();assert.deepEqual(h.navigations,[CAFE],'same-cafe replacement must not be substituted');
  assert.ok(h.calls.every(c=>c.options.method==='GET'));
 });
}

test('proposal café actions have distinct accessible names even when people share an alias',async t=>{
 const db=database(t),now=T+10;
 const first=(await checkin(db,{cafeId:CAFE,nickname:'같은 별명'},{user:'bob',now:T})).data.checkin;
 const second=(await checkin(db,{cafeId:CAFE2,nickname:'같은 별명'},{user:'charlie',now:T})).data.checkin;
 for(const target of [first,second])assert.equal((await propose(db,target.id,{}, {user:'alice',now:T+1})).status,201);
 let catalogReady=true;
 const h=setup({cafeName:key=>catalogReady?({[CAFE]:'카페 하나',[CAFE2]:'카페 둘'})[key]:null});
 h.setNow(now);t.after(()=>h.ui.hide());
 h.setHandler((path,o)=>{
  const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
 });
 await h.ui.showInbox();
 const controls=()=>h.buttons(h.byId('sentProposals')).filter(b=>b.textContent==='카페 보기');
 const pair=controls();assert.equal(pair.length,2);
 const metadata=b=>b.parentElement.parentElement.querySelector('small').textContent;
 const secondCafe=pair.find(b=>b.getAttribute('aria-label').includes('카페 둘'));
 const firstCafe=pair.find(b=>b.getAttribute('aria-label').includes('카페 하나'));
 assert.match(metadata(secondCafe),/^카페 둘 · .* KST까지 · 제안 전달됨$/);
 assert.match(metadata(firstCafe),/^카페 하나 · .* KST까지 · 제안 전달됨$/);
 const labels=pair.map(b=>b.getAttribute('aria-label')).sort();
 assert.deepEqual(labels,['카페 보기: 카페 둘 · 같은 별명','카페 보기: 카페 하나 · 같은 별명']);
 secondCafe.click();
 assert.deepEqual(h.navigations,[CAFE2],'the name and existing target match');
 pair[0].focus();catalogReady=false;h.ui.updatePublicCafeNames();
 assert.deepEqual(controls(),pair,'changing public label data does not replace the exact buttons');
 assert.equal(h.document.activeElement,pair[0]);
 assert.match(metadata(pair[0]),/^\d.* KST까지 · 제안 전달됨$/);
 assert.doesNotMatch(metadata(pair[0]),/카페|real-cafe/);
 assert.deepEqual(controls().map(b=>b.getAttribute('aria-label')),['카페 보기: 같은 별명','카페 보기: 같은 별명']);
 catalogReady=true;h.ui.updatePublicCafeNames();
 assert.deepEqual(controls(),pair);assert.deepEqual(controls().map(b=>b.getAttribute('aria-label')).sort(),labels);
 assert.match(metadata(secondCafe),/^카페 둘 · /);assert.equal(h.document.activeElement,pair[0]);
 assert.equal(h.calls.length,3);
 assert.ok(h.calls.every(c=>c.options.method==='GET'));
});
test('late catalog names decorate only existing visible received proposals and do not require another read',async()=>{
 let name=null;const item={...proposal,status:'declined',direction:'received'};
 const h=setup({received:[item],cafeName:()=>name});
 await h.ui.showInbox();
 const list=h.byId('receivedProposals'),card=list.querySelector('article'),cafe=card.querySelector('button'),metadata=card.querySelector('small');
 assert.match(metadata.textContent,/^\d.* KST까지 · 거절됨$/);
 const old=metadata.textContent;cafe.focus();
 name='긴 이름을 가진 테스트 카페';h.ui.updatePublicCafeNames();
 assert.equal(metadata.textContent,name+' · '+old);
 assert.equal(card.querySelector('small'),metadata);
 assert.equal(h.document.activeElement,cafe);assert.equal(h.calls.length,3);
 h.emit('pangyo-auth-required');assert.equal(list.querySelector('article'),null);
 name='사라진 제안의 카페';h.ui.updatePublicCafeNames();
 assert.equal(list.querySelector('article'),null);
 assert.equal(h.calls.length,3);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});
for(const mode of ['café refresh','inbox refresh','check-in receipt','end receipt']){
 test('foreground owns status and focus when quiet poll is due: '+mode,async t=>{
  const db=database(t),now=T+10,ending=mode==='end receipt',writing=ending||mode==='check-in receipt',inbox=mode==='inbox refresh';
  if(ending)assert.equal((await checkin(db,{}, {user:'alice',now:T})).status,201);
  const h=setup({realFooter:true,blurDisabled:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  let pause=false,release,begin;
  const gate=new Promise(ok=>release=ok),entered=new Promise(ok=>begin=ok);
  h.setHandler(async(path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   if(pause&&o.method==='GET')begin();
   const actual=await handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
   if(pause&&o.method==='GET')await gate;
   return actual;
  });
  if(inbox)await h.ui.showInbox();else{h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();}
  const root=inbox?h.ui.page:h.ui.section,status=root.querySelector('.presence-status');
  const button=writing?h.byId(ending?'cafeCheckinEnd':'cafeCheckin'):h.buttons(root).find(b=>b.textContent==='새로고침');
  button.focus();pause=true;const before=h.calls.length,operation=button.click();
  await entered;
  const waiting=mode==='check-in receipt'?'현재 체크인 상태를 확인하는 중…':'불러오는 중…';
  assert.equal(status.textContent,waiting);
  const quiet=firePresencePoll(h);await flush();
  assert.equal(status.textContent,waiting);
  release();await Promise.all([operation,quiet]);await flush();
  assert.equal(status.textContent,'');
  assert.equal(h.calls.slice(before).filter(c=>c.options.method==='GET').length,3);
  assert.equal(h.calls.slice(before).filter(c=>c.options.method!=='GET').length,writing?1:0);
  assert.equal([...h.timers.values()].filter(t=>t.delay===15000).length,1);
  if(writing){
   assert.equal(Boolean((await call(db,{user:'alice',now})).data.ownCheckin),!ending);
   assert.equal(h.footer.textContent,ending?'체크인을 끝냈어요.':'체크인 등록을 확인했어요.');
  }else assert.equal(h.document.activeElement,button);
 });
}
for(const same of [true,false]){
 test('separate authorized owner row still expires locally without a poll: '+(same?'same café':'other café'),async t=>{
  const current={...own,cafeId:same?own.cafeId:'real-cafe-b',expiresAt:NOW+36000};
  const h=setup({checkins:[peer],ownCheckin:current});t.after(()=>h.ui.hide());
  h.ui.showCafe(h.cafe);await flush();
  assert.equal(h.client.ready,true);assert.equal(h.client.ownCheckin.id,current.id);
  assert(!h.client.checkins.some(r=>r.id===current.id),'simulate backward/independent owner field, not the current server feed');
  const end=h.byId('cafeCheckinEnd'),prior=h.byId('cafeCheckin'),receipt=h.byId('cafeCheckinConfirmed');
  assert.equal(end.hidden,false);assert.equal(receipt.hidden,false);assert.equal(end.getAttribute('aria-describedby'),receipt.id);
  (same?end:prior).focus();
  if(!same)assert.match(prior.textContent,/옮기기/);
  const before=h.calls.length;
  const due=[...h.timers.entries()].find(([,row])=>row.delay===36001);
  assert.ok(due,'the exact own row has its own local countdown');
  h.setNow(NOW+36001);h.timers.delete(due[0]);due[1].fn();
  assert.equal(h.client.ownCheckin,null);assert(end.hidden&&receipt.hidden);
  const after=h.byId('cafeCheckin');assert.equal(after.textContent,'나 여기 있어');assert(!after.disabled&&!after.hidden);
  assert.equal(h.document.activeElement,same?after:h.byId('cafePresenceTitle'));
  if(!same){ assert.equal(prior.isConnected,false);await prior.onclick(); }
  await end.onclick();
  assert.equal(h.calls.length,before,'expiration, old controls and focus movement send nothing');
 });
}

for(const committed of [true,false]){
 test('uncertain coffee proposal whose verified target expired releases only after trusted read ('+committed+')',async t=>{
  const db=database(t),receipt=await checkin(db,{}, {user:'alice',now:T});
  assert.equal(receipt.status,201);
  const expiry=receipt.data.checkin.expiresAt;
  let now=T+10,failReads=false;
  const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler(async(path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','bob');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   if(o.method==='GET'&&failReads)return new Response('{}',{status:503});
   const posting=path==='/proposals'&&o.method==='POST';
   if(posting&&!committed)throw Error('no commit before network failure');
   const actual=await handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
   if(posting){assert.equal(actual.status,201);throw Error('commit without available response');}
   return actual;
  });
  h.ui.showCafe({key:CAFE,name:'합성 카페 A'});await h.ui.refresh();
  const act=h.buttons(h.byId('cafePresencePeople')).find(b=>b.textContent==='커피챗 제안');act.click();
  const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
  input.value='이전 요청에서만 쓰인 비공개 초안';input.dispatchEvent({type:'input'});
  await dialog.querySelector('form').onsubmit({preventDefault(){}});
  assert(h.client.pending?.uncertain);
  if(!committed){h.setNow(expiry+30);await h.ui.refresh();assert(h.client.pending?.uncertain,'local clock alone never unlocks');}
  h.setNow(expiry+10);now=expiry+10;failReads=true;
  await h.ui.refresh();assert(h.client.pending?.uncertain,'failed read cannot authorize retirement');
  failReads=false;await h.ui.refresh();
  assert.equal(h.client.pending,null);
  assert.equal(dialog.open,false);
  const text=h.ui.section.querySelector('.presence-status').textContent;
  assert.match(text,/상대의 체크인이 끝났어요/);
  assert.match(text,/전달됐는지는 확인하지 못했어요/);
  assert.doesNotMatch(h.ui.section.textContent,/비공개 초안/);
  assert.doesNotMatch(h.footer.textContent,/제안을 보냈어요/);
  assert.equal(h.calls.filter(c=>c.options.method==='POST'&&c.path==='/proposals').length,1);
  const next=h.byId('cafeCheckin');assert(!next.hidden&&!next.disabled);await next.click();
  assert.equal(h.calls.filter(c=>c.options.method==='POST'&&c.path==='').length,1);
 });
}

test('proposal inbox shows one deliberate path to the real-cafe catalog without sending a write or starting a check-in',async()=>{
 const h=setup({checkins:[],sent:[],received:[],ownCheckin:null,browseCafes:true});
 h.ui.showInbox();await flush();const b=h.byId('browseProposalCafes');assert(b&&!b.hidden&&!b.disabled);
 assert.match(b.textContent,/카페 찾아보기/);const before=h.calls.length;await b.click();
 assert.deepEqual(h.navigations,['cafes']);assert.equal(h.calls.length,before);assert.ok(h.calls.every(x=>x.options.method==='GET'));
 assert.equal(h.ui.page.hidden,true);await b.click();assert.deepEqual(h.navigations,['cafes']);
});
test('pending or hidden proposal actions never leave the inbox via the catalog action',async()=>{
 const h=setup({browseCafes:true});h.ui.showInbox();await flush();const b=h.byId('browseProposalCafes');
 h.client.pending={kind:'proposal',uncertain:true};await b.click();assert.deepEqual(h.navigations,[]);
 h.client.pending=null;h.visible('hidden');await b.click();assert.deepEqual(h.navigations,[]);
 h.ui.hide();
});

for(const catalogFirst of [true,false]){
 test('page restore keeps only the exact surviving same-nickname proposal · '+(catalogFirst?'catalog first':'inbox first'),async t=>{
  const db=database(t);
  const first=(await checkin(db,{cafeId:CAFE,nickname:'같은 별명'},{user:'bob',now:T})).data.checkin;
  const second=(await checkin(db,{cafeId:CAFE2,nickname:'같은 별명'},{user:'charlie',now:T+30_000})).data.checkin;
  const [expired,live]=await Promise.all([first,second].map(target=>propose(db,target.id,{}, {user:'alice',now:T+31_000})));
  assert.equal(expired.status,201);assert.equal(live.status,201);
  assert.ok(expired.data.proposal.expiresAt<live.data.proposal.expiresAt);
  let now=T+32_000,catalogReady=false,hold=false,release;
  const gate=new Promise(resolve=>{release=resolve;});
  const h=setup({cafeName:key=>catalogReady?({[CAFE]:'먼저 닫히는 카페',[CAFE2]:'아직 가능한 카페'})[key]:null});
  t.after(()=>h.ui.hide());
  h.setNow(now);
  h.setHandler(async(path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   if(hold&&path==='/proposals')await gate;
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  const list=h.byId('sentProposals'),button=id=>h.buttons(list).find(b=>b.dataset.presenceAction==='cafe-'+id);
  await h.ui.showInbox();
  const oldExpired=button(expired.data.proposal.id),oldLive=button(live.data.proposal.id);
  assert.equal(list.children.length,2);assert.ok(oldExpired&&oldLive);assert.equal(h.calls.length,3);
  const outer=h.document.createElement('button');h.body.append(outer);outer.focus();
  h.emit('pagehide');
  assert.equal(list.children.length,0);assert.equal(oldExpired.isConnected,false);assert.equal(oldLive.isConnected,false);
  now=expired.data.proposal.expiresAt+1;h.setNow(now);
  assert.ok(now<live.data.proposal.expiresAt);
  let restoredRead;const originalRefresh=h.client.refresh.bind(h.client);
  h.client.refresh=()=>restoredRead=originalRefresh();
  hold=true;h.emit('pageshow');assert.equal(h.calls.length,6);
  assert.equal(list.children.length,0);
  oldExpired.click();assert.deepEqual(h.navigations,[]);
  const resolveCatalog=()=>{catalogReady=true;h.ui.updatePublicCafeNames();};
  if(catalogFirst){
   resolveCatalog();assert.equal(list.children.length,0);assert.equal(h.document.activeElement,outer);
  }
  release();assert.equal(await restoredRead,true);await flush();
  assert.deepEqual(list.children.map(row=>row.dataset.proposalId),[live.data.proposal.id]);
  const survivor=button(live.data.proposal.id),card=list.children[0],metadata=card.querySelector('small');
  assert.ok(survivor);assert.equal(h.document.activeElement,outer);
  if(!catalogFirst){
   assert.doesNotMatch(metadata.textContent,/카페/);
   resolveCatalog();
  }
  assert.match(metadata.textContent,/^아직 가능한 카페 · .* KST까지 · 제안 전달됨$/);
  assert.doesNotMatch(list.textContent,/먼저 닫히는 카페/);
  assert.equal(button(live.data.proposal.id),survivor);
  assert.equal(h.document.activeElement,outer);
  oldExpired.click();assert.deepEqual(h.navigations,[]);assert.equal(button(expired.data.proposal.id),undefined);
  assert.ok(survivor.isConnected,'a detached expired handler must not rerender the survivor');
  oldLive.click();assert.deepEqual(h.navigations,[],'a detached handler cannot reuse a reauthorized same-ID row');
  survivor.click();assert.deepEqual(h.navigations,[CAFE2]);assert.ok(h.returnTargets[0]()===survivor);

  assert.equal(h.calls.length,6);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 });
}

test('click before expiry timer prunes only its stale offer instead of replacing the surviving café button',async()=>{
 const expired={...proposal,id:'short',direction:'sent',expiresAt:NOW+20};
 const live={...proposal,id:'long',direction:'sent',cafeId:'real-cafe-b',expiresAt:NOW+50};
 const h=setup({sent:[expired,live]});await h.ui.showInbox();
 const list=h.byId('sentProposals'),action=id=>h.buttons(list).find(b=>b.dataset.presenceAction==='cafe-'+id);
 const short=action('short'),long=action('long');long.focus();
 h.setNow(NOW+21);short.click(); // Click happens before the delayed timer removes this row.
 assert.equal(short.isConnected,false);
 assert.ok(long.isConnected,'a different unexpired café button must not be detached');
 assert.ok(h.document.activeElement===long,'keep the existing keyboard location');
 assert.deepEqual(h.navigations,[]);
 long.click();assert.deepEqual(h.navigations,['real-cafe-b']);
 assert.equal(h.calls.length,3);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 h.ui.hide();
});

for(const mode of ['cross-tab replacement','hidden before replacement','quiet unchanged poll']){
 test('a one-tap check-in end stays bound to the rendered receipt · '+mode,async t=>{
  const changed=mode!=='quiet unchanged poll';
  const db=database(t),initial=(await checkin(db,{cafeId:CAFE},{user:'alice',now:T})).data.checkin;
  let now=T+100;
  const h=setup({realFooter:true,cafeName:key=>({[CAFE]:'처음 카페',[CAFE2]:'다른 탭 카페'})[key]});
  t.after(()=>h.ui.hide());h.setNow(now);
  h.setHandler(async(path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   if(o.method!=='GET')headers.set('origin','https://site.test');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe({key:CAFE,name:'처음 카페'});await h.ui.refresh();
  const old=h.byId('cafeCheckinEnd');old.focus();assert.equal(old.textContent,'체크인 끝내기');
  const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');
  if(mode==='hidden before replacement'){
   const ended=await call(db,{method:'DELETE',path:'/api/checkins/'+initial.id,user:'alice',now:T+150});
   assert.equal(ended.status,200);now=T+175;h.setNow(now);await firePresencePoll(h);
   assert.equal(h.byId('cafeCheckinEnd').hidden,true);refresh.focus();
  }
  const replacement=changed?(await checkin(db,{cafeId:CAFE2},{user:'alice',now:T+200})).data.checkin:initial;
  now=T+300;h.setNow(now);await firePresencePoll(h);
  const current=h.byId('cafeCheckinEnd');
  if(changed){
   assert.equal(current.textContent,'다른 카페 체크인 끝내기');
   await old.onclick({detail:1,pointerId:12});
   assert.equal(h.calls.filter(c=>c.options.method==='DELETE').length,0,'an interrupted old press cannot end the newly read check-in');
   assert.equal((await call(db,{user:'alice',now})).data.ownCheckin.id,replacement.id);
   assert.ok(!old.isConnected&&current.isConnected);
   if(mode==='cross-tab replacement')assert.ok(h.document.activeElement===h.byId('cafePresenceTitle'),'focus goes to a neutral visible heading');
   else assert.ok(h.document.activeElement===refresh,'the hidden control does not steal existing focus');
  }else{
   assert.ok(old===current);assert.ok(h.document.activeElement===old);
  }
  await current.click({detail:0});
  const deletes=h.calls.filter(c=>c.options.method==='DELETE');assert.equal(deletes.length,1);
  assert.equal(deletes[0].path,'/'+replacement.id);
  assert.equal((await call(db,{user:'alice',now})).data.ownCheckin,null);
  assert.match(h.footer.textContent,/체크인을 끝냈어요/);
 });
}

test('inbox-origin cafe visually drops only the duplicate shortcut, then normal detail restores it',async()=>{
 const h=setup({ownCheckin:null});
 h.ui.showCafe(h.cafe,{showInboxShortcut:false});await flush();
 const shortcut=h.buttons(h.ui.section).find(b=>b.textContent==='커피챗 제안함');
 assert.equal(shortcut.hidden,true);assert.equal(h.byId('cafeCheckin').hidden,false);
 assert.match(h.ui.section.textContent,/카페·별명·소개는 이 사이트에 접근 권한이 있는 로그인 사용자/);
 shortcut.click();assert.deepEqual(h.navigations,[]);
 h.ui.showCafe(h.cafe);await flush();
 assert.equal(shortcut.hidden,false);
 shortcut.click();assert.deepEqual(h.navigations,['inbox']);
 assert.equal(h.calls.length,6);assert.ok(h.calls.every(c=>c.options.method==='GET'));h.ui.hide();
});

for(const mode of ['expired before timer','detached after reload']){
 test('new proposal uses the currently visible exact café recipient · '+mode,async t=>{
  const db=database(t);
  const first=(await checkin(db,{cafeId:CAFE,nickname:'같은 별명'},{user:'bob',now:T})).data.checkin;
  const second=(await checkin(db,{cafeId:CAFE,nickname:'같은 별명'},{user:'charlie',now:T+30_000})).data.checkin;
  let now=T+31_000;
  const h=setup({ownCheckin:null});h.setNow(now);t.after(()=>h.ui.hide());
  h.setHandler((path,o)=>{
   const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
   return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
  });
  h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();
  const find=id=>h.buttons(h.byId('cafePresencePeople')).find(b=>b.dataset.presenceAction==='proposal-'+id);
  const dialog=h.byId('cafeProposalDialog'),stale=find(first.id),peer=find(second.id);
  assert.ok(stale&&peer);peer.focus();
  if(mode==='expired before timer'){
   now=first.expiresAt+1;h.setNow(now);assert.ok(now<second.expiresAt);
   stale.click();assert.equal(dialog.open,false);assert.equal(stale.isConnected,false);
   assert.ok(peer.isConnected,'removing one expired person must not detach another still-eligible action');
   assert.ok(h.document.activeElement===peer);
   assert.ok(find(second.id)===peer);
  }else{
   await h.ui.refresh();assert.equal(peer.isConnected,false);
   peer.click();assert.equal(dialog.open,false,'a previous detached control cannot open a new proposal');
  }
  const current=find(second.id);current.click();
  assert.equal(dialog.open,true);
  assert.match(dialog.textContent,/같은 별명 · 합성 카페/);
  assert.match(dialog.textContent,/이 사람과 나에게/);
  assert.equal(h.byId('cafeProposalText').value,'');
  assert.ok(h.calls.every(c=>c.options.method==='GET'));
  assert.equal(db.rows('SELECT id FROM cafe_checkin_proposals').length,0);
 });
}

test('one-tap check-in describes its reviewed identity before and after an exact profile change',async t=>{
 const db=database(t);let now=T+30;
 assert.equal((await profile(db,['coffee'],{user:'alice',now:T})).status,200);
 const h=setup({currentNickname:()=> '달빛 친구'});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
 h.setHandler((path,o)=>{
  const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
  if(o.method!=='GET')headers.set('origin','https://site.test');
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
 });
 h.ui.showCafe({key:CAFE,name:'합성 카페'});await h.ui.refresh();
 const description=control=>control.getAttribute('aria-describedby').split(' ').map(id=>h.byId(id)?.textContent??'').join(' ');
 const first=h.byId('cafeCheckin');first.focus();
 assert.match(description(first),/이 사이트에 접근 권한이 있는 로그인 사용자/);
 assert.match(description(first),/새 체크인에 사용 · 달빛 친구 · 커피/);
 assert.ok(h.document.activeElement===first);assert.ok(h.calls.every(c=>c.options.method==='GET'));
 assert.equal((await profile(db,['music'],{user:'alice',now:T+40})).status,200);
 now=T+50;h.setNow(now);await firePresencePoll(h);
 const current=h.byId('cafeCheckin');
 assert.notEqual(current,first);assert.equal(first.isConnected,false);
 assert.match(description(current),/새 체크인에 사용 · 달빛 친구 · 음악/);
 assert.doesNotMatch(description(current),/별명 · 커피/);
 await first.onclick({detail:0});assert.ok(h.calls.every(c=>c.options.method==='GET'));
 current.focus();await current.click({detail:0});
 const posted=h.calls.filter(c=>c.options.method==='POST');assert.equal(posted.length,1);
 assert.equal(posted[0].body.nickname,'달빛 친구');assert.equal(posted[0].body.cafeId,CAFE);
 assert.deepEqual((await call(db,{user:'alice',now})).data.ownCheckin.keywords,['music']);
 assert.equal(h.byId('cafeCheckin').hidden,true);
});

test('a failed deliberate recipient refresh is visible inside the still-open proposal without a write',async()=>{
 const h=setup();
 try{
  h.ui.showCafe(h.cafe);await flush();
  h.buttons(h.byId('cafePresencePeople')).find(n=>n.dataset.presenceAction==='proposal-'+peer.id).click();
  const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
  const send=h.buttons(dialog).find(b=>b.type==='submit');
  input.value='커피를 마시며 이야기할까요?';input.dispatchEvent({type:'input'});
  h.setHandler((path,options)=>path===''&&options.method==='GET'?{ok:false,status:503,json:async()=>({error:'테스트 연결 저하'})}:null);
  await h.ui.refresh();
  const read=h.buttons(dialog).find(b=>b.textContent==='최신 목록 새로고침');
  assert.equal(dialog.open,true);assert.equal(send.disabled,true);assert.ok(read&&!read.hidden);
  assert.doesNotMatch(dialog.textContent,/불러오지 못했어요/);
  const before=h.calls.length;await read.click();
  assert.equal(h.calls.length,before+3);
  assert.match(dialog.textContent,/목록을 불러오지 못했어요.*다시 눌러 주세요/,'the actual read failure must be visible while the dialog covers the page');
  assert.equal(input.value,'커피를 마시며 이야기할까요?');
  assert.equal(send.disabled,true);
  input.dispatchEvent({type:'input'});
  assert.match(dialog.textContent,/목록을 불러오지 못했어요/,'input events must not revert the failed read to generic instructions');
  h.setHandler(null);await read.click();
  assert.equal(dialog.open,true);assert.equal(send.disabled,false);
  assert.doesNotMatch(dialog.textContent,/목록을 불러오지 못했어요/);
  assert.equal(input.value,'커피를 마시며 이야기할까요?');
  assert.match(dialog.textContent,/다른 사람 · 실제 카페 A/);
  assert.ok(h.calls.every(c=>c.options.method==='GET'),'recovering the list is not a proposal');
 }finally{h.ui.hide();}
});

for(const [mode,responseStatus] of [['proposal GET 401',401],['inbox GET 403',403],['shared auth event',0],['outside focus',401]]){
 test('sign-in requirement keeps recovery reachable after a private café dialog closes · '+mode,async()=>{
  const h=setup({received:[{...proposal,direction:'received'}]});
  try{
   const inbox=mode==='inbox GET 403';
   if(inbox)await h.ui.showInbox();else{h.ui.showCafe(h.cafe);await flush();}
   const trigger=inbox?h.buttons(h.byId('receivedProposals')).find(b=>b.textContent==='거절'):h.buttons(h.byId('cafePresencePeople')).find(b=>b.dataset.presenceAction==='proposal-'+peer.id);
   trigger.focus();trigger.click();
   const dialog=h.byId('cafeProposalDialog');
   assert.equal(dialog.open,true);
   if(!inbox){
    const input=h.byId('cafeProposalText');input.value='다른 세션에 넘어가면 안 되는 초안';input.dispatchEvent({type:'input'});input.focus();
   }
   if(mode==='outside focus')h.footer.focus();
   const start=h.calls.length;
   if(responseStatus){
    h.setHandler(()=>({ok:false,status:responseStatus,json:async()=>({error:'synthetic auth loss'})}));
    await h.ui.refresh();
   }else h.emit('pangyo-auth-required');
   await flush();
   const panel=inbox?h.ui.page:h.ui.section,next=panel.querySelector('.presence-status'),signin=panel.querySelector('a');
   assert.equal(dialog.open,false);assert.equal(dialog.textContent,'');
   assert.equal(h.client.authRequired,true);assert.equal(signin.hidden,false);
   assert.match(next.textContent,/로그인 후 이용/);
   assert.ok(h.document.activeElement===(mode==='outside focus'?h.footer:next),'the vanished dialog should hand focus to read-only sign-in guidance, without moving an outside focus');
   if(mode!=='outside focus')assert.equal(next.tabIndex,-1,'guidance receives focus without adding a tab stop or submitting');
   assert.equal(h.calls.length-start,responseStatus?3:0);
   assert.ok(h.calls.every(c=>c.options.method==='GET'));
   h.setHandler(null);await h.ui.refresh();
   if(!inbox){
    h.buttons(h.byId('cafePresencePeople')).find(b=>b.dataset.presenceAction==='proposal-'+peer.id).click();
    assert.equal(h.byId('cafeProposalText').value,'');
   }
   assert.ok(h.calls.every(c=>c.options.method==='GET'));
  }finally{h.ui.hide();}
 });
}

test('a stale pointer release on a read control cannot turn into a proposal decline',async t=>{
 const db=database(t),now=T+10;
 const present=await checkin(db,{}, {user:'alice',now:T});assert.equal(present.status,201);
 const offer=await propose(db,present.data.checkin.id,{}, {user:'bob',now:T+1});assert.equal(offer.status,201);
 const h=setup();h.setNow(now);t.after(()=>h.ui.hide());
 let offline=false;
 h.setHandler((path,o)=>{
  if(offline&&o.method==='GET')return {ok:false,status:503,json:async()=>({error:'합성 목록 오류'})};
  const headers=new Headers(o.headers);headers.set('oai-authenticated-user-id','alice');
  if(o.method!=='GET')headers.set('origin','https://site.test');
  return handleCheckinsRequest(new Request(new URL('/api/checkins'+path,'https://site.test'),{...o,headers}),db,now);
 });
 await h.ui.showInbox();
 h.buttons(h.byId('receivedProposals')).find(b=>b.textContent==='거절').click();
 const dialog=h.byId('cafeProposalDialog');
 offline=true;await firePresencePoll(h);
 const read=h.buttons(dialog).find(b=>b.textContent==='최신 목록 새로고침');
 assert.ok(read&&dialog.open);
 const release=read.onclick;
 // A press has targeted the read button. Touch activation can finish without focusing it.
 offline=false;await firePresencePoll(h);
 const current=h.buttons(dialog).find(b=>b.textContent==='거절');
 assert.ok(current&&dialog.open);
 const calls=h.calls.length;await release({detail:1,pointerId:1});
 assert.equal(h.calls.length,calls,'invalidated activation issues neither a read nor a write');
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,0,'the old read-target callback cannot decline');
 assert.equal((await call(db,{user:'alice',path:'/api/checkins/proposals',now})).data.received[0].status,'pending');
 assert.equal(read.isConnected,false);assert.notEqual(current,read);
 await current.click({detail:1,pointerId:1});
 assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
 assert.equal((await call(db,{user:'alice',path:'/api/checkins/proposals',now})).data.received[0].status,'declined');
});

for(const mode of ['already ended','moved elsewhere','read failed','different panel']){
 test('a stale explicit end reports only its verified absence in the still-current café surface · '+mode,async t=>{
  const db=database(t),original=await checkin(db,{}, {user:'alice',now:T});
  assert.equal(original.status,201);
  const id=original.data.checkin.id,h=setup({realFooter:true});
  let now=T+5,responseStatus=0,sawDelete=false,reportingOriginal=false,release,started;
  const reading=new Promise(resolve=>release=resolve),readStarted=new Promise(resolve=>started=resolve);
  h.setNow(now);t.after(()=>{release();h.ui.hide();});
  h.setHandler(async(path,options)=>{
   const url=new URL('/api/checkins'+path,'https://site.test'),headers=new Headers(options.headers);
   headers.set('oai-authenticated-user-id','alice');
   if(options.method==='DELETE'){headers.set('origin',url.origin);sawDelete=true;}
   if(sawDelete&&options.method==='GET'&&path===''){
    if(mode==='read failed')return {ok:false,status:503,json:async()=>({error:'합성 최신 목록 오류'})};
    if(mode==='different panel'&&!reportingOriginal){reportingOriginal=true;started();await reading;}
   }
   const result=await handleCheckinsRequest(new Request(url,{...options,headers}),db,now);
   if(options.method==='DELETE')responseStatus=result.status;
   return result;
  });
  h.ui.showCafe({key:CAFE,name:'처음 카페'});await h.ui.refresh();
  const end=h.byId('cafeCheckinEnd');assert.equal(end.hidden,false);
  now=T+10;
  let replacement=null;
  if(mode==='moved elsewhere'){
   const moved=await checkin(db,{cafeId:CAFE2,expectedOwnCheckinId:id},{user:'alice',now});
   assert.equal(moved.status,201);replacement=moved.data.checkin;
  }else assert.equal((await call(db,{method:'DELETE',path:'/api/checkins/'+id,user:'alice',now})).status,200);
  now=T+20;h.setNow(now);
  const ending=end.click();
  if(mode==='different panel'){await readStarted;const newer=h.ui.showInbox();release();await newer;}
  await ending;
  assert.equal(responseStatus,404,'the old operation has no server success receipt');
  assert.deepEqual(h.calls.filter(c=>c.options.method!=='GET').map(c=>[c.path,c.options.method]),[['/'+id,'DELETE']]);
  assert.equal(h.footer.textContent,'');
  const message=/이전 체크인은 현재 목록에 없어요/;
  if(mode==='read failed'){
   assert.equal(h.client.ready,false);
   assert.match(h.ui.section.querySelector('.presence-status').textContent,/합성 최신 목록 오류/);
   assert.doesNotMatch(h.ui.section.querySelector('.presence-status').textContent,message);
  }else if(mode==='different panel'){
   assert.equal(h.ui.page.hidden,false);
   assert.doesNotMatch(h.ui.page.querySelector('.presence-status').textContent,message);
  }else{
   assert.equal(h.client.ownCheckin?.id??null,replacement?.id??null);
   assert.match(h.ui.section.querySelector('.presence-status').textContent,message);
   assert.equal(h.byId('cafeCheckinEnd').hidden,!replacement);
  }
  assert.equal((await call(db,{user:'alice',now})).data.ownCheckin?.id??null,replacement?.id??null);
 });
}

for(const mode of ['disabled action drops focus','focus stays in the dialog','independent focus','closed before receipt']){
 test('a verified proposal receipt leaves keyboard focus on a safe current surface · '+mode,async t=>{
  const db=database(t),now=T+10,receiver=await checkin(db,{}, {user:'bob',now:T});
  assert.equal(receiver.status,201);
  const h=setup({realFooter:true,nativeCloseRestoresFocus:true,blurDisabled:mode!=='focus stays in the dialog'});
  h.setNow(now);h.client.uuid=()=>crypto.randomUUID();
  let releaseWrite,releaseRead,startedRead,afterWrite=false;
  const holdWrite=new Promise(resolve=>releaseWrite=resolve);
  const holdRead=new Promise(resolve=>releaseRead=resolve),readStarted=new Promise(resolve=>startedRead=resolve);
  t.after(()=>{releaseWrite();releaseRead();h.ui.hide();});
  h.setHandler(async(path,options)=>{
   const url=new URL('/api/checkins'+path,'https://site.test'),headers=new Headers(options.headers);
   headers.set('oai-authenticated-user-id','alice');
   if(options.method==='POST'){headers.set('origin',url.origin);await holdWrite;}
   if(afterWrite&&options.method==='GET'&&path===''){startedRead();await holdRead;}
   const result=await handleCheckinsRequest(new Request(url,{...options,headers}),db,now);
   if(options.method==='POST'){assert.equal(result.status,201);afterWrite=true;}
   return result;
  });
  h.ui.showCafe({key:CAFE,name:'테스트 카페'});await h.ui.refresh();
  const trigger=h.buttons(h.byId('cafePresencePeople')).find(b=>b.dataset.presenceAction==='proposal-'+receiver.data.checkin.id);
  assert.ok(trigger);trigger.focus();trigger.click();
  const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
  const other=h.buttons(h.ui.section).find(b=>b.textContent==='커피챗 제안함');
  const heading=h.byId('cafePresenceTitle');
  input.value='이곳에서 잠깐 커피 어때요?';input.dispatchEvent({type:'input'});input.focus();
  const writing=dialog.querySelector('form').onsubmit({preventDefault(){}});
  if(mode==='closed before receipt')h.buttons(dialog).find(b=>b.textContent==='닫기').click();
  if(mode==='closed before receipt'||mode==='independent focus')other.focus();
  releaseWrite();await readStarted;
  assert.equal(dialog.open,false);
  const expected=mode==='closed before receipt'||mode==='independent focus'?other:heading;
  assert.ok(h.document.activeElement===expected,'the finished composer must not land on an action disabled by its readback or steal a later focus');
  if(expected===heading)assert.equal(heading.tabIndex,-1);
  assert.match(h.footer.textContent,/제안을 보냈어요/);
  releaseRead();await writing;
  assert.ok(h.document.activeElement===expected,'the finished readback keeps the safe focus');
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  assert.equal((await call(db,{user:'bob',path:'/api/checkins/proposals',now})).data.received.length,1);
 });
}

test('same-name café proposal actions announce their own already-visible check-in context',async t=>{
 const db=database(t),name='같은 별명',now=T+4*60_000;
 const left=await checkin(db,{nickname:name},{user:'bob',now:T});
 const right=await checkin(db,{nickname:name},{user:'charlie',now:T+2*60_000});
 assert.equal(left.status,201);assert.equal(right.status,201);
 const h=setup({realFooter:true});h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
 h.setHandler((path,options)=>{
  const url=new URL('/api/checkins'+path,'https://site.test'),headers=new Headers(options.headers);
  headers.set('oai-authenticated-user-id','alice');
  if(options.method!=='GET')headers.set('origin',url.origin);
  return handleCheckinsRequest(new Request(url,{...options,headers}),db,now);
 });
 h.ui.showCafe({key:CAFE,name:'테스트 카페'});await h.ui.refresh();
 const row=id=>h.byId('cafePresencePeople').children.find(item=>item.dataset.checkinId===id);
 const ids=[left.data.checkin.id,right.data.checkin.id],controls=[],contexts=[];
 for(const id of ids){
  const item=row(id),control=h.buttons(item).find(b=>b.dataset.presenceAction==='proposal-'+id);
  const contextId=control.getAttribute('aria-describedby');
  assert.ok(contextId,'on keyboard focus, a same-name action needs its existing row context');
  assert.equal(h.byId(contextId),item.querySelector('small'),'point at the same row, not another user or newly revealed data');
  assert.match(h.byId(contextId).textContent,/직접 표시 · \d{2}:\d{2} KST까지/);
  assert.equal(control.getAttribute('aria-label'),'커피챗 제안: '+name);
  controls.push(control);contexts.push(h.byId(contextId).textContent);
 }
 assert.notEqual(contexts[0],contexts[1]);
 assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
 controls[1].focus();controls[1].click();
 const dialog=h.byId('cafeProposalDialog'),input=h.byId('cafeProposalText');
 assert.equal(dialog.open,true);assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
 input.value='테스트 커피 제안이에요.';input.dispatchEvent({type:'input'});
 await dialog.querySelector('form').onsubmit({preventDefault(){}});
 assert.deepEqual(h.calls.filter(c=>c.options.method==='POST').map(c=>c.body.checkinId),[right.data.checkin.id]);
 assert.equal((await call(db,{path:'/api/checkins/proposals',user:'bob',now})).data.received.length,0);
 assert.equal((await call(db,{path:'/api/checkins/proposals',user:'charlie',now})).data.received.length,1);
});

for(const mode of ['same alias different times','same displayed minute','same alias other cafe','different aliases']){
 test('proposal composer keeps only a useful visible recipient cue · '+mode,async t=>{
  const db=database(t),name='같은 별명',now=T+3*60_000;
  const target=await checkin(db,{cafeId:CAFE,nickname:name},{user:'bob',now:T});
  const neighbor=await checkin(db,{cafeId:mode==='same alias other cafe'?CAFE2:CAFE,nickname:mode==='different aliases'?'다른 별명':name},
   {user:'charlie',now:T+(mode==='same displayed minute'?20_000:2*60_000)});
  assert.equal(target.status,201);assert.equal(neighbor.status,201);
  const h=setup();h.setNow(now);h.client.uuid=()=>crypto.randomUUID();t.after(()=>h.ui.hide());
  h.setHandler((path,options)=>{
   const url=new URL('/api/checkins'+path,'https://site.test'),headers=new Headers(options.headers);
   headers.set('oai-authenticated-user-id','alice');
   if(options.method!=='GET')headers.set('origin',url.origin);
   return handleCheckinsRequest(new Request(url,{...options,headers}),db,now);
  });
  h.ui.showCafe({key:CAFE,name:'테스트 카페'});await h.ui.refresh();
  const id=target.data.checkin.id,panel=h.byId('cafePresencePeople');
  const row=panel.children.find(r=>r.dataset.checkinId===id);
  const currentStatus=row.querySelector('small').textContent;
  const control=h.buttons(row).find(b=>b.dataset.presenceAction==='proposal-'+id);
  control.focus();control.click();
  const dialog=h.byId('cafeProposalDialog'),heading=h.byId('cafeProposalTitle'),recipient=dialog.querySelector('strong');
  assert.equal(dialog.open,true);assert.equal(h.document.activeElement,heading);
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
  if(mode==='same alias different times'){
   const other=panel.children.find(r=>r.dataset.checkinId===neighbor.data.checkin.id);
   assert.notEqual(other.querySelector('small').textContent,currentStatus);
   assert.equal(recipient.textContent,name+' · 테스트 카페 · '+currentStatus.split(' · ')[1]);
   assert.ok(heading.getAttribute('aria-describedby'));
   assert.equal(h.byId(heading.getAttribute('aria-describedby')),recipient);
   const input=h.byId('cafeProposalText');input.value='테스트 커피 제안이에요.';input.dispatchEvent({type:'input'});
   await dialog.querySelector('form').onsubmit({preventDefault(){}});
   assert.deepEqual(h.calls.filter(c=>c.options.method==='POST').map(c=>c.body.checkinId),[id]);
   assert.equal((await call(db,{user:'bob',path:'/api/checkins/proposals',now})).data.received.length,1);
   assert.equal((await call(db,{user:'charlie',path:'/api/checkins/proposals',now})).data.received.length,0);
  }else{
   if(mode==='same displayed minute'){
    const other=panel.children.find(r=>r.dataset.checkinId===neighbor.data.checkin.id);
    assert.equal(other.querySelector('small').textContent,currentStatus,'do not expose seconds or invent an identity');
   }
   assert.equal(recipient.textContent,name+' · 테스트 카페');
   assert.equal(heading.getAttribute('aria-describedby'),undefined);
  }
 });
}

test('quick cafe proposal fills only an empty private draft and still requires an explicit send',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();
 h.buttons(h.byId('cafePresencePeople'))[0].click();
 const dialog=h.byId('cafeProposalDialog'),draft=h.byId('cafeProposalText'),quick=h.byId('cafeProposalQuickDraft');
 const send=h.buttons(dialog).find(n=>n.type==='submit');
 assert(quick);assert.equal(quick.type,'button');assert.equal(quick.hidden,false);assert.equal(send.disabled,true);
 const onlyReads=()=>assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
 let inputFocus=0;draft.focus=()=>{inputFocus++;};
 quick.focus();quick.click();assert.equal(inputFocus,0,'shortcut never forces the mobile keyboard open');
 assert.equal(draft.value,'여기서 잠깐 커피 이야기 나눌까요?');assert.equal(send.disabled,false);assert.equal(h.document.activeElement,send);onlyReads();
 assert.equal(quick.hidden,true);
 draft.value='이 문장은 직접 썼어요.';draft.dispatchEvent({type:'input'});quick.click();
 assert.equal(draft.value,'이 문장은 직접 썼어요.');
 h.buttons(dialog).find(n=>n.textContent==='닫기').click();
 h.buttons(h.byId('cafePresencePeople'))[0].click();
 assert.equal(h.byId('cafeProposalText').value,'이 문장은 직접 썼어요.');assert.equal(h.byId('cafeProposalQuickDraft').hidden,true);onlyReads();
});

test('a disconnected, hidden, or expired quick-proposal action cannot fill a draft or send',async()=>{
 for(const finish of ['disconnect','hide','expire']){
  const h=setup();h.ui.showCafe(h.cafe);await flush();
  h.buttons(h.byId('cafePresencePeople'))[0].click();
  const draft=h.byId('cafeProposalText'), quick=h.byId('cafeProposalQuickDraft');assert(quick);
  if(finish==='disconnect')h.ui.showCafe({key:'real-cafe-b',name:'실제 카페 B'});
  if(finish==='hide')h.visible('hidden');
  if(finish==='expire')h.setNow(peer.expiresAt+1);
  quick.click();
  assert.equal(draft.value,'');
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
 }
});

for(const scenario of ['replaced by same alias','expired current lease','moved out of café','flagged as own']){
 test(`the open composer cannot POST to an unavailable exact lease before its next panel paint: ${scenario}`,async()=>{
  const h=setup();h.ui.showCafe(h.cafe);await flush();
  h.buttons(h.byId('cafePresencePeople'))[0].click();
  const dialog=h.byId('cafeProposalDialog'),form=dialog.querySelector('form'),input=h.byId('cafeProposalText');
  assert(dialog.open);input.value='이 체크인에만 제안할 문장';input.dispatchEvent({type:'input'});
  assert.equal(dialog.querySelectorAll('button').find(b=>b.type==='submit').disabled,false);
  const records={
   'replaced by same alias':{...peer,id:'same-alias-new-checkin'},
   'expired current lease':{...peer,expiresAt:NOW-1},
   'moved out of café':{...peer,cafeId:'real-cafe-b'},
   'flagged as own':{...peer,own:true}
  };
  h.client.checkins=[records[scenario],own];
  await form.onsubmit({preventDefault(){}});
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,0);
  assert.equal(dialog.open,false);
  assert.match(h.ui.section.textContent,/상대의 체크인이 끝났어요/);
  if(scenario==='replaced by same alias'){
   const next=h.buttons(h.byId('cafePresencePeople')).find(b=>b.textContent==='커피챗 제안');
   assert(next);next.click();assert.equal(h.byId('cafeProposalText').value,'');
  }
  h.ui.hide();
 });
}

for(const view of ['café detail','proposal inbox']){
 test(`repeated refresh in ${view} keeps one freshness read and leaves focus on the same control`,async()=>{
  const h=setup({blurDisabled:true});if(view==='café detail')h.ui.showCafe(h.cafe);else await h.ui.showInbox();await flush();
  const panel=view==='café detail'?h.ui.section:h.ui.page;
  const refresh=h.buttons(panel).find(b=>b.textContent==='새로고침');assert(refresh);refresh.focus();
  const outstanding=[];
  h.setHandler((path,options)=>new Promise(resolve=>outstanding.push({path,options,resolve})));
  const start=h.calls.length;
  refresh.click();refresh.click();refresh.click();await flush();
  assert.equal(h.calls.length-start,3);
  assert.equal(refresh.getAttribute('aria-busy'),'true');
  assert(outstanding.every(x=>!x.options.signal.aborted));
  for(const x of outstanding)x.resolve({ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:[peer,own],ownCheckin:own,keywords:[],keywordOptions:[],sent:[],received:[]})});
  await flush();
  assert.equal(refresh.getAttribute('aria-busy'),'false');
  assert.equal(h.document.activeElement,refresh);
  assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);
  h.ui.hide();
 });
}

test('the previous panel refresh action cannot restart the currently visible inbox read',async()=>{
 const h=setup();h.ui.showCafe(h.cafe);await flush();const past=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');
 assert(past);await h.ui.showInbox();await flush();const calls=h.calls.length;
 past.click();await flush();
 assert.equal(h.calls.length,calls);h.ui.hide();
});

for(const known of [false,true]){
 test(`confirmed current check-in is visible when comparing another café: ${known?'public label available':'generic label'}`,async()=>{
  const location={key:'real-cafe-b',name:'다른 카페 찾아보기'},h=setup({cafeName:k=>known&&k===own.cafeId?'이전에 고른 카페':null});
  h.ui.showCafe(location);await flush();
  const panel=h.byId('cafeCheckinConfirmed'),end=h.byId('cafeCheckinEnd');
  assert.equal(panel.hidden,false);
  assert.match(panel.textContent,known?/이전에 고른 카페에 체크인 중 · .+ KST까지/:/다른 카페에 체크인 중 · .+ KST까지/);
  assert.equal(end.getAttribute('aria-describedby'),panel.id);
  assert.equal(h.byId('cafeCheckin').textContent,'이 카페로 체크인 옮기기');
  assert.equal(h.calls.filter(r=>r.options.method!=='GET').length,0);
  h.emit('pangyo-account-changed');
  assert.equal(panel.hidden,true);assert.equal(panel.textContent,'');
  h.ui.hide();
 });
}

test('late public café label fills only the existing confirmed location without a read, write or focus change',async()=>{
 let name=null;const h=setup({cafeName:key=>key===own.cafeId?name:null});
 h.ui.showCafe({key:'real-cafe-b',name:'다른 카페 찾아보기'});await flush();
 const panel=h.byId('cafeCheckinConfirmed'),action=h.byId('cafeCheckin'),before=h.calls.length;
 assert.equal(panel.hidden,false);assert.match(panel.textContent,/다른 카페에 체크인 중/);
 action.focus();name='새로 확인한 카페';h.ui.updatePublicCafeNames();
 assert.equal(h.byId('cafeCheckin'),action);assert.equal(h.document.activeElement,action);
 assert.match(panel.textContent,/새로 확인한 카페에 체크인 중/);
 assert.equal(h.calls.length,before);h.ui.hide();
});

test('a truncated café roster has one bounded note, with no claim about absent people or extra request',async()=>{
 for(const initial of [[],[peer]]){
  const h=setup({checkins:initial,ownCheckin:null});let rows=initial,hasMore=true;
  h.setHandler((path,options)=>path===''&&options.method==='GET'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkins:rows,ownCheckin:null,hasMore})}:null);
  h.ui.showCafe(h.cafe);await flush();
  const list=h.byId('cafePresencePeople'),notices=()=>list.querySelectorAll('.presence-empty');
  assert.equal(notices().length,1);
  if(initial.length){assert.match(notices()[0].textContent,/전체 중 일부/);assert.equal(h.buttons(list).length,2);}
  else {assert.match(notices()[0].textContent,/현재 표시 목록에는 없어요.*일부/);assert.equal(h.buttons(list).length,0);}
  assert.equal(h.calls.length,3);assert(h.calls.every(c=>c.options.method==='GET'));
  rows=[];hasMore=false;
  await h.ui.refresh();await flush();
  assert.deepEqual(notices().map(x=>x.textContent),['아직 체크인한 사람이 없어요.']);
  assert(h.calls.every(c=>c.options.method==='GET'));
  h.ui.hide();
 }
});

test('expiring a focused proposal while refresh is disabled returns to a non-action inbox heading',async()=>{
 const h=setup({received:[{...proposal,direction:'received'}]});await h.ui.showInbox();await flush();
 const offer=h.buttons(h.byId('receivedProposals'))[0];offer.focus();assert.equal(h.document.activeElement,offer);
 h.client.busy=true;h.setNow(proposal.expiresAt+1);
 const edge=[...h.timers.values()].find(t=>t.delay>15000);assert(edge);edge.fn();
 assert(!offer.isConnected);assert.equal(h.document.activeElement,h.byId('cafeProposalsTitle'));assert.equal(h.byId('cafeProposalsTitle').tabIndex,-1);
 assert.equal(h.calls.filter(c=>c.options.method!=='GET').length,0);h.ui.hide();
});
test('expiring an unfocused proposal leaves current deliberate focus alone',async()=>{
 const h=setup({received:[{...proposal,direction:'received'}]});await h.ui.showInbox();await flush();
 const other=h.document.createElement('button');h.body.append(other);other.focus();
 h.client.busy=true;h.setNow(proposal.expiresAt+1);
 const edge=[...h.timers.values()].find(t=>t.delay>15000);assert(edge);edge.fn();
 assert.equal(h.document.activeElement,other);h.ui.hide();
});

for(const mode of ['busy expiry','idle expiry','unrelated focus']){
 test('café roster expiry preserves the existing reading position · '+mode,async()=>{
  const h=setup({checkins:[peer],ownCheckin:null,realFooter:true});h.ui.showCafe(h.cafe);await flush();
  const panel=h.byId('cafePresence'),people=h.byId('cafePresencePeople'),offer=h.buttons(people).find(b=>b.textContent==='커피챗 제안');
  const heading=h.byId('cafePresenceTitle'),refresh=h.buttons(panel).find(b=>b.textContent==='새로고침');assert(offer&&refresh&&heading);
  const focus=mode==='unrelated focus'?h.footer:offer;focus.focus();assert.equal(h.document.activeElement,focus);
  h.client.busy=mode!=='idle expiry';h.setNow(peer.expiresAt+1);
  const edge=[...h.timers.values()].find(t=>t.delay>15000);assert(edge);const requests=h.calls.length;
  edge.fn();assert(!offer.isConnected);
  const expected=mode==='busy expiry'?heading:mode==='idle expiry'?refresh:h.footer;
  assert.equal(h.document.activeElement,expected);
  assert.equal(heading.tabIndex,-1);
  assert.equal(h.calls.length,requests);assert(h.calls.every(c=>c.options.method==='GET'));
  h.ui.hide();
 });
}

test('one tap shows exact receipt deadline even when the fresh owner read is slow or unavailable',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer],realFooter:true});h.ui.showCafe(h.cafe);await flush();
 const receipt={...own,createdAt:NOW-7140000,expiresAt:NOW+60000,nickname:'개인 별명'};
 let releaseWrite,releaseRead;
 const posting=new Promise(r=>releaseWrite=r),readback=new Promise(r=>releaseRead=r);
 h.setHandler((path,o)=>o.method==='POST'?posting:path===''?readback:null);
 const button=h.byId('cafeCheckin'),receiptControl=h.byId('cafeCheckinConfirmed'),end=h.byId('cafeCheckinEnd'),status=h.ui.section.querySelector('.presence-status');
 try{
  const checkinWrite=button.click();await flush();
  assert.equal(button.disabled,true);assert.equal(receiptControl.hidden,true);
  await button.click();
  releaseWrite({ok:true,status:201,json:async()=>({viewerBinding:'private-a',serverTime:NOW,checkin:receipt})});await flush();
  assert.equal(h.calls.filter(x=>x.options.method==='POST').length,1);
  const actual=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(receipt.expiresAt);
  assert.equal(receiptControl.textContent,'체크인 등록 확인 · 등록 당시 종료 예정 '+actual+' KST');
  assert.equal(end.hidden,true);
  assert.equal(status.textContent,'현재 체크인 상태를 확인하는 중…');
  releaseRead({ok:false,status:503,json:async()=>({error:'목록을 불러오지 못했어요.'})});
  await checkinWrite;
  assert.equal(receiptControl.hidden,false);assert.match(receiptControl.textContent,/등록 당시/);
  assert.doesNotMatch(receiptControl.textContent,/개인 별명|체크인 중/);
  assert.match(status.textContent,/목록을 불러오지 못했어요/);assert.equal(end.hidden,true);
  h.setNow(receipt.expiresAt+1);[...h.timers.values()].find(t=>t.delay===60001).fn();
  assert.equal(receiptControl.hidden,true);assert.equal(h.footer.textContent,'');
 }finally{h.ui.hide();}
});

test('initial pageshow does not restart the cafe reads or defer the first checkin',async t=>{
 const h=setup({checkins:[peer],ownCheckin:null});t.after(()=>h.ui.hide());
 let release;const gate=new Promise(resolve=>{release=resolve;});
 h.setHandler(async()=>{await gate;return null;});
 h.ui.showCafe(h.cafe);
 assert.equal(h.calls.length,3);
 h.emit('pageshow');
 assert.equal(h.calls.length,3);
 assert.ok(h.calls.every(c=>!c.options.signal.aborted&&c.options.method==='GET'));
 release();await flush();
 assert.equal(h.byId('cafeCheckin').disabled,false);
 assert.deepEqual(h.calls.map(c=>c.path),['','/profile','/proposals']);
});

test('the inbox has one catalog shortcut and opens a verified active own café directly without a write',async t=>{
 const h=setup({browseCafes:true,cafeName:key=>key===own.cafeId?'확인한 내 카페':null});t.after(()=>h.ui.hide());
 await h.ui.showInbox();await flush();
 const open=h.byId('openMyCheckedInCafe'),browse=h.byId('browseProposalCafes');
 assert(open&&!open.hidden&&!open.disabled);assert.equal(browse.hidden,true);
 assert.match(open.getAttribute('aria-label'),/확인한 내 카페/);
 const n=h.calls.length;await browse.click();assert.deepEqual(h.navigations,[]);
 await open.click();assert.deepEqual(h.navigations,[own.cafeId]);assert.equal(h.calls.length,n);
 assert.equal(h.returnTargets[0](),open);
 h.setNow(own.expiresAt);await open.click();assert.deepEqual(h.navigations,[own.cafeId]);assert.equal(h.returnTargets[0](),null);
 assert.equal(browse.hidden,false);
 assert(h.calls.every(c=>c.options.method==='GET'));
});

test('catalog arrival chooses the shortcut once but old targets cannot adopt a different own café',async t=>{
 let known=false;
 const h=setup({browseCafes:true,cafeName:key=>known?key===own.cafeId?'첫 카페':'새 카페':null});t.after(()=>h.ui.hide());
 await h.ui.showInbox();await flush();
 const browse=h.byId('browseProposalCafes');assert.equal(browse.hidden,false);browse.focus();
 known=true;h.ui.updatePublicCafeNames();const first=h.byId('openMyCheckedInCafe');
 assert(!first.hidden);assert.equal(h.document.activeElement,h.byId('cafeProposalsTitle'));
 h.setHandler((path,options)=>path===''&&options.method==='GET'?{ok:true,status:200,json:async()=>({viewerBinding:'private-a',checkins:[],ownCheckin:{...own,id:'new',cafeId:'other'},serverTime:NOW})}:null);
 await h.ui.refresh();await flush();
 assert.equal(first.isConnected,false);
 const next=h.byId('openMyCheckedInCafe');assert(next!==first&&!next.hidden);
 await first.click();assert.deepEqual(h.navigations,[]);
 await next.click();assert.deepEqual(h.navigations,['other']);
 h.emit('pangyo-account-changed');assert.equal(h.returnTargets[0](),null);assert.equal(next.isConnected,false);
});

test('café details reserve the check-in invitation for a verified profile, not a pending or failed read',async()=>{
 const h=setup({ownCheckin:null,checkins:[peer]});
 let release;
 const held=new Promise(resolve=>{release=resolve;});
 h.setHandler(async(_path,options)=>{assert.equal(options.method,'GET');await held;});
 h.ui.showCafe(h.cafe);
 const control=h.byId('cafeCheckin');
 assert.equal(control.textContent,'체크인 확인 중');
 assert.equal(control.disabled,true);await control.click();
 release();await flush();
 assert.equal(h.byId('cafeCheckin').textContent,'나 여기 있어');
 assert.equal(h.byId('cafeCheckin').disabled,false);
 h.setHandler(()=>{throw Error('연결이 끊어졌어요.');});
 await h.ui.refresh();
 assert.equal(h.byId('cafeCheckin').textContent,'체크인 상태 미확인');
 assert.equal(h.byId('cafeCheckin').disabled,true);
 const refresh=h.buttons(h.ui.section).find(b=>b.textContent==='새로고침');
 assert.equal(refresh.disabled,false);
 h.setHandler(null);await refresh.click();
 assert.equal(h.byId('cafeCheckin').textContent,'나 여기 있어');
 assert.equal(h.byId('cafeCheckin').disabled,false);
 assert.ok(h.calls.every(call=>call.options.method==='GET'));
 h.ui.hide();
});

test('a verified current check-in can open its café directly from a different café without changing presence',async()=>{
 let name=null;const opens=[],h=setup({cafeName:key=>key===own.cafeId?name:null,onOpenCheckedInCafe:key=>opens.push(key)});
 const other={key:'real-cafe-b',name:'다른 카페'};
 h.ui.showCafe(other);await flush();
 assert.equal(h.byId('openCurrentCheckedInCafe'),null,'a generic location is not actionable');
 const count=h.calls.length;
 name='확인한 내 카페';h.ui.updatePublicCafeNames();
 const open=h.byId('openCurrentCheckedInCafe');assert.ok(open);
 assert.match(open.getAttribute('aria-label'),/확인한 내 카페/);
 open.click();assert.deepEqual(opens,[own.cafeId]);assert.equal(h.calls.length,count);
 assert.equal(h.client.ownCheckin.id,own.id);
 open.focus();h.setNow(own.expiresAt+1);open.click();
 assert.deepEqual(opens,[own.cafeId]);assert.equal(open.isConnected,false);
 assert.equal(h.document.activeElement,h.byId('cafePresenceTitle'));
 h.setNow(NOW);h.ui.showCafe(other,{showInboxShortcut:false});await flush();
 assert.equal(h.client.ownCheckin.id,own.id);
 assert.equal(h.byId('openCurrentCheckedInCafe'),null,'preserve the current proposal return link');
 h.ui.hide();
});

test('a verified empty proposal inbox presents one state and preserves the direct next action',async()=>{
 const h=setup({ownCheckin:null,checkins:[],browseCafes:true});
 let receive=[],release;
 const delayed=new Promise(resolve=>{release=resolve;});
 h.setHandler(async(path,opts)=>{
  assert.equal(opts.method,'GET');await delayed;
  if(path==='/proposals')return {ok:true,status:200,json:async()=>({viewerBinding:'private-a',serverTime:NOW,received:receive,sent:[]})};
 });
 const settled=h.ui.showInbox();
 const empty=h.byId('proposalInboxEmpty'),lists=h.byId('proposalInboxLists'),browse=h.byId('browseProposalCafes');
 assert.ok(empty&&lists);assert.equal(empty.hidden,true);assert.equal(lists.hidden,true);
 release();await settled;
 assert.equal(empty.hidden,false);assert.equal(lists.hidden,true);
 assert.equal(empty.textContent,'받거나 보낸 제안이 없어요.');
 assert.equal(browse.hidden,false);assert.equal(browse.disabled,false);
 browse.focus();await h.ui.refresh();assert.equal(h.document.activeElement,browse);
 receive=[{...proposal,direction:'received'}];await h.ui.refresh();
 assert.equal(empty.hidden,true);assert.equal(lists.hidden,false);
 assert.equal(h.byId('receivedProposals').children[0].dataset.proposalId,proposal.id);
 h.emit('pangyo-auth-required');
 assert.equal(empty.hidden,true);assert.equal(lists.hidden,true);
 assert.equal(h.byId('receivedProposals').children.length,0);
 h.ui.hide();
});
