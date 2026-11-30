# Natália Souza Psicologia — instalação e execução

Este projeto contém o site, as páginas de login e agendamento, o painel administrativo e uma API em Node.js/Express. Os dados são armazenados localmente em SQLite.

## Estrutura de pastas

```text
TCC/
├── public/          ← única pasta servida pela web (site, login, agendamento, admin, imagens)
├── server/          ← API: app.js, routes/, middleware/, services/, db.js, mailer.js, config.js
├── scripts/         ← utilitários (criar administrador)
├── tests/           ← testes automatizados da API
├── data/            ← banco SQLite (criado automaticamente; NUNCA é servido pela web)
└── .env             ← configurações e segredos (você cria a partir de .env.example)
```

## 1. Requisitos

Antes de começar, instale:

- **Node.js 20 ou superior** (a instalação do Node.js também instala o npm).
- **Visual Studio Code** ou outro editor de código (opcional, mas recomendado).
- Um navegador atualizado.

> Não é necessário instalar MySQL, XAMPP ou configurar um servidor de banco de dados. O arquivo SQLite é criado automaticamente pelo projeto.

Confira se Node.js e npm estão instalados abrindo um terminal e executando:

```bash
node -v
npm -v
```

Os dois comandos devem mostrar suas versões. Se algum comando não for reconhecido, instale o Node.js e abra um novo terminal.

## 2. Extrair e abrir o projeto

1. Extraia o arquivo ZIP para uma pasta do computador.
2. Abra a pasta extraída chamada `TCC` no VS Code.
3. No VS Code, abra **Terminal → Novo Terminal**.
4. Confirme que o terminal está dentro da pasta `TCC` — a pasta onde está o arquivo `package.json`.

## 3. Instalar as dependências

No terminal, execute:

```bash
npm install
```

Aguarde a instalação terminar. Esse comando baixa as bibliotecas necessárias e cria a pasta `node_modules`.

## 4. Configurar as variáveis de ambiente

Crie um arquivo chamado `.env` na raiz da pasta `TCC`, no mesmo nível de `package.json`.

Copie o conteúdo de `.env.example` para dentro de `.env` e troque `JWT_SECRET` por uma chave aleatória longa, com pelo menos 32 caracteres. Para gerar uma:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

O `.env.example` documenta todas as variáveis (porta, fuso horário, horários oferecidos, Google, e-mail). Use sempre a sua própria chave secreta. Não compartilhe o arquivo `.env` nem publique essa chave.

### Como criar o `.env` no Windows

No PowerShell, estando na pasta `TCC`, você pode executar:

```powershell
Copy-Item .env.example .env
```

Depois abra `.env` no editor e altere o valor de `JWT_SECRET`.

## 5. Iniciar o projeto

Para iniciar em modo de desenvolvimento (reinicia o servidor quando os arquivos do backend mudam):

```bash
npm run dev
```

Ou, para iniciar normalmente:

```bash
npm start
```

Quando aparecer uma mensagem indicando que o servidor está disponível, abra no navegador:

**http://localhost:3000**

Para verificar a sintaxe dos principais arquivos JavaScript, execute `npm run check`. Para rodar os testes automatizados da API, execute `npm test`.

Para verificar se a API está respondendo, acesse:

**http://localhost:3000/api/health**

A resposta esperada é um JSON com `"status":"ok"`.

Para encerrar o servidor, volte ao terminal e pressione `Ctrl + C`.

## 6. Banco de dados

Na primeira inicialização, o projeto cria automaticamente:

```text
TCC/
└── data/
    └── database.sqlite
```

O banco guarda contas, agendamentos, bloqueios de agenda e tokens de recuperação de senha. Para preservar os dados, faça cópias de segurança do arquivo `data/database.sqlite` com o servidor parado. Não apague a pasta `data` se quiser manter os cadastros e agendamentos.

## 7. Criar o primeiro usuário administrador

O cadastro normal cria uma conta de paciente. Para criar a conta administrativa da profissional, mantenha o servidor parado e execute na pasta `TCC`:

```bash
node scripts/create-admin.js "Nome da profissional" "email@exemplo.com" "UmaSenhaForteCom12Caracteres"
```

Use o nome, o e-mail e uma senha próprios. O script exige uma senha com pelo menos 12 caracteres. Depois, inicie o servidor novamente com `npm run dev` e entre usando o e-mail e a senha definidos.

