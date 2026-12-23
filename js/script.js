// ============================================================================
//  NEXUS FINANCE — script.js
//  >>> Link da API: troque o texto abaixo, SEM barra no final <<<
// ============================================================================
const API_URL = 'https://nexus-api-mz3t.onrender.com';
const INVITE_LINK = 'https://nexus-gestao-financeira.vercel.app';

// 24 cores bem diferentes entre si (cores vizinhas na lista são bem distantes uma da outra)
const PALETA = ['#0e7c7b', '#7f0df2', '#f20d0d', '#20df20', '#dc74b3', '#cba50b', '#0d7ff2', '#7e4f30', '#99cf81', '#f434e1', '#f20d69', '#34baf4',
    '#f6795a', '#8b46b9', '#cfb081', '#169823', '#a5cb0b', '#0d52f2', '#3b619b', '#54d4c7', '#767e30', '#f27f0d', '#b9465d', '#238b57'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SESSION_KEY = 'nexus_sessao', THEME_KEY = 'nexus_tema';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const charts = {};
const VEI = { carros: [], sel: null, det: {}, pronto: false, erro: '', promessa: null, t: Date.now() };
const _h = new Date();
const state = {
    user: null, token: '', userFullName: '', userFoto: '', theme: 'light', currentView: 'dashboard',
    transactions: [], metas: [], categorias: { receita: [], despesa: [] }, mes: _h.getMonth() + 1, ano: _h.getFullYear()
};

// ---------- API ----------
// auth:true envia o token do login (rotas de veículos). O body pode ser objeto ou FormData.
async function api(path, { method = 'GET', body, query, auth } = {}) {
    const headers = {}, form = body instanceof FormData;
    if (body && !form) headers['Content-Type'] = 'application/json';
    if (auth) headers.Authorization = 'Bearer ' + state.token;
    let r;
    try { r = await fetch(API_URL.replace(/\/$/, '') + path + (query ? '?' + new URLSearchParams(query) : ''), { method, headers, body: body && (form ? body : JSON.stringify(body)) }); }
    catch { throw new Error('Não consegui falar com o servidor. Verifique a internet ou tente de novo em instantes.'); }
    const d = await r.json().catch(() => null);
    if (!r.ok) {
        const det = d && d.detail;
        const msg = typeof det === 'string' ? det : Array.isArray(det) && det[0] ? det[0].msg || 'Dados inválidos.' : 'Erro ' + r.status + ' ao falar com o servidor.';
        // login guardado que o servidor não conhece mais: sai e volta para a tela de entrar
        if (state.user && (r.status === 401 || /Usu[aá]rio n[aã]o encontrado/i.test(msg))) { doLogout(); throw new Error('Sua sessão expirou. Entre novamente.'); }
        throw new Error(msg);
    }
    return d;
}

// ---------- utilidades ----------
function showToast(msg, tipo = 'info') {
    const c = document.querySelector('.toast-container') || document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toast-container' }));
    const t = c.appendChild(Object.assign(document.createElement('div'), { className: 'toast toast-' + tipo, textContent: msg }));
    setTimeout(() => { t.style.opacity = 0; setTimeout(() => t.remove(), 300); }, 3500);
}
const moedaReal = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const OCULTAR_KEY = 'nexus_ocultar';
let ocultarValores = localStorage.getItem(OCULTAR_KEY) === '1';   // mantém a última escolha
const OCULTO = 'R$ ••••';
const formatCurrency = v => ocultarValores ? OCULTO : moedaReal(v);
// Valores na tela ficam dentro de <v-m>: o olho troca só o texto deles, sem redesenhar a página
const valorHTML = v => `<v-m data-v="${Number(v || 0)}">${formatCurrency(v)}</v-m>`;
const curtoHTML = v => `<v-m data-v="${Number(v || 0)}" data-curto>${ocultarValores ? '••••' : moedaReal(v)}</v-m>`;
const compacto = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const formatDateBR = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const nomeDoMes = (m, a) => MESES[m - 1] + ' ' + a;
const hojeISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const statusPorData = d => (d || hojeISO()) <= hojeISO() ? 'pago' : 'pendente';
const maskCurrency = el => { const d = el.value.replace(/\D/g, ''); el.value = d ? moedaReal(d / 100) : ''; };
const parseCurrency = s => { const d = String(s || '').replace(/\D/g, ''); return d ? d / 100 : 0; };
const nxPago = t => t.status === 'pago' || t.status === 'efetuada';
const statusTexto = t => t.tipo === 'receita' ? (nxPago(t) ? 'Recebido' : 'Não recebido') : (nxPago(t) ? 'Pago' : 'Não pago');
const dot = rec => `<span class="feed-dot ${rec ? 'in' : 'out'}">${rec ? '↑' : '↓'}</span>`;
const dv = v => `data-valor="${v}"`;   // marca um valor para a animação de contagem
const campo = (label, id, attrs = '') => `<div class="form-group"><label>${label}</label><input id="${id}" ${attrs} /></div>`;
const cor = i => i < PALETA.length ? PALETA[i] : `hsl(${(((i - PALETA.length) * 137.508 + 20) % 360).toFixed(0)}, 70%, ${i % 2 ? 42 : 58}%)`;
const ordenarData = l => l.slice().sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
function ordenar(totals) {
    const it = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    return { labels: it.map(x => x[0]), values: it.map(x => x[1]), colors: it.map((_, i) => cor(i)) };
}
function legenda(labels, values, colors) {
    const total = values.reduce((s, v) => s + v, 0);
    if (!total) return '<p class="text-muted text-center" style="padding:16px 0">Nenhum lançamento nessa categoria ainda</p>';
    return labels.map((c, i) => `<div class="legend-row"><div class="legend-row-left"><span class="legend-dot" style="background:${colors[i]}"></span><span class="legend-category">${esc(c)}</span></div><div class="legend-row-right"><span class="legend-value">${valorHTML(values[i])}</span><span class="legend-pct">(${(values[i] / total * 100).toFixed(1)}%)</span></div></div>`).join('');
}

// ---------- período (só os últimos 6 meses, o atual incluso) ----------
const prefixo = (mes, ano) => ano + '-' + String(mes).padStart(2, '0');
const txDoPeriodo = () => state.transactions.filter(t => String(t.data || '').startsWith(prefixo(state.mes, state.ano)));
// Tudo que foi lançado no mês conta (mesmo com data futura dentro do mês): saldo, receitas, despesas e gráficos
function resumo(mes, ano) {
    const r = { saldo: 0, receitas: 0, despesas: 0 };
    state.transactions.forEach(t => {
        if (!String(t.data || '').startsWith(prefixo(mes, ano))) return;
        const v = Number(t.valor);
        if (t.tipo === 'receita') { r.saldo += v; r.receitas += v; } else if (t.tipo === 'despesa') { r.saldo -= v; r.despesas += v; }
    });
    return r;
}
const porCategoria = tipo => txDoPeriodo().filter(t => t.tipo === tipo).reduce((o, t) => (o[t.categoria] = (o[t.categoria] || 0) + Number(t.valor), o), {});
const ultimosMeses = n => { const h = new Date(); return Array.from({ length: n }, (_, i) => { const d = new Date(h.getFullYear(), h.getMonth() - (n - 1 - i), 1); return { mes: d.getMonth() + 1, ano: d.getFullYear() }; }); };
const seletorMes = () => `<div class="mes-seletor"><select class="mes-seletor-select" onchange="mudarMes(this.value)">${ultimosMeses(6).reverse().map(({ mes, ano }) =>
    `<option value="${ano}-${mes}"${mes === state.mes && ano === state.ano ? ' selected' : ''}>${nomeDoMes(mes, ano)}</option>`).join('')}</select></div>`;
function mudarMes(v) { [state.ano, state.mes] = v.split('-').map(Number); render(); }
const renderAvatar = () => `<div class="avatar">${state.userFoto ? `<img src="${state.userFoto}" alt="">` : (state.userFullName || 'U').charAt(0).toUpperCase()}</div>`;

// ---------- modal ----------
function abrirModal(titulo, html) {
    fecharModal();
    const o = Object.assign(document.createElement('div'), { className: 'modal-overlay', id: 'modal-ativo' });
    o.innerHTML = `<div class="modal"><div class="modal-header"><h2>${esc(titulo)}</h2><button type="button" class="modal-close" onclick="fecharModal()" aria-label="Fechar">✕</button></div>${html}</div>`;
    o.addEventListener('mousedown', e => { if (e.target === o) fecharModal(); });
    document.body.appendChild(o);
}
function fecharModal() { $('modal-ativo')?.remove(); $('lightbox-ativo')?.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharModal(); });
function pedirConfirmacao(titulo, texto, rotulo, aoConfirmar) {
    abrirModal(titulo, `<p style="margin-bottom:20px;color:var(--text-secondary)">${esc(texto)}</p><div class="row-wrap-sm" style="justify-content:flex-end"><button class="btn-secondary" type="button" onclick="fecharModal()">Cancelar</button><button class="btn-danger" type="button" id="btn-confirmar">${esc(rotulo)}</button></div>`);
    $('btn-confirmar').onclick = async function () { this.disabled = true; fecharModal(); await aoConfirmar(); };
}

// ---------- dados ----------
async function carregarDados() {
    const query = { usuario: state.user };
    const [t, m, c] = await Promise.all([api('/transacoes/listar', { query }), api('/metas/listar', { query }), api('/categorias', { query })]);
    state.transactions = (t.transacoes || []).filter(x => !excluindo.has(String(x.id)));
    state.metas = m.metas || [];
    state.categorias = { receita: c.receita || [], despesa: c.despesa || [] };
}
async function recarregar(msg) {
    try { await carregarDados(); render(); if (msg) showToast(msg, 'success'); } catch (e) { showToast(e.message, 'error'); }
}

// ---------- ações instantâneas: a tela muda na hora e o servidor é avisado em segundo plano ----------
let _salvando = 0, _tmp = 0;
const excluindo = new Set();   // transações já tiradas da tela, ainda sendo apagadas no servidor
addEventListener('beforeunload', e => { if (_salvando) e.preventDefault(); });   // avisa antes de fechar com envio pendente
// enviar() fala com o servidor; se falhar, desfazer() devolve a tela ao que era
async function emSegundoPlano(enviar, desfazer) {
    const dono = state.user;
    _salvando++;
    try { await enviar(); }
    catch (e) { if (state.user === dono) { desfazer(); showToast('Não foi salvo: ' + e.message, 'error'); } }
    finally { _salvando--; }
}
// redesenha só as telas que mostram transações (não apaga o que está sendo digitado nas outras)
function redesenharDados() {
    if (!['dashboard', 'transacoes', 'receitas', 'despesas', 'relatorios'].includes(state.currentView)) return;
    const marcadas = new Set([...document.querySelectorAll('.row-select:checked')].map(c => c.dataset.id));
    render(false);
    if (marcadas.size) { document.querySelectorAll('.row-select').forEach(c => c.checked = marcadas.has(c.dataset.id)); updateBulkDeleteButton(); }
}
async function atualizarTransacoes() {
    const r = await api('/transacoes/listar', { query: { usuario: state.user } });
    const enviando = state.transactions.filter(x => x.enviando);
    state.transactions = [...(r.transacoes || []).filter(x => !excluindo.has(String(x.id))), ...enviando];
    redesenharDados();
}

// ---------- sessão ----------
// "usuario" é o nome de usuário (consultas); "token" é a chave de acesso do login (veículos). Nunca misturar.
function aplicarSessao(s) {
    Object.assign(state, { user: s.usuario, token: s.token || '', userFullName: s.nome || s.usuario, userFoto: s.foto || '' });
}
function salvarSessao() {
    const base = { usuario: state.user, nome: state.userFullName, token: state.token };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ ...base, foto: state.userFoto })); }
    catch { try { localStorage.setItem(SESSION_KEY, JSON.stringify(base)); } catch { } }   // foto HD pode estourar o limite
}
function doLogout() {
    localStorage.removeItem(SESSION_KEY);
    Object.assign(state, { user: null, token: '', userFullName: '', userFoto: '', transactions: [], metas: [] });
    Object.assign(VEI, { carros: [], sel: null, det: {}, pronto: false, erro: '', promessa: null });
    navigate('login');
}
function setTheme(t) {
    state.theme = t; localStorage.setItem(THEME_KEY, t);
    document.documentElement.setAttribute('data-theme', t);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#041112' : '#082f33');
    if (state.user) render(false);
}

