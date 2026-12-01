import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {getAvatarPreset} from '../../public/city/interior/avatar-presets.js';
const source=fs.readFileSync(new URL('../../public/city/interior/room-client.js',import.meta.url),'utf8');
const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
function setup(){
 const document={activeElement:null};let inserts=0,removes=0;
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.parentElement=null;this.dataset={};this.className='';this.textContent='';this.style={values:{},setProperty(k,v){this.values[k]=v;}};this.scrollTop=0;this._hidden=false;}
  get isConnected(){return this===body||!!this.parentElement?.isConnected;}
  contains(node){return this===node||this.children.some(child=>child.contains(node));}
  get hidden(){return this._hidden;}
  set hidden(value){this._hidden=value;if(value&&this.contains(document.activeElement))document.activeElement=body;}
  get firstElementChild(){return this.children[0]||null;}
  get nextElementSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)+1]||null;}
  append(...nodes){for(const node of nodes)this.insertBefore(node,null);}
  insertBefore(node,before){if(node.parentElement)node.remove();node.parentElement=this;this.children.splice(before?this.children.indexOf(before):this.children.length,0,node);if(this===list)inserts++;}
  remove(){if(!this.parentElement)return;if(this.contains(document.activeElement))document.activeElement=body;if(this.parentElement===list)removes++;this.parentElement.children.splice(this.parentElement.children.indexOf(this),1);this.parentElement=null;}
  closest(selector){if(selector==='[data-person-id]'&&this.dataset.personId)return this;if(selector==='.person-actions'&&this.className==='person-actions')return this;return this.parentElement?.closest(selector)||null;}
  focus(){document.activeElement=this;}
 }
 const body=new Element('body'),dialog=new Element('dialog'),list=new Element(),close=new Element('button'),search=new Element('input'),regions=new Element();dialog.open=true;body.append(dialog,search,regions);dialog.append(close,list);document.activeElement=body;document.createElement=tag=>new Element(tag);
 const actions=[],context={document,navigator:{onLine:true},network:{state:'live',cafeId:'east',sessionId:'me',selfExpiresAt:120,serverNow:()=>100},zoneBusy:false,snapshot:null,getAvatarPreset,STUDY_ZONE_ID:'study',$:id=>({'#peopleList':list,'#peopleDialog':dialog,'#peopleDialog [data-close]':close,'#regionChoices':regions})[id],COLORS:{mint:['세이지','#8ba892'],coral:['클레이','#c88770']},avatarMini:()=>new Element('span'),currentZone:'plaza',zoneLabel:id=>id,changeZone:id=>actions.push(['move',id]),openModeration:p=>actions.push(['block',p]),REGIONS:[{id:'east',label:'동판교 광장'},{id:'west',label:'서판교 광장'}],selectedRegion:{id:'east'}};dialog.close=()=>{dialog.open=false;};vm.createContext(context);vm.runInContext(extract('function updateAvatarMini(','function zoneLabel(')+extract('function createPersonRow(','function createMessageRow(')+extract('function renderRegions()','function renderChannels()'),context);context.chooseRegion=region=>{context.selectedRegion=region;context.renderRegions();};
 const showRoster=people=>{context.snapshot={cafeId:'east',sessionId:'me',self:{id:'me',own:true},participants:structuredClone(people)};context.renderPeople(people);};
 return{document,body,dialog,list,close,search,regions,context,actions,render:showRoster,counts:()=>({inserts,removes}),reset(){inserts=0;removes=0;}};
}
const person=(id='friend',zoneId='plaza',extra={})=>({id,label:'친구 '+id,avatar:{color:'mint'},pose:{zoneId},own:false,...extra});
test('participant zone changes retain the exact roster row and native hide-button focus',()=>{
 const {render,list,document,counts,reset}=setup();render([person()]);const row=list.children[0],button=row.personElements.block;button.focus();reset();render([person('friend','study',{avatar:{color:'coral'}})]);assert.equal(list.children[0],row);assert.equal(row.personElements.block,button);assert.equal(document.activeElement,button);assert.equal(row.personElements.move.hidden,false);assert.equal(row.personElements.avatar.style.values['--avatar'],'#c88770');assert.deepEqual(counts(),{inserts:0,removes:0});
});
test('persistent move action retains focus and uses the latest destination rather than a stale closure',()=>{
 const {render,list,document,actions,context}=setup();render([person('friend','study')]);const button=list.children[0].personElements.move;button.focus();context.currentZone='study';render([person('friend','plaza')]);assert.equal(document.activeElement,button);button.onclick();assert.deepEqual(actions,[['move','plaza']]);
});
test('a disappearing focused move action falls back to the open roster close button',()=>{
 const {render,list,document,close}=setup();render([person('friend','study')]);const row=list.children[0];row.personElements.move.focus();render([person('friend','plaza')]);assert.equal(document.activeElement,close);assert.equal(list.children[0],row);assert.equal(row.personElements.move.hidden,true);
});
test('removing a focused participant clears stale data and restores safe focus only inside the roster',()=>{
 const {render,list,document,close,search}=setup();render([person()]);const row=list.children[0];row.personElements.block.focus();render([]);assert.equal(document.activeElement,close);assert.equal(row.roomPerson,null);assert.equal(row.isConnected,false);render([person()]);search.focus();render([]);assert.equal(document.activeElement,search);
});
test('roster reordering restores the same surviving action and preserves list scroll',()=>{
 const {render,list,document}=setup();render([person('a'),person('b'),person('c')]);list.scrollTop=143;const button=list.children[1].personElements.block;button.focus();render([person('b'),person('a'),person('c')]);assert.equal(document.activeElement,button);assert.equal(list.children[0].dataset.personId,'b');assert.equal(list.scrollTop,143);
});
test('updates do not steal external search focus, and retained actions read the latest label',()=>{
 const {render,list,document,search,actions}=setup();render([person()]);search.focus();render([person('friend','cafe-a',{label:'갱신된 이름'})]);assert.equal(document.activeElement,search);list.children[0].personElements.block.onclick();assert.equal(actions[0][1].label,'갱신된 이름');
});
test('region selection retains keyed native button focus and does not steal search focus',()=>{
 const {context,regions,document,search}=setup();context.renderRegions();const [east,west]=regions.children;west.focus();west.onclick();assert.equal(regions.children[1],west);assert.equal(document.activeElement,west);assert.equal(west.ariaPressed,'true');assert.equal(east.ariaPressed,'false');search.focus();context.renderRegions();assert.equal(document.activeElement,search);assert.equal(regions.children[1],west);
});

