# Publicação e rotina de backup

## 1. Preparação local

1. Instale Node.js 20 ou superior.
2. Execute `npm ci`.
3. Copie `.env.example` para `.env`.
4. Gere um segredo longo para `JWT_SECRET` e configure `APP_URL`, `NODE_ENV=production`, SMTP e e-mail da profissional.
5. Execute `npm run check` e `npm test`.
6. Inicie com `npm start` e confira `/api/health`.

Não envie `.env`, banco SQLite, backups ou dados reais de pacientes para o Git.

## 2. Render

- Crie um Web Service a partir do repositório.
- Build command: `npm ci`.
- Start command: `npm start`.
- Configure as variáveis do `.env` no painel do serviço.
- Anexe um Persistent Disk e defina `DB_PATH` para um caminho dentro do disco, por exemplo `/var/data/database.sqlite`.
- Defina `BACKUP_DIR` em um diretório persistente, mas lembre-se de que backup no mesmo disco não protege contra perda do disco.
- Habilite HTTPS/domínio e configure `APP_URL` com o endereço HTTPS real e `TRUST_PROXY=1` se exigido pela topologia da plataforma.
- Mantenha uma única instância de aplicação enquanto o agendador e o SQLite forem locais ao processo/volume.

## 3. Railway

- Crie um projeto a partir do repositório e configure o serviço Node.
- Build command: `npm ci`; start command: `npm start`.
- Adicione um Volume persistente e configure `DB_PATH` para o caminho montado no volume.
- Cadastre variáveis de ambiente equivalentes ao `.env`.
- Gere domínio HTTPS e configure `APP_URL`.
- Não escale horizontalmente esta versão com SQLite local e agendador em memória sem migrar o banco e o agendador para serviços compartilhados.

## 4. VPS Linux

Instale Node.js 20+, configure um usuário de sistema sem privilégios, clone o projeto, execute `npm ci` e configure `.env`. Use `systemd` para manter `npm start` ativo e reiniciar em falhas. Coloque Nginx ou Caddy como proxy reverso com certificado TLS. Configure `TRUST_PROXY=1`, `APP_URL=https://seu-dominio` e `NODE_ENV=production`.

Exemplo de unidade systemd (ajuste caminhos e usuário):

```ini
[Unit]
Description=Sistema de agendamento psicológico
After=network.target

[Service]
Type=simple
User=app
WorkingDirectory=/opt/natalia-psicologia
Environment=NODE_ENV=production
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

## 5. Backup diário

O comando `npm run backup` usa a API de backup online do SQLite para criar uma cópia consistente, sem depender de copiar um arquivo WAL aberto manualmente. A retenção local padrão é de 30 dias.

### Windows

Crie uma tarefa no Agendador de Tarefas:
- Gatilho: diariamente, por exemplo às 02:00.
- Ação: iniciar `cmd.exe`.
- Argumentos: `/c cd /d "C:\caminho\do\projeto" && npm run backup`.
- Executar com uma conta que tenha permissão de leitura do banco e escrita no diretório de backup.

### Linux (cron)

Execute `crontab -e` e adicione, ajustando o caminho:

```cron
0 2 * * * cd /opt/natalia-psicologia && /usr/bin/npm run backup >> /var/log/natalia-backup.log 2>&1
```

### Cópia externa

O backup local é apenas a primeira camada. Configure uma rotina adicional para copiar os arquivos gerados para armazenamento externo criptografado e com acesso restrito (por exemplo, bucket privado com versionamento ou ferramenta de sincronização segura). Teste a restauração periodicamente em outro diretório/servidor. Nunca use dados reais em testes de restauração compartilhados.

## 6. Verificação pós-publicação

- `/api/health` retorna `{"status":"ok"}`.
- O site usa HTTPS e os cookies de sessão têm `Secure`.
- Login, cadastro, agendamento, cancelamento, remarcação e e-mails foram testados com endereços de teste.
- O processo permanece ativo para executar os lembretes.
- O banco está em volume persistente.
- Um backup foi gerado e uma restauração de teste foi concluída.
- Não há `.env`, arquivos SQLite ou diretório de backup acessíveis publicamente.
