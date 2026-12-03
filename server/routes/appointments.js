const express = require('express');
const config = require('../config');
const db = require('../db');
const asyncHandler = require('../middleware/asyncHandler');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { validEmail, validName, normalizePhone } = require('../validators');
const { isBookableDate, freeSlots, isBlocked, todayISO, clinicDateTimeToDate } = require('../services/schedule');
const notifications = require('../services/notifications');

const router = express.Router();
const isConstraint = (error) => error?.code === '23505';

function cancellationDeadline(appointment) {
  return clinicDateTimeToDate(appointment.appointment_date, appointment.appointment_time).getTime() - config.cancellationMinHours * 60 * 60 * 1000;
}
function canChange(appointment) {
  return ['pending', 'confirmed'].includes(appointment.status) && Date.now() < cancellationDeadline(appointment);
}
function publicAppointment(appointment) {
  return {
    id: appointment.id,
    name: appointment.name,
    email: appointment.email,
    phone: appointment.phone,
    modality: appointment.modality,
    date: appointment.appointment_date,
    time: appointment.appointment_time,
    status: appointment.status,
    canManage: canChange(appointment),
  };
}

router.get('/policy', (req, res) => res.json({ cancellationMinHours: config.cancellationMinHours }));

router.get('/availability', asyncHandler(async (req, res) => {
  const date = String(req.query.date || '');
  if (!isBookableDate(date)) return res.status(400).json({ error: 'Data inválida. Escolha um dia útil futuro.' });
  res.json({ date, slots: await freeSlots(date) });
}));

router.post('/', optionalAuth, asyncHandler(async (req, res) => {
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
  if (await isBlocked(date, time)) return res.status(409).json({ error: 'Este horário não está disponível. Escolha outro horário.' });

  const active = Number((await db.one(
    "SELECT COUNT(*) AS n FROM appointments WHERE lower(email)=$1 AND status IN ('pending','confirmed') AND appointment_date >= $2",
    [email, todayISO()],
  )).n);
  if (active >= config.maxActivePerEmail) {
    return res.status(429).json({ error: `Você já tem ${active} agendamentos em andamento. Aguarde a confirmação ou cancele um deles para solicitar outro.` });
  }

  try {
    const appointment = await db.one(
      'INSERT INTO appointments(user_id,name,email,phone,modality,appointment_date,appointment_time) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [req.user?.id ?? null, name, email, phone, modality, date, time],
    );
    notifications.appointmentRequested(appointment).catch((error) => console.error(error));
    res.status(201).json({ message: 'Solicitação de agendamento recebida! A profissional confirmará o horário.', appointment: publicAppointment(appointment) });
  } catch (error) {
    if (isConstraint(error)) return res.status(409).json({ error: 'Este horário acabou de ser reservado. Escolha outro horário.' });
    throw error;
  }
}));

router.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  const rows = await db.many('SELECT * FROM appointments WHERE user_id=$1 ORDER BY appointment_date DESC,appointment_time DESC', [req.user.id]);
  res.json({ appointments: rows.map(publicAppointment) });
}));

router.post('/:id/cancel', requireAuth, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const appointment = Number.isSafeInteger(id) ? await db.one('SELECT * FROM appointments WHERE id=$1 AND user_id=$2', [id, req.user.id]) : null;
  if (!appointment) return res.status(404).json({ error: 'Agendamento não encontrado.' });
  if (!canChange(appointment)) return res.status(409).json({ error: `Cancelamentos e remarcações precisam ser feitos com pelo menos ${config.cancellationMinHours} horas de antecedência.` });
  const result = await db.query("UPDATE appointments SET status='cancelled' WHERE id=$1 AND user_id=$2 AND status IN ('pending','confirmed')", [appointment.id, req.user.id]);
  if (!result.rowCount) return res.status(409).json({ error: 'Não foi possível cancelar esta consulta.' });
  notifications.cancelledByPatient(appointment).catch((error) => console.error(error));
  res.json({ message: 'Agendamento cancelado.' });
}));

router.patch('/:id/reschedule', requireAuth, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const appointment = Number.isSafeInteger(id) ? await db.one('SELECT * FROM appointments WHERE id=$1 AND user_id=$2', [id, req.user.id]) : null;
  if (!appointment) return res.status(404).json({ error: 'Agendamento não encontrado.' });
  if (!canChange(appointment)) return res.status(409).json({ error: `Remarcações precisam ser feitas com pelo menos ${config.cancellationMinHours} horas de antecedência.` });
  const date = String(req.body.date || '');
  const time = String(req.body.time || '');
  if (!isBookableDate(date) || !config.slots.includes(time)) return res.status(400).json({ error: 'Escolha uma data e um horário válidos.' });
  if (await isBlocked(date, time)) return res.status(409).json({ error: 'Este horário está bloqueado. Escolha outro.' });
  try {
    const updated = await db.one(
      "UPDATE appointments SET appointment_date=$1,appointment_time=$2,reminder_sent=0 WHERE id=$3 AND user_id=$4 AND status IN ('pending','confirmed') RETURNING *",
      [date, time, appointment.id, req.user.id],
    );
    if (!updated) return res.status(409).json({ error: 'Não foi possível remarcar esta consulta.' });
    notifications.rescheduled(updated, appointment).catch((error) => console.error(error));
    res.json({ message: 'Consulta remarcada com sucesso.', appointment: publicAppointment(updated) });
  } catch (error) {
    if (isConstraint(error)) return res.status(409).json({ error: 'Este horário acabou de ser ocupado. Escolha outro.' });
    throw error;
  }
}));

module.exports = router;
