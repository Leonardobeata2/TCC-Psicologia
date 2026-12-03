// Testes de integração da API. Execute com: npm test
// Usam um banco em memória e não enviam e-mails de verdade.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'segredo-de-teste-com-mais-de-32-caracteres!!';
process.env.PROFESSIONAL_EMAIL = 'natalia@exemplo.com';
process.env.MEET_LINK = 'https://meet.google.com/abc-defg-hij';

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const db = require('../server/db');
const { outbox } = require('../server/mailer');
const { createApp } = require('../server/app');
const { addDays, todayISO } = require('../server/services/schedule');
const { sendDueReminders } = require('../server/services/reminderScheduler');
const dbReady = db.ready;
test.after(async () => db.close());

const OFF = { auth: Infinity, login: Infinity, register: Infinity, forgot: Infinity, booking: Infinity, availability: Infinity };

// Próximo dia útil a pelo menos `min` dias de hoje (pulando fins de semana).
function weekday(min = 3, skip = 0) {
  let date = addDays(todayISO(), min);
  let found = -1;
  for (;;) {
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6 && ++found >= skip) return date;
    date = addDays(date, 1);
  }
}
const saturday = () => {
  let date = addDays(todayISO(), 2);
  while (new Date(`${date}T12:00:00Z`).getUTCDay() !== 6) date = addDays(date, 1);
  return date;
};

async function start(limits = OFF) {
  await dbReady;
  const server = createApp({ limits }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  // "navegador" mínimo: guarda o cookie de sessão entre chamadas.
  const client = (headers = {}) => {
    let cookie = '';
    const call = async (method, url, body, extra = {}) => {
      const res = await fetch(base + url, {
        method,
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers, ...extra },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'manual',
      });
      const set = res.headers.getSetCookie?.() || [];
      for (const c of set) {
        const pair = c.split(';')[0];
        if (pair.startsWith('session=')) cookie = pair.endsWith('=') ? '' : pair;
      }
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* resposta não-JSON */ }
      return { status: res.status, json, text, headers: res.headers };
    };
    return { get: (u) => call('GET', u), post: (u, b, h) => call('POST', u, b ?? {}, h), patch: (u, b) => call('PATCH', u, b), del: (u, b) => call('DELETE', u, b ?? {}) };
  };
  return { base, client, close: () => new Promise((r) => server.close(r)) };
}

const booking = (date, time, extra = {}) => ({ name: 'Maria Silva', email: 'maria@exemplo.com', phone: '(11) 91234-5678', modality: 'online', date, time, ...extra });

async function makeAdmin() {
  await db.query("INSERT INTO users(name,email,password_hash,role,email_verified) VALUES('Natália','admin@exemplo.com',$1,'admin',1) ON CONFLICT DO NOTHING", [bcrypt.hashSync('SenhaDoAdmin123', 4)]);
}

test('arquivos internos não são servidos pela web', async (t) => {
  const s = await start();
  t.after(s.close);
  for (const path of ['/data/database.sqlite', '/server/index.js', '/server/db.js', '/package.json', '/.env', '/scripts/create-admin.js', '/README.md', '/tests/api.test.js']) {
    const res = await fetch(s.base + path);
    const body = await res.text();
    assert.equal(res.status, 404, `${path} deveria dar 404`);
    assert.ok(!body.includes('JWT_SECRET') && !body.includes('require('), `${path} não pode vazar conteúdo`);
  }
  assert.equal((await fetch(s.base + '/')).status, 200);
  assert.equal((await fetch(s.base + '/agendamento/index.html')).status, 200);
  assert.equal((await fetch(s.base + '/api/health')).status, 200);
});

test('cabeçalhos de segurança: CSP ativo', async (t) => {
  const s = await start();
  t.after(s.close);
  const res = await fetch(s.base + '/');
  const csp = res.headers.get('content-security-policy');
  assert.ok(csp && csp.includes("script-src 'self'") && csp.includes("object-src 'none'"));
});