test('legacy cafe occupants retain visibility and moderation without offering new legacy entry',()=>{const {render,list,actions}=setup();render([person('friend','cafe-a')]);const row=list.children[0];assert.equal(row.personElements.move.hidden,true);row.personElements.move.onclick();assert.deepEqual(actions,[]);row.personElements.block.onclick();assert.equal(actions[0][0],'block');});

test('a stale roster press neither closes People nor moves without confirmed live same-session matching scope',()=>{
 for(const [label,alter] of [
  ['offline',t=>t.context.navigator.onLine=false],
  ['transport lost',t=>t.context.network.state='reconnecting'],
  ['expired session',t=>t.context.network.selfExpiresAt=100],
  ['paused',t=>t.context.network.paused=true],
  ['hidden page',t=>t.document.hidden=true],
  ['prior move pending',t=>t.context.network.pendingTransition={zoneId:'study'}],
  ['transition busy',t=>t.context.zoneBusy=true],
  ['different region',t=>t.context.selectedRegion={id:'west'}],
  ['different new session',t=>t.context.network.sessionId='new'],
  ['no session',t=>t.context.network.sessionId=null],
  ['peer left',t=>t.context.snapshot.participants=[]],
  ['peer switched space without rendered update',t=>t.context.snapshot.participants[0].pose.zoneId='plaza'],
  ['button now disabled',t=>t.list.children[0].personElements.move.disabled=true],
 ]){
  const t=setup();t.render([person('friend','study')]);const row=t.list.children[0],button=row.personElements.move;
  button.focus();assert.equal(button.hidden,false);alter(t);assert.equal(button.onclick(),false,label);assert.equal(t.dialog.open,true,label);
  assert.deepEqual(t.actions,[],label);assert.equal(t.document.activeElement,button,label);
 }
});
test('a closed, removed or wrong-parent roster cannot move, while a fresh action moves once after live restoration',()=>{
 const t=setup();t.render([person('friend','study')]);const row=t.list.children[0],button=row.personElements.move;
 t.dialog.open=false;assert.equal(button.onclick(),false);t.dialog.open=true;
 t.body.append(row);assert.equal(button.onclick(),false);
 t.list.append(row);t.context.navigator.onLine=false;assert.equal(button.onclick(),false);
 t.context.navigator.onLine=true;assert.deepEqual(t.actions,[]);assert.equal(t.dialog.open,true);
 assert.equal(button.onclick(),true);assert.equal(t.dialog.open,false);assert.deepEqual(t.actions,[['move','study']]);
 assert.equal(button.onclick(),false);assert.deepEqual(t.actions,[['move','study']]);
});
test('stale roster Hide actions cannot open moderation in the wrong dialog, region or session',()=>{
 for(const [name,change] of [
  ['closed',t=>t.dialog.open=false],
  ['removed',t=>t.list.children[0].remove()],
  ['reparented',t=>t.body.append(t.list.children[0])],
  ['disabled',t=>t.list.children[0].personElements.block.disabled=true],
  ['hidden',t=>t.list.children[0].personElements.actions.hidden=true],
  ['region',t=>t.context.selectedRegion={id:'west'}],
  ['session',t=>t.context.network.sessionId='new'],
  ['expired',t=>t.context.network.selfExpiresAt=100],
  ['absent',t=>t.context.snapshot.participants=[]],
  ['offline',t=>t.context.navigator.onLine=false],
 ]){
  const t=setup();t.render([person()]);const button=t.list.children[0].personElements.block;
  change(t);assert.equal(button.onclick(),false,name);assert.deepEqual(t.actions,[],name);
 }
});
test('current visible Hide uses the live peer label and merely opens its explicit moderation control',()=>{
 const t=setup();t.render([person()]);const b=t.list.children[0].personElements.block;
 t.context.snapshot.participants[0].label='서버에서 확인된 이름';
 assert.equal(b.onclick(),true);assert.deepEqual(t.actions.map(x=>x[0]),['block']);
 assert.equal(t.actions[0][1].label,'서버에서 확인된 이름');assert(t.dialog.open);
});

test('live People shows self, then same-space peers, then elsewhere without mutating the server roster',()=>{
 const t=setup(),rows=[person('study1','study'),person('near1'),person('self','plaza',{own:true}),person('study2','study'),person('near2')];
 t.context.flattened=q=>({name:q.label});
 const ids=()=>t.list.children.map(p=>p.dataset.personId);
 t.render(rows);assert.deepEqual(ids(),['self','near1','near2','study1','study2']);
 assert.deepEqual(rows.map(p=>p.id),['study1','near1','self','study2','near2']);
 const same=t.list.children[1],action=same.personElements.greet;
 action.focus();t.list.scrollTop=117;t.reset();t.render(structuredClone(rows));
 assert.deepEqual(t.counts(),{inserts:0,removes:0});assert.equal(t.document.activeElement,action);
 t.context.currentZone='study';t.render(structuredClone(rows));
 assert.deepEqual(ids(),['self','study1','study2','near1','near2']);
 assert.equal(t.list.children[3],same);assert.equal(t.document.activeElement,action);assert.equal(t.list.scrollTop,117);
 assert.deepEqual(t.actions,[],'sorting does not move, message or reveal a person');
});
