# Backend — Natália Souza | Psicóloga

## O que existe
- Cadastro e login (bcrypt + JWT em cookie HttpOnly) e login com Google (OAuth 2.0).
- Recuperação de senha com token de uso único (30 min); a troca de senha encerra as sessões abertas.
- Agendamento salvo em SQLite, com validação no servidor, bloqueio de dupla reserva (índice único parcial) e horários configuráveis.
- Bloqueios de agenda (dia inteiro ou horário) feitos pela profissional.
- E-mails automáticos (pedido recebido, aviso à profissional, confirmação/cancelamento/remarcação, lembrete 24h antes de consultas confirmadas e redefinição de senha).
- LGPD: exportar e excluir os próprios dados.

## Organização do código
```
server/
  index.js            inicia o servidor
  app.js              monta o Express (segurança, limites, rotas, arquivos estáticos de public/)
  config.js           lê o .env
  db.js               tabelas e migrações do SQLite
  mailer.js           envio SMTP (nodemailer)
  validators.js       validação de e-mail, telefone, nome e senha
  middleware/auth.js  sessão e permissões
  services/           schedule.js (datas e horários livres), notifications.js (e-mails), reminderScheduler.js (lembretes)
  routes/             auth.js, appointments.js, admin.js
tests/api.test.js     testes de integração (npm test)
```

## Endpoints
**Autenticação** (`/api/auth`)
- `POST /register` `{ name, email, password }` · `POST /login` `{ email, password }` · `POST /logout`
- `GET /me` · `GET /me/export` (baixa os próprios dados) · `DELETE /me` `{ confirm: "EXCLUIR" }`
- `POST /forgot-password` `{ email }` · `POST /reset-password` `{ token, password }`
- `GET /google` e `GET /google/callback` (login com Google)

**Agendamento** (`/api/appointments`)
- `GET /availability?date=AAAA-MM-DD` — horários livres (dia útil futuro, até 180 dias)
- `POST /` `{ name, email, phone, modality, date, time }` — cria pedido (`pending`)
- `GET /policy` — antecedência mínima para cancelamento/remarcação
- `GET /mine` · `POST /:id/cancel` · `PATCH /:id/reschedule` `{ date, time }` — consultas da pessoa logada; cancelamento/remarcação exigem antecedência mínima (padrão 24h)

**Administração** (`/api/admin`, perfil `admin`)
- `GET /appointments?status=` · `PATCH /appointments/:id` `{ status }` — `pending→confirmed|cancelled`, `confirmed→completed|cancelled`
- `GET /blocks` · `POST /blocks` `{ date, time?, reason? }` · `DELETE /blocks/:id`

## Testes
`npm test` roda a API com banco em memória e verifica, entre outros: que banco/código não são servidos, dupla reserva, cancelamento, permissões do admin, e-mails, bloqueios, limites de requisição, CSRF e exclusão de dados (LGPD).

## Criar primeiro acesso administrativo
`node scripts/create-admin.js "Natália Souza" "email@exemplo.com" "UmaSenhaForteCom12Caracteres"`
