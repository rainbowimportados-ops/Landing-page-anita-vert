import { dashboardModel, DASHBOARD_STAGES, csvCell, sourceLabel, greeting } from './dashboard-model.js';
import './dashboard.css';

const safe = (value = '') => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const names = Object.fromEntries(DASHBOARD_STAGES);
const number = value => value.toLocaleString('pt-BR');
const dateTime = value => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
const dayLabel = day => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit' }).format(new Date(day * 86400000));
const source = l => String(l.utm_source || l.source_origin || 'Direto / não informado').replace(/^(landing|digital_card):/, '').replace(/^source=/, '').split(';')[0];
const interest = l => l.course_title || l.answers?.interesse || l.button || 'Contato';
const empty = text => `<p class="dash-empty">${safe(text)}</p>`;
const icon = path => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const icons = { add: icon('<path d="M12 5v14M5 12h14"/>'), refresh: icon('<path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1"/>'), download: icon('<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>') };

const sourceInitials = label => label === 'Não informada' ? '?' : label === 'Instagram' ? 'IG' : label.replace(/[^A-Za-zÀ-ÿ0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '·';
const firstName = session => { const meta = session?.user?.user_metadata || {}; const name = String(meta.first_name || meta.full_name || meta.name || '').trim(); return name ? name.split(/\s+/)[0] : ''; };
const longDate = now => { const text = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' }).format(now); return text[0].toLocaleUpperCase('pt-BR') + text.slice(1); };

export function createDashboard({ getLeads, refresh, hasError, getSession = () => null }) {
  const root = document.querySelector('#ops-dashboard');
  const state = { unit: '', queue: 'new', queueLimit: 5, search: '', stage: '', page: 0, busy: false, updated: null, queueChosen: false };
  let model;
  function renderHeading() {
    const heading = document.querySelector('[data-panel="visao-geral"] .overview-heading');
    if (!heading) return;
    const now = new Date(), name = firstName(getSession());
    const title = heading.querySelector('h2'), lead = heading.querySelector('h2 + p');
    if (title) title.textContent = `${greeting(now)}${name ? ', ' + name : ''}`;
    if (lead) lead.textContent = `${longDate(now)} · resumo do Instituto Vert`;
  }
  function render() {
    if (hasError()) return;
    renderHeading();
    model = dashboardModel(getLeads(), { period: document.querySelector('#overview-period')?.value, unit: state.unit });
    const { recent, previous, overdue, appointments, newLeads, stages, buckets } = model;
    if (!state.queueChosen) state.queue = newLeads.length ? 'new' : overdue.length ? 'overdue' : 'appointments';
    const units = [...new Set(getLeads().map(l => l.unit).filter(Boolean))].sort();
    const converted = stages.find(s => s.id === 'concluido').count;
    const scheduled = recent.filter(l => l.appointment_at && l.pipeline_status !== 'perdido').length;
    const ratio = recent.length ? `${(converted / recent.length * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—';
    const delta = previous.length ? Math.round((recent.length - previous.length) / previous.length * 100) : null;
    const deltaTag = delta === null ? '<small>Sem base no período anterior</small>' : `<small><span class="vg-tag vg-tag--${delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}">${delta > 0 ? '↑' : delta < 0 ? '↓' : '='} ${Math.abs(delta)}%</span>vs. ${model.period} dias anteriores</small>`;
    const share = count => recent.length ? Math.round(count / recent.length * 100) : 0;
    const max = Math.max(1, ...buckets.map(b => b.count));
    const peak = Math.max(...buckets.map(b => b.count));
    const sources = new Map();
    recent.forEach(l => { const name = sourceLabel(source(l)); sources.set(name, (sources.get(name) || 0) + 1); });
    const sourceRows = [...sources].sort((a, b) => b[1] - a[1]);
    const topSources = sourceRows.slice(0, 4);
    if (sourceRows.length > 4) topSources.push(['Outras origens', sourceRows.slice(4).reduce((sum, row) => sum + row[1], 0)]);
    const latest = [...recent].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 5);
    const todayCard = (queue, count, label, ok, go) => `<button type="button" class="vg-today-card${count && queue !== 'appointments' ? ' is-alert' : ''}" data-queue="${queue}" aria-pressed="${state.queue === queue}"><strong>${number(count)}</strong><span>${label}</span><em>${count ? go : ok}</em></button>`;
    root.innerHTML = `
      <div class="dash-toolbar vg-toolbar"><label>Unidade<select id="dashboard-unit"><option value="">Todas as unidades</option>${units.map(u => `<option${u === state.unit ? ' selected' : ''}>${safe(u)}</option>`).join('')}</select></label><div class="dash-toolbar-actions"><button type="button" class="button button--ghost" data-dashboard-action="refresh"${state.busy ? ' disabled' : ''}>${icons.refresh}${state.busy ? 'Atualizando…' : 'Atualizar'}</button><button type="button" class="button" data-dashboard-action="new">${icons.add}Novo contato</button></div></div>
      <div class="dash-context"><span>${dayLabel(model.firstDay)} a ${dayLabel(model.today)} · ${safe(state.unit || 'Todas as unidades')}</span><span id="dashboard-feedback" role="status">${state.updated ? `Atualizado às ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(state.updated)}` : 'Dados dos contatos cadastrados'}</span></div>
      <section class="vg-today" aria-labelledby="vg-today-title">
        <div class="vg-today-intro"><h3 id="vg-today-title" class="vg-serif">O que fazer hoje</h3><p>Comece por aqui. Escolha um número para ver a lista e abrir cada ficha.</p><small>Fila atual${state.unit ? ' da unidade' : ''}, independente do período.</small></div>
        <div class="vg-today-cards" role="group" aria-label="Filas de atendimento">
          ${todayCard('new', newLeads.length, 'Novos aguardando o primeiro contato', 'Nenhum esperando ✓', 'Responder agora →')}
          ${todayCard('overdue', overdue.length, 'Retornos vencidos', 'Tudo em dia ✓', 'Ver retornos →')}
          ${todayCard('appointments', appointments.length, 'Próximas avaliações', 'Nenhuma marcada', 'Ver avaliações →')}
        </div>
        <div class="vg-queue"><div id="dashboard-queue" tabindex="-1" aria-label="Fila de atendimento"></div></div>
      </section>
      <div class="vg-kpis" aria-label="Indicadores do período">
        <article class="vg-card vg-kpi"><span>Contatos recebidos</span><strong>${number(recent.length)}</strong>${deltaTag}<div class="vg-spark" aria-hidden="true">${buckets.map(b => `<i style="height:${Math.max(8, b.count / max * 100)}%"></i>`).join('')}</div></article>
        <article class="vg-card vg-kpi"><span>Avaliações agendadas</span><strong>${number(scheduled)}</strong><small>${recent.length ? `${share(scheduled)}% dos contatos do período` : 'Dos contatos do período'}</small></article>
        <article class="vg-card vg-kpi"><span>Convertidos</span><strong>${number(converted)}</strong><small>Marcados como convertidos no CRM</small></article>
        <article class="vg-card vg-kpi"><span>Conversão</span><strong>${ratio}</strong><small>Convertidos ÷ contatos do período</small></article>
      </div>
      <div class="vg-row">
        <section class="vg-card"><div class="vg-head"><div><h3 class="vg-serif">Funil de atendimento</h3><p>Onde estão os contatos do período. Clique numa etapa para ver a lista.</p></div><button type="button" class="dash-text-button" data-go="pipeline">Abrir funil →</button></div>
          <div class="vg-funnel">${stages.map(s => `<button type="button" data-dashboard-stage="${s.id}" data-go="contatos" aria-label="Ver contatos na etapa ${safe(s.label)}: ${s.count}"><span>${safe(s.label)}${s.id === 'novo' ? '<small>esperando o 1º contato</small>' : ''}</span><i><b style="width:${share(s.count)}%"></b></i><strong>${s.count}</strong></button>`).join('')}</div></section>
        <section class="vg-card"><div class="vg-head"><div><h3 class="vg-serif">De onde vêm</h3><p>Origem registrada na captação.</p></div><button type="button" class="dash-text-button" data-go="origens">Ver origens →</button></div>
          <div class="vg-sources">${topSources.map(([name, count]) => `<div><span class="vg-source-icon" aria-hidden="true">${safe(sourceInitials(name))}</span><span class="vg-source-name">${safe(name)}<i><b style="width:${share(count)}%"></b></i></span><strong>${count}<small>${share(count)}%</small></strong></div>`).join('') || empty('Sem origens no período selecionado.')}</div></section>
      </div>
      <div class="vg-row">
        <section class="vg-card"><div class="vg-head"><div><h3 class="vg-serif">Contatos por dia</h3><p>${model.period === 90 ? 'Agrupados em intervalos de até 7 dias' : 'Recebidos por dia'} · horário de Brasília</p></div></div>
          <div class="dash-chart vg-chart" role="img" aria-label="${recent.length} contatos no período. Valores disponíveis em Ver valores do gráfico."><div class="dash-chart-axis"><span>${max}</span><span>0</span></div><div class="dash-chart-bars">${buckets.map((b, i) => `<div title="${dayLabel(b.start)}${b.end !== b.start ? ' a ' + dayLabel(b.end) : ''}: ${b.count} contatos"><span class="${b.count && b.count === peak ? 'is-peak' : ''}" style="height:${b.count / max * 100}%"></span><small>${i === 0 || i === buckets.length - 1 || i % Math.ceil(buckets.length / 5) === 0 ? dayLabel(b.start) : ''}</small></div>`).join('')}</div></div>
          <details class="dash-chart-data"><summary>Ver valores do gráfico</summary><table><caption>Contatos recebidos</caption><thead><tr><th>Data</th><th>Contatos</th></tr></thead><tbody>${buckets.map(b => `<tr><td>${dayLabel(b.start)}${b.end !== b.start ? ' a ' + dayLabel(b.end) : ''}</td><td>${b.count}</td></tr>`).join('')}</tbody></table></details></section>
        <section class="vg-card"><div class="vg-head"><div><h3 class="vg-serif">Últimos contatos</h3><p>Os 5 mais recentes do período.</p></div><button type="button" class="dash-text-button" data-go="contatos">Ver todos →</button></div>
          <div class="vg-latest">${latest.map(l => `<button type="button" data-open-lead="${safe(l.id)}"><span class="dash-avatar">${safe((l.name || '?')[0])}</span><span><strong>${safe(l.name || 'Sem nome')}</strong><small>${safe(interest(l))}${l.unit ? ' · ' + safe(l.unit) : ''}</small></span><span class="vg-latest-meta"><span class="vg-stage vg-stage--${safe(l.pipeline_status || 'novo')}">${safe(names[l.pipeline_status || 'novo'] || 'Não definida')}</span><time>${safe(dateTime(l.created_at))}</time></span></button>`).join('') || empty('Nenhum contato no período selecionado.')}</div>
          <button type="button" class="button button--ghost vg-export" data-dashboard-action="export">${icons.download}Exportar CSV do período</button></section>
      </div>
      <nav class="dash-shortcuts" aria-label="Gerenciar conteúdo"><strong>Site e conteúdo</strong><button type="button" data-go="site">Editar site</button><button type="button" data-go="casos">Antes e depois</button><button type="button" data-go="campanhas-crm">Campanhas</button><button type="button" data-go="relatorios">Relatórios</button></nav>
      <p class="dash-footnote">Conversão indica a etapa registrada no CRM; não representa faturamento. O comparativo usa os ${model.period} dias completos anteriores. Hoje é atualizado ao longo do dia.</p>`;
    renderQueue();
  }
  function renderQueue() {
    const rows = state.queue === 'overdue' ? model.overdue : state.queue === 'new' ? model.newLeads : model.appointments;
    const dateKey = state.queue === 'overdue' ? 'next_followup_at' : state.queue === 'new' ? 'created_at' : 'appointment_at';
    root.querySelector('#dashboard-queue').innerHTML = rows.slice(0, state.queueLimit).map(l => `<button type="button" class="dash-queue-row" data-open-lead="${safe(l.id)}"><span class="dash-avatar">${safe((l.name || '?')[0])}</span><span><strong>${safe(l.name || 'Sem nome')}</strong><small>${safe(l.unit || 'Unidade a definir')} · ${safe(l.assigned_to || 'Sem responsável')}</small></span><time>${safe(dateTime(l[dateKey]))}</time></button>`).join('') || empty(state.queue === 'overdue' ? 'Nenhum retorno vencido. Mantenha o próximo contato registrado nas fichas.' : state.queue === 'new' ? 'Nenhum lead aguardando o primeiro atendimento.' : 'Nenhuma avaliação futura registrada.');
    if (rows.length > state.queueLimit) root.querySelector('#dashboard-queue').insertAdjacentHTML('beforeend', `<p class="dash-queue-more">Mostrando ${state.queueLimit} de ${rows.length}. <button type="button" class="dash-text-button" data-dashboard-action="more-queue">Mostrar mais 5</button></p>`);
  }
  root.addEventListener('change', event => {
    if (event.target.id === 'dashboard-unit') { state.unit = event.target.value; state.queueLimit = 5; render(); root.querySelector('#dashboard-unit').focus(); }
  });
  root.addEventListener('click', async event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.queue) { state.queue = target.dataset.queue; state.queueChosen = true; state.queueLimit = 5; root.querySelectorAll('[data-queue]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.queue === state.queue))); renderQueue(); }
    // Etapa do funil: prepara o filtro da página Contatos; a navegação vem do data-go (operations.js).
    if (target.dataset.dashboardStage) { const filter = document.querySelector('#lead-stage-filter'); if (filter) { filter.value = target.dataset.dashboardStage; filter.dispatchEvent(new Event('change')); } }
    const action = target.dataset.dashboardAction;
    if (action === 'more-queue') { state.queueLimit += 5; renderQueue(); root.querySelector('[data-dashboard-action="more-queue"]')?.focus(); if (!root.querySelector('[data-dashboard-action="more-queue"]')) root.querySelector('#dashboard-queue').focus(); }
    if (action === 'new') document.querySelector('#ops-new-lead').showModal();
    if (action === 'refresh') {
      if (state.busy) return;
      state.busy = true; state.updated = null; render();
      try { await refresh(); if (!hasError()) state.updated = new Date(); }
      catch { root.querySelector('#dashboard-feedback').textContent = 'Falha ao atualizar. Tente novamente.'; }
      finally { state.busy = false; if (!hasError()) { target.disabled = false; const button = root.querySelector('[data-dashboard-action="refresh"]'); if (button) { button.disabled = false; button.innerHTML = icons.refresh + 'Atualizar'; } if (state.updated) root.querySelector('#dashboard-feedback').textContent = 'Dados atualizados agora'; } root.querySelector('[data-dashboard-action="refresh"]')?.focus(); }
    }
    if (action === 'export') {
      const rows = [...model.recent].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      const headers = ['Nome', 'Telefone', 'Interesse', 'Unidade', 'Origem', 'Etapa', 'Recebido em', 'Responsável'];
      const content = [headers, ...rows.map(l => [l.name, l.phone, interest(l), l.unit, source(l), names[l.pipeline_status || 'novo'], l.created_at, l.assigned_to])].map(row => row.map(csvCell).join(';')).join('\r\n');
      const url = URL.createObjectURL(new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = `contatos-vert-${model.period}-dias.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      root.querySelector('#dashboard-feedback').textContent = `${rows.length} contatos do período exportados.`;
    }
  });
  return { render };
}
