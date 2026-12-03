const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');

const COOKIE = 'session';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: config.isProduction,
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function signToken(user) {
  return jwt.sign({ id: user.id, tv: user.token_version || 0 }, config.jwtSecret, { expiresIn: '7d' });
}

function setSession(res, user) {
  res.cookie(COOKIE, signToken(user), cookieOptions);
}

function clearSession(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: config.isProduction, path: '/' });
}

// Lê o token do cookie (ou do cabeçalho Authorization) e carrega o usuário ATUAL do banco,
// de modo que mudanças de papel e troca de senha valham imediatamente.
async function loadUser(req) {
  const token = req.cookies?.[COOKIE] || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
  const user = await db.one('SELECT id,name,email,role,token_version,email_verified,created_at FROM users WHERE id = $1', [payload.id]);
  if (!user || user.token_version !== (payload.tv || 0)) return null;
  return user;
}

async function optionalAuth(req, res, next) {
  try {
    req.user = await loadUser(req);
    next();
  } catch (error) {
    next(error);
  }
}

async function requireAuth(req, res, next) {
  try {
    req.user = await loadUser(req);
    if (!req.user) return res.status(401).json({ error: 'Faça login para continuar.' });
    next();
  } catch (error) {
    next(error);
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Acesso restrito à profissional.' });
  next();
}

module.exports = { setSession, clearSession, optionalAuth, requireAuth, requireAdmin, cookieOptions };