As rotas administrativas e o painel em `http://localhost:3000/admin/` exigem uma conta com perfil `admin`. No painel, é possível listar consultas, filtrar por status, confirmar, cancelar e concluir agendamentos (cancelado e concluído são estados finais) e **bloquear datas ou horários** (feriados, férias). Os horários oferecidos ficam na variável `SLOTS` do `.env`.

## 8. Configurar o login com Google

O fluxo OAuth 2.0 está implementado, mas precisa das credenciais do Google para funcionar. Deixe `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` vazios até obter as credenciais; o botão exibirá uma mensagem clara enquanto não estiver configurado.

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/).
2. Crie ou selecione um projeto.
3. Em **APIs e serviços → Tela de permissão OAuth**, configure o aplicativo e informe os dados solicitados. Para testes, adicione os e-mails dos testadores.
4. Em **APIs e serviços → Credenciais**, crie um **ID do cliente OAuth** do tipo **Aplicativo da Web**.
5. Em **Origens JavaScript autorizadas**, adicione `http://localhost:3000`.
6. Em **URIs de redirecionamento autorizados**, adicione exatamente `http://localhost:3000/api/auth/google/callback`.
7. Copie o ID do cliente e a chave secreta para `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` no arquivo `.env`.
8. Confirme que `GOOGLE_REDIRECT_URI` está igual ao endereço cadastrado no Google Cloud Console.
9. Reinicie o servidor (`Ctrl + C` e depois `npm run dev`). Abra o site por `http://localhost:3000`, nunca abrindo os arquivos HTML diretamente.

No primeiro login, uma conta será criada automaticamente. Se já existir uma conta com o mesmo e-mail verificado pelo Google, o login Google será vinculado a ela. O perfil e a função existentes são preservados. O banco SQLite recebe a coluna `google_id` automaticamente, sem apagar os usuários atuais.

**Importante:** para publicar o site, use HTTPS e cadastre no Google Cloud Console as origens e o URI de callback do domínio real. Não compartilhe nem envie o `GOOGLE_CLIENT_SECRET` ou o arquivo `.env`.

## 9. Recuperação de senha e outras integrações externas

- Na tela de login, clique em **Esqueceu sua senha?** e informe o e-mail.
- Em ambiente de desenvolvimento, quando uma recuperação é solicitada para um e-mail cadastrado, o link temporário é exibido no terminal onde o servidor está rodando. Abra esse link para definir uma nova senha. O token expira em 30 minutos e só pode ser usado uma vez.
- **E-mails automáticos:** o sistema envia (a) pedido recebido ao paciente, (b) aviso de novo pedido à profissional (`PROFESSIONAL_EMAIL`), (c) confirmação ou cancelamento da consulta (com `MEET_LINK` para consultas online e `CLINIC_ADDRESS` para presenciais) e (d) o link de redefinição de senha. Para ativar, preencha `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `MAIL_FROM` no `.env` (serve qualquer SMTP: Brevo, Resend, Gmail com senha de app etc.). Sem SMTP, em desenvolvimento o texto do e-mail aparece no terminal; em produção nada é enviado.

## 10. Solução de problemas

### `node` ou `npm` não é reconhecido

Instale o Node.js 20 ou superior, feche e abra novamente o terminal e confira `node -v` e `npm -v`.

### Erro informando que `JWT_SECRET` precisa ter pelo menos 32 caracteres

Confira se existe um arquivo `.env` na raiz do projeto e se o valor de `JWT_SECRET` tem 32 caracteres ou mais. Não deixe o valor de exemplo sem trocar.

### `EADDRINUSE` ou porta 3000 já está em uso

Feche o outro processo que está usando a porta ou altere `PORT` no `.env` para outra porta livre, por exemplo `3001`. Nesse caso, acesse `http://localhost:3001`.

### Erro durante `npm install` relacionado ao `better-sqlite3`

Confirme que está usando uma versão compatível do Node.js (20 ou superior) e tente novamente. Se persistir, copie a mensagem completa do terminal para investigar; não apague arquivos do projeto aleatoriamente.

### A página não abre

Confirme que o servidor continua em execução no terminal, que não há mensagens de erro e que você está acessando a porta indicada na mensagem de inicialização.

## 11. Segurança e LGPD — o que já está implementado