test('cadastro, login, sessão e logout', async (t) => {
  const s = await start();
  t.after(s.close);
  const c = s.client();
  assert.equal((await c.get('/api/auth/me')).status, 401);
  assert.equal((await c.post('/api/auth/register', { name: 'Ana Paula', email: 'ana@exemplo.com', password: '123' })).status, 400);
  assert.equal((await c.post('/api/auth/register', { name: 'Ana Paula', email: 'ana@exemplo.com', password: 'x'.repeat(80) })).status, 400);
  const reg = await c.post('/api/auth/register', { name: 'Ana Paula', email: 'ana@exemplo.com', password: 'senha-segura-1' });
  assert.equal(reg.status, 201);
  assert.equal(reg.json.user.role, 'patient');
  assert.equal((await c.get('/api/auth/me')).json.user.email, 'ana@exemplo.com');
  assert.equal((await s.client().post('/api/auth/register', { name: 'Ana Paula', email: 'ANA@exemplo.com', password: 'senha-segura-1' })).status, 409);
  await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/auth/me')).status, 401);
  assert.equal((await c.post('/api/auth/login', { email: 'ana@exemplo.com', password: 'errada' })).status, 401);
  assert.equal((await c.post('/api/auth/login', { email: 'naoexiste@exemplo.com', password: 'qualquer' })).status, 401);
  assert.equal((await c.post('/api/auth/login', { email: 'ana@exemplo.com', password: 'senha-segura-1' })).status, 200);
});

test('redefinir senha encerra sessões antigas e o link só vale uma vez', async (t) => {
  const s = await start();
  t.after(s.close);
  const old = s.client();
  await old.post('/api/auth/register', { name: 'Bia Lima', email: 'bia@exemplo.com', password: 'senha-antiga-1' });
  assert.equal((await old.get('/api/auth/me')).status, 200);

  outbox.length = 0;
  const anon = s.client();
  const r = await anon.post('/api/auth/forgot-password', { email: 'bia@exemplo.com' });
  assert.equal(r.status, 200);
  assert.equal((await anon.post('/api/auth/forgot-password', { email: 'ninguem@exemplo.com' })).json.message, r.json.message);
  const mail = outbox.find((m) => m.to === 'bia@exemplo.com');
  assert.ok(mail, 'e-mail de redefinição enviado');
  const token = mail.text.match(/token=([a-f0-9]{64})/)[1];

  assert.equal((await anon.post('/api/auth/reset-password', { token, password: 'senha-nova-123' })).status, 200);
  assert.equal((await anon.post('/api/auth/reset-password', { token, password: 'outra-senha-123' })).status, 400);
  assert.equal((await old.get('/api/auth/me')).status, 401, 'sessão antiga deve cair');
  assert.equal((await anon.post('/api/auth/login', { email: 'bia@exemplo.com', password: 'senha-nova-123' })).status, 200);
});

test('agendamento: validações, dupla reserva e cancelamento libera o horário', async (t) => {
  const s = await start();
  t.after(s.close);
  const c = s.client();
  const date = weekday(3, 0);

  assert.equal((await c.get(`/api/appointments/availability?date=${saturday()}`)).status, 400, 'fim de semana');
  assert.equal((await c.get('/api/appointments/availability?date=2020-01-01')).status, 400, 'passado');
  assert.equal((await c.get(`/api/appointments/availability?date=${addDays(todayISO(), 400)}`)).status, 400, 'longe demais');
  const av = await c.get(`/api/appointments/availability?date=${date}`);
  assert.equal(av.status, 200);
  assert.ok(av.json.slots.includes('09:00'));

  assert.equal((await c.post('/api/appointments', booking(date, '09:00', { phone: '123' }))).status, 400);
  assert.equal((await c.post('/api/appointments', booking(date, '09:30'))).status, 400, 'horário inexistente');
  assert.equal((await c.post('/api/appointments', booking(date, '09:00', { modality: 'x' }))).status, 400);

  outbox.length = 0;
  const ok = await c.post('/api/appointments', booking(date, '09:00', { phone: '+55 11 91234-5678' }));
  assert.equal(ok.status, 201);
  assert.equal(ok.json.appointment.phone, '(11) 91234-5678');
  assert.ok(outbox.some((m) => m.to === 'maria@exemplo.com'), 'paciente recebe e-mail');
  assert.ok(outbox.some((m) => m.to === 'natalia@exemplo.com'), 'profissional recebe aviso');

  assert.equal((await c.post('/api/appointments', booking(date, '09:00', { email: 'outra@exemplo.com' }))).status, 409, 'dupla reserva');
  assert.ok(!(await c.get(`/api/appointments/availability?date=${date}`)).json.slots.includes('09:00'));

  // Paciente logada vê e cancela a própria consulta; horário volta a ficar livre.
  const p = s.client();
  await p.post('/api/auth/register', { name: 'Carla Dias', email: 'carla@exemplo.com', password: 'senha-segura-1' });
  const mine = await p.post('/api/appointments', booking(date, '10:00', { name: 'Carla Dias', email: 'carla@exemplo.com' }));
  assert.equal(mine.status, 201);
  assert.equal((await p.get('/api/appointments/mine')).json.appointments.length, 1);
  assert.equal((await s.client().post(`/api/appointments/${mine.json.appointment.id}/cancel`)).status, 401);
  assert.equal((await p.post(`/api/appointments/${ok.json.appointment.id}/cancel`)).status, 404, 'não cancela consulta alheia');
  assert.equal((await p.post(`/api/appointments/${mine.json.appointment.id}/cancel`)).status, 200);
  assert.equal((await p.post(`/api/appointments/${mine.json.appointment.id}/cancel`)).status, 409);
  assert.ok((await c.get(`/api/appointments/availability?date=${date}`)).json.slots.includes('10:00'));
});


