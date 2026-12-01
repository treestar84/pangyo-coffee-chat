import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpeechElement, layoutSpeechElement, speechMaxWidth } from '../../public/city/interior/speech-layout.js';
import { ConfirmedSpeechBubbles } from '../../public/city/interior/room-chat.js';
const document={createElement(){return {style:{},attributes:{},children:[],append(child){this.children.push(child);this.firstElementChild=child;},setAttribute(k,v){this.attributes[k]=v;},getAttribute(k){return this.attributes[k];},reads:0,getBoundingClientRect(){this.reads++;return {width:87.5,height:56};}};}};
test('uses actual DOM dimensions and caches until content, maximum width or fonts change',()=>{
 const el=createSpeechElement(document),input={text:'짧은 인사 👩🏽‍💻',name:'친구',viewportWidth:390};
 assert.deepEqual([layoutSpeechElement(el,input).w,layoutSpeechElement(el,input).h],[87.5,56]);assert.equal(el.reads,1);
 layoutSpeechElement(el,{...input,name:'새 이름'});assert.equal(el.reads,1);assert.match(el.attributes['aria-label'],/^새 이름:/);
 layoutSpeechElement(el,{...input,viewportWidth:150});assert.equal(el.reads,2);
 layoutSpeechElement(el,{...input,viewportWidth:150,fontRevision:1});assert.equal(el.reads,3);
 layoutSpeechElement(el,{...input,text:'다른 내용'});assert.equal(el.reads,4);
 assert.equal(speechMaxWidth(320),204);assert.equal(speechMaxWidth(180),164);
 assert.match(el.firstElementChild.style.cssText,/-webkit-line-clamp:3/);assert.match(el.firstElementChild.style.cssText,/max-height:54px/);
 assert.match(el.style.cssText,/pointer-events:none/);assert.match(el.attributes['aria-description'],/대화 기록/);
});
test('Unicode and markup remain complete plain text in DOM and accessible name',()=>{
 const text='한글 e\u0301 👨‍👩‍👧‍👦 🇰🇷 👩🏽‍💻\n<img onerror=alert(1)>'.repeat(5),el=createSpeechElement(document);
 layoutSpeechElement(el,{text,name:'나',viewportWidth:320});assert.equal(el.firstElementChild.textContent,text);assert.equal(el.attributes['aria-label'],'나: '+text);assert.equal(el.children.length,1);
});
test('confirmed message text is never sliced mid-grapheme; oversized anomalies are omitted',()=>{
 const speech=new ConfirmedSpeechBubbles({now:()=>100}),base={scope:'r',zone:'plaza',self:{id:'a',pose:{zoneId:'plaza'}},serverTime:1000};
 speech.update({...base,messages:[]});
 const text='가'.repeat(275)+'👩🏽‍💻';
 const msg={id:'m',presenceId:'a',text,createdAt:1000,expiresAt:8000};
 assert.equal(speech.update({...base,messages:[msg]})[0].text,text);
 assert.equal(speech.update({...base,messages:[{...msg,id:'bad',text:'가'.repeat(561)}]}).length,0);
});
