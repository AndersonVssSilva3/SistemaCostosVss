// ==================== SISTEMA DE COSTOS POR PROCESO ====================
// Por departamento i (pizarra):  UIIPPᵢ + UPRODᵢ + UAgᵢ = UTTᵢ + UTNTᵢ + UPᵢ + UIFPPᵢ      (UTᵢ = UTTᵢ + UTNTᵢ)
// Unidades equivalentes:          UEQᵢ = UTᵢ + %avance × UIFPPᵢ        (PEPS: − %avance × UIIPPᵢ)
// Costo unitario equivalente:     CUEQᵢ = Costo del elemento / UEQᵢ ;  CUᵢ = Σ CUEQ ;  Costo total unitario = Σᵢ CUᵢ
// El costo del dpto anterior entra como un elemento más con 100% de avance; las unidades agregadas y las
// pérdidas normales (que no entran a UEQ) ajustan solas su costo unitario.

const PROC_SECCIONES = [
    ['Datos', [
        ['ingreso', '✎', 'Ingresar datos (asistente)'],
        ['dptos', '⚙', 'Editar departamentos'],
        ['documentos', '🧾', 'Documentos de costos']
    ]],
    ['Solución del costeo', [
        ['flujo', '⇄', 'Flujo del proceso'],
        ['cantidades', '①', 'Plan de cantidades'],
        ['ueq', '②', 'Unidades equivalentes'],
        ['informe', '③', 'Informe de costos']
    ]],
    ['Resultados', [
        ['almacen', '🏬', 'Almacén y ventas'],
        ['estados', '📑', 'Estados de costos'],
        ['presupuesto', '🎯', 'Presupuesto vs real'],
        ['historico', '📈', 'Comparar meses']
    ]],
    ['Contabilidad', [
        ['asientos', '📒', 'Asientos y mayor'],
        ['casos', '📁', 'Casos y períodos']
    ]]
];

const PROC_CUENTAS = {
    MP:  ['24', 'Materias primas'],
    MOD: ['62', 'Gastos de personal – MOD'],
    CIF: ['79', 'Cargas imputables a cuenta de costos (CIF)']
};

const PROC_COLORES = { MP: '#1765bc', MOD: '#E30613', CIF: '#F58220', DA: '#7c3aed', otro: '#087565' };

const proc = {
    modo: 'db',
    periodo: null,
    periodos: [],          // [{ periodo, caso, cerrado, updated_at }]
    modelo: null,
    cerrado: false,
    calc: null,
    tab: 'ingreso',
    dptoActivo: 0,
    charts: {},
    menuFijo: false,
    bitacora: []
};

const esc = v => (typeof textCell === 'function' ? textCell(v) : String(v ?? ''));
const procNum = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const pcN = (n, dec = 0) => (isFinite(n) ? n : 0).toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const pcS = (n, dec = 2) => (n < 0 ? '−' : '') + 'S/ ' + pcN(Math.abs(n), dec);
const pcCU = n => 'S/ ' + pcN(n, 4);
const pcP = (n, dec = 1) => pcN(n, dec) + '%';
const procMesActual = () => new Date().toISOString().slice(0, 7);

function procNombreMes(p) {
    if (!p) return '';
    const [a, m] = p.split('-').map(Number);
    const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    return (meses[m - 1] || '') + ' ' + a;
}

// ==================== MOTOR DE CÁLCULO ====================
function procCalcular(m) {
    const res = { dptos: [], avisos: [], metodo: m.metodo };
    const peps = m.metodo === 'peps';
    let prev = null;

    m.dptos.forEach((d, i) => {
        const r = { d, i, nombre: d.nombre || ('Dpto ' + (i + 1)), unidad: d.unidad || 'unidades' };
        r.uiipp = procNum(d.uiipp);
        r.uprod = (i > 0 && d.enlazar && prev) ? prev.utt : procNum(d.uprod);
        r.uag = procNum(d.uag);
        r.utt = procNum(d.utt);
        r.utnt = procNum(d.utnt);
        r.up = procNum(d.up);
        r.porContabilizar = r.uiipp + r.uprod + r.uag;
        r.uifpp = r.porContabilizar - r.utt - r.utnt - r.up;
        r.ut = r.utt + r.utnt;
        r.anormal = d.perdida === 'anormal';
        r.balanceOk = r.uifpp >= 0;

        if (r.uifpp < 0) res.avisos.push({ t: 'error', m: `${r.nombre}: las unidades contabilizadas superan a las unidades por contabilizar en ${pcN(-r.uifpp)} ${r.unidad}. Revise UTT, UTNT o UP.` });
        if (i > 0 && !d.enlazar && prev && r.uprod !== prev.utt)
            res.avisos.push({ t: 'warn', m: `${r.nombre}: recibe ${pcN(r.uprod)} ${r.unidad} pero ${prev.nombre} transfirió ${pcN(prev.utt)}.` });
        if (peps && r.uiipp > r.ut && r.uiipp > 0)
            res.avisos.push({ t: 'warn', m: `${r.nombre}: con PEPS las unidades iniciales (${pcN(r.uiipp)}) deberían terminarse primero, pero solo se terminaron ${pcN(r.ut)}.` });

        const els = [];
        if (i > 0 && prev) {
            els.push({ cod: 'DA', tipo: 'DA', nombre: 'Costo del ' + prev.nombre, costo: prev.costoUTT,
                       avIF: 100, ciipp: procNum(d.ciippAnt), avII: 100, transferido: true });
        }
        (d.elementos || []).forEach(e => els.push({
            cod: e.cod, tipo: e.tipo || e.cod, nombre: e.nombre, ...procCostoElemento(m, d, e),
            avIF: procNum(e.avIF), ciipp: procNum(e.ciipp), avII: procNum(e.avII)
        }));

        els.forEach(e => {
            const fIF = e.avIF / 100, fII = e.avII / 100, fP = e.transferido ? 1 : procNum(d.avPerdida) / 100;
            e.ueqUT = r.ut;
            e.ueqII = peps ? -r.uiipp * fII : 0;
            e.ueqIF = Math.max(r.uifpp, 0) * fIF;
            e.ueqUP = r.anormal ? r.up * fP : 0;
            e.ueq = e.ueqUT + e.ueqII + e.ueqIF + e.ueqUP;
            e.cargo = e.costo + e.ciipp;                       // costo por contabilizar
            e.base = peps ? e.costo : e.cargo;                 // costo que se divide entre UEQ
            e.cu = e.ueq > 0 ? e.base / e.ueq : 0;
            e.cIF = e.ueqIF * e.cu;
            e.cUP = e.ueqUP * e.cu;
            e.cUT = peps ? e.ciipp + (e.ueqUT + e.ueqII) * e.cu : e.ueqUT * e.cu;
            e.cNormal = !r.anormal ? r.up * fP * e.cu : 0;     // informativo: costo absorbido por unidades buenas
            if (e.ueq <= 0 && e.base > 0)
                res.avisos.push({ t: 'error', m: `${r.nombre}: ${e.nombre} tiene costo pero 0 unidades equivalentes; el costo no puede asignarse.` });
        });
        r.elementos = els;

        const suma = k => els.reduce((s, e) => s + e[k], 0);
        r.cargo = suma('cargo');
        r.ciippTotal = suma('ciipp');
        r.costoPeriodo = els.filter(e => !e.transferido).reduce((s, e) => s + e.costo, 0);
        r.costoRecibido = els.filter(e => e.transferido).reduce((s, e) => s + e.costo, 0);
        r.costoUT = suma('cUT');
        r.costoUTT = r.ut > 0 ? r.costoUT * r.utt / r.ut : 0;
        r.costoUTNT = r.costoUT - r.costoUTT;
        r.costoIF = suma('cIF');
        r.costoUP = suma('cUP');
        r.costoNormal = suma('cNormal');
        r.asignado = r.costoUT + r.costoIF + r.costoUP;
        r.diferencia = r.cargo - r.asignado;
        r.cuDpto = els.filter(e => !e.transferido).reduce((s, e) => s + e.cu, 0);
        r.cuAcum = els.reduce((s, e) => s + e.cu, 0);
        r.cuUTT = r.utt > 0 ? r.costoUTT / r.utt : 0;

        // Ajuste del costo unitario del dpto anterior por unidades agregadas / perdidas
        const da = els.find(e => e.transferido);
        if (da) {
            r.cuRecibido = r.uprod > 0 ? da.costo / r.uprod : 0;
            r.cuAjustado = da.cu;
            r.ajuste = r.cuAjustado - r.cuRecibido;
        }
        if (Math.abs(r.diferencia) > 0.05 && r.cargo > 0)
            res.avisos.push({ t: 'warn', m: `${r.nombre}: quedan ${pcS(r.diferencia)} sin asignar (revise UEQ).` });

        res.dptos.push(r);
        prev = r;
    });

    const ult = res.dptos[res.dptos.length - 1];
    res.ultimo = ult;
    res.costoPeriodo = res.dptos.reduce((s, r) => s + r.costoPeriodo, 0);
    res.ciipp = res.dptos.reduce((s, r) => s + r.ciippTotal, 0);
    res.ifpp = res.dptos.reduce((s, r) => s + r.costoIF, 0);
    res.utnt = res.dptos.reduce((s, r) => s + r.costoUTNT, 0);
    res.perdidaAnormal = res.dptos.reduce((s, r) => s + r.costoUP, 0);
    res.costoNormal = res.dptos.reduce((s, r) => s + r.costoNormal, 0);
    res.produccionTerminada = ult ? ult.costoUTT : 0;
    res.unidadesTerminadas = ult ? ult.utt : 0;
    res.cuTotal = ult ? ult.cuAcum : 0;
    res.cuTerminada = ult ? ult.cuUTT : 0;
    // CU total unitario = Σ CUᵢ (pizarra)
    res.sumaCU = res.dptos.reduce((s, r) => s + r.cuDpto, 0);
    res.almacen = procCalcularAlmacen(m, res);
    return res;
}

