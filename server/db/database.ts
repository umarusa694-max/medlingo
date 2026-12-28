import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { runMigrations } from './migrations.js';

export function createDatabase(customDbPath?: string): Database.Database {
  const isVercel = Boolean(process.env.VERCEL);
  const defaultDbPath = isVercel
    ? path.join('/tmp', 'medlingo.db')
    : path.resolve(process.cwd(), 'server/data/medlingo.db');
  const dbPath =
    customDbPath ||
    process.env.SQLITE_DB_PATH ||
    defaultDbPath;

  if (isVercel && !process.env.SQLITE_DB_PATH && !customDbPath) {
    console.warn(
      '[Database] Running on Vercel without external DB: using ephemeral /tmp/medlingo.db (data resets on cold starts/redeploys).'
    );
  }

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
