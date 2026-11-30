const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const config = require('../config');
const db = require('../db');
const { setSession, clearSession, requireAuth, cookieOptions } = require('../middleware/auth');
const { validEmail, validName, validPassword } = require('../validators');
const notifications = require('../services/notifications');

const router = express.Router();
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const isConstraint = (e) => String(e?.code).includes('SQLITE_CONSTRAINT');

// Hash "falso" usado para que login de e-mail inexistente leve o mesmo tempo que o de e-mail existente.
let dummyHash;
const getDummyHash = () => (dummyHash ||= bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12));

// ---------- Cadastro / login ----------
router.post('/register', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!validName(name) || !validEmail(email) || !validPassword(password)) {
      return res.status(400).json({ error: 'Informe nome válido, e-mail válido e senha com 8 a 72 caracteres.' });
    }
    const hash = await bcrypt.hash(password, 12);
    const result = db.prepare('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)').run(name, email, hash);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
    setSession(res, user);
    res.status(201).json({ message: 'Conta criada com sucesso.', user: publicUser(user) });
  } catch (e) {
    if (isConstraint(e)) return res.status(409).json({ error: 'Este e-mail já possui cadastro.' });
    console.error(e);
    res.status(500).json({ error: 'Não foi possível criar sua conta.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!validEmail(email) || !password) return res.status(400).json({ error: 'Informe um e-mail e uma senha válidos.' });
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const ok = await bcrypt.compare(password, user ? user.password_hash : getDummyHash());
    if (!user || !ok) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    setSession(res, user);
    res.json({ message: 'Login realizado com sucesso.', user: publicUser(user) });
  } catch (e) {
    console.error('Falha no login:', e);
    res.status(500).json({ error: 'Não foi possível realizar o login agora.' });
  }
});

router.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ message: 'Você saiu da sua conta.' });
});

router.get('/me', requireAuth, (req, res) => {
  const { id, name, email, role, created_at } = req.user;
  res.json({ user: { id, name, email, role, created_at } });
});

// ---------- LGPD: exportar e excluir os próprios dados ----------
router.get('/me/export', requireAuth, (req, res) => {
  const { id, name, email, role, created_at } = req.user;
  const appointments = db.prepare('SELECT id,name,email,phone,modality,appointment_date,appointment_time,status,created_at FROM appointments WHERE user_id = ? ORDER BY appointment_date').all(id);
  res.setHeader('Content-Disposition', 'attachment; filename="meus-dados.json"');
  res.json({ user: { id, name, email, role, created_at }, appointments });
});

router.delete('/me', requireAuth, (req, res) => {
  if (req.user.role === 'admin') return res.status(403).json({ error: 'A conta administrativa não pode ser excluída por aqui.' });
  if (req.body.confirm !== 'EXCLUIR') return res.status(400).json({ error: 'Envie { "confirm": "EXCLUIR" } para confirmar a exclusão.' });
  db.transaction(() => {
    // Mantém a agenda da profissional, mas remove os dados pessoais.
    db.prepare("UPDATE appointments SET name='Removido', email='removido@invalid', phone='(00) 00000-0000', user_id=NULL WHERE user_id=?").run(req.user.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
  })();
  clearSession(res);
  res.json({ message: 'Sua conta e seus dados pessoais foram excluídos.' });
});

// ---------- Recuperação de senha ----------
router.post('/forgot-password', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = validEmail(email) ? db.prepare('SELECT id,name,email FROM users WHERE email = ?').get(email) : null;
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES(?,?,?)').run(user.id, sha256(token), expires);
    const link = `${config.appUrl}/login/reset.html?token=${token}`;
    if (!config.isProduction && !config.isTest) console.log(`[DEV] Link de redefinição: ${link}`);
    notifications.passwordReset(user, link).catch((e) => console.error(e));
  }
  // Mesma resposta exista ou não o e-mail (evita descobrir quem tem conta).
  res.json({ message: 'Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação.' });
});

