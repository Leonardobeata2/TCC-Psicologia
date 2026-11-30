// Backup consistente do SQLite usando a API online backup do better-sqlite3.
require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const db = require('../server/db');

async function main() {
  const source = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'database.sqlite');
  if (source === ':memory:' || !fs.existsSync(source)) throw new Error('Banco SQLite não encontrado. Confira DB_PATH.');
  const destinationDir = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');
  fs.mkdirSync(destinationDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destination = path.join(destinationDir, `database-${stamp}.sqlite`);
  await db.backup(destination);
  const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS || 30);
  const cutoff = Date.now() - retentionDays * 86400000;
  for (const file of fs.readdirSync(destinationDir)) {
    if (!/^database-.*\.sqlite$/.test(file)) continue;
    const full = path.join(destinationDir, file);
    if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
  }
  console.log(`Backup concluído: ${destination}`);
  db.close();
}
main().catch((error) => { console.error('Falha no backup:', error); process.exitCode = 1; });
