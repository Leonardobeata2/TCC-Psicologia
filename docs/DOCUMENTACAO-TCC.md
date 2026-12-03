# Documentação técnica do TCC — Sistema de agendamento psicológico

> Rascunho acadêmico baseado na estrutura e nas funcionalidades encontradas no código do projeto. Deve ser revisado pela equipe e pela orientação antes da entrega. Os dados, regras de negócio e telas reais precisam ser conferidos em ambiente de execução.

## 1. Visão geral

O sistema é uma aplicação web para apresentação profissional e gerenciamento de solicitações de consultas psicológicas. O front-end é servido pelo Express; a API utiliza Node.js, Express e PostgreSQL hospedado no Supabase, acessado pelo driver `pg`. Há dois perfis principais: paciente e administradora (profissional). O paciente pode criar conta, autenticar-se, solicitar consulta e, na área autenticada, consultar, cancelar e remarcar seus próprios agendamentos dentro da antecedência permitida. A administradora gerencia os pedidos e bloqueios de agenda.

O sistema envia mensagens transacionais por SMTP quando configurado. Um processo periódico verifica consultas confirmadas dentro da janela de 24 horas e envia lembretes. O Supabase mantém os dados em PostgreSQL gerenciado; a API se conecta pelo backend e as tabelas têm RLS habilitado, sem acesso direto pelas chaves públicas.

## 2. Escopo funcional

### 2.1 Atores

- **Visitante:** navega pelo site público, consulta horários disponíveis e solicita agendamento.
- **Paciente autenticado:** acessa sua área, consulta agendamentos vinculados à conta e solicita cancelamento ou remarcação.
- **Administradora/profissional:** acessa o painel administrativo, confirma/cancela/conclui consultas e cria ou remove bloqueios de agenda.
- **Serviço de e-mail:** recebe eventos do sistema e entrega mensagens aos destinatários configurados.

### 2.2 Diagrama de casos de uso

```mermaid
flowchart LR
  V[Visitante] --> U1((Visualizar site))
  V --> U2((Consultar disponibilidade))
  V --> U3((Solicitar consulta))
  P[Paciente autenticado] --> U4((Entrar ou criar conta))
  P --> U5((Visualizar minhas consultas))
  P --> U6((Cancelar consulta))
  P --> U7((Remarcar consulta))
  A[Administradora] --> U8((Gerenciar agendamentos))
  A --> U9((Confirmar ou cancelar consulta))
  A --> U10((Bloquear horários))
  S[Agendador] --> U11((Enviar lembrete 24h antes))
  U3 --> E[Serviço de e-mail]
  U6 --> E
  U7 --> E
  U9 --> E
  U11 --> E
```

## 3. Requisitos do sistema

### 3.1 Requisitos funcionais

| ID | Requisito |
|---|---|
| RF01 | O sistema deve apresentar as informações públicas da profissional e os meios de navegação do site. |
| RF02 | O visitante deve consultar horários livres em dias úteis dentro do horizonte configurado. |
| RF03 | O visitante deve solicitar uma consulta informando nome, e-mail, telefone, modalidade, data e horário. |
| RF04 | O sistema deve impedir duas consultas ativas no mesmo horário. |
| RF05 | O sistema deve permitir cadastro, login, logout e recuperação de senha do paciente. |
| RF06 | O paciente autenticado deve visualizar apenas os agendamentos vinculados à sua conta. |
| RF07 | O paciente deve cancelar uma consulta pendente ou confirmada respeitando a antecedência mínima configurada. |
| RF08 | O paciente deve remarcar uma consulta para um horário livre, respeitando a antecedência mínima configurada. |
| RF09 | A administradora deve visualizar os agendamentos e alterar seus estados conforme as transições permitidas. |
| RF10 | A administradora deve criar e remover bloqueios de dia inteiro ou horário específico. |
| RF11 | O sistema deve enviar e-mail de solicitação, mudança de estado, cancelamento e remarcação, quando o SMTP estiver configurado. |
| RF12 | O sistema deve enviar um lembrete aproximadamente 24 horas antes da consulta e evitar duplicidade por registro de envio. |
| RF13 | O sistema deve permitir ao titular exportar e solicitar exclusão de seus dados pessoais, conforme as rotas implementadas. |
| RF14 | O sistema deve permitir cópias PostgreSQL por `pg_dump` e usar os recursos de backup gerenciado do Supabase. |

