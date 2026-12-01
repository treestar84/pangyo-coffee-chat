import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const baseline={
  "drizzle/0000_curious_the_twelve.sql": "6a21659639c71200e73e67093d78260ac325330bc4932879f6ebcfc55c07d384",
  "drizzle/0001_large_doorman.sql": "799024ecda8c37dfa8ce2458a5b83829dddc35ed36bde9dcb432879bfdde308c",
  "drizzle/0002_fuzzy_quasimodo.sql": "c835e059bb119b90e6b64d5443c23c6b8ada8cb0f60ce4cad50ff7d439eb0d96",
  "drizzle/0003_busy_spencer_smythe.sql": "0fdb9af56f162c1b1ad02f25eb152c1a1f786cfc3ed8bfedfab02089fce4da09",
  "drizzle/0004_high_lifeguard.sql": "17007117334d7ff94516ba4a55b439b1e608cd1eebedf46c98e3aca0bbcc7318",
  "drizzle/meta/0000_snapshot.json": "6c78349a1e227febaf384197920c2f4b8487acb733d0ace3a0893a1eb662fbca",
  "drizzle/meta/0001_snapshot.json": "c0f092ce8dc0f3f88ecf76bd1d6e2293400bd8cac40bf864b1280d6c4cf262a9",
  "drizzle/meta/0002_snapshot.json": "d01129a00cebee163bc767f93d5e99c31a04e4d4a9f43ea037dd25be9bb833b2",
  "drizzle/meta/0003_snapshot.json": "a3cb7663e0d34bc1b914dc17a4bf5292b15c7b9653a0f6cfe7ee4edb6131262b",
  "drizzle/meta/0004_snapshot.json": "e051f40e75436c23dc9020675313dd1fdea1db18dcfc1edb8a9d1c3506f7b69c"
};
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('all five existing applied migrations and snapshots retain exact baseline hashes',()=>{for(const [path,expected] of Object.entries(baseline))assert.equal(createHash('sha256').update(read(path)).digest('hex'),expected,path);});
test('appended room migrations preserve seeded notes/plans, moderation, ownership, dates and private defaults',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON');
  for(const name of Object.keys(baseline).filter(p=>p.endsWith('.sql')))db.exec(read(name));
  db.prepare('INSERT INTO status_notes(id,author_id,area_id,status,note,created_at,expires_at,building_id) VALUES(?,?,?,?,?,?,?,?)').run('legacy-note','private-owner','station','coffee','기존 비공개 메모',100000,3700000,'official-building');
  db.prepare('INSERT INTO status_notes(id,author_id,area_id,status,note,created_at,expires_at,visibility) VALUES(?,?,?,?,?,?,?,?)').run('public-note','other-owner','hwarang','rest','기존 공유 메모',100000,86500000,'site');
  db.prepare('INSERT INTO status_reactions VALUES(?,?,?,?)').run('legacy-note','friend','coffee',110000);
  db.prepare('INSERT INTO status_reports VALUES(?,?,?,?)').run('public-note','reporter','privacy',120000);
  db.prepare('INSERT INTO status_blocks VALUES(?,?,?,?)').run('reporter','other-owner',120000,86520000);
  db.prepare('INSERT INTO status_rate_events VALUES(?,?,?,?)').run('rate-1','private-owner','post',100000);
  db.prepare('INSERT INTO shared_plans VALUES(?,?,?,?,?,?,?)').run('plan-1','private-owner','official-bluebottle-pangyo',2000000,60,5600000,100000);
  db.prepare('INSERT INTO shared_plan_reports VALUES(?,?,?,?)').run('plan-1','reporter','spam',120000);
  db.prepare('INSERT INTO shared_plan_rates VALUES(?,?,?,?)').run('plan-rate-1','private-owner','post',100000);
  const tables=['status_notes','status_reactions','status_reports','status_blocks','status_rate_events','shared_plans','shared_plan_reports','shared_plan_rates'];
  const before=Object.fromEntries(tables.map(name=>[name,db.prepare(`SELECT * FROM ${name} ORDER BY 1`).all()]));
  db.exec('BEGIN IMMEDIATE');try {db.exec(read('drizzle/0005_goofy_madame_hydra.sql'));db.exec(read('drizzle/0006_tidy_unus.sql'));db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  for(const name of tables)assert.deepEqual(db.prepare(`SELECT * FROM ${name} ORDER BY 1`).all(),before[name],name);
  assert.equal(db.prepare('SELECT visibility FROM status_notes WHERE id=?').get('legacy-note').visibility,'private');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name LIKE 'room_%'").get().n,6);
  assert.ok(db.prepare('PRAGMA index_list(room_receipts)').all().some(i=>i.name==='room_receipts_cafe_rate_idx'));
});
test('journal extends old ordered migration history, with only room-only SQL appended',()=>{
  const journal=JSON.parse(read('drizzle/meta/_journal.json'));assert.deepEqual(journal.entries.slice(0,5).map(x=>x.tag),Object.keys(baseline).filter(x=>x.endsWith('.sql')).map(x=>x.replace(/^drizzle\/|\.sql$/g,'')));
  for(const name of ['drizzle/0005_goofy_madame_hydra.sql','drizzle/0006_tidy_unus.sql']){const sql=read(name);assert.ok(!/\b(?:DROP|ALTER|DELETE|UPDATE|INSERT)\b/i.test(sql.replace(/ON UPDATE no action|ON DELETE cascade/g,'')));assert.ok(!/\b(?:status_|shared_)/.test(sql));}
});