// ---------- navegação e desenho ----------
const viewFromHash = () => location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard';
function navigate(v) { if (location.hash === '#/' + v) render(); else location.hash = '#/' + v; }   // trocar o hash já dispara o render (uma vez só)
addEventListener('hashchange', () => render());

// Animação: os valores marcados com data-valor sobem de R$ 0,00 até o valor real (só Dashboard e Transações)
let _anim = 0;
function animarValores() {
    const id = ++_anim, els = [...document.querySelectorAll('[data-valor]')];
    if (!els.length) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now(), dur = 1100;
    const passo = t => {
        if (id !== _anim) return;
        const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        els.forEach(el => el.textContent = formatCurrency(el.dataset.valor * e));
        if (p < 1) requestAnimationFrame(passo);
    };
    passo(t0);
    requestAnimationFrame(passo);
}

let _quieto = false;   // true quando só atualiza a tela que já está aberta (nada pisca)
function render(animar = true) {
    const box = $('view-container');
    let v = viewFromHash();
    if (!state.user) v = 'login';
    else if (v === 'login') { if (location.hash !== '#/dashboard') { location.hash = '#/dashboard'; return; } v = 'dashboard'; }
    state.currentView = v;
    atualizarPerfilHeader();
    document.body.classList.toggle('auth-mode', v === 'login');
    document.querySelectorAll('.nav-item[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === v || (v === 'receitas' || v === 'despesas') && a.dataset.view === 'transacoes'));
    $('sidebar').classList.remove('open');
    const y = scrollY, telas = { login: renderLogin, dashboard: renderDashboard, transacoes: renderTransacoes, receitas: renderTransacoes, despesas: renderTransacoes, planejamento: renderPlanejamento, relatorios: renderRelatorios, veiculo: renderVeiculo, configuracoes: renderConfiguracoes };
    ++_anim;   // cancela animação anterior
    _quieto = box.dataset.tela === v;
    box.dataset.tela = v;
    box.classList.toggle('sem-anim', _quieto);
    box.innerHTML = (telas[v] || renderDashboard)();
    if (v === 'dashboard') { rosca('chart-despesas', 'legend-despesas', porCategoria('despesa')); rosca('chart-receitas', 'legend-receitas', porCategoria('receita')); }
    if (v === 'relatorios') { rosca('chart-rel-despesas', 'legend-rel-despesas', porCategoria('despesa')); rosca('chart-rel-receitas', 'legend-rel-receitas', porCategoria('receita')); graficoMeses(); }
    if (v === 'veiculo' && !VEI.promessa) veiIniciar();
    if (v === 'dashboard' || v === 'relatorios') desenharVeiculos();
    if (v === 'dashboard') graficoTendencia();
    if (animar && !_quieto && ['dashboard', 'transacoes', 'receitas', 'despesas'].includes(v)) animarValores();
    scrollTo(0, y);
}

// Eixo de valores (R$): textos alinhados à esquerda e mesma largura em todos os gráficos
const eixoValores = (extra = {}) => ({
    ...extra, beginAtZero: true,
    afterFit: eixo => { eixo.width = Math.max(eixo.width, 84); },
    ticks: { crossAlign: 'far', callback: v => ocultarValores ? '••••' : compacto.format(v) }
});

function rosca(id, legendId, totals) {
    const cv = $(id); if (!cv) return;
    charts[id]?.destroy(); delete charts[id];
    const { labels, values, colors } = ordenar(totals), total = values.reduce((a, b) => a + b, 0);
    $(legendId).innerHTML = legenda(labels, values, colors);
    cv.style.display = total ? '' : 'none';
    if (!total || typeof Chart === 'undefined') return;
    charts[id] = new Chart(cv.getContext('2d'), {
        type: 'doughnut',
        data: { labels, datasets: [{ data: values, backgroundColor: colors, borderColor: getComputedStyle(document.documentElement).getPropertyValue('--bg-card').trim() || '#fff', borderWidth: 2 }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%', ...(_quieto && { animation: false }), plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.label}: ${formatCurrency(c.parsed)} (${(c.parsed / total * 100).toFixed(1)}%)` } } } }
    });
}
function graficoMeses() {
    const cv = $('chart-balanco-meses'); if (!cv || typeof Chart === 'undefined') return;
    charts.balanco?.destroy();
    const m = ultimosMeses(6).map(({ mes, ano }) => ({ rot: MESES[mes - 1].slice(0, 3), ...resumo(mes, ano) }));
    charts.balanco = new Chart(cv.getContext('2d'), {
        type: 'bar',
        data: { labels: m.map(x => x.rot), datasets: [{ label: 'Receitas', data: m.map(x => x.receitas), backgroundColor: '#0e7c7b', borderRadius: 6 }, { label: 'Despesas', data: m.map(x => x.despesas), backgroundColor: '#d1495b', borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, ...(_quieto && { animation: false }), scales: { y: eixoValores() }, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${formatCurrency(c.parsed.y)}` } } } }
    });
}

// ---------- transações ----------
const fecharMenus = () => document.querySelectorAll('.action-menu.open').forEach(m => m.classList.remove('open'));
document.addEventListener('click', fecharMenus);
addEventListener('scroll', fecharMenus, { passive: true });
function toggleActionMenu(e, id) {
    e.stopPropagation();
    const m = $('action-menu-' + id), abrir = !m.classList.contains('open');
    fecharMenus(); if (!abrir) return;
    const r = e.currentTarget.getBoundingClientRect();
    m.classList.add('open'); m.style.top = Math.min(r.bottom + 4, innerHeight - 110) + 'px'; m.style.left = Math.max(8, r.right - 150) + 'px';
}
function updateBulkDeleteButton() {
    const n = document.querySelectorAll('.row-select:checked').length, b = $('bulk-delete-btn'), tot = document.querySelectorAll('.row-select').length;
    if (b) { b.classList.toggle('show', n > 0); b.textContent = n > 1 ? `Deletar selecionados (${n})` : 'Deletar selecionado'; }
    if ($('select-all')) $('select-all').checked = n > 0 && n === tot;
}
function toggleAllCheckboxes() { document.querySelectorAll('.row-select').forEach(c => c.checked = $('select-all').checked); updateBulkDeleteButton(); }
const excluirTx = id => api('/transacoes/deletar', { method: 'DELETE', body: { usuario: state.user, transacao_id: +id } });
function apagarTransacoes(ids, titulo, texto) {
    pedirConfirmacao(titulo, texto, 'Excluir', () => {
        const alvo = new Set(ids.map(String)), removidas = state.transactions.filter(x => alvo.has(String(x.id)));
        alvo.forEach(id => excluindo.add(id));
        state.transactions = state.transactions.filter(x => !alvo.has(String(x.id)));
        redesenharDados();
        showToast(removidas.length > 1 ? 'Transações excluídas.' : 'Transação excluída.', 'success');
        const feitas = new Set();
        emSegundoPlano(async () => {
            for (const x of removidas) { await excluirTx(x.id); feitas.add(x); }
            alvo.forEach(id => excluindo.delete(id));
        }, () => {
            alvo.forEach(id => excluindo.delete(id));
            state.transactions.push(...removidas.filter(x => !feitas.has(x)));
            redesenharDados();
        });
    });
}
function bulkDelete() {
    const ids = [...document.querySelectorAll('.row-select:checked')].map(c => c.dataset.id);
    if (ids.length) apagarTransacoes(ids, 'Excluir transações', `Excluir ${ids.length} transaç${ids.length > 1 ? 'ões' : 'ão'}? Essa ação não pode ser desfeita.`);
}
const deleteTransaction = id => apagarTransacoes([id], 'Excluir transação', 'Tem certeza? Essa ação não pode ser desfeita.');
function editTransaction(id) { const t = state.transactions.find(x => String(x.id) === String(id)); if (t) openTransactionModal(t); }

function openTransactionModal(tx) {
    const edit = !!(tx && tx.id);
    abrirModal(edit ? 'Editar transação' : 'Nova transação', `<form id="tx-form" data-id="${edit ? tx.id : ''}">
        <div class="form-group"><label>Tipo</label><select id="tx-tipo" onchange="txTipoMudou()"><option value="receita">Receita</option><option value="despesa">Despesa</option></select></div>
        <div class="form-group"><label>Categoria</label><select id="tx-cat" onchange="txCatMudou()"></select></div>
        <div id="tx-nova-wrap" hidden>${campo('Nome da nova categoria', 'tx-nova', 'maxlength="30" placeholder="Ex: Academia"')}</div>
        ${campo('Valor', 'tx-valor', 'inputmode="numeric" placeholder="R$ 0,00" oninput="maskCurrency(this)" required')}
        ${campo('Data', 'tx-data', 'type="date" required onchange="txDataMudou()"')}
        <div class="form-group"><label>Situação</label><select id="tx-status"></select></div>
        <button type="submit" class="btn-primary btn-block">${edit ? 'Salvar alterações' : 'Adicionar'}</button></form>`);
    $('tx-tipo').value = edit ? tx.tipo : state.currentView === 'receitas' ? 'receita' : 'despesa';
    $('tx-data').value = edit ? String(tx.data).slice(0, 10) : hojeISO();
    if (edit) $('tx-valor').value = moedaReal(tx.valor);
    txTipoMudou(edit ? tx.categoria : null, edit ? tx.status : null);
}
function txTipoMudou(catSel, statusSel) {
    const tipo = $('tx-tipo').value, lista = state.categorias[tipo] || [], rec = tipo === 'receita';
    $('tx-cat').innerHTML = (catSel && !lista.includes(catSel) ? [...lista, catSel] : lista).map(c => `<option>${esc(c)}</option>`).join('') + '<option value="__nova__">+ Nova categoria…</option>';
    if (catSel) $('tx-cat').value = catSel;
    $('tx-status').innerHTML = `<option value="pago">${rec ? 'Recebido' : 'Pago'}</option><option value="pendente">${rec ? 'Não recebido' : 'Não pago'}</option>`;
    $('tx-status').value = statusSel || statusPorData($('tx-data').value);
    txCatMudou();
}
const txCatMudou = () => { $('tx-nova-wrap').hidden = $('tx-cat').value !== '__nova__'; };
const txDataMudou = () => { $('tx-status').value = statusPorData($('tx-data').value); };

// ---------- metas ----------
function editMeta(i) {
    const m = state.metas[i]; if (!m) return;
    abrirModal('Editar meta', `<form id="meta-edit-form" data-antigo="${esc(m.titulo)}">
        <p class="text-muted" style="margin-bottom:14px">Ao editar, as parcelas já marcadas como guardadas são zeradas.</p>
        ${campo('Título', 'me-titulo', `value="${esc(m.titulo)}" required`)}
        ${campo('Valor da meta', 'me-valor', `inputmode="numeric" value="${moedaReal(m.meta_total)}" oninput="maskCurrency(this)" required`)}
        ${campo('Em quantos anos?', 'me-anos', `type="number" min="1" max="40" value="${m.anos}" required`)}
        <button type="submit" class="btn-primary btn-block">Salvar</button></form>`);
}
function deleteMeta(i) {
    const meta = state.metas[i], titulo = meta.titulo;
    const redesenhar = () => { if (['planejamento', 'dashboard'].includes(state.currentView)) render(false); };
    pedirConfirmacao('Excluir meta', `Excluir a meta "${titulo}"?`, 'Excluir', () => {
        state.metas = state.metas.filter(m => m !== meta); redesenhar(); showToast('Meta excluída.', 'success');
        emSegundoPlano(() => api('/metas/deletar', { method: 'DELETE', query: { usuario: state.user, titulo } }),
            () => { state.metas.splice(i, 0, meta); redesenhar(); });
    });
}
let _filaParcela = Promise.resolve();   // envia um clique de cada vez, na ordem
function toggleCofrinho(el) {
    const m = state.metas[+el.dataset.m], k = +el.dataset.index, titulo = m.titulo, usuario = state.user;
    const inverter = meta => { const f = meta.parcelas || []; meta.parcelas = f.includes(k) ? f.filter(x => x !== k) : [...f, k]; };
    inverter(m);
    // atualiza só o que mudou no cartão, sem redesenhar a página
    const card = el.closest('.meta-card'), p = progresso(m), guardado = card.querySelector('.fact v-m');
    el.classList.toggle('completed', p.feitas.includes(k));
    card.querySelector('.ring').style.setProperty('--p', p.pct.toFixed(1));
    card.querySelector('.ring-inner').textContent = p.pct.toFixed(0) + '%';
    guardado.dataset.v = p.atual; guardado.textContent = formatCurrency(p.atual);
    emSegundoPlano(
        () => (_filaParcela = _filaParcela.catch(() => { }).then(() => api('/metas/parcela', { method: 'PUT', body: { usuario, titulo, indice: k } }))),
        () => { const meta = state.metas.find(x => x.titulo === titulo); if (meta) { inverter(meta); render(false); } });
}

// ============================================================================
//  CORTADOR DE FOTO (ajuste ao vivo — perfil e veículo)
//  abrirCortador(arquivo, { aspect, largura, qualidade, circular, titulo }) -> null (cancelou) ou { dataUrl, blob }
// ============================================================================
function abrirCortador(file, o) {
    o = { aspect: 1, largura: 1024, qualidade: 0.92, circular: false, titulo: 'Ajustar foto', ...o };
    return new Promise(resolve => {
        if (!file || !/^image\//.test(file.type)) return resolve(null);
        const url = URL.createObjectURL(file), img = new Image();
        img.onerror = () => { URL.revokeObjectURL(url); showToast('Arquivo de imagem inválido.', 'error'); resolve(null); };
        img.onload = () => {
            const iw = img.naturalWidth, ih = img.naturalHeight;
            let W = Math.min(360, innerWidth - 72), H = Math.round(W / o.aspect);
            const maxH = Math.round(innerHeight * 0.55);
            if (H > maxH) { H = maxH; W = Math.round(H * o.aspect); }
            const min = Math.max(W / iw, H / ih);   // a imagem sempre cobre o quadro
            let zoom = 1, s = min, x = (W - iw * s) / 2, y = (H - ih * s) / 2;
            const ov = Object.assign(document.createElement('div'), { className: 'crop-overlay' });
            ov.innerHTML = `<div class="crop-box" role="dialog" aria-modal="true"><h3>${esc(o.titulo)}</h3><div class="crop-stage${o.circular ? ' circular' : ''}" style="width:${W}px;height:${H}px"></div>
                <div class="crop-controls"><span>−</span><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"><span>+</span></div>
                <p class="crop-hint">Arraste para mover e use o controle para dar zoom</p>
                <div class="crop-actions"><button type="button" class="btn-secondary" data-a="cancel">Cancelar</button><button type="button" class="btn-primary" data-a="ok">Usar foto</button></div></div>`;
            const stage = ov.querySelector('.crop-stage'), slider = ov.querySelector('input');
            img.draggable = false; stage.appendChild(img); document.body.appendChild(ov);
            const desenhar = () => { x = Math.min(0, Math.max(W - iw * s, x)); y = Math.min(0, Math.max(H - ih * s, y)); img.style.transform = `translate(${x}px,${y}px) scale(${s})`; };
            const zoomar = (z, cx, cy) => { z = Math.min(4, Math.max(1, z)); const px = (cx - x) / s, py = (cy - y) / s; s = min * z; zoom = z; x = cx - px * s; y = cy - py * s; slider.value = z; desenhar(); };
            desenhar();
            slider.oninput = () => zoomar(+slider.value, W / 2, H / 2);
            stage.addEventListener('wheel', e => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomar(zoom * (e.deltaY < 0 ? 1.08 : 0.92), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
            const ptrs = new Map(); let ult = 0;   // arrastar (1 dedo) e pinça (2 dedos)
            stage.onpointerdown = e => { stage.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); ult = 0; };
            stage.onpointermove = e => {
                const p = ptrs.get(e.pointerId); if (!p) return;
                if (ptrs.size === 1) { x += e.clientX - p.x; y += e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; desenhar(); }
                else if (ptrs.size === 2) {
                    p.x = e.clientX; p.y = e.clientY;
                    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
                    if (ult) { const r = stage.getBoundingClientRect(); zoomar(zoom * d / ult, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); }
                    ult = d;
                }
            };
            stage.onpointerup = stage.onpointercancel = e => { ptrs.delete(e.pointerId); ult = 0; };
            const tecla = e => { if (e.key === 'Escape') fechar(null); };
            const fechar = res => { document.removeEventListener('keydown', tecla); ov.remove(); URL.revokeObjectURL(url); resolve(res); };
            document.addEventListener('keydown', tecla);
            ov.onclick = e => {
                if (e.target === ov || e.target.dataset.a === 'cancel') return fechar(null);
                if (e.target.dataset.a !== 'ok') return;
                // o recorte sai direto da imagem ORIGINAL (nunca da versão reduzida da tela) = HD
                const sw = W / s, cw = Math.min(o.largura, Math.round(sw)), ch = Math.round(cw / o.aspect), c = document.createElement('canvas'), g = c.getContext('2d');
                c.width = cw; c.height = ch;
                g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);
                g.imageSmoothingQuality = 'high';
                g.drawImage(img, -x / s, -y / s, sw, H / s, 0, 0, cw, ch);
                const dataUrl = c.toDataURL('image/jpeg', o.qualidade);
                c.toBlob(blob => fechar({ dataUrl, blob }), 'image/jpeg', o.qualidade);
            };
        };
        img.src = url;
    });
}

// ---------- conta / perfil ----------
const toggleAcoesConta = () => { $('acoes-conta-body').classList.toggle('open'); $('acoes-conta-chevron').classList.toggle('open'); };
const copiarLinkConvite = () => navigator.clipboard?.writeText(INVITE_LINK).then(() => showToast('Link copiado.', 'success'), () => showToast('Não foi possível copiar.', 'error'));
function openPhotoLightbox() {
    if (!state.userFoto) return;
    const o = Object.assign(document.createElement('div'), { className: 'photo-lightbox-overlay', id: 'lightbox-ativo', onclick: () => o.remove() });
    o.innerHTML = `<button class="photo-lightbox-close" aria-label="Fechar">✕</button><img src="${state.userFoto}" alt="Foto de perfil">`;
    document.body.appendChild(o);
}
async function salvarFoto(foto) {
    await api('/atualizar_foto', { method: 'PUT', body: { usuario: state.user, foto } });
    state.userFoto = foto; salvarSessao(); render(false);
}
const removeProfilePhoto = () => salvarFoto('').then(() => showToast('Foto removida.', 'success'), e => showToast(e.message, 'error'));
function updateProfile() {
    const p = (state.userFullName || '').split(' ');
    abrirModal('Editar nome', `<form id="perfil-form">${campo('Nome', 'pf-nome', `value="${esc(p[0] || '')}" required`)}${campo('Sobrenome', 'pf-sobrenome', `value="${esc(p.slice(1).join(' '))}" required`)}<button type="submit" class="btn-primary btn-block">Salvar</button></form>`);
}
const abrirAlterarSenha = () => abrirModal('Alterar senha', `<form id="senha-form">${campo('Senha atual', 'sn-antiga', 'type="password" autocomplete="current-password" required')}${campo('Nova senha', 'sn-nova', 'type="password" autocomplete="new-password" required')}${campo('Confirmar nova senha', 'sn-conf', 'type="password" autocomplete="new-password" required')}<button type="submit" class="btn-primary btn-block">Atualizar senha</button></form>`);
function confirmarConta(titulo, texto, rotulo, rota, aoFim) {
    pedirConfirmacao(titulo, texto, rotulo, async () => { showToast('Processando…'); try { await api(rota, { method: 'DELETE', query: { usuario: state.user } }); await aoFim(); } catch (e) { showToast(e.message, 'error'); } });
}
const resetAccount = () => confirmarConta('Resetar conta', 'Isso apaga todas as suas transações e metas. Essa ação não pode ser desfeita.', 'Resetar', '/reiniciar_conta', () => recarregar('Conta resetada.'));
const deleteAccount = () => confirmarConta('Excluir conta', 'Sua conta e todos os seus dados serão apagados para sempre.', 'Excluir conta', '/deletar_usuario', () => { doLogout(); showToast('Conta excluída.', 'success'); });

// ---------- formulários (delegados: funcionam depois de redesenhar a tela) ----------
async function entrar(usuario, senha) {
    const r = await api('/login', { method: 'POST', body: { usuario, senha } });
    // r.access_token é a chave de acesso (token), NÃO o nome de usuário
    aplicarSessao({ usuario: usuario.trim().toLowerCase(), token: r.access_token, nome: r.nome, foto: r.foto }); salvarSessao();
    veiIniciar();   // carrega os veículos em paralelo: a aba já abre pronta
    await carregarDados();
    navigate('dashboard');
}
const FORMS = {
    'login-form': (f, v) => entrar(v('login-user').trim(), v('login-pass')),
    'register-form': async (f, v) => {
        if (v('reg-pass') !== v('reg-pass2')) throw new Error('As senhas não coincidem.');
        await api('/criar_conta', { method: 'POST', body: { nome: v('reg-nome'), sobrenome: v('reg-sobrenome'), usuario: v('reg-user'), senha: v('reg-pass') } });
        showToast('Conta criada!', 'success');
        await entrar(v('reg-user').trim().toLowerCase(), v('reg-pass'));
    },
    'forgot-form': async (f, v) => {
        if (v('forgot-pass') !== v('forgot-pass-confirm')) throw new Error('As senhas não conferem.');
        await api('/recuperar_senha', { method: 'PUT', body: { usuario: v('forgot-user'), nova_senha: v('forgot-pass') } });
        showToast('Senha atualizada. Faça login.', 'success'); mostrarAba('login');
    },
    'tx-form': (f, v) => {
        const tipo = v('tx-tipo'); let categoria = v('tx-cat'), criarCategoria = false;
        if (categoria === '__nova__') {
            const nome = v('tx-nova').trim(); if (!nome) throw new Error('Digite o nome da nova categoria.');
            categoria = nome.charAt(0).toUpperCase() + nome.slice(1).toLowerCase();
            criarCategoria = !(state.categorias[tipo] || []).includes(categoria);
        }
        const valor = parseCurrency(v('tx-valor')); if (valor <= 0) throw new Error('Informe um valor maior que zero.');
        const id = f.dataset.id, dados = { usuario: state.user, tipo, categoria, valor, data: v('tx-data'), status: v('tx-status') };
        const antiga = id ? state.transactions.find(x => String(x.id) === id) : null;
        const nova = { ...dados, id: id ? antiga?.id ?? id : 'tmp-' + ++_tmp, enviando: true };
        state.transactions = [...state.transactions.filter(x => x !== antiga), nova];
        if (criarCategoria) state.categorias[tipo] = [...(state.categorias[tipo] || []), categoria];
        fecharModal(); redesenharDados();
        emSegundoPlano(async () => {
            if (criarCategoria) await api('/categorias/criar', { method: 'POST', body: { usuario: dados.usuario, tipo, nome: categoria } });
            await api(id ? '/transacoes/atualizar' : '/transacoes/criar', { method: id ? 'PUT' : 'POST', body: id ? { ...dados, transacao_id: +id } : dados });
            nova.enviando = false;
            showToast(id ? 'Transação atualizada.' : 'Transação adicionada.', 'success');
            // busca o número definitivo do lançamento; se falhar, ele já está salvo
            try { if (!id) state.transactions = state.transactions.filter(x => x !== nova); await atualizarTransacoes(); }
            catch { if (!id) { nova.enviando = true; state.transactions.push(nova); redesenharDados(); } }
        }, () => {
            state.transactions = state.transactions.filter(x => x !== nova);
            if (antiga) state.transactions.push(antiga);
            if (criarCategoria) state.categorias[tipo] = state.categorias[tipo].filter(c => c !== categoria);
            redesenharDados();
        });
    },
    'meta-form': async (f, v) => {
        await api('/metas/criar', { method: 'POST', body: { usuario: state.user, titulo: v('meta-titulo').trim(), meta_total: parseCurrency(v('meta-valor')), anos: parseInt(v('meta-anos'), 10) } });
        await recarregar('Meta criada.');
    },
    'meta-edit-form': async (f, v) => {
        await api('/metas/atualizar', { method: 'PUT', body: { usuario: state.user, titulo_antigo: f.dataset.antigo, titulo_novo: v('me-titulo').trim(), meta_total: parseCurrency(v('me-valor')), anos: parseInt(v('me-anos'), 10) } });
        fecharModal(); await recarregar('Meta atualizada.');
    },
    'perfil-form': async (f, v) => {
        const r = await api('/atualizar_nome_sobrenome', { method: 'PUT', body: { usuario: state.user, nome: v('pf-nome'), sobrenome: v('pf-sobrenome') } });
        state.userFullName = (r.nome + ' ' + r.sobrenome).trim(); salvarSessao(); fecharModal(); render(false); showToast('Nome atualizado.', 'success');
    },
    'senha-form': async (f, v) => {
        if (v('sn-nova') !== v('sn-conf')) throw new Error('As senhas não conferem.');
        await api('/atualizar_senha', { method: 'PUT', body: { usuario: state.user, senha_antiga: v('sn-antiga'), nova_senha: v('sn-nova') } });
        fecharModal(); showToast('Senha atualizada.', 'success');
    }
};
document.addEventListener('submit', async e => {
    const f = e.target, fn = FORMS[f.id]; if (!fn) return;
    e.preventDefault();
    const b = f.querySelector('button[type=submit]'); b.disabled = true;
    try { await fn(f, id => f.querySelector('#' + id)?.value ?? ''); } catch (er) { showToast(er.message, 'error'); }
    b.disabled = false;
});
function mostrarAba(aba) {
    document.querySelectorAll('.login-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === aba));
    ['login', 'register', 'forgot'].forEach(a => { $(a + '-form-container').hidden = a !== aba; });
}
document.addEventListener('click', e => {
    const tab = e.target.closest('.login-tabs button');
    if (tab) return mostrarAba(tab.dataset.tab);
    const link = e.target.closest('#forgot-password-link, #forgot-back-link');
    if (link) { e.preventDefault(); mostrarAba(link.id === 'forgot-back-link' ? 'login' : 'forgot'); }
});
document.addEventListener('input', e => {   // aviso ao vivo no cadastro: as duas senhas precisam coincidir
    if (e.target.id !== 'reg-pass' && e.target.id !== 'reg-pass2') return;
    const a = $('reg-pass').value, b = $('reg-pass2').value;
    $('reg-hint').textContent = b && a !== b ? 'As senhas não coincidem.' : '';
});
document.addEventListener('change', async e => {   // foto de perfil: cortador ao vivo, salva em HD (até 1024 px)
    if (e.target.id !== 'foto-input') return;
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
        const r = await abrirCortador(f, { aspect: 1, largura: 1024, circular: true, titulo: 'Ajustar foto de perfil' });
        if (r) { await salvarFoto(r.dataUrl); showToast('Foto atualizada.', 'success'); }
    } catch (er) { showToast(er.message, 'error'); }
});

// ---------- virada de ano ----------
// Nos veículos só valem os gastos, o IPVA e o Seguro do ano atual. Os anos anteriores ficam guardados no banco.
const anoAtual = () => new Date().getFullYear();
const gastosDoAno = l => (l || []).filter(g => String(g.data).startsWith(anoAtual() + '-'));
const fixosDoAno = l => (l || []).filter(f => Number(f.ano) === anoAtual());
const mesAberto = () => hojeISO().slice(0, 7);
let _mesAberto = mesAberto();
document.addEventListener('visibilitychange', () => {   // app que ficou aberto de um mês (ou ano) para o outro
    if (document.hidden || _mesAberto === mesAberto()) return;
    _mesAberto = mesAberto();
    Object.assign(state, { ano: anoAtual(), mes: new Date().getMonth() + 1 });
    if (state.user) render(false);
});

// ---------- linha de tendência (dashboard): saldo do mês dia a dia, no ano atual, sem contar veículos ----------
// Cada mês tem a marca do dia 1 (resultado do mês) e um ponto em cada dia com lançamento (saldo acumulado até ali).
function serieTendencia() {
    const ano = anoAtual(), mesAtual = new Date().getMonth() + 1, porDia = {};
    state.transactions.forEach(t => {
        const data = String(t.data || '').slice(0, 10);
        if (!data.startsWith(ano + '-') || +data.slice(5, 7) > mesAtual) return;
        const d = porDia[data] ||= { receitas: 0, despesas: 0 };
        if (t.tipo === 'receita') d.receitas += Number(t.valor); else if (t.tipo === 'despesa') d.despesas += Number(t.valor);
    });
    const datas = Object.keys(porDia).sort();
    if (!datas.length) return [];
    const serie = [], centavos = v => Math.round(v * 100) / 100;
    for (let mes = +datas[0].slice(5, 7); mes <= mesAtual; mes++) {
        const inicio = prefixo(mes, ano) + '-01', doMes = resumo(mes, ano);
        let saldo = 0;
        [...new Set([inicio, ...datas.filter(d => d.startsWith(prefixo(mes, ano)))])].forEach(data => {
            const d = porDia[data] || { receitas: 0, despesas: 0 };
            saldo = centavos(saldo + d.receitas - d.despesas);
            serie.push({ data, mes, saldo, ...d, marca: data === inicio, parcial: mes === mesAtual, doMes });
        });
    }
    return serie;
}
let _tendAntes = { chave: '', valores: {} };   // últimos valores desenhados, para a linha subir ou descer a partir deles
const tendenciaCard = () => `
<section class="card tendencia">
    <div class="card-head"><h3>Tendência do saldo · ${anoAtual()}</h3><strong id="tendencia-valor"></strong></div>
    <p class="text-muted" id="tendencia-vazio">Lance uma receita ou despesa para começar a linha de ${anoAtual()}.</p>
    <div class="tendencia-chart"><canvas id="chart-tendencia" role="img" aria-label="Saldo de cada mês do ano"></canvas></div>
</section>`;
function graficoTendencia() {
    const cv = $('chart-tendencia'); if (!cv) return;
    charts.tendencia?.destroy(); delete charts.tendencia;
    const serie = serieTendencia(), ultimo = serie[serie.length - 1];
    $('tendencia-vazio').hidden = !!ultimo;
    cv.parentElement.hidden = !ultimo;
    const atual = ultimo ? Math.round(ultimo.doMes.saldo * 100) / 100 : 0;
    $('tendencia-valor').innerHTML = ultimo ? valorHTML(atual) : '';
    if (!ultimo || typeof Chart === 'undefined') return;
    $('tendencia-valor').className = atual < 0 ? 'baixa' : 'alta';
    const chave = state.user + anoAtual(), antes = _tendAntes.chave === chave ? _tendAntes.valores : {};
    const valores = serie.map(p => p.saldo), mudou = serie.some(p => antes[p.data] !== p.saldo);
    _tendAntes = { chave, valores: Object.fromEntries(serie.map(p => [p.data, p.saldo])) };
    let anterior = 0;   // ponto novo nasce na altura do anterior e desliza até o valor dele
    const deOnde = serie.map(p => (anterior = antes[p.data] ?? anterior));
    const alta = '#0e9f6e', baixa = '#d1495b', virada = '#9aa9aa';
    const corPonto = c => (serie[c.dataIndex]?.saldo ?? 0) < 0 ? baixa : alta;
    const novoMes = c => serie[c.p1DataIndex]?.marca;   // trecho em que o saldo recomeça no mês seguinte
    const fundo = ({ chart }) => {   // área abaixo da linha: degradê petróleo, mais forte em cima
        const area = chart.chartArea; if (!area) return 'transparent';
        const cor = state.theme === 'dark' ? '45, 190, 180' : '14, 124, 123';
        const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
        g.addColorStop(0, `rgba(${cor}, .45)`); g.addColorStop(1, `rgba(${cor}, .06)`);
        return g;
    };
    charts.tendencia = new Chart(cv.getContext('2d'), {
        type: 'line',
        data: {
            labels: serie.map(p => p.data.slice(8) + '/' + p.data.slice(5, 7)),
            datasets: [{
                data: deOnde, borderWidth: 2.5, tension: 0, borderColor: alta, fill: 'start', backgroundColor: fundo,
                segment: { borderColor: c => novoMes(c) ? virada : c.p1.parsed.y < c.p0.parsed.y ? baixa : alta, borderDash: c => novoMes(c) ? [4, 4] : undefined },
                pointRadius: c => serie[c.dataIndex]?.marca ? 6 : 3, pointHoverRadius: 8, pointHitRadius: 20,
                pointBackgroundColor: corPonto, pointBorderColor: corPonto
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false, ...(_quieto && { animation: false }), layout: { padding: { top: 8, right: 8 } },
            interaction: { mode: 'index', intersect: false },   // mouse, clique ou dedo em qualquer ponto da coluna do dia
            plugins: {
                legend: { display: false },
                tooltip: { displayColors: false, callbacks: {
                    title: i => { const p = serie[i[0].dataIndex], nome = MESES[p.mes - 1]; return !p.marca ? formatDateBR(p.data) : p.parcial ? `${nome} (parcial)` : `Fechamento de ${nome}`; },
                    label: c => { const p = serie[c.dataIndex]; return p.marca ? `Saldo do mês: ${formatCurrency(p.doMes.saldo)}` : `Saldo até o dia: ${formatCurrency(p.saldo)}`; },
                    afterLabel: c => { const p = serie[c.dataIndex], v = p.marca ? p.doMes : p; return [`Receitas: ${formatCurrency(v.receitas)}`, `Despesas: ${formatCurrency(v.despesas)}`]; }
                } }
            },
            scales: { x: { offset: true, grid: { display: false }, ticks: { font: { size: 11 }, maxRotation: 0, autoSkipPadding: 10 } }, y: eixoValores() }
        }
    });
    charts.tendencia.data.datasets[0].data = valores;
    if (mudou) charts.tendencia.update();
}

// ---------- gastos com veículos (dashboard e relatórios) ----------
// Gastos de UM veículo no mês (nunca mistura dois): manutenção lançada no mês + IPVA e Seguro (valor anual / 12).
// IPVA e Seguro são fixos anuais: no gráfico, 1/12 por mês, a partir do mês do cadastro do veículo (a manutenção não muda isso).
// Mês que ainda não chegou e outros anos valem zero.
function gastosVeiculo(id, mes, ano) {
    const alvo = prefixo(mes, ano), r = { manutencao: 0, ipva: 0, seguro: 0, total: 0 };
    if (ano !== anoAtual() || mes > new Date().getMonth() + 1) return r;
    VEI.carros.filter(c => c.id === id).forEach(c => {
        const { gastos = [], fixos = [] } = VEI.det[c.id] || {};
        gastos.forEach(g => { if (String(g.data).startsWith(alvo)) r.manutencao += Number(g.valor); });
        if (alvo >= String(c.data_cadastro || '').slice(0, 7)) fixosDoAno(fixos).forEach(f => { r[f.tipo.toLowerCase()] += Number(f.valor_anual) / 12; });
    });
    r.total = r.manutencao + r.ipva + r.seguro;
    return r;
}
// Média mensal de um veículo, só com o que foi lançado no ano atual
function veiMedia(c) {
    const { gastos = [], fixos = [] } = VEI.det[c.id] || {}, mes = new Date().getMonth() + 1;
    const inicio = [c.data_cadastro, ...gastos.map(g => g.data)].filter(Boolean).map(d => String(d).slice(0, 7)).sort()[0];
    const primeiro = inicio && inicio.startsWith(anoAtual() + '-') ? +inicio.slice(5, 7) : 1;
    const meses = Math.max(1, mes - primeiro + 1), ate = prefixo(mes, anoAtual());
    const manutencao = gastosDoAno(gastos).filter(g => String(g.data).slice(0, 7) <= ate).reduce((s, g) => s + Number(g.valor), 0) / meses;
    const mensal = tipo => Number(fixosDoAno(fixos).find(f => f.tipo === tipo)?.valor_anual || 0) / 12;
    const ipva = mensal('Ipva'), seguro = mensal('Seguro');
    return { meses, manutencao, ipva, seguro, total: manutencao + ipva + seguro };
}
// Preenche o card da dashboard ou o dos relatórios (o que estiver na tela)
function desenharVeiculos() {
    diagVeiculo();
    const cv = $('chart-veiculos'); if (!cv) return;
    charts.veiculos?.destroy(); delete charts.veiculos;
    if (!VEI.promessa) veiIniciar();
    const pequeno = cv.parentElement.classList.contains('mini'), ano = anoAtual();
    // Um mês entra por vez, só do ano atual: dashboard mostra até os 6 últimos; relatórios, de janeiro até o mês atual
    const mesAtual = new Date().getMonth() + 1, qtd = pequeno ? Math.min(6, mesAtual) : mesAtual;
    const periodo = Array.from({ length: qtd }, (_, i) => ({ mes: mesAtual - qtd + 1 + i, ano }));
    const carro = VEI.carros.find(c => c.id === VEI.sel) || VEI.carros[0];
    const nomeCarro = c => esc(c.exibicao) + (c.nome ? ` · ${esc(c.nome)}` : '');   // marca e modelo (+ apelido)
    // um veículo: só o nome; dois ou mais: um botão para cada
    $('vei-resumo-carros').innerHTML = !VEI.pronto || !carro ? '' : VEI.carros.length === 1 ? `<strong>${nomeCarro(carro)}</strong>`
        : VEI.carros.map(c => `<button type="button" class="chip${c.id === carro.id ? ' active' : ''}" aria-pressed="${c.id === carro.id}" onclick="veiSelecionar(${c.id})">${nomeCarro(c)}</button>`).join('');
    const meses = periodo.map(p => ({ rot: MESES[p.mes - 1].slice(0, 3), ...gastosVeiculo(carro?.id, p.mes, p.ano) }));
    const temDados = VEI.pronto && meses.some(m => m.total > 0);
    const soma = k => meses.reduce((s, m) => s + m[k], 0);
    const info = pequeno ? gastosVeiculo(carro?.id, state.mes, state.ano) : { manutencao: soma('manutencao') };
    if (!pequeno) {   // no relatório, IPVA e Seguro aparecem com o valor anual informado
        const fixos = fixosDoAno(VEI.det[carro?.id]?.fixos), anual = tipo => Number(fixos.find(f => f.tipo === tipo)?.valor_anual || 0);
        Object.assign(info, { ipva: anual('Ipva'), seguro: anual('Seguro') });
        info.total = info.manutencao + info.ipva + info.seguro;
    }
    const aviso = VEI.erro && !VEI.pronto ? VEI.erro : !VEI.pronto ? 'Carregando veículos…'
        : !VEI.carros.length ? 'Nenhum veículo cadastrado ainda.' : !temDados ? (pequeno ? 'Nenhum gasto neste período.' : `Nenhum gasto em ${ano}.`) : '';
    $('vei-resumo-info').innerHTML = aviso ? `<p class="text-muted">${esc(aviso)}</p>`
        : `<div class="vei-resumo-total"><small>${pequeno ? 'Gasto em ' + nomeDoMes(state.mes, state.ano) : 'Total em ' + ano}</small><strong>${valorHTML(info.total)}</strong></div>
        ${[['Manutenção', info.manutencao], ['IPVA', info.ipva], ['Seguro', info.seguro]].map(([n, v]) => `<div class="vei-resumo-linha"><span>${n}${n === 'Manutenção' ? '' : pequeno ? ' / mês' : ' (anual)'}</span><span>${valorHTML(v)}</span></div>`).join('')}`;
    cv.parentElement.hidden = !temDados;
    if (!temDados || typeof Chart === 'undefined') return;
    charts.veiculos = new Chart(cv.getContext('2d'), {
        type: 'bar',
        data: { labels: meses.map(m => m.rot), datasets: [{ label: carro.exibicao, data: meses.map(m => m.total), backgroundColor: '#d1495b', borderRadius: pequeno ? 4 : 6, maxBarThickness: pequeno ? 18 : 56 }] },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => formatCurrency(c.parsed.y) } } },
            scales: { x: { grid: { display: false }, ticks: { autoSkip: false, font: { size: 11 } } }, y: eixoValores({ display: !pequeno }) }
        }
    });
}
const veiResumoCard = (titulo, pequeno) => `
<section class="card vei-resumo">
    <div class="card-head"><h3>${titulo}</h3><button class="btn-ver-mais" onclick="navigate('${pequeno ? 'relatorios' : 'veiculo'}')">${pequeno ? 'Ver relatório' : 'Ver veículos'}</button></div>
    <div id="vei-resumo-carros" class="vei-resumo-carros"></div>
    <div class="vei-resumo-body${pequeno ? ' compacto' : ''}"><div id="vei-resumo-info"></div><div class="vei-resumo-chart${pequeno ? ' mini' : ''}"><canvas id="chart-veiculos"></canvas></div></div>
</section>`;

// ---------- cabeçalho, instalação (PWA) e menu ••• ----------
let _instalar = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); _instalar = e; });
$('pwa-install-btn')?.addEventListener('click', async () => {
    if (_instalar) { _instalar.prompt(); await _instalar.userChoice; _instalar = null; }
    else showToast('No menu do navegador, escolha "Adicionar à tela inicial" ou "Instalar app".', 'info');
});
if (matchMedia('(display-mode: standalone)').matches) $('pwa-install-btn')?.setAttribute('hidden', '');
function atualizarPerfilHeader() {
    if (!state.user) return;
    const primeiro = String(state.userFullName || state.user).trim().split(/\s+/)[0];
    $('perfil-btn').innerHTML = `${renderAvatar()}<span class="perfil-nome">${esc(primeiro)}</span>`;
    $('perfil-card-info').innerHTML = `${renderAvatar()}<span><strong>${esc(primeiro)}</strong><small>${esc(state.user)}</small></span>`;
}
const fecharPerfil = () => { $('perfil-card').hidden = true; $('perfil-btn').setAttribute('aria-expanded', 'false'); };
$('perfil-btn').addEventListener('click', () => {
    const abrir = $('perfil-card').hidden;
    $('perfil-card').hidden = !abrir; $('perfil-btn').setAttribute('aria-expanded', String(abrir));
});
$('perfil-card-info').addEventListener('click', () => { fecharPerfil(); navigate('configuracoes'); });
document.addEventListener('click', e => { if (!e.target.closest('.perfil-wrap')) fecharPerfil(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharPerfil(); });
function atualizarOlho() {
    const b = $('olho-btn'), rotulo = ocultarValores ? 'Mostrar valores' : 'Ocultar valores';
    b.classList.toggle('fechado', ocultarValores);
    b.setAttribute('aria-pressed', String(ocultarValores)); b.setAttribute('aria-label', rotulo); b.title = rotulo;
}
atualizarOlho();
$('olho-btn').addEventListener('click', () => {
    ocultarValores = !ocultarValores;
    localStorage.setItem(OCULTAR_KEY, ocultarValores ? '1' : '0');
    atualizarOlho();
    trocarValores();
});
// Esconde ou mostra os valores no próprio lugar: sem redesenhar, sem recarregar e sem animação
function trocarValores() {
    document.querySelectorAll('v-m').forEach(el => el.textContent = !('curto' in el.dataset) ? formatCurrency(el.dataset.v) : ocultarValores ? '••••' : moedaReal(el.dataset.v));
    document.querySelectorAll('[data-valor]').forEach(el => el.textContent = formatCurrency(el.dataset.valor));
    Object.values(charts).forEach(c => c.update('none'));   // eixos e balões dos gráficos
}
$('sidebar-logout')?.addEventListener('click', () => { fecharPerfil(); doLogout(); });
$('menu-toggle')?.addEventListener('click', e => { e.stopPropagation(); $('sidebar').classList.toggle('open'); });
document.addEventListener('click', e => { if (!e.target.closest('#sidebar, #menu-toggle')) $('sidebar')?.classList.remove('open'); });
{
    const btn = $('more-btn'), menu = $('more-menu'), fechar = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', e => {
        e.stopPropagation();
        const abrir = menu.hidden;
        if (abrir) menu.querySelectorAll('[data-theme-set]').forEach(b => b.classList.toggle('on', b.dataset.themeSet === state.theme));
        menu.hidden = !abrir; btn.setAttribute('aria-expanded', String(abrir));
    });
    menu.addEventListener('click', e => { const b = e.target.closest('[data-theme-set]'); if (b) { setTheme(b.dataset.themeSet); fechar(); } });
    document.addEventListener('click', e => { if (!menu.contains(e.target)) fechar(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') fechar(); });
}

// ---------- início ----------
async function iniciar() {
    state.theme = localStorage.getItem(THEME_KEY) || 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    let s = null; try { s = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { }
    if (!s || !s.usuario || !s.token) {   // sem sessão, ou sessão antiga sem token: pede para entrar
        if (s) { localStorage.removeItem(SESSION_KEY); setTimeout(() => showToast('Entre novamente para continuar.', 'info'), 400); }
        return render();
    }
    aplicarSessao(s); veiIniciar();
    try { await carregarDados(); render(); }
    catch (e) {
        if (!state.user) return showToast(e.message, 'error');   // sessão expirou: já voltou para a tela de entrar
        $('view-container').innerHTML = `<div style="text-align:center;padding:40px 20px"><p style="color:var(--color-danger);margin-bottom:16px">${esc(e.message)}</p><button class="btn-primary" onclick="location.reload()">Tentar de novo</button> <button class="btn-secondary" onclick="doLogout()">Sair</button></div>`;
    }
}

// ============================================================================
//  TELAS
// ============================================================================
const USUARIO = 'placeholder="usuário" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" data-lpignore="true" required';
const SENHA = 'type="password" placeholder="••••••••" autocomplete="new-password" data-lpignore="true" required';

const renderLogin = () => `
<div class="login-container">
    <aside class="auth-aside">
        <div class="auth-logo"><img src="imagens/icon-192.png" alt="" class="brand-logo" onerror="this.remove()"> Nexus Finance</div>
        <div><h2>Seu dinheiro, organizado.</h2><p>Receitas, despesas e metas num só lugar.</p></div>
    </aside>
    <div class="auth-panel">
        <h1>Acesse sua conta</h1><p class="sub">Entre ou crie sua conta</p>
        <div class="login-tabs"><button class="active" data-tab="login">Entrar</button><button data-tab="register">Cadastrar</button></div>
        <div id="login-form-container"><form id="login-form" autocomplete="off">
            ${campo('Usuário', 'login-user', USUARIO)}${campo('Senha', 'login-pass', SENHA)}
            <div class="forgot-password-link"><a href="#" id="forgot-password-link">Esqueceu sua senha?</a></div>
            <button type="submit" class="btn-primary btn-block">Entrar</button></form></div>
        <div id="register-form-container" hidden><form id="register-form" autocomplete="off">
            <div class="form-row">${campo('Nome', 'reg-nome', 'placeholder="João" autocomplete="off" required')}${campo('Sobrenome', 'reg-sobrenome', 'placeholder="Silva" autocomplete="off" required')}</div>
            ${campo('Usuário', 'reg-user', USUARIO)}${campo('Senha', 'reg-pass', SENHA)}
            <div class="form-group"><label>Confirmar senha</label><input id="reg-pass2" ${SENHA} /><small class="form-hint" id="reg-hint"></small></div>
            <button type="submit" class="btn-primary btn-block">Criar conta</button></form></div>
        <div id="forgot-form-container" hidden>
            <p class="sub">Informe seu usuário e defina uma nova senha</p>
            <form id="forgot-form">${campo('Usuário', 'forgot-user', USUARIO)}${campo('Nova senha', 'forgot-pass', 'type="password" placeholder="••••••••" required')}${campo('Confirmar nova senha', 'forgot-pass-confirm', 'type="password" placeholder="••••••••" required')}
            <button type="submit" class="btn-primary btn-block">Atualizar senha</button></form>
            <div class="forgot-back-link"><a href="#" id="forgot-back-link">← Voltar para o login</a></div>
        </div>
    </div>
</div>`;

function progresso(m) {
    const total = m.total_parcelas || m.anos * 12, vp = m.valor_parcela ?? m.meta_total / total, feitas = m.parcelas || [], atual = feitas.length * vp;
    return { total, vp, feitas, atual, pct: m.meta_total > 0 ? Math.min(100, atual / m.meta_total * 100) : 0 };
}
const catCard = (titulo, tipo, canvasId, legendId, total) => `
<section class="card cat-card ${tipo === 'receita' ? 'in' : 'out'}">
    <div class="card-head"><h3>${titulo}</h3><button class="btn-ver-mais" onclick="navigate('relatorios')">${state.currentView === 'dashboard' ? 'Ver relatório' : 'Ver mais'}</button></div>
    <div class="cat-body"><div class="chart-wrap"><canvas id="${canvasId}"></canvas></div><div id="${legendId}" class="legend-list"></div></div>
    <div class="cat-total"><span>Total</span><strong>${valorHTML(total)}</strong></div>
</section>`;

function renderDashboard() {
    const { saldo, receitas, despesas } = resumo(state.mes, state.ano), metas = state.metas;
    const usado = receitas > 0 ? despesas / receitas * 100 : despesas > 0 ? 100 : 0;
    const frase = receitas > 0 ? `Você gastou ${usado.toFixed(0)}% do que recebeu neste mês` : despesas > 0 ? 'Há despesas neste mês e nenhuma receita lançada' : 'Ainda não há movimentações lançadas neste mês';
    const recentes = ordenarData(txDoPeriodo()).slice(0, 5);
    return `
<div class="view dashboard-view">
    <div class="page-header"><h1>Dashboard</h1><button class="btn-primary" onclick="openTransactionModal()">+ Nova transação</button></div>
    <section class="hero">
        <div class="hero-main">
            <div class="hero-top"><span class="hero-label">Saldo do mês</span>${seletorMes()}</div>
            <div class="hero-value" ${dv(saldo)}>${formatCurrency(saldo)}</div>
            <div class="hero-meter"><div class="progress${usado > 100 ? ' over' : ''}"><span style="width:${Math.min(100, usado)}%"></span></div><small>${frase}</small></div>
        </div>
        <div class="hero-side">
            <button class="hero-tile in" onclick="navigate('receitas')"><span>Receitas</span><strong ${dv(receitas)}>${formatCurrency(receitas)}</strong></button>
            <button class="hero-tile out" onclick="navigate('despesas')"><span>Despesas</span><strong ${dv(despesas)}>${formatCurrency(despesas)}</strong></button>
        </div>
    </section>
    ${tendenciaCard()}
    <div class="bento">${catCard('Despesas por categoria', 'despesa', 'chart-despesas', 'legend-despesas', despesas)}${catCard('Receitas por categoria', 'receita', 'chart-receitas', 'legend-receitas', receitas)}</div>
    ${veiResumoCard('Veículos', true)}
    <div class="duo">
        <section class="card">
            <div class="card-head"><h3>Últimas transações</h3><button class="btn-ver-mais" onclick="navigate('transacoes')">Ver todas</button></div>
            <div class="card-body">${recentes.length ? recentes.map(t => { const rec = t.tipo === 'receita'; return `<div class="feed-item">${dot(rec)}<div class="feed-info"><strong>${esc(t.categoria)}</strong><small>${formatDateBR(t.data)}${nxPago(t) ? '' : ' — agendada'}</small></div><span class="feed-value ${rec ? 'in' : 'out'}">${rec ? '+' : '−'} ${valorHTML(t.valor)}</span></div>`; }).join('')
                : `<div class="empty-state"><p>Nenhuma transação neste mês ainda.</p><button class="btn-primary" onclick="openTransactionModal()">Adicionar transação</button></div>`}</div>
        </section>
        <section class="card">
            <div class="card-head"><h3>Metas</h3></div>
            <div class="card-body">${metas.length ? metas.map(m => { const p = progresso(m); return `<div class="plan-row"><div class="plan-row-top"><strong>${esc(m.titulo)}</strong><span>${p.pct.toFixed(0)}%</span></div><div class="progress"><span style="width:${p.pct}%"></span></div><small class="text-muted">${valorHTML(p.atual)} de ${valorHTML(m.meta_total)} em ${m.anos} ano${m.anos > 1 ? 's' : ''}</small></div>`; }).join('')
                : `<div class="empty-state"><p>Você ainda não tem metas. Crie a primeira e acompanhe quanto já guardou.</p></div>`}</div>
            <button class="btn-secondary btn-block" onclick="navigate('planejamento')">${metas.length ? 'Ver metas' : 'Criar meta'}</button>
        </section>
    </div>
</div>`;
}

function txRow(t) {
    const rec = t.tipo === 'receita', pago = nxPago(t);
    return `<div class="tx-row">${t.enviando ? '<span></span>' : `<input type="checkbox" class="row-select" data-id="${t.id}" onchange="updateBulkDeleteButton()" />`}
        <div class="tx-main">${dot(rec)}<div class="feed-info"><strong>${esc(t.categoria)}</strong><small>${formatDateBR(t.data)}</small></div></div>
        <span class="tx-status badge ${pago ? 'badge-success' : 'badge-warning'}">${statusTexto(t)}</span>
        <strong class="tx-value ${rec ? 'in' : 'out'}">${rec ? '+' : '−'} ${valorHTML(t.valor)}</strong>
        <div class="tx-actions">${t.enviando ? '<small class="text-muted">…</small>' : `<button class="action-dots" onclick="toggleActionMenu(event,'${t.id}')" aria-label="Ações">⋮</button>
            <div id="action-menu-${t.id}" class="action-menu"><button onclick="editTransaction('${t.id}')">Editar</button><button class="danger" onclick="deleteTransaction('${t.id}')">Excluir</button></div>`}</div></div>`;
}
function renderTransacoes() {
    const v = state.currentView, { saldo, receitas, despesas } = resumo(state.mes, state.ano);
    const lista = ordenarData(txDoPeriodo()).filter(t => v === 'receitas' ? t.tipo === 'receita' : v === 'despesas' ? t.tipo === 'despesa' : true);
    return `
<div class="view">
    <div class="page-header"><h1>Transações</h1><button class="btn-primary" onclick="openTransactionModal()">+ Nova transação</button></div>
    <div class="toolbar">${seletorMes()}<div class="chips">${[['transacoes', 'Todas'], ['receitas', 'Receitas'], ['despesas', 'Despesas']].map(([k, l]) => `<button class="chip${v === k ? ' active' : ''}" onclick="navigate('${k}')">${l}</button>`).join('')}</div></div>
    <div class="strip">
        <div class="strip-item"><span>Saldo</span><strong ${dv(saldo)}>${formatCurrency(saldo)}</strong></div>
        <div class="strip-item in"><span>Receitas</span><strong ${dv(receitas)}>${formatCurrency(receitas)}</strong></div>
        <div class="strip-item out"><span>Despesas</span><strong ${dv(despesas)}>${formatCurrency(despesas)}</strong></div>
    </div>
    <div class="tx-list">
        <div class="tx-head"><label class="select-all"><input type="checkbox" id="select-all" onchange="toggleAllCheckboxes()" /> Selecionar todas</label><button id="bulk-delete-btn" class="btn-danger-strong" onclick="bulkDelete()">Deletar selecionados</button></div>
        ${lista.length ? lista.map(txRow).join('') : '<div class="empty-state"><p>Nenhuma transação encontrada neste mês.</p></div>'}
    </div>
</div>`;
}

function renderMetaCard(m, i) {
    const p = progresso(m);
    return `
<section class="card meta-card">
    <div class="meta-card-top">
        <div class="ring" style="--p:${p.pct.toFixed(1)}"><div class="ring-inner">${p.pct.toFixed(0)}%</div></div>
        <div class="meta-info"><h3>${esc(m.titulo)}</h3><small class="text-muted">${m.anos} ano${m.anos > 1 ? 's' : ''} em ${p.total} parcelas mensais</small></div>
        <div class="meta-actions"><button type="button" class="btn-secondary" onclick="editMeta(${i})">Editar</button><button type="button" class="btn-danger" onclick="deleteMeta(${i})">Excluir</button></div>
    </div>
    <div class="meta-facts">
        <div class="fact"><small>Guardado</small><strong class="ok">${valorHTML(p.atual)}</strong></div>
        <div class="fact"><small>Meta total</small><strong>${valorHTML(m.meta_total)}</strong></div>
        <div class="fact"><small>Por mês</small><strong>${valorHTML(p.vp)}</strong></div>
    </div>
    <p class="meta-hint">Toque em um quadradinho para marcar ou desmarcar a parcela como guardada.</p>
    <div class="cofrinho-grid">${Array.from({ length: p.total }, (_, k) => `<div class="cofrinho-cell${p.feitas.includes(k) ? ' completed' : ''}" data-index="${k}" data-m="${i}" onclick="toggleCofrinho(this)">${curtoHTML(p.vp)}</div>`).join('')}</div>
</section>`;
}
const renderPlanejamento = () => `
<div class="view"><h1>Planejamento</h1>
    <div class="plan-layout">
        <aside class="card plan-form"><h3 class="mb-md">Nova meta</h3>
            <form id="meta-form">${campo('Título', 'meta-titulo', 'placeholder="Ex: Viagem" required')}${campo('Valor da meta', 'meta-valor', 'placeholder="R$ 0,00" inputmode="numeric" oninput="maskCurrency(this)" required')}${campo('Em quantos anos?', 'meta-anos', 'type="number" placeholder="Ex: 1" min="1" max="40" required')}
            <button type="submit" class="btn-primary btn-block">Criar meta</button></form></aside>
        <div class="plan-list">${state.metas.length ? state.metas.map(renderMetaCard).join('') : '<div class="card"><div class="empty-state"><p>Você ainda não tem nenhuma meta. Preencha o formulário para criar a primeira.</p></div></div>'}</div>
    </div>
</div>`;

// ---------- diagnóstico financeiro (relatórios) ----------
// Essenciais são reconhecidos pelo nome da categoria: ajuste a lista às suas categorias.
const DIAG_ESSENCIAIS = /\b(aluguel|moradia|casa|habitacao|condominio|iptu|agua|luz|energia|gas|internet|telefone|celular|mercado|supermercado|feira|alimentacao|saude|farmacia|remedios?|transporte|onibus|educacao|escola|faculdade)\b/;
const diagGrupo = nome => DIAG_ESSENCIAIS.test(String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()) ? 'essencial' : 'lazer';
const pct = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';

// porcentagens escolhidas pela pessoa (sempre de 10 em 10 e somando 100), guardadas neste aparelho
const DIAG_KEY = 'nexus_diag_pct';
let diagPct = [50, 30, 20];
try { const v = JSON.parse(localStorage.getItem(DIAG_KEY)); if (v.length === 3 && v.every(n => n >= 0 && n % 10 === 0) && v[0] + v[1] + v[2] === 100) diagPct = v; } catch { }

function diagAjustar(i, passo) {
    const novo = diagPct[i] + passo;
    if (novo < 0 || novo > 100) return;
    const outros = [0, 1, 2].filter(j => j !== i);
    // ao subir, tira da maior das outras faixas; ao descer, devolve para a menor
    const j = outros.sort((a, b) => passo > 0 ? diagPct[b] - diagPct[a] : diagPct[a] - diagPct[b])[0];
    diagPct[i] = novo; diagPct[j] -= passo;
    try { localStorage.setItem(DIAG_KEY, JSON.stringify(diagPct)); } catch { }
    const aberto = document.querySelector('.diag-cdb').open;
    const { receitas, despesas } = diagValores;
    document.querySelector('.diag').outerHTML = diagCard(receitas, despesas);
    document.querySelector('.diag-cdb').open = aberto;
    diagVeiculo();
    document.querySelector(`[data-diag="${i}"][data-passo="${passo}"]`).focus();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-diag]'); if (b) diagAjustar(+b.dataset.diag, +b.dataset.passo); });

let diagValores = {};
function diagCard(receitas, despesas) {
    diagValores = { receitas, despesas };
    const topo = '<section class="card diag"><h3>Diagnóstico Financeiro</h3>';
    if (!(receitas > 0)) return topo + '<p class="empty-state text-muted">Lance uma receita em ' + nomeDoMes(state.mes, state.ano) + ' para liberar o diagnóstico deste mês.</p></section>';
    const cats = porCategoria('despesa');
    const essenciais = Object.entries(cats).reduce((t, [c, v]) => t + (diagGrupo(c) === 'essencial' ? v : 0), 0);
    const [pEss, pLazer, pRes] = diagPct, teto = pEss + pLazer;
    const total = Math.round(despesas / receitas * 10000) / 100;
    const [nivel, texto] = total >= 100 ? ['ruim', 'As despesas alcançaram ou passaram a receita do mês.']
        : total > teto ? ['alerta', `Os gastos passaram do teto de ${teto}% e a sobra está apertada.`]
        : ['ok', essenciais / receitas * 100 <= pEss ? `Gastos dentro de ${teto}% e essenciais dentro de ${pEss}%. Ótimo equilíbrio!` : `Gastos totais dentro de ${teto}%, mas os essenciais passaram de ${pEss}%.`];
    const faixa = (i, nome, ajuda) => `<div class="diag-faixa">
            <div class="diag-titulo"><strong>${nome}</strong><span class="diag-passo">
                <button type="button" data-diag="${i}" data-passo="-10" aria-label="Diminuir ${nome}" ${diagPct[i] <= 0 ? 'disabled' : ''}>−</button>
                <output>${diagPct[i]}%</output>
                <button type="button" data-diag="${i}" data-passo="10" aria-label="Aumentar ${nome}" ${diagPct[i] >= 100 ? 'disabled' : ''}>+</button></span></div>
            <strong class="diag-valor">${valorHTML(receitas * diagPct[i] / 100)}</strong>
            <div class="diag-barra" role="img" aria-label="${diagPct[i]}% da receita"><i style="width:${diagPct[i]}%"></i></div>
            <p>${ajuda}</p></div>`;
    const maior = ordenar(cats), reserva = receitas * pRes / 100;
    return topo + `
        <div class="diag-status ${nivel}" role="status"><span class="diag-luz"></span><div><strong>${pct(total)} da receita gasta</strong><p>${texto}</p></div></div>
        <div class="diag-faixas">
            ${faixa(0, 'Essenciais', 'Contas fixas e necessárias, como aluguel, água e luz.')}
            ${faixa(1, 'Estilo de vida / Lazer', 'Streaming, restaurantes, viagens curtas e compras não essenciais.')}
            ${faixa(2, 'Reserva / Investimentos', 'Reserva de emergência ou CDB de liquidez diária, por exemplo.')}
        </div>
        <ul class="diag-extras">
            <li><span>Maior categoria do mês</span><strong>${maior.labels.length ? esc(maior.labels[0]) + ' · ' + pct(maior.values[0] / despesas * 100) + ' das despesas' : 'Sem despesas lançadas'}</strong></li>
            ${reserva > 0 ? `<li><span>Em 6 meses, guardando ${valorHTML(reserva)} de reserva por mês</span><strong>${valorHTML(reserva * 6)}</strong><small>Soma simples, sem rendimentos.</small></li>` : ''}
            <li id="diag-veiculo" hidden></li>
        </ul>
        <details class="diag-cdb"><summary>O que é um CDB?</summary>
            <p>CDB (Certificado de Depósito Bancário) é um título de renda fixa emitido por bancos: você empresta dinheiro à instituição em troca de juros.</p>
            <p>Com liquidez diária, é possível resgatar em dias úteis antes do vencimento. O horário em que o dinheiro cai na conta e a rentabilidade variam entre instituições, e pode haver Imposto de Renda e IOF sobre o rendimento.</p>
            <p>O FGC (Fundo Garantidor de Créditos) cobre CDBs até R$ 250 mil por CPF ou CNPJ em cada instituição ou conglomerado, somando valor aplicado e rendimentos, com teto de R$ 1 milhão a cada quatro anos. As regras podem mudar: confira em <a href="https://www.fgc.org.br/" target="_blank" rel="noopener noreferrer">fgc.org.br</a>.</p>
            <p class="diag-aviso">Conteúdo apenas educativo. Não é recomendação de compra ou investimento.</p>
        </details></section>`;
}
// média de veículos: dado isolado, só aparece se houver gasto (chega depois, junto com os dados de veículos)
function diagVeiculo() {
    const li = $('diag-veiculo'); if (!li) return;
    const media = VEI.pronto ? VEI.carros.reduce((s, c) => s + veiMedia(c).total, 0) : 0;
    li.hidden = !media;
    li.innerHTML = media ? `<span>Média mensal com veículos em ${anoAtual()}</span><strong>${valorHTML(media)}</strong><small>Informativo: não entra no cálculo acima.</small>` : '';
}

function renderRelatorios() {
    const { receitas, despesas } = resumo(state.mes, state.ano);
    const meses = ultimosMeses(6).reverse().map(({ mes, ano }) => { const x = resumo(mes, ano); return `<div class="balanco-mes-item"><div class="balanco-mes-titulo">${nomeDoMes(mes, ano)}</div><div class="balanco-mes-linha"><span>Receita</span><span>${valorHTML(x.receitas)}</span></div><div class="balanco-mes-linha"><span>Despesa</span><span>${valorHTML(x.despesas)}</span></div></div>`; }).join('');
    return `
<div class="view">
    <div class="page-header"><h1>Relatórios</h1>${seletorMes()}</div>
    <div class="strip">
        <button type="button" class="strip-item strip-link in" onclick="navigate('receitas');scrollTo(0,0)" title="Ver receitas em Transações"><span>Receitas</span><strong>${valorHTML(receitas)}</strong></button>
        <button type="button" class="strip-item strip-link out" onclick="navigate('despesas');scrollTo(0,0)" title="Ver despesas em Transações"><span>Despesas</span><strong>${valorHTML(despesas)}</strong></button>
        <div class="strip-item"><span>Balanço</span><strong>${valorHTML(receitas - despesas)}</strong></div>
    </div>
    ${diagCard(receitas, despesas)}
    <section class="card" style="margin-bottom:20px"><h3 class="mb-md">Últimos 6 meses</h3>
        <div class="balanco-meses-wrap"><div class="balanco-meses-chart"><canvas id="chart-balanco-meses"></canvas></div><div class="balanco-meses-lista">${meses}</div></div></section>
    <div class="bento">${catCard('Receitas por categoria', 'receita', 'chart-rel-receitas', 'legend-rel-receitas', receitas)}${catCard('Despesas por categoria', 'despesa', 'chart-rel-despesas', 'legend-rel-despesas', despesas)}</div>
    ${veiResumoCard(`Gastos com veículos · ${anoAtual()}`, false)}
</div>`;
}

function renderConfiguracoes() {
    const escuro = state.theme === 'dark';
    return `
<div class="view"><h1>Configurações</h1>
    <div class="settings-grid">
        <section class="card profile-card">
            <div class="avatar-large clickable" onclick="openPhotoLightbox()" title="Clique para ampliar">${state.userFoto ? `<img src="${state.userFoto}" alt="Foto de perfil" />` : (state.userFullName || 'U').charAt(0).toUpperCase()}</div>
            <div class="profile-name">${esc(state.userFullName)}</div><div class="profile-username">Usuário: ${esc(state.user)}</div>
            <div class="profile-actions">
                <label for="foto-input" class="btn-secondary">Alterar foto</label><input type="file" id="foto-input" accept="image/*" class="visually-hidden-input" />
                ${state.userFoto ? '<button class="btn-secondary" onclick="removeProfilePhoto()">Remover foto</button>' : ''}
                <button class="btn-secondary" onclick="updateProfile()">Editar nome</button><button class="btn-secondary" onclick="abrirAlterarSenha()">Alterar senha</button>
            </div>
        </section>
        <div class="settings-col">
            <section class="card"><h3 class="mb-md">Aparência</h3><div class="setting-row"><span>Tema do aplicativo</span>
                <div class="seg"><button class="${escuro ? '' : 'on'}" onclick="setTheme('light')">Tema claro</button><button class="${escuro ? 'on' : ''}" onclick="setTheme('dark')">Tema escuro</button></div></div></section>
            <section class="card"><h3 class="mb-md">Convide seus amigos</h3><div class="convite-row"><div class="convite-link">${esc(INVITE_LINK)}</div><button class="btn-secondary" onclick="copiarLinkConvite()">Copiar link</button></div></section>
            <section class="card danger-zone">
                <div class="acoes-conta-toggle" onclick="toggleAcoesConta()"><h3 style="color:var(--color-danger)">Ações de conta</h3><span class="acoes-conta-chevron" id="acoes-conta-chevron">▼</span></div>
                <div class="acoes-conta-body" id="acoes-conta-body"><div class="row-wrap-sm"><button class="btn-danger" onclick="resetAccount()">Resetar conta</button><button class="btn-danger" onclick="deleteAccount()">Excluir conta</button><button class="btn-secondary" onclick="doLogout()">Sair</button></div></div>
            </section>
        </div>
    </div>
</div>`;
}

// ============================================================================
//  VEÍCULOS — tudo é carregado ao entrar no app (veiIniciar), então a aba já abre pronta, sem "carregando"
//  As rotas /carros exigem o token do login: cada pessoa só vê os próprios veículos.
// ============================================================================
const veiFoto = c => c.foto_url ? `${API_URL.replace(/\/$/, '')}${c.foto_url}?t=${VEI.t}&token=${encodeURIComponent(state.token)}` : '';   // <img> não envia cabeçalhos: o token vai na URL
const veiMoney = valorHTML;
const veiVal = id => ($(id)?.value || '').trim();
async function veiBuscar() {
    const carros = await api('/carros', { auth: true }), det = {};
    await Promise.all(carros.map(async c => {
        const [gastos, fixos] = await Promise.all(['/gastos', '/custos-fixos'].map(p => api('/carros/' + c.id + p, { auth: true })));
        det[c.id] = { gastos, fixos };
    }));
    Object.assign(VEI, { carros, det, pronto: true, erro: '' });
    if (!carros.some(c => c.id === VEI.sel)) VEI.sel = carros[0]?.id ?? null;
}
function veiIniciar() { VEI.pronto = false; VEI.promessa = veiBuscar().catch(e => { VEI.erro = e.message; }).finally(veiDesenhar); }
function veiDesenhar() {
    if (state.currentView !== 'veiculo') return desenharVeiculos();
    // guarda o que está sendo digitado: o envio em segundo plano não pode apagar os campos
    const mesmoCarro = $('veiculo-root')?.dataset.carro === String(VEI.sel), foco = document.activeElement?.id;
    const campos = [...document.querySelectorAll('#veiculo-root input:not([type=file]), #veiculo-root select')].map(e => [e.id, e.value]);
    $('view-container').classList.add('sem-anim');
    $('view-container').innerHTML = renderVeiculo();
    if (!mesmoCarro) return;
    campos.forEach(([id, valor]) => { if ($(id)) $(id).value = valor; });
    if (foco && $(foco)) $(foco).focus({ preventScroll: true });
}
function veiMsg(t) { VEI.erro = t; if ($('vei-msg')) $('vei-msg').textContent = t; }
async function veiAcao(fn) { try { await fn(); await veiBuscar(); veiDesenhar(); } catch (e) { veiMsg(e.message); } }
const veiSelecionar = id => { VEI.sel = id; VEI.erro = ''; veiDesenhar(); };
const veiCriar = () => veiAcao(async () => { VEI.sel = (await api('/carros', { method: 'POST', auth: true, body: { marca: veiVal('vei-marca'), modelo: veiVal('vei-modelo'), nome: veiVal('vei-nome') } })).id; });
function veiExcluirCarro() {
    const id = VEI.sel;
    pedirConfirmacao('Excluir veículo', 'Excluir este veículo e todos os gastos dele?', 'Excluir', () => {
        const i = VEI.carros.findIndex(c => c.id === id), carro = VEI.carros[i], det = VEI.det[id];
        const tirar = () => { VEI.carros = VEI.carros.filter(c => c.id !== id); if (VEI.sel === id) VEI.sel = VEI.carros[0]?.id ?? null; veiDesenhar(); };
        tirar();
        emSegundoPlano(async () => { await api('/carros/' + id, { method: 'DELETE', auth: true }); tirar(); },
            () => { if (!VEI.carros.some(c => c.id === id)) VEI.carros.splice(i, 0, carro); VEI.det[id] = det; VEI.sel = id; veiDesenhar(); });
    });
}
async function veiEnviarFoto(inp) {   // cortador ao vivo (4:3, até 1600 px), envia em HD
    const f = inp.files[0]; inp.value = ''; if (!f) return;
    let r; try { r = await abrirCortador(f, { aspect: 4 / 3, largura: 1600, titulo: 'Ajustar foto do veículo' }); } catch (e) { return veiMsg(e.message); }
    if (!r) return;
    veiAcao(async () => { const fd = new FormData(); fd.append('arquivo', r.blob, 'foto.jpg'); await api(`/carros/${VEI.sel}/foto`, { method: 'POST', auth: true, body: fd }); VEI.t = Date.now(); });
}
function veiAmpliarFoto() {
    const c = VEI.carros.find(x => x.id === VEI.sel); if (!c?.foto_url) return;
    fecharModal();
    const o = Object.assign(document.createElement('div'), { className: 'photo-lightbox-overlay vei-lightbox', id: 'lightbox-ativo', onclick: () => o.remove() });
    o.innerHTML = `<button type="button" class="photo-lightbox-close" aria-label="Fechar">✕</button><img src="${veiFoto(c)}" alt="Foto de ${esc(c.exibicao)}">`;
    document.body.appendChild(o);
}
// muda a lista de gastos ou de IPVA/Seguro de um veículo e redesenha
function veiMudar(id, lista, fn) {
    if (!VEI.det[id]) return;
    VEI.det[id][lista] = fn(VEI.det[id][lista]);
    veiDesenhar();
}
const porData = (a, b) => String(a.data).localeCompare(String(b.data));
function veiLancarGasto() {
    const carro = VEI.sel, valor = parseCurrency(veiVal('vei-g-valor'));
    const gasto = { id: 'tmp-' + ++_tmp, categoria: veiVal('vei-g-cat'), valor, data: veiVal('vei-g-data') || hojeISO(), descricao: veiVal('vei-g-desc'), enviando: true };
    if (!gasto.categoria) return veiMsg('Informe a categoria.');
    if (valor <= 0) return veiMsg('Informe um valor maior que zero.');
    if (!gasto.data.startsWith(anoAtual() + '-')) return veiMsg(`Use uma data de ${anoAtual()}.`);
    VEI.erro = '';
    ['vei-g-cat', 'vei-g-valor', 'vei-g-data', 'vei-g-desc'].forEach(id => { $(id).value = ''; });
    veiMudar(carro, 'gastos', l => [...l, gasto].sort(porData));
    emSegundoPlano(async () => {
        const salvo = await api(`/carros/${carro}/gastos`, { method: 'POST', auth: true, body: { categoria: gasto.categoria, valor: valor.toFixed(2), data: gasto.data, descricao: gasto.descricao } });
        veiMudar(carro, 'gastos', l => [...l.filter(g => g.id !== gasto.id && g.id !== salvo.id), salvo].sort(porData));
    }, () => veiMudar(carro, 'gastos', l => l.filter(g => g.id !== gasto.id)));
}
function veiApagarGasto(id) {
    const carro = VEI.sel, gasto = VEI.det[carro]?.gastos.find(g => g.id === id); if (!gasto) return;
    const tirar = () => veiMudar(carro, 'gastos', l => l.filter(g => g.id !== id));
    tirar();
    emSegundoPlano(async () => { await api(`/carros/${carro}/gastos/${id}`, { method: 'DELETE', auth: true }); tirar(); },
        () => veiMudar(carro, 'gastos', l => [...l.filter(g => g.id !== id), gasto].sort(porData)));
}
const mesmoFixo = (a, b) => a.tipo === b.tipo && Number(a.ano) === Number(b.ano);
function veiSalvarFixo() {
    const carro = VEI.sel, valor = parseCurrency(veiVal('vei-fx-valor'));
    if (valor <= 0) return veiMsg('Informe um valor maior que zero.');
    const fixo = { tipo: veiVal('vei-fx-tipo') === 'IPVA' ? 'Ipva' : 'Seguro', ano: anoAtual(), valor_anual: valor.toFixed(2) };
    const antigo = VEI.det[carro]?.fixos.find(f => mesmoFixo(f, fixo));
    VEI.erro = ''; $('vei-fx-valor').value = '';
    veiMudar(carro, 'fixos', l => [fixo, ...l.filter(f => !mesmoFixo(f, fixo))]);
    emSegundoPlano(() => api(`/carros/${carro}/custos-fixos`, { method: 'PUT', auth: true, body: fixo }),
        () => veiMudar(carro, 'fixos', l => [...(antigo ? [antigo] : []), ...l.filter(f => !mesmoFixo(f, fixo))]));
}
function veiApagarFixo(tipo, ano) {
    const carro = VEI.sel, alvo = { tipo, ano }, fixo = VEI.det[carro]?.fixos.find(f => mesmoFixo(f, alvo)); if (!fixo) return;
    const tirar = () => veiMudar(carro, 'fixos', l => l.filter(f => !mesmoFixo(f, alvo)));
    tirar();
    emSegundoPlano(async () => { await api(`/carros/${carro}/custos-fixos/${encodeURIComponent(tipo)}/${ano}`, { method: 'DELETE', auth: true }); tirar(); },
        () => veiMudar(carro, 'fixos', l => [fixo, ...l.filter(f => !mesmoFixo(f, alvo))]));
}

function renderVeiculo() {
    if (!VEI.pronto) return `<div class="view"><div class="page-header"><h1>Veículos</h1></div>${VEI.erro
        ? `<section class="card"><p class="vei-msg">${esc(VEI.erro)}</p><button class="btn-primary" onclick="veiIniciar();veiDesenhar()">Tentar de novo</button></section>`
        : '<p class="text-muted">Carregando veículos…</p>'}</div>`;
    const c = VEI.carros.find(x => x.id === VEI.sel), det = VEI.det[VEI.sel] || {};
    const gastos = gastosDoAno(det.gastos), fixos = fixosDoAno(det.fixos), m = c ? veiMedia(c) : null;
    const lista = VEI.carros.map(x => `<button class="vei-car${x.id === VEI.sel ? ' on' : ''}" onclick="veiSelecionar(${x.id})">${x.foto_url ? `<img src="${veiFoto(x)}" alt="">` : `<span class="vei-ph">${esc(x.marca.charAt(0))}</span>`}<span><strong>${esc(x.exibicao)}</strong>${x.nome ? `<small>${esc(x.nome)}</small>` : ''}</span></button>`).join('');
    return `
<div class="view" id="veiculo-root" data-carro="${VEI.sel}">
    <div class="page-header"><h1>Veículos</h1></div>
    <div class="vei-grid">
        <div class="vei-side"><section class="card">
            <h3 class="mb-md">Meus veículos</h3><div class="vei-cars">${lista || '<p class="text-muted">Nenhum veículo cadastrado ainda.</p>'}</div>
            <h3 class="mb-md">Adicionar veículo</h3>
            ${campo('Marca', 'vei-marca', 'placeholder="Ex: Fiat"')}${campo('Modelo', 'vei-modelo', 'placeholder="Ex: Argo"')}${campo('Apelido (opcional)', 'vei-nome', 'placeholder="Opcional"')}
            <button class="btn-primary btn-block" onclick="veiCriar()">Adicionar veículo</button><div class="vei-msg" id="vei-msg">${esc(VEI.erro)}</div>
        </section></div>
        <div class="vei-side">${!c ? '<section class="card"><div class="empty-state"><p>Adicione um veículo para registrar gastos e ver a média mensal.</p></div></section>' : `
            <section class="card">
                <div class="vei-head">
                    ${c.foto_url ? `<button type="button" class="vei-foto-grande" onclick="veiAmpliarFoto()" aria-label="Ampliar foto do veículo"><img src="${veiFoto(c)}" alt="Foto de ${esc(c.exibicao)}"></button>` : ''}
                    <div class="vei-head-info"><h3>${esc(c.exibicao)}</h3>${c.nome ? `<small class="text-muted">${esc(c.nome)}</small>` : ''}</div>
                    <div class="vei-acoes"><label class="btn-secondary" for="vei-foto">${c.foto_url ? 'Trocar foto' : 'Adicionar foto'}</label><input type="file" id="vei-foto" accept="image/*" class="visually-hidden-input" onchange="veiEnviarFoto(this)" /><button class="btn-danger" onclick="veiExcluirCarro()">Excluir</button></div>
                </div>
                ${m ? `<div class="vei-media">
                    <div class="fact"><small>Média mensal total</small><strong>${veiMoney(m.total)}</strong></div>
                    <div class="fact"><small>Manutenção (média de ${m.meses} ${m.meses > 1 ? 'meses' : 'mês'})</small><strong>${veiMoney(m.manutencao)}</strong></div>
                    <div class="fact"><small>IPVA / mês</small><strong>${veiMoney(m.ipva)}</strong></div>
                    <div class="fact"><small>Seguro / mês</small><strong>${veiMoney(m.seguro)}</strong></div></div>` : ''}
            </section>
            <section class="card"><h3 class="mb-md">IPVA e Seguro de ${anoAtual()} (valor anual)</h3>
                <div class="form-row"><div class="form-group"><label>Tipo</label><select id="vei-fx-tipo"><option>IPVA</option><option>Seguro</option></select></div>${campo('Valor anual', 'vei-fx-valor', 'placeholder="R$ 0,00" inputmode="numeric" oninput="maskCurrency(this)"')}</div>
                <button class="btn-secondary" onclick="veiSalvarFixo()">Salvar</button>
                ${fixos.map(f => `<div class="vei-row"><div><strong>${esc(f.tipo)}</strong><small>${f.ano}</small></div><span>${veiMoney(f.valor_anual)}</span><button class="vei-link" onclick="veiApagarFixo('${esc(f.tipo)}',${f.ano})">Remover</button></div>`).join('')}
            </section>
            <section class="card"><h3 class="mb-md">Gastos de manutenção de ${anoAtual()}</h3>
                <div class="form-row">${campo('Categoria', 'vei-g-cat', 'placeholder="Ex: Troca de óleo"')}${campo('Valor', 'vei-g-valor', 'placeholder="R$ 0,00" inputmode="numeric" oninput="maskCurrency(this)"')}</div>
                <div class="form-row">${campo('Data', 'vei-g-data', `type="date" min="${anoAtual()}-01-01" max="${anoAtual()}-12-31"`)}${campo('Descrição', 'vei-g-desc', 'placeholder="Opcional"')}</div>
                <button class="btn-primary" onclick="veiLancarGasto()">Lançar gasto</button>
                ${gastos.slice().reverse().map(g => `<div class="vei-row"><div><strong>${esc(g.categoria)}</strong><small>${formatDateBR(g.data)}${g.descricao ? ' · ' + esc(g.descricao) : ''}</small></div><span class="out">− ${veiMoney(g.valor)}</span>${g.enviando ? '<small class="text-muted">Salvando…</small>' : `<button class="vei-link" onclick="veiApagarGasto(${g.id})">Excluir</button>`}</div>`).join('')}
            </section>`}</div>
    </div>
</div>`;
}

iniciar();