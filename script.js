// ============================================================================
//  NEXUS FINANCE — script.js (arquivo único)
// ============================================================================
//  >>> ONDE COLOCAR O LINK DA SUA API <<<
//  Troque o texto entre aspas pelo endereço da API, SEM barra no final.
//  Exemplo:  const API_URL = 'https://minha-api.onrender.com';
// ============================================================================
const API_URL = 'https://nexus-api-mz3t.onrender.com';        // API principal: login, transações, metas, categorias
const INVITE_LINK = location.origin + location.pathname;   // link mostrado em "Convide seus amigos"
// ============================================================================

// Paleta dos gráficos: 24 cores escolhidas para ficarem o mais diferentes possível entre si
// (a ordem também importa: cores vizinhas na lista são bem distantes uma da outra).
const PALETA_GRAFICOS = [
    '#0e7c7b', '#7f0df2', '#f20d0d', '#20df20', '#dc74b3', '#cba50b',
    '#0d7ff2', '#7e4f30', '#99cf81', '#f434e1', '#f20d69', '#34baf4',
    '#f6795a', '#8b46b9', '#cfb081', '#169823', '#a5cb0b', '#0d52f2',
    '#3b619b', '#54d4c7', '#767e30', '#f27f0d', '#b9465d', '#238b57'
];
const charts = {};
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SESSION_KEY = 'nexus_sessao';
const THEME_KEY = 'nexus_tema';

const _hoje = new Date();
const state = {
    user: null, token: '', userName: '', userFullName: '', userFoto: '',
    theme: 'light', currentView: 'dashboard',
    transactions: [], metas: [], categorias: { receita: [], despesa: [] },
    mes: _hoje.getMonth() + 1, ano: _hoje.getFullYear(),
    get prevStats() { return calcularResumoPeriodo(this.mes, this.ano); }
};

// ---------- API ----------
function apiBase() { return String(API_URL).replace(/\/$/, ''); }
function textoErro(d, status) {
    if (d && typeof d.detail === 'string') return d.detail;
    if (d && Array.isArray(d.detail) && d.detail[0]) return d.detail[0].msg || 'Dados inválidos.';
    return 'Erro ' + status + ' ao falar com o servidor.';
}
async function api(path, { method = 'GET', body, query } = {}) {
    if (!API_URL || API_URL.startsWith('COLE_AQUI')) throw new Error('Configure o link da API no topo do script.js.');
    const url = apiBase() + path + (query ? '?' + new URLSearchParams(query) : '');
    let r;
    try {
        r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw new Error('Não consegui falar com o servidor. Verifique a internet ou tente de novo em instantes.'); }
    let d = null; try { d = await r.json(); } catch (e) { }
    if (!r.ok) {
        const msg = textoErro(d, r.status);
        // Login guardado no navegador que o servidor não conhece mais: sai sozinho e volta para a tela de entrar
        if (state.user && (r.status === 401 || /Usu[aá]rio n[aã]o encontrado/i.test(msg))) {
            doLogout();
            throw new Error('Sua sessão expirou. Entre novamente.');
        }
        throw new Error(msg);
    }
    return d;
}

// ---------- utilidades ----------
function showToast(msg, tipo) {
    let c = document.querySelector('.toast-container');
    if (!c) { c = document.createElement('div'); c.className = 'toast-container'; document.body.appendChild(c); }
    const t = document.createElement('div');
    t.className = 'toast toast-' + (tipo || 'info');
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 3500);
}
const formatCurrency = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const _compact = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const formatCompactCurrency = v => _compact.format(Number(v || 0));
const formatDateBR = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const nomeDoMes = (m, a) => MESES[m - 1] + ' ' + a;
function hojeISO() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function computeStatusFromDate(dataStr) { return (dataStr || hojeISO()) <= hojeISO() ? 'pago' : 'pendente'; }
function maskCurrency(el) { const d = el.value.replace(/\D/g, ''); el.value = d ? formatCurrency(parseInt(d, 10) / 100) : ''; }
function parseCurrency(s) { const d = String(s || '').replace(/\D/g, ''); return d ? parseInt(d, 10) / 100 : 0; }
// Cada categoria recebe uma cor diferente das outras do mesmo gráfico.
function corDaPosicao(i) {
    if (i < PALETA_GRAFICOS.length) return PALETA_GRAFICOS[i];
    // Mais de 24 categorias: gera cores extras bem espaçadas (ângulo áureo)
    const h = ((i - PALETA_GRAFICOS.length) * 137.508 + 20) % 360;
    return `hsl(${h.toFixed(0)}, 70%, ${i % 2 ? 42 : 58}%)`;
}
// Ordena da maior para a menor categoria e já entrega as cores na mesma ordem.
function ordenarTotais(totals) {
    const itens = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    return { labels: itens.map(x => x[0]), values: itens.map(x => x[1]), colors: itens.map((_, i) => corDaPosicao(i)) };
}
function renderCategoriaLegendFromTotals(t) {
    const o = ordenarTotais(t);
    return renderCategoriaLegend(o.labels, o.values, o.colors);
}

// ---------- período (mês) ----------
function transacoesDoPeriodoSelecionado() {
    const pref = state.ano + '-' + String(state.mes).padStart(2, '0');
    return state.transactions.filter(t => String(t.data || '').startsWith(pref));
}
function resumoDoPeriodoSelecionado() { return calcularResumoPeriodo(state.mes, state.ano); }
function ultimosNMeses(n) {
    const out = []; let m = state.mes, a = state.ano;
    for (let i = 0; i < n; i++) { out.unshift({ mes: m, ano: a }); m--; if (m < 1) { m = 12; a--; } }
    return out;
}
function renderSeletorMes() {
    const opts = []; const base = new Date(_hoje.getFullYear(), _hoje.getMonth(), 1);
    for (let i = -24; i <= 6; i++) {
        const d = new Date(base.getFullYear(), base.getMonth() + i, 1);
        const m = d.getMonth() + 1, a = d.getFullYear();
        const sel = (m === state.mes && a === state.ano) ? ' selected' : '';
        opts.push(`<option value="${a}-${m}"${sel}>${nomeDoMes(m, a)}</option>`);
    }
    return `<div class="mes-seletor"><select class="mes-seletor-select" onchange="mudarMes(this.value)">${opts.reverse().join('')}</select></div>`;
}
function mudarMes(v) { const [a, m] = v.split('-').map(Number); state.ano = a; state.mes = m; render(); }

function renderAvatar() {
    const ini = state.userFullName ? state.userFullName.charAt(0).toUpperCase() : 'U';
    return `<div class="avatar">${state.userFoto ? `<img src="${state.userFoto}" alt="">` : ini}</div>`;
}

// ---------- modal ----------
function abrirModal(titulo, html) {
    fecharModal();
    const o = document.createElement('div');
    o.className = 'modal-overlay'; o.id = 'modal-ativo';
    o.innerHTML = `<div class="modal"><div class="modal-header"><h2>${nxEsc(titulo)}</h2><button type="button" class="modal-close" onclick="fecharModal()" aria-label="Fechar">✕</button></div>${html}</div>`;
    o.addEventListener('mousedown', e => { if (e.target === o) fecharModal(); });
    document.body.appendChild(o);
}
function fecharModal() { document.getElementById('modal-ativo')?.remove(); document.getElementById('lightbox-ativo')?.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharModal(); });
function pedirConfirmacao(titulo, texto, rotulo, aoConfirmar) {
    abrirModal(titulo, `<p style="margin-bottom:20px;color:var(--text-secondary)">${nxEsc(texto)}</p>
        <div class="row-wrap-sm" style="display:flex;gap:8px;justify-content:flex-end">
            <button class="btn-secondary" type="button" onclick="fecharModal()">Cancelar</button>
            <button class="btn-danger" type="button" id="btn-confirmar">${nxEsc(rotulo)}</button>
        </div>`);
    document.getElementById('btn-confirmar').onclick = async function () { this.disabled = true; fecharModal(); await aoConfirmar(); };
}

// ---------- carregar dados ----------
async function carregarDados() {
    const u = state.user;
    const [t, m, c] = await Promise.all([
        api('/transacoes/listar', { query: { usuario: u } }),
        api('/metas/listar', { query: { usuario: u } }),
        api('/categorias', { query: { usuario: u } })
    ]);
    state.transactions = t.transacoes || [];
    state.metas = m.metas || [];
    state.categorias = { receita: c.receita || [], despesa: c.despesa || [] };
}
async function recarregar(msg) {
    try { await carregarDados(); render(); if (msg) showToast(msg, 'success'); }
    catch (e) { showToast(e.message, 'error'); }
}

// ---------- sessão ----------
// "usuario" é o nome de usuário (usado nas consultas); "token" é a chave de acesso devolvida no login
// (usada nas rotas de veículos). São duas coisas diferentes: nunca misturar.
function aplicarSessao(s) {
    state.user = s.usuario; state.token = s.token || ''; state.userFullName = s.nome || s.usuario;
    state.userName = (state.userFullName || '').split(' ')[0]; state.userFoto = s.foto || '';
}
function salvarSessao() {
    const base = { usuario: state.user, nome: state.userFullName, token: state.token };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ ...base, foto: state.userFoto })); }
    catch (e) {
        // foto em HD pode estourar o limite do armazenamento local: guarda a sessão sem ela
        try { localStorage.setItem(SESSION_KEY, JSON.stringify(base)); } catch (e2) { }
    }
}
function doLogout() {
    localStorage.removeItem(SESSION_KEY);
    Object.assign(state, { user: null, token: '', userName: '', userFullName: '', userFoto: '', transactions: [], metas: [] });
    VEI.carros = []; VEI.sel = null;
    location.hash = '#/login'; render();
}

