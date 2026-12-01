import * as THREE from '../../public/city/vendor/three.module.js';
// Inspect real, transformed production instances, not hand-authored fixture coordinates.
export function boxes(scene) {
 const out=[],m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();scene.updateMatrixWorld(true);
 scene.traverse(o=>{if(!o.isInstancedMesh||!['BoxGeometry','CylinderGeometry'].includes(o.geometry.type))return;for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);m.decompose(p,q,s);const up=new THREE.Vector3(0,1,0).applyQuaternion(q);if(Math.abs(up.y-1)>1e-5)continue;o.geometry.computeBoundingBox();const bound=o.geometry.boundingBox.clone().applyMatrix4(m);out.push({name:o.material.name,shape:o.geometry.type,index:i,min:bound.min.clone(),max:bound.max.clone(),transparent:o.material.transparent,castShadow:o.castShadow,receiveShadow:o.receiveShadow});}});return out;
}
const overlap=(a,b,axes)=>axes.every(axis=>Math.min(a.max[axis],b.max[axis])-Math.max(a.min[axis],b.min[axis])>1e-5);
export function audit(scene){const all=boxes(scene),floor=all.filter(a=>a.max.y>0&&a.max.y<.09&&a.max.y-a.min.y<.09),trees=all.filter(a=>a.name.startsWith('tree ')&&a.shape==='BoxGeometry'),floorConflicts=[],treeConflicts=[];
 for(let i=0;i<floor.length;i++)for(let j=i+1;j<floor.length;j++){const a=floor[i],b=floor[j];if(a.name!==b.name&&overlap(a,b,['x','z'])&&Math.abs(a.max.y-b.max.y)<.002)floorConflicts.push({a:a.name,b:b.name,gap:Math.abs(a.max.y-b.max.y)});}
 for(let i=0;i<trees.length;i++)for(let j=i+1;j<trees.length;j++){const a=trees[i],b=trees[j];for(const axis of ['x','y','z'])for(const side of ['min','max'])if(Math.abs(a[side][axis]-b[side][axis])<1e-5&&overlap(a,b,['x','y','z'].filter(x=>x!==axis)))treeConflicts.push({a:a.name,b:b.name,axis});}
 return {floorNearDepthPairs:floorConflicts.length,treeCoplanarFacePairs:treeConflicts.length,floorConflicts,treeConflicts};}
