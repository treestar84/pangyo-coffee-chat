/** CPU update benchmark only. This does not measure GPU rendering or device FPS. */
import fs from 'node:fs/promises';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import * as THREE from '../../public/city/vendor/three.module.js';
import { AVATAR_PRESET_IDS, createAvatarSystem } from '../../public/city/interior/avatar.js';
const camera=new THREE.PerspectiveCamera(65,1.6,.1,150);camera.position.set(0,16,23);camera.lookAt(0,0,0);camera.updateMatrixWorld();
const triangles=system=>system.group.children.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3*m.count,0);
const report={scope:'Node CPU instance updates only; no GPU/frame-rate claim',environment:{node:process.version,platform:process.platform,architecture:process.arch,cpu:os.cpus()[0]?.model},perPreset:[],crowds:[]};
for(const preset of AVATAR_PRESET_IDS)for(const detailedLimit of [1,0]){const s=createAvatarSystem(new THREE.Scene(),{detailedLimit});s.update([{id:'a',x:0,z:0,avatar:{preset},action:'coffee'}],camera,0);report.perPreset.push({preset,lod:detailedLimit?'high':'low',triangles:triangles(s),...s.stats()});s.dispose();}
for(const quality of ['low','medium','high'])for(const group of ['seven presets','legacy curly headphones']){
  const s=createAvatarSystem(new THREE.Scene()),guests=Array.from({length:200},(_,i)=>({id:String(i),x:(i%20-10)*.55,z:(Math.floor(i/20)-5)*.5,avatar:group==='seven presets'?{preset:AVATAR_PRESET_IDS[i%7]}:{hair:'curly',accessory:'headphones'},action:'coffee',moving:i%2===0}));
  for(let i=0;i<30;i++)s.update(guests,camera,i/60,false,quality);
  const times=[];for(let i=30;i<150;i++){const start=performance.now();s.update(guests,camera,i/60,false,quality);times.push(performance.now()-start);}times.sort((a,b)=>a-b);
  report.crowds.push({group,quality,guests:200,samples:times.length,medianMs:+times[60].toFixed(3),p95Ms:+times[114].toFixed(3),triangles:triangles(s),...s.stats()});s.dispose();
}
const output='tests/rooms/qa-output/avatar-preset-performance.json';await fs.mkdir('tests/rooms/qa-output',{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
