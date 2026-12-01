import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {T,CAFE,database,call,key,checkin} from './helpers.mjs';
import {CHECKIN_TTL} from '../../lib/checkins/core.mjs';
const migrationDir=new URL('../../drizzle/',import.meta.url);
const sql=name=>readFileSync(new URL(name,migrationDir),'utf8');
test('appended migration preserves all legacy schema and representative data byte-for-byte',t=>{
 const d=new DatabaseSync(':memory:');t.after(()=>d.close());d.exec('PRAGMA foreign_keys=ON');
 for(const f of readdirSync(migrationDir).filter(x=>/^000[0-6].*\.sql$/.test(x)).sort())d.exec(sql(f));
 d.prepare("INSERT INTO status_notes(id,author_id,area_id,status,note,created_at,expires_at,visibility) VALUES('note','alice','station','coffee','legacy',?,?,'private')").run(T,T+86400000);
 d.prepare("INSERT INTO status_reactions VALUES('note','bob','coffee',?)").run(T);
 d.prepare("INSERT INTO shared_plans VALUES('plan','alice',?, ?,30,?,?)").run(CAFE,T,T+1800000,T);
 d.prepare("INSERT INTO room_presence VALUES('alice',?,'presence','기존 별명','{}','{}',0,?,?,?)").run(CAFE,T,T,T+45000);
 d.prepare("INSERT INTO room_messages VALUES('message',?,'alice','presence','기존 별명','기존 대화',?,?)").run(CAFE,T,T+86400000);
 const before=d.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row=>({...row,rows:d.prepare(`SELECT * FROM ${row.name}`).all()}));
 d.exec(sql('0007_flawless_rawhide_kid.sql'));
 for(const table of before){assert.equal(d.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(table.name).sql,table.sql);assert.deepEqual(d.prepare(`SELECT * FROM ${table.name}`).all(),table.rows);}
 assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name LIKE 'cafe_checkin%'").get().n,8);assert.deepEqual(d.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.doesNotMatch(sql('0007_flawless_rawhide_kid.sql'),/\b(?:ALTER|DROP|DELETE|UPDATE|INSERT)\s+(?:TABLE|INTO|FROM)/i);
});
test('SQLite constraints enforce one account presence, one sender/target proposal, fixed TTL and self-contact ban',t=>{
 const d=database(t);const insert=d.sqlite.prepare('INSERT INTO cafe_checkins VALUES(?,?,?,?,?,?,?)');
 assert.throws(()=>insert.run('alice','bad',CAFE,'구름','[]',T,T+1));insert.run('alice','c1',CAFE,'구름','[]',T,T+CHECKIN_TTL);assert.throws(()=>insert.run('alice','c2',CAFE,'구름','[]',T,T+CHECKIN_TTL));
 const proposal=d.sqlite.prepare("INSERT INTO cafe_checkin_proposals VALUES(?,?,?,?,?,?,?,?,'안녕하세요','pending',?,?)");
 assert.throws(()=>proposal.run('p1','c1','alice','alice','r1',CAFE,'구름','구름',T,T+CHECKIN_TTL));
 proposal.run('p1','c1','bob','alice','r1',CAFE,'친구','구름',T,T+CHECKIN_TTL);assert.throws(()=>proposal.run('p2','c1','bob','alice','r2',CAFE,'친구','구름',T,T+CHECKIN_TTL));
});
test('cleanup is bounded and read-independent; repeated profile clear stores only one ordering fence',async t=>{
 const d=database(t),insert=d.sqlite.prepare('INSERT INTO cafe_checkins VALUES(?,?,?,?,?,?,?)');for(let i=0;i<1005;i++)insert.run('expired-'+i,crypto.randomUUID(),CAFE,'구름','[]',T-CHECKIN_TTL,T);
 assert.equal((await call(d)).data.checkins.length,0);assert.equal(d.rows('SELECT * FROM cafe_checkins').length,1005);
 assert.equal((await checkin(d)).status,201);assert.equal(d.rows('SELECT * FROM cafe_checkins WHERE expires_at<=?',T).length,5);
 for(let i=1;i<=50;i++)assert.equal((await call(d,{method:'DELETE',path:'/api/checkins/profile',body:key(T+i),now:T+i})).status,200);
 assert.equal(d.rows('SELECT * FROM cafe_checkin_state WHERE viewer_id=?','alice').length,1);assert.equal(d.rows("SELECT * FROM cafe_checkin_receipts WHERE kind='mutation'").length,0);assert.equal(d.rows('SELECT * FROM cafe_checkins WHERE expires_at<=?',T).length,5);
 await call(d,{method:'DELETE',path:'/api/checkins/profile',body:key(T+60001),now:T+60001});assert.equal(d.rows('SELECT * FROM cafe_checkins WHERE expires_at<=?',T).length,0);
});
