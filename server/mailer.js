const config = require('./config');

// Envio de e-mail via SMTP (nodemailer). Sem SMTP configurado, nada é enviado:
// em desenvolvimento o conteúdo vai para o terminal; em produção apenas um aviso.
let transporter = null;
if (config.mail.host) {
  try {
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.port === 465,
      auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined,
    });
  } catch (error) {
    console.warn('SMTP_HOST definido, mas o pacote "nodemailer" não está instalado. Execute npm install.');
  }
}

const outbox = []; // usado pelos testes automatizados

async function sendMail({ to, subject, text }) {
  if (!to) return false;
  if (config.isTest) { outbox.push({ to, subject, text }); return true; }
  if (!transporter) {
    if (!config.isProduction) console.log(`[E-MAIL não enviado — SMTP não configurado]\nPara: ${to}\nAssunto: ${subject}\n${text}\n`);
    return false;
  }
  try {
    await transporter.sendMail({ from: config.mail.from, to, subject, text });
    return true;
  } catch (error) {
    console.error('Falha ao enviar e-mail:', error.message);
    return false;
  }
}

module.exports = { sendMail, outbox };