### 3.2 Requisitos não funcionais

| ID | Requisito |
|---|---|
| RNF01 | A aplicação deve funcionar em navegadores modernos e adaptar-se a telas móveis. |
| RNF02 | Senhas devem ser armazenadas por hash bcrypt, nunca em texto puro. |
| RNF03 | Rotas privadas devem exigir autenticação e autorização por perfil. |
| RNF04 | Cookies de sessão devem utilizar HttpOnly, SameSite e Secure em produção. |
| RNF05 | A API deve validar entradas, limitar tentativas e proteger operações contra CSRF. |
| RNF06 | O servidor deve disponibilizar apenas arquivos da pasta pública. |
| RNF07 | O banco deve aplicar restrições de integridade e índices para impedir conflito de horários. |
| RNF08 | Configurações sensíveis devem ser fornecidas por variáveis de ambiente. |
| RNF09 | O sistema deve registrar erros operacionais no log do servidor sem expor detalhes internos ao usuário. |

## 4. Modelo entidade-relacionamento

### 4.1 Diagrama ER

```mermaid
erDiagram
  USERS ||--o{ APPOINTMENTS : "possui"
  USERS ||--o{ PASSWORD_RESETS : "solicita"
  USERS {
    int id PK
    string name
    string email UK
    string password_hash
    string google_id UK
    string role
    boolean email_verified
    int token_version
    datetime created_at
  }
  APPOINTMENTS {
    int id PK
    int user_id FK
    string name
    string email
    string phone
    string modality
    date appointment_date
    string appointment_time
    string status
    boolean reminder_sent
    datetime created_at
  }
  PASSWORD_RESETS {
    int id PK
    int user_id FK
    string token_hash
    datetime expires_at
    boolean used
  }
  AVAILABILITY_BLOCKS {
    int id PK
    date block_date
    string block_time
    string reason
    datetime created_at
  }
```

A relação entre usuário e agendamento é opcional (`user_id` aceita nulo), pois o fluxo público permite solicitar horário sem autenticação. A unicidade de horário ativo é garantida por índice parcial para que um horário cancelado possa voltar a ser oferecido. `availability_blocks` representa indisponibilidades da profissional e não depende de usuário.

## 5. Regras de negócio

1. A agenda oferece apenas horários definidos por configuração e dias úteis futuros dentro do limite configurado.
2. Um horário não pode possuir mais de um agendamento não cancelado.
3. A solicitação inicial possui estado `pending`; a profissional pode confirmar ou cancelar.
4. Um agendamento confirmado pode ser concluído ou cancelado; estados finais não podem ser reabertos pela rota administrativa.
5. O paciente só pode consultar ou alterar agendamentos associados ao seu `user_id`.
6. Cancelamento e remarcação exigem antecedência mínima definida por `CANCELLATION_MIN_HOURS` (padrão: 24 horas).
7. Ao remarcar, o sistema verifica data, horário, bloqueios e conflito de agenda. O lembrete anterior é invalidado para que a nova data possa receber outro lembrete.
8. O lembrete é enviado uma vez por consulta confirmada; após envio, `reminder_sent` é marcado.
9. O agendador é executado dentro do processo Node.js. Em hospedagem com suspensão automática ou múltiplas instâncias, deve-se garantir execução contínua ou migrar o agendamento para um serviço externo.

## 6. Segurança, ameaças e mitigações

