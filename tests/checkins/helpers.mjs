import {readFileSync,readdirSync} from 'node:fs';
import {SQLiteD1} from '../status/sqlite-d1.mjs';
import {handleCheckinsRequest,viewerBinding} from '../../lib/checkins/handler.mjs';
import {CAFE_IDS} from '../../lib/plans/cafe-catalog.mjs';
import {CHECKIN_CONSENT,PROPOSAL_CONSENT} from '../../lib/checkins/core.mjs';
export const T=Date.parse('2026-11-09T10:00:00Z'),[CAFE,CAFE2,CAFE3]=[...CAFE_IDS];
export function database(t){const d=new SQLiteD1();for(const file of readdirSync(new URL('../../drizzle/',import.meta.url)).filter(x=>/^000[356789].*\.sql$/.test(x)).sort())d.sqlite.exec(readFileSync(new URL('../../drizzle/'+file,import.meta.url),'utf8'));t?.after(()=>d.close());return d;}
export async function call(d,{method='GET',path='/api/checkins',user='alice',body={},now=T,headers={},raw}={}){
  const binding=user?await viewerBinding(user,now):'';
  const r=await handleCheckinsRequest(new Request('https://site.test'+path,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(method!=='GET'?{origin:'https://site.test','content-type':'application/json','x-checkin-viewer-binding':binding}:{}),...headers},...(method!=='GET'?{body:raw??JSON.stringify(body)}:{})}),d,now);
  return {status:r.status,data:await r.json(),headers:r.headers};
}
export const key=(now=T)=>({requestId:crypto.randomUUID(),requestedAt:now});
export const checkinBody=(extra={},now=T)=>({...key(now),cafeId:CAFE,nickname:'구름 친구',consent:CHECKIN_CONSENT,...extra});
export const proposalBody=(checkinId,extra={},now=T)=>({...key(now),checkinId,nickname:'커피 친구',text:'잠깐 커피 이야기 나눌까요?',consent:PROPOSAL_CONSENT,...extra});
export const checkin=(d,extra={},opts={})=>call(d,{method:'POST',body:checkinBody(extra,opts.now??T),...opts});
export const propose=(d,id,extra={},opts={})=>call(d,{method:'POST',path:'/api/checkins/proposals',user:'bob',body:proposalBody(id,extra,opts.now??T),...opts});
export const profile=(d,keywords=['coffee'],opts={})=>call(d,{method:'POST',path:'/api/checkins/profile',body:{...key(opts.now??T),keywords},...opts});
export const action=(d,id,action,opts={})=>call(d,{method:'POST',path:`/api/checkins/proposals/${id}/${action}`,...opts});