test('paciente pode remarcar a própria consulta e o horário anterior é liberado', async (t) => {
  const s = await start();
  t.after(s.close);
  const patient = s.client();
  await patient.post('/api/auth/register', { name: 'Lia Martins', email: 'lia@exemplo.com', password: 'senha-segura-1' });
  const originalDate = weekday(5, 0);
  const nextDate = weekday(6, 0);
  const created = await patient.post('/api/appointments', booking(originalDate, '09:00', { name: 'Lia Martins', email: 'lia@exemplo.com' }));
  assert.equal(created.status, 201);
  const moved = await patient.patch(`/api/appointments/${created.json.appointment.id}/reschedule`, { date: nextDate, time: '10:00' });
  assert.equal(moved.status, 200);
  assert.equal(moved.json.appointment.date, nextDate);
  assert.ok((await patient.get(`/api/appointments/availability?date=${originalDate}`)).json.slots.includes('09:00'));
  assert.ok(!(await patient.get(`/api/appointments/availability?date=${nextDate}`)).json.slots.includes('10:00'));
  assert.equal((await s.client().patch(`/api/appointments/${created.json.appointment.id}/reschedule`, { date: originalDate, time: '11:00' })).status, 401);
});

test('cancelamento e remarcação são bloqueados dentro da antecedência mínima', async (t) => {
  const s = await start();
  t.after(s.close);
  const patient = s.client();
  await patient.post('/api/auth/register', { name: 'Nina Alves', email: 'nina@exemplo.com', password: 'senha-segura-1' });
  const date = weekday(5, 0);
  const created = await patient.post('/api/appointments', booking(date, '09:00', { name: 'Nina Alves', email: 'nina@exemplo.com' }));
  // Simula consulta próxima sem depender do relógio da execução dos testes.
  const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).formatToParts(soon).reduce((o,p)=>(o[p.type]=p.value,o), {});
  const soonDate = `${parts.year}-${parts.month}-${parts.day}`;
  const soonTime = `${parts.hour}:${parts.minute}`;
  await db.query('UPDATE appointments SET appointment_date=$1, appointment_time=$2 WHERE id=$3', [soonDate, soonTime, created.json.appointment.id]);
  assert.equal((await patient.post(`/api/appointments/${created.json.appointment.id}/cancel`)).status, 409);
  assert.equal((await patient.patch(`/api/appointments/${created.json.appointment.id}/reschedule`, { date: weekday(7, 0), time: '10:00' })).status, 409);
});


test('lembrete é enviado uma única vez para consulta confirmada na janela de 24h', async () => {
  const date = weekday(20, 0);
  const created = await db.one("INSERT INTO appointments(name,email,phone,modality,appointment_date,appointment_time,status) VALUES($1,$2,$3,$4,$5,$6,'confirmed') RETURNING id",
    ['Joana Teste', 'joana@exemplo.com', '(11) 91234-5678', 'online', date, '09:00']);
  const now = Date.now();
  const soon = new Date(now + 23 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).formatToParts(soon).reduce((o,p)=>(o[p.type]=p.value,o), {});
  await db.query('UPDATE appointments SET appointment_date=$1, appointment_time=$2 WHERE id=$3',
    [`${parts.year}-${parts.month}-${parts.day}`, `${parts.hour}:${parts.minute}`, created.id]);
  outbox.length = 0;
  await sendDueReminders(now);
  assert.equal(outbox.filter(m => m.to === 'joana@exemplo.com' && m.subject.includes('Lembrete')).length, 1);
  await sendDueReminders(now);
  assert.equal(outbox.filter(m => m.to === 'joana@exemplo.com' && m.subject.includes('Lembrete')).length, 1);
});