| Ameaça | Impacto possível | Mitigação existente/planejada | Evidência a coletar |
|---|---|---|---|
| Acesso não autorizado a dados de outro paciente | Exposição de dados pessoais | Sessão autenticada e consulta por `user_id`; testes de acesso cruzado | Teste automatizado de IDOR |
| Senhas expostas | Comprometimento de contas | Hash bcrypt e recuperação com token de uso único | Inspeção do banco e teste de reset |
| Força bruta de login | Tomada de conta | Rate limit por IP | Teste de limite de tentativas |
| CSRF | Operações executadas sem intenção | Verificação de origem e cookie SameSite | Teste com Origin externo |
| XSS por dados inseridos | Execução de script no navegador | Escape de dados na interface e CSP | Testes de entrada com HTML/JS |
| Dupla reserva concorrente | Conflito na agenda | Índice único parcial PostgreSQL e tratamento de conflito | Teste concorrente de agendamento |
| Vazamento de `.env` ou banco | Exposição de segredos/dados | Somente `public/` é servida | Testes HTTP para caminhos internos |
| E-mail de lembrete duplicado | Incômodo e perda de confiança | Coluna `reminder_sent` e marcação após envio | Teste de execução repetida do agendador |
| Perda ou corrupção do banco | Indisponibilidade e perda de histórico | Backups Supabase e exportação `pg_dump` com retenção configurável | Restauração periódica em cópia |
| Roubo de sessão | Acesso indevido | Cookie HttpOnly, Secure em produção, SameSite e versão de token | Inspeção de atributos do cookie |

### 6.1 Limitações conhecidas

- O lembrete depende de o processo Node.js estar ativo; a implantação deve garantir processo contínuo.
- A cópia local de `pg_dump` não substitui backup externo nem os backups gerenciados do Supabase; deve ser enviada para armazenamento protegido.
- O projeto não implementa, nesta versão, confirmação do endereço de e-mail do paciente. Portanto, o sistema deve tratar o e-mail informado como dado ainda não verificado. A confirmação de e-mail foi deliberadamente mantida fora do escopo desta alteração.
- Não foi implementado 2FA administrativo nem trilha completa de auditoria de ações. São melhorias futuras.
- O uso de dados reais em demonstrações acadêmicas deve ser evitado; utilizar dados fictícios.

## 7. LGPD e ética profissional

O sistema trata dados pessoais como nome, e-mail e telefone e informações relacionadas à marcação de atendimento psicológico. O contexto de atendimento pode revelar ou permitir inferir dados sensíveis referentes à saúde; por isso, o tratamento deve observar finalidade, necessidade, transparência, segurança e acesso restrito.

Para a versão acadêmica, recomenda-se:

- documentar quem atua como controlador e operador, as finalidades e a base legal aplicável, com validação da profissional e orientação jurídica;
- coletar apenas os dados necessários à solicitação e gestão da consulta;
- disponibilizar aviso de privacidade claro, com contato do responsável, finalidade, retenção, compartilhamentos e direitos do titular;
- restringir acesso administrativo e evitar compartilhar dados em logs, prints, apresentações ou repositórios;
- definir prazo de retenção e procedimento de descarte seguro;
- proteger backups com controle de acesso e armazenamento externo seguro;
- avaliar o conteúdo do site e a publicidade profissional conforme as normas vigentes do CFP/CRP e a orientação do conselho regional.

Este documento não substitui parecer jurídico nem validação do Conselho Regional de Psicologia. A equipe deve conferir a versão vigente do Código de Ética Profissional do Psicólogo e das normas de divulgação profissional aplicáveis, sem presumir que o software por si só garante conformidade.

## 8. Plano de testes e usabilidade

### 8.1 Testes técnicos

O projeto possui testes de integração da API em `tests/api.test.js`, cobrindo cadastro/login, recuperação de senha, disponibilidade, dupla reserva, cancelamento, permissões administrativas, bloqueios, CSRF e operações LGPD. Para a entrega, anexar o relatório real de execução de `npm test`, incluindo data, versão do Node e resultado.

