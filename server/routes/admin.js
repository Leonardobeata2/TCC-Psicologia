const express = require('express');
const config = require('../config');
const db = require('../db');
const asyncHandler = require('../middleware/asyncHandler');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { isRealDate, todayISO } = require('../services/schedule');
const notifications = require('../services/notifications');

const router = express.Router();
router.use(requireAuth, requireAdmin);

const TRANSITIONS = { pending: ['confirmed', 'cancelled'], confirmed: ['completed', 'cancelled'], cancelled: [], completed: [] };
const validId = (value) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

router.get('/appointments', asyncHandler(async (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const rows = status
    ? await db.many('SELECT * FROM appointments WHERE status=$1 ORDER BY appointment_date,appointment_time', [status])
    : await db.many('SELECT * FROM appointments ORDER BY appointment_date,appointment_time');
  res.json({ appointments: rows });
}));

router.patch('/appointments/:id', asyncHandler(async (req, res) => {
  const status = String(req.body.status || '');
  if (!Object.hasOwn(TRANSITIONS, status)) return res.status(400).json({ error: 'Status inválido.' });
  const id = validId(req.params.id);
  const appointment = id ? await db.one('SELECT * FROM appointments WHERE id=$1', [id]) : null;
  if (!appointment) return res.status(404).json({ error: 'Agendamento não encontrado.' });
  if (!TRANSITIONS[appointment.status].includes(status)) {
    return res.status(409).json({ error: 'Esta mudança de status não é permitida para este agendamento.' });
  }
  const updated = await db.one('UPDATE appointments SET status=$1 WHERE id=$2 AND status=$3 RETURNING *', [status, appointment.id, appointment.status]);
  if (!updated) return res.status(409).json({ error: 'Esta mudança de status não é permitida para este agendamento.' });
  notifications.statusChanged(appointment, status).catch((error) => console.error(error));
  res.json({ message: 'Agendamento atualizado.' });
}));

router.get('/patients', asyncHandler(async (req, res) => {
  const patients = await db.many(`
    SELECT MIN(id) AS id, MAX(name) AS name, lower(email) AS email, MAX(phone) AS phone,
      COUNT(*)::INTEGER AS appointments_count, MAX(appointment_date) AS last_appointment
    FROM appointments
    WHERE email IS NOT NULL AND email <> ''
    GROUP BY lower(email)
    ORDER BY lower(MAX(name))
  `);
  res.json({ patients });
}));

router.get('/blocks', asyncHandler(async (req, res) => {
  const blocks = await db.many('SELECT * FROM availability_blocks WHERE block_date >= $1 ORDER BY block_date,block_time', [todayISO()]);
  res.json({ blocks, slots: config.slots });
}));

router.post('/blocks', asyncHandler(async (req, res) => {
  const date = String(req.body.date || '');
  const time = req.body.time ? String(req.body.time) : null;
  const reason = String(req.body.reason || '').trim().slice(0, 120);
  if (!isRealDate(date) || date < todayISO()) return res.status(400).json({ error: 'Informe uma data válida a partir de hoje.' });
  if (time && !config.slots.includes(time)) return res.status(400).json({ error: 'Horário inválido.' });
  try {
    const block = await db.one('INSERT INTO availability_blocks(block_date,block_time,reason) VALUES($1,$2,$3) RETURNING id', [date, time, reason]);
    const conflicts = Number((await db.one(
      "SELECT COUNT(*) AS n FROM appointments WHERE appointment_date=$1 AND status IN ('pending','confirmed') AND ($2::text IS NULL OR appointment_time=$2)",
      [date, time],
    )).n);
    res.status(201).json({
      id: block.id,
      conflicts,
      message: conflicts ? `Bloqueio criado, mas há ${conflicts} agendamento(s) já marcado(s) nesse período. Cancele-os manualmente.` : 'Bloqueio criado.',
    });
  } catch (error) {
    if (error?.code === '23505') return res.status(409).json({ error: 'Esse bloqueio já existe.' });
    throw error;
  }
}));

router.delete('/blocks/:id', asyncHandler(async (req, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Bloqueio não encontrado.' });
  const result = await db.query('DELETE FROM availability_blocks WHERE id=$1', [id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Bloqueio não encontrado.' });
  res.json({ message: 'Bloqueio removido.' });
}));

module.exports = router;
