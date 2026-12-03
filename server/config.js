require('dotenv').config();

const env = process.env;

const config = {
  nodeEnv: env.NODE_ENV || 'development',
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  port: Number(env.PORT || 3000),
  jwtSecret: env.JWT_SECRET,
  databaseUrl: env.DATABASE_URL,
  databaseSsl: env.DATABASE_SSL !== 'false',
  databaseCaCert: env.DATABASE_CA_CERT,
  appUrl: (env.APP_URL || `http://localhost:${Number(env.PORT || 3000)}`).replace(/\/$/, ''),
  trustProxy: env.TRUST_PROXY, // ex.: "1" quando o site fica atrás de Nginx/Render/Railway
  timezone: env.TIMEZONE || 'America/Sao_Paulo',
  // Horários oferecidos por dia útil (HH:MM separados por vírgula).
  slots: (env.SLOTS || '08:00,09:00,10:00,11:00,14:00,16:00,18:00').split(',').map((s) => s.trim()).filter(Boolean),
  maxDaysAhead: Number(env.MAX_DAYS_AHEAD || 180),
  maxActivePerEmail: Number(env.MAX_ACTIVE_PER_EMAIL || 3),
  cancellationMinHours: Number(env.CANCELLATION_MIN_HOURS || 24),
  reminderPollMs: Number(env.REMINDER_POLL_MS || 60000),
  google: {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI,
  },
  mail: {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.MAIL_FROM || 'Natália Souza Psicologia <no-reply@localhost>',
    professional: env.PROFESSIONAL_EMAIL, // recebe aviso de novos pedidos
    meetLink: env.MEET_LINK, // enviado na confirmação de consultas online
    clinicAddress: env.CLINIC_ADDRESS, // enviado na confirmação de consultas presenciais
  },
};

module.exports = config;