router.post('/reset-password', async (req, res) => {
  try {
    const token = String(req.body.token || '');
    const password = String(req.body.password || '');
    if (!validPassword(password)) return res.status(400).json({ error: 'A nova senha precisa ter de 8 a 72 caracteres.' });
    const reset = db.prepare('SELECT * FROM password_resets WHERE token_hash=? AND used=0 AND expires_at>? ORDER BY id DESC').get(sha256(token), new Date().toISOString());
    if (!reset) return res.status(400).json({ error: 'Link inválido ou expirado.' });
    const passwordHash = await bcrypt.hash(password, 12);
    db.transaction(() => {
      // token_version+1 derruba todas as sessões abertas; abrir o link prova que a pessoa controla o e-mail.
      db.prepare('UPDATE users SET password_hash=?, token_version=token_version+1, email_verified=1 WHERE id=?').run(passwordHash, reset.user_id);
      db.prepare('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0').run(reset.user_id);
    })();
    res.json({ message: 'Senha atualizada. Você já pode entrar.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Não foi possível atualizar a senha.' });
  }
});

// ---------- Login com Google (OAuth 2.0) ----------
const { clientId, clientSecret } = config.google;
const redirectUri = config.google.redirectUri || `${config.appUrl}/api/auth/google/callback`;
const googleOAuth = clientId && clientSecret ? new OAuth2Client(clientId, clientSecret, redirectUri) : null;
const stateCookie = { httpOnly: true, sameSite: 'lax', secure: config.isProduction, path: '/api/auth/google' };

router.get('/google', (req, res) => {
  if (!googleOAuth) return res.redirect('/login/login.html?google=not-configured');
  const state = crypto.randomBytes(32).toString('hex');
  res.cookie('google_oauth_state', state, { ...stateCookie, maxAge: 10 * 60 * 1000 });
  res.redirect(googleOAuth.generateAuthUrl({ access_type: 'online', scope: ['openid', 'email', 'profile'], state, prompt: 'select_account' }));
});

router.get('/google/callback', async (req, res) => {
  try {
    if (!googleOAuth) return res.redirect('/login/login.html?google=not-configured');
    const expected = req.cookies?.google_oauth_state;
    const received = String(req.query.state || '');
    res.clearCookie('google_oauth_state', stateCookie);
    if (!expected || !received || expected.length !== received.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received))) {
      return res.redirect('/login/login.html?google=invalid-state');
    }
    if (req.query.error || !req.query.code) return res.redirect('/login/login.html?google=cancelled');

    const { tokens } = await googleOAuth.getToken(String(req.query.code));
    if (!tokens.id_token) throw new Error('O Google não retornou um token de identidade.');
    const ticket = await googleOAuth.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
    const profile = ticket.getPayload();
    const googleId = String(profile?.sub || '');
    const email = String(profile?.email || '').trim().toLowerCase();
    const name = String(profile?.name || profile?.given_name || '').trim();
    if (!googleId || !email || !name || profile?.email_verified !== true) throw new Error('A conta Google precisa ter um e-mail verificado.');

    let user = db.prepare('SELECT * FROM users WHERE google_id = ?').get(googleId);
    if (!user) {
      user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
      if (user) {
        if (user.email_verified) {
          db.prepare('UPDATE users SET google_id = ? WHERE id = ?').run(googleId, user.id);
        } else {
          // A conta local nunca teve o e-mail confirmado: pode ter sido criada por outra pessoa
          // com o e-mail da vítima (pre-hijacking). Quem prova ser dono do e-mail via Google fica
          // com a conta; a senha antiga é descartada e as sessões abertas são encerradas.
          const randomHash = await bcrypt.hash(crypto.randomBytes(48).toString('hex'), 12);
          db.prepare('UPDATE users SET google_id=?, password_hash=?, email_verified=1, token_version=token_version+1 WHERE id=?').run(googleId, randomHash, user.id);
        }
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
      } else {
        const randomHash = await bcrypt.hash(crypto.randomBytes(48).toString('hex'), 12);
        const result = db.prepare('INSERT INTO users(name,email,password_hash,google_id,email_verified) VALUES(?,?,?,?,1)').run(name, email, randomHash, googleId);
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
      }
    }
    setSession(res, user);
    res.redirect('/login/login.html?google=success');
  } catch (error) {
    console.error('Falha no login Google:', error.message);
    res.redirect('/login/login.html?google=failed');
  }
});

module.exports = router;