// ==================== ASIENTOS CONTABLES ====================
function procAsientos() {
    const c = proc.calc, out = [];
    const cta23 = r => ['23.' + (r.i + 1), 'Productos en proceso – ' + r.nombre];
    let n = 1;
    c.dptos.forEach((r, idx) => {
        const debe = [], haber = [];
        const porCuenta = {};
        r.elementos.filter(e => !e.transferido && e.costo).forEach(e => {
            const cta = PROC_CUENTAS[e.tipo] || PROC_CUENTAS.CIF;
            const k = cta[0];
            porCuenta[k] = porCuenta[k] || { cta, monto: 0 };
            porCuenta[k].monto += e.costo;
        });
        if (r.costoPeriodo) {
            debe.push([...cta23(r), r.costoPeriodo]);
            Object.values(porCuenta).forEach(x => haber.push([...x.cta, x.monto]));
            out.push({ n: n++, glosa: `Costos del período cargados a ${r.nombre}`, debe, haber });
        }
        if (r.costoUP) out.push({ n: n++, glosa: `Pérdida anormal de ${pcN(r.up)} ${r.unidad} en ${r.nombre}`,
            debe: [['65.9', 'Pérdida por unidades dañadas anormales', r.costoUP]], haber: [[...cta23(r), r.costoUP]] });
        const sig = c.dptos[idx + 1];
        if (sig) {
            out.push({ n: n++, glosa: `Transferencia de ${pcN(r.utt)} ${r.unidad} de ${r.nombre} a ${sig.nombre}`,
                debe: [[...cta23(sig), r.costoUTT]], haber: [[...cta23(r), r.costoUTT]] });
        } else {
            out.push({ n: n++, glosa: `Producción terminada: ${pcN(r.utt)} ${r.unidad} al almacén`,
                debe: [['21', 'Productos terminados', r.costoUTT]], haber: [[...cta23(r), r.costoUTT]] });
        }
    });
    const a = c.almacen;
    if (a && a.ventasS > 0) {
        out.push({ n: n++, glosa: `Ventas del período: ${pcN(a.ventasU)} ${a.unidad} (${a.ventas.length} comprobantes)`,
            debe: [['12', 'Cuentas por cobrar comerciales', a.ventasS * 1.18]],
            haber: [['70', 'Ventas – productos terminados', a.ventasS], ['40', 'IGV por pagar (18%)', a.ventasS * 0.18]] });
        out.push({ n: n++, glosa: `Costo de ventas a costo promedio (${pcCU(a.cuProm)} por ${a.unidad})`,
            debe: [['69', 'Costo de ventas', a.costoVentas]], haber: [['21', 'Productos terminados', a.costoVentas]] });
    }
    return out;
}

// ==================== DATOS: SUPABASE O LOCAL ====================
function procTablaNoExiste(error) {
    if (!error) return false;
    const t = (error.message || '') + ' ' + (error.code || '');
    return /does not exist|not find|42P01|PGRST205|schema cache/i.test(t);
}

function procLocalLeer() {
    try { return JSON.parse(localStorage.getItem('proc_modelos') || '{}'); } catch (e) { return {}; }
}
function procLocalEscribir(todos) {
    try { localStorage.setItem('proc_modelos', JSON.stringify(todos)); } catch (e) { /* sin almacenamiento */ }
}

async function procCargarPeriodos() {
    if (proc.modo === 'db') {
        const { data, error } = await supabaseClient.from('proc_modelos').select('periodo, caso, cerrado, updated_at').order('periodo');
        if (error) {
            if (procTablaNoExiste(error)) { proc.modo = 'local'; } else { throw error; }
        } else {
            proc.periodos = data;
            return;
        }
    }
    const todos = procLocalLeer();
    proc.periodos = Object.keys(todos).sort().map(p => ({ periodo: p, caso: todos[p].caso, cerrado: !!todos[p].cerrado, updated_at: todos[p].updated_at }));
}

async function procLeerModelo(periodo) {
    if (proc.modo === 'db') {
        const { data, error } = await supabaseClient.from('proc_modelos').select('*').eq('periodo', periodo).maybeSingle();
        if (error) throw error;
        return data ? { datos: data.datos, cerrado: data.cerrado, caso: data.caso } : null;
    }
    const x = procLocalLeer()[periodo];
    return x ? { datos: x.datos, cerrado: !!x.cerrado, caso: x.caso } : null;
}

let procTimerGuardar = null;
function procProgramarGuardado() {
    procEstadoGuardado('pendiente');
    clearTimeout(procTimerGuardar);
    procTimerGuardar = setTimeout(procGuardar, 900);
}

async function procGuardar() {
    clearTimeout(procTimerGuardar);
    const fila = { periodo: proc.periodo, caso: proc.modelo.caso || null, datos: proc.modelo, cerrado: proc.cerrado, updated_at: new Date().toISOString() };
    try {
        if (proc.modo === 'db') {
            const { error } = await supabaseClient.from('proc_modelos').upsert(fila, { onConflict: 'periodo' });
            if (error) throw error;
        } else {
            const todos = procLocalLeer();
            todos[proc.periodo] = fila;
            procLocalEscribir(todos);
        }
        const p = proc.periodos.find(x => x.periodo === proc.periodo);
        if (p) Object.assign(p, { caso: fila.caso, cerrado: fila.cerrado, updated_at: fila.updated_at });
        else { proc.periodos.push({ periodo: fila.periodo, caso: fila.caso, cerrado: fila.cerrado, updated_at: fila.updated_at }); proc.periodos.sort((a, b) => a.periodo.localeCompare(b.periodo)); }
        procEstadoGuardado('ok');
    } catch (e) {
        console.error(e);
        procEstadoGuardado('error');
    }
}

async function procRegistrar(accion, detalle) {
    let usuario = '';
    try { usuario = (JSON.parse(localStorage.getItem('vss_session') || '{}').email) || ''; } catch (e) { /* sin sesión */ }
    const fila = { periodo: proc.periodo, accion, detalle, usuario, created_at: new Date().toISOString() };
    proc.bitacora.unshift(fila);
    if (proc.modo === 'db') {
        const { error } = await supabaseClient.from('proc_bitacora').insert(fila);
        if (error) console.warn('Bitácora:', error.message);
    } else {
        try {
            const b = JSON.parse(localStorage.getItem('proc_bitacora') || '[]');
            b.unshift(fila);
            localStorage.setItem('proc_bitacora', JSON.stringify(b.slice(0, 200)));
        } catch (e) { /* sin almacenamiento */ }
    }
}

async function procCargarBitacora() {
    if (proc.modo === 'db') {
        const { data, error } = await supabaseClient.from('proc_bitacora').select('*').order('id', { ascending: false }).limit(60);
        proc.bitacora = error ? [] : data;
    } else {
        try { proc.bitacora = JSON.parse(localStorage.getItem('proc_bitacora') || '[]'); } catch (e) { proc.bitacora = []; }
    }
}

function procEstadoGuardado(estado) {
    const el = document.getElementById('pcGuardado');
    if (!el) return;
    const txt = {
        ok: proc.modo === 'db' ? '✔ Guardado en Supabase' : '✔ Guardado en este navegador',
        pendiente: '● Cambios sin guardar…',
        error: '⚠ No se pudo guardar'
    };
    el.className = 'pc-guardado pc-guardado-' + estado;
    el.textContent = txt[estado];
}

// ==================== INICIO ====================
async function initCostosProceso() {
    procConstruirSidebar();
    let hash = '';
    try { hash = decodeURIComponent((location.hash || '').slice(1)); } catch (e) { /* hash inválido */ }
    const tabInicial = PROC_SECCIONES.some(g => g[1].some(s => s[0] === hash)) || hash === 'control' ? hash : 'ingreso';
    const ultimoPeriodo = () => new URLSearchParams(location.search).get('periodo')
        || (proc.periodos.length ? proc.periodos[proc.periodos.length - 1].periodo : procMesActual());
    try {
        await procCargarPeriodos();
        await procCargarBitacora();
        await procAbrirPeriodo(ultimoPeriodo(), true);
    } catch (e) {
        console.error('proc init:', e && (e.message || JSON.stringify(e)));
        if (typeof avisarErrorConexion === 'function') avisarErrorConexion();
        proc.modo = 'local';
        await procCargarPeriodos();
        await procCargarBitacora();
        await procAbrirPeriodo(ultimoPeriodo(), true);
    }
    procMostrarTab(tabInicial === 'control' ? 'ingreso' : tabInicial, true);
    if (hash === 'control') procAbrirControl();
    document.getElementById('pcCargando').remove();
}

