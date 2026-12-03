const config = require('../config');
const db = require('../db');

// Data de hoje (AAAA-MM-DD) no fuso da clínica, independente do fuso do servidor.
function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function addDays(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isRealDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

// Dia útil, no futuro e dentro da janela máxima de agendamento.
function isBookableDate(date) {
  if (!isRealDate(date)) return false;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const today = todayISO();
  return date > today && date <= addDays(today, config.maxDaysAhead);
}

async function isBlocked(date, time) {
  return Boolean(await db.one('SELECT 1 FROM availability_blocks WHERE block_date = $1 AND (block_time IS NULL OR block_time = $2)', [date, time]));
}

async function freeSlots(date) {
  const booked = new Set(
    (await db.many("SELECT appointment_time FROM appointments WHERE appointment_date = $1 AND status <> 'cancelled'", [date])).map((r) => r.appointment_time),
  );
  const blocks = await db.many('SELECT block_time FROM availability_blocks WHERE block_date = $1', [date]);
  const blocked = new Set(blocks.filter((b) => b.block_time).map((b) => b.block_time));
  const wholeDayBlocked = blocks.some((b) => !b.block_time);
  return config.slots.filter((slot) => !booked.has(slot) && !wholeDayBlocked && !blocked.has(slot));
}

// Converte um horário civil da clínica para um instante UTC, considerando horário de verão.
function clinicDateTimeToDate(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const target = Date.UTC(y, m - 1, d, hh, mm);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date(guess)).reduce((o, p) => (o[p.type] = p.value, o), {});
    const represented = Date.UTC(Number(parts.year), Number(parts.month)-1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    guess += target - represented;
  }
  return new Date(guess);
}

function formatDateBR(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

module.exports = { todayISO, addDays, isRealDate, isBookableDate, isBlocked, freeSlots, formatDateBR, clinicDateTimeToDate };
