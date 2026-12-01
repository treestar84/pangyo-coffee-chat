import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleCheckinsRequest,viewerBinding} from '../../lib/checkins/handler.mjs';
import {CHECKIN_TTL,RECEIPT_TTL,BLOCK_TTL,PROFILE_TTL,KEYWORD_OPTIONS} from '../../lib/checkins/core.mjs';
import {T,CAFE,CAFE2,CAFE3,database,call,key,checkinBody,proposalBody,checkin,propose,profile,action} from './helpers.mjs';
const ok=(r,status=200)=>assert.equal(r.status,status,JSON.stringify(r.data));
const getProposals=(d,user,now=T)=>call(d,{path:'/api/checkins/proposals',user,now});

test('authenticated check-in shares only explicit nickname, café, keywords; own record and no identity leakage',async t=>{
 const d=database(t);ok(await profile(d));const c=await checkin(d,{}, {now:T+1});ok(c,201);assert.equal(c.data.checkin.expiresAt,T+1+CHECKIN_TTL);assert.deepEqual(c.data.checkin.keywords,['coffee']);
 const b=await call(d,{user:'bob'});ok(b);assert.equal(b.data.checkins[0].own,false);assert.equal(b.data.ownCheckin,null);assert.deepEqual(Object.keys(b.data.checkins[0]).sort(),['id','cafeId','nickname','keywords','createdAt','expiresAt','own'].sort());assert.doesNotMatch(JSON.stringify(b.data),/alice|authorId|viewerId|senderId|recipientId|email|latitude|longitude/);assert.match(b.headers.get('cache-control'),/no-store/);
 const a=await call(d);assert.equal(a.data.ownCheckin.id,c.data.checkin.id);ok(await call(d,{method:'DELETE',path:'/api/checkins/'+c.data.checkin.id,user:'bob'}),404);ok(await call(d,{method:'DELETE',path:'/api/checkins/'+c.data.checkin.id,now:T+2}));assert.equal((await call(d)).data.ownCheckin,null);
});
test('all failed auth, binding, CSRF, schema validations perform zero DB calls',async()=>{
 let count=0;const d={prepare(){count++;throw Error('DB must not run');},batch(){count++;throw Error('DB must not run');}};
 for(const options of [{user:null},{user:'bad id'},{method:'POST',body:checkinBody(),headers:{origin:'https://evil.test'}},{method:'POST',body:checkinBody(),headers:{'x-checkin-viewer-binding':''}},{method:'POST',body:checkinBody(),user:'bob',headers:{'x-checkin-viewer-binding':await viewerBinding('alice',T)}},{method:'POST',body:checkinBody({gps:[1,2]})},{method:'POST',body:checkinBody({consent:false})},{method:'POST',body:checkinBody({cafeId:'virtual-cafe'})},{method:'POST',body:checkinBody(),headers:{'content-type':'text/plain'}},{method:'POST',raw:'x'.repeat(2049)},{method:'POST',raw:'['},{path:'/api/checkins?latitude=37'},{method:'PATCH',body:{}}]) {const r=await call(d,options);assert.ok([400,401,403,405,409,413,415].includes(r.status),JSON.stringify(r.data));}
 assert.equal(count,0);
});
test('actor binding is private, changes by actor and UTC day, and never authenticates a request',async t=>{
 const d=database(t),a=await call(d),b=await call(d,{user:'bob'});assert.notEqual(a.data.viewerBinding,b.data.viewerBinding);assert.notEqual(await viewerBinding('alice',T),await viewerBinding('alice',T+86400000));
 ok(await call(d,{method:'POST',body:checkinBody(),user:'bob',headers:{'x-checkin-viewer-binding':a.data.viewerBinding}}),409);assert.equal(d.rows('SELECT * FROM cafe_checkins').length,0);ok(await call(d,{method:'POST',body:checkinBody(),user:null,headers:{'x-checkin-viewer-binding':a.data.viewerBinding}}),401);
});
test('one active check-in, fixed lifetime, same café and exact retries never renew; switch retires proposals',async t=>{
 const d=database(t),body=checkinBody(),c=await call(d,{method:'POST',body});ok(c,201);const p=await propose(d,c.data.checkin.id);ok(p,201);
 const retry=await call(d,{method:'POST',body,now:T+1000});ok(retry);assert.deepEqual(retry.data.checkin,c.data.checkin);
 const same=await checkin(d,{nickname:'다른 별명'}, {now:T+2000});ok(same);assert.deepEqual(same.data.checkin,c.data.checkin);
 const next=await checkin(d,{cafeId:CAFE2},{now:T+3000});ok(next,201);assert.equal(d.rows('SELECT * FROM cafe_checkins').length,1);assert.equal((await getProposals(d,'alice')).data.received.length,0);assert.equal(d.rows('SELECT * FROM cafe_checkin_proposals').length,0);
 ok(await call(d,{method:'POST',body,now:T+4000}),409);assert.equal((await call(d)).data.ownCheckin.id,next.data.checkin.id);
});
test('out-of-order first check-in delivery cannot rewind a newer choice or a withdrawal',async t=>{
 const d=database(t),old=checkinBody({cafeId:CAFE},T),newer=checkinBody({cafeId:CAFE2},T+1000);const c=await call(d,{method:'POST',body:newer,now:T+2000});ok(c,201);ok(await call(d,{method:'POST',body:old,now:T+3000}),409);
 ok(await call(d,{method:'DELETE',path:'/api/checkins/'+c.data.checkin.id,now:T+4000}));ok(await call(d,{method:'POST',body:checkinBody({cafeId:CAFE3},T+3500),now:T+5000}),409);assert.equal((await call(d)).data.ownCheckin,null);
});
test('new-request age is bounded; exact retries cannot resurrect even after receipt cleanup',async t=>{
 const d=database(t),body=checkinBody();const c=await call(d,{method:'POST',body});ok(c,201);ok(await call(d,{method:'POST',body,now:T+CHECKIN_TTL}),409);ok(await call(d,{method:'POST',body,now:T+RECEIPT_TTL+1}),409);assert.equal(d.rows('SELECT * FROM cafe_checkins').length,0);
 ok(await checkin(d,{requestedAt:T-120001}),409);ok(await checkin(d,{requestedAt:T+30001}),409);ok(await checkin(d,{requestedAt:T+30000}),201);
});
test('strict controlled profile, no retroactive expansion; delete strips active keywords and cannot rewind newer saves',async t=>{
 const d=database(t);for(const keywords of [['unknown'],['coffee','coffee'],KEYWORD_OPTIONS.slice(0,6).map(x=>x.id),'coffee'])ok(await profile(d,keywords),400);
 ok(await profile(d,['coffee','books']));const c=(await checkin(d,{}, {now:T+1})).data.checkin;assert.deepEqual(c.keywords,['books','coffee']);ok(await profile(d,['music'],{now:T+2}));assert.deepEqual((await call(d)).data.ownCheckin.keywords,['books','coffee']);
 const clear={...key(T+3)};ok(await call(d,{method:'DELETE',path:'/api/checkins/profile',body:clear,now:T+3}));assert.deepEqual((await call(d)).data.ownCheckin.keywords,[]);
 const later={...key(T+4),keywords:['design']};ok(await call(d,{method:'POST',path:'/api/checkins/profile',body:later,now:T+4}));const replay=await call(d,{method:'DELETE',path:'/api/checkins/profile',body:clear,now:T+5});ok(replay);assert.deepEqual(replay.data.keywords,['design']);assert.equal(replay.data.applied,false);
 ok(await call(d,{method:'POST',path:'/api/checkins/profile',body:{...key(T+2),keywords:['books']},now:T+5}),409);assert.deepEqual((await call(d,{path:'/api/checkins/profile',user:'bob'})).data.keywords,[]);
 const p=await call(d,{path:'/api/checkins/profile',now:T+4+PROFILE_TTL});assert.deepEqual(p.data.keywords,[]);
});
test('two-party inbox, foreign mutation IDOR, self and full-DM scope rejected',async t=>{
 const d=database(t),c=(await checkin(d)).data.checkin;ok(await propose(d,c.id,{}, {user:'alice'}),404);const p=await propose(d,c.id);ok(p,201);
 assert.equal((await getProposals(d,'alice')).data.received[0].id,p.data.proposal.id);assert.equal((await getProposals(d,'bob')).data.sent[0].requestId,p.data.proposal.requestId);assert.deepEqual((await getProposals(d,'charlie')).data.received,[]);assert.deepEqual((await getProposals(d,'charlie')).data.sent,[]);
 for(const a of ['decline','delete','report','block','withdraw'])ok(await action(d,p.data.proposal.id,a,{user:'charlie',body:a==='report'?{reason:'spam'}:{}}),404);
 ok(await action(d,p.data.proposal.id,'withdraw',{user:'alice'}),404);ok(await action(d,p.data.proposal.id,'decline',{user:'bob'}),404);assert.equal(d.rows('SELECT text FROM cafe_checkin_proposals')[0].text,p.data.proposal.text);
 for(const extra of [{text:'x'.repeat(141)},{text:'<script>alert(1)</script>'},{text:'010-1234-5678'},{text:'١٢٣٤٥٦٧٨٩٠'},{text:'https://evil.test'},{text:'hello\nthere'},{threadId:'new'},{consent:false}])ok(await propose(d,c.id,extra),400);
 ok(await call(d,{method:'POST',path:'/api/checkins/proposals/'+p.data.proposal.id+'/accept'}),404);
});
test('concurrent duplicates are idempotent, changed payload conflicts, and new IDs cannot reset one-off contact limit',async t=>{
 const d=database(t),body=checkinBody();const cs=await Promise.all([call(d,{method:'POST',body}),call(d,{method:'POST',body})]);assert.deepEqual(cs.map(x=>x.status).sort(),[200,201]);const id=cs[0].data.checkin.id,pbody=proposalBody(id);
 const ps=await Promise.all([call(d,{method:'POST',path:'/api/checkins/proposals',user:'bob',body:pbody}),call(d,{method:'POST',path:'/api/checkins/proposals',user:'bob',body:pbody})]);assert.deepEqual(ps.map(x=>x.status).sort(),[200,201]);const pid=ps[0].data.proposal.id;
 ok(await call(d,{method:'POST',path:'/api/checkins/proposals',user:'bob',body:{...pbody,text:'다른 제안'}}),409);ok(await action(d,pid,'decline'));assert.equal(d.rows('SELECT text FROM cafe_checkin_proposals')[0].text,'');assert.equal((await getProposals(d,'bob')).data.sent[0].status,'declined');ok(await propose(d,id),409);const retry=await call(d,{method:'POST',path:'/api/checkins/proposals',user:'bob',body:pbody,now:T+1000});ok(retry);assert.equal(retry.data.proposal.status,'declined');assert.equal(retry.data.proposal.text,'');
});
test('recipient delete/report and sender withdraw remove text; replay and new key cannot revive',async t=>{
 for(const actionName of ['delete','report','withdraw']){const d=database(t),c=(await checkin(d)).data.checkin,body=proposalBody(c.id);const p=await call(d,{method:'POST',path:'/api/checkins/proposals',user:'bob',body});ok(p,201);ok(await action(d,p.data.proposal.id,actionName,{user:actionName==='withdraw'?'bob':'alice',body:actionName==='report'?{reason:'harassment'}:{}}));assert.equal(d.rows('SELECT text FROM cafe_checkin_proposals')[0].text,'');assert.equal((await getProposals(d,'alice')).data.received.length,0);assert.equal((await getProposals(d,'bob')).data.sent.length,0);ok(await call(d,{method:'POST',path:'/api/checkins/proposals',user:'bob',body}),409);ok(await propose(d,c.id),409);}
});
test('blocks are symmetric across this feature, expire30d, and do not renew on retry',async t=>{
 const d=database(t),a=(await checkin(d)).data.checkin,b=(await checkin(d,{}, {user:'bob'})).data.checkin;const p=(await propose(d,a.id)).data.proposal;
 const blocked=await call(d,{method:'POST',path:`/api/checkins/${b.id}/block`});ok(blocked);assert.equal(blocked.data.expiresAt,T+BLOCK_TTL);assert.equal((await call(d)).data.checkins.length,1);assert.equal((await call(d,{user:'bob'})).data.checkins.length,1);assert.equal((await getProposals(d,'alice')).data.received.length,0);assert.equal(d.rows('SELECT text FROM cafe_checkin_proposals WHERE id=?',p.id)[0].text,'');
 ok(await propose(d,b.id,{}, {user:'alice'}),404);ok(await propose(d,a.id),404);const retry=await call(d,{method:'POST',path:`/api/checkins/${b.id}/block`,now:T+1000});ok(retry);assert.equal(retry.data.expiresAt,blocked.data.expiresAt);assert.equal(d.rows('SELECT * FROM status_blocks').length,0);
});
test('expiry independently protects feed, inbox, actions and retries even without cleanup',async t=>{
 const d=database(t),c=(await checkin(d)).data.checkin,p=(await propose(d,c.id)).data.proposal;const batch=d.batch.bind(d);d.batch=async stmts=>stmts[0].sql.startsWith('INSERT OR IGNORE INTO cafe_checkin_maintenance')?[]:batch(stmts);
 const expired=await call(d,{now:c.expiresAt});assert.equal(expired.data.checkins.length,0);assert.equal((await getProposals(d,'alice',c.expiresAt)).data.received.length,0);ok(await action(d,p.id,'delete',{now:c.expiresAt}),404);ok(await propose(d,c.id,{}, {now:c.expiresAt}),404);assert.equal(d.rows('SELECT * FROM cafe_checkins').length,1);
});
test('sender3/10min and10/day quotas, checkin recipient40 cap; owner safety actions ignore mutation cap',async t=>{
 const d=database(t),targets=[];for(let i=0;i<12;i++)targets.push((await checkin(d,{}, {user:'target'+i})).data.checkin.id);
 for(let i=0;i<3;i++)ok(await propose(d,targets[i]),201);ok(await propose(d,targets[3]),429);
 for(let i=3;i<10;i++)ok(await propose(d,targets[i],{}, {now:T+(Math.floor(i/3))*600001}),201);ok(await propose(d,targets[10],{}, {now:T+2400004}),429);
 const c=(await checkin(d)).data.checkin;for(let i=0;i<40;i++)ok(await propose(d,c.id,{}, {user:'sender'+i}),201);ok(await propose(d,c.id,{}, {user:'sender40'}),429);
 const insert=d.sqlite.prepare("INSERT INTO cafe_checkin_receipts VALUES(?,?,'mutation',?,'',?)");for(let i=0;i<30;i++)insert.run('alice',crypto.randomUUID(),crypto.randomUUID(),T);
 const first=(await getProposals(d,'alice')).data.received[0];ok(await action(d,first.id,'delete'));ok(await call(d,{method:'DELETE',path:'/api/checkins/profile',body:key(T+1),now:T+1}));ok(await call(d,{method:'DELETE',path:'/api/checkins/'+c.id,now:T+2}));
});
test('deferred expired block can be replaced by new intentional block without extending live blocks',async t=>{
 const d=database(t),c=(await checkin(d)).data.checkin;d.sqlite.prepare('INSERT INTO cafe_checkin_blocks VALUES(?,?,?,?)').run('bob','alice',T-BLOCK_TTL,T-1);const batch=d.batch.bind(d);d.batch=async stmts=>stmts[0].sql.startsWith('INSERT OR IGNORE INTO cafe_checkin_maintenance')?[]:batch(stmts);const r=await call(d,{method:'POST',path:`/api/checkins/${c.id}/block`,user:'bob'});ok(r);assert.equal(r.data.expiresAt,T+BLOCK_TTL);
});
test('feed truncation always includes own checkin, with truthful hasMore',async t=>{
 const d=database(t),own=(await checkin(d)).data.checkin;const insert=d.sqlite.prepare('INSERT INTO cafe_checkins VALUES(?,?,?,?,?,?,?)');for(let i=0;i<205;i++)insert.run('user-'+i,crypto.randomUUID(),CAFE,'방문자','[]',T+1,T+1+CHECKIN_TTL);const r=await call(d);assert.equal(r.data.checkins.length,200);assert.equal(r.data.hasMore,true);assert.equal(r.data.checkins[0].id,own.id);assert.equal(r.data.ownCheckin.id,own.id);
});
test('transaction failure rolls back receipt, switch, and proposal; retry cannot report false success',async t=>{
 const d=database(t),c=(await checkin(d)).data.checkin;const batch=d.batch.bind(d);d.batch=async stmts=>{if(stmts.some(s=>s.sql.startsWith('INSERT INTO cafe_checkins')))d.failNextBatchAt=2;return batch(stmts);};ok(await checkin(d,{cafeId:CAFE2},{now:T+1000}),503);assert.equal((await call(d)).data.ownCheckin.id,c.id);assert.equal(d.rows("SELECT * FROM cafe_checkin_receipts WHERE kind='checkin'").length,1);
});

