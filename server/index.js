const config = require('./config');
const db = require('./db');
const { createApp } = require('./app');
const { startReminderScheduler } = require('./services/reminderScheduler');

async function start() {
  await db.ready;
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`Servidor disponível em http://localhost:${config.port}`);
    startReminderScheduler();
  });
}

start().catch((error) => {
  console.error('Não foi possível iniciar o servidor:', error);
  process.exitCode = 1;
});
