const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const config = require('../config');
const db = require('../db');
const asyncHandler = require('../middleware/asyncHandler');
const { setSession, clearSession, requireAuth } = require('../middleware/auth');
const { validEmail, validName, validPassword } = require('../validators');
const notifications = require('../services/notifications');

const router = express.Router();
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const isConstraint = (error) => error?.code === '23505';

let dummyHash;
const getDummyHash = () => (dummyHash ||= bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12));

router.post('/register', asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!validName(name) || !validEmail(email) || !validPassword(password)) {
    return res.status(400).json({ error: 'Informe nome válido, e-mail válido e senha com 8 a 72 caracteres.' });
  }
  const hash = await bcrypt.hash(password, 12);
  try {
    const user = await db.one('INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING *', [name, email, hash]);
    setSession(res, user);
    res.status(201).json({ message: 'Conta criada com sucesso.', user: publicUser(user) });
  } catch (error) {
    if (isConstraint(error)) return res.status(409).json({ error: 'Este e-mail já possui cadastro.' });
    throw error;
  }
}));

router.post('/login', asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!validEmail(email) || !password) return res.status(400).json({ error: 'Informe um e-mail e uma senha válidos.' });
  const user = await db.one('SELECT * FROM users WHERE lower(email) = $1', [email]);
  const ok = await bcrypt.compare(password, user ? user.password_hash : getDummyHash());
  if (!user || !ok) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  setSession(res, user);
  res.json({ message: 'Login realizado com sucesso.', user: publicUser(user) });
}));

router.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ message: 'Você saiu da sua conta.' });
});

router.get('/me', requireAuth, (req, res) => {
  const { id, name, email, role, created_at } = req.user;
  res.json({ user: { id, name, email, role, created_at } });
});

router.get('/me/export', requireAuth, asyncHandler(async (req, res) => {
  const { id, name, email, role, created_at } = req.user;
  const appointments = await db.many('SELECT id,name,email,phone,modality,appointment_date,appointment_time,status,created_at FROM appointments WHERE user_id = $1 ORDER BY appointment_date', [id]);
  res.setHeader('Content-Disposition', 'attachment; filename="meus-dados.json"');
  res.json({ user: { id, name, email, role, created_at }, appointments });
}));

router.delete('/me', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role === 'admin') return res.status(403).json({ error: 'A conta administrativa não pode ser excluída por aqui.' });
  if (req.body.confirm !== 'EXCLUIR') return res.status(400).json({ error: 'Envie { "confirm": "EXCLUIR" } para confirmar a exclusão.' });
  await db.transaction(async (query) => {
    await query("UPDATE appointments SET name='Removido', email='removido@invalid', phone='(00) 00000-0000', user_id=NULL WHERE user_id=$1", [req.user.id]);
    await query('DELETE FROM users WHERE id=$1', [req.user.id]);
  });
  clearSession(res);
  res.json({ message: 'Sua conta e seus dados pessoais foram excluídos.' });
}));

router.post('/forgot-password', asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = validEmail(email) ? await db.one('SELECT id,name,email FROM users WHERE lower(email)=$1', [email]) : null;
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 30 * 60 * 1000);
    await db.query('INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES($1,$2,$3)', [user.id, sha256(token), expires]);
    const link = `${config.appUrl}/login/reset.html?token=${token}`;
    if (!config.isProduction && !config.isTest) console.log(`[DEV] Link de redefinição: ${link}`);
    notifications.passwordReset(user, link).catch((error) => console.error(error));
  }
  res.json({ message: 'Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação.' });
}));

router.post('/reset-password', asyncHandler(async (req, res) => {
  const token = String(req.body.token || '');
  const password = String(req.body.password || '');
  if (!validPassword(password)) return res.status(400).json({ error: 'A nova senha precisa ter de 8 a 72 caracteres.' });
  const reset = await db.one(
    'SELECT * FROM password_resets WHERE token_hash=$1 AND used=0 AND expires_at>NOW() ORDER BY id DESC LIMIT 1',
    [sha256(token)],
  );
  if (!reset) return res.status(400).json({ error: 'Link inválido ou expirado.' });
  const passwordHash = await bcrypt.hash(password, 12);
  await db.transaction(async (query) => {
    const current = await query('SELECT id FROM password_resets WHERE id=$1 AND used=0 AND expires_at>NOW() FOR UPDATE', [reset.id]);
    if (!current.rowCount) throw Object.assign(new Error('Link inválido ou expirado.'), { status: 400 });
    await query('UPDATE users SET password_hash=$1, token_version=token_version+1, email_verified=1 WHERE id=$2', [passwordHash, reset.user_id]);
    await query('UPDATE password_resets SET used=1 WHERE user_id=$1 AND used=0', [reset.user_id]);
  });
  res.json({ message: 'Senha atualizada. Você já pode entrar.' });
}));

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

router.get('/google/callback', asyncHandler(async (req, res) => {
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

    let user = await db.one('SELECT * FROM users WHERE google_id=$1', [googleId]);
    if (!user) {
      user = await db.one('SELECT * FROM users WHERE lower(email)=$1', [email]);
      if (user) {
        if (user.email_verified) {
          await db.query('UPDATE users SET google_id=$1 WHERE id=$2', [googleId, user.id]);
        } else {
          const randomHash = await bcrypt.hash(crypto.randomBytes(48).toString('hex'), 12);
          await db.query('UPDATE users SET google_id=$1,password_hash=$2,email_verified=1,token_version=token_version+1 WHERE id=$3', [googleId, randomHash, user.id]);
        }
        user = await db.one('SELECT * FROM users WHERE id=$1', [user.id]);
      } else {
        const randomHash = await bcrypt.hash(crypto.randomBytes(48).toString('hex'), 12);
        user = await db.one('INSERT INTO users(name,email,password_hash,google_id,email_verified) VALUES($1,$2,$3,$4,1) RETURNING *', [name, email, randomHash, googleId]);
      }
    }
    setSession(res, user);
    res.redirect('/login/login.html?google=success');
  } catch (error) {
    console.error('Falha no login Google:', error.message);
    res.redirect('/login/login.html?google=failed');
  }
}));

module.exports = router;
