const config = require('../config');
const { sendMail } = require('../mailer');
const { formatDateBR } = require('./schedule');

const modalityLabel = (m) => (m === 'online' ? 'Online' : 'Presencial');

function summary(a) {
  return `Data: ${formatDateBR(a.appointment_date)}\nHorário: ${a.appointment_time}\nModalidade: ${modalityLabel(a.modality)}`;
}

async function appointmentRequested(a) {
  await sendMail({
    to: a.email,
    subject: 'Recebemos seu pedido de agendamento',
    text: `Olá, ${a.name}!\n\nRecebemos seu pedido de consulta com Natália Souza:\n\n${summary(a)}\n\nO horário só está garantido depois da confirmação da profissional, que será enviada por e-mail.\n\nSe não foi você quem fez este pedido, ignore esta mensagem.`,
  });
  await sendMail({
    to: config.mail.professional,
    subject: `Novo pedido de agendamento — ${formatDateBR(a.appointment_date)} às ${a.appointment_time}`,
    text: `Novo pedido de agendamento:\n\nPaciente: ${a.name}\nTelefone: ${a.phone}\n${summary(a)}\n\nAcesse o painel em ${config.appUrl}/admin/ para confirmar ou cancelar.`,
  });
}

async function statusChanged(a, status) {
  if (status === 'confirmed') {
    const extra = a.modality === 'online'
      ? (config.mail.meetLink ? `\nLink da videochamada: ${config.mail.meetLink}\n` : '')
      : (config.mail.clinicAddress ? `\nEndereço: ${config.mail.clinicAddress}\n` : '');
    await sendMail({ to: a.email, subject: 'Sua consulta foi confirmada', text: `Olá, ${a.name}!\n\nSua consulta foi confirmada:\n\n${summary(a)}\n${extra}\nSe precisar cancelar ou remarcar, responda este e-mail com antecedência.` });
  } else if (status === 'cancelled') {
    await sendMail({ to: a.email, subject: 'Sua consulta foi cancelada', text: `Olá, ${a.name}.\n\nA consulta abaixo foi cancelada:\n\n${summary(a)}\n\nVocê pode solicitar um novo horário em ${config.appUrl}/agendamento/index.html.` });
  }
}

async function rescheduled(a, previous) {
  await sendMail({
    to: a.email,
    subject: 'Sua consulta foi remarcada',
    text: `Olá, ${a.name}!\n\nSua consulta foi remarcada.\n\nNovo horário:\n${summary(a)}\n\nHorário anterior: ${formatDateBR(previous.appointment_date)} às ${previous.appointment_time}.`,
  });
  await sendMail({
    to: config.mail.professional,
    subject: `Consulta remarcada — ${formatDateBR(a.appointment_date)} às ${a.appointment_time}`,
    text: `${a.name} remarcou a consulta.\n\nAnterior: ${formatDateBR(previous.appointment_date)} às ${previous.appointment_time}\nNovo: ${summary(a)}`,
  });
}

async function appointmentReminder(a) {
  await sendMail({
    to: a.email,
    subject: 'Lembrete: sua consulta é amanhã',
    text: `Olá, ${a.name}!\n\nEste é um lembrete de que sua consulta com Natália Souza está marcada para daqui a aproximadamente 24 horas:\n\n${summary(a)}\n\nSe precisar cancelar ou remarcar, acesse sua área do paciente em ${config.appUrl}/paciente/ com antecedência mínima de ${config.cancellationMinHours} horas.`,
  });
}

async function cancelledByPatient(a) {
  await sendMail({
    to: config.mail.professional,
    subject: `Consulta cancelada pelo paciente — ${formatDateBR(a.appointment_date)} às ${a.appointment_time}`,
    text: `${a.name} cancelou a consulta:\n\n${summary(a)}`,
  });
}

async function passwordReset(user, link) {
  await sendMail({
    to: user.email,
    subject: 'Redefinição de senha',
    text: `Olá, ${user.name}!\n\nPara criar uma nova senha, acesse o link abaixo (válido por 30 minutos e de uso único):\n\n${link}\n\nSe você não pediu a redefinição, ignore esta mensagem — sua senha continua a mesma.`,
  });
}

module.exports = { appointmentRequested, statusChanged, cancelledByPatient, appointmentReminder, rescheduled, passwordReset };
