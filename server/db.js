const Database = require('better-sqlite3');
const path = require('node:path');
const fs = require('node:fs');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'database.sqlite');
if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  google_id TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'patient' CHECK(role IN ('patient','admin')),
  email_verified INTEGER NOT NULL DEFAULT 0,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  modality TEXT NOT NULL CHECK(modality IN ('online','presencial')),
  appointment_date TEXT NOT NULL,
  appointment_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled','completed')),
  reminder_sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS password_resets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS availability_blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  block_date TEXT NOT NULL,
  block_time TEXT,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// ---- Migrações seguras para bancos criados por versões anteriores ----
const columns = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);

const userCols = columns('users');
if (!userCols.includes('google_id')) db.exec('ALTER TABLE users ADD COLUMN google_id TEXT');
if (!userCols.includes('email_verified')) db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
if (!userCols.includes('token_version')) db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
// Contas criadas pelo Google já têm e-mail verificado.
db.exec("UPDATE users SET email_verified = 1 WHERE google_id IS NOT NULL AND email_verified = 0");
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL');

if (!columns('appointments').includes('reminder_sent')) db.exec('ALTER TABLE appointments ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0');

if (!columns('appointments').includes('user_id')) {
  db.exec('ALTER TABLE appointments ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
}

// Bancos antigos tinham UNIQUE(date,time) na tabela inteira, impedindo reutilizar
// um horário depois de cancelar. Reconstrói a tabela e aplica unicidade apenas
// aos agendamentos que não foram cancelados.
if (db.prepare('PRAGMA index_list(appointments)').all().some((i) => i.unique && i.origin === 'u')) {
  db.exec(`
    BEGIN;
    CREATE TABLE appointments_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      modality TEXT NOT NULL CHECK(modality IN ('online','presencial')),
      appointment_date TEXT NOT NULL,
      appointment_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled','completed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO appointments_new (id,user_id,name,email,phone,modality,appointment_date,appointment_time,status,created_at)
      SELECT id,user_id,name,email,phone,modality,appointment_date,appointment_time,status,created_at FROM appointments;
    DROP TABLE appointments;
    ALTER TABLE appointments_new RENAME TO appointments;
    COMMIT;
  `);
}

if (!columns('appointments').includes('reminder_sent')) db.exec('ALTER TABLE appointments ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0');

db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_active_slot ON appointments(appointment_date, appointment_time) WHERE status != 'cancelled'");
db.exec('CREATE INDEX IF NOT EXISTS idx_appointments_user ON appointments(user_id)');
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_blocks_unique ON availability_blocks(block_date, COALESCE(block_time, ''))");

module.exports = db;
