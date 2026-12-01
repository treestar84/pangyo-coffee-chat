// Local-only QA transport fixture. Never include in production.
function mock(){
 const original=fetch.bind(window);let n=80,guest=false,delay=false,fail=false,held=[],messages=[];
 const avatar={color:'mint',hair:'short',accessory:'none'},pose={x:0,z:17,rotation:0,action:'idle',zoneId:'plaza',zoneEpoch:0};
 const msg=(i,own=false,text)=>({id:'fixture-'+i,presenceId:own?'fixture-self':'fixture-peer',label:own?'테스트 나':'이웃 '+i%9,own,text:text||['점심 먹고 잠깐 산책했어요.','공부하다 쉬러 왔어요 ☕','이 지역에서 같이 이야기를 나눠요.\n줄바꿈도 읽기 편한지 확인합니다.','긴 글과 주소 확인 https://example.test/very-long-path-without-spaces-and-more-text'][i%4],createdAt:Date.now()-100000+i*100,expiresAt:Date.now()+86400000});
 messages=Array.from({length:80},(_,i)=>msg(i,i%11===0));
 window.fixture={append(){messages.push(msg(++n));messages=messages.slice(-80)},guest(){guest=true},delay(){delay=true},release(){delay=false;for(const release of held)release();held=[]},fail(){fail=!fail},summary(){const d=document,l=d.querySelector('#chatMessages');return {rows:l.children.length,top:l.scrollTop,height:l.clientHeight,scrollHeight:l.scrollHeight,unread:d.querySelector('#unreadBadge').textContent,latest:d.querySelector('#chatLatest').hidden,focus:d.activeElement?.id,composer:d.querySelector('#chatDock').getBoundingClientRect().toJSON(),panel:d.querySelector('#chatPanel').getBoundingClientRect().toJSON(),overflow:d.documentElement.scrollWidth>innerWidth}}};
 window.fetch=async(url,options={})=>{
 if(!String(url).startsWith('/api/rooms/'))return original(url,options);
 const path=String(url),body=JSON.parse(options.body||'{}'),reply=(data,status=200)=>Promise.resolve(new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}}));
 if(guest)return reply({error:'로그인이 필요해요.',code:'unauthorized'},401);
 if(path.endsWith('/messages')&&options.method==='POST'){if(delay)await new Promise(r=>held.push(r));if(fail)return reply({error:'fixture 전송 실패'},503);const m=msg(++n,true,body.text);messages.push(m);messages=messages.slice(-80);return reply({message:m})}
 if(path.includes('/messages/')&&options.method==='DELETE'){messages=messages.filter(m=>!path.endsWith(m.id));return reply({ok:true})}
 const region=path.split('/')[3].split('?')[0];
 const self={id:'fixture-self',label:'테스트 나',own:true,avatar,pose,seq:body.seq||0,expiresAt:Date.now()+600000};
 if(body.pose)Object.assign(pose,body.pose);if(body.avatar)Object.assign(avatar,body.avatar);
 return reply({cafeId:region,sessionId:'fixture-self',self,participants:[self,{...self,id:'fixture-peer',label:'테스트 이웃',own:false}],messages,occupancy:2,serverTime:Date.now(),pollAfterMs:2000,expiresAt:Date.now()+600000,pose,avatar,seq:body.seq||0});
 };
}
mock();