test('anti-abuso: honeypot e limite de pedidos ativos por e-mail', async (t) => {
  const s = await start();
  t.after(s.close);
  const c = s.client();
  const date = weekday(5, 0);
  const before = Number((await db.one('SELECT COUNT(*) AS n FROM appointments')).n);
  const bot = await c.post('/api/appointments', booking(date, '08:00', { website: 'http://spam.example' }));
  assert.equal(bot.status, 201);
  assert.equal(Number((await db.one('SELECT COUNT(*) AS n FROM appointments')).n), before, 'robô não grava nada');
  assert.ok((await c.get(`/api/appointments/availability?date=${date}`)).json.slots.includes('08:00'));

  const email = 'spam@exemplo.com';
  for (const t2 of ['08:00', '09:00', '10:00']) assert.equal((await c.post('/api/appointments', booking(date, t2, { email }))).status, 201);
  assert.equal((await c.post('/api/appointments', booking(date, '11:00', { email }))).status, 429);
});

test('rate limit na rota de agendamento', async (t) => {
  const s = await start({ ...OFF, booking: 2 });
  t.after(s.close);
  const c = s.client();
  const date = weekday(6, 0);
  assert.equal((await c.post('/api/appointments', booking(date, '14:00', { email: 'r1@exemplo.com' }))).status, 201);
  assert.equal((await c.post('/api/appointments', booking(date, '16:00', { email: 'r2@exemplo.com' }))).status, 201);
  assert.equal((await c.post('/api/appointments', booking(date, '18:00', { email: 'r3@exemplo.com' }))).status, 429);
});

test('painel admin: permissões, transições de status, e-mails e bloqueios', async (t) => {
  await makeAdmin();
  const s = await start();
  t.after(s.close);
  const anon = s.client();
  const patient = s.client();
  await patient.post('/api/auth/register', { name: 'Davi Souza', email: 'davi@exemplo.com', password: 'senha-segura-1' });
  const admin = s.client();
  assert.equal((await admin.post('/api/auth/login', { email: 'admin@exemplo.com', password: 'SenhaDoAdmin123' })).status, 200);

  assert.equal((await anon.get('/api/admin/appointments')).status, 401);
  assert.equal((await patient.get('/api/admin/appointments')).status, 403);
  assert.equal((await patient.post('/api/admin/blocks', { date: weekday(8, 0) })).status, 403);

  const date = weekday(7, 0);
  const created = await anon.post('/api/appointments', booking(date, '11:00', { email: 'fluxo@exemplo.com' }));
  const id = created.json.appointment.id;
  assert.equal((await admin.patch(`/api/admin/appointments/${id}`, { status: 'completed' })).status, 409, 'pendente não vai direto a concluído');
  assert.equal((await admin.patch(`/api/admin/appointments/${id}`, { status: 'xyz' })).status, 400);
  assert.equal((await admin.patch('/api/admin/appointments/999999', { status: 'confirmed' })).status, 404);

  outbox.length = 0;
  assert.equal((await admin.patch(`/api/admin/appointments/${id}`, { status: 'confirmed' })).status, 200);
  await new Promise((r) => setTimeout(r, 20));
  const confirmation = outbox.find((m) => m.to === 'fluxo@exemplo.com');
  assert.ok(confirmation && confirmation.text.includes('meet.google.com'), 'confirmação com link do Meet');
  assert.equal((await admin.patch(`/api/admin/appointments/${id}`, { status: 'cancelled' })).status, 200);
  assert.equal((await admin.patch(`/api/admin/appointments/${id}`, { status: 'confirmed' })).status, 409, 'cancelado é final (evita erro 500 de horário ocupado)');

  // Bloqueios: dia inteiro e horário específico.
  const day = weekday(9, 0);
  const block = await admin.post('/api/admin/blocks', { date: day, reason: 'Feriado' });
  assert.equal(block.status, 201);
  assert.equal((await admin.post('/api/admin/blocks', { date: day })).status, 409, 'bloqueio duplicado');
  assert.deepEqual((await anon.get(`/api/appointments/availability?date=${day}`)).json.slots, []);
  assert.equal((await anon.post('/api/appointments', booking(day, '09:00'))).status, 409);
  await admin.del(`/api/admin/blocks/${block.json.id}`);
  assert.ok((await anon.get(`/api/appointments/availability?date=${day}`)).json.slots.length > 0);

  const day2 = weekday(10, 0);
  await admin.post('/api/admin/blocks', { date: day2, time: '14:00' });
  const slots = (await anon.get(`/api/appointments/availability?date=${day2}`)).json.slots;
  assert.ok(!slots.includes('14:00') && slots.includes('16:00'));
  assert.equal((await admin.post('/api/admin/blocks', { date: day2, time: '03:33' })).status, 400);
});

