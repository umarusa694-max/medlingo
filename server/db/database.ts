import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { runMigrations } from './migrations.js';

export function createDatabase(customDbPath?: string): Database.Database {
  const dbPath =
    customDbPath ||
    process.env.SQLITE_DB_PATH ||
    path.resolve(process.cwd(), 'server/data/medlingo.db');

  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');
  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('busy_timeout = 5000');

  runMigrations(db);

  if (dbPath !== ':memory:') {
    try {
      fs.chmodSync(dbPath, 0o600);
    } catch {
      // Windows does not enforce POSIX 0600 file bits identically
    }
  }

  return db;
}

export const db = createDatabase();
