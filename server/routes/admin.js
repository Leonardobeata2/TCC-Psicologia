const express = require('express');
const config = require('../config');
const db = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { isRealDate, todayISO } = require('../services/schedule');
const notifications = require('../services/notifications');

const router = express.Router();
router.use(requireAuth, requireAdmin);

// Mudanças de status permitidas. "cancelled" e "completed" são finais.
const TRANSITIONS = { pending: ['confirmed', 'cancelled'], confirmed: ['completed', 'cancelled'], cancelled: [], completed: [] };

router.get('/appointments', (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const rows = status
    ? db.prepare('SELECT * FROM appointments WHERE status=? ORDER BY appointment_date,appointment_time').all(status)
    : db.prepare('SELECT * FROM appointments ORDER BY appointment_date,appointment_time').all();
  res.json({ appointments: rows });
});

router.patch('/appointments/:id', (req, res) => {
  const status = String(req.body.status || '');
  if (!Object.keys(TRANSITIONS).includes(status)) return res.status(400).json({ error: 'Status inválido.' });
  const appointment = db.prepare('SELECT * FROM appointments WHERE id = ?').get(Number(req.params.id));
  if (!appointment) return res.status(404).json({ error: 'Agendamento não encontrado.' });
  if (!TRANSITIONS[appointment.status].includes(status)) {
    return res.status(409).json({ error: 'Esta mudança de status não é permitida para este agendamento.' });
  }
  db.prepare('UPDATE appointments SET status=? WHERE id=?').run(status, appointment.id);
  notifications.statusChanged(appointment, status).catch((e) => console.error(e));
  res.json({ message: 'Agendamento atualizado.' });
});

// Pacientes derivados dos agendamentos. Não cria um cadastro paralelo nem duplica dados pessoais.
router.get('/patients', (req, res) => {
  const patients = db.prepare(`
    SELECT
      MIN(id) AS id,
      MAX(name) AS name,
      lower(email) AS email,
      MAX(phone) AS phone,
      COUNT(*) AS appointments_count,
      MAX(appointment_date) AS last_appointment
    FROM appointments
    WHERE email IS NOT NULL AND trim(email) != ''
    GROUP BY lower(email)
    ORDER BY lower(MAX(name))
  `).all();
  res.json({ patients });
});

// ---------- Bloqueio de datas e horários (feriados, férias, compromissos) ----------
router.get('/blocks', (req, res) => {
  res.json({ blocks: db.prepare('SELECT * FROM availability_blocks WHERE block_date >= ? ORDER BY block_date, block_time').all(todayISO()), slots: config.slots });
});

router.post('/blocks', (req, res) => {
  const date = String(req.body.date || '');
  const time = req.body.time ? String(req.body.time) : null;
  const reason = String(req.body.reason || '').trim().slice(0, 120);
  if (!isRealDate(date) || date < todayISO()) return res.status(400).json({ error: 'Informe uma data válida a partir de hoje.' });
  if (time && !config.slots.includes(time)) return res.status(400).json({ error: 'Horário inválido.' });
  try {
    const result = db.prepare('INSERT INTO availability_blocks(block_date,block_time,reason) VALUES(?,?,?)').run(date, time, reason);
    const conflicts = db.prepare("SELECT COUNT(*) n FROM appointments WHERE appointment_date=? AND status IN ('pending','confirmed') AND (? IS NULL OR appointment_time=?)").get(date, time, time).n;
    res.status(201).json({ id: result.lastInsertRowid, conflicts, message: conflicts ? `Bloqueio criado, mas há ${conflicts} agendamento(s) já marcado(s) nesse período. Cancele-os manualmente.` : 'Bloqueio criado.' });
  } catch (e) {
    if (String(e?.code).includes('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'Esse bloqueio já existe.' });
    console.error(e);
    res.status(500).json({ error: 'Não foi possível criar o bloqueio.' });
  }
});

router.delete('/blocks/:id', (req, res) => {
  const result = db.prepare('DELETE FROM availability_blocks WHERE id = ?').run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'Bloqueio não encontrado.' });
  res.json({ message: 'Bloqueio removido.' });
});

module.exports = router;