test('a stale end from another view of the same account cannot remove a newer check-in',async t=>{
 const d=database(t);
 const prev=(await checkin(d)).data.checkin;
 const next=(await checkin(d,{cafeId:CAFE2},{now:T+1000})).data.checkin;
 const stale=await call(d,{method:'DELETE',path:'/api/checkins/'+prev.id,now:T+2000});
 ok(stale,404);assert.equal(stale.data.code,'not_found');
 assert.equal((await call(d,{now:T+2000})).data.ownCheckin.id,next.id);
});

test('observed prior check-in constrains replacement atomically without changing exact retries',async t=>{
 const db=database(t),first=(await checkin(db)).data.checkin;
 const changed=(await checkin(db,{cafeId:CAFE2},{now:T+1000})).data.checkin;
 const stale=checkinBody({cafeId:CAFE3,expectedOwnCheckinId:first.id},T+2000);
 const rejected=await call(db,{method:'POST',body:stale,now:T+2000});ok(rejected,409);
 assert.equal(rejected.data.code,'checkin_changed');
 assert.equal((await call(db,{now:T+2000})).data.ownCheckin.id,changed.id);
 assert.equal(db.rows('SELECT request_id FROM cafe_checkin_receipts').some(r=>r.request_id===stale.requestId),false);
 ok(await checkin(db,{cafeId:CAFE3,expectedOwnCheckinId:'arbitrary'},{now:T+2001}),400);
 const body=checkinBody({cafeId:CAFE3,expectedOwnCheckinId:changed.id},T+3000);
 const landed=await call(db,{method:'POST',body,now:T+3000});ok(landed,201);
 const replay=await call(db,{method:'POST',body,now:T+3100});ok(replay,200);
 assert.deepEqual(replay.data.checkin,landed.data.checkin);
 assert.equal(db.rows('SELECT request_id FROM cafe_checkin_receipts').filter(r=>r.request_id===body.requestId).length,1);
});

