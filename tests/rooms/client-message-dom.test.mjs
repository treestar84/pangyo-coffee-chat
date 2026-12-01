import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Runs the actual keyed renderer with a small deterministic DOM model.
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const renderer=source.slice(source.indexOf('function createMessageRow('),source.indexOf('function toggleChat('));
function setup(){
 const document={activeElement:null};let inserts=0,removes=0;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.parentElement=null;this.className='';this.dataset={};this.listeners={};this.textContent='';this._scrollTop=0;}
  get isConnected(){return this===list||!!this.parentElement?.isConnected;}
  get nextElementSibling(){if(!this.parentElement)return null;return this.parentElement.children[this.parentElement.children.indexOf(this)+1]||null;}
  get firstElementChild(){return this.children[0]||null;}
  get offsetTop(){return this.parentElement===list?list.children.indexOf(this)*100:0;}
  get offsetHeight(){return 100;}
  get clientHeight(){return 200;}
  get scrollHeight(){return this.children.length*100;}
  get scrollTop(){return this._scrollTop;}
  set scrollTop(n){this._scrollTop=Math.max(0,Math.min(n,this.scrollHeight-this.clientHeight));}
  append(...nodes){for(const node of nodes)this.insertBefore(node,null);}
  insertBefore(node,before){if(node.parentElement)node.remove();node.parentElement=this;const index=before?this.children.indexOf(before):this.children.length;this.children.splice(index,0,node);if(this===list)inserts++;}
  remove(){if(!this.parentElement)return;if(this.parentElement===list)removes++;this.parentElement.children.splice(this.parentElement.children.indexOf(this),1);this.parentElement=null;}
  replaceChildren(...nodes){for(const child of [...this.children])child.remove();this.append(...nodes);}
  querySelector(selector){const name=selector.slice(1);for(const child of this.children){if(child.className.split(' ').includes(name))return child;const nested=child.querySelector(selector);if(nested)return nested;}return null;}
  closest(selector){if(selector==='[data-message-id]'&&this.dataset.messageId)return this;return this.parentElement?.closest(selector)||null;}
  addEventListener(type,handler){this.listeners[type]=handler;}
  focus(){document.activeElement=this;}
 }
 const list=new Element('div');document.createElement=tag=>new Element(tag);
 const context={document,$:selector=>selector==='#chatMessages'?list:null,snapshot:{participants:[]},avatarMini:()=>new Element('span'),icon:()=>new Element('svg'),openModeration:()=>{},network:{sessionId:'s'},firstSnapshot:false,chatOpen:true,followingLatest:false,historyTop:0,historyAnchor:null};vm.createContext(context);vm.runInContext(renderer,context);
 return{context,list,document,render:context.renderMessages,counts:()=>({inserts,removes}),reset:()=>{inserts=0;removes=0;}};
}
const message=n=>({id:'m'+n,presenceId:'p',label:'테스트',text:'메시지 '+n,createdAt:1700000000000+n,own:false});
test('incoming chat keeps existing keyed nodes, action focus and non-bottom scroll',()=>{
 const {list,document,render,counts,reset}=setup();const messages=Array.from({length:10},(_,i)=>message(i));render(messages);list.scrollTop=250;const row=list.children[3],button=row.querySelector('.message-actions');button.focus();reset();render([...messages,message(10)]);assert.equal(list.children[3],row);assert.equal(document.activeElement,button);assert.equal(list.scrollTop,250);assert.deepEqual(counts(),{inserts:1,removes:0});
});
test('removing focused message falls back to log and clears removed message data',()=>{
 const {list,document,render}=setup();render([message(1),message(2)]);const removed=list.children[0];removed.querySelector('.message-actions').focus();render([message(2)]);assert.equal(document.activeElement,list);assert.equal(removed.roomMessage,null);assert.equal(list.children[0].dataset.messageId,'m2');
});
test('unchanged rows do not generate DOM additions or removals',()=>{
 const {render,counts,reset}=setup();const messages=[message(1),message(2)];render(messages);reset();render(messages);assert.deepEqual(counts(),{inserts:0,removes:0});
});

test('capped feed eviction keeps the visible keyed anchor and focused moderation action',()=>{
 const {list,document,render}=setup();const messages=Array.from({length:80},(_,i)=>message(i));render(messages);list.scrollTop=2450;const row=list.children[25],button=row.querySelector('.message-actions');button.focus();render([...messages.slice(1),message(80)]);assert.equal(list.scrollTop,2350);assert.equal(list.children[24],row);assert.equal(document.activeElement,button);
});
test('closed history preserves reading anchor across incoming messages',()=>{
 const {context,list,render}=setup();const messages=Array.from({length:80},(_,i)=>message(i));render(messages);list.scrollTop=2450;context.rememberHistoryPosition();context.chatOpen=false;render([...messages.slice(1),message(80)]);assert.equal(context.historyAnchor.id,'m24');assert.equal(context.historyAnchor.offset,-50);assert.equal(context.historyTop,2450);
});
test('following latest scrolls on new arrivals but manual history reading does not',()=>{
 const {context,list,render}=setup();context.followingLatest=true;const messages=Array.from({length:80},(_,i)=>message(i));render(messages);assert.equal(list.scrollTop,7800);context.followingLatest=false;list.scrollTop=7750;render([...messages,message(80)]);assert.equal(list.scrollTop,7750);
});