async function procAbrirPeriodo(periodo, inicial) {
    if (!inicial) await procGuardar();
    const fila = await procLeerModelo(periodo);
    proc.periodo = periodo;
    if (fila && fila.datos && fila.datos.dptos) {
        proc.modelo = fila.datos;
        proc.cerrado = !!fila.cerrado;
    } else {
        proc.modelo = PROC_CASOS.cocacola.crear();
        proc.modelo.caso = 'cocacola';
        proc.cerrado = false;
        await procGuardar();
        await procRegistrar('Período creado', 'Caso base: ' + PROC_CASOS.cocacola.nombre);
    }
    proc.dptoActivo = 0;
    procRenderSelectorPeriodo();
    procRecalcular(true);
}

// Recalcula y vuelve a pintar. `estructura` = también los formularios (al cambiar de período, caso o departamentos)
function procRecalcular(estructura) {
    proc.calc = procCalcular(proc.modelo);
    if (estructura) procRenderDptosForm();
    procRenderTodo();
}

function procCambio(estructura) {
    procRecalcular(estructura);
    procProgramarGuardado();
}

// ==================== MENÚ LATERAL ====================
function procConstruirSidebar() {
    if (document.querySelector('.app-sidebar')) return;
    document.body.insertAdjacentHTML('afterbegin', `
        <aside class="app-sidebar" id="pcSidebar">
            <a class="app-brand" href="index.html">⚙️ VSS Procesos<small>COSTOS POR PROCESO</small></a>
            <nav aria-label="Navegación principal" id="pcNav"></nav>
            <div class="sidebar-bottom">
                <label class="pc-pin" title="Si está marcado, el menú queda fijo y no se oculta solo">
                    <input type="checkbox" id="pcPin" onchange="procFijarMenu(this.checked)"> 📌 Mantener menú fijo
                </label>
                <strong>VSS S.A.C.</strong>
                RUC 20601234567<br>Soles peruanos · PEN
                <button onclick="procCerrarSesion()" class="pc-logout">🚪 Cerrar Sesión</button>
            </div>
        </aside>
        <button class="pc-handle" id="pcHandle" aria-controls="pcSidebar" aria-expanded="true" title="Mostrar / ocultar menú" onclick="procAlternarMenu()"><span aria-hidden="true">‹</span></button>
        <div class="pc-menu-velo" onclick="procAlternarMenu(false)"></div>`);
    document.body.classList.add('pc-app');
    document.getElementById('pcNav').addEventListener('click', e => {
        const a = e.target.closest('a[data-tab]');
        if (!a) return;
        e.preventDefault();
        procMostrarTab(a.dataset.tab);
        if (!proc.menuFijo) procAlternarMenu(false);
    });
    const sb = document.getElementById('pcSidebar');
    sb.addEventListener('mouseenter', () => clearTimeout(proc._menuTimer));
    sb.addEventListener('mouseleave', () => procProgramarOcultarMenu(1200));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !proc.menuFijo) procAlternarMenu(false); });
    let fijo = false;
    try { fijo = localStorage.getItem('proc_menu_fijo') === '1'; } catch (e) { /* sin almacenamiento */ }
    proc.menuFijo = fijo && window.innerWidth > 800;
    document.getElementById('pcPin').checked = proc.menuFijo;
    procAlternarMenu(true);
    if (!proc.menuFijo) procProgramarOcultarMenu(2500);
}

function procAlternarMenu(abrir) {
    const abierto = abrir === undefined ? document.body.classList.contains('pc-menu-oculto') : abrir;
    document.body.classList.toggle('pc-menu-oculto', !abierto);
    document.body.classList.toggle('pc-menu-flotante', !proc.menuFijo);
    const h = document.getElementById('pcHandle');
    if (h) { h.setAttribute('aria-expanded', abierto); h.querySelector('span').textContent = abierto ? '‹' : '›'; }
    clearTimeout(proc._menuTimer);
}
function procProgramarOcultarMenu(ms) {
    clearTimeout(proc._menuTimer);
    if (proc.menuFijo) return;
    proc._menuTimer = setTimeout(() => {
        const sb = document.getElementById('pcSidebar');
        if (sb && !sb.matches(':hover') && !sb.contains(document.activeElement)) procAlternarMenu(false);
    }, ms);
}
function procFijarMenu(fijo) {
    proc.menuFijo = fijo;
    try { localStorage.setItem('proc_menu_fijo', fijo ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
    procAlternarMenu(true);
    if (!fijo) procProgramarOcultarMenu(1500);
}

function procRenderNav() {
    const nav = document.getElementById('pcNav');
    if (!nav) return;
    const errores = proc.calc ? proc.calc.avisos.filter(a => a.t === 'error').length : 0;
    nav.innerHTML = PROC_SECCIONES.map(([grupo, items]) => `
        <div class="nav-caption">${esc(grupo)}</div>
        ${items.map(([id, ic, label]) => `<a href="#${id}" data-tab="${id}" ${id === proc.tab ? 'aria-current="page"' : ''}>
            <span class="nav-symbol" aria-hidden="true">${ic}</span>${esc(label)}
            ${id === 'dptos' && errores ? `<span class="pc-badge">${errores}</span>` : ''}</a>`).join('')}
    `).join('');
}

async function procCerrarSesion() {
    if (!confirm('¿Cerrar sesión?')) return;
    await procGuardar();
    try { await supabaseClient.auth.signOut(); } catch (e) { console.warn(e); }
    localStorage.removeItem('vss_session');
    window.location.href = '../index.html';
}

function procMostrarTab(id, sinScroll) {
    const todas = PROC_SECCIONES.flatMap(g => g[1]);
    const sec = todas.find(s => s[0] === id) || todas[0];
    proc.tab = sec[0];
    document.querySelectorAll('.tab-content').forEach(t => t.classList.toggle('active', t.id === 'tab-' + proc.tab));
    document.getElementById('pcTitulo').textContent = sec[1] + ' ' + sec[2];
    procRenderNav();
    history.replaceState(null, '', '#' + proc.tab);
    if (!sinScroll) window.scrollTo({ top: 0 });
    if (proc.tab === 'ingreso') procRenderAsistente();
    if (proc.tab === 'historico') procRenderHistorico();
    if (proc.tab === 'documentos') procRenderDocumentos();
    procRenderGraficas();
}

// ==================== HEADER: PERÍODOS ====================
function procRenderSelectorPeriodo() {
    const sel = document.getElementById('pcPeriodo');
    const lista = proc.periodos.some(p => p.periodo === proc.periodo) ? proc.periodos : [...proc.periodos, { periodo: proc.periodo }];
    sel.innerHTML = lista.map(p => `<option value="${esc(p.periodo)}" ${p.periodo === proc.periodo ? 'selected' : ''}>
        ${esc(procNombreMes(p.periodo))}${p.cerrado ? ' 🔒' : ''}</option>`).join('');
    const btn = document.getElementById('pcBtnCerrar');
    btn.textContent = proc.cerrado ? '🔓 Reabrir período' : '🔒 Cerrar período';
    document.body.classList.toggle('pc-cerrado', proc.cerrado);
    procEstadoGuardado('ok');
}

// Arrastre al período siguiente: UIFPP y su costo pasan a UIIPP (el % de avance final pasa a inicial),
// el inventario final de productos terminados pasa a inicial, y los documentos y ventas empiezan vacíos.
function procArrastre(modelo, calc) {
    const nuevo = JSON.parse(JSON.stringify(modelo));
    nuevo.dptos.forEach((d, i) => {
        const r = calc.dptos[i];
        d.uiipp = Math.max(r.uifpp, 0);
        const propios = r.elementos.filter(x => !x.transferido);
        d.elementos.forEach((e, k) => {
            const ce = propios[k];
            e.costo = ce ? Math.round(ce.costo * 100) / 100 : procNum(e.costo);
            e.ciipp = Math.round((ce ? ce.cIF : 0) * 100) / 100;
            e.avII = e.avIF;
        });
        const da = r.elementos.find(x => x.transferido);
        d.ciippAnt = da ? Math.round(da.cIF * 100) / 100 : 0;
        if (i === 0) d.uprod = procNum(d.uprod);
        d.utt = Math.max(procNum(d.utt), 0);
    });
    nuevo.movimientos = [];
    const a = calc.almacen;
    nuevo.almacen = Object.assign({}, modelo.almacen || {}, {
        iiptU: a ? Math.round(a.ifptU * 100) / 100 : 0, iiptC: a ? Math.round(a.ifptC * 100) / 100 : 0, ventas: [] });
    return nuevo;
}

async function procNuevoPeriodo() {
    const ult = proc.periodos.length ? proc.periodos[proc.periodos.length - 1].periodo : proc.periodo;
    const [a, m] = ult.split('-').map(Number);
    const sug = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
    const p = prompt('Nuevo período (AAAA-MM).\nEl inventario final en proceso del período actual pasa como inventario inicial.', sug);
    if (!p) return;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p)) { showAlert('Formato de período inválido. Use AAAA-MM.', 'error'); return; }
    if (proc.periodos.some(x => x.periodo === p)) { await procAbrirPeriodo(p); return; }
    await procGuardar();

    const nuevo = procArrastre(proc.modelo, proc.calc);
    proc.periodo = p;
    proc.modelo = nuevo;
    proc.cerrado = false;
    await procGuardar();
    await procRegistrar('Período creado', 'Arrastre de inventario final en proceso desde ' + procNombreMes(ult));
    proc.dptoActivo = 0;
    procRenderSelectorPeriodo();
    procRecalcular(true);
    showAlert('✅ Período ' + procNombreMes(p) + ' creado con el inventario inicial arrastrado.', 'success');
}

