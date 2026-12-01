// Bounded model reads and fail-fast batches. Progress counts completed, decoded
// assets only; it is neither a timer nor an estimate of network transfer bytes.
export async function readModelData(url,{format='buffer',signal,timeoutMs=90000}={}){
 const controller=new AbortController();
 const cancelled=()=>controller.abort(signal.reason);
 if(signal?.aborted)cancelled();else signal?.addEventListener('abort',cancelled,{once:true});
 const timer=setTimeout(()=>controller.abort(new DOMException('모델을 불러오는 시간이 길어졌어요. 연결을 확인하고 다시 시도해 주세요.','TimeoutError')),timeoutMs);
 try{
  const response=await fetch(url,{signal:controller.signal});
  if(!response.ok)throw new Error('모델 데이터를 불러오지 못했어요 ('+response.status+').');
  return await (format==='json'?response.json():response.arrayBuffer());
 }catch(error){if(controller.signal.aborted)throw controller.signal.reason||error;throw error;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',cancelled);}
}

// These files are independent. Do not serialize their network round trips before
// starting the first model. Optional picking metadata may fail without hiding
// café information; a required scene/landmark error aborts sibling reads.
export async function loadCityMetadata(root,{read=readModelData}={}){
 const controller=new AbortController(),options={format:'json',timeoutMs:30000,signal:controller.signal};
 const optional=Promise.all(['buildings.json','building-pick-index.json'].map(file=>read(root+file,options))).then(([buildings,pickIndex])=>({buildings,pickIndex}),error=>({error}));
 try{
  const [manifest,landmarks,picking]=await Promise.all([read(root+'scene.json',options),read(root+'landmarks.json',options),optional]);
  manifest.landmarks=landmarks;return{manifest,picking};
 }catch(error){controller.abort(error);throw error;}
}

export function partitionCityMeshes(meshes){
 // Illustrative vegetation does not define café surfaces or camera floors.
 // Keep exact city geometry first; stream distant trees and detailed foliage
 // afterward, while the lightweight 682-tree instanced preview remains usable.
 const lazy=meshes.filter(m=>m.prototype||m.name==='V2 painted window frame'||String(m.collection)==='08');
 const deferred=new Set(lazy);return{core:meshes.filter(m=>!deferred.has(m)),lazy};
}

export async function runModelBatch(items,load,onProgress=()=>{},concurrency=4){
 const controller=new AbortController();let next=0,done=0;
 onProgress(0,items.length);
 await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{
  while(!controller.signal.aborted&&next<items.length){
   const item=items[next++];
   try{await load(item,controller.signal);if(controller.signal.aborted)return;onProgress(++done,items.length);}
   catch(error){controller.abort(error);throw error;}
  }
 }));
 return done;
}
