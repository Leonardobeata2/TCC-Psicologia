require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../server/db');

async function main() {
  const [name, rawEmail, password] = process.argv.slice(2);
  if (!name || !rawEmail || !password || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Uso: node scripts/create-admin.js "Nome" "email" "SenhaCom12+Caracteres (máx. 72 bytes)"');
  }
  await db.ready;
  const hash = await bcrypt.hash(password, 12);
  try {
    await db.query("INSERT INTO users(name,email,password_hash,role,email_verified) VALUES($1,$2,$3,'admin',1)", [name.trim(), rawEmail.trim().toLowerCase(), hash]);
    console.log('Administrador criado.');
  } catch (error) {
    if (error?.code === '23505') throw new Error('Este e-mail já possui cadastro.');
    throw error;
  }
}

main()
  .catch((error) => {
    console.error('Não foi possível criar o administrador:', error.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
