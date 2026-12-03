
const app = document.getElementById("app");

const estado = {
  etapa: 0,
  nome: "",
  email: "",
  telefone: "",
  modalidade: "presencial",
  data: "",
  horario: "",
  website: "",
  mes: new Date().getMonth(),
  ano: new Date().getFullYear()
};

let horariosDisponiveis = [];
async function apiAgenda(url, options={}) {
  const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir a operação.");
  return data;
}

const nomesMeses = [
  "Janeiro", "Fevereiro", "Março", "Abril",
  "Maio", "Junho", "Julho", "Agosto",
  "Setembro", "Outubro", "Novembro", "Dezembro"
];

const nomesDias = [
  "Domingo", "Segunda-feira", "Terça-feira",
  "Quarta-feira", "Quinta-feira", "Sexta-feira",
  "Sábado"
];

function escapar(valor) {
  return String(valor).replace(/[&<>"']/g, caractere => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[caractere]);
}

function dataLocal(ano, mes, dia) {
  return [
    ano,
    String(mes + 1).padStart(2, "0"),
    String(dia).padStart(2, "0")
  ].join("-");
}

function formatarData(valor) {
  if (!valor) return "";

  const [ano, mes, dia] = valor.split("-").map(Number);
  const data = new Date(ano, mes - 1, dia);

  return `${nomesDias[data.getDay()]}, ${dia} de ${nomesMeses[mes - 1]}`;
}

function dataValida(valor) {
  if (!valor) return false;

  const [ano, mes, dia] = valor.split("-").map(Number);
  const data = new Date(ano, mes - 1, dia);
  const hoje = new Date();

  hoje.setHours(0, 0, 0, 0);

  const limite = new Date(hoje);
  limite.setDate(limite.getDate() + 180);

  return (
    data.getFullYear() === ano &&
    data.getMonth() === mes - 1 &&
    data.getDate() === dia &&
    data > hoje &&
    data <= limite &&
    data.getDay() !== 0 &&
    data.getDay() !== 6
  );
}

function datasDoMes() {
  const primeiroDia = new Date(estado.ano, estado.mes, 1);
  const quantidadeDias = new Date(
    estado.ano,
    estado.mes + 1,
    0
  ).getDate();

  // A semana começa na segunda-feira.
  const deslocamento = (primeiroDia.getDay() + 6) % 7;
  const celulas = [];

  for (let i = 0; i < deslocamento; i++) {
    celulas.push('<span aria-hidden="true"></span>');
  }

  for (let dia = 1; dia <= quantidadeDias; dia++) {
    const valor = dataLocal(estado.ano, estado.mes, dia);
    const data = new Date(estado.ano, estado.mes, dia);
    const disponivel = dataValida(valor);
    const selecionado = estado.data === valor;

    celulas.push(`
      <button
        type="button"
        class="dia ${disponivel ? "disponivel" : ""} ${selecionado ? "selecionado" : ""}"
        data-action="escolher-data"
        data-data="${valor}"
        ${disponivel ? "" : "disabled"}
        ${selecionado ? 'aria-pressed="true"' : 'aria-pressed="false"'}
        aria-label="${dia} de ${nomesMeses[estado.mes]}"
      >${dia}</button>
    `);
  }

  return celulas.join("");
}

function progresso() {
  if (estado.etapa === 0 || estado.etapa === 5) {
    return "";
  }

  return `
    <p class="progresso">
      <span class="trilho">
        <span style="width:${((estado.etapa + 1) / 6) * 100}%"></span>
      </span>
      ${estado.etapa + 1} de 6
    </p>
  `;
}

function decoracao() {
  return `
    <span class="ramo ramo-esquerdo" aria-hidden="true">❧</span>
    <span class="ramo ramo-direito" aria-hidden="true">❧</span>
  `;
}

function botoesNavegacao(texto = "Próximo →") {
  return `
    <div class="navegacao">
      <button class="botao botao-secundario"
        type="button" data-action="voltar">← Voltar</button>
      <button class="botao" type="submit">${texto}</button>
    </div>
    ${progresso()}
  `;
}

function telaInicio() {
  return `
    <section class="tela tela-inicio">
      ${decoracao()}
      <p class="etiqueta">AGENDAMENTO ONLINE</p>
      <h1>Olá! que bom que você veio.</h1>
      <p class="descricao">
        Para agendar sua consulta, vamos começar com
        algumas informações. Todo o processo é seguro,
        simples e feito com muito cuidado.
      </p>
      <button type="button" class="botao"
        data-action="comecar">Começar →</button>
      <p class="progresso">Bem-vindo(a) · Etapa 1 de 6</p>
    </section>
  `;
}

function telaDados() {
  return `
    <section class="tela">
      ${decoracao()}
      <h2>Seus dados</h2>
      <p class="subtitulo">
        Preencha as informações para continuar com o agendamento.
      </p>

      <form class="formulario" id="formDados">
        <div hidden aria-hidden="true">
          <label for="website">Não preencha este campo</label>
          <input id="website" name="website" tabindex="-1" autocomplete="off">
        </div>
        <div class="campo">
          <label for="nome">Nome completo</label>
          <input id="nome" name="nome" autocomplete="name"
            placeholder="Digite seu nome completo"
            value="${escapar(estado.nome)}"
            minlength="3" maxlength="120" required>
        </div>

        <div class="campo">
          <label for="email">E-mail</label>
          <input id="email" name="email" type="email"
            autocomplete="email" placeholder="exemplo@seuemail.com"
            value="${escapar(estado.email)}"
            maxlength="254" required>
        </div>

        <div class="campo">
          <label for="telefone">Telefone</label>
          <input id="telefone" name="telefone" type="tel"
            autocomplete="tel" inputmode="tel"
            placeholder="(11) 12345-6789"
            value="${escapar(estado.telefone)}"
            minlength="10" maxlength="20" required>
        </div>

        <p class="erro" id="erroDados" role="alert"></p>
        ${botoesNavegacao()}
      </form>
    </section>
  `;
}

function telaModalidade() {
  return `
    <section class="tela">
      ${decoracao()}
      <h2>Escolha a modalidade</h2>
      <p class="subtitulo">
        Como você prefere realizar sua consulta?
      </p>

      <form id="formModalidade">
        <div class="modalidades">
          <button type="button"
            class="modalidade ${estado.modalidade === "presencial" ? "selecionada" : ""}"
            data-action="modalidade" data-modalidade="presencial"
            aria-pressed="${estado.modalidade === "presencial"}">
            <span class="icone-modalidade" aria-hidden="true">🪑</span>
            <strong>Presencial</strong>
            <small>Atendimento no consultório</small>
            <span class="seletor" aria-hidden="true"></span>
          </button>

          <button type="button"
            class="modalidade ${estado.modalidade === "online" ? "selecionada" : ""}"
            data-action="modalidade" data-modalidade="online"
            aria-pressed="${estado.modalidade === "online"}">
            <span class="icone-modalidade" aria-hidden="true">💻</span>
            <strong>Online</strong>
            <small>Atendimento por videochamada</small>
            <span class="seletor" aria-hidden="true"></span>
          </button>
        </div>

        ${botoesNavegacao()}
      </form>
    </section>
  `;
}

function telaData() {
  const primeiroMesPermitido = new Date(
    new Date().getFullYear(),
    new Date().getMonth(),
    1
  );
  const limiteMes = new Date();
  limiteMes.setDate(limiteMes.getDate() + 180);
  const ultimoMesPermitido = new Date(limiteMes.getFullYear(), limiteMes.getMonth(), 1);

  const mesAtual = new Date(estado.ano, estado.mes, 1);
  const podeVoltar = mesAtual > primeiroMesPermitido;
  const podeAvancar = mesAtual < ultimoMesPermitido;

  return `
    <section class="tela">
      ${decoracao()}
      <h2>Escolha o dia e o horário</h2>
      <p class="subtitulo">
        Selecione uma data e um horário para sua consulta.
      </p>

      <div class="agenda">
        <section class="painel-agenda">
          <h3>Escolha o dia</h3>

          <div class="caixa-calendario">
            <div class="mes-controles">
              <button type="button" data-action="mes-anterior"
                aria-label="Mês anterior" ${podeVoltar ? "" : "disabled"}>‹</button>

              <strong>${nomesMeses[estado.mes]} de ${estado.ano}</strong>

              <button type="button" data-action="mes-proximo"
                aria-label="Próximo mês" ${podeAvancar ? "" : "disabled"}>›</button>
            </div>

            <div class="dias-semana" aria-hidden="true">
              <span>S</span><span>T</span><span>Q</span>
              <span>Q</span><span>S</span><span>S</span><span>D</span>
            </div>

            <div class="dias-calendario">
              ${datasDoMes()}
            </div>
          </div>
        </section>

        <section class="painel-agenda">
          <h3>Escolha um horário</h3>

          <div class="caixa-horarios">
            <p class="data-escolhida">
              ${estado.data ? escapar(formatarData(estado.data)) : "Selecione um dia no calendário"}
            </p>

            <div class="lista-horarios">
              ${estado.data && dataValida(estado.data)
                ? horariosDisponiveis.map(horario => `
                    <button type="button"
                      class="horario ${estado.horario === horario ? "selecionado" : ""}"
                      data-action="escolher-horario"
                      data-horario="${horario}"
                      aria-pressed="${estado.horario === horario}">
                      ${horario}
                    </button>
                  `).join("")
                : `<p class="sem-horarios">Os horários serão exibidos após você selecionar uma data disponível.</p>`
              }
            </div>
          </div>
        </section>
      </div>

      <form id="formData">
        <p class="erro" id="erroAgenda" role="alert"></p>
        ${botoesNavegacao()}
      </form>
    </section>
  `;
}

function itemResumo(simbolo, titulo, valor) {
  return `
    <div class="item-resumo">
      <span class="simbolo" aria-hidden="true">${simbolo}</span>
      <div>
        <small>${titulo}</small>
        <strong>${escapar(valor)}</strong>
      </div>
    </div>
  `;
}

function telaConfirmacao() {
  const modalidade = estado.modalidade === "online"
    ? "Online"
    : "Presencial";

  return `
    <section class="tela">
      ${decoracao()}
      <h2>Confirme seus dados</h2>
      <p class="subtitulo">
        Confira as informações antes de continuar.
      </p>

      <div class="resumo">
      ${itemResumo(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="8" r="3.5"/>
    <path d="M5 20c0-4 2.8-6.5 7-6.5s7 2.5 7 6.5"/>
  </svg>
`, "Nome", estado.nome)}

        ${itemResumo("✉", "E-mail", estado.email)}

    ${itemResumo(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 3h4l2 5-2.5 2a15 15 0 0 0 5.5 5.5l2-2.5 5 2v4c0 1-1 2-2 2C10 21 3 14 3 5c0-1 1-2 2-2z"/>
  </svg>`, "Telefone", estado.telefone)}

       ${itemResumo(`
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="5" width="18" height="16" rx="2"/>
    <path d="M7 3v4M17 3v4M3 10h18"/>
    <path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>
  </svg>`, "Data", formatarData(estado.data))}

        ${itemResumo("◷", "Horário", estado.horario)}

      ${itemResumo(estado.modalidade === "online"
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="18" height="13" rx="2"/>
        <path d="M8 21h8M12 16v5"/>
       </svg>`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 11V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5"/>
        <path d="M4 11h16v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>
        <path d="M7 18v3M17 18v3"/>
       </svg>`,
  "Modalidade",
  modalidade
)}
      </div>

      <p class="aviso">
        Seu pedido será registrado no sistema. A profissional confirmará o horário por e-mail.
        Ao confirmar, você concorda com a
        <a href="../privacidade.html">Política de Privacidade</a>.
      </p>

      <form id="formConfirmacao">
        ${botoesNavegacao("Confirmar agendamento →")}
      </form>
    </section>
  `;
}

function telaSucesso() {
  return `
    <section class="tela sucesso">
      ${decoracao()}
      <div class="icone-sucesso" aria-hidden="true">✓</div>
      <h2>Agendamento solicitado!</h2>
      <p class="descricao">
        Sua solicitação foi registrada. Aguarde o contato da profissional para a confirmação.
      </p>
      <button type="button" class="botao"
        data-action="reiniciar">Voltar ao início →</button>
      <p class="progresso">Etapa 6 de 6</p>
    </section>
  `;
}

function renderizar() {
  const telas = [
    telaInicio,
    telaDados,
    telaModalidade,
    telaData,
    telaConfirmacao,
    telaSucesso
  ];

  app.innerHTML = telas[estado.etapa]();
}

function avancar() {
  estado.etapa = Math.min(estado.etapa + 1, 5);
  renderizar();

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function voltar() {
  estado.etapa = Math.max(estado.etapa - 1, 0);
  renderizar();
}

function validarDados(formulario) {
  const dados = new FormData(formulario);

  const nome = String(dados.get("nome") || "").trim();
  const email = String(dados.get("email") || "").trim();
  const telefone = String(dados.get("telefone") || "").trim();

  const erro = document.getElementById("erroDados");

  if (nome.replace(/\s/g, "").length < 3) {
    erro.textContent = "Digite seu nome completo.";
    return false;
  }

  if (!formulario.elements.email.validity.valid) {
    erro.textContent = "Digite um endereço de e-mail válido.";
    return false;
  }

  const numerosTelefone = telefone.replace(/\D/g, "");

  if (numerosTelefone.length < 10 || numerosTelefone.length > 13) {
    erro.textContent = "Confira o número de telefone informado.";
    return false;
  }

  estado.nome = nome;
  estado.email = email;
  estado.telefone = telefone;
  estado.website = String(dados.get("website") || "");

  return true;
}

function avancarMes(direcao) {
  const novoMes = new Date(
    estado.ano,
    estado.mes + direcao,
    1
  );

  const primeiroMesPermitido = new Date(
    new Date().getFullYear(),
    new Date().getMonth(),
    1
  );

  if (novoMes < primeiroMesPermitido) return;
  const limiteMes = new Date();
  limiteMes.setDate(limiteMes.getDate() + 180);
  const ultimoMesPermitido = new Date(limiteMes.getFullYear(), limiteMes.getMonth(), 1);
  if (novoMes > ultimoMesPermitido) return;

  estado.mes = novoMes.getMonth();
  estado.ano = novoMes.getFullYear();

  estado.data = "";
  estado.horario = "";

  renderizar();
}

app.addEventListener("click", evento => {
  const botao = evento.target.closest("[data-action]");
  if (!botao || botao.disabled) return;

  const acao = botao.dataset.action;

  switch (acao) {
    case "comecar":
      avancar();
      break;

    case "voltar":
      voltar();
      break;

    case "modalidade":
      estado.modalidade = botao.dataset.modalidade;
      renderizar();
      break;

    case "mes-anterior":
      avancarMes(-1);
      break;

    case "mes-proximo":
      avancarMes(1);
      break;

    case "escolher-data":
      if (!dataValida(botao.dataset.data)) return;

      estado.data = botao.dataset.data;
      estado.horario = "";
      horariosDisponiveis = [];
      renderizar();
      apiAgenda(`/api/appointments/availability?date=${encodeURIComponent(estado.data)}`)
        .then(data => { horariosDisponiveis = data.slots; renderizar(); })
        .catch(err => { const box = document.querySelector(".lista-horarios"); if (box) box.innerHTML = `<p class="sem-horarios">${escapar(err.message)}</p>`; });
      break;

    case "escolher-horario":
      if (!estado.data || !dataValida(estado.data)) return;

      estado.horario = botao.dataset.horario;
      renderizar();
      break;

    case "reiniciar":
      estado.etapa = 0;
      estado.nome = "";
      estado.email = "";
      estado.telefone = "";
      estado.modalidade = "presencial";
      estado.data = "";
      estado.horario = "";
      estado.website = "";
      renderizar();
      window.scrollTo({ top: 0, behavior: "smooth" });
      break;
  }
});

app.addEventListener("submit", async evento => {
  evento.preventDefault();

  switch (evento.target.id) {
    case "formDados":
      if (validarDados(evento.target)) {
        avancar();
      }
      break;

    case "formModalidade":
      avancar();
      break;

    case "formData": {
      const erro = document.getElementById("erroAgenda");

      if (!estado.data || !dataValida(estado.data)) {
        erro.textContent = "Selecione uma data futura disponível.";
        return;
      }

      if (!horariosDisponiveis.includes(estado.horario)) {
        erro.textContent = "Selecione um horário para continuar.";
        return;
      }

      avancar();
      break;
    }

    case "formConfirmacao": {
      const submit = evento.target.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      try {
        const data = await apiAgenda('/api/appointments', { method: 'POST', body: JSON.stringify({
          name: estado.nome, email: estado.email, phone: estado.telefone,
          modality: estado.modalidade, date: estado.data, time: estado.horario,
          website: estado.website
        }) });
        estado.etapa = 5;
        renderizar();
        const texto = document.querySelector('.sucesso .descricao');
        if (texto) texto.textContent = `${data.message} Código do pedido: ${data.appointment.id}.`;
      } catch (err) {
        // Na tela de confirmação não há linha de erro fixa (evita mexer no layout): cria só quando precisa.
        let erro = document.getElementById('erroAgenda');
        if (!erro) {
          erro = document.createElement('p');
          erro.className = 'erro';
          erro.id = 'erroAgenda';
          erro.setAttribute('role', 'alert');
          evento.target.prepend(erro);
        }
        erro.textContent = err.message;
        if (submit) submit.disabled = false;
      }
      break;
    }
  }
});

renderizar();

// Se já estiver autenticado, facilita o preenchimento sem exigir login para agendar.
fetch('/api/auth/me', { credentials: 'same-origin' })
  .then(response => response.ok ? response.json() : null)
  .then(data => {
    if (!data?.user) return;
    estado.nome = data.user.name || '';
    estado.email = data.user.email || '';
  })
  .catch(() => {});
