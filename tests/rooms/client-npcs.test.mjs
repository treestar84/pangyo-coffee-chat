import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initRoomNpcs} from '../../public/city/interior/room-npcs.js';
function fixture(){
 class Element {
  constructor(){this.hidden=true;this.checked=true;this.value='';this.textContent='';this.children=[];this.listeners={};this.disabled=false;}
  addEventListener(type,fn){this.listeners[type]=fn;}
  append(node){this.children.push(node);if(!this.value)this.value=node.value;}
  replaceChildren(){this.children=[];this.value='';}
  contains(node){return node===this;}
  click(){this.listeners.click?.();}
  close(){this.closed=true;}
 }
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
 const documentListeners={};
 const document={querySelector:()=>null,getElementById:get,createElement:()=>new Element(),addEventListener(type,fn){documentListeners[type]=fn;},activeElement:null};
 const actors=[{id:'local-npc:one',name:'직원',line:'천천히 쉬어 가세요.'}];
 const calls=[];let focused=0,ui;
 const scene={getNpcs:()=>actors,setNpcsVisible:value=>calls.push(value),activateNpc:id=>ui.activate(actors.find(n=>n.id===id)),canvas:{focus:()=>focused++}};
 ui=initRoomNpcs({document,getScene:()=>scene,frame:callback=>callback()});return {ui,get,document,documentListeners,scene,actors,calls,focused:()=>focused};
}
test('NPC stays silent until an explicit action, labels fiction, never steals focus',()=>{
 const f=fixture();f.ui.attach();assert.equal(f.get('npcSpeech').hidden,true);assert.match(f.get('npcSelect').children[0].textContent,/NPC/);
 f.ui.activate(f.actors[0]);assert.equal(f.get('npcSpeech').hidden,false);assert.equal(f.get('npcSpeechLine').textContent,f.actors[0].line);assert.equal(f.focused(),0);
 f.ui.activate({...f.actors[0],line:'duplicate ignored'});assert.equal(f.get('npcSpeechLine').textContent,f.actors[0].line);
 f.ui.activate({id:'actual-person',line:'not local'});assert.equal(f.get('npcSpeechLine').textContent,f.actors[0].line);
 f.get('npcSpeechClose').click();assert.equal(f.get('npcSpeech').hidden,true);assert.equal(f.focused(),0);
});
test('context changes, study/disposal and hide clear speech with only local visibility effects',()=>{
 const f=fixture();f.ui.refresh('east:plaza');f.ui.activate(f.actors[0]);f.ui.refresh('west:plaza');assert.equal(f.get('npcSpeech').hidden,true);
 f.ui.activate(f.actors[0]);f.actors.length=0;f.ui.refresh('west:study');assert.equal(f.get('npcSpeech').hidden,true);assert.equal(f.get('npcListen').disabled,true);
 f.get('npcVisible').checked=false;f.get('npcVisible').listeners.change();assert.deepEqual(f.calls,[false]);assert.equal(f.get('npcSelect').disabled,true);
});
test('settings provides deliberate touch and keyboard interaction and close restores only its own focus',()=>{
 const f=fixture();f.ui.attach();f.get('npcListen').click();assert.equal(f.get('settingsDialog').closed,true);assert.equal(f.get('npcSpeech').hidden,false);
 f.document.activeElement=f.get('npcSpeech');f.get('npcSpeechClose').click();assert.equal(f.focused(),1);
});
test('NPC UI has no chat, auth, storage, movement or remote side effects',()=>{
 const source=fs.readFileSync(new URL('../../public/city/interior/room-npcs.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/fetch\(|RoomConnection|\.send\(|localStorage|sessionStorage|setParticipants|moveTo|\.update\(|\.join\(/);
 const html=fs.readFileSync(new URL('../../public/city/interior/index.html',import.meta.url),'utf8');
 for(const id of ['npcSpeech','npcVisible','npcSelect','npcListen','npcSpeechClose'])assert.match(html,new RegExp(`id="${id}"`));
 assert.match(html,/가상 캐릭터 · 나에게만 표시/);assert.match(html,/실제 참여자나 매장 직원이 아니에요/);
});

test('prefixed actor names receive exactly one NPC fiction badge in both UI labels',()=>{
 const f=fixture();f.actors[0].name='NPC · 직원';f.ui.attach();f.ui.activate(f.actors[0]);
 assert.equal(f.get('npcSelect').children[0].textContent,'NPC · 직원');
 assert.equal(f.get('npcSpeechName').textContent,'NPC · 직원');
});
test('Escape dismisses canvas-activated speech without focus changes or consuming scene controls',()=>{
 const f=fixture();f.ui.attach();f.ui.activate(f.actors[0]);f.document.activeElement=f.scene.canvas;
 f.documentListeners.keydown({key:'Escape',target:f.scene.canvas});
 assert.equal(f.get('npcSpeech').hidden,true);assert.equal(f.focused(),0);
});
test('Escape in text inputs, modal dialogs, phone and composition does not dismiss NPC speech',()=>{
 const f=fixture();f.ui.attach();
 for(const target of [f.get('chatInput'),f.get('nicknameInput'),f.get('npcSelect')]){
  f.ui.activate(f.actors[0]);f.document.activeElement=target;f.documentListeners.keydown({key:'Escape',target});assert.equal(f.get('npcSpeech').hidden,false);
 }
 f.document.activeElement=f.scene.canvas;
 f.document.querySelector=()=>({open:true});f.documentListeners.keydown({key:'Escape',target:f.scene.canvas});assert.equal(f.get('npcSpeech').hidden,false);
 f.document.querySelector=()=>null;f.document.body={classList:{contains:()=>true}};f.documentListeners.keydown({key:'Escape',target:f.scene.canvas});assert.equal(f.get('npcSpeech').hidden,false);
 f.document.body=null;f.documentListeners.keydown({key:'Escape',target:f.scene.canvas,isComposing:true});assert.equal(f.get('npcSpeech').hidden,false);
 f.documentListeners.keydown({key:'Escape',target:f.scene.canvas,defaultPrevented:true});assert.equal(f.get('npcSpeech').hidden,false);
 assert.equal(f.focused(),0);
});