test('profile revision never changes a same-café receipt or an exact replay',async t=>{
 const db=database(t);
 const firstProfile=await profile(db,['coffee'],{now:T});ok(firstProfile);
 const body=checkinBody({expectedOwnCheckinId:null,expectedProfileRevision:firstProfile.data.checkinProfileRevision},T+100);
 const active=await call(db,{method:'POST',body,now:T+100});ok(active,201);
 const updated=await profile(db,['music'],{now:T+200});ok(updated);
 assert.notEqual(updated.data.checkinProfileRevision,firstProfile.data.checkinProfileRevision);
 const retry=await call(db,{method:'POST',body,now:T+300});ok(retry,200);
 assert.deepEqual(retry.data.checkin,active.data.checkin);
 const same=await checkin(db,{expectedOwnCheckinId:active.data.checkin.id,expectedProfileRevision:firstProfile.data.checkinProfileRevision},{now:T+400});ok(same,200);
 assert.deepEqual(same.data.checkin,active.data.checkin);
 ok(await checkin(db,{cafeId:CAFE2,expectedProfileRevision:'corrupt'},{now:T+500}),400);
 const publicPeer=await call(db,{user:'bob',now:T+600});ok(publicPeer);
 assert.equal(Object.hasOwn(publicPeer.data.checkins[0],'checkinProfileRevision'),false);
 assert.deepEqual(publicPeer.data.checkins[0].keywords,['coffee']);
});
