// Browser-only convenience data. No identity, contact, GPS, or network storage.
export const POCKET_KEY='pangyo-coffee-pocket-v1';
export const emptyPocket=()=>({version:1,saved:[],plans:[]});
export function cleanPocket(value,validKeys){
 const out=emptyPocket();if(!value||value.version!==1)return out;
 out.saved=[...new Set((Array.isArray(value.saved)?value.saved:[]).filter(k=>typeof k==='string'&&validKeys.has(k)))].slice(0,100);
 out.plans=(Array.isArray(value.plans)?value.plans:[]).filter(p=>p&&typeof p.id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(p.id)&&validKeys.has(p.cafeKey)&&typeof p.at==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\+09:00$/.test(p.at)&&Number.isFinite(Date.parse(p.at))&&[30,60,90].includes(p.minutes)).slice(0,20).map(p=>({id:p.id,cafeKey:p.cafeKey,at:p.at,minutes:p.minutes}));
 out.plans=out.plans.filter((p,i,a)=>a.findIndex(x=>x.id===p.id)===i);return out;
}
export function seoulPlanTime(input,now=Date.now()){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(input))throw new Error('날짜와 시간을 골라 주세요.');
 const iso=input+':00+09:00',time=Date.parse(iso);if(!Number.isFinite(time)||time<=now)throw new Error('앞으로의 시간을 골라 주세요.');
 if(time>now+366*86400000)throw new Error('1년 안의 날짜를 골라 주세요.');
 const round=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(time)).replace(' ','T');
 if(round!==input)throw new Error('올바른 날짜와 시간을 골라 주세요.');return iso;
}
export function formatPlan(at){return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric',weekday:'short',hour:'numeric',minute:'2-digit'}).format(new Date(at))}
export class PocketStore{
 constructor(storage,keys){this.storage=storage;this.keys=keys;this.value=emptyPocket();this.error='';this.load()}
 load(){try{if(!this.storage)throw Error();const raw=this.storage.getItem(POCKET_KEY);this.value=cleanPocket(raw?JSON.parse(raw):null,this.keys);this.error=''}catch{this.value=emptyPocket();this.error='이 브라우저의 저장 공간을 읽을 수 없어요.'}return this.value}
 write(next){const clean=cleanPocket(next,this.keys);try{if(!this.storage)throw Error();this.storage.setItem(POCKET_KEY,JSON.stringify(clean));this.value=clean;this.error='';return clean}catch{throw new Error('저장 공간을 사용할 수 없어 저장하지 못했어요. 브라우저 설정을 확인해 주세요.')}}
 toggle(key){if(!this.keys.has(key))throw new Error('목록에 있는 카페를 골라 주세요.');const saved=this.value.saved;if(!saved.includes(key)&&saved.length>=100)throw new Error('장소는 최대 100곳까지 저장할 수 있어요.');return this.write({...this.value,saved:saved.includes(key)?saved.filter(k=>k!==key):[key,...saved]})}
 addPlan(cafeKey,input,minutes,now=Date.now()){if(!this.keys.has(cafeKey))throw new Error('카페를 먼저 골라 주세요.');if(this.value.plans.length>=20)throw new Error('계획은 최대 20개까지 저장할 수 있어요.');if(![30,60,90].includes(minutes))throw new Error('시간을 골라 주세요.');const at=seoulPlanTime(input,now);if(this.value.plans.some(p=>p.cafeKey===cafeKey&&p.at===at))throw new Error('같은 장소와 시간의 계획이 이미 있어요.');return this.write({...this.value,plans:[{id:crypto.randomUUID(),cafeKey,at,minutes},...this.value.plans]})}
 removePlan(id){return this.write({...this.value,plans:this.value.plans.filter(p=>p.id!==id)})}
 clear(){try{if(!this.storage)throw Error();this.storage.removeItem(POCKET_KEY);this.value=emptyPocket();this.error=''}catch{throw new Error('저장 공간을 지우지 못했어요. 브라우저 설정에서 삭제해 주세요.')}}
}
