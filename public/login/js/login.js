(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const card = $('cartaoAutenticacao');
  const authScreen = card;
  const recoveryScreen = $('telaRecuperacao');
  const forms = {
    register: $('formCadastro'),
    login: $('formLogin'),
    recovery: $('formRecuperacao')
  };

  async function api(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Não foi possível concluir. Tente novamente.');
    return data;
  }

  function showMessage(id, text, isError = false) {
    const element = $(id);
    if (!element) return;
    element.textContent = text;
    element.classList.toggle('mensagem-erro', isError);
    element.classList.toggle('mensagem-sucesso', !isError);
    element.setAttribute('role', isError ? 'alert' : 'status');
  }

  function setBusy(form, busy, label) {
    const button = form?.querySelector('button[type="submit"]');
    if (!button) return;
    if (busy) {
      button.dataset.originalText = button.textContent.trim();
      button.disabled = true;
      button.textContent = label || 'Aguarde…';
      button.setAttribute('aria-busy', 'true');
    } else {
      button.disabled = false;
      button.textContent = button.dataset.originalText || button.textContent;
      button.removeAttribute('aria-busy');
    }
  }

  function showLogin() {
    recoveryScreen?.classList.add('escondida');
    authScreen?.classList.remove('escondida');
    card?.classList.add('modo-login');
  }

  $('irParaLogin')?.addEventListener('click', () => card?.classList.add('modo-login'));
  $('irParaCadastro')?.addEventListener('click', () => card?.classList.remove('modo-login'));
  $('abrirRecuperacao')?.addEventListener('click', () => {
    authScreen?.classList.add('escondida');
    recoveryScreen?.classList.remove('escondida');
  });
  $('voltarLogin')?.addEventListener('click', showLogin);
  $('botaoGoogle')?.addEventListener('click', () => {
    const button = $('botaoGoogle');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = 'Conectando ao Google…';
    window.location.assign('/api/auth/google');
  });

  const eyeOpen = '<svg class="icone-olho" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeClosed = '<svg class="icone-olho" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.5 10.5 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></svg>';
  document.querySelectorAll('.mostrar-senha').forEach((button) => button.addEventListener('click', () => {
    const input = $(button.dataset.target);
    if (!input) return;
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    button.innerHTML = visible ? eyeClosed : eyeOpen;
    button.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
  }));

  forms.register?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('nomeCadastro').value.trim();
    const email = $('emailCadastro').value.trim();
    const password = $('senhaCadastro').value;
    showMessage('mensagemCadastro', '');
    setBusy(forms.register, true, 'Criando conta…');
    try {
      const result = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) });
      showMessage('mensagemCadastro', result.message || 'Conta criada com sucesso.');
      window.location.assign(result.user.role === 'admin' ? '../admin/' : '../paciente/');
    } catch (error) {
      showMessage('mensagemCadastro', error.message, true);
      setBusy(forms.register, false);
    }
  });

  forms.login?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('emailLogin').value.trim();
    const password = $('senhaLogin').value;
    showMessage('mensagemLogin', '');
    setBusy(forms.login, true, 'Entrando…');
    try {
      const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      showMessage('mensagemLogin', `Bem-vinda(o), ${result.user.name}!`);
      window.location.assign(result.user.role === 'admin' ? '../admin/' : '../paciente/');
    } catch (error) {
      showMessage('mensagemLogin', error.message, true);
      setBusy(forms.login, false);
    }
  });

  forms.recovery?.addEventListener('submit', async (event) => {
    event.preventDefault();
    setBusy(forms.recovery, true, 'Enviando…');
    try {
      const result = await api('/api/auth/forgot-password', {
        method: 'POST', body: JSON.stringify({ email: $('emailRecuperacao').value.trim() })
      });
      showMessage('mensagemRecuperacao', result.message);
    } catch (error) {
      showMessage('mensagemRecuperacao', error.message, true);
    } finally {
      setBusy(forms.recovery, false);
    }
  });

  const params = new URLSearchParams(window.location.search);
  const googleStatus = params.get('google');
  const googleMessages = {
    success: ['Login com Google realizado! Redirecionando…', false],
    'not-configured': ['O login com Google não está disponível no momento. Use seu e-mail e senha.', true],
    'invalid-state': ['A validação de segurança falhou. Tente entrar novamente.', true],
    cancelled: ['O login com Google foi cancelado.', true],
    failed: ['Não foi possível entrar com o Google agora. Tente novamente ou use seu e-mail e senha.', true]
  };
  if (googleStatus && googleMessages[googleStatus]) {
    showLogin();
    const [message, isError] = googleMessages[googleStatus];
    showMessage('mensagemLogin', message, isError);
    if (googleStatus === 'success') window.setTimeout(async () => { try { const me = await api('/api/auth/me'); window.location.assign(me.user.role === 'admin' ? '../admin/' : '../paciente/'); } catch { window.location.assign('../paciente/'); } }, 900);
    window.history.replaceState({}, document.title, window.location.pathname);
  }
})();
