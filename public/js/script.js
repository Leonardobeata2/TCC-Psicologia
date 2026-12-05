document.addEventListener('DOMContentLoaded', () => {
  const mobileMenuBtn = document.querySelector('.mobile-menu-btn');
  const navMenu = document.getElementById('nav-menu');
  const navLinks = document.querySelectorAll('.nav-link');

  mobileMenuBtn?.addEventListener('click', () => {
    const expanded = mobileMenuBtn.getAttribute('aria-expanded') === 'true';
    mobileMenuBtn.setAttribute('aria-expanded', String(!expanded));
    navMenu?.classList.toggle('active');
  });
  navLinks.forEach(link => link.addEventListener('click', () => {
    mobileMenuBtn?.setAttribute('aria-expanded', 'false');
    navMenu?.classList.remove('active');
  }));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      mobileMenuBtn?.setAttribute('aria-expanded', 'false');
      navMenu?.classList.remove('active');
    }
  });
  document.addEventListener('click', event => {
    if (!navMenu?.classList.contains('active')) return;
    if (navMenu.contains(event.target) || mobileMenuBtn?.contains(event.target)) return;
    mobileMenuBtn?.setAttribute('aria-expanded', 'false');
    navMenu.classList.remove('active');
  });

  const sections = document.querySelectorAll('main section[id]');
  window.addEventListener('scroll', () => {
    let current = '';
    sections.forEach(section => {
      if (window.scrollY >= section.offsetTop - section.clientHeight / 3) current = section.id;
    });
    navLinks.forEach(link => {
      link.classList.toggle('active', link.getAttribute('href') === `#${current}`);
    });
  }, { passive: true });

  document.querySelectorAll('.faq-item').forEach(item => {
    const question = item.querySelector('.faq-question');
    const answer = item.querySelector('.faq-answer');
    question?.addEventListener('click', () => {
      const wasActive = item.classList.contains('active');
      document.querySelectorAll('.faq-item').forEach(other => {
        other.classList.remove('active');
        other.querySelector('.faq-question')?.setAttribute('aria-expanded', 'false');
        const otherAnswer = other.querySelector('.faq-answer');
        if (otherAnswer) otherAnswer.style.maxHeight = null;
      });
      if (!wasActive) {
        item.classList.add('active');
        question.setAttribute('aria-expanded', 'true');
        if (answer) answer.style.maxHeight = `${answer.scrollHeight}px`;
      }
    });
  });

  // A sessão é validada no servidor; nenhum dado de autenticação fica no localStorage.
  const loginButton = document.getElementById('btn-entrar');
  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then(async response => response.ok ? response.json() : null)
    .then(data => {
      if (!data?.user || !loginButton) return;
      loginButton.textContent = 'Sair';
      loginButton.href = '#sair';
      loginButton.setAttribute('aria-label', `Sair da conta de ${data.user.name}`);
      loginButton.addEventListener('click', async event => {
        event.preventDefault();
        loginButton.textContent = 'Saindo…';
        try {
          await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
          location.reload();
        } catch {
          loginButton.textContent = 'Tentar sair novamente';
        }
      }, { once: true });
      if (data.user.role === 'admin') {
        const actions = document.querySelector('.nav-actions');
        if (actions && !document.getElementById('btn-painel')) {
          const panel = document.createElement('a');
          panel.id = 'btn-painel';
          panel.className = 'btn btn-outline';
          panel.href = '/admin/';
          panel.textContent = 'Painel';
          actions.prepend(panel);
        }
      }
    })
    .catch(() => {});
});
