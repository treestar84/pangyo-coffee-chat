// Runs the shipped community controller, not a rewritten UI/state machine.
// The small DOM below supports event/state assertions only. It cannot establish
// browser layout, pointer capture, focus accessibility or GPU correctness.
import fs from 'node:fs';
import vm from 'node:vm';
import {AREAS,STATUSES,nearestArea} from '../../public/city/status-areas.js';
import {noteAge,visibleNotes,noteColors,RequestEpoch} from '../../public/city/postit-state.js';
import * as anchor from '../../public/city/memo-anchor.js';
export const tick=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve))};
export function createController({items=[],clock=Date.now()}={}){
 const ids=new Map(),all=new Set(),globalEvents=new Map(),requests=[],geolocation=[],locks=[],highlights=[];
 let serverNotes=structuredClone(items),respond=null,api;
 const events=target=>({addEventListener(type,fn){if(!target.events.has(type))target.events.set(type,[]);target.events.get(type).push(fn)},removeEventListener(type,fn){target.events.set(type,(target.events.get(type)||[]).filter(f=>f!==fn))},dispatchEvent(event){event.target??=target;target['on'+event.type]?.(event);for(const fn of target.events.get(event.type)||[])fn(event);return true}});
 const matches=(node,selector)=>{
  if(selector.startsWith('#'))return node.id===selector.slice(1);
  if(selector.startsWith('.'))return node.classList.contains(selector.slice(1));
  const m=selector.match(/^([\w-]+)?(?:\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\])?(:checked)?$/);
  return !!m&&(!m[1]||node.tagName===m[1].toUpperCase())&&(!m[2]||(m[3]?String(node[m[2]]??node.attributes[m[2]])===m[3]:node.hasAttribute(m[2])))&&(!m[4]||node.checked);
 };
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.attributes={};this.dataset={};this.children=[];this.events=new Map();this.value='';this.open=false;this.hidden=false;this.checked=false;this.disabled=false;this.required=false;this.offsetHeight=160;this.offsetWidth=190;this._text='';this._classes=new Set();this.style={setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}};this.classList={add:(...v)=>v.forEach(x=>this._classes.add(x)),remove:(...v)=>v.forEach(x=>this._classes.delete(x)),toggle:(v,force)=>{const add=force===undefined?!this._classes.has(v):force;if(add)this._classes.add(v);else this._classes.delete(v);return add},contains:v=>this._classes.has(v)};Object.assign(this,events(this));all.add(this)}
  set id(value){if(this._id)ids.delete(this._id);this._id=value;ids.set(value,this)}get id(){return this._id||''}
  set className(value){this._classes=new Set(value.split(/\s+/).filter(Boolean))}get className(){return [...this._classes].join(' ')}
  set textContent(value){this._text=String(value);this.children=[]}get textContent(){return this._text+this.children.map(n=>n.textContent).join('')}
  set innerHTML(value){this.replaceChildren();const stack=[this];for(const token of value.matchAll(/<\/[^>]+>|<[\w-]+\b[^>]*>|[^<]+/g)){const part=token[0];if(part.startsWith('</')){if(stack.length>1)stack.pop();continue}if(!part.startsWith('<')){stack.at(-1)._text+=part;continue}const tag=part.match(/^<([\w-]+)/)[1],node=new Element(tag);for(const a of part.slice(tag.length+1,-1).matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))node.setAttribute(a[1],a[2]??a[3]??a[4]??'');stack.at(-1).append(node);if(!['input','br','img','hr','meta','link'].includes(tag)&&!part.endsWith('/>'))stack.push(node)}}
  get innerHTML(){throw Error('Tests must not infer real markup from stub DOM')}
  setAttribute(key,value){value=String(value);this.attributes[key]=value;if(key==='id')this.id=value;else if(key==='class')this.className=value;else if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]=value;else if(['hidden','checked','disabled','required','open'].includes(key))this[key]=true;else this[key]=value}
  getAttribute(key){if(key==='class')return this.className;if(key==='id')return this.id;return this.attributes[key]??null}
  hasAttribute(key){return Object.hasOwn(this.attributes,key)||(['hidden','checked','disabled','required','open'].includes(key)&&!!this[key])}
  removeAttribute(key){delete this.attributes[key];if(['hidden','checked','disabled','required','open'].includes(key))this[key]=false}
  append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n)}}prepend(node){node.parentNode=this;this.children.unshift(node)}
  replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];this._text='';this.append(...nodes)}
  insertBefore(node,other){node.parentNode=this;const i=this.children.indexOf(other);this.children.splice(i<0?this.children.length:i,0,node)}
  after(node){this.parentNode?.insertBefore(node,this.nextElementSibling)}
  get nextElementSibling(){return this.parentNode?.children[this.parentNode.children.indexOf(this)+1]||null}
  remove(){this.removed=true;if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this)}
  contains(node){return node===this||this.children.some(c=>c.contains(node))}
  querySelectorAll(selector){const found=[];for(const child of this.children){if(selector.split(',').some(s=>matches(child,s.trim())))found.push(child);found.push(...child.querySelectorAll(selector))}return found}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null}
  closest(selector){return matches(this,selector)?this:this.parentNode?.closest(selector)||null}
  focus(){document.activeElement=this}click(){if(!this.disabled)this.dispatchEvent({type:'click',preventDefault(){},stopPropagation(){}})}
  show(){this.open=true;this.modal=false}showModal(){this.open=true;this.modal=true}close(){if(!this.open)return;this.open=false;this.modal=false;queueMicrotask(()=>this.dispatchEvent({type:'close'}))}
  setPointerCapture(id){this.pointerCapture=id}releasePointerCapture(){this.pointerCapture=null}hasPointerCapture(id){return this.pointerCapture===id}
  getBoundingClientRect(){return this.rect||{left:500,right:820,top:120,bottom:520,width:320,height:400}}
  getClientRects(){return this.hidden?[]:[this.getBoundingClientRect()]}
  get isConnected(){return document.body.contains(this)}
  scrollIntoView(){}
 }
 const body=new Element('body'),document={body,activeElement:body,visibilityState:'visible',hidden:false,events:new Map(),querySelector:s=>s.startsWith('#')?ids.get(s.slice(1))||null:body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),createElement:t=>new Element(t),createElementNS:(namespaceURI,t)=>{const e=new Element(t);e.namespaceURI=namespaceURI;return e}};Object.assign(document,events(document));
 const WindowDate=class extends Date{static now(){return clock}};
 const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
 function defaultReply(record){if(record.method==='GET')return response({notes:structuredClone(serverNotes),serverTime:clock});const payload=record.data;if(record.url==='/api/status/notes'){if(payload.ttlHours!==24)return response({error:'메모는 24시간 동안 표시돼요.'},400);const note={...payload,id:'created-'+requests.length,own:true,createdAt:clock,expiresAt:clock+24*3600000,buildingId:null,buildingName:null};delete note.share;delete note.stopped;delete note.ttlHours;serverNotes.unshift(note);return response({note})}const match=record.url.match(/\/notes\/([^/]+)\/(move|detach)$/);if(match){const n=serverNotes.find(n=>n.id===decodeURIComponent(match[1]));if(n){n.buildingId=match[2]==='move'?payload.buildingId:null;n.buildingName=api?.buildings.get(n.buildingId)?.name||null}return response({ok:true,buildingId:n?.buildingId??null,buildingName:n?.buildingName??null})}const changed=record.url.match(/\/notes\/([^/]+)(?:\/(report|block))?$/);if(changed&&(record.method==='DELETE'||changed[2]))serverNotes=serverNotes.filter(n=>n.id!==decodeURIComponent(changed[1]));return response({ok:true})}
 const context={...anchor,AREAS,STATUSES,nearestArea,noteAge,visibleNotes,noteColors,RequestEpoch,document,navigator:{geolocation:{getCurrentPosition:(success,error,options)=>geolocation.push({success,error,options})}},confirm:()=>true,Option:class extends Element{constructor(text,value){super('option');this.textContent=text;this.value=value}},matchMedia:()=>({matches:false}),Date:WindowDate,Math,Map,Set,Number,Array,Promise,Error,TypeError,JSON,URL,encodeURIComponent,AbortSignal,performance:{now:()=>100},innerWidth:1400,innerHeight:1000,getComputedStyle:()=>({display:'none',visibility:'visible'}),requestAnimationFrame(fn){queueMicrotask(()=>fn(100));return 1},setInterval(){return 1},setTimeout(){return 1},clearTimeout(){},queueMicrotask,Event:class{constructor(type){this.type=type}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},events:globalEvents,fetch:async(url,options={})=>{const record={url,...options,method:options.method||'GET',data:options.body?JSON.parse(options.body):undefined};requests.push(record);return respond?respond(record,defaultReply):defaultReply(record)}};Object.assign(context,events(context));context.window=context;
 vm.createContext(context);
 const code=fs.readFileSync(new URL('../../public/city/community.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace('export const community=','const community=');
 vm.runInContext(code+'\nglobalThis.controller={community,compose,render,inspect,handles,pins,tethers,cancelDrag,chooseBuilding,selectArea,refresh,mutate,locate,getDrag:()=>anchorDrag,getBuilding:()=>selectedBuilding,getArea:()=>selectedArea,seed:items=>{notes=items;available=true;render()}};',context);
 api={...context.controller,ids,body,document,context,requests,geolocation,locks,highlights,response,buildings:new Map(),get:id=>ids.get(id),setResponder(fn){respond=fn},setNotes(items){serverNotes=structuredClone(items);context.controller.seed(structuredClone(items))},get serverNotes(){return serverNotes},setServerNotes(items){serverNotes=structuredClone(items)},setClock(value){clock=value},configure(records){this.buildings=new Map(records.map(b=>[b.id,b]));this.community.configureBuildings({list:()=>records,get:id=>this.buildings.get(id)||null,pick:()=>records[0]||null,highlight:b=>highlights.push(b),lock:value=>locks.push(value)})},fire(target,type,props={}){return target.dispatchEvent({type,pointerId:1,isPrimary:true,button:0,clientX:600,clientY:700,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){},...props})},global(type,props={}){return this.fire(context,type,props)},postCount(){return requests.filter(r=>r.method==='POST').length},submit(){return ids.get('memoForm').onsubmit({preventDefault(){}})}};
 return api;
}
