import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
function setup({priorUncertain=true,state='expired',uncertain=false,pending=false}={}){
 const feedback={textContent:'',replaceChildren(){this.textContent='';},append(){this.retry=true;}},input={value:'안녕하세요'},draftUncertain=new Set(priorUncertain?['pangyo-east']:[]);
 let sends=0;
 const network={state:'live',pendingMessage:priorUncertain?{text:input.value}:null,async send(){sends++;this.state=state;this.pendingMessage=pending?{text:input.value}:null;if(state==='guest'){input.value='';draftUncertain.clear();}throw Object.assign(new Error('입장이 만료됐어요.'),{uncertain});}};
 const c={network,sendBusy:false,composing:false,selectionGeneration:1,selectedRegion:{id:'pangyo-east'},draftUncertain,document:{activeElement:null,createElement:()=>({})},$:s=>s==='#chatInput'?input:s==='#chatFeedback'?feedback:{},updateComposer(){},rememberDraft(){},resizeComposer(){}};
 vm.createContext(c);vm.runInContext(source.slice(source.indexOf('async function sendChat('),source.indexOf("$('#chatForm').addEventListener")),c);
 return {c,input,feedback,draftUncertain,get sends(){return sends;}};
}
test('expired receipt retry retains uncertainty warning and never automatically resends',async()=>{const t=setup();await t.c.sendChat();assert.match(t.feedback.textContent,/만료/);assert.match(t.feedback.textContent,/불확실/);assert.match(t.feedback.textContent,/대화 내역/);assert.equal(t.feedback.retry,undefined);assert.equal(t.input.value,'안녕하세요');assert.equal(t.sends,1);assert.ok(t.draftUncertain.has('pangyo-east'));});
test('definitive first-send rejection does not invent an uncertain prior delivery',async()=>{const t=setup({priorUncertain:false});await t.c.sendChat();assert.equal(t.feedback.textContent,'입장이 만료됐어요.');assert.equal(t.sends,1);});
test('auth loss still clears private drafts rather than restoring expired retry text',async()=>{const t=setup({state:'guest'});await t.c.sendChat();assert.match(t.feedback.textContent,/로그인이 해제/);assert.doesNotMatch(t.feedback.textContent,/불확실/);assert.equal(t.input.value,'');assert.equal(t.draftUncertain.size,0);});
test('recoverable uncertain response keeps the same-request result-check button',async()=>{const t=setup({state:'reconnecting',uncertain:true,pending:true});await t.c.sendChat();assert.match(t.feedback.textContent,/같은 요청/);assert.equal(t.feedback.retry,true);assert.equal(t.sends,1);});
