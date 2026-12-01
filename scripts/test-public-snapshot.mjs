import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import test from 'node:test';
import {CAFE_IDS} from '../lib/plans/cafe-catalog.mjs';
import {getBuilding} from '../lib/status/building-catalog.mjs';
import {REGIONS} from '../public/city/interior/regions.js';
import {buildPlazaGeometryScene} from '../public/city/interior/scene.js';
import {kakaoDestination,matchCafe} from '../public/city/cafe-utils.js';
const city=new URL('../public/city/',import.meta.url);
const load=n=>readFileSync(new URL(n,city),'utf8');
const {meta,cafes}=JSON.parse(load('cafes/cafes.json'));
const official=new Set(['https://www.data.go.kr/data/15083033/fileData.do','https://www.data.go.kr/data/15076265/fileData.do']);
test('catalog entries, regional partitions, and API IDs match without imported photos or logos',()=>{
 assert.equal(cafes.length,273);
 assert.equal(meta.count,cafes.length);
 assert.deepEqual(meta.imageCounts,{real:0,logo:0,generic:273});
 const keys=cafes.map(x=>x.key);
 assert.equal(new Set(keys).size,273);
 assert.deepEqual([...CAFE_IDS],keys);
 assert.deepEqual(JSON.parse(load('interior/cafes.json')).cafes.map(x=>x.key),keys);
 assert.deepEqual(new Set(REGIONS.flatMap(r=>r.cafeIds)),new Set(keys));
 for(const x of cafes){
  assert.ok(x.sources.length&&x.sources.every(s=>official.has(s.url)));assert.equal(x.coordinateSource,'소상공인시장진흥공단 상가(상권)정보');
  assert.equal(x.image.kind,'generic');assert.equal(x.image.src,'cafes/cafe-generic.svg');
  assert.equal(x.image.sourceURL,null);
 }
 assert.ok(matchCafe(cafes[0],cafes[0].name));
 assert.match(kakaoDestination(cafes[0]),/^https:\/\/map\.kakao\.com\/link\/to\//);
 assert.equal(meta.mappedCount,272);
 assert.ok(getBuilding('290198546'));
});
test('all original map chunks are included; gallery and generic icon do not reintroduce external cafe images',()=>{
 for(const p of ['assets/','cafes/images/','cafes/pangyo-model.jpg','ui/loading-city.webp'])assert.ok(!existsSync(new URL(p,city)),p);
 const html=load('index.html'), js=load('app.js');
 assert.match(html,/OpenStreetMap contributors/);
 assert.match(html,/Copernicus WorldDEM-30/);
 assert.match(js,/startCityEntry\(\);/);
 const geo=JSON.parse(load('assets-v3/scene.json'));
 assert.equal(geo.meshes.length,167);
 assert.equal(geo.buildings,6818);
 for(const chunk of geo.meshes)assert.equal(readFileSync(new URL('assets-v3/'+chunk.file,city)).length,chunk.bytes);
 const index=JSON.parse(load('assets-v3/building-pick-index.json'));
 assert.equal(Object.keys(index).length,113);
 for(const name of Object.values(index))assert.ok(existsSync(new URL('assets-v3/'+name,city)));
 const data=JSON.parse(load('map-data/manifest.json'));
 assert.equal(data.runtimeMeshFiles.length,167);
 assert.equal(JSON.parse(load('map-data/web-comparison.json')).counts.PASS,167);
 const list=load('map-data/index.html');
 for(const row of data.data){assert.ok(list.includes(row.file));assert.equal(readFileSync(new URL('map-data/'+row.file,city)).length,row.bytes);}
 assert.match(html,/href="map-data\/index.html"/);
 for(const path of ['vendor/LICENSE-three.txt','fonts/OFL-Jua.txt','cafes/DATA-LICENSE.txt'])assert.ok(load(path).length>40);
 assert.deepEqual(JSON.parse(readFileSync(new URL('../.openai/hosting.json',import.meta.url),'utf8')),{d1:'DB',r2:null});
});
test('both independently authored plaza scenes construct from bundled code independently of the geographic assets',()=>{
 for(const [regionId,expected] of [['pangyo-east','urban-station'],['pangyo-west','garden-neighborhood']]){
  const room=buildPlazaGeometryScene({textures:false,regionId,cafes});
  assert.equal(room.theme,expected);assert.equal(room.stats.openCafeCount,4);assert.equal(room.stats.studyBuildingCount,1);
  assert.ok(room.stats.staticInstances>1200);
  room.dispose();
 }
});
test('README gallery includes the city, plaza and UI/avatar renders',()=>{
 const readme=readFileSync(new URL('../README.md',import.meta.url),'utf8');
 const img=[...readme.matchAll(/!\[[^\]]+\]\(([^)]+)\)/g)].map(m=>m[1]);
 assert.equal(img.length,22); for(const p of img)assert.ok(existsSync(new URL('../'+p,import.meta.url)),p);
 for(const p of ['24-mobile-room.jpg','25-mobile-inbox.jpg'])assert.ok(existsSync(new URL('../docs/screenshots/'+p,import.meta.url)));
});
