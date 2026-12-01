import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

// Real SQLite, with D1's prepared-statement and transactional batch contract.
export class SQLiteD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
    this.failNextBatchAt = null;
  }
  prepare(sql) { return new Prepared(this, sql); }
  async batch(statements) {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const results = statements.map((stmt, index) => {
        if (this.failNextBatchAt === index) {
          this.failNextBatchAt = null;
          throw new Error('Injected database failure');
        }
        return stmt.execute();
      });
      this.sqlite.exec('COMMIT');
      return results;
    } catch (error) { this.sqlite.exec('ROLLBACK'); throw error; }
  }
  rows(sql, ...values) { return this.sqlite.prepare(sql).all(...values); }
  close() { this.sqlite.close(); }
}
class Prepared {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Prepared(this.db, this.sql, args); }
  execute() {
    const prepared = this.db.sqlite.prepare(this.sql);
    if (prepared.columns().length) return { success: true, results: prepared.all(...this.args), meta: { changes: 0 } };
    const result = prepared.run(...this.args);
    return { success: true, results: [], meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
  }
  async all() { return this.execute(); }
  async run() { return this.execute(); }
  async first() { return this.execute().results[0] ?? null; }
}
