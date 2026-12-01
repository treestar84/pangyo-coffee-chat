import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const oldMigration = new URL('../../drizzle/0000_curious_the_twelve.sql', import.meta.url);
const oldSnapshot = new URL('../../drizzle/meta/0000_snapshot.json', import.meta.url);
const newMigration = new URL('../../drizzle/0001_large_doorman.sql', import.meta.url);
const read = path => readFileSync(path, 'utf8');

test('applied migration and its snapshot remain unchanged', () => {
  const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
  assert.equal(hash(oldMigration), '6a21659639c71200e73e67093d78260ac325330bc4932879f6ebcfc55c07d384');
  assert.equal(hash(oldSnapshot), '6c78349a1e227febaf384197920c2f4b8487acb733d0ace3a0893a1eb662fbca');
});

test('appended migration losslessly preserves notes and all dependent data', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(read(oldMigration));
  db.prepare('INSERT INTO status_notes VALUES (?,?,?,?,?,?,?)').run('note-alpha', 'author-alpha', 'station', 'walk', '이전 산책 메모', 1_800_000_000_000, 1_800_003_600_000);
  db.prepare('INSERT INTO status_notes VALUES (?,?,?,?,?,?,?)').run('note-beta', 'author-beta', 'hwarang', 'rest', '쉼터 메모', 1_800_000_030_000, 1_800_086_430_000);
  db.prepare('INSERT INTO status_reactions VALUES (?,?,?,?)').run('note-alpha', 'author-beta', 'leaf', 1_800_000_050_000);
  db.prepare('INSERT INTO status_reports VALUES (?,?,?,?)').run('note-alpha', 'author-gamma', 'privacy', 1_800_000_060_000);
  db.prepare('INSERT INTO status_blocks VALUES (?,?,?,?)').run('author-gamma', 'author-alpha', 1_800_000_060_000, 1_800_086_460_000);
  db.prepare('INSERT INTO status_rate_events VALUES (?,?,?,?)').run('rate-alpha', 'author-alpha', 'post', 1_800_000_000_000);
  assert.throws(() => db.prepare('INSERT INTO status_notes VALUES (?,?,?,?,?,?,?)').run('second-alpha', 'author-alpha', 'avenue', 'coffee', '추가 메모', 1_800_000_030_000, 1_800_003_630_000), /UNIQUE/);
  const tables = ['status_notes', 'status_reactions', 'status_reports', 'status_blocks', 'status_rate_events'];
  const before = Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()]));
  db.exec('BEGIN IMMEDIATE');
  try { db.exec(read(newMigration)); db.exec('COMMIT'); }
  catch (error) { db.exec('ROLLBACK'); throw error; }
  for (const table of tables) assert.deepEqual(db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all(), before[table], table);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  const indexes = db.prepare('PRAGMA index_list(status_notes)').all();
  assert.ok(!indexes.some(index => index.name === 'status_notes_author_id_unique'));
  assert.ok(indexes.some(index => index.name === 'status_notes_author_expiry_idx' && index.unique === 0));
  db.prepare('INSERT INTO status_notes VALUES (?,?,?,?,?,?,?)').run('second-alpha', 'author-alpha', 'avenue', 'coffee', '추가 메모', 1_800_000_030_000, 1_800_003_630_000);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM status_notes WHERE author_id=?').get('author-alpha').n, 2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM status_reactions WHERE note_id=?').get('note-alpha').n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM status_reports WHERE note_id=?').get('note-alpha').n, 1);
});
