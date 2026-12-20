// ============================================================================
//  NEXUS FINANCE — script.js
//  >>> Link da API: troque o texto abaixo, SEM barra no final <<<
// ============================================================================
const API_URL = 'https://nexus-api-mz3t.onrender.com';
const INVITE_LINK = location.origin + location.pathname;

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
const formatCurrency = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const compacto = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const formatDateBR = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const nomeDoMes = (m, a) => MESES[m - 1] + ' ' + a;
const hojeISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const statusPorData = d => (d || hojeISO()) <= hojeISO() ? 'pago' : 'pendente';
const maskCurrency = el => { const d = el.value.replace(/\D/g, ''); el.value = d ? formatCurrency(d / 100) : ''; };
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
    return labels.map((c, i) => `<div class="legend-row"><div class="legend-row-left"><span class="legend-dot" style="background:${colors[i]}"></span><span class="legend-category">${esc(c)}</span></div><div class="legend-row-right"><span class="legend-value">${formatCurrency(values[i])}</span><span class="legend-pct">(${(values[i] / total * 100).toFixed(1)}%)</span></div></div>`).join('');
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
    state.transactions = t.transacoes || [];
    state.metas = m.metas || [];
    state.categorias = { receita: c.receita || [], despesa: c.despesa || [] };
}
async function recarregar(msg) {
    try { await carregarDados(); render(); if (msg) showToast(msg, 'success'); } catch (e) { showToast(e.message, 'error'); }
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

function render(animar = true) {
    const box = $('view-container');
    let v = viewFromHash();
    if (!state.user) v = 'login';
    else if (v === 'login') { if (location.hash !== '#/dashboard') { location.hash = '#/dashboard'; return; } v = 'dashboard'; }
    state.currentView = v;
    document.body.classList.toggle('auth-mode', v === 'login');
    document.querySelectorAll('.nav-item[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === v || (v === 'receitas' || v === 'despesas') && a.dataset.view === 'transacoes'));
    $('sidebar').classList.remove('open');
    const y = scrollY, telas = { login: renderLogin, dashboard: renderDashboard, transacoes: renderTransacoes, receitas: renderTransacoes, despesas: renderTransacoes, planejamento: renderPlanejamento, relatorios: renderRelatorios, veiculo: renderVeiculo, configuracoes: renderConfiguracoes };
    ++_anim;   // cancela animação anterior
    box.innerHTML = (telas[v] || renderDashboard)();
    if (v === 'dashboard') { rosca('chart-despesas', 'legend-despesas', porCategoria('despesa')); rosca('chart-receitas', 'legend-receitas', porCategoria('receita')); }
    if (v === 'relatorios') { rosca('chart-rel-despesas', 'legend-rel-despesas', porCategoria('despesa')); rosca('chart-rel-receitas', 'legend-rel-receitas', porCategoria('receita')); graficoMeses(); }
    if (v === 'veiculo' && !VEI.promessa) veiIniciar();
    if (animar && ['dashboard', 'transacoes', 'receitas', 'despesas'].includes(v)) animarValores();
    scrollTo(0, y);
}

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
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.label}: ${formatCurrency(c.parsed)} (${(c.parsed / total * 100).toFixed(1)}%)` } } } }
    });
}
function graficoMeses() {
    const cv = $('chart-balanco-meses'); if (!cv || typeof Chart === 'undefined') return;
    charts.balanco?.destroy();
    const m = ultimosMeses(6).map(({ mes, ano }) => ({ rot: MESES[mes - 1].slice(0, 3), ...resumo(mes, ano) }));
    charts.balanco = new Chart(cv.getContext('2d'), {
        type: 'bar',
        data: { labels: m.map(x => x.rot), datasets: [{ label: 'Receitas', data: m.map(x => x.receitas), backgroundColor: '#0e7c7b', borderRadius: 6 }, { label: 'Despesas', data: m.map(x => x.despesas), backgroundColor: '#d1495b', borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${formatCurrency(c.parsed.y)}` } } } }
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
const excluirTx = ids => api('/transacoes/deletar', { method: 'DELETE', body: { usuario: state.user, transacao_id: +ids } });
function apagarTransacoes(ids, titulo, texto) {
    pedirConfirmacao(titulo, texto, 'Excluir', async () => {
        try { for (const id of ids) await excluirTx(id); await recarregar(ids.length > 1 ? 'Transações excluídas.' : 'Transação excluída.'); } catch (e) { showToast(e.message, 'error'); }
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
    if (edit) $('tx-valor').value = formatCurrency(tx.valor);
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
        ${campo('Valor da meta', 'me-valor', `inputmode="numeric" value="${formatCurrency(m.meta_total)}" oninput="maskCurrency(this)" required`)}
        ${campo('Em quantos anos?', 'me-anos', `type="number" min="1" max="40" value="${m.anos}" required`)}
        <button type="submit" class="btn-primary btn-block">Salvar</button></form>`);
}
function deleteMeta(i) {
    const titulo = state.metas[i].titulo;
    pedirConfirmacao('Excluir meta', `Excluir a meta "${titulo}"?`, 'Excluir', async () => {
        try { await api('/metas/deletar', { method: 'DELETE', query: { usuario: state.user, titulo } }); await recarregar('Meta excluída.'); } catch (e) { showToast(e.message, 'error'); }
    });
}
async function toggleCofrinho(el) {
    if (el.classList.contains('loading')) return;
    el.classList.add('loading');
    const m = state.metas[+el.dataset.m];
    try { m.parcelas = (await api('/metas/parcela', { method: 'PUT', body: { usuario: state.user, titulo: m.titulo, indice: +el.dataset.index } })).parcelas || []; render(false); }
    catch (e) { el.classList.remove('loading'); showToast(e.message, 'error'); }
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
    pedirConfirmacao(titulo, texto, rotulo, async () => { try { await api(rota, { method: 'DELETE', query: { usuario: state.user } }); await aoFim(); } catch (e) { showToast(e.message, 'error'); } });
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
    'tx-form': async (f, v) => {
        const tipo = v('tx-tipo'); let categoria = v('tx-cat');
        if (categoria === '__nova__') {
            const nome = v('tx-nova').trim(); if (!nome) throw new Error('Digite o nome da nova categoria.');
            categoria = (await api('/categorias/criar', { method: 'POST', body: { usuario: state.user, tipo, nome } })).nome;
        }
        const valor = parseCurrency(v('tx-valor')); if (valor <= 0) throw new Error('Informe um valor maior que zero.');
        const id = f.dataset.id, dados = { usuario: state.user, tipo, categoria, valor, data: v('tx-data'), status: v('tx-status') };
        await api(id ? '/transacoes/atualizar' : '/transacoes/criar', { method: id ? 'PUT' : 'POST', body: id ? { ...dados, transacao_id: +id } : dados });
        fecharModal(); await recarregar(id ? 'Transação atualizada.' : 'Transação adicionada.');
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

// ---------- cabeçalho, instalação (PWA) e menu ••• ----------
let _instalar = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); _instalar = e; });
$('pwa-install-btn')?.addEventListener('click', async () => {
    if (_instalar) { _instalar.prompt(); await _instalar.userChoice; _instalar = null; }
    else showToast('No menu do navegador, escolha "Adicionar à tela inicial" ou "Instalar app".', 'info');
});
if (matchMedia('(display-mode: standalone)').matches) $('pwa-install-btn')?.setAttribute('hidden', '');
$('sidebar-logout')?.addEventListener('click', doLogout);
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
        <div class="auth-logo"><img src="icon-192.png" alt="" class="brand-logo" onerror="this.remove()"> Nexus Finance</div>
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
    <div class="card-head"><h3>${titulo}</h3><button class="btn-ver-mais" onclick="navigate('relatorios')">Ver mais</button></div>
    <div class="cat-body"><div class="chart-wrap"><canvas id="${canvasId}"></canvas></div><div id="${legendId}" class="legend-list"></div></div>
    <div class="cat-total"><span>Total</span><strong>${formatCurrency(total)}</strong></div>
</section>`;

function renderDashboard() {
    const { saldo, receitas, despesas } = resumo(state.mes, state.ano), metas = state.metas;
    const usado = receitas > 0 ? despesas / receitas * 100 : despesas > 0 ? 100 : 0;
    const frase = receitas > 0 ? `Você gastou ${usado.toFixed(0)}% do que recebeu neste mês` : despesas > 0 ? 'Há despesas neste mês e nenhuma receita lançada' : 'Ainda não há movimentações lançadas neste mês';
    const recentes = ordenarData(txDoPeriodo()).slice(0, 5);
    return `
<div class="view dashboard-view">
    <div class="dashboard-header"><div class="user-profile" onclick="navigate('configuracoes')">${renderAvatar()}<span>${esc(state.userFullName || 'Usuário')}</span></div></div>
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
    <div class="bento">${catCard('Despesas por categoria', 'despesa', 'chart-despesas', 'legend-despesas', despesas)}${catCard('Receitas por categoria', 'receita', 'chart-receitas', 'legend-receitas', receitas)}</div>
    <div class="duo">
        <section class="card">
            <div class="card-head"><h3>Últimas transações</h3><button class="btn-ver-mais" onclick="navigate('transacoes')">Ver todas</button></div>
            <div class="card-body">${recentes.length ? recentes.map(t => { const rec = t.tipo === 'receita'; return `<div class="feed-item">${dot(rec)}<div class="feed-info"><strong>${esc(t.categoria)}</strong><small>${formatDateBR(t.data)}${nxPago(t) ? '' : ' — agendada'}</small></div><span class="feed-value ${rec ? 'in' : 'out'}">${rec ? '+' : '−'} ${formatCurrency(t.valor)}</span></div>`; }).join('')
                : `<div class="empty-state"><p>Nenhuma transação neste mês ainda.</p><button class="btn-primary" onclick="openTransactionModal()">Adicionar transação</button></div>`}</div>
        </section>
        <section class="card">
            <div class="card-head"><h3>Metas</h3></div>
            <div class="card-body">${metas.length ? metas.map(m => { const p = progresso(m); return `<div class="plan-row"><div class="plan-row-top"><strong>${esc(m.titulo)}</strong><span>${p.pct.toFixed(0)}%</span></div><div class="progress"><span style="width:${p.pct}%"></span></div><small class="text-muted">${formatCurrency(p.atual)} de ${formatCurrency(m.meta_total)} em ${m.anos} ano${m.anos > 1 ? 's' : ''}</small></div>`; }).join('')
                : `<div class="empty-state"><p>Você ainda não tem metas. Crie a primeira e acompanhe quanto já guardou.</p></div>`}</div>
            <button class="btn-secondary btn-block" onclick="navigate('planejamento')">${metas.length ? 'Ver metas' : 'Criar meta'}</button>
        </section>
    </div>
</div>`;
}

function txRow(t) {
    const rec = t.tipo === 'receita', pago = nxPago(t);
    return `<div class="tx-row"><input type="checkbox" class="row-select" data-id="${t.id}" onchange="updateBulkDeleteButton()" />
        <div class="tx-main">${dot(rec)}<div class="feed-info"><strong>${esc(t.categoria)}</strong><small>${formatDateBR(t.data)}</small></div></div>
        <span class="tx-status badge ${pago ? 'badge-success' : 'badge-warning'}">${statusTexto(t)}</span>
        <strong class="tx-value ${rec ? 'in' : 'out'}">${rec ? '+' : '−'} ${formatCurrency(t.valor)}</strong>
        <div class="tx-actions"><button class="action-dots" onclick="toggleActionMenu(event,'${t.id}')" aria-label="Ações">⋮</button>
            <div id="action-menu-${t.id}" class="action-menu"><button onclick="editTransaction('${t.id}')">Editar</button><button class="danger" onclick="deleteTransaction('${t.id}')">Excluir</button></div></div></div>`;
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
        <div class="fact"><small>Guardado</small><strong class="ok">${formatCurrency(p.atual)}</strong></div>
        <div class="fact"><small>Meta total</small><strong>${formatCurrency(m.meta_total)}</strong></div>
        <div class="fact"><small>Por mês</small><strong>${formatCurrency(p.vp)}</strong></div>
    </div>
    <p class="meta-hint">Toque em um quadradinho para marcar ou desmarcar a parcela como guardada.</p>
    <div class="cofrinho-grid">${Array.from({ length: p.total }, (_, k) => `<div class="cofrinho-cell${p.feitas.includes(k) ? ' completed' : ''}" data-index="${k}" data-m="${i}" onclick="toggleCofrinho(this)">${compacto.format(p.vp)}</div>`).join('')}</div>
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

function renderRelatorios() {
    const { receitas, despesas } = resumo(state.mes, state.ano);
    const meses = ultimosMeses(6).map(({ mes, ano }) => { const x = resumo(mes, ano); return `<div class="balanco-mes-item"><div class="balanco-mes-titulo">${nomeDoMes(mes, ano)}</div><div class="balanco-mes-linha"><span>Receita</span><span>${formatCurrency(x.receitas)}</span></div><div class="balanco-mes-linha"><span>Despesa</span><span>${formatCurrency(x.despesas)}</span></div></div>`; }).join('');
    return `
<div class="view">
    <div class="page-header"><h1>Relatórios</h1>${seletorMes()}</div>
    <div class="strip">
        <div class="strip-item in"><span>Receitas</span><strong>${formatCurrency(receitas)}</strong></div>
        <div class="strip-item out"><span>Despesas</span><strong>${formatCurrency(despesas)}</strong></div>
        <div class="strip-item"><span>Balanço</span><strong>${formatCurrency(receitas - despesas)}</strong></div>
    </div>
    <section class="card" style="margin-bottom:20px"><h3 class="mb-md">Últimos 6 meses</h3>
        <div class="balanco-meses-wrap"><div class="balanco-meses-chart"><canvas id="chart-balanco-meses"></canvas></div><div class="balanco-meses-lista">${meses}</div></div></section>
    <div class="bento">${catCard('Receitas por categoria', 'receita', 'chart-rel-receitas', 'legend-rel-receitas', receitas)}${catCard('Despesas por categoria', 'despesa', 'chart-rel-despesas', 'legend-rel-despesas', despesas)}</div>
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
const veiMoney = formatCurrency;
const veiVal = id => ($(id)?.value || '').trim();
async function veiBuscar() {
    const carros = await api('/carros', { auth: true }), det = {};
    await Promise.all(carros.map(async c => {
        const [gastos, fixos, media] = await Promise.all(['/gastos', '/custos-fixos', '/media'].map(p => api('/carros/' + c.id + p, { auth: true })));
        det[c.id] = { gastos, fixos, media };
    }));
    Object.assign(VEI, { carros, det, pronto: true, erro: '' });
    if (!carros.some(c => c.id === VEI.sel)) VEI.sel = carros[0]?.id ?? null;
}
function veiIniciar() { VEI.pronto = false; VEI.promessa = veiBuscar().catch(e => { VEI.erro = e.message; }).finally(veiDesenhar); }
function veiDesenhar() { if (state.currentView === 'veiculo') $('view-container').innerHTML = renderVeiculo(); }
function veiMsg(t) { VEI.erro = t; if ($('vei-msg')) $('vei-msg').textContent = t; }
async function veiAcao(fn) { try { await fn(); await veiBuscar(); veiDesenhar(); } catch (e) { veiMsg(e.message); } }
const veiSelecionar = id => { VEI.sel = id; VEI.erro = ''; veiDesenhar(); };
const veiCriar = () => veiAcao(async () => { VEI.sel = (await api('/carros', { method: 'POST', auth: true, body: { marca: veiVal('vei-marca'), modelo: veiVal('vei-modelo'), nome: veiVal('vei-nome') } })).id; });
const veiExcluirCarro = () => pedirConfirmacao('Excluir veículo', 'Excluir este veículo e todos os gastos dele?', 'Excluir', () => veiAcao(() => api('/carros/' + VEI.sel, { method: 'DELETE', auth: true })));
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
const veiLancarGasto = () => veiAcao(() => api(`/carros/${VEI.sel}/gastos`, { method: 'POST', auth: true, body: { categoria: veiVal('vei-g-cat'), valor: veiVal('vei-g-valor').replace(/[R$\s]/g, ''), data: veiVal('vei-g-data') || null, descricao: veiVal('vei-g-desc') } }));
const veiApagarGasto = id => veiAcao(() => api(`/carros/${VEI.sel}/gastos/${id}`, { method: 'DELETE', auth: true }));
const veiSalvarFixo = () => veiAcao(() => api(`/carros/${VEI.sel}/custos-fixos`, { method: 'PUT', auth: true, body: { tipo: veiVal('vei-fx-tipo'), valor_anual: veiVal('vei-fx-valor').replace(/[R$\s]/g, '') } }));
const veiApagarFixo = (tipo, ano) => veiAcao(() => api(`/carros/${VEI.sel}/custos-fixos/${encodeURIComponent(tipo)}/${ano}`, { method: 'DELETE', auth: true }));

function renderVeiculo() {
    if (!VEI.pronto) return `<div class="view"><div class="page-header"><h1>Veículos</h1></div>${VEI.erro
        ? `<section class="card"><p class="vei-msg">${esc(VEI.erro)}</p><button class="btn-primary" onclick="veiIniciar();veiDesenhar()">Tentar de novo</button></section>`
        : '<p class="text-muted">Carregando veículos…</p>'}</div>`;
    const c = VEI.carros.find(x => x.id === VEI.sel), { gastos = [], fixos = [], media: m } = VEI.det[VEI.sel] || {};
    const lista = VEI.carros.map(x => `<button class="vei-car${x.id === VEI.sel ? ' on' : ''}" onclick="veiSelecionar(${x.id})">${x.foto_url ? `<img src="${veiFoto(x)}" alt="">` : `<span class="vei-ph">${esc(x.marca.charAt(0))}</span>`}<span><strong>${esc(x.exibicao)}</strong>${x.nome ? `<small>${esc(x.nome)}</small>` : ''}</span></button>`).join('');
    return `
<div class="view" id="veiculo-root">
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
                    <div class="fact"><small>Média mensal total</small><strong>${veiMoney(m.media_mensal_total)}</strong></div>
                    <div class="fact"><small>Manutenção (média de ${m.meses_considerados} mês)</small><strong>${veiMoney(m.manutencao_media_mensal)}</strong></div>
                    <div class="fact"><small>IPVA / mês</small><strong>${veiMoney(m.ipva_mensal)}</strong></div>
                    <div class="fact"><small>Seguro / mês</small><strong>${veiMoney(m.seguro_mensal)}</strong></div></div>` : ''}
            </section>
            <section class="card"><h3 class="mb-md">IPVA e Seguro (valor anual)</h3>
                <div class="form-row"><div class="form-group"><label>Tipo</label><select id="vei-fx-tipo"><option>IPVA</option><option>Seguro</option></select></div>${campo('Valor anual', 'vei-fx-valor', 'placeholder="R$ 0,00" inputmode="numeric" oninput="maskCurrency(this)"')}</div>
                <button class="btn-secondary" onclick="veiSalvarFixo()">Salvar</button>
                ${fixos.map(f => `<div class="vei-row"><div><strong>${esc(f.tipo)}</strong><small>${f.ano}</small></div><span>${veiMoney(f.valor_anual)}</span><button class="vei-link" onclick="veiApagarFixo('${esc(f.tipo)}',${f.ano})">Remover</button></div>`).join('')}
            </section>
            <section class="card"><h3 class="mb-md">Gastos de manutenção</h3>
                <div class="form-row">${campo('Categoria', 'vei-g-cat', 'placeholder="Ex: Troca de óleo"')}${campo('Valor', 'vei-g-valor', 'placeholder="R$ 0,00" inputmode="numeric" oninput="maskCurrency(this)"')}</div>
                <div class="form-row">${campo('Data', 'vei-g-data', 'type="date"')}${campo('Descrição', 'vei-g-desc', 'placeholder="Opcional"')}</div>
                <button class="btn-primary" onclick="veiLancarGasto()">Lançar gasto</button>
                ${gastos.slice().reverse().map(g => `<div class="vei-row"><div><strong>${esc(g.categoria)}</strong><small>${formatDateBR(g.data)}${g.descricao ? ' · ' + esc(g.descricao) : ''}</small></div><span class="out">− ${veiMoney(g.valor)}</span><button class="vei-link" onclick="veiApagarGasto(${g.id})">Excluir</button></div>`).join('') || '<p class="text-muted" style="margin-top:12px">Nenhum gasto lançado.</p>'}
            </section>`}</div>
    </div>
</div>`;
}

iniciar();
