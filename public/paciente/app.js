(() => {
  const $ = (id) => document.getElementById(id);
  const labels = {
    pending: 'Aguardando confirmação',
    confirmed: 'Confirmada',
    cancelled: 'Cancelada',
    completed: 'Concluída',
  };
  const longDate = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
  let appointments = [];

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));

  function parseDate(date, time = '00:00') {
    const [year, month, day] = String(date).slice(0, 10).split('-').map(Number);
    const [hours, minutes] = String(time).split(':').map(Number);
    if (![year, month, day, hours, minutes].every(Number.isFinite)) return null;
    return new Date(year, month - 1, day, hours, minutes);
  }

  function formatLongDate(date) {
    if (!date) return '';
    const value = longDate.format(date);
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function formatMonth(date) {
    return shortMonth.format(date).replace('.', '').toUpperCase();
  }

  function formatTime(time) {
    return String(time || '').slice(0, 5);
  }

  function modalityLabel(modality) {
    return modality === 'online' ? 'Atendimento online' : 'Atendimento presencial';
  }

  function statusMarkup(status) {
    const knownStatus = Object.hasOwn(labels, status) ? status : 'pending';
    return `<span class="status status-${knownStatus}">${labels[knownStatus]}</span>`;
  }

  async function api(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || 'Não foi possível concluir a solicitação.');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function appointmentCard(appointment, showActions) {
    const date = parseDate(appointment.date);
    const status = statusMarkup(appointment.status);
    const actions = showActions && appointment.canManage
      ? `<div class="appointment-actions">
          <button type="button" class="text-button" data-reschedule="${escapeHtml(appointment.id)}">Remarcar</button>
          <button type="button" class="text-button text-button-danger" data-cancel="${escapeHtml(appointment.id)}">Cancelar</button>
        </div>`
      : '';

    return `<article class="appointment-card">
      <div class="date-tile appointment-date" aria-hidden="true">
        <span class="date-day">${date ? date.getDate() : '—'}</span>
        <span class="date-month">${date ? formatMonth(date) : '---'}</span>
      </div>
      <div class="appointment-main">
        <div class="appointment-title-row">
          <h3>${date ? escapeHtml(formatLongDate(date)) : 'Data indisponível'}</h3>
          ${status}
        </div>
        <p class="appointment-meta">
          <span><span class="meta-symbol" aria-hidden="true">◷</span> ${escapeHtml(formatTime(appointment.time))}</span>
          <span class="meta-separator" aria-hidden="true">·</span>
          <span>${escapeHtml(modalityLabel(appointment.modality))}</span>
        </p>
      </div>
      ${actions}
    </article>`;
  }

  function renderNext(upcoming) {
    const next = upcoming[0];
    const status = $('nextStatus');
    const footer = $('nextFooter');

    if (!next) {
      $('nextDay').textContent = '—';
      $('nextMonth').textContent = '---';
      $('nextWeekday').textContent = 'Quando precisar';
      $('nextTime').textContent = 'Sua próxima consulta começa com um novo horário.';
      $('nextModality').textContent = 'Escolha o melhor momento para você.';
      status.className = 'status status-empty';
      status.textContent = 'Sem agendamentos';
      footer.innerHTML = '<a href="../agendamento/index.html">Encontrar um horário <span aria-hidden="true">→</span></a>';
      return;
    }

    const date = parseDate(next.date);
    $('nextDay').textContent = date ? String(date.getDate()).padStart(2, '0') : '—';
    $('nextMonth').textContent = date ? formatMonth(date) : '---';
    $('nextWeekday').textContent = date ? formatLongDate(date) : '';
    $('nextTime').textContent = `Às ${formatTime(next.time)}`;
    $('nextModality').textContent = modalityLabel(next.modality);
    status.className = `status status-${Object.hasOwn(labels, next.status) ? next.status : 'pending'}`;
    status.textContent = labels[next.status] || 'Em andamento';
    footer.innerHTML = '<a href="#upcomingTitle">Ver detalhes na agenda <span aria-hidden="true">↓</span></a>';
  }

  function render() {
    const now = Date.now();
    const upcoming = appointments
      .filter((appointment) => ['pending', 'confirmed'].includes(appointment.status))
      .filter((appointment) => {
        const date = parseDate(appointment.date, appointment.time);
        return date && date.getTime() >= now;
      })
      .sort((a, b) => parseDate(a.date, a.time) - parseDate(b.date, b.time));
    const upcomingIds = new Set(upcoming.map((appointment) => appointment.id));
    const history = appointments
      .filter((appointment) => !upcomingIds.has(appointment.id))
      .sort((a, b) => parseDate(b.date, b.time) - parseDate(a.date, a.time));
    const completed = appointments.filter((appointment) => appointment.status === 'completed').length;

    $('upcomingCount').textContent = String(upcoming.length);
    $('completedCount').textContent = String(completed);
    $('totalCount').textContent = String(appointments.length);
    $('historyCount').textContent = `${history.length} ${history.length === 1 ? 'consulta' : 'consultas'}`;
    $('upcomingAppointments').innerHTML = upcoming.length
      ? upcoming.map((appointment) => appointmentCard(appointment, true)).join('')
      : `<div class="empty-state">
          <span class="empty-icon" aria-hidden="true">✿</span>
          <h3>Nenhuma consulta futura</h3>
          <p>Quando você tiver um novo horário, ele aparecerá aqui.</p>
          <a class="button button-outline" href="../agendamento/index.html">Ver horários disponíveis</a>
        </div>`;
    $('historyAppointments').innerHTML = history.length
      ? history.map((appointment) => appointmentCard(appointment, false)).join('')
      : '<p class="empty-history">Seu histórico aparecerá aqui depois da primeira consulta.</p>';

    renderNext(upcoming);
  }

  async function load() {
    const refresh = $('refresh');
    refresh.disabled = true;
    $('feedback').textContent = '';

    try {
      const [me, mine, policy] = await Promise.all([
        api('/api/auth/me'),
        api('/api/appointments/mine'),
        api('/api/appointments/policy'),
      ]);
      if (me.user.role !== 'patient') {
        location.replace('../login/login.html');
        return;
      }

      appointments = mine.appointments;
      $('patientName').textContent = me.user.name.trim().split(/\s+/)[0];
      $('todayDate').textContent = formatLongDate(new Date());
      $('deadline').textContent = `${policy.cancellationMinHours} horas`;
      render();
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        location.replace('../login/login.html');
        return;
      }
      $('feedback').textContent = error.message || 'Não foi possível carregar sua agenda.';
      $('upcomingAppointments').innerHTML = '<p class="empty-history">Tente atualizar a página ou clique no botão de atualização.</p>';
      $('historyAppointments').innerHTML = '';
      $('nextStatus').className = 'status status-error';
      $('nextStatus').textContent = 'Indisponível';
      $('nextTime').textContent = 'Não foi possível carregar sua próxima consulta.';
      $('nextWeekday').textContent = '';
      $('nextModality').textContent = '';
    } finally {
      refresh.disabled = false;
    }
  }

  $('upcomingAppointments').addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const cancel = target?.closest('[data-cancel]');
    const reschedule = target?.closest('[data-reschedule]');

    if (cancel && window.confirm('Deseja realmente cancelar esta consulta?')) {
      cancel.disabled = true;
      try {
        await api(`/api/appointments/${cancel.dataset.cancel}/cancel`, { method: 'POST', body: '{}' });
        await load();
        $('feedback').textContent = 'Consulta cancelada.';
      } catch (error) {
        $('feedback').textContent = error.message;
        cancel.disabled = false;
      }
    }

    if (reschedule) {
      const today = new Date();
      const todayISO = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const limit = new Date(today);
      limit.setDate(limit.getDate() + 180);
      const limitISO = `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, '0')}-${String(limit.getDate()).padStart(2, '0')}`;
      $('appointmentId').value = reschedule.dataset.reschedule;
      $('newDate').value = '';
      $('newDate').min = todayISO;
      $('newDate').max = limitISO;
      $('newTime').innerHTML = '<option value="">Selecione uma data primeiro</option>';
      $('dialogFeedback').textContent = '';
      $('rescheduleDialog').showModal();
    }
  });

  $('newDate').addEventListener('change', async () => {
    const date = $('newDate').value;
    if (!date) {
      $('newTime').innerHTML = '<option value="">Selecione uma data primeiro</option>';
      return;
    }
    $('newTime').innerHTML = '<option value="">Carregando horários…</option>';
    $('dialogFeedback').textContent = '';
    try {
      const data = await api(`/api/appointments/availability?date=${encodeURIComponent(date)}`);
      $('newTime').innerHTML = data.slots.length
        ? '<option value="">Selecione</option>' + data.slots.map((time) => `<option value="${escapeHtml(time)}">${escapeHtml(time)}</option>`).join('')
        : '<option value="">Sem horários disponíveis</option>';
    } catch (error) {
      $('newTime').innerHTML = '<option value="">Data indisponível</option>';
      $('dialogFeedback').textContent = error.message;
    }
  });

  $('rescheduleForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('[type="submit"]');
    button.disabled = true;
    $('dialogFeedback').textContent = '';
    try {
      await api(`/api/appointments/${$('appointmentId').value}/reschedule`, {
        method: 'PATCH',
        body: JSON.stringify({ date: $('newDate').value, time: $('newTime').value }),
      });
      $('rescheduleDialog').close();
      await load();
      $('feedback').textContent = 'Consulta remarcada com sucesso.';
    } catch (error) {
      $('dialogFeedback').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  $('closeDialog').addEventListener('click', () => $('rescheduleDialog').close());
  $('refresh').addEventListener('click', load);
  $('logout').addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST', body: '{}' });
    } finally {
      location.assign('../login/login.html');
    }
  });

  $('todayDate').textContent = formatLongDate(new Date());
  load();
})();
