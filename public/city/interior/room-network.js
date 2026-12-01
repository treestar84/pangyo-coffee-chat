import { regionForCafe } from './regions.js';
const sameAvatar=(a,b)=>Object.keys(a||{}).length===Object.keys(b||{}).length&&Object.entries(a||{}).every(([key,value])=>b?.[key]===value);
/** Same-origin channel transport. A generation guards every async response. */
export class RoomError extends Error { constructor(message,status=0,code='network_error',uncertain=false){super(message);this.status=status;this.code=code;this.uncertain=uncertain;} }
export class RoomConnection {
 constructor({fetcher=globalThis.fetch.bind(globalThis),onState=()=>{},onSnapshot=()=>{},onClear=()=>{},onError=()=>{},now=()=>Date.now(),uuid=()=>crypto.randomUUID()}={}){Object.assign(this,{fetcher,onState,onSnapshot,onClear,onError,now,uuid});this.generation=0;this.cafeId=null;this.sessionId=null;this.joinRequest=null;this.pendingMessage=null;this.controllers=new Set();this.seq=0;this.pose={x:0,z:6.8,rotation:0,action:'idle'};this.avatar={color:'mint',hair:'short',accessory:'none'};this.nickname=undefined;this.paused=false;this.joining=false;this.polling=false;this.sending=false;this.moving=false;this.dirty=false;this.lastPresence=0;this.state='preview';this.readGeneration=0;this.mutations=0;this.joinFlight=null;this.outstandingJoin=null;this.lostMessageOutcome=false;this.lastServerTime=0;this.lastReceivedAt=0;this.selfExpiresAt=0;this.acceptedSeq=-1;this.acceptedPose=null;this.acceptedAvatar=null;this.acceptedNickname=null;this.transitioning=false;this.pendingTransition=null;this.zoneRevision=0;this.legacyEraseEpoch=0;this.legacyErasing=false;this.legacyController=null;}
 stateTo(state){this.state=state;this.onState(state);}
 context(){return {generation:this.generation,cafeId:this.cafeId,sessionId:this.sessionId};}
 current(c){return c.generation===this.generation&&c.cafeId===this.cafeId&&c.sessionId===this.sessionId;}
 invalidate(){this.generation++;this.cancelLegacyErase();clearTimeout(this.pollTimer);clearTimeout(this.moveTimer);clearInterval(this.heartbeat);for(const c of this.controllers)c.abort();this.controllers.clear();this.polling=false;this.moving=false;this.sending=false;this.joining=false;this.mutations=0;this.transitioning=false;this.pendingTransition=null;this.zoneRevision++;}
 async request(c,path='',method='GET',body,untracked=false,externalSignal){const controller=new AbortController(),abort=()=>controller.abort();if(externalSignal){externalSignal.addEventListener('abort',abort,{once:true});if(externalSignal.aborted)controller.abort();}if(!untracked)this.controllers.add(controller);const timeout=setTimeout(()=>controller.abort(),10000);let response;try{response=await this.fetcher('/api/rooms/'+encodeURIComponent(c.cafeId)+path,{method,credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:controller.signal,keepalive:untracked});let data;try{data=await response.json();}catch{throw new RoomError('응답을 확인하지 못했어요.',response.status,'invalid_response',method!=='GET');}if(!response.ok)throw new RoomError(data.error||'요청을 완료하지 못했어요.',response.status,data.code,method!=='GET'&&response.status>=500);return data;}catch(e){if(e instanceof RoomError)throw e;throw new RoomError('연결이 잠시 끊겼어요. 다시 연결해 주세요.',0,'network_error',method!=='GET');}finally{clearTimeout(timeout);externalSignal?.removeEventListener('abort',abort);this.controllers.delete(controller);}}
 async select(cafeId){this.leave(false);this.cafeId=cafeId;this.selfExpiresAt=0;this.acceptedSeq=-1;this.acceptedPose=null;this.acceptedAvatar=null;this.acceptedNickname=null;this.lastServerTime=0;this.lastReceivedAt=0;this.pose={zoneId:'plaza',zoneEpoch:0,x:0,z:17,rotation:0,action:'idle'};this.paused=false;this.joinRequest=null;this.pendingMessage=null;this.onClear();this.stateTo('checking');const c=this.context();try{const data=await this.request(c);if(!this.current(c))return null;this.stateTo('ready');return data;}catch(e){if(!this.current(c))return null;this.stateTo(e.status===401||e.status===403?'guest':'error');if(e.status!==401&&e.status!==403)this.onError(e);return null;}}
 async join(avatar,nickname){if(!this.cafeId||this.joining||this.sessionId||this.paused)return null;this.joining=true;this.avatar={...avatar};this.nickname=nickname;this.joinRequest??={requestId:this.uuid(),share:true,scope:'regional-v1',avatar:{...avatar},...(nickname!==undefined?{nickname}:{})};const c=this.context();let ownAttempt=null;this.stateTo('connecting');try{if(this.outstandingJoin?.body.requestId!==this.joinRequest.requestId||this.outstandingJoin?.cafeId!==c.cafeId)await this.settleOutstanding();if(!this.current(c))return null;const original={cafeId:c.cafeId,body:{...this.joinRequest}};ownAttempt=original;this.outstandingJoin=original;this.joinFlight=this.request(c,'/join','POST',original.body,true);const data=await this.joinFlight;if(this.outstandingJoin===ownAttempt){this.joinFlight=null;this.outstandingJoin=null;}if(!this.current(c)){if(data.sessionId)this.cleanup(c.cafeId,data.sessionId);return null;}if(!data.sessionId||!data.self||data.cafeId!==this.cafeId)throw new RoomError('입장 결과를 확인하지 못했어요.',0,'invalid_response',true);this.sessionId=data.sessionId;this.selfExpiresAt=0;this.acceptedSeq=-1;this.acceptedPose=null;this.acceptedAvatar=null;this.acceptedNickname=null;this.seq=data.self.seq||0;this.pose={...data.self.pose};this.joinRequest=null;this.lastPresence=this.now();this.dirty=this.dirty||!sameAvatar(this.avatar,data.self.avatar)||(this.nickname!==undefined&&this.nickname!==data.self.label);this.apply(data);this.schedule();if(this.dirty)this.update();this.heartbeat=setInterval(()=>this.flushPresence(true),15000);return data;}catch(e){if(ownAttempt&&this.outstandingJoin===ownAttempt){this.joinFlight=null;if(!e.uncertain)this.outstandingJoin=null;}if(!this.current(c))return null;if(!e.uncertain)this.joinRequest=null;this.handleError(e);throw e;}finally{if(c.generation===this.generation)this.joining=false;}}
 async settleOutstanding(){if(this.joinFlight){try{await this.joinFlight;}catch{}}const old=this.outstandingJoin;if(!old)return;try{const result=await this.request({cafeId:old.cafeId},'/join','POST',old.body,true);if(result.sessionId)await this.request({cafeId:old.cafeId},'/leave','POST',{sessionId:result.sessionId},true);if(this.outstandingJoin===old)this.outstandingJoin=null;}catch(e){if(e.code==='session_expired'){if(this.outstandingJoin===old)this.outstandingJoin=null;return;}throw new RoomError('이전 입장 결과를 먼저 확인해야 해요. 연결 후 같은 요청으로 다시 확인해 주세요.',e.status,e.code,true);}}
 apply(data){
  if(data.cafeId!==this.cafeId||data.sessionId!==this.sessionId)return;
  this.updateClock(data.serverTime);this.selfExpiresAt=Math.max(this.selfExpiresAt,data.self?.expiresAt||0);
  if((data.self?.seq||0)>=this.acceptedSeq){
   this.acceptedSeq=data.self?.seq||0;this.seq=Math.max(this.seq,this.acceptedSeq);
   this.acceptedPose={...data.self.pose};this.acceptedAvatar={...data.self.avatar};
   if(typeof data.self.label==='string')this.acceptedNickname=data.self.label;
   if(data.self.pose?.zoneId&&(data.self.pose.zoneId!==this.pose.zoneId||data.self.pose.zoneEpoch!==this.pose.zoneEpoch))this.pose={...data.self.pose};
  }
  if(this.pendingTransition&&this.acceptedPose?.zoneId===this.pendingTransition.zoneId&&this.acceptedPose.zoneEpoch>this.pendingTransition.zoneEpoch){this.pendingTransition=null;if(this.dirty&&!this.transitioning)this.update();}
  const self={...data.self,pose:this.acceptedPose,avatar:this.acceptedAvatar,...(this.acceptedNickname!==null?{label:this.acceptedNickname}:{}),seq:this.acceptedSeq,expiresAt:this.selfExpiresAt};
  data={...data,self,participants:data.participants.map(p=>p.own?self:p)};this.stateTo('live');this.onSnapshot(data);
 }
 schedule(delay=2000){clearTimeout(this.pollTimer);if(this.sessionId&&!this.paused)this.pollTimer=setTimeout(()=>this.poll(),delay);}
 async poll(){if(!this.sessionId||this.paused||this.polling)return;if(this.mutations){this.schedule(2000);return;}this.polling=true;const c=this.context(),readGeneration=this.readGeneration;try{const data=await this.request(c,'?sessionId='+encodeURIComponent(c.sessionId));if(this.current(c)&&readGeneration===this.readGeneration){this.apply(data);this.schedule(Math.max(2000,data.pollAfterMs||2000));}}catch(e){if(this.current(c)&&readGeneration===this.readGeneration){this.handleError(e);this.schedule(5000);}}finally{if(this.current(c)){this.polling=false;if(readGeneration!==this.readGeneration)this.schedule(0);}}}
 update(pose,avatar,nickname){
  // Desired profile is independent of acknowledged state, including during a pending join/transition.
  if(avatar)this.avatar={...avatar};if(nickname!==undefined)this.nickname=nickname;
  if(this.transitioning||this.pendingTransition){if(avatar||nickname!==undefined)this.dirty=true;return;}
  if(pose)this.pose={...pose,rotation:Math.atan2(Math.sin(pose.rotation||0),Math.cos(pose.rotation||0))};
  this.dirty=true;
  if(this.sessionId&&!this.paused){clearTimeout(this.moveTimer);this.moveTimer=setTimeout(()=>this.flushPresence(),Math.max(0,850-(this.now()-this.lastPresence)));}
 }
 async flushPresence(force=false){
  if(!this.sessionId||this.paused||this.moving||this.transitioning||this.pendingTransition||(!this.dirty&&!force))return;
  this.moving=true;this.dirty=false;
  const c=this.context(),zoneRevision=this.zoneRevision;
  const body={sessionId:c.sessionId,seq:++this.seq,pose:{...this.pose},avatar:{...this.avatar},...(this.nickname!==undefined?{nickname:this.nickname}:{})};
  this.lastPresence=this.now();
  try{
   const data=await this.request(c,'/presence','POST',body);
   if(this.current(c)&&zoneRevision===this.zoneRevision){
    this.selfExpiresAt=Math.max(this.selfExpiresAt,data.expiresAt||0);this.updateClock(data.serverTime);
    if(data.seq>=this.acceptedSeq){
     // New servers return the stored profile, not an echo of a possibly stale submitted body.
     // An old server's duplicate ACK cannot safely identify which profile it accepted; poll instead.
     if((data.pose&&data.avatar)||(data.seq===body.seq&&data.duplicate!==true)){
      this.acceptedSeq=data.seq;this.seq=Math.max(this.seq,data.seq);
      this.acceptedPose={...(data.pose||body.pose)};this.acceptedAvatar={...(data.avatar||body.avatar)};
      if(typeof data.label==='string')this.acceptedNickname=data.label;
     }else this.schedule(0);
    }
   }
  }catch(e){
   if(this.current(c)&&zoneRevision===this.zoneRevision){
    if(e.code==='zone_changed'){this.dirty=false;this.schedule(0);}else if(e.status===429)this.dirty=true;else this.handleError(e);
   }
  }finally{if(this.current(c)){this.moving=false;if(this.dirty)this.update();}}
 }
 async transition(zoneId){
  if(!this.sessionId||this.paused)throw new RoomError('광장에 연결한 뒤 이동할 수 있어요.');
  if(this.transitioning)return null;
  if(this.pendingTransition&&this.pendingTransition.zoneId!==zoneId)throw new RoomError('앞선 이동 결과를 먼저 확인해 주세요.',0,'pending_transition');
  if(!this.pendingTransition&&this.pose.zoneId===zoneId)return null;
  const c=this.context();this.pendingTransition??={sessionId:c.sessionId,seq:++this.seq,zoneEpoch:this.pose.zoneEpoch||0,zoneId};
  const body={...this.pendingTransition};this.transitioning=true;this.zoneRevision++;this.readGeneration++;this.mutations++;this.dirty=!sameAvatar(this.avatar,this.acceptedAvatar)||(this.nickname!==undefined&&this.nickname!==this.acceptedNickname);clearTimeout(this.moveTimer);
  try{let data;for(let attempt=0;attempt<2;attempt++){try{data=await this.request(c,'/transition','POST',body);break;}catch(e){if(e.status!==429||attempt===1)throw e;await new Promise(resolve=>setTimeout(resolve,1000));if(!this.current(c))return null;}}if(!this.current(c))return null;
   this.pendingTransition=null;this.pose={...data.self.pose};this.seq=Math.max(this.seq,data.self.seq||0);this.apply(data);return data;
  }catch(e){if(!this.current(c))return null;if(!e.uncertain)this.pendingTransition=null;this.handleError(e);if(e.code==='zone_changed')this.schedule(0);throw e;
  }finally{if(this.current(c)){this.transitioning=false;this.mutations=Math.max(0,this.mutations-1);this.readGeneration++;this.schedule(0);if(this.dirty)this.update();}}
 }
 async send(text){if(!this.sessionId||this.paused||this.sending)throw new RoomError('연결된 광장에서 메시지를 보낼 수 있어요.');if(this.pendingMessage&&this.pendingMessage.text!==text)throw new RoomError('앞선 전송 결과를 먼저 확인해 주세요.',0,'pending_message');this.pendingMessage??={sessionId:this.sessionId,requestId:this.uuid(),text};this.sending=true;const c=this.context(),body={...this.pendingMessage};try{const data=await this.request(c,'/messages','POST',body);if(!this.current(c))return null;this.pendingMessage=null;this.schedule(0);return data;}catch(e){if(!this.current(c))return null;if(!e.uncertain)this.pendingMessage=null;this.handleError(e);throw e;}finally{if(this.current(c))this.sending=false;}}
 async eraseOwn(){if(this.sessionId)return this.moderate('/messages','DELETE');if(!this.cafeId||this.paused)throw new RoomError('광장을 선택하고 연결 상태를 확인해 주세요.');const c=this.context();try{const result=await this.request(c,'/messages','DELETE',{});return this.current(c)?result:null;}catch(e){if(!this.current(c))return null;this.handleError(e);throw e;}}
 cancelLegacyErase(){if(!this.legacyController)return false;this.legacyEraseEpoch++;this.legacyController.abort();this.legacyController=null;this.legacyErasing=false;return true;}
 async eraseLegacyOwn(cafeId){
  if(!regionForCafe(cafeId))throw new RoomError('이전 카페 목록에서 삭제할 카페를 선택해 주세요.',400,'invalid_legacy_cafe');
  if(this.paused||this.legacyErasing)throw new RoomError('앞선 요청과 연결 상태를 먼저 확인해 주세요.',0,'legacy_delete_unavailable');
  const context=this.context(),epoch=++this.legacyEraseEpoch,controller=new AbortController();this.legacyController=controller;this.legacyErasing=true;
  try{const result=await this.request({cafeId},'/messages','DELETE',{},false,controller.signal);return this.current(context)&&epoch===this.legacyEraseEpoch?result:null;}
  catch(error){if(!this.current(context)||epoch!==this.legacyEraseEpoch)return null;if(error.status===401||error.status===403)this.handleError(error);throw error;}
  finally{if(epoch===this.legacyEraseEpoch){this.legacyController=null;this.legacyErasing=false;}}
 }
 async moderate(path,method,extra={}){if(!this.sessionId||this.paused)throw new RoomError('연결된 광장에서 관리할 수 있어요.');const c=this.context();this.readGeneration++;this.mutations++;try{const result=await this.request(c,path,method,{sessionId:c.sessionId,...extra});if(!this.current(c))return null;this.schedule(0);return result;}catch(e){if(!this.current(c))return null;this.handleError(e);throw e;}finally{if(this.current(c)){this.mutations=Math.max(0,this.mutations-1);this.readGeneration++;this.schedule(0);}}}
 updateClock(serverTime){if(!Number.isFinite(serverTime))return;this.lastServerTime=this.lastServerTime?Math.max(this.serverNow(),serverTime):serverTime;this.lastReceivedAt=this.now();}
 serverNow(){return this.lastServerTime?this.lastServerTime+(this.now()-this.lastReceivedAt):this.now();}
 checkLease(){if(this.sessionId&&this.selfExpiresAt&&this.serverNow()>=this.selfExpiresAt)this.handleError(new RoomError('입장이 만료됐어요. 다시 참여해 주세요.',409,'session_expired'));}
 handleError(e){if(e.status===401||e.status===403||e.code==='session_expired'){this.invalidate();this.sessionId=null;if(this.pendingMessage)this.lostMessageOutcome=true;this.pendingMessage=null;this.joinRequest=null;this.onClear();this.stateTo(e.code==='session_expired'?'expired':'guest');}else if(e.status===0||e.status>=500)this.stateTo(this.sessionId?'reconnecting':'error');else if(!this.sessionId)this.stateTo('ready');this.onError(e);}
 suspend(reason='paused'){if(this.paused)return;this.resumeState=['guest','expired','error','ready'].includes(this.state)?this.state:'preview';this.paused=true;const pendingTransition=this.pendingTransition;this.invalidate();if(this.sessionId)this.pendingTransition=pendingTransition;this.onClear();this.stateTo(reason);}
 resume(){if(!this.paused)return;this.paused=false;if(this.sessionId){this.stateTo('reconnecting');this.poll();this.heartbeat=setInterval(()=>this.flushPresence(true),15000);}else this.stateTo(['guest','expired','error','ready'].includes(this.state)?this.state:(this.resumeState||'preview'));}
 cleanup(cafeId,sessionId){if(!cafeId||!sessionId)return;this.request({cafeId},'/leave','POST',{sessionId},true).catch(()=>{});}
 leave(notify=true){this.resumeState='preview';const cafeId=this.cafeId,sessionId=this.sessionId;this.invalidate();this.sessionId=null;this.joinRequest=null;if(this.pendingMessage)this.lostMessageOutcome=true;this.pendingMessage=null;this.seq=0;this.cleanup(cafeId,sessionId);if(notify){this.onClear();this.stateTo('preview');}}
}
