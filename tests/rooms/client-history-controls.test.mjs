import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
function setup(){
 const nodes=new Map(),document={activeElement:null,body:{classList:{toggle(){}}}};
 const $=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:false,children:[],scrollTop:0,scrollHeight:8000,clientHeight:300,attributes:{},listeners:{},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,fn){this.listeners[k]=fn},focus(){document.activeElement=this;}});return nodes.get(id)};
 const context={$,document,chatOpen:false,followingLatest:false,historyTop:450,historyAnchor:{id:'kept',offset:-50},unread:4,mobileLayout:{matches:false},setGestureTray(){},setMobileComposer(){},scene:null};
 $('#chatMessages').children=[{dataset:{messageId:'kept'},offsetTop:300,offsetHeight:100}];
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function rememberHistoryPosition('),source.indexOf("$('#composerJoin').onclick")),context);
 return{context,$,document};
}
test('reopening restores retained anchor instead of forcing newest and keeps unread',()=>{const {context,$}=setup();context.toggleChat(true);assert.equal($('#chatMessages').scrollTop,350);assert.equal(context.unread,4);assert.equal($('#chatLatest').hidden,false);assert.equal($('#chatMessages').attributes['aria-live'],'off');});
test('explicit latest clears unread, restores following and moves focus to log',()=>{const {context,$,document}=setup();context.chatOpen=true;$('#chatLatest').onclick();assert.equal(context.followingLatest,true);assert.equal(context.unread,0);assert.equal($('#chatMessages').scrollTop,8000);assert.equal(document.activeElement,$('#chatMessages'));assert.equal($('#chatMessages').attributes['aria-live'],'polite');});
test('manual scroll only clears unread at latest and hidden log cannot alter reading state',()=>{const {context,$}=setup();const list=$('#chatMessages');context.chatOpen=true;list.scrollTop=500;list.listeners.scroll();assert.equal(context.followingLatest,false);assert.equal(context.unread,4);list.scrollTop=7700;list.listeners.scroll();assert.equal(context.followingLatest,true);assert.equal(context.unread,0);context.chatOpen=false;list.scrollTop=0;list.listeners.scroll();assert.equal(context.followingLatest,true);});
test('close returns focus to the single visible history button above composer',()=>{const {context,$,document}=setup();context.chatOpen=true;context.toggleChat(false);assert.equal(document.activeElement,$('#chatToggle'));assert.equal($('#chatPanel').hidden,true);const dock=html.slice(html.indexOf('<section id="chatDock"'),html.indexOf('</section>',html.indexOf('<section id="chatDock"')));assert.ok(dock.indexOf('id="chatToggle"')<dock.indexOf('id="chatForm"'));assert.match(dock,/id="mobileHistoryToggle" hidden/);assert.equal((html.match(/id="chatToggle"/g)||[]).length,1);});