async function procAlternarCierre() {
    if (!proc.cerrado && proc.calc.avisos.some(a => a.t === 'error')) {
        showAlert('No se puede cerrar: hay errores en el plan de cantidades.', 'error');
        return;
    }
    if (!confirm(proc.cerrado ? '¿Reabrir el período para editarlo?' : '¿Cerrar el período? Ya no se podrán editar los datos.')) return;
    proc.cerrado = !proc.cerrado;
    await procGuardar();
    await procRegistrar(proc.cerrado ? 'Período cerrado' : 'Período reabierto', '');
    procRenderSelectorPeriodo();
    procRecalcular(true);
}

function procBloqueado() {
    if (proc.cerrado) showAlert('🔒 El período está cerrado. Reábralo para editar.', 'error');
    return proc.cerrado;
}

// ==================== RENDER GENERAL ====================
function procRenderTodo() {
    procRenderNav();
    procRenderAvisos();
    procRenderDocumentos();
    procRenderAlmacen();
    procRenderEstados();
    procRenderPresupuesto();
    if (proc.tab === 'historico') procRenderHistorico();
    procRenderFlujo();
    procRenderDptosLive();
    procRenderCantidades();
    procRenderUEQ();
    procRenderInforme();
    procRenderAsientos();
    procRenderCasos();
    procRenderGraficas();
    procRenderControl();
    procGuardarResumenAurora();
}

function procRenderAvisos() {
    const a = proc.calc.avisos;
    const html = a.length ? `<div class="pc-avisos">${a.map(x => `<div class="pc-aviso pc-aviso-${x.t}">${x.t === 'error' ? '⛔' : '⚠️'} ${esc(x.m)}</div>`).join('')}</div>` : '';
    document.querySelectorAll('.pc-avisos-slot').forEach(el => el.innerHTML = html);
    const modo = document.getElementById('pcModo');
    modo.innerHTML = proc.modo === 'local'
        ? `<div class="pc-banner">💾 Trabajando en este navegador: falta la tabla <code>proc_modelos</code> en Supabase. Ejecute <code>sistema-costos-conjuntos/sql/proc_schema.sql</code> en el SQL Editor y recargue.</div>` : '';
}

// ==================== TABLERO ====================
function procIrDpto(i) { proc.dptoActivo = i; procRenderDptosForm(); procMostrarTab('dptos'); }

// ==================== FLUJO DEL PROCESO (diagrama de la pizarra) ====================
function procRenderFlujo() {
    const c = proc.calc;
    const el = document.getElementById('pcFlujo');
    const cajas = c.dptos.map((r, i) => {
        const ins = r.elementos.filter(e => !e.transferido).map(e => `<span class="pc-in pc-in-${esc(e.tipo)}">${esc(e.cod)}<b>${pcS(e.costo, 0)}</b></span>`).join('');
        return `
        ${i === 0 ? `<div class="pc-f-entrada"><span>UPROD₁</span><b>${pcN(r.uprod)}</b><small>${esc(r.unidad)}</small><i>→</i></div>` : ''}
        <div class="pc-f-dpto" onclick="procIrDpto(${i})">
            <div class="pc-f-ins">${ins}</div>
            ${r.uag ? `<div class="pc-f-uag">UAg ↓ <b>${pcN(r.uag)}</b></div>` : ''}
            <div class="pc-f-box">
                <div class="pc-f-head"><span class="pc-dnum">${i + 1}</span>${esc(r.nombre)}</div>
                <dl>
                    <dt>UIIPP</dt><dd>${pcN(r.uiipp)}</dd>
                    <dt>UPROD</dt><dd>${pcN(r.uprod)}</dd>
                    <dt>UTNT</dt><dd>${pcN(r.utnt)}</dd>
                    <dt>UIFPP</dt><dd>${pcN(r.uifpp)}</dd>
                </dl>
                <div class="pc-f-cu">CU ${pcCU(r.cuDpto)}<br><small>acumulado ${pcCU(r.cuAcum)}</small></div>
            </div>
            ${r.up ? `<div class="pc-f-up">↓ UP ${pcN(r.up)} <small>${r.anormal ? 'anormal · ' + pcS(r.costoUP, 0) : 'normal'}</small></div>` : '<div class="pc-f-up pc-f-up-0">sin pérdidas</div>'}
        </div>
        <div class="pc-f-flecha"><span>UTT${i + 1}</span><b>${pcN(r.utt)}</b><small>${pcS(r.costoUTT, 0)}</small><i>⟶</i></div>`;
    }).join('');

    const fin = `<div class="pc-f-almacen">🏬 Almacén de productos terminados<b>${pcN(c.unidadesTerminadas)} ${esc(c.ultimo ? c.ultimo.unidad : '')}</b><small>${pcS(c.produccionTerminada)}</small></div>`;
    el.innerHTML = `<div class="pc-flujo">${cajas}${fin}</div>`;

    // Ecuación por departamento (pizarra)
    document.getElementById('pcEcuaciones').innerHTML = c.dptos.map(r => `
        <div class="pc-ecuacion">
            <div class="pc-ec-tit"><span class="pc-dnum">${r.i + 1}</span>${esc(r.nombre)}</div>
            <div class="pc-ec">
                <span>UIIPP<sub>${r.i + 1}</sub><b>${pcN(r.uiipp)}</b></span>+
                <span>UPROD<sub>${r.i + 1}</sub><b>${pcN(r.uprod)}</b></span>+
                <span>UAg<sub>${r.i + 1}</sub><b>${pcN(r.uag)}</b></span>=
                <span class="pc-ec-ut">UTT<sub>${r.i + 1}</sub><b>${pcN(r.utt)}</b></span>+
                <span class="pc-ec-ut">UTNT<sub>${r.i + 1}</sub><b>${pcN(r.utnt)}</b></span>+
                <span>UP<sub>${r.i + 1}</sub><b>${pcN(r.up)}</b></span>+
                <span>UIFPP<sub>${r.i + 1}</sub><b class="${r.uifpp < 0 ? 'pc-neg' : ''}">${pcN(r.uifpp)}</b></span>
            </div>
            <div class="pc-muted pc-ec-nota">UT<sub>${r.i + 1}</sub> = UTT + UTNT = ${pcN(r.ut)} · Total ${pcN(r.porContabilizar)} ${esc(r.unidad)}
                ${r.balanceOk ? '<span class="pc-ok">✔</span>' : '<span class="pc-bad">✖ no cuadra</span>'}</div>
        </div>`).join('');
}

// ==================== DATOS DE PRODUCCIÓN (formulario) ====================
function procCampo(attrs, valor, extra = '') {
    return `<input type="number" step="any" class="pc-in-num" ${attrs} value="${esc(valor)}" oninput="procSetCampo(this)" ${proc.cerrado ? 'disabled' : ''} ${extra}>`;
}

