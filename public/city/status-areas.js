// Fixed public-neighborhood catalog. These centers are not visitor coordinates.
export const AREAS=[
 {id:'station',world:[2310.100,155,68.789],name:'판교역 일대',lat:37.3948,lon:127.1111,view:'station',radius:700},
 {id:'avenue',world:[2533.469,145,-206.463],name:'아브뉴프랑 일대',lat:37.39732,lon:127.11356,view:'avenue',radius:600},
 {id:'hwarang',world:[1757.238,135,-267.759],name:'화랑공원 일대',lat:37.397732,lon:127.104781,view:'hwarang_park',radius:700},
 {id:'museum',world:[978.228,155,-634.108],name:'판교역사공원·박물관 일대',lat:37.400891,lon:127.095901,view:'community-museum',radius:650},
 {id:'west_park',world:[-1168.266,190,460.283],name:'운중공원 일대',lat:37.390639,lon:127.071915,view:'community-west_park',radius:700},
 {id:'naksaeng',world:[1882.014,250,945.439],name:'낙생대공원 일대',lat:37.386825,lon:127.106465,view:'community-naksaeng',radius:800}
];
export const STATUSES={walk:'🌿 산책 중',rest:'☁ 잠깐 쉬는 중',coffee:'☕ 커피 한 잔',explore:'✦ 둘러보는 중'};
export function nearestArea(latitude,longitude,accuracy){
 if(![latitude,longitude,accuracy].every(Number.isFinite)||accuracy<0||accuracy>1000)return null;
 const rad=Math.PI/180;let best=null,distance=Infinity;
 for(const area of AREAS){const dLat=(area.lat-latitude)*rad,dLon=(area.lon-longitude)*rad;const a=Math.sin(dLat/2)**2+Math.cos(latitude*rad)*Math.cos(area.lat*rad)*Math.sin(dLon/2)**2;const d=6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));if(d<distance){best=area;distance=d}}
 return best&&distance<=best.radius?best:null;
}
