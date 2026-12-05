(() => {
  const $ = id => document.getElementById(id);
  const labels = {pending:'Pendente', confirmed:'Confirmado', completed:'Concluído', cancelled:'Cancelado'};
  let appointments = [], patients = [], weekOffset = 0;
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const localISO = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const parseISO = s => { const [y,m,d] = String(s).slice(0,10).split('-').map(Number); return new Date(y,m-1,d); };
  const fmtDate = s => parseISO(s).toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric'});
  const toast = message => { $('toast').textContent=message; $('toast').classList.add('show'); setTimeout(()=>$('toast').classList.remove('show'),2800); };
  async function request(url, options={}) {
    const response = await fetch(url,{...options,credentials:'same-origin',headers:{'Content-Type':'application/json',...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||'Não foi possível concluir a operação.');
    return data;
  }
  function showView(name) {
    document.querySelectorAll('.page-content[id^="view-"]').forEach(v=>v.hidden=v.id!==`view-${name}`);
    document.querySelectorAll('.nav-link[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
    const active=document.querySelector(`.nav-link[data-view="${name}"]`);
    $('breadcrumbCurrent').textContent=active?active.textContent.trim():'Visão geral';
    $('sidebar').classList.remove('open');
    if(name==='agenda') renderCalendar();
    if(name==='pacientes') loadPatients();
    if(name==='atendimentos') renderAttendances();
    if(name==='configuracoes') loadBlocks();
  }
  document.querySelectorAll('.nav-link[data-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
  document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.go)));
  $('mobileMenu').addEventListener('click',()=>$('sidebar').classList.toggle('open'));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') $('sidebar').classList.remove('open');
  });
  document.addEventListener('click', event => {
    if (!$('sidebar').classList.contains('open')) return;
    if ($('sidebar').contains(event.target) || $('mobileMenu').contains(event.target)) return;
    $('sidebar').classList.remove('open');
  });
  $('logoutButton').addEventListener('click',async()=>{try{await request('/api/auth/logout',{method:'POST'});}finally{location.assign('../login/login.html');}});
  const active = a => ['pending','confirmed'].includes(a.status);
  const appointmentCard = a => `<article class="appointment"><div class="appointment-time"><strong>${escapeHTML(a.appointment_time)}</strong><small>${a.modality==='online'?'Online':'Presencial'}</small></div><div class="appointment-mark"></div><div class="appointment-person"><strong>${escapeHTML(a.name)}</strong><small>${escapeHTML(fmtDate(a.appointment_date))} · ${escapeHTML(a.email)} · ${escapeHTML(a.phone)}</small></div><span class="status ${a.status==='confirmed'?'status-confirmed':a.status==='pending'?'status-pending':''}">${labels[a.status]||a.status}</span></article>`;
  async function loadData() {
    const data=await request('/api/admin/appointments'); appointments=data.appointments||[];
    appointments.sort((a,b)=>(a.appointment_date+a.appointment_time).localeCompare(b.appointment_date+b.appointment_time));
    renderDashboard(); renderAttendances(); renderCalendar();
  }
  function renderDashboard() {
    const today=localISO(new Date()), now=new Date();
    const todayRows=appointments.filter(a=>a.appointment_date===today && active(a));
    const upcoming=appointments.filter(a=>active(a)&&new Date(`${a.appointment_date}T${a.appointment_time}:00`)>=now);
    $('todayCount').textContent=todayRows.length;
    $('upcomingCount').textContent=upcoming.length;
    $('patientCount').textContent=new Set(appointments.map(a=>String(a.email).toLowerCase())).size;
    $('pendingCount').textContent=appointments.filter(a=>a.status==='pending').length;
    $('todayAppointments').innerHTML=todayRows.length?todayRows.map(appointmentCard).join(''):'<p class="welcome-text">Nenhuma consulta ativa para hoje.</p>';
    const monday=new Date(); monday.setDate(monday.getDate()+(monday.getDay()===0?-6:1-monday.getDay())); monday.setHours(0,0,0,0);
    const sunday=new Date(monday); sunday.setDate(sunday.getDate()+6);
    const week=appointments.filter(a=>active(a)&&parseISO(a.appointment_date)>=monday&&parseISO(a.appointment_date)<=sunday);
    $('weekSummary').innerHTML=`<div><span class="legend-dot terracotta-dot"></span>Consultas nesta semana <strong>${week.length}</strong></div><div><span class="legend-dot green-dot"></span>Solicitações pendentes <strong>${appointments.filter(a=>a.status==='pending').length}</strong></div>`;
    $('pendingNote').textContent=appointments.some(a=>a.status==='pending')?'Existem solicitações aguardando sua confirmação.':'Não há solicitações pendentes no momento.';
    $('todayLabel').textContent=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(now).toUpperCase();
  }
  function renderAttendances() {
    const filter=$('statusFilter').value;
    const rows=appointments.filter(a=>!filter||a.status===filter);
    $('attendanceDescription').textContent=`${rows.length} ${rows.length===1?'registro':'registros'}`;
    $('attendanceList').innerHTML=rows.length?rows.map(a=>`<article class="appointment"><div class="appointment-person"><strong>${escapeHTML(a.name)}</strong><small>${escapeHTML(fmtDate(a.appointment_date))} às ${escapeHTML(a.appointment_time)} · ${a.modality==='online'?'Online':'Presencial'}<br>${escapeHTML(a.email)} · ${escapeHTML(a.phone)}</small></div><div class="appointment-actions"><span class="status ${a.status==='confirmed'?'status-confirmed':a.status==='pending'?'status-pending':''}">${labels[a.status]||a.status}</span>${a.status==='pending'?`<button class="action" data-id="${a.id}" data-status="confirmed">Confirmar</button>`:''}${active(a)?`<button class="action" data-id="${a.id}" data-status="cancelled">Cancelar</button>`:''}${a.status==='confirmed'?`<button class="action" data-id="${a.id}" data-status="completed">Concluir</button>`:''}</div></article>`).join(''):'<p class="welcome-text">Nenhum agendamento encontrado.</p>';
  }
  $('statusFilter').addEventListener('change',renderAttendances);
  $('attendanceList').addEventListener('click',async e=>{
    const b=e.target.closest('[data-id][data-status]'); if(!b)return; b.disabled=true;
    try{await request(`/api/admin/appointments/${b.dataset.id}`,{method:'PATCH',body:JSON.stringify({status:b.dataset.status})}); $('attendanceFeedback').textContent='Situação atualizada.'; await loadData(); toast('Agendamento atualizado.');}
    catch(err){$('attendanceFeedback').textContent=err.message;b.disabled=false;}
  });
  function startOfWeek(date){const d=new Date(date);d.setDate(d.getDate()+(d.getDay()===0?-6:1-d.getDay()));d.setHours(0,0,0,0);return d;}
  function renderCalendar(){
    const base=new Date();base.setDate(base.getDate()+weekOffset*7);const monday=startOfWeek(base);
    const saturday=new Date(monday);saturday.setDate(monday.getDate()+5);
    $('weekRange').textContent=`${monday.toLocaleDateString('pt-BR',{day:'2-digit',month:'short'})} – ${saturday.toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'})}`;
    const days=['SEG','TER','QUA','QUI','SEX','SÁB'], hours=Array.from({length:10},(_,i)=>String(i+8).padStart(2,'0')+':00');
    let out='<div class="time-column"><div class="day-heading time-heading">HORÁRIO</div>'+hours.map(h=>`<div class="time-slot">${h}</div>`).join('')+'</div>';
    for(let i=0;i<6;i++){
      const d=new Date(monday);d.setDate(monday.getDate()+i);const iso=localISO(d);
      out+=`<div class="day-column"><div class="day-heading ${d.toDateString()===new Date().toDateString()?'is-today':''}"><small>${days[i]}</small><strong>${String(d.getDate()).padStart(2,'0')}</strong></div>`;
      for(const h of hours){const rows=appointments.filter(a=>a.appointment_date===iso&&a.appointment_time===h&&active(a));
        out+=`<div class="day-cell">${rows.map(a=>`<article class="calendar-event ${a.modality==='presencial'?'event-presential':'event-online'}"><strong>${escapeHTML(a.name)}</strong><small>${escapeHTML(a.appointment_time)} · ${a.modality==='online'?'Online':'Presencial'} · ${labels[a.status]}</small></article>`).join('')}</div>`;
      } out+='</div>';
    }
    $('weekCalendar').innerHTML=out;
  }
  $('previousWeek').addEventListener('click',()=>{weekOffset--;renderCalendar();});
  $('nextWeek').addEventListener('click',()=>{weekOffset++;renderCalendar();});
  $('currentWeek').addEventListener('click',()=>{weekOffset=0;renderCalendar();});
  $('agendaRefresh').addEventListener('click',()=>loadData().catch(e=>toast(e.message)));
  async function loadPatients(){
    $('patientsList').innerHTML='<p class="welcome-text">Carregando pacientes…</p>';
    try{const data=await request('/api/admin/patients');patients=data.patients||[];$('patientsDescription').textContent=`${patients.length} pacientes identificados pelos agendamentos`;
      $('patientsList').innerHTML=patients.length?patients.map(p=>`<article class="appointment"><div class="appointment-person"><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.email)} · ${escapeHTML(p.phone||'Telefone não informado')}</small></div><div class="appointment-actions"><span class="status">${p.appointments_count} ${p.appointments_count===1?'agendamento':'agendamentos'}</span><small>${p.last_appointment?fmtDate(p.last_appointment):''}</small></div></article>`).join(''):'<p class="welcome-text">Ainda não há pacientes com agendamentos.</p>';
    }catch(e){$('patientsList').innerHTML=`<p class="welcome-text">${escapeHTML(e.message)}</p>`;}
  }
  $('patientsRefresh').addEventListener('click',loadPatients);
  async function loadBlocks(){
    try{const data=await request('/api/admin/blocks');if($('blockTime').options.length===1)data.slots.forEach(s=>$('blockTime').add(new Option(s,s)));
      $('blocksList').innerHTML=data.blocks.length?data.blocks.map(b=>`<article class="appointment"><div class="appointment-person"><strong>${escapeHTML(fmtDate(b.block_date))} · ${b.block_time?escapeHTML(b.block_time):'Dia inteiro'}</strong><small>${escapeHTML(b.reason||'Sem motivo informado')}</small></div><div class="appointment-actions"><button class="action" data-block="${b.id}">Remover</button></div></article>`).join(''):'<p class="welcome-text">Nenhum bloqueio futuro cadastrado.</p>';
    }catch(e){$('blockFeedback').textContent=e.message;}
  }
  $('blockForm').addEventListener('submit',async e=>{e.preventDefault();try{const r=await request('/api/admin/blocks',{method:'POST',body:JSON.stringify({date:$('blockDate').value,time:$('blockTime').value||null,reason:$('blockReason').value})});$('blockFeedback').textContent=r.message;$('blockReason').value='';await loadBlocks();}catch(err){$('blockFeedback').textContent=err.message;}});
  $('blocksList').addEventListener('click',async e=>{const b=e.target.closest('[data-block]');if(!b)return;b.disabled=true;try{await request(`/api/admin/blocks/${b.dataset.block}`,{method:'DELETE',body:'{}'});await loadBlocks();toast('Bloqueio removido.');}catch(err){$('blockFeedback').textContent=err.message;b.disabled=false;}});
  async function init(){
    const {user}=await request('/api/auth/me');if(user.role!=='admin')throw new Error('Acesso restrito.');
    $('adminName').textContent=user.name;$('welcomeName').textContent=user.name.split(' ')[0];$('userAvatar').textContent=user.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
    await loadData();
  }
  init().catch(()=>location.replace('../login/login.html'));
})();