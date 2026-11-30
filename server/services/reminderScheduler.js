const db = require('../db');
const config = require('../config');
const notifications = require('./notifications');
const { clinicDateTimeToDate } = require('./schedule');

let timer = null;
let running = false;

async function sendDueReminders(now = Date.now()) {
  if (running) return;
  running = true;
  try {
    const rows = db.prepare("SELECT * FROM appointments WHERE status='confirmed' AND reminder_sent=0 AND appointment_date >= date('now', '-1 day') ORDER BY appointment_date, appointment_time").all();
    for (const appointment of rows) {
      const dueAt = clinicDateTimeToDate(appointment.appointment_date, appointment.appointment_time).getTime();
      // Janela de 24h: tolera reinício do servidor e atrasos curtos do agendador.
      if (dueAt > now && dueAt <= now + 24 * 60 * 60 * 1000) {
        try {
          await notifications.appointmentReminder(appointment);
          db.prepare('UPDATE appointments SET reminder_sent=1 WHERE id=? AND reminder_sent=0').run(appointment.id);
        } catch (error) {
          console.error(`Falha ao enviar lembrete do agendamento ${appointment.id}:`, error);
        }
      }
    }
  } finally {
    running = false;
  }
}

function startReminderScheduler() {
  if (timer || config.isTest) return;
  // Executa na inicialização e depois a cada minuto. A coluna reminder_sent evita duplicidade.
  sendDueReminders().catch((e) => console.error('Falha no agendador de lembretes:', e));
  timer = setInterval(() => sendDueReminders().catch((e) => console.error('Falha no agendador:', e)), config.reminderPollMs);
  timer.unref?.();
}
function stopReminderScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}
module.exports = { startReminderScheduler, stopReminderScheduler, sendDueReminders };
