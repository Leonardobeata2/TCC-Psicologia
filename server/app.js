const express = require('express');
const path = require('node:path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const config = require('./config');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIN = 60 * 1000;

function createApp({ limits = {} } = {}) {
  if (!config.jwtSecret || config.jwtSecret.length < 32) throw new Error('Defina JWT_SECRET com pelo menos 32 caracteres no .env');

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? Number(config.trustProxy) : config.trustProxy);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:', 'https://images.unsplash.com'],
        'connect-src': ["'self'"],
        'object-src': ["'none'"],
        'frame-ancestors': ["'none'"],
        'form-action': ["'self'", 'https://accounts.google.com'],
        'upgrade-insecure-requests': config.isProduction ? [] : null,
      },
    },
  }));
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());

  // Proteção CSRF: requisições que alteram dados só valem se vierem do próprio site.
  const allowedHosts = new Set([new URL(config.appUrl).host]);
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (origin) {
      let host;
      try { host = new URL(origin).host; } catch { host = null; }
      if (host !== req.headers.host && !allowedHosts.has(host)) return res.status(403).json({ error: 'Origem não permitida.' });
    }
    next();
  });

  // Limites de requisições (por IP). `limits` permite ajustar nos testes.
  const limiter = (name, windowMs, limit, extra = {}) => {
    const max = limits[name] ?? limit;
    if (max === Infinity) return (req, res, next) => next();
    return rateLimit({ windowMs, limit: max, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde um pouco e tente novamente.' }, ...extra });
  };
  app.use('/api/auth', limiter('auth', 15 * MIN, 60));
  app.post('/api/auth/login', limiter('login', 15 * MIN, 8, { skipSuccessfulRequests: true }));
  app.post('/api/auth/register', limiter('register', 60 * MIN, 8));
  app.post('/api/auth/forgot-password', limiter('forgot', 60 * MIN, 5));
  app.post('/api/appointments', limiter('booking', 60 * MIN, 6));
  app.get('/api/appointments/availability', limiter('availability', 15 * MIN, 120));

  app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'Natália Souza API' }));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/appointments', require('./routes/appointments'));
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  // Somente a pasta public/ é pública. O banco, o código do servidor e o .env ficam de fora.
  app.use(express.static(PUBLIC_DIR));
  app.get('*', (req, res) => res.status(404).sendFile(path.join(PUBLIC_DIR, 'index.html')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') return res.status(400).json({ error: 'Requisição inválida.' });
    console.error(err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  });

  return app;
}

module.exports = { createApp };