// ---------- tema ----------
function setTheme(t) {
    state.theme = t; localStorage.setItem(THEME_KEY, t);
    document.documentElement.setAttribute('data-theme', t);
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === 'dark' ? '#041112' : '#082f33';
    if (state.user) render();
}

// ---------- navegação ----------
function viewFromHash() { return (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'dashboard'; }
function navigate(v) { if (location.hash === '#/' + v) render(); else location.hash = '#/' + v; }
window.addEventListener('hashchange', render);

let _viewAnterior = null;
function render() {
    let v = viewFromHash();
    const box = document.getElementById('view-container');
    if (!box) return;
    if (!state.user) { v = 'login'; } else if (v === 'login') { v = 'dashboard'; if (location.hash !== '#/dashboard') { location.hash = '#/dashboard'; return; } }
    state.currentView = v;
    document.body.classList.toggle('auth-mode', v === 'login');
    document.querySelectorAll('.nav-item[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === v || (v === 'receitas' || v === 'despesas') && a.dataset.view === 'transacoes'));
    document.getElementById('sidebar')?.classList.remove('open');
    const y = window.scrollY;

    const mapa = {
        login: renderLogin, dashboard: renderDashboard, transacoes: renderTransacoes, receitas: renderTransacoes,
        despesas: renderTransacoes, planejamento: renderPlanejamento, relatorios: renderRelatorios,
        veiculo: renderVeiculo, configuracoes: renderConfiguracoes
    };
    box.innerHTML = (mapa[v] || renderDashboard)();

    if (v === 'dashboard') {
        renderDoughnutChart('chart-despesas', 'legend-despesas', groupByCategoria('despesa'), 'd', charts);
        renderDoughnutChart('chart-receitas', 'legend-receitas', groupByCategoria('receita'), 'r', charts);
    }
    if (v === 'relatorios') {
        renderDoughnutChart('chart-rel-despesas', 'legend-rel-despesas', groupByCategoria('despesa'), 'rd', charts);
        renderDoughnutChart('chart-rel-receitas', 'legend-rel-receitas', groupByCategoria('receita'), 'rr', charts);
        desenharBalancoMeses();
    }
    if (v === 'veiculo' && _viewAnterior !== 'veiculo') veiCarregar();
    _viewAnterior = v;
    window.scrollTo(0, y);
}
function desenharBalancoMeses() {
    const cv = document.getElementById('chart-balanco-meses');
    if (!cv || typeof Chart === 'undefined') return;
    if (charts.balanco) charts.balanco.destroy();
    const meses = ultimosNMeses(6).map(({ mes, ano }) => ({ rot: MESES[mes - 1].slice(0, 3), ...calcularResumoPeriodo(mes, ano) }));
    charts.balanco = new Chart(cv.getContext('2d'), {
        type: 'bar',
        data: { labels: meses.map(x => x.rot), datasets: [
            { label: 'Receitas', data: meses.map(x => x.receitas), backgroundColor: '#0e7c7b', borderRadius: 6 },
            { label: 'Despesas', data: meses.map(x => x.despesas), backgroundColor: '#d1495b', borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${formatCurrency(c.parsed.y)}` } } } }
    });
}

// ---------- transações ----------
function toggleActionMenu(e, id) {
    e.stopPropagation();
    const m = document.getElementById('action-menu-' + id); if (!m) return;
    const r = e.currentTarget.getBoundingClientRect();
    document.querySelectorAll('.action-menu').forEach(x => { if (x !== m) x.style.display = 'none'; });
    const abrir = m.style.display === 'none';
    m.style.display = abrir ? 'block' : 'none';
    m.style.top = Math.min(r.bottom + 4, window.innerHeight - 110) + 'px';
    m.style.left = Math.max(8, r.right - 150) + 'px';
}
document.addEventListener('click', () => document.querySelectorAll('.action-menu').forEach(x => x.style.display = 'none'));
window.addEventListener('scroll', () => document.querySelectorAll('.action-menu').forEach(x => x.style.display = 'none'), { passive: true });

function updateBulkDeleteButton() {
    const n = document.querySelectorAll('.row-select:checked').length;
    const b = document.getElementById('bulk-delete-btn');
    if (b) { b.classList.toggle('show', n > 0); b.textContent = n > 1 ? `Deletar selecionados (${n})` : 'Deletar selecionado'; }
    const all = document.getElementById('select-all'), tot = document.querySelectorAll('.row-select').length;
    if (all) all.checked = n > 0 && n === tot;
}
function toggleAllCheckboxes() {
    const on = document.getElementById('select-all').checked;
    document.querySelectorAll('.row-select').forEach(c => c.checked = on);
    updateBulkDeleteButton();
}
function bulkDelete() {
    const ids = [...document.querySelectorAll('.row-select:checked')].map(c => c.dataset.id);
    if (!ids.length) return;
    pedirConfirmacao('Excluir transações', `Excluir ${ids.length} transaç${ids.length > 1 ? 'ões' : 'ão'}? Essa ação não pode ser desfeita.`, 'Excluir', async () => {
        try { for (const id of ids) await api('/transacoes/deletar', { method: 'DELETE', body: { usuario: state.user, transacao_id: Number(id) } }); await recarregar('Transações excluídas.'); }
        catch (e) { showToast(e.message, 'error'); }
    });
}
function deleteTransaction(id) {
    pedirConfirmacao('Excluir transação', 'Tem certeza? Essa ação não pode ser desfeita.', 'Excluir', async () => {
        try { await api('/transacoes/deletar', { method: 'DELETE', body: { usuario: state.user, transacao_id: Number(id) } }); await recarregar('Transação excluída.'); }
        catch (e) { showToast(e.message, 'error'); }
    });
}
function editTransaction(id) { const t = state.transactions.find(x => String(x.id) === String(id)); if (t) openTransactionModal(t); }

function openTransactionModal(tx) {
    const edit = !!(tx && tx.id);
    abrirModal(edit ? 'Editar transação' : 'Nova transação', `
        <form id="tx-form" data-id="${edit ? tx.id : ''}">
            <div class="form-group"><label>Tipo</label>
                <select id="tx-tipo" onchange="txTipoMudou()"><option value="receita">Receita</option><option value="despesa">Despesa</option></select></div>
            <div class="form-group"><label>Categoria</label><select id="tx-cat" onchange="txCatMudou()"></select></div>
            <div class="form-group" id="tx-nova-wrap" style="display:none"><label>Nome da nova categoria</label><input id="tx-nova" maxlength="30" placeholder="Ex: Academia" /></div>
            <div class="form-group"><label>Valor</label><input id="tx-valor" inputmode="numeric" placeholder="R$ 0,00" oninput="maskCurrency(this)" required /></div>
            <div class="form-group"><label>Data</label><input type="date" id="tx-data" required onchange="txDataMudou()" /></div>
            <div class="form-group"><label>Situação</label><select id="tx-status"></select></div>
            <button type="submit" class="btn-primary" style="width:100%">${edit ? 'Salvar alterações' : 'Adicionar'}</button>
        </form>`);
    document.getElementById('tx-tipo').value = edit ? tx.tipo : (state.currentView === 'receitas' ? 'receita' : 'despesa');
    document.getElementById('tx-data').value = edit ? String(tx.data).slice(0, 10) : hojeISO();
    if (edit) document.getElementById('tx-valor').value = formatCurrency(tx.valor);
    txTipoMudou(edit ? tx.categoria : null, edit ? tx.status : null);
}
function txTipoMudou(catSel, statusSel) {
    const tipo = document.getElementById('tx-tipo').value;
    const lista = state.categorias[tipo] || [];
    const cats = (catSel && !lista.includes(catSel)) ? [...lista, catSel] : lista;
    document.getElementById('tx-cat').innerHTML = cats.map(c => `<option>${nxEsc(c)}</option>`).join('') + '<option value="__nova__">+ Nova categoria…</option>';
    if (catSel) document.getElementById('tx-cat').value = catSel;
    const ok = tipo === 'receita' ? 'Recebido' : 'Pago', nao = tipo === 'receita' ? 'Não recebido' : 'Não pago';
    document.getElementById('tx-status').innerHTML = `<option value="pago">${ok}</option><option value="pendente">${nao}</option>`;
    document.getElementById('tx-status').value = statusSel || computeStatusFromDate(document.getElementById('tx-data').value);
    txCatMudou();
}
function txCatMudou() { document.getElementById('tx-nova-wrap').style.display = document.getElementById('tx-cat').value === '__nova__' ? '' : 'none'; }
function txDataMudou() { document.getElementById('tx-status').value = computeStatusFromDate(document.getElementById('tx-data').value); }

async function salvarTransacao(form) {
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    try {
        const tipo = form.querySelector('#tx-tipo').value;
        let categoria = form.querySelector('#tx-cat').value;
        if (categoria === '__nova__') {
            const nome = form.querySelector('#tx-nova').value.trim();
            if (!nome) throw new Error('Digite o nome da nova categoria.');
            const r = await api('/categorias/criar', { method: 'POST', body: { usuario: state.user, tipo, nome } });
            categoria = r.nome;
        }
        const valor = parseCurrency(form.querySelector('#tx-valor').value);
        if (valor <= 0) throw new Error('Informe um valor maior que zero.');
        const dados = { usuario: state.user, tipo, categoria, valor, data: form.querySelector('#tx-data').value, status: form.querySelector('#tx-status').value };
        const id = form.dataset.id;
        if (id) await api('/transacoes/atualizar', { method: 'PUT', body: { ...dados, transacao_id: Number(id) } });
        else await api('/transacoes/criar', { method: 'POST', body: dados });
        fecharModal(); await recarregar(id ? 'Transação atualizada.' : 'Transação adicionada.');
    } catch (e) { showToast(e.message, 'error'); btn.disabled = false; }
}

// ---------- metas ----------
async function criarMeta(form) {
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    try {
        await api('/metas/criar', { method: 'POST', body: { usuario: state.user, titulo: form.querySelector('#meta-titulo').value.trim(), meta_total: parseCurrency(form.querySelector('#meta-valor').value), anos: parseInt(form.querySelector('#meta-anos').value, 10) } });
        await recarregar('Meta criada.');
    } catch (e) { showToast(e.message, 'error'); btn.disabled = false; }
}
function editMeta(titulo) {
    const m = state.metas.find(x => x.titulo === titulo); if (!m) return;
    abrirModal('Editar meta', `
        <form id="meta-edit-form" data-antigo="${nxEsc(m.titulo)}">
            <p class="text-muted" style="margin-bottom:14px">Ao editar, as parcelas já marcadas como guardadas são zeradas.</p>
            <div class="form-group"><label>Título</label><input id="me-titulo" value="${nxEsc(m.titulo)}" required /></div>
            <div class="form-group"><label>Valor da meta</label><input id="me-valor" inputmode="numeric" value="${formatCurrency(m.meta_total)}" oninput="maskCurrency(this)" required /></div>
            <div class="form-group"><label>Em quantos anos?</label><input type="number" id="me-anos" min="1" max="40" value="${m.anos}" required /></div>
            <button type="submit" class="btn-primary" style="width:100%">Salvar</button>
        </form>`);
}
async function salvarMetaEditada(form) {
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    try {
        await api('/metas/atualizar', { method: 'PUT', body: { usuario: state.user, titulo_antigo: form.dataset.antigo, titulo_novo: form.querySelector('#me-titulo').value.trim(), meta_total: parseCurrency(form.querySelector('#me-valor').value), anos: parseInt(form.querySelector('#me-anos').value, 10) } });
        fecharModal(); await recarregar('Meta atualizada.');
    } catch (e) { showToast(e.message, 'error'); btn.disabled = false; }
}
function deleteMeta(titulo) {
    pedirConfirmacao('Excluir meta', `Excluir a meta "${titulo}"?`, 'Excluir', async () => {
        try { await api('/metas/deletar', { method: 'DELETE', query: { usuario: state.user, titulo } }); await recarregar('Meta excluída.'); }
        catch (e) { showToast(e.message, 'error'); }
    });
}
async function toggleCofrinho(el) {
    if (el.classList.contains('loading')) return;
    el.classList.add('loading');
    try {
        const r = await api('/metas/parcela', { method: 'PUT', body: { usuario: state.user, titulo: el.dataset.titulo, indice: Number(el.dataset.index) } });
        const m = state.metas.find(x => x.titulo === el.dataset.titulo); if (m) m.parcelas = r.parcelas || [];
        render();
    } catch (e) { el.classList.remove('loading'); showToast(e.message, 'error'); }
}

// ============================================================================
//  CORTADOR DE FOTO (ajuste ao vivo ao enviar imagem — perfil e veículo)
//  Uso:  const r = await abrirCortador(arquivo, { aspect: 1, largura: 1024, circular: true });
//        r === null  -> a pessoa cancelou
//        r.dataUrl   -> JPEG em base64 (alta qualidade)      r.blob -> o mesmo como arquivo
// ============================================================================
function abrirCortador(file, opts) {
    opts = Object.assign({
        aspect: 1,            // largura / altura do recorte (1 = quadrado, 4/3 = foto de veículo)
        largura: 1024,        // largura máxima da imagem final, em pixels
        qualidade: 0.92,      // qualidade do JPEG
        circular: false,      // true = mostra a máscara redonda (foto de perfil)
        titulo: 'Ajustar foto'
    }, opts || {});

    return new Promise(function (resolve) {
        if (!file || !/^image\//.test(file.type)) { resolve(null); return; }
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onerror = function () { URL.revokeObjectURL(url); showToast('Arquivo de imagem inválido.', 'error'); resolve(null); };
        img.onload = montar;
        img.src = url;

        function montar() {
            const iw = img.naturalWidth, ih = img.naturalHeight;
            let W = Math.min(360, window.innerWidth - 72);
            let H = Math.round(W / opts.aspect);
            const maxH = Math.round(window.innerHeight * 0.55);
            if (H > maxH) { H = maxH; W = Math.round(H * opts.aspect); }

            const min = Math.max(W / iw, H / ih);   // escala mínima: a imagem sempre cobre o quadro
            let zoom = 1, s = min, x = (W - iw * s) / 2, y = (H - ih * s) / 2;

            const ov = document.createElement('div');
            ov.className = 'crop-overlay';
            ov.innerHTML =
                '<div class="crop-box" role="dialog" aria-modal="true">' +
                '<h3></h3>' +
                '<div class="crop-stage' + (opts.circular ? ' circular' : '') + '" style="width:' + W + 'px;height:' + H + 'px"></div>' +
                '<div class="crop-controls"><span>−</span><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"><span>+</span></div>' +
                '<p class="crop-hint">Arraste para mover e use o controle para dar zoom</p>' +
                '<div class="crop-actions"><button type="button" class="btn-secondary" data-a="cancel">Cancelar</button>' +
                '<button type="button" class="btn-primary" data-a="ok">Usar foto</button></div></div>';
            ov.querySelector('h3').textContent = opts.titulo;
            const stage = ov.querySelector('.crop-stage');
            const slider = ov.querySelector('input[type=range]');
            img.draggable = false;
            stage.appendChild(img);
            document.body.appendChild(ov);

            function clamp() {
                x = Math.min(0, Math.max(W - iw * s, x));
                y = Math.min(0, Math.max(H - ih * s, y));
            }
            function desenhar() {
                clamp();
                img.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
            }
            function aplicarZoom(z, cx, cy) {
                z = Math.min(4, Math.max(1, z));
                const ns = min * z;
                const px = (cx - x) / s, py = (cy - y) / s;   // ponto da imagem sob o foco do zoom
                s = ns; zoom = z;
                x = cx - px * s; y = cy - py * s;
                slider.value = z;
                desenhar();
            }
            desenhar();

            slider.addEventListener('input', function () { aplicarZoom(parseFloat(slider.value), W / 2, H / 2); });
            stage.addEventListener('wheel', function (e) {
                e.preventDefault();
                const r = stage.getBoundingClientRect();
                aplicarZoom(zoom * (e.deltaY < 0 ? 1.08 : 0.92), e.clientX - r.left, e.clientY - r.top);
            }, { passive: false });

            // arrastar (1 dedo) e pinça (2 dedos)
            const ptrs = new Map(); let ultDist = 0;
            stage.addEventListener('pointerdown', function (e) {
                stage.setPointerCapture(e.pointerId);
                ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
                ultDist = 0;
            });
            stage.addEventListener('pointermove', function (e) {
                const p = ptrs.get(e.pointerId);
                if (!p) return;
                if (ptrs.size === 1) {
                    x += e.clientX - p.x; y += e.clientY - p.y;
                    p.x = e.clientX; p.y = e.clientY;
                    desenhar();
                } else if (ptrs.size === 2) {
                    p.x = e.clientX; p.y = e.clientY;
                    const a = Array.from(ptrs.values());
                    const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
                    if (ultDist) {
                        const r = stage.getBoundingClientRect();
                        aplicarZoom(zoom * (d / ultDist), (a[0].x + a[1].x) / 2 - r.left, (a[0].y + a[1].y) / 2 - r.top);
                    }
                    ultDist = d;
                }
            });
            function soltar(e) { ptrs.delete(e.pointerId); ultDist = 0; }
            stage.addEventListener('pointerup', soltar);
            stage.addEventListener('pointercancel', soltar);

            function fechar(res) {
                document.removeEventListener('keydown', tecla);
                ov.remove();
                URL.revokeObjectURL(url);
                resolve(res);
            }
            function tecla(e) { if (e.key === 'Escape') fechar(null); }
            document.addEventListener('keydown', tecla);

            ov.addEventListener('click', function (e) {
                if (e.target === ov || e.target.dataset.a === 'cancel') fechar(null);
                else if (e.target.dataset.a === 'ok') exportar();
            });

            function exportar() {
                // o recorte sai direto da imagem ORIGINAL (nunca da versão reduzida da tela) = HD
                const sx = -x / s, sy = -y / s, sw = W / s, sh = H / s;
                const cw = Math.min(opts.largura, Math.round(sw));   // não estica além do que a foto realmente tem
                const ch = Math.round(cw / opts.aspect);
                const c = document.createElement('canvas');
                c.width = cw; c.height = ch;
                const g = c.getContext('2d');
                g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);   // PNG transparente vira fundo branco
                g.imageSmoothingEnabled = true;
                g.imageSmoothingQuality = 'high';
                g.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
                const dataUrl = c.toDataURL('image/jpeg', opts.qualidade);
                c.toBlob(function (blob) { fechar({ dataUrl: dataUrl, blob: blob, largura: cw, altura: ch }); }, 'image/jpeg', opts.qualidade);
            }
        }
    });
}

// ---------- conta / perfil ----------
function toggleAcoesConta() {
    document.getElementById('acoes-conta-body')?.classList.toggle('open');
    document.getElementById('acoes-conta-chevron')?.classList.toggle('open');
}
function copiarLinkConvite() {
    navigator.clipboard?.writeText(INVITE_LINK).then(() => showToast('Link copiado.', 'success'), () => showToast('Não foi possível copiar.', 'error'));
}
function openPhotoLightbox() {
    if (!state.userFoto) return;
    const o = document.createElement('div'); o.className = 'photo-lightbox-overlay'; o.id = 'lightbox-ativo';
    o.innerHTML = `<button class="photo-lightbox-close" aria-label="Fechar">✕</button><img src="${state.userFoto}" alt="Foto de perfil">`;
    o.onclick = () => o.remove(); document.body.appendChild(o);
}
async function salvarFoto(foto) {
    await api('/atualizar_foto', { method: 'PUT', body: { usuario: state.user, foto } });
    state.userFoto = foto; salvarSessao(); render();
}
async function removeProfilePhoto() { try { await salvarFoto(''); showToast('Foto removida.', 'success'); } catch (e) { showToast(e.message, 'error'); } }
function updateProfile() {
    const partes = (state.userFullName || '').split(' ');
    abrirModal('Editar nome', `
        <form id="perfil-form">
            <div class="form-group"><label>Nome</label><input id="pf-nome" value="${nxEsc(partes[0] || '')}" required /></div>
            <div class="form-group"><label>Sobrenome</label><input id="pf-sobrenome" value="${nxEsc(partes.slice(1).join(' '))}" required /></div>
            <button type="submit" class="btn-primary" style="width:100%">Salvar</button>
        </form>`);
}
function abrirAlterarSenha() {
    abrirModal('Alterar senha', `
        <form id="senha-form">
            <div class="form-group"><label>Senha atual</label><input type="password" id="sn-antiga" autocomplete="current-password" required /></div>
            <div class="form-group"><label>Nova senha</label><input type="password" id="sn-nova" autocomplete="new-password" required /></div>
            <div class="form-group"><label>Confirmar nova senha</label><input type="password" id="sn-conf" autocomplete="new-password" required /></div>
            <button type="submit" class="btn-primary" style="width:100%">Atualizar senha</button>
        </form>`);
}
function resetAccount() {
    pedirConfirmacao('Resetar conta', 'Isso apaga todas as suas transações e metas. Essa ação não pode ser desfeita.', 'Resetar', async () => {
        try { await api('/reiniciar_conta', { method: 'DELETE', query: { usuario: state.user } }); await recarregar('Conta resetada.'); }
        catch (e) { showToast(e.message, 'error'); }
    });
}
function deleteAccount() {
    pedirConfirmacao('Excluir conta', 'Sua conta e todos os seus dados serão apagados para sempre.', 'Excluir conta', async () => {
        try { await api('/deletar_usuario', { method: 'DELETE', query: { usuario: state.user } }); doLogout(); showToast('Conta excluída.', 'success'); }
        catch (e) { showToast(e.message, 'error'); }
    });
}

// ---------- formulários (delegados: funcionam mesmo depois de redesenhar a tela) ----------
async function entrar(usuario, senha, btn) {
    if (btn) btn.disabled = true;
    try {
        const r = await api('/login', { method: 'POST', body: { usuario, senha } });
        // r.access_token é a chave de acesso (token), NÃO o nome de usuário.
        aplicarSessao({ usuario: String(usuario).trim().toLowerCase(), token: r.access_token, nome: r.nome, foto: r.foto }); salvarSessao();
        await carregarDados();
        location.hash = '#/dashboard'; render();
    } catch (e) { showToast(e.message, 'error'); if (btn) btn.disabled = false; }
}
document.addEventListener('submit', async e => {
    const f = e.target; const btn = f.querySelector('button[type=submit]');
    const v = id => f.querySelector('#' + id)?.value ?? '';
    if (f.id === 'login-form') { e.preventDefault(); entrar(v('login-user').trim(), v('login-pass'), btn); }
    else if (f.id === 'register-form') {
        e.preventDefault(); btn.disabled = true;
        try {
            await api('/criar_conta', { method: 'POST', body: { nome: v('reg-nome'), sobrenome: v('reg-sobrenome'), usuario: v('reg-user'), senha: v('reg-pass') } });
            showToast('Conta criada!', 'success'); entrar(v('reg-user').trim().toLowerCase(), v('reg-pass'), btn);
        } catch (er) { showToast(er.message, 'error'); btn.disabled = false; }
    }
    else if (f.id === 'forgot-form') {
        e.preventDefault();
        if (v('forgot-pass') !== v('forgot-pass-confirm')) return showToast('As senhas não conferem.', 'error');
        btn.disabled = true;
        try {
            await api('/recuperar_senha', { method: 'PUT', body: { usuario: v('forgot-user'), nova_senha: v('forgot-pass') } });
            showToast('Senha atualizada. Faça login.', 'success'); mostrarAbaLogin('login');
        } catch (er) { showToast(er.message, 'error'); } btn.disabled = false;
    }
    else if (f.id === 'tx-form') { e.preventDefault(); salvarTransacao(f); }
    else if (f.id === 'meta-form') { e.preventDefault(); criarMeta(f); }
    else if (f.id === 'meta-edit-form') { e.preventDefault(); salvarMetaEditada(f); }
    else if (f.id === 'perfil-form') {
        e.preventDefault(); btn.disabled = true;
        try {
            const r = await api('/atualizar_nome_sobrenome', { method: 'PUT', body: { usuario: state.user, nome: v('pf-nome'), sobrenome: v('pf-sobrenome') } });
            state.userFullName = (r.nome + ' ' + r.sobrenome).trim(); state.userName = r.nome; salvarSessao(); fecharModal(); render(); showToast('Nome atualizado.', 'success');
        } catch (er) { showToast(er.message, 'error'); btn.disabled = false; }
    }
    else if (f.id === 'senha-form') {
        e.preventDefault();
        if (v('sn-nova') !== v('sn-conf')) return showToast('As senhas não conferem.', 'error');
        btn.disabled = true;
        try { await api('/atualizar_senha', { method: 'PUT', body: { usuario: state.user, senha_antiga: v('sn-antiga'), nova_senha: v('sn-nova') } }); fecharModal(); showToast('Senha atualizada.', 'success'); }
        catch (er) { showToast(er.message, 'error'); btn.disabled = false; }
    }
});
function mostrarAbaLogin(aba) {
    document.querySelectorAll('.login-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === aba));
    document.getElementById('login-form-container').style.display = aba === 'login' ? '' : 'none';
    document.getElementById('register-form-container').style.display = aba === 'register' ? '' : 'none';
    document.getElementById('forgot-form-container').style.display = 'none';
}
document.addEventListener('click', e => {
    const tab = e.target.closest('.login-tabs button'); if (tab) return mostrarAbaLogin(tab.dataset.tab);
    if (e.target.closest('#forgot-password-link')) {
        e.preventDefault();
        ['login-form-container', 'register-form-container'].forEach(i => document.getElementById(i).style.display = 'none');
        document.getElementById('forgot-form-container').style.display = ''; return;
    }
    if (e.target.closest('#forgot-back-link')) { e.preventDefault(); mostrarAbaLogin('login'); }
});
// Foto de perfil: abre o cortador ao vivo e salva em HD (até 1024 px)
document.addEventListener('change', async e => {
    if (e.target.id !== 'foto-input') return;
    const f = e.target.files[0]; if (!f) return;
    e.target.value = '';   // permite escolher a mesma foto de novo
    try {
        const r = await abrirCortador(f, { aspect: 1, largura: 1024, qualidade: 0.92, circular: true, titulo: 'Ajustar foto de perfil' });
        if (!r) return;
        await salvarFoto(r.dataUrl);
        showToast('Foto atualizada.', 'success');
    } catch (er) { showToast(er.message, 'error'); }
});

// ---------- instalar app (PWA) ----------
let _instalar = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); _instalar = e; });
document.getElementById('pwa-install-btn')?.addEventListener('click', async () => {
    if (_instalar) { _instalar.prompt(); await _instalar.userChoice; _instalar = null; }
    else showToast('No menu do navegador, escolha "Adicionar à tela inicial" ou "Instalar app".', 'info');
});
if (window.matchMedia('(display-mode: standalone)').matches) document.getElementById('pwa-install-btn')?.setAttribute('hidden', '');

// ---------- cabeçalho ----------
document.getElementById('sidebar-logout')?.addEventListener('click', doLogout);
document.getElementById('menu-toggle')?.addEventListener('click', e => { e.stopPropagation(); document.getElementById('sidebar').classList.toggle('open'); });
document.addEventListener('click', e => { if (!e.target.closest('#sidebar') && !e.target.closest('#menu-toggle')) document.getElementById('sidebar')?.classList.remove('open'); });

// ---------- início ----------
async function iniciar() {
    state.theme = localStorage.getItem(THEME_KEY) || 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    let s = null; try { s = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { }
    // Sessão sem token (guardada por uma versão anterior do site): pede para entrar de novo
    if (!s || !s.usuario || !s.token) {
        if (s) { localStorage.removeItem(SESSION_KEY); setTimeout(() => showToast('Entre novamente para continuar.', 'info'), 400); }
        render(); return;
    }
    aplicarSessao(s);
    try { await carregarDados(); render(); }
    catch (e) {
        if (!state.user) { showToast(e.message, 'error'); return; }   // a sessão expirou e já voltamos para a tela de entrar
        document.getElementById('view-container').innerHTML = `<div style="text-align:center;padding:40px 20px;">
            <p style="color:var(--color-danger);margin-bottom:16px">${nxEsc(e.message)}</p>
            <button class="btn-primary" onclick="location.reload()">Tentar de novo</button>
            <button class="btn-secondary" style="margin-left:8px" onclick="doLogout()">Sair</button></div>`;
    }
}


// ============================================================================
//  TELAS (Dashboard, Transações, Planejamento, Relatórios, Ajustes, Login)
// ============================================================================
// ---------- helpers ----------
function nxEsc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Para usar dentro de onclick="fn('...')"
function nxAttr(s) {
    return nxEsc(String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
}
function nxOrdenar(lista) {
    return lista.slice().sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
}
function nxPago(t) { return t.status === 'pago' || t.status === 'efetuada'; }
// Receita: Recebido / Não recebido. Despesa: Pago / Não pago.
function nxStatusTexto(t) {
    const ok = nxPago(t);
    return t.tipo === 'receita' ? (ok ? 'Recebido' : 'Não recebido') : (ok ? 'Pago' : 'Não pago');
}

function nxProgressoMeta(meta) {
    const total = meta.total_parcelas || (meta.anos * 12);
    const vp = meta.valor_parcela ?? (meta.meta_total / total);
    const feitas = meta.parcelas || [];
    const atual = feitas.length * vp;
    const pct = meta.meta_total > 0 ? Math.min(100, (atual / meta.meta_total) * 100) : 0;
    return { total, vp, feitas, atual, pct };
}

function nxFeedItem(t) {
    const rec = t.tipo === 'receita';
    return `
        <div class="feed-item">
            <span class="feed-dot ${rec ? 'in' : 'out'}">${rec ? '↑' : '↓'}</span>
            <div class="feed-info">
                <strong>${nxEsc(t.categoria)}</strong>
                <small>${formatDateBR(t.data)}${nxPago(t) ? '' : ' — agendada'}</small>
            </div>
            <span class="feed-value ${rec ? 'in' : 'out'}">${rec ? '+' : '−'} ${formatCurrency(t.valor)}</span>
        </div>`;
}

function nxCatCard(titulo, tipo, canvasId, legendId, total, tom) {
    return `
        <section class="card cat-card ${tom}">
            <div class="card-head">
                <h3>${titulo}</h3>
                <button class="btn-ver-mais" onclick="navigate('relatorios')">Ver mais</button>
            </div>
            <div class="cat-body">
                <div class="chart-wrap"><canvas id="${canvasId}"></canvas></div>
                <div id="${legendId}" class="legend-list">${renderCategoriaLegendFromTotals(groupByCategoria(tipo))}</div>
            </div>
            <div class="cat-total"><span>Total</span><strong>${formatCurrency(total)}</strong></div>
        </section>`;
}

// ---------- LOGIN ----------
function renderLogin() {
    return `
        <div class="login-container">
            <aside class="auth-aside">
                <div class="auth-logo"><img src="icon-192.png" alt="" class="brand-logo" onerror="this.remove()"> Nexus Finance</div>
                <div>
                    <h2>Seu dinheiro, organizado.</h2>
                    <p>Receitas, despesas e metas num só lugar.</p>
                </div>
            </aside>
            <div class="auth-panel">
                <h1>Acesse sua conta</h1>
                <p class="sub">Entre ou crie sua conta</p>
                <div class="login-tabs">
                    <button class="active" data-tab="login">Entrar</button>
                    <button data-tab="register">Cadastrar</button>
                </div>
                <div id="login-form-container">
                    <form id="login-form" autocomplete="off">
                        <div class="form-group">
                            <label>Usuário</label>
                            <input type="text" id="login-user" name="login-user-field" placeholder="seu_usuario" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" data-lpignore="true" required />
                        </div>
                        <div class="form-group">
                            <label>Senha</label>
                            <input type="password" id="login-pass" name="login-pass-field" placeholder="••••••••" autocomplete="new-password" data-lpignore="true" required />
                        </div>
                        <div class="forgot-password-link"><a href="#" id="forgot-password-link">Esqueceu sua senha?</a></div>
                        <button type="submit" class="btn-primary" style="width:100%;">Entrar</button>
                    </form>
                </div>
                <div id="register-form-container" style="display:none;">
                    <form id="register-form" autocomplete="off">
                        <div class="form-row">
                            <div class="form-group">
                                <label>Nome</label>
                                <input type="text" id="reg-nome" name="reg-nome-field" placeholder="João" autocomplete="off" required />
                            </div>
                            <div class="form-group">
                                <label>Sobrenome</label>
                                <input type="text" id="reg-sobrenome" name="reg-sobrenome-field" placeholder="Silva" autocomplete="off" required />
                            </div>
                        </div>
                        <div class="form-group">
                            <label>Usuário</label>
                            <input type="text" id="reg-user" name="reg-user-field" placeholder="seu_usuario" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" data-lpignore="true" required />
                        </div>
                        <div class="form-group">
                            <label>Senha</label>
                            <input type="password" id="reg-pass" name="reg-pass-field" placeholder="••••••••" autocomplete="new-password" data-lpignore="true" required />
                        </div>
                        <button type="submit" class="btn-primary" style="width:100%;">Criar conta</button>
                    </form>
                </div>
                <div id="forgot-form-container" style="display:none;">
                    <p class="sub">Informe seu usuário e defina uma nova senha</p>
                    <form id="forgot-form">
                        <div class="form-group">
                            <label>Usuário</label>
                            <input type="text" id="forgot-user" placeholder="seu_usuario" autocapitalize="none" autocorrect="off" spellcheck="false" required />
                        </div>
                        <div class="form-group">
                            <label>Nova senha</label>
                            <input type="password" id="forgot-pass" placeholder="••••••••" required />
                        </div>
                        <div class="form-group">
                            <label>Confirmar nova senha</label>
                            <input type="password" id="forgot-pass-confirm" placeholder="••••••••" required />
                        </div>
                        <button type="submit" class="btn-primary" style="width:100%;">Atualizar senha</button>
                    </form>
                    <div class="forgot-back-link"><a href="#" id="forgot-back-link">← Voltar para o login</a></div>
                </div>
            </div>
        </div>
    `;
}

// ---------- DASHBOARD ----------
function renderDashboard() {
    const r = resumoDoPeriodoSelecionado();
    const receitas = r.receitas || 0;
    const despesas = r.despesas || 0;
    const prev = state.prevStats || { saldo: 0, receitas: 0, despesas: 0 };
    const usado = receitas > 0 ? (despesas / receitas) * 100 : (despesas > 0 ? 100 : 0);
    const legendaUso = receitas > 0
        ? `Você gastou ${usado.toFixed(0)}% do que recebeu neste mês`
        : (despesas > 0 ? 'Há despesas neste mês e nenhuma receita lançada' : 'Ainda não há movimentações lançadas neste mês');
    const recentes = nxOrdenar(transacoesDoPeriodoSelecionado()).slice(0, 5);
    const metas = state.metas || [];

    return `
        <div class="view dashboard-view">
            <div class="dashboard-header">
                <div class="user-profile" onclick="navigate('configuracoes')">
                    ${renderAvatar('normal')}
                    <span>${nxEsc(state.userFullName || 'Usuário')}</span>
                </div>
            </div>

            <section class="hero">
                <div class="hero-main">
                    <div class="hero-top">
                        <span class="hero-label">Saldo do mês</span>
                        ${renderSeletorMes()}
                    </div>
                    <div class="hero-value" id="stat-saldo-value">${formatCurrency(prev.saldo)}</div>
                    <div class="hero-meter">
                        <div class="progress${usado > 100 ? ' over' : ''}"><span style="width:${Math.min(100, usado)}%"></span></div>
                        <small>${legendaUso}</small>
                    </div>
                </div>
                <div class="hero-side">
                    <button class="hero-tile in" onclick="navigate('receitas')">
                        <span>Receitas</span>
                        <strong id="stat-receitas-value">${formatCurrency(prev.receitas)}</strong>
                    </button>
                    <button class="hero-tile out" onclick="navigate('despesas')">
                        <span>Despesas</span>
                        <strong id="stat-despesas-value">${formatCurrency(prev.despesas)}</strong>
                    </button>
                </div>
            </section>

            <div class="bento">
                ${nxCatCard('Despesas por categoria', 'despesa', 'chart-despesas', 'legend-despesas', despesas, 'out')}
                ${nxCatCard('Receitas por categoria', 'receita', 'chart-receitas', 'legend-receitas', receitas, 'in')}
            </div>

            <div class="duo">
                <section class="card">
                    <div class="card-head">
                        <h3>Últimas transações</h3>
                        <button class="btn-ver-mais" onclick="navigate('transacoes')">Ver todas</button>
                    </div>
                    ${recentes.length > 0 ? recentes.map(nxFeedItem).join('') : `
                        <div class="empty-state">
                            <p>Nenhuma transação neste mês ainda.</p>
                            <button class="btn-primary" onclick="openTransactionModal()">Adicionar transação</button>
                        </div>`}
                </section>

                <section class="card">
                    <div class="card-head"><h3>Metas</h3></div>
                    ${metas.length > 0 ? metas.map(m => {
                        const p = nxProgressoMeta(m);
                        return `
                            <div class="plan-row">
                                <div class="plan-row-top"><strong>${nxEsc(m.titulo)}</strong><span>${p.pct.toFixed(0)}%</span></div>
                                <div class="progress"><span style="width:${p.pct}%"></span></div>
                                <small class="text-muted">${formatCurrency(p.atual)} de ${formatCurrency(m.meta_total)} em ${m.anos} ano${m.anos > 1 ? 's' : ''}</small>
                            </div>`;
                    }).join('') : `
                        <div class="empty-state">
                            <p>Você ainda não tem metas. Crie a primeira e acompanhe quanto já guardou.</p>
                        </div>`}
                    <button class="btn-secondary" style="width:100%;margin-top:16px;" onclick="navigate('planejamento')">${metas.length > 0 ? 'Ver metas' : 'Criar meta'}</button>
                </section>
            </div>
        </div>
    `;
}

// ---------- TRANSAÇÕES (receitas / despesas) ----------
function nxTxRow(tx) {
    const rec = tx.tipo === 'receita';
    const pago = nxPago(tx);
    return `
        <div class="tx-row">
            <input type="checkbox" class="row-select" data-id="${tx.id}" onchange="updateBulkDeleteButton()" />
            <div class="tx-main">
                <span class="feed-dot ${rec ? 'in' : 'out'}">${rec ? '↑' : '↓'}</span>
                <div class="feed-info">
                    <strong>${nxEsc(tx.categoria)}</strong>
                    <small>${formatDateBR(tx.data)}</small>
                </div>
            </div>
            <span class="tx-status badge ${pago ? 'badge-success' : 'badge-warning'}">${nxStatusTexto(tx)}</span>
            <strong class="tx-value ${rec ? 'in' : 'out'}">${rec ? '+' : '−'} ${formatCurrency(tx.valor)}</strong>
            <div class="tx-actions">
                <button class="action-dots" onclick="toggleActionMenu(event, '${tx.id}')">⋮</button>
                <div id="action-menu-${tx.id}" class="action-menu" style="display:none;position:fixed;background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;box-shadow:var(--shadow-lg);z-index:9999;min-width:140px;padding:8px 0;overflow:hidden;">
                    <button class="action-menu-item" onclick="editTransaction('${tx.id}')" style="display:block;width:100%;padding:10px 20px;border:none;background:none;color:var(--text-primary);cursor:pointer;text-align:left;font-size:0.9rem;">Editar</button>
                    <button class="action-menu-item" onclick="deleteTransaction('${tx.id}')" style="display:block;width:100%;padding:10px 20px;border:none;background:none;color:var(--color-danger);cursor:pointer;text-align:left;font-size:0.9rem;border-top:1px solid var(--border-color);">Excluir</button>
                </div>
            </div>
        </div>`;
}

function renderTransacoes() {
    const prev = state.prevStats || { saldo: 0, receitas: 0, despesas: 0 };
    const view = state.currentView;
    let lista = nxOrdenar(transacoesDoPeriodoSelecionado());
    if (view === 'receitas') lista = lista.filter(t => t.tipo === 'receita');
    else if (view === 'despesas') lista = lista.filter(t => t.tipo === 'despesa');

    const chips = [['transacoes', 'Todas'], ['receitas', 'Receitas'], ['despesas', 'Despesas']]
        .map(([v, l]) => `<button class="chip${view === v ? ' active' : ''}" onclick="navigate('${v}')">${l}</button>`)
        .join('');

    return `
        <div class="view">
            <div class="page-header">
                <h1>Transações</h1>
                <button class="btn-primary" onclick="openTransactionModal()">+ Nova transação</button>
            </div>

            <div class="toolbar">
                ${renderSeletorMes()}
                <div class="chips">${chips}</div>
            </div>

            <div class="strip">
                <div class="strip-item"><span>Saldo</span><strong id="stat-saldo-value">${formatCurrency(prev.saldo)}</strong></div>
                <div class="strip-item in"><span>Receitas</span><strong id="stat-receitas-value">${formatCurrency(prev.receitas)}</strong></div>
                <div class="strip-item out"><span>Despesas</span><strong id="stat-despesas-value">${formatCurrency(prev.despesas)}</strong></div>
            </div>

            <div class="tx-list">
                <div class="tx-head">
                    <label class="select-all"><input type="checkbox" id="select-all" onchange="toggleAllCheckboxes()" /> Selecionar todas</label>
                    <button id="bulk-delete-btn" class="btn-danger-strong" onclick="bulkDelete()">Deletar selecionados</button>
                </div>
                ${lista.length === 0
                    ? `<div class="empty-state"><p>Nenhuma transação encontrada neste mês.</p></div>`
                    : lista.map(nxTxRow).join('')}
            </div>
        </div>
    `;
}

// ---------- PLANEJAMENTO ----------
function renderMetaCard(meta) {
    const p = nxProgressoMeta(meta);
    const tituloJs = nxAttr(meta.titulo);
    const celulas = Array.from({ length: p.total }, (_, i) => {
        const concluida = p.feitas.includes(i);
        return `
            <div class="cofrinho-cell${concluida ? ' completed' : ''}"
                 data-index="${i}"
                 data-titulo="${nxEsc(meta.titulo)}"
                 onclick="toggleCofrinho(this)"
                 title="${concluida ? 'Guardado — clique para desmarcar' : 'Marcar ' + formatCurrency(p.vp) + ' como guardado'}">
                ${formatCompactCurrency(p.vp)}
            </div>`;
    }).join('');

    return `
        <section class="card meta-card">
            <div class="meta-card-top">
                <div class="ring" style="--p:${p.pct.toFixed(1)}"><div class="ring-inner">${p.pct.toFixed(0)}%</div></div>
                <div class="meta-info">
                    <h3>${nxEsc(meta.titulo)}</h3>
                    <small class="text-muted">${meta.anos} ano${meta.anos > 1 ? 's' : ''} em ${p.total} parcelas mensais</small>
                </div>
                <div class="meta-actions">
                    <button type="button" class="btn-secondary" onclick="editMeta('${tituloJs}')">Editar</button>
                    <button type="button" class="btn-danger" onclick="deleteMeta('${tituloJs}')">Excluir</button>
                </div>
            </div>
            <div class="meta-facts">
                <div class="fact"><small>Guardado</small><strong class="ok">${formatCurrency(p.atual)}</strong></div>
                <div class="fact"><small>Meta total</small><strong>${formatCurrency(meta.meta_total)}</strong></div>
                <div class="fact"><small>Por mês</small><strong>${formatCurrency(p.vp)}</strong></div>
            </div>
            <p class="meta-hint">Toque em um quadradinho para marcar ou desmarcar a parcela como guardada.</p>
            <div class="cofrinho-grid">${celulas}</div>
        </section>`;
}

function renderPlanejamento() {
    const metas = state.metas || [];
    return `
        <div class="view">
            <h1>Planejamento</h1>
            <div class="plan-layout">
                <aside class="card plan-form">
                    <h3 class="mb-md">Nova meta</h3>
                    <form id="meta-form">
                        <div class="form-group">
                            <label>Título</label>
                            <input type="text" id="meta-titulo" placeholder="Ex: Viagem" required />
                        </div>
                        <div class="form-group">
                            <label>Valor da meta</label>
                            <input type="text" id="meta-valor" placeholder="R$ 0,00" oninput="maskCurrency(this)" required />
                        </div>
                        <div class="form-group">
                            <label>Em quantos anos?</label>
                            <input type="number" id="meta-anos" placeholder="Ex: 1" min="1" max="40" required />
                        </div>
                        <button type="submit" class="btn-primary" style="width:100%;">Criar meta</button>
                    </form>
                </aside>
                <div class="plan-list">
                    ${metas.length > 0
                        ? metas.map(renderMetaCard).join('')
                        : `<div class="card"><div class="empty-state"><p>Você ainda não tem nenhuma meta. Preencha o formulário para criar a primeira.</p></div></div>`}
                </div>
            </div>
        </div>
    `;
}

// ---------- RELATÓRIOS ----------
function renderRelatorios() {
    const r = resumoDoPeriodoSelecionado();
    const receitas = r.receitas || 0;
    const despesas = r.despesas || 0;

    const meses = ultimosNMeses(6).map(({ mes, ano }) => {
        const x = calcularResumoPeriodo(mes, ano);
        return `
            <div class="balanco-mes-item">
                <div class="balanco-mes-titulo">${nomeDoMes(mes, ano)}</div>
                <div class="balanco-mes-linha"><span>Receita</span><span>${formatCurrency(x.receitas)}</span></div>
                <div class="balanco-mes-linha"><span>Despesa</span><span>${formatCurrency(x.despesas)}</span></div>
            </div>`;
    }).join('');

    return `
        <div class="view">
            <div class="page-header">
                <h1>Relatórios</h1>
                ${renderSeletorMes()}
            </div>

            <div class="strip">
                <div class="strip-item in"><span>Receitas</span><strong>${formatCurrency(receitas)}</strong></div>
                <div class="strip-item out"><span>Despesas</span><strong>${formatCurrency(despesas)}</strong></div>
                <div class="strip-item"><span>Balanço</span><strong>${formatCurrency(receitas - despesas)}</strong></div>
            </div>

            <section class="card" style="margin-bottom:20px;">
                <h3 class="mb-md">Últimos 6 meses</h3>
                <div class="balanco-meses-wrap">
                    <div class="balanco-meses-chart"><canvas id="chart-balanco-meses"></canvas></div>
                    <div class="balanco-meses-lista">${meses}</div>
                </div>
            </section>

            <div class="bento rel-cats">
                ${nxCatCard('Receitas por categoria', 'receita', 'chart-rel-receitas', 'legend-rel-receitas', receitas, 'in')}
                ${nxCatCard('Despesas por categoria', 'despesa', 'chart-rel-despesas', 'legend-rel-despesas', despesas, 'out')}
            </div>
        </div>
    `;
}

// ---------- CONFIGURAÇÕES ----------
function renderConfiguracoes() {
    const escuro = state.theme === 'dark';
    return `
        <div class="view">
            <h1>Configurações</h1>
            <div class="settings-grid">
                <section class="card profile-card">
                    <div class="avatar-large clickable" onclick="openPhotoLightbox()" title="Clique para ampliar">
                        ${state.userFoto
                            ? `<img src="${state.userFoto}" alt="Foto de perfil" />`
                            : (state.userFullName ? state.userFullName.charAt(0).toUpperCase() : 'U')}
                    </div>
                    <div class="profile-name">${nxEsc(state.userFullName || '')}</div>
                    <div class="profile-username">Usuário: ${nxEsc(state.user || '')}</div>
                    <div class="profile-actions">
                        <label for="foto-input" class="btn-secondary">Alterar foto</label>
                        <input type="file" id="foto-input" accept="image/*" class="visually-hidden-input" />
                        ${state.userFoto ? `<button class="btn-secondary" onclick="removeProfilePhoto()">Remover foto</button>` : ''}
                        <button class="btn-secondary" onclick="updateProfile()">Editar nome</button>
                        <button type="button" class="btn-secondary" onclick="abrirAlterarSenha()">Alterar senha</button>
                    </div>
                </section>

                <div class="settings-col">
                    <section class="card">
                        <h3 class="mb-md">Aparência</h3>
                        <div class="setting-row">
                            <span>Tema do aplicativo</span>
                            <div class="seg">
                                <button class="${escuro ? '' : 'on'}" onclick="setTheme('light')">Tema claro</button>
                                <button class="${escuro ? 'on' : ''}" onclick="setTheme('dark')">Tema escuro</button>
                            </div>
                        </div>
                    </section>

                    <section class="card">
                        <h3 class="mb-md">Convide seus amigos</h3>
                        <div class="convite-amigos-row">
                            <div class="convite-amigos-link" id="convite-link-texto">${INVITE_LINK}</div>
                            <button type="button" class="btn-secondary convite-amigos-copy" onclick="copiarLinkConvite()">Copiar link</button>
                        </div>
                    </section>

                    <section class="card danger-zone">
                        <div class="acoes-conta-toggle" onclick="toggleAcoesConta()">
                            <h3 style="color:var(--color-danger);">Ações de conta</h3>
                            <span class="acoes-conta-chevron" id="acoes-conta-chevron">▼</span>
                        </div>
                        <div class="acoes-conta-body" id="acoes-conta-body">
                            <div class="row-wrap-sm">
                                <button class="btn-danger" onclick="resetAccount()">Resetar conta</button>
                                <button class="btn-danger" onclick="deleteAccount()">Excluir conta</button>
                                <button class="btn-secondary" onclick="doLogout()">Sair</button>
                            </div>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    `;
}

// ========================================
// LANÇAMENTOS COM DATA FUTURA
// A pessoa escolhe o dia normalmente. Tudo o que for lançado no mês — mesmo
// com data que ainda não chegou — já entra no saldo, nas receitas, nas
// despesas e nos gráficos. Cada mês continua começando do zero: só contam
// os lançamentos do mês que está sendo visto.
// ========================================
function calcularResumoPeriodo(mes, ano) {
    let saldo = 0, receitas = 0, despesas = 0;
    (state.transactions || []).forEach(t => {
        if (!t || !t.data) return;
        const [anoTx, mesTx] = t.data.split('-').map(Number);
        if (anoTx !== ano || mesTx !== mes) return;
        const valor = Number(t.valor);
        if (t.tipo === 'receita') { saldo += valor; receitas += valor; }
        else if (t.tipo === 'despesa') { saldo -= valor; despesas += valor; }
    });
    return { saldo, receitas, despesas };
}

function groupByCategoria(tipo) {
    const totals = {};
    transacoesDoPeriodoSelecionado()
        .filter(t => t.tipo === tipo)
        .forEach(t => { totals[t.categoria] = (totals[t.categoria] || 0) + Number(t.valor); });
    return totals;
}

// Aviso no formulário de transação (antes dizia que ficaria pendente)
function statusPreviewHTML(dataStr) {
    return computeStatusFromDate(dataStr) === 'pago'
        ? `<span class="badge badge-success">Lançada na data escolhida</span>`
        : `<span class="badge badge-warning">Agendada — já entra nos totais e gráficos</span>`;
}

function renderCategoriaLegend(labels, values, colors) {
    const total = (values || []).reduce((sum, v) => sum + v, 0);
    if (!labels || labels.length === 0 || total === 0) {
        return `<p class="text-muted text-center" style="padding:16px 0;">Nenhum lançamento nessa categoria ainda</p>`;
    }
    return labels.map((categoria, i) => {
        const pct = ((values[i] / total) * 100).toFixed(1);
        const color = colors ? colors[i] : corDaPosicao(i);
        return `
            <div class="legend-row">
                <div class="legend-row-left">
                    <span class="legend-dot" style="background:${color}"></span>
                    <span class="legend-category">${nxEsc(categoria)}</span>
                </div>
                <div class="legend-row-right">
                    <span class="legend-value">${formatCurrency(values[i])}</span>
                    <span class="legend-pct">(${pct}%)</span>
                </div>
            </div>`;
    }).join('');
}

function renderDoughnutChart(canvasId, legendId, totals, key, chartsObj) {
    const canvas = document.getElementById(canvasId);
    const legendEl = document.getElementById(legendId);
    if (!canvas) return;
    if (chartsObj[key]) { chartsObj[key].destroy(); chartsObj[key] = null; }

    const { labels, values, colors } = ordenarTotais(totals);
    const total = values.reduce((a, b) => a + b, 0);

    if (labels.length === 0 || total === 0) {
        canvas.style.display = 'none';
        if (legendEl) legendEl.innerHTML = renderCategoriaLegend([], [], []);
        return;
    }
    canvas.style.display = '';

    if (typeof Chart === 'undefined') {
        if (legendEl) legendEl.innerHTML = `<p class="text-muted text-center">Não foi possível carregar a biblioteca de gráficos</p>`;
        return;
    }

    // borda na cor do card separa as fatias vizinhas
    const bordaFatia = getComputedStyle(document.documentElement).getPropertyValue('--bg-card').trim() || '#ffffff';
    chartsObj[key] = new Chart(canvas.getContext('2d'), {
        type: 'doughnut',
        data: { labels, datasets: [{ data: values, backgroundColor: colors, borderColor: bordaFatia, borderWidth: 2 }] },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '65%',
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${formatCurrency(ctx.parsed)} (${((ctx.parsed / total) * 100).toFixed(1)}%)` } }
            }
        }
    });

    if (legendEl) {
        legendEl.classList.add('legend-list');
        legendEl.innerHTML = renderCategoriaLegend(labels, values, colors);
    }
}

// ========================================
// MENU "•••" (tema claro / tema escuro)
// ========================================
(function () {
    const btn = document.getElementById('more-btn');
    const menu = document.getElementById('more-menu');
    if (!btn || !menu) return;
    const fechar = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const abrir = menu.hidden;
        if (abrir) {
            menu.querySelectorAll('[data-theme-set]').forEach(b => b.classList.toggle('on', b.dataset.themeSet === state.theme));
        }
        menu.hidden = !abrir;
        btn.setAttribute('aria-expanded', String(abrir));
    });
    menu.addEventListener('click', (e) => {
        const b = e.target.closest('[data-theme-set]');
        if (!b) return;
        setTheme(b.dataset.themeSet);
        fechar();
    });
    document.addEventListener('click', (e) => { if (!menu.contains(e.target)) fechar(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
})();




// ============================================================================
//  MÓDULO VEÍCULO (usa a API de carros)
// ============================================================================
// ========================================
// NEXUS — MÓDULO VEÍCULO (rotas /carros da mesma API)
// Usa a mesma API do resto do app (API_URL, no topo do arquivo).
// As rotas de carros exigem o token do login: cada pessoa só vê os próprios veículos.
// ========================================
const VEI = { carros: [], sel: null, gastos: [], fixos: [], media: null, erro: '', t: Date.now() };
const veiApi = () => String(API_URL).replace(/\/$/, '');
const veiMoney = v => (typeof formatCurrency === 'function' ? formatCurrency(Number(v) || 0) : 'R$ ' + (Number(v) || 0).toFixed(2));
const veiEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const veiData = iso => (iso || '').split('-').reverse().join('/');

async function veiFetch(path, opts = {}) {
    const headers = {};
    if (opts.body && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if (state.token) headers['Authorization'] = 'Bearer ' + state.token;   // prova de quem está pedindo
    const r = await fetch(veiApi() + path, { ...opts, headers });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
        if (r.status === 401) { doLogout(); throw new Error('Sua sessão expirou. Entre novamente.'); }
        throw new Error(typeof d.detail === 'string' ? d.detail : 'Não foi possível concluir a ação.');
    }
    return d;
}
// A tag <img> não consegue enviar cabeçalhos, então a foto leva o token na própria URL.
// VEI.t muda a cada carregamento: foto nova aparece, mas a mesma fica em cache.
const veiFoto = c => c.foto_url ? veiApi() + c.foto_url + '?t=' + VEI.t + '&token=' + encodeURIComponent(state.token || '') : '';

function renderVeiculo() {
    const c = VEI.carros.find(x => x.id === VEI.sel);
    const m = VEI.media;
    const lista = VEI.carros.map(x => `
        <button class="vei-car${x.id === VEI.sel ? ' on' : ''}" onclick="veiSelecionar(${x.id})">
            ${x.foto_url ? `<img src="${veiFoto(x)}" alt="">` : `<span class="vei-ph">${veiEsc(x.marca.charAt(0))}</span>`}
            <span><strong>${veiEsc(x.exibicao)}</strong>${x.nome ? `<small>${veiEsc(x.nome)}</small>` : ''}</span>
        </button>`).join('');

    return `
    <div class="view" id="veiculo-root">
        <div class="page-header"><h1>Veículos</h1></div>
        <div class="vei-grid">
            <div class="vei-side">
                <section class="card">
                    <h3 class="mb-md">Meus veículos</h3>
                    <div class="vei-cars">${lista || '<p class="text-muted">Nenhum veículo cadastrado ainda.</p>'}</div>
                    <h3 class="mb-md">Adicionar veículo</h3>
                    <div class="form-group"><label>Marca</label><input id="vei-marca" placeholder="Ex: Fiat" /></div>
                    <div class="form-group"><label>Modelo</label><input id="vei-modelo" placeholder="Ex: Argo" /></div>
                    <div class="form-group"><label>Apelido (opcional)</label><input id="vei-nome" placeholder="Opcional" /></div>
                    <button class="btn-primary" style="width:100%" onclick="veiCriar()">Adicionar veículo</button>
                    <div class="vei-msg" id="vei-msg">${veiEsc(VEI.erro)}</div>
                </section>
            </div>
            <div class="vei-side">
            ${!c ? `<section class="card"><div class="empty-state"><p>Adicione um veículo para registrar gastos e ver a média mensal.</p></div></section>` : `
                <section class="card">
                    <div class="vei-head">
                        ${c.foto_url ? `<button type="button" class="vei-foto-grande" onclick="veiAmpliarFoto()" aria-label="Ampliar foto do veículo">
                            <img src="${veiFoto(c)}" alt="Foto de ${veiEsc(c.exibicao)}">
                        </button>` : ''}
                        <div class="vei-head-info">
                            <h3>${veiEsc(c.exibicao)}</h3>
                            ${c.nome ? `<small class="text-muted">${veiEsc(c.nome)}</small>` : ''}
                        </div>
                        <div class="vei-acoes">
                            <label class="btn-secondary" for="vei-foto">${c.foto_url ? 'Trocar foto' : 'Adicionar foto'}</label>
                            <input type="file" id="vei-foto" accept="image/*" class="visually-hidden-input" onchange="veiEnviarFoto(this)" />
                            <button class="btn-danger" onclick="veiExcluirCarro()">Excluir</button>
                        </div>
                    </div>
                    ${m ? `<div class="vei-media">
                        <div class="fact"><small>Média mensal total</small><strong>${veiMoney(m.media_mensal_total)}</strong></div>
                        <div class="fact"><small>Manutenção (média de ${m.meses_considerados} mês)</small><strong>${veiMoney(m.manutencao_media_mensal)}</strong></div>
                        <div class="fact"><small>IPVA / mês</small><strong>${veiMoney(m.ipva_mensal)}</strong></div>
                        <div class="fact"><small>Seguro / mês</small><strong>${veiMoney(m.seguro_mensal)}</strong></div>
                    </div>` : ''}
                </section>

                <section class="card">
                    <h3 class="mb-md">IPVA e Seguro (valor anual)</h3>
                    <div class="form-row">
                        <div class="form-group"><label>Tipo</label><select id="vei-fx-tipo"><option>IPVA</option><option>Seguro</option></select></div>
                        <div class="form-group"><label>Valor anual</label><input id="vei-fx-valor" placeholder="R$ 0,00" oninput="if(window.maskCurrency)maskCurrency(this)" /></div>
                    </div>
                    <button class="btn-secondary" onclick="veiSalvarFixo()">Salvar</button>
                    ${VEI.fixos.map(f => `
                        <div class="vei-row">
                            <div><strong>${veiEsc(f.tipo)}</strong><small>${f.ano}</small></div>
                            <span>${veiMoney(f.valor_anual)}</span>
                            <button class="vei-link" onclick="veiApagarFixo('${veiEsc(f.tipo)}',${f.ano})">Remover</button>
                        </div>`).join('')}
                </section>

                <section class="card">
                    <h3 class="mb-md">Gastos de manutenção</h3>
                    <div class="form-row">
                        <div class="form-group"><label>Categoria</label><input id="vei-g-cat" placeholder="Ex: Troca de óleo" /></div>
                        <div class="form-group"><label>Valor</label><input id="vei-g-valor" placeholder="R$ 0,00" oninput="if(window.maskCurrency)maskCurrency(this)" /></div>
                    </div>
                    <div class="form-row">
                        <div class="form-group"><label>Data</label><input type="date" id="vei-g-data" /></div>
                        <div class="form-group"><label>Descrição</label><input id="vei-g-desc" placeholder="Opcional" /></div>
                    </div>
                    <button class="btn-primary" onclick="veiLancarGasto()">Lançar gasto</button>
                    ${VEI.gastos.slice().reverse().map(g => `
                        <div class="vei-row">
                            <div><strong>${veiEsc(g.categoria)}</strong><small>${veiData(g.data)}${g.descricao ? ' · ' + veiEsc(g.descricao) : ''}</small></div>
                            <span class="out">− ${veiMoney(g.valor)}</span>
                            <button class="vei-link" onclick="veiApagarGasto(${g.id})">Excluir</button>
                        </div>`).join('') || '<p class="text-muted" style="margin-top:12px">Nenhum gasto lançado.</p>'}
                </section>`}
            </div>
        </div>
    </div>`;
}

async function veiCarregar() {
    VEI.t = Date.now();
    try {
        VEI.carros = await veiFetch('/carros');
        if (!VEI.carros.some(c => c.id === VEI.sel)) VEI.sel = VEI.carros[0]?.id ?? null;
        VEI.gastos = []; VEI.fixos = []; VEI.media = null;
        if (VEI.sel) {
            const b = `/carros/${VEI.sel}`;
            [VEI.gastos, VEI.fixos, VEI.media] = await Promise.all([veiFetch(b + '/gastos'), veiFetch(b + '/custos-fixos'), veiFetch(b + '/media')]);
        }
        VEI.erro = '';
    } catch (e) { VEI.erro = e.message === 'Failed to fetch' ? 'Não consegui falar com a API de veículos.' : e.message; }
    veiDesenhar();
}
function veiDesenhar() {
    const box = document.getElementById('view-container');
    if (box && state.currentView === 'veiculo') box.innerHTML = renderVeiculo();
}
function veiMsg(t) { VEI.erro = t; const el = document.getElementById('vei-msg'); if (el) el.textContent = t; }
const veiVal = id => (document.getElementById(id)?.value || '').trim();
async function veiAcao(fn) { try { await fn(); await veiCarregar(); } catch (e) { veiMsg(e.message); } }

function veiSelecionar(id) { VEI.sel = id; veiCarregar(); }
function veiCriar() {
    veiAcao(() => veiFetch('/carros', { method: 'POST', body: JSON.stringify({ marca: veiVal('vei-marca'), modelo: veiVal('vei-modelo'), nome: veiVal('vei-nome') }) })
        .then(c => { VEI.sel = c.id; }));
}
function veiExcluirCarro() {
    if (confirm('Excluir este veículo e todos os gastos dele?')) veiAcao(() => veiFetch('/carros/' + VEI.sel, { method: 'DELETE' }));
}
// Foto do veículo: abre o cortador ao vivo (proporção 4:3, até 1600 px) e envia em HD.
async function veiEnviarFoto(inp) {
    const f = inp.files[0]; if (!f) return;
    inp.value = '';   // permite escolher a mesma foto de novo
    let r;
    try { r = await abrirCortador(f, { aspect: 4 / 3, largura: 1600, qualidade: 0.92, titulo: 'Ajustar foto do veículo' }); }
    catch (e) { veiMsg(e.message); return; }
    if (!r) return;   // cancelou
    veiAcao(async () => {
        const fd = new FormData();
        fd.append('arquivo', r.blob, 'foto.jpg');
        await veiFetch(`/carros/${VEI.sel}/foto`, { method: 'POST', body: fd });
    });
}
// Toque na foto: abre ampliada em tela cheia (fecha tocando em qualquer lugar ou no ✕)
function veiAmpliarFoto() {
    const c = VEI.carros.find(x => x.id === VEI.sel);
    if (!c || !c.foto_url) return;
    fecharModal();
    const o = document.createElement('div');
    o.className = 'photo-lightbox-overlay vei-lightbox'; o.id = 'lightbox-ativo';
    o.innerHTML = `<button type="button" class="photo-lightbox-close" aria-label="Fechar">✕</button><img src="${veiFoto(c)}" alt="Foto de ${veiEsc(c.exibicao)}">`;
    o.onclick = () => o.remove();
    document.body.appendChild(o);
}
function veiLancarGasto() {
    veiAcao(() => veiFetch(`/carros/${VEI.sel}/gastos`, { method: 'POST', body: JSON.stringify({ categoria: veiVal('vei-g-cat'), valor: veiVal('vei-g-valor').replace(/[R$\s]/g, ''), data: veiVal('vei-g-data') || null, descricao: veiVal('vei-g-desc') }) }));
}
function veiApagarGasto(id) { veiAcao(() => veiFetch(`/carros/${VEI.sel}/gastos/${id}`, { method: 'DELETE' })); }
function veiSalvarFixo() {
    veiAcao(() => veiFetch(`/carros/${VEI.sel}/custos-fixos`, { method: 'PUT', body: JSON.stringify({ tipo: veiVal('vei-fx-tipo'), valor_anual: veiVal('vei-fx-valor').replace(/[R$\s]/g, '') }) }));
}
function veiApagarFixo(tipo, ano) { veiAcao(() => veiFetch(`/carros/${VEI.sel}/custos-fixos/${encodeURIComponent(tipo)}/${ano}`, { method: 'DELETE' })); }


// Começa o app
iniciar();
