// Destination-only Kakao links. Origin and travel mode are selected inside Kakao.
export const safeURL=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:null}catch{return null}};
export function validPoint(lat,lon){return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180}
const part=(name,lat,lon)=>encodeURIComponent(String(name).replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,100))+','+lat.toFixed(6)+','+lon.toFixed(6);
export function kakaoDestination(cafe){if(cafe.coordinateStatus==='conflict'||!validPoint(cafe.lat,cafe.lon))return null;return 'https://map.kakao.com/link/to/'+part(cafe.name,cafe.lat,cafe.lon)}
export function matchCafe(p,query='',area='',brand=''){
 if((area&&p.area!==area)||(brand&&p.brand!==brand))return false;
 // Pasted Hangul can be canonically decomposed; normalize only the comparison.
 const searchText=value=>String(value??'').normalize('NFC').toLocaleLowerCase();
 const q=searchText(query.trim()),fields=[p.name,p.address,p.area,p.brand].map(searchText);
 const terms=q.split(/\s+/),floorTerms=terms.filter(term=>/^b?[1-9]\d?f$/.test(term));
 if(floorTerms.length){
  // The catalog's final address qualifier records the floor, not the name or pin.
  const recorded=/·\s*(지하\s*)?([1-9]\d?)\s*층\s*$/u.exec(fields[1]);
  if(floorTerms.length!==1||!recorded||(recorded[1]?'b':'')+recorded[2]+'f'!==floorTerms[0])return false;
  const remainder=terms.filter(term=>term!==floorTerms[0]).join(' ');
  return !remainder||matchCafe(p,remainder,area,brand);
 }
 if(fields.join(' ').includes(q))return true;
 const compact=q.replace(/\s+/g,''),compactFields=fields.map(field=>field.replace(/\s+/g,''));
 // Forgive spacing within a name or brand, not across unrelated fields.
 if(compactFields.some(field=>field.includes(compact)))return true;
 // A leading area qualifier can precede an exact café name or confirmed brand.
 // It is not a wildcard, an address match, or a way to choose a branch.
 const qualified=/^판교\s+(.+)$/u.exec(q)?.[1].replace(/\s+/g,'');
 if(qualified&&Array.from(qualified).length>=2&&!/^(?:판교|카페|커피|디저트|베이커리|로컬|로컬·브랜드미확인)$/u.test(qualified)&&
  (fields[1].includes('판교')||fields[2].includes('판교'))&&
  (qualified===compactFields[0]||qualified===compactFields[3]))return true;
 // People also type a venue and neighborhood/address in either order.
 // The catalog-wide '판교' alone does not identify a neighborhood or address.
 return terms.length>1&&terms.every(term=>term!=='판교'&&Array.from(term).length>=2&&compactFields.some(field=>field.includes(term)));
}
// Display-only vertical anchors. Keep the sourced horizontal point exactly as is:
// footprint coordinates in assets-v3/buildings.json are [world X, world Z].
// A containing model envelope supplies a roof height, never tenancy/floor identity.
function surfaceRingContains(x,z,ring){
 if(!Array.isArray(ring)||ring.length<3||ring.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])))return false;
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[j],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1],length2=dx*dx+dz*dz;
  const t=length2?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/length2)):0;
  if(Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<1e-7)return true;
  if((a[1]>z)!=(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }
 return inside;
}
export function cafeSurfaceAnchor(cafe,metadata){
 const marker=cafe?.marker;if(!Array.isArray(marker)||!Number.isFinite(marker[0])||!Number.isFinite(marker[2]))return null;
 const x=marker[0],z=marker[2];let top=-Infinity;
 // Baked vertical ray/triangle intersections, validated at the identical X/Z.
 // A bounding envelope can extend across an upper-floor void (e.g. Tech One).
 const surface=cafe.modelAnchor?.renderedSurface;
 if(surface?.version===1&&surface.x===x&&surface.z===z){
  const hit=metadata!==null?(surface.building||surface.ground):surface.ground;
  if(Number.isFinite(hit?.y)&&Number.isInteger(hit.triangle)&&hit.triangle>=0&&/^mesh-\d+\.bin\.gz$/.test(hit.file))return[x,hit.y,z];
 }
 // A mismatched generated record is not permission to reuse its old envelope.
 if(surface)return null;
 for(const building of Array.isArray(metadata?.buildings)?metadata.buildings:[]){
  if(!building||!Number.isFinite(building.top))continue;
  const bounds=building.bounds;if(Array.isArray(bounds)&&bounds.length===4&&bounds.every(Number.isFinite)&&(x<bounds[0]||z<bounds[1]||x>bounds[2]||z>bounds[3]))continue;
  if(!surfaceRingContains(x,z,building.footprint)||(Array.isArray(building.holes)?building.holes:[]).some(hole=>surfaceRingContains(x,z,hole)))continue;
  top=Math.max(top,building.top);
 }
 const y=Number.isFinite(top)?top:cafe.modelAnchor?.ground;
 return Number.isFinite(y)?[x,y,z]:null;
}
export const CAFE_PIN_SIZE=44,CAFE_PIN_GAP=10;
// The button's bottom is a fixed CSS-pixel gap above the projected surface.
// Its stem ends at anchorY at every camera angle and zoom, without a 3D lift.
export function cafePinLayout(point){
 const x=point.x,y=point.y-CAFE_PIN_GAP;
 return{x,y,anchorX:point.x,anchorY:point.y,gap:CAFE_PIN_GAP,left:x-CAFE_PIN_SIZE/2,right:x+CAFE_PIN_SIZE/2,top:y-CAFE_PIN_SIZE,bottom:y};
}
// Stable ordering and a final centroid merge prevent order-dependent, overlapping pins.
export function clusterPoints(items,radius=48){
 const ordered=[...items].sort((a,b)=>String(a.p?.key??'').localeCompare(String(b.p?.key??''))||a.q.x-b.q.x||a.q.y-b.q.y),groups=[];
 const center=g=>{g.x=g.items.reduce((sum,i)=>sum+i.q.x,0)/g.items.length;g.y=g.items.reduce((sum,i)=>sum+i.q.y,0)/g.items.length};
 for(const item of ordered){const group=groups.find(g=>Math.hypot(item.q.x-g.x,item.q.y-g.y)<radius);if(group){group.items.push(item);center(group)}else groups.push({x:item.q.x,y:item.q.y,items:[item]})}
 let merged=true;while(merged){merged=false;outer:for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++)if(Math.hypot(groups[i].x-groups[j].x,groups[i].y-groups[j].y)<radius){groups[i].items.push(...groups[j].items);center(groups[i]);groups.splice(j,1);merged=true;break outer}}
 return groups;
}
// Crop only a licensed, explicitly approved source rectangle. The original file is unchanged.
export function photoCropStyle(image){
 if(image?.kind!=='real'||image.cropAllowed!==true||!Array.isArray(image.crop)||image.crop.length!==4)return null;
 const [x,y,w,h]=image.crop,W=image.originalWidth,H=image.originalHeight;
 if(![x,y,w,h,W,H].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||W<=0||H<=0||x+w>W||y+h>H)return null;
 return{thumbnailWidth:(Math.min(1,w/h)*100)+'%',aspectRatio:w+' / '+h,width:(W/w*100)+'%',height:(H/h*100)+'%',left:(-x/w*100)+'%',top:(-y/h*100)+'%'};
}
