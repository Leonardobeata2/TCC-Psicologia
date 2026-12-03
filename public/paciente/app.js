(() => {
  const $ = id => document.getElementById(id);
  let appointments = [];
  const labels = {pending:'Aguardando confirmação',confirmed:'Confirmada',cancelled:'Cancelada',completed:'Concluída'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const brDate = iso => {const [y,m,d]=iso.split('-');return `${d}/${m}/${y}`;};
  async function api(url,options={}) {
    const r=await fetch(url,{...options,credentials:'same-origin',headers:{'Content-Type':'application/json',...(options.headers||{})}});
    const data=await r.json().catch(()=>({}));
    if(!r.ok) throw new Error(data.error||'Não foi possível concluir.');
    return data;
  }
  function render(){
    const host=$('appointments');
    if(!appointments.length){host.innerHTML='<p class="empty">Você ainda não possui consultas vinculadas à sua conta. Ao solicitar uma consulta enquanto estiver conectado, ela aparecerá aqui.</p>';return;}
    host.innerHTML=appointments.map(a=>{
      const editable=a.canManage;
      return `<article class="appointment"><div><h3>${esc(brDate(a.date))} às ${esc(a.time)}</h3><div class="meta"><span>${a.modality==='online'?'Online':'Presencial'}</span><span>${esc(a.email)}</span></div><p><span class="status ${esc(a.status)}">${labels[a.status]||esc(a.status)}</span></p></div><div class="actions">${editable?`<button data-reschedule="${a.id}">Remarcar</button><button data-cancel="${a.id}">Cancelar</button>`:''}</div></article>`;
    }).join('');
  }
  async function load(){
    $('refresh').disabled=true;
    try{const [me,mine,policy]=await Promise.all([api('/api/auth/me'),api('/api/appointments/mine'),api('/api/appointments/policy')]);if(me.user.role!=='patient')throw new Error('Esta área é exclusiva para pacientes.');$('patientName').textContent=me.user.name.split(' ')[0];appointments=mine.appointments;$('deadline').textContent=`${policy.cancellationMinHours} horas`;render();}
    catch(e){location.replace('../login/login.html');}
    finally{$('refresh').disabled=false;}
  }
  $('appointments').addEventListener('click',async e=>{
    const cancel=e.target.closest('[data-cancel]'),res=e.target.closest('[data-reschedule]');
    if(cancel&&confirm('Deseja realmente cancelar esta consulta?')){
      cancel.disabled=true;try{await api(`/api/appointments/${cancel.dataset.cancel}/cancel`,{method:'POST',body:'{}'});$('feedback').textContent='Consulta cancelada.';await load();}catch(err){$('feedback').textContent=err.message;cancel.disabled=false;}
    }
    if(res){
      const today=new Date();
      const todayISO=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
      const limit=new Date(today);limit.setDate(limit.getDate()+180);
      const limitISO=`${limit.getFullYear()}-${String(limit.getMonth()+1).padStart(2,'0')}-${String(limit.getDate()).padStart(2,'0')}`;
      $('appointmentId').value=res.dataset.reschedule;$('newDate').value='';$('newDate').min=todayISO;$('newDate').max=limitISO;$('newTime').innerHTML='<option value="">Selecione uma data primeiro</option>';$('dialogFeedback').textContent='';$('rescheduleDialog').showModal();
    }
  });
  $('newDate').addEventListener('change',async()=>{
    const date=$('newDate').value;$('newTime').innerHTML='<option value="">Carregando horários…</option>';
    try{const data=await api(`/api/appointments/availability?date=${encodeURIComponent(date)}`);$('newTime').innerHTML=data.slots.length?'<option value="">Selecione</option>'+data.slots.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join(''):'<option value="">Sem horários disponíveis</option>';}
    catch(e){$('newTime').innerHTML='<option value="">Data indisponível</option>';$('dialogFeedback').textContent=e.message;}
  });
  $('rescheduleForm').addEventListener('submit',async e=>{
    e.preventDefault();const button=e.submitter;button.disabled=true;
    try{await api(`/api/appointments/${$('appointmentId').value}/reschedule`,{method:'PATCH',body:JSON.stringify({date:$('newDate').value,time:$('newTime').value})});$('rescheduleDialog').close();$('feedback').textContent='Consulta remarcada com sucesso.';await load();}
    catch(err){$('dialogFeedback').textContent=err.message;}
    finally{button.disabled=false;}
  });
  $('closeDialog').addEventListener('click',()=>$('rescheduleDialog').close());
  $('refresh').addEventListener('click',load);
  $('logout').addEventListener('click',async()=>{await api('/api/auth/logout',{method:'POST',body:'{}'}).catch(()=>{});location.assign('../login/login.html');});
  load();
})();