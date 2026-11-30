(() => {
  const form = document.getElementById('formReset');
  const message = document.getElementById('mensagemReset');
  const button = form.querySelector('button[type="submit"]');
  const token = new URLSearchParams(location.search).get('token') || '';
  const say = (text, error = false) => {
    message.textContent = text;
    message.style.color = error ? '#a33' : '#52704c';
  };
  if (!token) {
    form.querySelectorAll('input,button').forEach((element) => element.disabled = true);
    say('Este link não contém um token válido. Solicite uma nova recuperação de senha.', true);
    return;
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = document.getElementById('novaSenha').value;
    const confirmation = document.getElementById('confirmarSenha').value;
    if (password !== confirmation) return say('As senhas não coincidem.', true);
    button.disabled = true;
    button.textContent = 'Salvando…';
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Não foi possível redefinir a senha.');
      say('Senha atualizada! Você será direcionado para o login.');
      form.reset();
      setTimeout(() => location.assign('login.html'), 1400);
    } catch (error) {
      say(error.message, true);
      button.disabled = false;
      button.textContent = 'Salvar nova senha';
    }
  });
})();
