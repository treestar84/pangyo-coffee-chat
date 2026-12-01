import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {matchCafe} from '../../public/city/cafe-utils.js';

const {cafes}=JSON.parse(readFileSync(new URL('../../public/city/cafes/cafes.json',import.meta.url),'utf8'));

test('real catalog matches common mobile spacing variants without overriding filters',()=>{
 for(const [compact,typed] of [
  ['투썸플레이스','투썸 플레이스'],['스타벅스 판교','스타벅스판교'],['메가MGC커피','메가 MGC 커피'],['아브뉴프랑','아브뉴 프랑']
 ]){
  const existing=cafes.filter(c=>matchCafe(c,compact));assert.ok(existing.length,compact);
  const found=cafes.filter(c=>matchCafe(c,typed));
  for(const c of existing)assert.ok(found.some(other=>other.key===c.key),typed+': '+c.name);
  const selected=existing[0];assert.ok(cafes.filter(c=>matchCafe(c,typed,selected.area,selected.brand)).every(c=>c.area===selected.area&&c.brand===selected.brand));
  assert.equal(cafes.filter(c=>matchCafe(c,typed,'존재하지 않는 지역',selected.brand)).length,0);
 }
 assert.equal(cafes.filter(c=>matchCafe(c,'없는 카페 문자열 zzzz')).length,0);
 assert.ok(!matchCafe({name:'커피',address:'숲',area:'동판교',brand:'로컬'},'커피숲'),'collapsed fallback does not combine separate metadata fields');
});

test('real café search finds venue plus neighborhood or address in either order',()=>{
 for(const [left,right,exactName] of [
  ['운중','오페뜨서판교운중점','오페뜨서판교운중점'],['대왕판교로','스타벅스','스타벅스 판교유스페이스'],
  ['판교역','투썸플레이스','투썸플레이스판교 테크노밸리점'],
 ]){
  const expected=cafes.find(c=>c.name===exactName);
  assert.ok(expected);
  const matches=q=>cafes.filter(c=>matchCafe(c,q)).map(c=>c.key);
  const forward=matches(left+' '+right),reverse=matches(right+' '+left);
  assert.ok(forward.includes(expected.key),left+' '+right+' finds '+exactName);
  assert.deepEqual(forward,reverse);
  assert.equal(matchCafe(expected,left+' '+right,expected.area,expected.brand),true);
  assert.equal(matchCafe(expected,left+' '+right,'해당 없는 지역',expected.brand),false);
  assert.equal(matchCafe(expected,left+' '+right+' 없는검색어'),false);
 }
 assert.ok(!matchCafe({name:'커피',address:'숲',area:'동판교',brand:'로컬'},'커피 숲 모름'));
});

test('a leading Pangyo qualifier finds exact real café names and brands without selecting a branch',()=>{
 const get=(q,area='',brand='')=>cafes.filter(c=>matchCafe(c,q,area,brand));
 const keys=(q,area='',brand='')=>get(q,area,brand).map(p=>p.key);
 for(const brand of ['커피빈','스타벅스','이디야','투썸플레이스']){
  const intended=cafes.filter(c=>c.brand===brand);assert.ok(intended.length,brand);
  const expected=intended.map(c=>c.key);
  assert.deepEqual(keys('판교 '+brand),expected,brand);
  assert.deepEqual(keys('판교 '+brand,intended[0].area,brand),intended.filter(c=>c.area===intended[0].area).map(c=>c.key));
  assert.deepEqual(keys('판교 '+brand,'존재하지 않는 지역',brand),[]);
 }
 assert.deepEqual(keys('판교 커피 빈'),['semas-MA0106202201A0153107','semas-MA0106202201A0153595']);
 assert.ok(get('판교 커피빈').every(x=>x.brand==='커피빈'));
 assert.deepEqual(keys('판교 오페뜨서판교운중점'),cafes.filter(c=>c.name==='오페뜨서판교운중점').map(c=>c.key));
});

test('leading qualifier does not broaden generic labels or infer arbitrary addresses or unsupported names',()=>{
 const sample={name:'작은 커피집',brand:'로컬·브랜드 미확인',area:'서판교 · 운중동',address:'운중로 10'};
 for(const q of ['판교 카페','판교 커피','판교 운중로','판교 로컬·브랜드 미확인','판교 없는검색어','판교 작은'])assert.equal(matchCafe(sample,q),false,q);
 assert.equal(matchCafe({...sample,area:'강남구',address:'강남대로 1'},'판교 작은 커피집'),false);
 assert.equal(matchCafe({...sample,name:'카페',brand:'카페'},'판교 카페'),false);
 assert.equal(matchCafe(sample,'판교 작은 커피집 모름'),false);
});