- Somente a pasta `public/` é servida; banco, código e `.env` não ficam acessíveis pela web.
- Senhas com bcrypt; sessão em cookie HttpOnly; sessões encerradas ao redefinir a senha; papel (admin/paciente) conferido no banco a cada requisição.
- Política de Segurança de Conteúdo (CSP), cabeçalhos do Helmet e verificação de origem (anti-CSRF).
- Limite de requisições em login, cadastro, recuperação de senha, agendamento e consulta de horários; campo-isca (honeypot) e limite de pedidos ativos por e-mail.
- Conta criada com e-mail de outra pessoa não pode "sequestrar" o login Google dela.
- Página de Política de Privacidade (`/privacidade.html`), exportação (`GET /api/auth/me/export`) e exclusão (`DELETE /api/auth/me`) dos dados do próprio usuário.

## 12. Antes de publicar (checklist)

1. Preencher na `public/privacidade.html` o e-mail de contato real e conferir o CRP em `public/index.html` (hoje `CRP 06/000000`).
2. Definir `NODE_ENV=production`, uma `JWT_SECRET` nova e `APP_URL` com o domínio `https://…`; definir `TRUST_PROXY=1` se estiver atrás de proxy.
3. Configurar SMTP e `PROFESSIONAL_EMAIL`.
4. Cadastrar o domínio real no Google Cloud (se usar login Google).
5. Trocar as fotos de exemplo por fotos reais e preencher os links das redes sociais.
6. Configurar backup diário com `npm run backup` e armazenar uma cópia externa protegida.
7. Revisar o texto do site com as normas de publicidade do Conselho Federal de Psicologia.

Este projeto é uma base acadêmica para o TCC. Não utilize dados reais de pacientes em ambiente de teste sem as medidas adequadas.

Para detalhes das rotas da API, consulte também [`README-BACKEND.md`](README-BACKEND.md).

### O login Google informa que não foi configurado

Confira se `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI` estão preenchidos no `.env` e reinicie o servidor.

### Erro `redirect_uri_mismatch`

O URI em `GOOGLE_REDIRECT_URI` precisa ser idêntico ao cadastrado em **URIs de redirecionamento autorizados** no Google Cloud Console, incluindo protocolo, porta, caminho e ausência/presença de barra final.

### O Google informa que o aplicativo não foi verificado ou que o acesso está bloqueado

Se o aplicativo estiver em modo de teste, adicione a conta Google em **Público-alvo → Usuários de teste** na tela de permissão OAuth.


## Área do paciente, remarcação e lembretes

Após cadastro ou login, pacientes são encaminhados para `/paciente/`, onde podem consultar agendamentos vinculados à conta, cancelar e remarcar. Pedidos feitos enquanto a pessoa estiver autenticada ficam associados ao usuário. Cancelamento e remarcação exigem antecedência mínima configurada em `CANCELLATION_MIN_HOURS` (padrão de 24 horas).

O servidor verifica periodicamente as consultas que ocorrerão nas próximas 24 horas e envia um lembrete por e-mail. `REMINDER_POLL_MS` controla o intervalo de verificação (padrão: 60 segundos). O processo precisa permanecer ativo; em produção, configure uma instância persistente e SMTP funcional.

## Backup automático do SQLite

Execute `npm run backup` para criar uma cópia consistente do banco em `BACKUP_DIR` (padrão `./backups`). A retenção padrão é de 30 dias (`BACKUP_RETENTION_DAYS`). Configure o Agendador de Tarefas do Windows ou cron para executar o comando diariamente e sincronize a pasta de backup com armazenamento externo protegido. Não mantenha a única cópia no mesmo disco do banco.

## Documentação do TCC

O rascunho técnico, os diagramas Mermaid, requisitos, ameaças e mitigações, discussão de LGPD/ética e roteiro de teste de usabilidade estão em [`docs/DOCUMENTACAO-TCC.md`](docs/DOCUMENTACAO-TCC.md). Os resultados do teste de usabilidade devem ser preenchidos somente depois da aplicação real com 3 a 5 participantes.


## Painel administrativo

O painel administrativo está disponível em `/admin/` após autenticação com uma conta de perfil `admin`.
A interface usa o layout do painel visual de referência, mas os dados são carregados da API e do SQLite:
- Visão geral com consultas do dia, próximos atendimentos, pacientes identificados por e-mail e pendências.
- Agenda semanal dinâmica, com consultas reais (sem os pacientes fictícios do protótipo).
- Lista de pacientes derivada dos agendamentos existentes; não cria uma tabela duplicada de dados pessoais.
- Atendimentos com filtros e ações de confirmar, cancelar e concluir, respeitando as transições de status do servidor.
- Configurações de bloqueio de datas e horários da agenda.

A rota `GET /api/admin/patients` é protegida pelo mesmo middleware de autenticação e autorização administrativa das demais rotas `/api/admin`.
"# clinica-natalia-souza" 
