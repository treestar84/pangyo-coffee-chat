import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const src=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
function setup(){const calls=[],dialog={open:false,close(){calls.push('close')}};const c={network:{state:'ready',select:async()=>calls.push('select')},selectedRegion:{id:'east'},document:{hidden:false},navigator:{onLine:true},authKnown:true,autoJoin:{request(){calls.push('request')}},renderConnection(){calls.push('render')},showDialog:id=>calls.push(id),$:()=>dialog};vm.createContext(c);vm.runInContext(src.slice(src.indexOf('async function requestParticipation('),src.indexOf("$('#peopleJoin').onclick=")),c);return {c,calls};}
test('unavailable participation does not schedule, select or open a new flow',async()=>{
 for(const state of ['checking','connecting','offline','paused']){const t=setup();t.c.network.state=state;assert.equal(await t.c.requestParticipation(),false);assert.deepEqual(t.calls,[]);}
 for(const flag of ['joining','paused','hidden','offline']){const t=setup();if(flag==='hidden')t.c.document.hidden=true;else if(flag==='offline')t.c.navigator.onLine=false;else t.c.network[flag]=true;assert.equal(await t.c.requestParticipation(),false);assert.deepEqual(t.calls,[]);}
});
test('recovered entry remains deliberate and existing session still opens people',async()=>{
 const t=setup();t.c.network.state='offline';await t.c.requestParticipation();t.c.network.state='ready';assert.deepEqual(t.calls,[]);await t.c.requestParticipation();assert.deepEqual(t.calls,['request','render']);
 const guest=setup();guest.c.network.state='guest';await guest.c.requestParticipation();assert.deepEqual(guest.calls,['joinDialog']);
 const active=setup();active.c.network.state='offline';active.c.network.sessionId='s';await active.c.requestParticipation();assert.deepEqual(active.calls,['peopleDialog']);
});
