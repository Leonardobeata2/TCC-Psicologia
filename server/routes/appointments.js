const express = require('express');
const config = require('../config');
const db = require('../db');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { validEmail, validName, normalizePhone } = require('../validators');
const { isBookableDate, freeSlots, isBlocked, todayISO, clinicDateTimeToDate } = require('../services/schedule');
const notifications = require('../services/notifications');

const router = express.Router();
const isConstraint = (e) => String(e?.code).includes('SQLITE_CONSTRAINT');

function cancellationDeadline(a) {
  return clinicDateTimeToDate(a.appointment_date, a.appointment_time).getTime() - config.cancellationMinHours * 60 * 60 * 1000;
}
function canChange(a) {
  return ['pending', 'confirmed'].includes(a.status) && Date.now() < cancellationDeadline(a);
}

function publicAppointment(a) {
  return { id: a.id, name: a.name, email: a.email, phone: a.phone, modality: a.modality, date: a.appointment_date, time: a.appointment_time, status: a.status, canManage: canChange(a) };
}

router.get('/policy', (req, res) => res.json({ cancellationMinHours: config.cancellationMinHours }));

router.get('/availability', (req, res) => {
  const date = String(req.query.date || '');
  if (!isBookableDate(date)) return res.status(400).json({ error: 'Data inválida. Escolha um dia útil futuro.' });
  res.json({ date, slots: freeSlots(date) });
});

router.post('/', optionalAuth, (req, res) => {
  // Campo-isca (honeypot): invisível para pessoas, preenchido por robôs. Finge sucesso sem gravar nada.
  if (req.body.website) return res.status(201).json({ message: 'Solicitação de agendamento recebida! A profissional confirmará o horário.', appointment: { id: 0, status: 'pending' } });

  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const phone = normalizePhone(req.body.phone);
  const modality = String(req.body.modality || '');
  const date = String(req.body.date || '');
  const time = String(req.body.time || '');

  if (!validName(name) || !validEmail(email) || !phone || !['online', 'presencial'].includes(modality) || !isBookableDate(date) || !config.slots.includes(time)) {
    return res.status(400).json({ error: 'Confira os dados e selecione um horário válido.' });
  }
  if (isBlocked(date, time)) return res.status(409).json({ error: 'Este horário não está disponível. Escolha outro horário.' });

  // Limite de pedidos ativos por e-mail: impede que uma pessoa (ou robô) ocupe a agenda inteira.
  const active = db.prepare("SELECT COUNT(*) n FROM appointments WHERE lower(email)=? AND status IN ('pending','confirmed') AND appointment_date>=?").get(email, todayISO()).n;
  if (active >= config.maxActivePerEmail) {
    return res.status(429).json({ error: `Você já tem ${active} agendamentos em andamento. Aguarde a confirmação ou cancele um deles para solicitar outro.` });
  }

  try {
    const result = db.prepare('INSERT INTO appointments(user_id,name,email,phone,modality,appointment_date,appointment_time) VALUES(?,?,?,?,?,?,?)')
      .run(req.user?.id ?? null, name, email, phone, modality, date, time);
    const appointment = db.prepare('SELECT * FROM appointments WHERE id = ?').get(result.lastInsertRowid);
    notifications.appointmentRequested(appointment).catch((e) => console.error(e));
    res.status(201).json({ message: 'Solicitação de agendamento recebida! A profissional confirmará o horário.', appointment: publicAppointment(appointment) });
  } catch (e) {
    if (isConstraint(e)) return res.status(409).json({ error: 'Este horário acabou de ser reservado. Escolha outro horário.' });
    console.error(e);
    res.status(500).json({ error: 'Não foi possível salvar o agendamento.' });
  }
});

// Consultas da pessoa logada.
router.get('/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM appointments WHERE user_id = ? ORDER BY appointment_date DESC, appointment_time DESC').all(req.user.id);
  res.json({ appointments: rows.map(publicAppointment) });
});

router.post('/:id/cancel', requireAuth, (req, res) => {
  const appointment = db.prepare('SELECT * FROM appointments WHERE id = ? AND user_id = ?').get(Number(req.params.id), req.user.id);
  if (!appointment) return res.status(404).json({ error: 'Agendamento não encontrado.' });
  if (!canChange(appointment)) return res.status(409).json({ error: `Cancelamentos e remarcações precisam ser feitos com pelo menos ${config.cancellationMinHours} horas de antecedência.` });
  db.prepare("UPDATE appointments SET status='cancelled' WHERE id = ?").run(appointment.id);
  notifications.cancelledByPatient(appointment).catch((e) => console.error(e));
  res.json({ message: 'Agendamento cancelado.' });
});


// Remarcação: mantém a consulta vinculada à conta e valida disponibilidade.
router.patch('/:id/reschedule', requireAuth, (req, res) => {
  const appointment = db.prepare('SELECT * FROM appointments WHERE id=? AND user_id=?').get(Number(req.params.id), req.user.id);
  if (!appointment) return res.status(404).json({ error: 'Agendamento não encontrado.' });
  if (!canChange(appointment)) return res.status(409).json({ error: `Remarcações precisam ser feitas com pelo menos ${config.cancellationMinHours} horas de antecedência.` });
  const date = String(req.body.date || '');
  const time = String(req.body.time || '');
  if (!isBookableDate(date) || !config.slots.includes(time)) return res.status(400).json({ error: 'Escolha uma data e um horário válidos.' });
  if (isBlocked(date, time)) return res.status(409).json({ error: 'Este horário está bloqueado. Escolha outro.' });
  try {
    const update = db.prepare("UPDATE appointments SET appointment_date=?, appointment_time=?, reminder_sent=0 WHERE id=? AND user_id=? AND status IN ('pending','confirmed')")
      .run(date, time, appointment.id, req.user.id);
    if (!update.changes) return res.status(409).json({ error: 'Não foi possível remarcar esta consulta.' });
    const updated = db.prepare('SELECT * FROM appointments WHERE id=?').get(appointment.id);
    notifications.rescheduled(updated, appointment).catch((e) => console.error(e));
    res.json({ message: 'Consulta remarcada com sucesso.', appointment: publicAppointment(updated) });
  } catch (e) {
    if (isConstraint(e)) return res.status(409).json({ error: 'Este horário acabou de ser ocupado. Escolha outro.' });
    console.error(e);
    res.status(500).json({ error: 'Não foi possível remarcar a consulta.' });
  }
});

module.exports = router;
