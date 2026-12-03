# Publicação e backup — Supabase

## 1. Criar e configurar o banco Supabase

1. Crie um projeto no Supabase e guarde a senha do banco em um gerenciador seguro.
2. No painel do projeto, abra **Connect** e copie a URI PostgreSQL. Em hospedagens que não suportam IPv6, use a URI do **Session pooler**.
3. No **SQL Editor**, execute na ordem:
   - `server/migrations/001_initial.sql` para criar tabelas, índices e restrições.
   - `server/migrations/002_restrict_api_roles.sql` para habilitar RLS e impedir acesso direto pelas chaves `anon`/`authenticated`.
4. Configure `DATABASE_URL` com a URI PostgreSQL e `DATABASE_SSL=true`. Se a conexão falhar por certificado não confiável, baixe o certificado raiz em **Database Settings → SSL Configuration** e configure `DATABASE_CA_CERT` com o caminho local do arquivo. Essa credencial fica somente no servidor. Nunca use ou publique a senha do banco no frontend.

O backend conecta ao PostgreSQL usando `pg`; o site continua acessando os dados somente pela API Express. Não é necessário configurar a chave `service_role` do Supabase no navegador.

## 2. Configurar e executar localmente

1. Instale Node.js 20 ou superior e execute `npm ci`.
2. Copie `.env.example` para `.env`.
3. Preencha `DATABASE_URL`, `JWT_SECRET` (32+ caracteres), `APP_URL` e as configurações de e-mail.
4. Execute `npm run check` e `npm test`.
5. Inicie com `npm start` e confira `/api/health`.

O schema precisa ser aplicado no Supabase antes de iniciar. O teste automatizado usa um PostgreSQL em memória e não requer credenciais Supabase.

## 3. Importar os dados de um SQLite existente

Faça primeiro uma cópia segura do arquivo SQLite. Se não existe banco SQLite antigo, pule esta etapa. A migração não apaga nem altera o arquivo de origem, e só importa quando as quatro tabelas de destino estão vazias. O processo inteiro é transacional: uma falha reverte a importação.

No PowerShell, defina `SQLITE_SOURCE` com o caminho do banco antigo e rode:

```powershell
$env:SQLITE_SOURCE = ".\data\database.sqlite"
npm run migrate:sqlite
```

O comando usa `DATABASE_URL` do `.env`, preserva os IDs e senhas existentes, e transfere usuários, agendamentos, tokens de recuperação e bloqueios. Confira os registros no Supabase antes de publicar a nova versão. Mantenha o SQLite antigo guardado até concluir a verificação.

Se não houver dados anteriores, basta aplicar as migrações SQL e criar o primeiro admin.

## 4. Render

- Crie um Web Service com build `npm ci` e start `npm start`.
- Configure `DATABASE_URL` como variável secreta no painel do Render, usando a URI PostgreSQL do Supabase (normalmente Session pooler).
- Configure `NODE_ENV=production`, `JWT_SECRET`, `APP_URL` HTTPS, `TRUST_PROXY=1`, SMTP e os demais valores necessários.
- Não é necessário Persistent Disk para a base de dados: ela fica no Supabase.
- Configure a rotina de backup fora do disco efêmero do Render e mantenha ao menos uma cópia externa criptografada.

O arquivo `render.yaml` define os valores não secretos e solicita `DATABASE_URL` no painel após a criação do serviço.

## 5. Railway ou VPS Linux

No Railway, use `npm ci` e `npm start`, configure as variáveis de ambiente e cadastre a URI Supabase como segredo `DATABASE_URL`.

Em VPS, instale Node.js 20+, configure um usuário de sistema sem privilégios, clone o projeto, execute `npm ci` e mantenha o processo com `systemd`. Use Nginx ou Caddy com TLS, `TRUST_PROXY=1` e `APP_URL=https://seu-dominio`.

Como o Supabase é compartilhado, a API pode ter mais de uma instância. O agendador de lembretes, porém, roda no processo Node. Mantenha apenas uma instância com o agendador ativo para evitar lembretes duplicados.

## 6. Backup PostgreSQL

O projeto oferece `npm run backup`, que usa o utilitário `pg_dump` instalado no sistema e cria um arquivo custom-format. Configure `DATABASE_URL`; `BACKUP_DIR` escolhe a pasta local e `BACKUP_RETENTION_DAYS` controla a retenção. O arquivo local não substitui backup externo.

No Windows, instale os PostgreSQL Command Line Tools e agende `npm run backup` diariamente no Agendador de Tarefas. No Linux, instale `postgresql-client` e configure cron, por exemplo:

```cron
0 2 * * * cd /opt/natalia-psicologia && /usr/bin/npm run backup >> /var/log/natalia-backup.log 2>&1
```

Copie o dump para armazenamento externo privado, criptografado e com versionamento. O Supabase também oferece backups gerenciados conforme o plano do projeto; confira o período de retenção aplicável. Teste a restauração periodicamente em um projeto separado e não use dados reais em ambientes de teste compartilhados.

## 7. Verificação antes e depois da publicação

- As migrações SQL foram aplicadas na ordem e a API inicia com `DATABASE_URL`.
- `/api/health` retorna `{"status":"ok"}`.
- Cadastro, login, agendamento, cancelamento, remarcação, bloqueios e e-mails foram testados.
- As tabelas não ficam acessíveis pelas chaves `anon`/`authenticated`; o RLS e os privilégios foram aplicados.
- A URI com senha do banco existe somente nas variáveis do backend, nunca em `public/`.
- Foi gerado um dump e uma restauração de teste foi concluída.
- `APP_URL` usa HTTPS e os cookies de sessão estão com `Secure`.
- O processo responsável pelos lembretes permanece ativo.
