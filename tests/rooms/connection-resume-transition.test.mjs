import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const src=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
function setup(){const calls=[],flags=new Set();let dialog=null;const c={document:{hidden:false,body:{classList:{contains:k=>flags.has(k)}}},navigator:{onLine:true},network:{sessionId:'s',state:'live',pendingTransition:null,resume(){calls.push('network')}},scene:{resume(){calls.push('scene')}},$:()=>dialog,selectedRegion:{id:'east'},zoneBusy:false,autoJoin:{observe(){calls.push('observe')}}};vm.createContext(c);vm.runInContext(src.slice(src.indexOf('function resumeConnection(){'),src.indexOf("document.addEventListener('visibilitychange'")),c);return {c,calls,flags,setDialog:v=>dialog=v};}
test('returning online or to a tab retains movement pause during unresolved or in-flight zone changes',()=>{
 for(const busy of ['pending','flight']){const t=setup();if(busy==='pending')t.c.network.pendingTransition={zoneId:'study'};else t.c.zoneBusy=true;t.c.resumeConnection();assert.deepEqual(t.calls,['network','observe']);assert.equal(t.c.network.sessionId,'s');}
});
test('settled transition resumes normally without issuing another move or entry',()=>{
 const t=setup();t.c.network.pendingTransition={zoneId:'study'};t.c.resumeConnection();t.c.network.pendingTransition=null;t.calls.length=0;t.c.resumeConnection();assert.deepEqual(t.calls,['network','scene','observe']);
});
test('background, offline and open UI retain their existing pause guards',()=>{
 for(const flag of ['hidden','offline','dialog','room-phone-open','memo-opening']){const t=setup();if(flag==='hidden')t.c.document.hidden=true;else if(flag==='offline')t.c.navigator.onLine=false;else if(flag==='dialog')t.setDialog({});else t.flags.add(flag);t.c.resumeConnection();assert.ok(!t.calls.includes('scene'),flag);if(['hidden','offline'].includes(flag))assert.deepEqual(t.calls,[]);}
});
