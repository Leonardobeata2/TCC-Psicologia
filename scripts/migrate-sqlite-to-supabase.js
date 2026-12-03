require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

async function main() {
  const sourcePath = process.env.SQLITE_SOURCE || process.env.DB_PATH || path.join(__dirname, '..', 'data', 'database.sqlite');
  if (sourcePath === ':memory:') throw new Error('SQLITE_SOURCE precisa apontar para um arquivo SQLite existente.');
  if (!fs.existsSync(sourcePath)) throw new Error(`Arquivo SQLite não encontrado: ${sourcePath}. Se você não tinha dados em SQLite, pule esta migração.`);
  const db = require('../server/db');
  let sqlite;
  try {
    await db.ready;
    sqlite = new Database(sourcePath, { readonly: true, fileMustExist: true });
    const data = {
      users: sqlite.prepare('SELECT * FROM users ORDER BY id').all(),
      appointments: sqlite.prepare('SELECT * FROM appointments ORDER BY id').all(),
      password_resets: sqlite.prepare('SELECT * FROM password_resets ORDER BY id').all(),
      availability_blocks: sqlite.prepare('SELECT * FROM availability_blocks ORDER BY id').all(),
    };

    await db.transaction(async (query) => {
      for (const table of Object.keys(data)) {
        const existing = await query(`SELECT COUNT(*) AS count FROM ${table}`);
        if (Number(existing.rows[0].count) !== 0) throw new Error(`A tabela ${table} no Supabase não está vazia; migração cancelada sem alterar dados.`);
      }

      for (const row of data.users) {
        await query(
          'INSERT INTO users(id,name,email,password_hash,google_id,role,email_verified,token_version,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [row.id, row.name, row.email.toLowerCase(), row.password_hash, row.google_id, row.role, row.email_verified, row.token_version, row.created_at],
        );
      }
      for (const row of data.appointments) {
        await query(
          'INSERT INTO appointments(id,user_id,name,email,phone,modality,appointment_date,appointment_time,status,reminder_sent,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          [row.id, row.user_id, row.name, row.email, row.phone, row.modality, row.appointment_date, row.appointment_time, row.status, row.reminder_sent || 0, row.created_at],
        );
      }
      for (const row of data.password_resets) {
        await query('INSERT INTO password_resets(id,user_id,token_hash,expires_at,used) VALUES($1,$2,$3,$4,$5)', [row.id, row.user_id, row.token_hash, row.expires_at, row.used]);
      }
      for (const row of data.availability_blocks) {
        await query('INSERT INTO availability_blocks(id,block_date,block_time,reason,created_at) VALUES($1,$2,$3,$4,$5)', [row.id, row.block_date, row.block_time, row.reason, row.created_at]);
      }
      for (const table of Object.keys(data)) {
        await query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM ${table}`);
      }
    });

    console.log(`Migração concluída: ${Object.values(data).reduce((sum, rows) => sum + rows.length, 0)} registros transferidos do SQLite.`);
  } finally {
    if (sqlite) sqlite.close();
    await db.close();
  }
}

main().catch((error) => {
  console.error('Falha ao migrar dados para Supabase:', error.message);
  process.exitCode = 1;
});
