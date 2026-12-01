import test from 'node:test';
import assert from 'node:assert/strict';
import { CAFE_SIGN_DESIGNS, drawCafeSign, drawStudyCafeSign } from '../../public/city/interior/cafe-signs.js';
function fixture(){const text=[];const operations=[];const state={measureText:s=>({width:s.length*130}),fillText:(...a)=>text.push(a)};const ctx=new Proxy(state,{get:(o,k)=>k in o?o[k]:(...a)=>operations.push([k,...a])});return {canvas:{getContext:()=>ctx},ctx,text,operations};}
test('four original short Korean identities have distinct palettes and large names',()=>{
  assert.deepEqual(Object.values(CAFE_SIGN_DESIGNS).map(d=>d.name),['모던이라떼','쉼플','그때그다방','벼락치기']);
  assert.equal(new Set(Object.values(CAFE_SIGN_DESIGNS).map(d=>d.ink+d.paper)).size,4);
  for(const [theme,d] of Object.entries(CAFE_SIGN_DESIGNS)){
    const f=fixture();assert.equal(drawCafeSign(f.canvas,theme),f.canvas);
    assert.equal(f.canvas.width,1024);assert.equal(f.canvas.height,384);
    assert(f.text.some(([s])=>s===d.name));assert(f.text.some(([s])=>s===d.tagline));
    assert(f.text.every(([s])=>s===d.name||s===d.tagline),'no unreadable menu clutter');
    assert(f.operations.some(([op])=>op==='restore'));
  }
});
test('concept objects work, invalid themes fail explicitly, absent canvas contexts are safe',()=>{
  const f=fixture();drawCafeSign(f.canvas,{theme:'modern'});assert(f.text.some(([s])=>s==='모던이라떼'));
  assert.throws(()=>drawCafeSign(f.canvas,'missing'),RangeError);
  const c={getContext:()=>null};assert.equal(drawCafeSign(c,'simple'),c);
});

test('north study fascia is original, wide, restrained and distinct from the open study cafe',()=>{
  const f=fixture();assert.equal(drawStudyCafeSign(f.canvas),f.canvas);
  assert.equal(f.canvas.width/f.canvas.height,12/1.25,'canvas and physical fascia ratios match');
  assert.deepEqual(f.text.map(([s])=>s),['STUDY CAFE','스터디 카페','조용히, 함께 집중']);
  assert(!f.text.some(([s])=>s===CAFE_SIGN_DESIGNS.study.name));
  assert(f.operations.some(([op])=>op==='arc'),'original book badge');
  assert(f.operations.filter(([op])=>op==='lineTo').length>20);
  assert(f.operations.some(([op])=>op==='restore'));
  const c={getContext:()=>null};assert.equal(drawStudyCafeSign(c),c);
});