test('phone directory shows both matched branches without opening either café or touching presence',()=>{
 const places=readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8');
 const filter=places.slice(places.indexOf(' filter(){'),places.indexOf(' openCluster('));
 const nodes=new Map(),rows=new Map(cafes.map(c=>[c.key,{hidden:true}]));
 const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',classList:{add(){},toggle(){}},setAttribute(){}});return nodes.get(id);};
 const {prototype}=vm.runInNewContext('(class { '+filter+' })',{$,matchCafe});
 const state={tab:'samples',catalogState:'ready',records:cafes,nodes:rows,visibleKeys:new Set(),clusterKeys:null,selected:null,
  open(){assert.fail('typing must not select a café');}};
 $('#placeSearch').value='판교 커피빈';
 prototype.filter.call(state);
 assert.deepEqual([...state.visibleKeys],['semas-MA0106202201A0153107','semas-MA0106202201A0153595']);
 assert.equal([...rows.values()].filter(row=>!row.hidden).length,2);
 assert.equal($('#sampleStatus').textContent,'2 / '+cafes.length+'곳');
 assert.equal(state.selected,null);
 state.clusterKeys=new Set(['semas-MA0106202201A0153595']);
 prototype.filter.call(state);
 assert.deepEqual([...state.visibleKeys],['semas-MA0106202201A0153595']);
 assert.equal(state.selected,null);
});

test('visually identical pasted Korean finds the same exact known cafés and branches',()=>{
 const keys=(q,area='',brand='')=>cafes.filter(c=>matchCafe(c,q,area,brand)).map(c=>c.key);
 for(const q of ['오페뜨서판교운중점','판교 커피빈','운중 오페뜨서판교운중점']){
  const expected=keys(q),decomposed=q.normalize('NFD');
  assert.ok(expected.length);assert.notEqual(decomposed,q);
  assert.deepEqual(keys(decomposed),expected,q+' canonical equivalence');
  const {area,brand}=cafes.find(c=>c.key===expected[0]);
  assert.deepEqual(keys(decomposed,area,brand),keys(q,area,brand));
  assert.deepEqual(keys(decomposed,'없는 지역',brand),[]);
 }
 assert.deepEqual(keys('판교 없는검색어'.normalize('NFD')),[]);
 const rows=keys('판교 커피빈'.normalize('NFD'));
 assert.deepEqual(rows,['semas-MA0106202201A0153107','semas-MA0106202201A0153595']);
 assert.ok(rows.every(k=>cafes.find(c=>c.key===k).brand==='커피빈'));
});

test('pasting decomposed Korean into the real phone directory filter does not activate a café',()=>{
 const places=readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8');
 const filter=places.slice(places.indexOf(' filter(){'),places.indexOf(' openCluster('));
 const nodes=new Map(),rows=new Map(cafes.map(c=>[c.key,{hidden:true}]));
 const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',classList:{add(){},toggle(){}},setAttribute(){}});return nodes.get(id);};
 const {prototype}=vm.runInNewContext('(class { '+filter+' })',{$,matchCafe});
 const state={tab:'samples',catalogState:'ready',records:cafes,nodes:rows,visibleKeys:new Set(),clusterKeys:null,selected:null,
  open(){assert.fail('a normalized search must not activate any café');}};
 const search=$('#placeSearch');search.value='판교 커피빈'.normalize('NFD');
 prototype.filter.call(state);
 assert.deepEqual([...state.visibleKeys],['semas-MA0106202201A0153107','semas-MA0106202201A0153595']);
 assert.equal(state.selected,null);assert.equal(search.value,'판교 커피빈'.normalize('NFD'),'comparison only, do not change the pasted input');
});

test('floor notation finds the exact documented café floor without merging co-located branches',()=>{
 const keys=(q,area='',brand='')=>cafes.filter(c=>matchCafe(c,q,area,brand)).map(c=>c.key);
 const cases=[['카멜커피 2F','카멜커피판교현대',' · 2층'],['카멜 1f','카멜판교04',' · 1층'],
  ['블루샥 B1F','블루샥판교',' · 지하 1층'],['B1f 블루샥판교','블루샥판교',' · 지하 1층']];
 for(const [query,name,suffix] of cases){
  const cafe=cafes.find(c=>c.name===name);assert.ok(cafe&&cafe.address.endsWith(suffix));
  assert.deepEqual(keys(query),[cafe.key],query);
  assert.deepEqual(keys(query,cafe.area,cafe.brand),[cafe.key]);
  assert.deepEqual(keys(query,'존재하지 않는 지역',cafe.brand),[]);
 }
 assert.deepEqual(keys('블루샥 1F'),[]);
 assert.deepEqual(keys('카멜커피 3F'),[]);
 assert.deepEqual(keys('카멜커피 2F 1F'),[]);
 const ambiguous={name:'카페 2F',address:'샘플로 20 · 12층',area:'동판교'};
 assert.equal(matchCafe(ambiguous,'2F'),false);
 assert.equal(matchCafe({...ambiguous,address:'샘플로 20'},'2F'),false);
 assert.equal(matchCafe({...ambiguous,address:'샘플로 20 · 지하 2층'},'2F'),false);
 assert.equal(matchCafe({...ambiguous,address:'샘플로 20 · 지하 2층'},'B2F'),true);
});

