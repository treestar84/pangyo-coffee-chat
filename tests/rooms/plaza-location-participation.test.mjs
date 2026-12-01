import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
function setup({deferred=false}={}){
 const calls=[],flags=new Set(),listeners={},button={focus(){calls.push('focus')}},dialogs=[];
 const memo={isOpen:false,configure(x){calls.push(['configure',x])},open(){this.isOpen=true;calls.push('open')},close(){this.isOpen=false}};
 let release;const module=deferred?new Promise(r=>release=()=>r({community:memo})):Promise.resolve({community:memo});
 const context={community:null,communityLoad:null,memoOpening:false,memoOpenEpoch:0,entrySurfaceRevision:0,document:{hidden:false,body:{classList:{contains:k=>flags.has(k),add:k=>flags.add(k),remove:k=>flags.delete(k)}}},navigator:{onLine:true},window:{addEventListener:(n,fn)=>listeners[n]=fn},network:{state:'ready',pendingTransition:false,handleError(){this.state='guest';calls.push('auth');listeners['pangyo-auth-required']()}},authKnown:true,autoJoin:{pause:()=>calls.push('pauseJoin'),observe:()=>calls.push('observe')},scene:{cancelMovement:()=>calls.push('cancel'),pause:()=>calls.push('pauseScene'),resume:()=>calls.push('resume')},stopMobileMovement:()=>calls.push('stopStick'),stopFallbackEmote:()=>calls.push('stopEmote'),setMobileTools:()=>{},setGestureTray:()=>{},zoneBusy:false,$:q=>q==='#roomMemoButton'?button:q==='dialog[open]'?(memo.isOpen||dialogs.length?{}:null):null,$$:()=>dialogs,canonicalPath:()=>'/city/interior/?region=pangyo-west',toast:()=>calls.push('toast'),loadModule:()=>module};
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf('// One shared note composer')).replace("import('../community.js')",'loadModule()'),context);
 return {context,calls,flags,listeners,memo,release};
}
test('plaza opens one configured shared composer without virtual coordinates or room messages',async()=>{
 const {context,calls,memo}=setup();await context.openLocationMemo();assert.equal(memo.isOpen,true);assert.equal(context.entrySurfaceRevision,1);assert.ok(calls.includes('pauseJoin'));assert.ok(calls.includes('cancel'));assert.ok(calls.includes('stopStick'));assert.ok(!calls.includes('resume'));
 const config=calls.find(x=>Array.isArray(x))[1];assert.equal(config.allowBuilding,false);assert.equal(config.audience,'owner-private');assert.equal(config.returnTo,'/city/interior/?region=pangyo-west');assert.equal(Object.hasOwn(config,'areaId'),false);
 await context.openLocationMemo();assert.equal(calls.filter(x=>Array.isArray(x)).length,3);
});
test('cancelling a lazy import for phone opening cannot open a late memo',async()=>{
 const s=setup({deferred:true});const pending=s.context.openLocationMemo();s.flags.add('room-phone-open');s.listeners['plaza-memo-cancel']();s.release();await pending;assert.equal(s.memo.isOpen,false);assert.ok(!s.calls.includes('resume'));
});
test('memo close resumes only when visible, online, outside other overlays and transitions',()=>{
 for(const block of ['hidden','offline','phone','transition','opening']){const s=setup();if(block==='hidden')s.context.document.hidden=true;if(block==='offline')s.context.navigator.onLine=false;if(block==='phone')s.flags.add('room-phone-open');if(block==='opening')s.flags.add('memo-opening');if(block==='transition')s.context.network.pendingTransition=true;s.listeners['pangyo-community-close']();assert.ok(!s.calls.includes('resume'),block);}
 const s=setup();s.listeners['pangyo-community-close']();assert.deepEqual(s.calls,['resume','observe']);
});
test('shared auth loss invalidates room auth once without loops or sending a message',()=>{
 const s=setup();s.listeners['pangyo-auth-required']();s.listeners['pangyo-auth-required']();assert.equal(s.context.authKnown,false);assert.equal(s.calls.filter(x=>x==='auth').length,1);
});