function procRenderDptosForm() {
    const m = proc.modelo;
    if (proc.dptoActivo >= m.dptos.length) proc.dptoActivo = m.dptos.length - 1;
    const i = proc.dptoActivo, d = m.dptos[i];
    const dis = proc.cerrado ? 'disabled' : '';

    document.getElementById('pcMetodo').innerHTML = `
        <label class="pc-radio"><input type="radio" name="pcMet" value="promedio" ${m.metodo !== 'peps' ? 'checked' : ''} ${dis} onchange="procSetMetodo(this.value)"> Promedio ponderado</label>
        <label class="pc-radio"><input type="radio" name="pcMet" value="peps" ${m.metodo === 'peps' ? 'checked' : ''} ${dis} onchange="procSetMetodo(this.value)"> PEPS (primeras entradas, primeras salidas)</label>`;

    document.getElementById('pcChips').innerHTML = m.dptos.map((x, j) => `
        <button class="pc-chip ${j === i ? 'active' : ''}" onclick="proc.dptoActivo=${j}; procRenderDptosForm(); procRenderDptosLive()">
            <span class="pc-dnum">${j + 1}</span>${esc(x.nombre)}</button>${j < m.dptos.length - 1 ? '<span class="pc-chip-arrow">→</span>' : ''}`).join('')
        + `<button class="pc-chip pc-chip-add" onclick="procAgregarDpto()" ${dis}>＋ Departamento</button>`;

    const linkado = i > 0 && d.enlazar;
    const els = d.elementos.map((e, k) => `
        <tr>
            <td><select class="pc-in-sel" data-elem="${k}" data-campo="tipo" onchange="procSetCampo(this)" ${dis}>
                ${['MP', 'MOD', 'CIF'].map(t => `<option ${ (e.tipo || e.cod) === t ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
            <td><input class="pc-in-txt" data-elem="${k}" data-campo="nombre" value="${esc(e.nombre)}" oninput="procSetCampo(this)" ${dis}></td>
            <td>${procDocsDe(m, d, e).n ? `<div class="pc-docs-celda" title="Suma de documentos fuente"><b>${pcS(procDocsDe(m, d, e).total)}</b>
                <a onclick="procIrDocumentos('${esc(d.id)}', '${esc(e.cod)}')">🧾 ${procDocsDe(m, d, e).n} doc.</a></div>`
                : procCampo(`data-elem="${k}" data-campo="costo"`, e.costo)}</td>
            <td>${procCampo(`data-elem="${k}" data-campo="avIF" min="0" max="100"`, +(+e.avIF).toFixed(4))}</td>
            <td>${procCampo(`data-elem="${k}" data-campo="ciipp"`, e.ciipp)}</td>
            <td>${procCampo(`data-elem="${k}" data-campo="avII" min="0" max="100"`, +(+e.avII).toFixed(4))}</td>
            <td class="num" id="pcLiveUEQ${k}"></td>
            <td class="num" id="pcLiveCU${k}"></td>
            <td><button class="pc-x" title="Quitar elemento" onclick="procQuitarElemento(${k})" ${dis}>✕</button></td>
        </tr>`).join('');

    document.getElementById('pcDptoForm').innerHTML = `
        <div class="pc-form-head">
            <div class="form-group pc-grow"><label>Nombre del departamento</label>
                <input class="pc-in-txt" data-campo="nombre" value="${esc(d.nombre)}" oninput="procSetCampo(this)" ${dis}></div>
            <div class="form-group"><label>Unidad de medida</label>
                <input class="pc-in-txt pc-w120" data-campo="unidad" value="${esc(d.unidad)}" oninput="procSetCampo(this)" ${dis}></div>
            <div class="pc-form-tools">
                <button class="btn btn-sm" onclick="procMoverDpto(-1)" ${i === 0 || proc.cerrado ? 'disabled' : ''} title="Mover antes">◀</button>
                <button class="btn btn-sm" onclick="procMoverDpto(1)" ${i === m.dptos.length - 1 || proc.cerrado ? 'disabled' : ''} title="Mover después">▶</button>
                <button class="btn btn-sm btn-danger" onclick="procQuitarDpto()" ${m.dptos.length === 1 || proc.cerrado ? 'disabled' : ''}>🗑 Quitar</button>
            </div>
        </div>

        <div class="pc-grid2">
            <div>
                <h3 class="pc-h3">Unidades por contabilizar</h3>
                <div class="pc-ufila"><label><span>UIIPP<sub>${i + 1}</sub></span><small>Inventario inicial de productos en proceso</small></label>${procCampo('data-campo="uiipp" min="0"', d.uiipp)}</div>
                <div class="pc-ufila"><label><span>UPROD<sub>${i + 1}</sub></span><small>${i === 0 ? 'Unidades iniciadas en el dpto' : 'Unidades recibidas del dpto anterior'}</small></label>
                    ${procCampo('data-campo="uprod" min="0" id="pcUprod"', linkado ? proc.calc.dptos[i].uprod : d.uprod, linkado ? 'readonly' : '')}</div>
                ${i > 0 ? `<label class="pc-check"><input type="checkbox" ${d.enlazar ? 'checked' : ''} ${dis} onchange="procSetEnlazar(this.checked)"> Igual a UTT del dpto anterior</label>` : ''}
                <div class="pc-ufila"><label><span>UAg<sub>${i + 1}</sub></span><small>Unidades agregadas al dpto</small></label>${procCampo('data-campo="uag" min="0"', d.uag)}</div>
                <div class="pc-utotal">Total por contabilizar <b id="pcLivePorC"></b></div>
            </div>
            <div>
                <h3 class="pc-h3">Unidades contabilizadas</h3>
                <div class="pc-ufila"><label><span>UTT<sub>${i + 1}</sub></span><small>Terminadas y transferidas</small></label>${procCampo('data-campo="utt" min="0"', d.utt)}</div>
                <div class="pc-ufila"><label><span>UTNT<sub>${i + 1}</sub></span><small>Terminadas y no transferidas</small></label>${procCampo('data-campo="utnt" min="0"', d.utnt)}</div>
                <div class="pc-ufila"><label><span>UP<sub>${i + 1}</sub></span><small>Unidades perdidas en el dpto</small></label>${procCampo('data-campo="up" min="0"', d.up)}</div>
                <div class="pc-ufila pc-perdida">
                    <select class="pc-in-sel" data-campo="perdida" onchange="procSetCampo(this)" ${dis}>
                        <option value="normal" ${d.perdida !== 'anormal' ? 'selected' : ''}>Pérdida normal (la absorben las unidades buenas)</option>
                        <option value="anormal" ${d.perdida === 'anormal' ? 'selected' : ''}>Pérdida anormal (se carga a gasto)</option>
                    </select>
                    <span>% avance al perderse ${procCampo('data-campo="avPerdida" min="0" max="100"', d.avPerdida, 'style="width:80px"')}</span>
                </div>
                <div class="pc-ufila pc-uifpp"><label><span>UIFPP<sub>${i + 1}</sub></span><small>Inventario final en proceso (calculado)</small></label><b id="pcLiveUIFPP"></b></div>
            </div>
        </div>

        <h3 class="pc-h3">Elementos del costo</h3>
        ${i > 0 ? `<div class="pc-da-fila">
            <span><b>Costo del dpto anterior</b> recibido: <b id="pcLiveDA"></b> · 100% de avance</span>
            <span>Costo del dpto anterior en el inventario inicial ${procCampo('data-campo="ciippAnt" min="0"', d.ciippAnt, 'style="width:130px"')}</span>
        </div>` : ''}
        <div class="table-container"><table class="pc-tabla-form">
            <thead><tr><th>Tipo</th><th>Elemento</th><th>Costo del período</th><th>% avance UIFPP</th>
                <th>Costo en UIIPP</th><th>% avance UIIPP</th><th class="num">UEQ</th><th class="num">CUEQ</th><th></th></tr></thead>
            <tbody>${els}</tbody>
        </table></div>
        <button class="btn btn-sm" onclick="procAgregarElemento()" ${dis}>＋ Elemento de costo</button>`;
    procRenderDptosLive();
}

// Valores calculados dentro del formulario (sin volver a dibujar los inputs para no perder el foco)
function procRenderDptosLive() {
    const r = proc.calc.dptos[proc.dptoActivo];
    if (!r || !document.getElementById('pcLiveUIFPP')) return;
    const set = (id, h) => { const el = document.getElementById(id); if (el) el.innerHTML = h; };
    set('pcLivePorC', pcN(r.porContabilizar) + ' ' + esc(r.unidad));
    set('pcLiveUIFPP', `<span class="${r.uifpp < 0 ? 'pc-neg' : ''}">${pcN(r.uifpp)} ${esc(r.unidad)}</span>`);
    const up = document.getElementById('pcUprod');
    if (up && up.readOnly) up.value = r.uprod;
    const da = r.elementos.find(e => e.transferido);
    if (da) set('pcLiveDA', pcS(da.costo));
    r.elementos.filter(e => !e.transferido).forEach((e, k) => {
        set('pcLiveUEQ' + k, pcN(e.ueq, 2));
        set('pcLiveCU' + k, pcCU(e.cu));
    });
    set('pcDptoResumen', `
        <div class="pc-res-fila"><span>Costo por contabilizar</span><b>${pcS(r.cargo)}</b></div>
        ${r.elementos.map(e => `<div class="pc-res-fila pc-res-el"><span>${esc(e.transferido ? 'Dpto anterior' : e.cod + ' · ' + e.nombre)}</span><b>${pcCU(e.cu)}</b></div>`).join('')}
        <div class="pc-res-fila pc-res-cu"><span>CU del dpto</span><b>${pcCU(r.cuDpto)}</b></div>
        <div class="pc-res-fila pc-res-cu"><span>CU acumulado</span><b>${pcCU(r.cuAcum)}</b></div>
        <div class="pc-res-sep"></div>
        <div class="pc-res-fila"><span>UTT (${pcN(r.utt)})</span><b>${pcS(r.costoUTT)}</b></div>
        ${r.utnt ? `<div class="pc-res-fila"><span>UTNT (${pcN(r.utnt)})</span><b>${pcS(r.costoUTNT)}</b></div>` : ''}
        <div class="pc-res-fila"><span>UIFPP (${pcN(r.uifpp)})</span><b>${pcS(r.costoIF)}</b></div>
        ${r.costoUP ? `<div class="pc-res-fila pc-neg"><span>Pérdida anormal</span><b>${pcS(r.costoUP)}</b></div>` : ''}
        <div class="pc-res-fila pc-res-tot"><span>Total asignado</span><b>${pcS(r.asignado)}</b></div>
        <div class="pc-res-check">${r.balanceOk && Math.abs(r.diferencia) < 0.05 ? '<span class="pc-ok">✔ Unidades y costos cuadran</span>' : '<span class="pc-bad">✖ Revise las unidades</span>'}</div>`);
}

function procSetCampo(el) {
    if (procBloqueado()) return;
    const d = proc.modelo.dptos[proc.dptoActivo];
    const campo = el.dataset.campo;
    const texto = ['nombre', 'unidad', 'perdida', 'tipo'].includes(campo);
    const val = texto ? el.value : procNum(el.value);
    if (el.dataset.elem !== undefined) {
        const e = d.elementos[+el.dataset.elem];
        e[campo] = val;
        if (campo === 'tipo' && ['MP', 'MOD', 'CIF'].includes(e.cod)) e.cod = val;
    } else {
        d[campo] = val;
    }
    const estructura = campo === 'nombre' || campo === 'perdida';
    procRecalcular(false);
    if (estructura) {
        // Actualizar los chips sin re-dibujar los inputs
        document.querySelectorAll('#pcChips .pc-chip')[proc.dptoActivo].innerHTML = `<span class="pc-dnum">${proc.dptoActivo + 1}</span>${esc(d.nombre)}`;
    }
    procProgramarGuardado();
}

function procSetEnlazar(v) {
    if (procBloqueado()) return;
    proc.modelo.dptos[proc.dptoActivo].enlazar = v;
    if (!v) proc.modelo.dptos[proc.dptoActivo].uprod = proc.calc.dptos[proc.dptoActivo].uprod;
    procCambio(true);
}

function procSetMetodo(v) {
    if (procBloqueado()) return;
    proc.modelo.metodo = v;
    procCambio(false);
}

function procAgregarDpto() {
    if (procBloqueado()) return;
    const m = proc.modelo, n = m.dptos.length + 1;
    const prev = m.dptos[m.dptos.length - 1];
    let id = 'D' + n;
    while (m.dptos.some(d => d.id === id)) id = 'D' + Math.floor(Math.random() * 9000 + 1000);
    const ult = proc.calc.ultimo;
    m.dptos.push(procDpto(id, 'Dpto ' + n, { unidad: prev ? prev.unidad : 'unidades', uprod: ult ? ult.utt : 0, utt: ult ? ult.utt : 0,
        elementos: [procElem('MP', 0, 100), procElem('MOD', 0, 50), procElem('CIF', 0, 50)] }));
    proc.dptoActivo = m.dptos.length - 1;
    procCambio(true);
}

function procQuitarDpto() {
    if (procBloqueado()) return;
    const m = proc.modelo;
    if (m.dptos.length === 1) return;
    const d = m.dptos[proc.dptoActivo];
    if (!confirm(`¿Quitar el departamento "${d.nombre}"?`)) return;
    m.dptos.splice(proc.dptoActivo, 1);
    if (m.dptos[0]) m.dptos[0].enlazar = false;
    proc.dptoActivo = Math.max(0, proc.dptoActivo - 1);
    procCambio(true);
}

function procMoverDpto(paso) {
    if (procBloqueado()) return;
    const m = proc.modelo, i = proc.dptoActivo, j = i + paso;
    if (j < 0 || j >= m.dptos.length) return;
    [m.dptos[i], m.dptos[j]] = [m.dptos[j], m.dptos[i]];
    m.dptos[0].enlazar = false;
    proc.dptoActivo = j;
    procCambio(true);
}

function procAgregarElemento() {
    if (procBloqueado()) return;
    const d = proc.modelo.dptos[proc.dptoActivo];
    d.elementos.push({ cod: 'E' + Date.now().toString(36).slice(-4).toUpperCase(), tipo: 'MP', nombre: 'Materiales agregados', costo: 0, avIF: 0, ciipp: 0, avII: 0 });
    procCambio(true);
}

function procQuitarElemento(k) {
    if (procBloqueado()) return;
    const d = proc.modelo.dptos[proc.dptoActivo];
    if (!confirm(`¿Quitar el elemento "${d.elementos[k].nombre}"?`)) return;
    d.elementos.splice(k, 1);
    procCambio(true);
}

// ==================== PLAN DE CANTIDADES ====================
function procRenderCantidades() {
    const c = proc.calc;
    document.getElementById('pcCantidades').innerHTML = c.dptos.map(r => `
        <div class="card pc-card-dpto">
            <h2><span class="pc-dnum">${r.i + 1}</span> ${esc(r.nombre)} <small class="pc-muted">${esc(r.unidad)}</small></h2>
            <div class="pc-plan">
                <table class="pc-plan-t">
                    <thead><tr><th colspan="2">Unidades por contabilizar</th></tr></thead>
                    <tbody>
                        <tr><td>UIIPP · Inventario inicial en proceso</td><td class="num">${pcN(r.uiipp)}</td></tr>
                        <tr><td>UPROD · ${r.i === 0 ? 'Iniciadas en el dpto' : 'Recibidas del dpto anterior'}</td><td class="num">${pcN(r.uprod)}</td></tr>
                        <tr><td>UAg · Agregadas al dpto</td><td class="num">${pcN(r.uag)}</td></tr>
                        <tr class="pc-total"><td>Total</td><td class="num">${pcN(r.porContabilizar)}</td></tr>
                    </tbody>
                </table>
                <div class="pc-plan-eq ${r.balanceOk ? 'ok' : 'bad'}">${r.balanceOk ? '=' : '≠'}</div>
                <table class="pc-plan-t">
                    <thead><tr><th colspan="2">Unidades contabilizadas</th></tr></thead>
                    <tbody>
                        <tr><td>UTT · Terminadas y transferidas</td><td class="num">${pcN(r.utt)}</td></tr>
                        <tr><td>UTNT · Terminadas y no transferidas</td><td class="num">${pcN(r.utnt)}</td></tr>
                        <tr><td>UP · Perdidas (${r.anormal ? 'anormal' : 'normal'})</td><td class="num">${pcN(r.up)}</td></tr>
                        <tr><td>UIFPP · Inventario final en proceso</td><td class="num ${r.uifpp < 0 ? 'pc-neg' : ''}">${pcN(r.uifpp)}</td></tr>
                        <tr class="pc-total"><td>Total</td><td class="num">${pcN(r.utt + r.utnt + r.up + r.uifpp)}</td></tr>
                    </tbody>
                </table>
            </div>
            ${r.uag || (r.up && r.i > 0) ? `<div class="pc-nota">Costo unitario del dpto anterior: recibido ${pcCU(r.cuRecibido || 0)} → ajustado ${pcCU(r.cuAjustado || 0)}
                (${r.uag ? pcN(r.uag) + ' agregadas' : ''}${r.uag && r.up ? ', ' : ''}${r.up ? pcN(r.up) + ' perdidas' : ''}) · ajuste ${pcCU(r.ajuste || 0)} por unidad</div>` : ''}
        </div>`).join('');
}

// ==================== UNIDADES EQUIVALENTES ====================
function procRenderUEQ() {
    const c = proc.calc, peps = c.metodo === 'peps';
    document.getElementById('pcUEQ').innerHTML = c.dptos.map(r => `
        <div class="card pc-card-dpto">
            <h2><span class="pc-dnum">${r.i + 1}</span> ${esc(r.nombre)}</h2>
            <div class="pc-formula">UEQ<sub>${r.i + 1}</sub> = UT<sub>${r.i + 1}</sub>${peps ? ` − %avance × UIIPP<sub>${r.i + 1}</sub>` : ''} + %avance × UIFPP<sub>${r.i + 1}</sub>${r.anormal && r.up ? ` + %avance × UP<sub>${r.i + 1}</sub>` : ''}
                &nbsp;·&nbsp; UT = ${pcN(r.utt)} + ${pcN(r.utnt)} = <b>${pcN(r.ut)}</b></div>
            <div class="table-container"><table>
                <thead><tr><th>Elemento</th><th>Cálculo</th><th class="num">UEQ</th><th class="num">${peps ? 'Costo del período' : 'Costo (UIIPP + período)'}</th><th class="num">CUEQ</th></tr></thead>
                <tbody>${r.elementos.map(e => `<tr>
                    <td><span class="pc-el pc-el-${esc(e.tipo)}">${esc(e.transferido ? 'DA' : e.cod)}</span> ${esc(e.nombre)}</td>
                    <td class="pc-calc">${pcN(r.ut)}${peps && r.uiipp ? ` − ${pcP(e.avII, 2)}×${pcN(r.uiipp)}` : ''} + ${pcP(e.avIF, 2)}×${pcN(r.uifpp)}${e.ueqUP ? ` + ${pcP(e.transferido ? 100 : r.d.avPerdida, 0)}×${pcN(r.up)}` : ''}</td>
                    <td class="num"><b>${pcN(e.ueq, 2)}</b></td>
                    <td class="num">${pcS(e.base)}</td>
                    <td class="num"><b>${pcCU(e.cu)}</b></td></tr>`).join('')}
                    <tr class="pc-total"><td colspan="3">CU<sub>${r.i + 1}</sub> del departamento ${r.i > 0 ? '(sin dpto anterior)' : ''}</td><td class="num">${pcS(r.costoPeriodo)}</td><td class="num">${pcCU(r.cuDpto)}</td></tr>
                    ${r.i > 0 ? `<tr class="pc-total"><td colspan="4">Costo unitario acumulado</td><td class="num">${pcCU(r.cuAcum)}</td></tr>` : ''}
                </tbody></table></div>
            ${!r.anormal && r.up ? `<div class="pc-nota">Las ${pcN(r.up)} unidades perdidas son <b>normales</b>: no entran a UEQ y su costo (≈ ${pcS(r.costoNormal)}) lo absorben las unidades buenas.</div>` : ''}
        </div>`).join('') + `
        <div class="card pc-cu-total">
            <span>Costo total unitario = Σ CU<sub>i</sub> = ${c.dptos.map(r => pcCU(r.cuDpto)).join(' + ')}</span>
            <b>${pcCU(c.sumaCU)}</b>
        </div>`;
}

// ==================== INFORME DE COSTOS DE PRODUCCIÓN ====================
function procInformeDpto(r) {
    const peps = proc.calc.metodo === 'peps';
    const da = r.elementos.find(e => e.transferido);
    const propios = r.elementos.filter(e => !e.transferido);
    const fila = (txt, val, cls = '') => `<tr class="${cls}"><td>${txt}</td><td class="num">${val}</td></tr>`;
    return `
    <div class="card pc-informe">
        <div class="pc-inf-head">
            <div><div class="pc-muted">${esc(proc.modelo.empresa || 'VSS S.A.C.')} · Informe de costos de producción</div>
                <h2><span class="pc-dnum">${r.i + 1}</span> ${esc(r.nombre)}</h2></div>
            <div class="pc-muted">${esc(procNombreMes(proc.periodo))} · ${peps ? 'PEPS' : 'Promedio ponderado'}</div>
        </div>
        <div class="pc-inf-grid">
            <div>
                <h3 class="pc-h3">I. Cantidades (${esc(r.unidad)})</h3>
                <table class="pc-mini">
                    ${fila('Inventario inicial en proceso (UIIPP)', pcN(r.uiipp))}
                    ${fila(r.i === 0 ? 'Iniciadas (UPROD)' : 'Recibidas del dpto anterior (UPROD)', pcN(r.uprod))}
                    ${fila('Agregadas (UAg)', pcN(r.uag))}
                    ${fila('Unidades por contabilizar', pcN(r.porContabilizar), 'pc-total')}
                    ${fila('Terminadas y transferidas (UTT)', pcN(r.utt))}
                    ${fila('Terminadas y no transferidas (UTNT)', pcN(r.utnt))}
                    ${fila(`Perdidas ${r.anormal ? 'anormales' : 'normales'} (UP)`, pcN(r.up))}
                    ${fila('Inventario final en proceso (UIFPP)', pcN(r.uifpp))}
                    ${fila('Unidades contabilizadas', pcN(r.utt + r.utnt + r.up + r.uifpp), 'pc-total')}
                </table>
            </div>
            <div>
                <h3 class="pc-h3">II. Costos por contabilizar</h3>
                <table class="pc-mini">
                    <thead><tr><th></th><th class="num">Total</th><th class="num">UEQ</th><th class="num">CUEQ</th></tr></thead>
                    ${da ? `
                    ${da.ciipp ? `<tr><td>Costo del dpto anterior · inventario inicial</td><td class="num">${pcS(da.ciipp)}</td><td></td><td></td></tr>` : ''}
                    <tr><td>Costo del dpto anterior · recibido</td><td class="num">${pcS(da.costo)}</td><td class="num">${pcN(r.uprod)}</td><td class="num">${pcCU(r.cuRecibido)}</td></tr>
                    ${Math.abs(r.ajuste) > 1e-9 ? `<tr class="pc-ajuste"><td>Ajuste por unidades ${r.uag ? 'agregadas' : ''}${r.uag && r.up && !r.anormal ? ' y ' : ''}${r.up && !r.anormal ? 'perdidas' : ''}${!r.uag && !(r.up && !r.anormal) ? 'iniciales' : ''}</td><td></td><td></td><td class="num">${pcCU(r.ajuste)}</td></tr>` : ''}
                    <tr class="pc-sub-tot"><td>Costo del dpto anterior ajustado</td><td class="num">${pcS(da.base)}</td><td class="num">${pcN(da.ueq, 2)}</td><td class="num">${pcCU(da.cu)}</td></tr>` : ''}
                    ${propios.map(e => `<tr><td>${esc(e.cod)} · ${esc(e.nombre)}${e.ciipp ? ` <small class="pc-muted">(IIPP ${pcS(e.ciipp)} + período ${pcS(e.costo)})</small>` : ''}</td>
                        <td class="num">${pcS(e.cargo)}</td><td class="num">${pcN(e.ueq, 2)}</td><td class="num">${pcCU(e.cu)}</td></tr>`).join('')}
                    <tr class="pc-total"><td>Total</td><td class="num">${pcS(r.cargo)}</td><td></td><td class="num">${pcCU(r.cuAcum)}</td></tr>
                </table>
            </div>
        </div>
        <h3 class="pc-h3">III. Costos contabilizados</h3>
        <table class="pc-mini pc-inf-asig">
            <tr><td>Terminadas y transferidas · ${pcN(r.utt)} × ${pcCU(r.cuUTT)}</td><td class="num"><b>${pcS(r.costoUTT)}</b></td></tr>
            ${r.utnt ? `<tr><td>Terminadas y no transferidas · ${pcN(r.utnt)} × ${pcCU(r.utnt ? r.costoUTNT / r.utnt : 0)}</td><td class="num"><b>${pcS(r.costoUTNT)}</b></td></tr>` : ''}
            ${r.costoUP ? `<tr><td>Pérdida anormal (gasto del período)</td><td class="num"><b>${pcS(r.costoUP)}</b></td></tr>` : ''}
            <tr><td>Inventario final en proceso</td><td class="num"><b>${pcS(r.costoIF)}</b></td></tr>
            ${r.elementos.filter(e => e.cIF).map(e => `<tr class="pc-indent"><td>${esc(e.transferido ? 'Dpto anterior' : e.cod)} · ${pcN(r.uifpp)} × ${pcP(e.avIF, 2)} × ${pcCU(e.cu)}</td><td class="num">${pcS(e.cIF)}</td></tr>`).join('')}
            <tr class="pc-total"><td>Total costos contabilizados</td><td class="num">${pcS(r.asignado)}</td></tr>
            <tr class="${Math.abs(r.diferencia) < 0.05 ? 'pc-ok-row' : 'pc-bad-row'}"><td>Comprobación: por contabilizar − contabilizados</td><td class="num">${pcS(r.diferencia)}</td></tr>
        </table>
    </div>`;
}

function procRenderInforme() {
    document.getElementById('pcInforme').innerHTML = proc.calc.dptos.map(procInformeDpto).join('');
}

// ==================== ASIENTOS Y MAYOR ====================
function procRenderAsientos() {
    const as = procAsientos();
    let td = 0, th = 0;
    document.getElementById('pcAsientos').innerHTML = '<thead><tr><th>Cuenta</th><th>Denominación</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead>' + as.map(a => {
        const sd = a.debe.reduce((s, x) => s + x[2], 0), sh = a.haber.reduce((s, x) => s + x[2], 0);
        td += sd; th += sh;
        return `<tbody class="pc-asiento">
            <tr class="pc-as-n"><td colspan="4">Asiento ${a.n} — ${esc(a.glosa)}</td></tr>
            ${a.debe.map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td><td class="num">${pcS(x[2])}</td><td></td></tr>`).join('')}
            ${a.haber.map(x => `<tr><td class="pc-indent">${esc(x[0])}</td><td class="pc-indent">${esc(x[1])}</td><td></td><td class="num">${pcS(x[2])}</td></tr>`).join('')}
        </tbody>`;
    }).join('') + `<tbody><tr class="pc-total"><td colspan="2">Totales</td><td class="num">${pcS(td)}</td><td class="num">${pcS(th)}</td></tr></tbody>`;

    // Mayor de productos en proceso por departamento (cuenta T)
    document.getElementById('pcMayor').innerHTML = proc.calc.dptos.map(r => `
        <div class="pc-t">
            <div class="pc-t-head">23.${r.i + 1} Productos en proceso – ${esc(r.nombre)}</div>
            <div class="pc-t-body">
                <div><div class="pc-t-sub">Debe</div>
                    <div class="pc-t-row"><span>Saldo inicial</span><b>${pcS(r.ciippTotal)}</b></div>
                    ${r.costoRecibido ? `<div class="pc-t-row"><span>Recibido dpto anterior</span><b>${pcS(r.costoRecibido)}</b></div>` : ''}
                    ${r.elementos.filter(e => !e.transferido && e.costo).map(e => `<div class="pc-t-row"><span>${esc(e.cod)}</span><b>${pcS(e.costo)}</b></div>`).join('')}
                </div>
                <div><div class="pc-t-sub">Haber</div>
                    <div class="pc-t-row"><span>Transferido (UTT)</span><b>${pcS(r.costoUTT)}</b></div>
                    ${r.costoUP ? `<div class="pc-t-row"><span>Pérdida anormal</span><b>${pcS(r.costoUP)}</b></div>` : ''}
                </div>
            </div>
            <div class="pc-t-saldo"><span>Saldo final (UIFPP ${pcS(r.costoIF)}${r.costoUTNT ? ' + UTNT ' + pcS(r.costoUTNT) : ''})</span><b>${pcS(r.cargo - r.costoUTT - r.costoUP)}</b></div>
        </div>`).join('');
}

// ==================== CASOS Y PERÍODOS ====================
function procRenderCasos() {
    document.getElementById('pcCasos').innerHTML = Object.entries(PROC_CASOS).map(([k, c]) => `
        <div class="pc-caso ${proc.modelo.caso === k ? 'active' : ''}">
            <div class="pc-caso-tit">${esc(c.nombre)}</div>
            <div class="pc-muted">${esc(c.descripcion)}</div>
            <button class="btn btn-sm ${proc.modelo.caso === k ? '' : 'btn-primary'}" onclick="procCargarCaso('${k}')" ${proc.cerrado ? 'disabled' : ''}>
                ${proc.modelo.caso === k ? '↺ Restablecer' : 'Cargar en ' + esc(procNombreMes(proc.periodo))}</button>
        </div>`).join('');

    document.getElementById('pcPeriodos').innerHTML = proc.periodos.map(p => `
        <tr class="${p.periodo === proc.periodo ? 'pc-sel' : ''}">
            <td><b>${esc(procNombreMes(p.periodo))}</b></td>
            <td>${esc((PROC_CASOS[p.caso] || {}).nombre || (p.caso === 'manual' ? 'Ingreso manual (asistente)' : p.caso || '—'))}</td>
            <td>${p.cerrado ? '<span class="pc-tag">🔒 Cerrado</span>' : '<span class="pc-tag pc-tag-ok">Abierto</span>'}</td>
            <td class="pc-muted">${p.updated_at ? new Date(p.updated_at).toLocaleString('es-PE') : ''}</td>
            <td>${p.periodo === proc.periodo ? '<span class="pc-muted">actual</span>' : `<button class="btn btn-sm" onclick="procAbrirPeriodo('${esc(p.periodo)}')">Abrir</button>`}</td>
        </tr>`).join('');

    document.getElementById('pcBitacora').innerHTML = proc.bitacora.slice(0, 30).map(b => `
        <tr><td class="pc-muted">${b.created_at ? new Date(b.created_at).toLocaleString('es-PE') : ''}</td>
            <td>${esc(procNombreMes(b.periodo))}</td><td><b>${esc(b.accion)}</b></td><td>${esc(b.detalle || '')}</td><td class="pc-muted">${esc(b.usuario || '')}</td></tr>`).join('')
        || '<tr><td colspan="5" class="pc-muted">Sin movimientos.</td></tr>';
}

async function procCargarCaso(k) {
    if (procBloqueado()) return;
    if (!confirm(`¿Reemplazar los datos de ${procNombreMes(proc.periodo)} por el caso "${PROC_CASOS[k].nombre}"?`)) return;
    proc.modelo = PROC_CASOS[k].crear();
    proc.modelo.caso = k;
    proc.dptoActivo = 0;
    procRecalcular(true);
    await procGuardar();
    await procRegistrar('Caso cargado', PROC_CASOS[k].nombre);
    procRenderCasos();
    showAlert('✅ Caso cargado: ' + PROC_CASOS[k].nombre, 'success');
}

// ==================== GRÁFICAS ====================
function procChart(id, config) {
    const canvas = document.getElementById(id);
    if (!canvas || typeof Chart === 'undefined') return;
    if (proc.charts[id] && proc.charts[id].canvas === canvas) {
        proc.charts[id].data = config.data;
        proc.charts[id].update('none');
        return;
    }
    if (proc.charts[id]) proc.charts[id].destroy();
    proc.charts[id] = new Chart(canvas, config);
}

let procTimerGraf = null;
function procRenderGraficas() {
    clearTimeout(procTimerGraf);
    procTimerGraf = setTimeout(procDibujarGraficas, 120);
}

function procDibujarGraficas() {
    if (!proc.calc) return;
    if (proc.tab === 'presupuesto') procDibujarPresupuesto();
    if (proc.tab === 'historico') procDibujarHistorico();
}

// ==================== EXPORTAR A EXCEL ====================
function procExportarExcel() {
    if (typeof XLSX === 'undefined') { showAlert('No se cargó la librería de Excel.', 'error'); return; }
    const c = proc.calc, wb = XLSX.utils.book_new();
    const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 10000) / 10000;
    const hoja = (nombre, filas, anchos) => {
        const ws = XLSX.utils.aoa_to_sheet(filas);
        ws['!cols'] = (anchos || []).map(w => ({ wch: w }));
        XLSX.utils.book_append_sheet(wb, ws, nombre.slice(0, 31));
    };
    const enc = [[proc.modelo.empresa || 'VSS S.A.C.'], ['Período', procNombreMes(proc.periodo), 'Método', c.metodo === 'peps' ? 'PEPS' : 'Promedio ponderado'], []];

    hoja('Plan de cantidades', [...enc,
        ['Departamento', 'Unidad', 'UIIPP', 'UPROD', 'UAg', 'Por contabilizar', 'UTT', 'UTNT', 'UP', 'Tipo pérdida', 'UIFPP', 'Contabilizadas'],
        ...c.dptos.map(r => [r.nombre, r.unidad, r.uiipp, r.uprod, r.uag, r.porContabilizar, r.utt, r.utnt, r.up, r.anormal ? 'anormal' : 'normal', r.uifpp, r.utt + r.utnt + r.up + r.uifpp])],
        [30, 10, 12, 12, 10, 16, 12, 10, 10, 12, 12, 14]);

    hoja('Unidades equivalentes', [...enc,
        ['Departamento', 'Elemento', 'UT', '% avance UIIPP', '% avance UIFPP', 'UIFPP', 'UEQ', 'Costo', 'CUEQ'],
        ...c.dptos.flatMap(r => [
            ...r.elementos.map(e => [r.nombre, e.transferido ? 'Dpto anterior' : e.cod + ' · ' + e.nombre, r.ut, e.avII / 100, e.avIF / 100, r.uifpp, r2(e.ueq), r2(e.base), r4(e.cu)]),
            [r.nombre, 'CU del dpto / acumulado', '', '', '', '', '', r4(r.cuDpto), r4(r.cuAcum)], []]),
        ['Costo total unitario Σ CUᵢ', '', '', '', '', '', '', '', r4(c.sumaCU)]],
        [30, 34, 10, 14, 14, 10, 12, 14, 12]);

    c.dptos.forEach(r => {
        const da = r.elementos.find(e => e.transferido);
        hoja('Informe ' + (r.i + 1) + ' ' + r.nombre.replace(/[\\/?*[\]:]/g, ''), [...enc,
            ['INFORME DE COSTOS DE PRODUCCIÓN', r.nombre], [],
            ['I. CANTIDADES'], ['UIIPP', r.uiipp], ['UPROD', r.uprod], ['UAg', r.uag], ['Por contabilizar', r.porContabilizar],
            ['UTT', r.utt], ['UTNT', r.utnt], ['UP', r.up], ['UIFPP', r.uifpp], [],
            ['II. COSTOS POR CONTABILIZAR', 'Total', 'UEQ', 'CUEQ'],
            ...(da ? [['Dpto anterior · inventario inicial', r2(da.ciipp)], ['Dpto anterior · recibido', r2(da.costo), r.uprod, r4(r.cuRecibido)],
                      ['Ajuste por unidades agregadas/perdidas', '', '', r4(r.ajuste)], ['Dpto anterior ajustado', r2(da.base), r2(da.ueq), r4(da.cu)]] : []),
            ...r.elementos.filter(e => !e.transferido).map(e => [e.cod + ' · ' + e.nombre, r2(e.cargo), r2(e.ueq), r4(e.cu)]),
            ['Total', r2(r.cargo), '', r4(r.cuAcum)], [],
            ['III. COSTOS CONTABILIZADOS'], ['Terminadas y transferidas', r2(r.costoUTT)], ['Terminadas y no transferidas', r2(r.costoUTNT)],
            ['Pérdida anormal', r2(r.costoUP)], ['Inventario final en proceso', r2(r.costoIF)], ['Total', r2(r.asignado)]],
            [40, 16, 12, 12]);
    });

    procExcelERP(hoja, enc, r2, r4);

    hoja('Asientos', [...enc, ['N°', 'Glosa', 'Cuenta', 'Denominación', 'Debe', 'Haber'],
        ...procAsientos().flatMap(a => [
            ...a.debe.map((x, j) => [j ? '' : a.n, j ? '' : a.glosa, x[0], x[1], r2(x[2]), '']),
            ...a.haber.map(x => ['', '', x[0], x[1], '', r2(x[2])])])],
        [5, 50, 8, 44, 14, 14]);

    XLSX.writeFile(wb, `costos-por-proceso-${proc.periodo}.xlsx`);
}

// Resumen para Aurora (asistente)
function procGuardarResumenAurora() {
    try {
        const c = proc.calc;
        localStorage.setItem('aurora_proc', JSON.stringify({
            periodo: proc.periodo, metodo: c.metodo, costoPeriodo: c.costoPeriodo, produccionTerminada: c.produccionTerminada,
            cuTotal: c.cuTotal, ifpp: c.ifpp, perdidaAnormal: c.perdidaAnormal,
            dptos: c.dptos.map(r => ({ nombre: r.nombre, utt: r.utt, uifpp: r.uifpp, cu: r.cuDpto, costoUTT: r.costoUTT }))
        }));
    } catch (e) { /* sin almacenamiento */ }
}

window.addEventListener('beforeunload', () => { if (procTimerGuardar) procGuardar(); });
