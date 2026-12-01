// Private, ephemeral account fence. Never stored or placed in peer records.
let binding=null,epoch=0;
export const getCafeViewer=()=>binding;
export const getCafeViewerEpoch=()=>epoch;
export function observeCafeViewer(next){
 if(typeof next!=='string'||!next)return false;
 const changed=binding!==null&&binding!==next;if(binding!==next)epoch++;binding=next;
 if(changed)globalThis.dispatchEvent?.(new Event('pangyo-cafe-viewer-change'));
 return changed;
}
export function clearCafeViewer(){binding=null;epoch++;}
export function invalidateCafeViewer(){binding=null;epoch++;globalThis.dispatchEvent?.(new Event('pangyo-cafe-viewer-change'));}
