require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Defina DATABASE_URL do Supabase.');
  const url = new URL(process.env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('DATABASE_URL precisa ser uma URL PostgreSQL.');

  const destinationDir = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');
  fs.mkdirSync(destinationDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destination = path.join(destinationDir, `supabase-${stamp}.dump`);
  const temporary = `${destination}.tmp`;
  const env = {
    ...process.env,
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGSSLMODE: url.searchParams.get('sslmode') || 'require',
  };

  try {
    await new Promise((resolve, reject) => {
      const child = spawn('pg_dump', [
        '--format=custom', '--no-owner', '--no-acl', '--file', temporary,
      ], { env, stdio: 'inherit' });
      child.once('error', reject);
      child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`pg_dump terminou com código ${code}.`)));
    });
  } catch (error) {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    throw error;
  }
  fs.renameSync(temporary, destination);

  const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS || 30);
  if (!Number.isFinite(retentionDays) || retentionDays < 1) throw new Error('BACKUP_RETENTION_DAYS deve ser positivo.');
  const cutoff = Date.now() - retentionDays * 86400000;
  for (const file of fs.readdirSync(destinationDir)) {
    if (!/^supabase-.*\.dump$/.test(file)) continue;
    const full = path.join(destinationDir, file);
    if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
  }
  console.log(`Backup Supabase concluído: ${destination}`);
}

main().catch((error) => {
  console.error('Falha no backup Supabase:', error.message);
  process.exitCode = 1;
});
