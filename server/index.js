const config = require('./config');
const { createApp } = require('./app');
const { startReminderScheduler } = require('./services/reminderScheduler');

const app = createApp();
app.listen(config.port, () => { console.log(`Servidor disponível em http://localhost:${config.port}`); startReminderScheduler(); });
