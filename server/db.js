const fs = require('node:fs');
const path = require('node:path');
const { Pool, types } = require('pg');
const config = require('./config');

types.setTypeParser(1082, (value) => value);

let pool;
let closeTestDatabase = null;
if (config.isTest) {
  const { newDb } = require('pg-mem');
  const memoryDb = newDb();
  const adapter = memoryDb.adapters.createPg();
  pool = new adapter.Pool();
  closeTestDatabase = () => pool.end();
} else {
  if (!config.databaseUrl) throw new Error('Defina DATABASE_URL com a string de conexão PostgreSQL do Supabase.');
  const url = new URL(config.databaseUrl);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('DATABASE_URL precisa ser uma URL PostgreSQL válida.');
  let caCertificate;
  if (config.databaseCaCert) {
    let certificateStat;
    try {
      certificateStat = fs.statSync(config.databaseCaCert);
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('DATABASE_CA_CERT não aponta para um arquivo existente. Informe o caminho completo do certificado raiz.');
      throw error;
    }
    if (!certificateStat.isFile()) throw new Error('DATABASE_CA_CERT aponta para uma pasta. Informe o caminho completo do arquivo de certificado .crt ou .pem.');
    caCertificate = fs.readFileSync(config.databaseCaCert, 'utf8');
  }
  const ssl = config.databaseSsl
    ? {
      rejectUnauthorized: true,
      ...(caCertificate ? { ca: caCertificate } : {}),
    }
    : false;
  pool = new Pool({
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    ssl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
}
pool.on('error', (error) => console.error('Erro inesperado na conexão PostgreSQL:', error));

const ready = (async () => {
  if (config.isTest) {
    const schema = fs.readFileSync(path.join(__dirname, 'migrations', '001_initial.sql'), 'utf8');
    await pool.query(schema);
  } else {
    try {
      await pool.query('SELECT 1');
    } catch (error) {
      if (error.code === 'SELF_SIGNED_CERT_IN_CHAIN' || error.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
        throw new Error('Certificado TLS do PostgreSQL não confiável. Baixe o certificado raiz do Supabase e configure DATABASE_CA_CERT.', { cause: error });
      }
      throw error;
    }
  }
})();

async function query(text, values = []) {
  await ready;
  const result = await pool.query(text, values);
  result.rows = result.rows.map((row) => Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      value instanceof Date && key.endsWith('_date') ? value.toISOString().slice(0, 10) : value,
    ]),
  ));
  return result;
}

async function one(text, values = []) {
  const result = await query(text, values);
  return result.rows[0] || null;
}

async function many(text, values = []) {
  const result = await query(text, values);
  return result.rows;
}

async function transaction(work) {
  await ready;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work((text, values = []) => client.query(text, values));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function close() {
  if (closeTestDatabase) await closeTestDatabase();
  else await pool.end();
}

module.exports = { query, one, many, transaction, ready, close };