test('an exact floor query filters existing phone rows without an automatic café action',()=>{
 const places=readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8');
 const filter=places.slice(places.indexOf(' filter(){'),places.indexOf(' openCluster('));
 const nodes=new Map(),rows=new Map(cafes.map(c=>[c.key,{hidden:true}]));
 const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',classList:{add(){},toggle(){}},setAttribute(){}});return nodes.get(id);};
 const {prototype}=vm.runInNewContext('(class { '+filter+' })',{$,matchCafe});
 const state={tab:'samples',catalogState:'ready',records:cafes,nodes:rows,visibleKeys:new Set(),clusterKeys:null,selected:null,
  open(){assert.fail('filtering a floor must not activate any café');}};
 const search=$('#placeSearch');search.value='카멜커피 2F';
 prototype.filter.call(state);
 const expected=cafes.find(c=>c.name==='카멜커피판교현대').key;
 assert.deepEqual([...state.visibleKeys],[expected]);
 assert.equal([...rows.values()].filter(row=>!row.hidden).length,1);
 assert.equal(state.selected,null);assert.equal(search.value,'카멜커피 2F');
});

test('clearing active area and brand with results preserves the café search and never opens a café',()=>{
 const source=readFileSync(new URL('../../public/city/places.js',import.meta.url),'utf8');
 const filter=source.slice(source.indexOf(' filter(){'),source.indexOf(' openCluster('));
 const resetStart=source.indexOf("  const clear=$('#clearCafeCluster');clear.onclick=");
 const resetEnd=source.indexOf("  addEventListener('keydown'",resetStart);
 assert(resetStart>=0&&resetEnd>resetStart);
 const doc={activeElement:null},elements=new Map();
 const $=selector=>{
  if(!elements.has(selector)){
   const classes=new Set(),node={value:'',textContent:'',setAttribute(){},focus(){doc.activeElement=this;},classList:{add:x=>classes.add(x),contains:x=>classes.has(x),toggle:(x,state)=>state?classes.add(x):classes.delete(x)}};
   elements.set(selector,node);
  }
  return elements.get(selector);
 };
 const ctx={$,matchCafe,document:doc};
 const {prototype}=vm.runInNewContext('(class { '+filter+' })',ctx);
 const state={tab:'samples',catalogState:'ready',records:cafes,nodes:new Map(cafes.map(c=>[c.key,{}])),visibleKeys:new Set(),list:{scrollTop:80},clusterKeys:null,filter:prototype.filter,open(){assert.fail('filter reset must not open a café');}};
 vm.runInNewContext('(function(){'+source.slice(resetStart,resetEnd)+'})',ctx).call(state);
 const query='판교 커피빈',found=cafes.filter(c=>matchCafe(c,query));
 const search=$('#placeSearch'),area=$('#cafeArea'),brand=$('#cafeBrand'),clear=$('#clearCafeCluster');
 search.value=query;area.value=found[0].area;brand.value=found[0].brand;
 state.filter();assert.equal(clear.classList.contains('hidden'),false);assert.equal(clear.textContent,'지역·브랜드 필터 해제');
 assert(state.visibleKeys.size>0);clear.focus();clear.onclick();
 assert.equal(search.value,query);assert.equal(area.value,'');assert.equal(brand.value,'');
 assert.deepEqual([...state.visibleKeys],found.map(c=>c.key));
 assert.equal(clear.classList.contains('hidden'),true);
 assert.equal(state.list.scrollTop,0);assert.equal(doc.activeElement,$('#sampleStatus'));
 state.clusterKeys=new Set([found[0].key]);area.value=found[0].area;state.filter();
 assert.match(clear.textContent,/주변 필터 해제/);clear.onclick();
 assert.equal(area.value,found[0].area);assert.equal(search.value,query);
 search.value='zzzz 없는 카페';state.filter();
 assert.equal(clear.textContent,'검색·필터 초기화');clear.onclick();
 assert.equal(search.value,'');assert.equal(area.value,'');assert.equal(state.visibleKeys.size,cafes.length);
});
