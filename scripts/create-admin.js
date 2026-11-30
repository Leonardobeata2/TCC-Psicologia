require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../server/db');

(async () => {
  const [name, email, password] = process.argv.slice(2);
  if (!name || !email || !password || password.length < 12) {
    console.error('Uso: node scripts/create-admin.js "Nome" "email" "SenhaCom12+Caracteres"');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, 12);
  try {
    db.prepare("INSERT INTO users(name,email,password_hash,role,email_verified) VALUES(?,?,?,'admin',1)").run(name, email.toLowerCase(), hash);
    console.log('Administrador criado.');
  } catch (e) {
    console.error('Não foi possível criar (o e-mail pode já existir):', e.message);
    process.exitCode = 1;
  } finally {
    db.close();
  }
})();
