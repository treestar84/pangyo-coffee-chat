/** Ephemeral UI state for server-confirmed regional messages. No transport or persistence. */
export const SPEECH_LIFETIME_MS = 7000;
export class ConfirmedSpeechBubbles {
 constructor({now=()=>performance.now(),lifetime=SPEECH_LIFETIME_MS}={}){this.now=now;this.lifetime=lifetime;this.reset();}
 reset(){this.scope=null;this.zone=null;this.initialized=false;this.serverTime=0;this.seen=new Map();this.active=new Map();}
 clear(){this.active.clear();}
 update({scope,zone,participants=[],self=null,messages=[],serverTime}){
  if(scope!==this.scope){this.reset();this.scope=scope;}
  if(Number.isFinite(serverTime)){this.serverTime=Math.max(this.serverTime,serverTime);serverTime=this.serverTime;}
  const baseline=!this.initialized||zone!==this.zone;
  if(baseline)this.clear();
  this.zone=zone;
  const visible=new Set([...participants,...(self?[self]:[])].filter(p=>(p.pose?.zoneId||'plaza')===zone).map(p=>p.id));
  const present=new Set(messages.map(m=>m.id));
  for(const [presenceId,bubble] of this.active)if(!visible.has(presenceId)||!present.has(bubble.id))this.active.delete(presenceId);
  for(const message of messages){
   const known=this.seen.has(message.id);this.seen.set(message.id,Math.min(message.createdAt+this.lifetime,message.expiresAt));
   if(baseline||known||!visible.has(message.presenceId)||typeof message.text!=='string'||message.text.length>560||!message.text.trim())continue;
   if(!Number.isFinite(serverTime)||!Number.isFinite(message.createdAt)||!Number.isFinite(message.expiresAt)||message.createdAt>serverTime||message.expiresAt<=serverTime)continue;
   const remaining=Math.min(this.lifetime-(serverTime-message.createdAt),message.expiresAt-serverTime);
   if(remaining<=0)continue;
   const previous=this.active.get(message.presenceId);
   if(previous&&previous.createdAt>message.createdAt)continue;
   this.active.set(message.presenceId,{presenceId:message.presenceId,id:message.id,text:message.text,createdAt:message.createdAt,expiresAt:this.now()+remaining});
  }
  // Freshness itself prevents replay after seven seconds; retain IDs only for that window.
  for(const [id,expiry] of this.seen)if(Number.isFinite(expiry)&&expiry<=serverTime)this.seen.delete(id);
  this.initialized=true;
  return this.current();
 }
 current(){const now=this.now();for(const [id,bubble] of this.active)if(bubble.expiresAt<=now)this.active.delete(id);return [...this.active.values()].map(({presenceId,id,text,expiresAt})=>({presenceId,id,text,expiresAt}));}
}
export function shouldSendOnEnter(event,composing=false){return event.key==='Enter'&&!event.defaultPrevented&&!event.shiftKey&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.repeat&&!event.isComposing&&!composing&&event.keyCode!==229;}
export function shouldFocusComposer(event,{body,canvas,mount,dialogOpen=false}={}){return event.key==='Enter'&&!event.shiftKey&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.repeat&&!event.isComposing&&event.keyCode!==229&&!dialogOpen&&[body,canvas,mount].filter(Boolean).includes(event.target);}