Testes adicionais recomendados para esta versão:
- paciente lista apenas consultas próprias;
- paciente não cancela consulta de outra conta;
- cancelamento a menos de 24 horas é recusado;
- remarcação para horário ocupado é recusada;
- remarcação libera o horário antigo e ocupa o novo;
- remarcação reinicia o controle de lembrete;
- agendador não envia duas vezes o mesmo lembrete;
- script de backup `pg_dump` cria uma exportação PostgreSQL restaurável.

### 8.2 Teste de usabilidade com 3 a 5 participantes

Realizar com 3 a 5 pessoas adultas, usando ambiente de demonstração e dados fictícios. Não solicitar relatos de saúde nem dados pessoais reais.

**Tarefas**
1. Encontrar a página de agendamento.
2. Consultar os horários disponíveis.
3. Solicitar uma consulta de teste.
4. Criar conta e entrar na área do paciente.
5. Localizar a consulta recém-criada.
6. Encontrar a opção de remarcar ou cancelar (sem efetivar se não for necessário).

**Métricas**
- conclusão da tarefa (sim/não);
- tempo aproximado por tarefa;
- erros ou dúvidas observados;
- avaliação de facilidade em escala de 1 a 5;
- comentários espontâneos sobre clareza e confiança.

**Roteiro curto**
- Explique que está sendo avaliada a interface, não a pessoa.
- Não oriente durante a execução, exceto se houver bloqueio.
- Registre observações sem nome completo ou dado sensível.
- Ao final, pergunte: “Qual etapa foi mais fácil?”, “Em que momento teve dúvida?” e “O que mudaria?”.

**Tabela para preencher após a coleta**

| Participante | Tarefas concluídas | Dificuldades observadas | Facilidade (1–5) |
|---|---|---|---|
| P1 | A preencher | A preencher | A preencher |
| P2 | A preencher | A preencher | A preencher |
| P3 | A preencher | A preencher | A preencher |
| P4 (opcional) | A preencher | A preencher | A preencher |
| P5 (opcional) | A preencher | A preencher | A preencher |

Não inventar resultados. A análise e as conclusões devem ser escritas somente depois da realização do teste.

## 9. Arquitetura e implantação

```mermaid
flowchart TD
  Browser[Navegador] -->|HTTPS| Express[Servidor Express]
  Express --> Static[Arquivos públicos]
  Express --> API[Rotas REST]
  API --> Postgres[(PostgreSQL / Supabase)]
  API --> Mail[SMTP]
  Scheduler[Agendador interno] --> Postgres
  Scheduler --> Mail
  Backup[Script diário pg_dump] --> Postgres
  Backup --> BackupFile[(Dump PostgreSQL)]
```

A publicação deve utilizar HTTPS, variáveis de ambiente próprias para produção, SMTP configurado, `DATABASE_URL` somente no backend, RLS e backups fora do ambiente da aplicação. Como o agendador de lembretes roda em memória no processo Node.js, apenas uma instância deve executá-lo para evitar duplicidade.

## 10. Como executar e gerar evidências

```bash
npm install
cp .env.example .env
# preencher JWT_SECRET e demais variáveis
npm run check
npm test
npm run backup
npm start
```

No Windows PowerShell, copiar o arquivo de ambiente com `Copy-Item .env.example .env`. A execução do `pg_dump` deve ocorrer diariamente pelo Agendador de Tarefas do Windows ou cron no Linux, com destino externo seguro. Para migrar uma base local SQLite existente, usar `npm run migrate:sqlite` com `SQLITE_SOURCE` configurado e destino Supabase vazio.

## 11. Referências normativas a consultar

- Lei nº 13.709/2018 — Lei Geral de Proteção de Dados Pessoais (LGPD).
- Conselho Federal de Psicologia — Código de Ética Profissional do Psicólogo e resoluções vigentes sobre serviços psicológicos mediados por tecnologias e publicidade profissional.
- Documentação oficial do Node.js, Express, PostgreSQL, Supabase e node-postgres para aspectos de implantação e persistência.

> Antes da entrega, completar referências com URL, data de acesso e edição normativa efetivamente consultadas pela equipe.