test('CSRF: requisições de outra origem são recusadas', async (t) => {
  const s = await start();
  t.after(s.close);
  const evil = s.client({ Origin: 'https://site-malicioso.example' });
  assert.equal((await evil.post('/api/auth/login', { email: 'a@b.co', password: 'x' })).status, 403);
  const same = s.client({ Origin: s.base });
  assert.equal((await same.post('/api/auth/login', { email: 'a@b.co', password: 'x' })).status, 401);
});

test('LGPD: exportar e excluir os próprios dados', async (t) => {
  const s = await start();
  t.after(s.close);
  const p = s.client();
  await p.post('/api/auth/register', { name: 'Eva Costa', email: 'eva@exemplo.com', password: 'senha-segura-1' });
  const date = weekday(12, 0);
  await p.post('/api/appointments', booking(date, '08:00', { name: 'Eva Costa', email: 'eva@exemplo.com' }));
  const exported = await p.get('/api/auth/me/export');
  assert.equal(exported.json.user.email, 'eva@exemplo.com');
  assert.equal(exported.json.appointments.length, 1);

  assert.equal((await p.del('/api/auth/me', {})).status, 400, 'exige confirmação');
  assert.equal((await p.del('/api/auth/me', { confirm: 'EXCLUIR' })).status, 200);
  assert.equal(Number((await db.one("SELECT COUNT(*) AS n FROM users WHERE email='eva@exemplo.com'")).n), 0);
  const left = await db.one("SELECT * FROM appointments WHERE appointment_date=$1 AND appointment_time='08:00'", [date]);
  assert.equal(left.name, 'Removido');
  assert.equal(left.email, 'removido@invalid');
  assert.equal((await p.get('/api/auth/me')).status, 401);
});

test('administradora não pode se excluir pela API de pacientes', async (t) => {
  await makeAdmin();
  const s = await start();
  t.after(s.close);
  const admin = s.client();
  await admin.post('/api/auth/login', { email: 'admin@exemplo.com', password: 'SenhaDoAdmin123' });
  assert.equal((await admin.del('/api/auth/me', { confirm: 'EXCLUIR' })).status, 403);
});


test('painel administrativo: pacientes exige admin e agrupa agendamentos por e-mail', async (t) => {
  const s = await start();
  t.after(s.close);
  const anon = s.client();
  assert.equal((await anon.get('/api/admin/patients')).status, 401);
  await makeAdmin();
  const admin = s.client();
  assert.equal((await admin.post('/api/auth/login', { email: 'admin@exemplo.com', password: 'SenhaDoAdmin123' })).status, 200);
  const date = weekday(8, 0);
  await db.query('INSERT INTO appointments(name,email,phone,modality,appointment_date,appointment_time) VALUES($1,$2,$3,$4,$5,$6)',
    ['Paciente Painel', 'painel@exemplo.com', '(11) 90000-0000', 'online', date, '09:00']);
  await db.query('INSERT INTO appointments(name,email,phone,modality,appointment_date,appointment_time) VALUES($1,$2,$3,$4,$5,$6)',
    ['Paciente Painel', 'PAINEL@EXEMPLO.COM', '(11) 90000-0000', 'presencial', date, '10:00']);
  const response = await admin.get('/api/admin/patients');
  assert.equal(response.status, 200);
  const patient = response.json.patients.find(p => p.email === 'painel@exemplo.com');
  assert.equal(patient.appointments_count, 2);
});
