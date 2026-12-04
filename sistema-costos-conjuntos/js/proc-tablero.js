// ==================== TABLERO DE CONTROL (pantalla completa) ====================
// Cinco vistas: Resumen ejecutivo · Producción · Costos · Rentabilidad · Control y auditoría.
// Compara contra otro período (por defecto el anterior), muestra tendencias de todos los períodos guardados,
// genera hallazgos automáticos y cada número con data-traza abre su trazabilidad (procTraza en proc-control.js).

const PROC_CTL_VISTAS = [
    ['solucion', '✍', 'Solución paso a paso'],
    ['resumen', '◉', 'Resumen ejecutivo'],
    ['produccion', '🏭', 'Producción'],
    ['costos', '💲', 'Costos'],
    ['rentabilidad', '💰', 'Rentabilidad'],
    ['control', '🛡️', 'Control y auditoría']
];

// [clave de traza, etiqueta, valor, formato, subtítulo, color, sentido: +1 más es mejor · −1 menos es mejor · 0 neutro]
const PROC_CTL_KPIS = [
    ['terminada', 'Producción terminada', c => c.produccionTerminada, 'S', c => `${pcN(c.unidadesTerminadas)} ${c.ultimo ? c.ultimo.unidad : ''} al almacén`, '#087565', +1],
    ['cu', 'Costo unitario total', c => c.cuTotal, 'CU', c => `Σ CUᵢ ${pcCU(c.sumaCU)}`, '#E30613', -1],
    ['costoPeriodo', 'Costos del período', c => c.costoPeriodo, 'S', c => `+ inventario inicial ${pcS(c.ciipp, 0)}`, '#1765bc', 0],
    ['ifpp', 'Inventario final en proceso', c => c.ifpp, 'S', c => `${pcN(c.dptos.reduce((s, r) => s + Math.max(r.uifpp, 0), 0))} en proceso`, '#F58220', 0],
    ['ventas', 'Ventas netas', c => c.almacen.ventasS, 'S', c => `${pcN(c.almacen.ventasU)} vendidos`, '#1765bc', +1],
    ['utilBruta', 'Utilidad bruta', c => c.almacen.utilBruta, 'S', c => `margen ${pcP(c.almacen.ventasS ? c.almacen.utilBruta / c.almacen.ventasS * 100 : 0)}`, '#087565', +1],
    ['utilOper', 'Utilidad operativa', c => c.almacen.utilOper, 'S', c => `margen ${pcP(c.almacen.ventasS ? c.almacen.utilOper / c.almacen.ventasS * 100 : 0)}`, '#0e9aa7', +1],
    ['perdida', 'Pérdida anormal', c => c.perdidaAnormal, 'S', c => `normal absorbida ${pcS(c.costoNormal, 0)}`, '#7c3aed', -1]
];

const PROC_CTL_NODOS = { MP: '#1765bc', MOD: '#E30613', CIF: '#F58220', IIPP: '#64748b', IFPP: '#f59e0b', UTNT: '#3b82f6', PERD: '#b00510',
                         ALM: '#087565', IIPT: '#64748b', CV: '#0e9aa7', IFPT: '#16a34a' };

proc.ctlVista = 'solucion';
proc.ctlComp = null;

// ==================== DATOS DERIVADOS ====================
// Estructura del costo unitario final: cuánto aporta cada dpto × elemento a una unidad terminada.
// El costo del dpto anterior se reparte según la estructura con la que llegó.
function procEstructuraCU(c) {
    let prev = null;
    return c.dptos.map(r => {
        const comp = {};
        r.elementos.forEach(e => {
            if (e.transferido) {
                const tot = prev ? Object.values(prev).reduce((a, b) => a + b, 0) : 0;
                if (tot > 0) Object.entries(prev).forEach(([k, v]) => { comp[k] = (comp[k] || 0) + e.cu * v / tot; });
            } else {
                const k = r.i + '|' + (['MP', 'MOD', 'CIF'].includes(e.tipo) ? e.tipo : 'CIF');
                comp[k] = (comp[k] || 0) + e.cu;
            }
        });
        prev = comp;
        return comp;
    });
}

// Serie de todos los períodos hasta el actual (con el cálculo vigente del período abierto)
function procCtlSerie() {
    const H = (proc.historico || []).filter(h => h.periodo <= proc.periodo).map(h => h.periodo === proc.periodo ? { ...h, m: proc.modelo, c: proc.calc } : h);
    if (!H.some(h => h.periodo === proc.periodo)) H.push({ periodo: proc.periodo, m: proc.modelo, c: proc.calc, cerrado: proc.cerrado });
    return H.sort((a, b) => a.periodo.localeCompare(b.periodo));
}

function procCtlComparado() {
    const H = proc.historico || [];
    if (proc.ctlComp === '') return null;
    let p = proc.ctlComp && H.find(h => h.periodo === proc.ctlComp && h.periodo !== proc.periodo);
    if (!p) p = H.filter(h => h.periodo < proc.periodo).pop();
    return p || null;
}

function procCtlIndicadores(c, m) {
    const totCont = c.dptos.reduce((s, r) => s + r.porContabilizar, 0), totUP = c.dptos.reduce((s, r) => s + r.up, 0);
    const F = procPresupuestoFilas(m, c), presu = F.reduce((s, f) => s + f.presu, 0), real = F.reduce((s, f) => s + f.real, 0);
    const ctl = procControles(c, m), a = c.almacen;
    return {
        merma: totCont ? totUP / totCont * 100 : 0,
        rendimiento: totCont ? 100 - totUP / totCont * 100 : 0,
        margenBruto: a.ventasS ? a.utilBruta / a.ventasS * 100 : 0,
        margenOper: a.ventasS ? a.utilOper / a.ventasS * 100 : 0,
        presu, real, cumplimiento: real ? presu / real * 100 : 0, varPresu: real - presu,
        ctl, ctlOk: ctl.filter(x => x.ok).length,
        diasInv: a.ventasU ? a.ifptU / (a.ventasU / 30) : 0
    };
}

// Hallazgos automáticos: qué cambió, por qué y dónde mirar
function procCtlHallazgos(c, m, comp) {
    const out = [], I = procCtlIndicadores(c, m), a = c.almacen, u = c.ultimo ? c.ultimo.unidad : '';
    const nomD = i => c.dptos[i] ? c.dptos[i].nombre : 'Dpto ' + (i + 1);
    if (comp) {
        const d = c.cuTotal - comp.c.cuTotal, dp = comp.c.cuTotal ? d / comp.c.cuTotal * 100 : 0;
        const ea = procEstructuraCU(c).pop() || {}, eb = procEstructuraCU(comp.c).pop() || {};
        const difs = [...new Set([...Object.keys(ea), ...Object.keys(eb)])].map(k => [k, (ea[k] || 0) - (eb[k] || 0)]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
        const [k, v] = difs[0] || ['', 0];
        const [di, t] = k.split('|');
        out.push({ tono: Math.abs(dp) < 0.5 ? 'info' : dp > 0 ? 'bad' : 'ok', icono: dp > 0 ? '📈' : '📉', traza: 'cu',
            texto: `El costo unitario ${Math.abs(dp) < 0.05 ? 'se mantuvo' : dp > 0 ? 'subió' : 'bajó'} <b>${pcP(Math.abs(dp), 2)}</b> frente a ${esc(procNombreMes(comp.periodo))} (${pcCU(comp.c.cuTotal)} → ${pcCU(c.cuTotal)}).`
                + (k ? ` El mayor cambio viene de <b>${esc(t)} de ${esc(nomD(+di))}</b>: ${v > 0 ? 'aumentó' : 'bajó'} ${pcCU(Math.abs(v))} por unidad.` : '') });
        const dv = a.ventasS - comp.c.almacen.ventasS;
        if (comp.c.almacen.ventasS) out.push({ tono: dv >= 0 ? 'ok' : 'warn', icono: '💰', traza: 'ventas',
            texto: `Las ventas ${dv >= 0 ? 'crecieron' : 'cayeron'} <b>${pcP(Math.abs(dv / comp.c.almacen.ventasS * 100))}</b> (${pcS(Math.abs(dv), 0)}) y el margen bruto pasó de ${pcP(procCtlIndicadores(comp.c, comp.m).margenBruto)} a <b>${pcP(I.margenBruto)}</b>.` });
    }
    const F = procPresupuestoFilas(m, c).flatMap(f => f.els.filter(x => x.presu).map(x => ({ ...x, r: f.r })));
    const peor = F.sort((x, y) => y.varP - x.varP)[0];
    if (peor && peor.varP > 0) out.push({ tono: peor.varP > 5 ? 'bad' : 'warn', icono: '🎯', traza: 'presu',
        texto: `Mayor desvío presupuestal: <b>${esc(peor.e.cod)} en ${esc(peor.r.nombre)}</b>, ${pcS(peor.varS, 0)} sobre lo presupuestado (+${pcP(peor.varP)}).` });
    else if (F.length) out.push({ tono: 'ok', icono: '🎯', traza: 'presu', texto: 'Todos los elementos del costo están dentro del presupuesto.' });
    c.dptos.filter(r => r.costoUP > 0).forEach(r => out.push({ tono: 'bad', icono: '⚠️', traza: 'perdida',
        texto: `Pérdida anormal en <b>${esc(r.nombre)}</b>: ${pcN(r.up)} ${esc(r.unidad)} perdidos cuestan <b>${pcS(r.costoUP)}</b>, que van directo a gastos del período.` }));
    const peorMerma = c.dptos.slice().sort((x, y) => y.up / (y.porContabilizar || 1) - x.up / (x.porContabilizar || 1))[0];
    if (peorMerma && peorMerma.up) out.push({ tono: 'info', icono: '🧪', traza: `dpto:${peorMerma.i}:uifpp`,
        texto: `La mayor merma está en <b>${esc(peorMerma.nombre)}</b>: ${pcP(peorMerma.up / peorMerma.porContabilizar * 100, 2)} de sus unidades (${peorMerma.anormal ? 'anormal' : 'normal'}).` });
    if (a.ventasU) out.push({ tono: I.diasInv > 10 ? 'warn' : 'ok', icono: '🏬', traza: 'costoVentas',
        texto: `El inventario de productos terminados (${pcN(a.ifptU)} ${esc(u)}) cubre <b>${pcN(I.diasInv, 1)} días</b> de venta.` });
    out.push({ tono: I.ctlOk === I.ctl.length ? 'ok' : 'bad', icono: I.ctlOk === I.ctl.length ? '✅' : '⛔', traza: null,
        texto: I.ctlOk === I.ctl.length ? `Los <b>${I.ctl.length} controles de cuadre</b> están correctos: unidades, costos, transferencias, almacén y libro diario.`
                                        : `<b>${I.ctl.length - I.ctlOk} control(es) de cuadre fallan</b>. Revise la vista Control y auditoría.` });
    return out;
}

// ==================== ABRIR / CERRAR ====================
async function procAbrirControl() {
    let ov = document.getElementById('pcControl');
    if (!ov) {
        document.body.insertAdjacentHTML('beforeend', '<div id="pcControl" class="pc-ctl" role="dialog" aria-modal="true" aria-label="Tablero de control"></div>');
        ov = document.getElementById('pcControl');
        ov.addEventListener('click', e => {
            const t = e.target.closest('[data-traza]');
            if (t && t.dataset.traza) procTrazaMostrar(t.dataset.traza);
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && ov.classList.contains('abierto') && !document.fullscreenElement) procCerrarControl(); });
    }
    ov.classList.add('abierto');
    document.body.classList.add('pc-ctl-on');
    try { if (ov.requestFullscreen && !document.fullscreenElement) ov.requestFullscreen().catch(() => {}); } catch (e) { /* sin pantalla completa */ }
    if (location.hash !== '#control') history.replaceState(null, '', '#control');
    procRenderControl();
    if (!proc.historico) { try { await procCargarHistorico(); } catch (e) { console.warn(e); } procRenderControl(); }
}

function procCerrarControl() {
    const ov = document.getElementById('pcControl');
    if (!ov) return;
    ov.classList.remove('abierto');
    document.body.classList.remove('pc-ctl-on');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    procCtlDestruirGraficas();
    history.replaceState(null, '', '#' + proc.tab);
}

function procAlternarPantallaCompleta() {
    const ov = document.getElementById('pcControl');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (ov && ov.requestFullscreen) ov.requestFullscreen().catch(() => {});
}

function procCtlDestruirGraficas() {
    Object.keys(proc.charts).filter(k => k.startsWith('pcCtl')).forEach(k => { try { proc.charts[k].destroy(); } catch (e) { /* ya destruida */ } delete proc.charts[k]; });
}

function procCtlVista(v) { proc.ctlVista = v; procTrazaCerrar(); procRenderControl(); document.querySelector('.pc-ctl-main').scrollTop = 0; }
function procCtlSetComp(v) { proc.ctlComp = v; procRenderControl(); }

// ==================== RENDER ====================
function procRenderControl() {
    const ov = document.getElementById('pcControl');
    if (!ov || !ov.classList.contains('abierto')) return;
    const c = proc.calc, m = proc.modelo, I = procCtlIndicadores(c, m), comp = procCtlComparado();
    const per = proc.periodos.find(p => p.periodo === proc.periodo) || {};
    const caso = (PROC_CASOS[m.caso] || {}).nombre || (m.caso === 'manual' ? 'Ingreso manual' : m.caso || '—');
    const traza = document.getElementById('pcTraza');
    const trazaAbierta = traza && traza.classList.contains('abierto') ? traza.innerHTML : '';
    procCtlDestruirGraficas();

    const vista = { solucion: procCtlSolucion, resumen: procCtlResumen, produccion: procCtlProduccion, costos: procCtlCostos, rentabilidad: procCtlRentabilidad, control: procCtlControl }[proc.ctlVista] || procCtlResumen;
    ov.innerHTML = `
    <div class="pc-ctl-top">
        <div class="pc-ctl-marca"><span>⚙️</span><div><b>Tablero de control · Costos por proceso</b>
            <small>${esc(m.empresa || 'VSS S.A.C.')} · ${m.metodo === 'peps' ? 'PEPS' : 'Promedio ponderado'} · ${esc(caso)}</small></div></div>
        <div class="pc-ctl-filtros">
            <label>Período<select onchange="procAbrirPeriodo(this.value)">${proc.periodos.map(p => `<option value="${esc(p.periodo)}" ${p.periodo === proc.periodo ? 'selected' : ''}>${esc(procNombreMes(p.periodo))}${p.cerrado ? ' 🔒' : ''}</option>`).join('')}</select></label>
            <label>Comparar con<select onchange="procCtlSetComp(this.value)">
                <option value="" ${proc.ctlComp === '' ? 'selected' : ''}>— sin comparar —</option>
                ${(proc.historico || []).filter(h => h.periodo !== proc.periodo).map(h => `<option value="${esc(h.periodo)}" ${comp && comp.periodo === h.periodo ? 'selected' : ''}>${esc(procNombreMes(h.periodo))}</option>`).join('')}</select></label>
        </div>
        <div class="pc-ctl-meta">
            <span class="pc-ctl-sello ${I.ctlOk === I.ctl.length ? 'ok' : 'bad'}">${I.ctlOk === I.ctl.length ? '✔' : '✖'} ${I.ctlOk}/${I.ctl.length} controles</span>
            <span class="pc-ctl-sello">${proc.cerrado ? '🔒 Cerrado' : '✎ Abierto'}</span>
            <span class="pc-ctl-sello" title="Última vez guardado">🕒 ${per.updated_at ? new Date(per.updated_at).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</span>
            <button class="pc-ctl-btn" onclick="procCtlGlosario()" title="Qué significa cada sigla">📖 Glosario</button>
            <button class="pc-ctl-btn" onclick="procAlternarPantallaCompleta()" title="Pantalla completa">⛶</button>
            <button class="pc-ctl-btn" onclick="procExportarExcel()" title="Exportar a Excel">📊</button>
            <button class="pc-ctl-btn" onclick="window.print()" title="Imprimir">🖨️</button>
            <button class="pc-ctl-btn pc-ctl-cerrar" onclick="procCerrarControl()" title="Cerrar (Esc)">✕ Cerrar</button>
        </div>
    </div>
    <nav class="pc-ctl-tabs">${PROC_CTL_VISTAS.map(([id, ic, t]) => `<button class="${proc.ctlVista === id ? 'activo' : ''}" onclick="procCtlVista('${id}')"><span>${ic}</span>${t}</button>`).join('')}
        <span class="pc-ctl-tabs-info">${comp ? `Comparando ${esc(procNombreMes(proc.periodo))} vs <b>${esc(procNombreMes(comp.periodo))}</b>` : (proc.historico ? 'Sin período de comparación' : '⏳ cargando historial…')} · 🔎 clic en cualquier número para ver su origen</span></nav>
    <div class="pc-ctl-body">
        <div class="pc-ctl-main">${vista(c, m, I, comp)}</div>
        <aside class="pc-ctl-traza ${trazaAbierta ? 'abierto' : ''}" id="pcTraza">${trazaAbierta}</aside>
    </div>`;
    setTimeout(() => procCtlDibujar(c, m, I, comp), 30);
}

// --- piezas reutilizables
function procCtlDelta(actual, anterior, sentido) {
    if (anterior === null || anterior === undefined) return '';
    const d = anterior ? (actual - anterior) / Math.abs(anterior) * 100 : 0;
    if (!isFinite(d) || Math.abs(d) < 0.05) return '<span class="pc-dl pc-dl-n">＝ sin cambio</span>';
    const tono = sentido === 0 ? 'n' : (d > 0) === (sentido > 0) ? 'ok' : 'bad';
    return `<span class="pc-dl pc-dl-${tono}">${d > 0 ? '▲' : '▼'} ${pcP(Math.abs(d))}</span>`;
}

function procCtlKpis(c, comp, lista = PROC_CTL_KPIS) {
    return `<div class="pc-ctl-kpis pc-ctl-kpis-x">${lista.map(([clave, lbl, fn, fmt, sub, color, sentido], j) => {
        const v = fn(c), fv = fmt === 'CU' ? pcCU(v) : pcS(v, 0);
        return `<button class="pc-ctl-kpi" style="border-top-color:${color}" data-traza="${clave}">
            <span>${lbl}</span><b>${fv}</b>
            <div class="pc-kpi-pie">${comp ? procCtlDelta(v, fn(comp.c), sentido) : ''}<small>${sub(c)}</small></div>
            <div class="pc-spark"><canvas id="pcCtlSp${j}"></canvas></div><i>🔎</i></button>`;
    }).join('')}</div>`;
}

function procCtlCard(titulo, cuerpo, clase = '', extra = '', ayuda = '') {
    return `<div class="pc-ctl-card ${clase}"><h4>${titulo}${extra}</h4>${ayuda ? `<p class="pc-ayuda">ℹ️ ${ayuda}</p>` : ''}${cuerpo}</div>`;
}
const procCtlCanvas = (id, alto = 260) => `<div class="pc-ctl-chart" style="height:${alto}px"><canvas id="${id}"></canvas></div>`;

// ==================== VISTA: RESUMEN EJECUTIVO ====================
function procCtlResumen(c, m, I, comp) {
    const u = c.ultimo ? c.ultimo.unidad : 'unidades', a = c.almacen;
    const dcu = comp && comp.c.cuTotal ? (c.cuTotal - comp.c.cuTotal) / comp.c.cuTotal * 100 : null;
    const conclusion = `En <b>${esc(procNombreMes(proc.periodo))}</b>, ${esc(m.empresa || 'la empresa')} terminó <b>${pcN(c.unidadesTerminadas)} ${esc(u)}</b>
        con un costo de <b>${pcCU(c.cuTotal)}</b> por unidad${dcu !== null ? ` (${Math.abs(dcu) < 0.05 ? 'igual que' : (dcu > 0 ? pcP(dcu) + ' más caro que' : pcP(-dcu) + ' más barato que')} ${esc(procNombreMes(comp.periodo))})` : ''}.
        ${a.ventasU ? `Vendió ${pcN(a.ventasU)} ${esc(u)} y ganó <b>${pcS(a.utilBruta, 0)}</b> de utilidad bruta (margen ${pcP(I.margenBruto)}).` : ''}
        ${I.ctlOk === I.ctl.length ? 'Todos los cuadres están correctos.' : `<span class="pc-neg">${I.ctl.length - I.ctlOk} cuadre(s) fallan.</span>`}`;
    return `
        <div class="pc-conclusion">${conclusion}</div>
        ${procCtlKpis(c, comp, PROC_CTL_KPIS.filter(k => ['terminada', 'cu', 'utilBruta', 'perdida'].includes(k[0])))}
        <div class="pc-ctl-grid pc-ctl-grid2">
            ${procCtlCard('💡 Lo más importante del mes', `<ul class="pc-hallazgos">${procCtlHallazgos(c, m, comp).map(h => `<li class="pc-h-${h.tono} ${h.traza ? 'pc-tz' : ''}" ${h.traza ? `data-traza="${h.traza}"` : ''}>
                <span>${h.icono}</span><div>${h.texto}</div></li>`).join('')}</ul>`, '', '', 'Clic en una línea para ver de dónde salen sus números.')}
            ${procCtlCard('Cascada del costo', procCtlCanvas('pcCtlCascada', 300), '', '',
                'Las barras suben con lo que entra al proceso (inventario inicial, MP, MOD y CIF) y bajan con lo que no llega al almacén. La barra verde es el costo de la producción terminada.')}
        </div>
        <div class="pc-ctl-grid pc-ctl-grid2">
            ${procCtlCard('Costo unitario por departamento', procCtlCanvas('pcCtlCUd', 250), '', '',
                'Barra azul: lo que agrega cada departamento a una unidad (CUᵢ). Línea roja: costo acumulado hasta ese departamento.')}
            ${procCtlCard('Tendencia del costo unitario', procCtlCanvas('pcCtlTendCU', 250), '', '', 'Costo por unidad terminada en cada mes guardado.')}
        </div>`;
}

// ==================== VISTA: PRODUCCIÓN ====================
function procCtlProduccion(c, m, I, comp) {
    const F = procPresupuestoFilas(m, c);
    const tarjeta = r => {
        const f = F[r.i], rend = r.porContabilizar ? 100 - r.up / r.porContabilizar * 100 : 0, merma = r.porContabilizar ? r.up / r.porContabilizar * 100 : 0;
        const rc = comp && comp.c.dptos[r.i];
        const est = [f.varP > 5 || r.costoUP > 0 ? 'bad' : f.varP > 0 || merma > 2 ? 'warn' : 'ok'][0];
        return `<div class="pc-dcard pc-dcard-${est}">
            <div class="pc-dcard-h"><span class="pc-dnum">${r.i + 1}</span><b>${esc(r.nombre)}</b>
                <i>${est === 'ok' ? '● En control' : est === 'warn' ? '● Atención' : '● Crítico'}</i></div>
            <div class="pc-dcard-g">
                <div class="pc-tz" data-traza="dpto:${r.i}:ut"><span>Terminadas (UT)</span><b>${pcN(r.ut)}</b>${rc ? procCtlDelta(r.ut, rc.ut, +1) : ''}</div>
                <div class="pc-tz" data-traza="dpto:${r.i}:uifpp"><span>En proceso (UIFPP)</span><b>${pcN(r.uifpp)}</b>${rc ? procCtlDelta(r.uifpp, rc.uifpp, 0) : ''}</div>
                <div><span>Rendimiento (sin merma)</span><b>${pcP(rend, 2)}</b><div class="pc-barra"><i style="width:${Math.min(rend, 100)}%"></i></div></div>
                <div><span>Merma ${r.up ? (r.anormal ? '(anormal)' : '(normal)') : ''}</span><b class="${merma > 2 ? 'pc-neg' : ''}">${pcP(merma, 2)}</b><div class="pc-barra pc-barra-r"><i style="width:${Math.min(merma * 10, 100)}%"></i></div></div>
                <div class="pc-tz" data-traza="cu"><span>CU del dpto</span><b>${pcCU(r.cuDpto)}</b>${rc ? procCtlDelta(r.cuDpto, rc.cuDpto, -1) : ''}</div>
                <div class="pc-tz" data-traza="presu"><span>vs presupuesto</span><b class="${f.varS > 0 ? 'pc-neg' : 'pc-pos'}">${f.presu ? (f.varS > 0 ? '+' : '') + pcP(f.varP) : '—'}</b><small>${f.cuEst ? 'CU estándar ' + pcCU(f.cuEst) : ''}</small></div>
            </div>
            <div class="pc-dcard-f"><span>Recibe ${pcN(r.uprod)}${r.uag ? ' + agrega ' + pcN(r.uag) : ''}</span><span class="pc-tz" data-traza="dpto:${r.i}:ut">Transfiere <b>${pcS(r.costoUTT, 0)}</b></span></div>
        </div>`;
    };
    return `
        <div class="pc-ctl-kpis pc-ctl-kpis-4">
            ${[['Unidades por contabilizar', pcN(c.dptos[0] ? c.dptos[0].porContabilizar : 0), 'primer departamento', null],
               ['Unidades al almacén', pcN(c.unidadesTerminadas), `${c.ultimo ? esc(c.ultimo.unidad) : ''} terminadas y transferidas`, 'terminada'],
               ['Rendimiento físico del proceso', pcP(I.rendimiento, 2), `merma total ${pcP(I.merma, 2)}`, null],
               ['Unidades en proceso al cierre', pcN(c.dptos.reduce((s, r) => s + Math.max(r.uifpp, 0), 0)), `${pcS(c.ifpp, 0)} en IFPP`, 'ifpp']]
               .map(([t, v, s, tz]) => `<button class="pc-ctl-kpi pc-kpi-mini" ${tz ? `data-traza="${tz}"` : ''}><span>${t}</span><b>${v}</b><small>${s}</small></button>`).join('')}
        </div>
        <div class="pc-dcards">${c.dptos.map(tarjeta).join('<div class="pc-dcards-flecha">➜</div>')}<div class="pc-dcards-flecha">➜</div>
            <div class="pc-dcard pc-dcard-alm"><div class="pc-dcard-h"><span>🏬</span><b>Almacén PT</b></div>
                <div class="pc-alm-v pc-tz" data-traza="costoVentas"><b>${pcN(c.almacen.dispU)}</b><span>disponibles</span><b>${pcN(c.almacen.ventasU)}</b><span>vendidos</span><b>${pcN(c.almacen.ifptU)}</b><span>stock final</span></div></div>
        </div>
        <div class="pc-ctl-grid">
            ${procCtlCard('Flujo físico de unidades por departamento', procCtlCanvas('pcCtlUnid', 280), 'pc-span2')}
            ${procCtlCard('Rendimiento y merma', procCtlCanvas('pcCtlRend', 280))}
        </div>
        ${procCtlCard('Unidades equivalentes por elemento', procCtlCanvas('pcCtlUEQ', 260))}`;
}

// ==================== VISTA: COSTOS ====================
function procCtlCostos(c, m, I, comp) {
    const est = procEstructuraCU(c).pop() || {};
    const td = (clave, val, cls = '') => `<td class="num pc-tz ${cls}" data-traza="${clave}">${val}</td>`;
    const filasEst = c.dptos.map(r => { const v = t => est[r.i + '|' + t] || 0; const tot = v('MP') + v('MOD') + v('CIF');
        return `<tr><td><span class="pc-dnum">${r.i + 1}</span>${esc(r.nombre)}</td><td class="num">${pcCU(v('MP'))}</td><td class="num">${pcCU(v('MOD'))}</td>
            <td class="num">${pcCU(v('CIF'))}</td><td class="num"><b>${pcCU(tot)}</b></td><td class="num">${pcP(c.cuTotal ? tot / c.cuTotal * 100 : 0)}</td></tr>`; }).join('');
    const tipo = t => Object.entries(est).filter(([k]) => k.endsWith('|' + t)).reduce((s, [, v]) => s + v, 0);
    return `
        ${procCtlKpis(c, comp, PROC_CTL_KPIS.filter(k => ['cu', 'costoPeriodo', 'ifpp', 'perdida'].includes(k[0])))}
        ${procCtlCard('🔀 Flujo de costos: insumos → departamentos → almacén → costo de ventas', '<div class="pc-ctl-chart" style="height:380px"><canvas id="pcCtlSankey"></canvas><div class="pc-sankey-alt" id="pcSankeyAlt" hidden></div></div>', '', '', 'El grosor de cada franja es proporcional a los soles: el costo entra por la izquierda (MP, MOD, CIF), pasa de un departamento a otro y termina en el almacén y el costo de ventas.')}
        <div class="pc-ctl-grid">
            ${procCtlCard('🧬 Estructura del costo unitario final', `<p class="pc-ayuda">ℹ️ De cada unidad terminada (${pcCU(c.cuTotal)}), cuánto viene de cada departamento y elemento.</p>${procCtlCanvas('pcCtlEstr', 200)}
                <table class="pc-mini pc-ctl-tabla"><thead><tr><th>Aporte de</th><th class="num">MP</th><th class="num">MOD</th><th class="num">CIF</th><th class="num">Total</th><th class="num">%</th></tr></thead>
                <tbody>${filasEst}<tr class="pc-total"><td>Costo unitario final</td><td class="num">${pcCU(tipo('MP'))}</td><td class="num">${pcCU(tipo('MOD'))}</td><td class="num">${pcCU(tipo('CIF'))}</td>${td('cu', pcCU(c.cuTotal))}<td class="num">100%</td></tr></tbody></table>`, 'pc-span2')}
            ${procCtlCard('Composición por elemento', procCtlCanvas('pcCtlElem', 300))}
        </div>
        <div class="pc-ctl-grid">
            ${procCtlCard('Costos cargados por departamento', procCtlCanvas('pcCtlDptos', 260))}
            ${procCtlCard('Costo unitario por departamento', procCtlCanvas('pcCtlCUd', 260))}
            ${procCtlCard(comp ? `Variación del CU por elemento vs ${esc(procNombreMes(comp.periodo))}` : 'Variación del CU por elemento', comp ? procCtlCanvas('pcCtlVarCU', 260) : '<div class="pc-muted">Elija un período para comparar.</div>')}
        </div>
        ${procCtlMatriz(c)}`;
}

function procCtlMatriz(c) {
    const td = (clave, val, cls = '') => `<td class="num pc-tz ${cls}" data-traza="${clave}">${val}</td>`;
    return procCtlCard('Matriz de trazabilidad · costo por contabilizar → UEQ → CUEQ → destino', `
        <div class="table-container pc-sin-limite"><table class="pc-ctl-tabla">
            <thead><tr><th>Dpto / elemento</th><th>Origen</th><th class="num">Costo UIIPP</th><th class="num">Costo del período</th><th class="num">Por contabilizar</th>
                <th class="num">UEQ</th><th class="num">CUEQ</th><th class="num">→ Terminadas</th><th class="num">→ IFPP</th><th class="num">→ Pérdida anormal</th><th>✔</th></tr></thead>
            ${c.dptos.map(r => `<tbody>
                <tr class="pc-ctl-dpto"><td colspan="4"><span class="pc-dnum">${r.i + 1}</span>${esc(r.nombre)}
                    <small>UT ${pcN(r.ut)} · UIFPP <a data-traza="dpto:${r.i}:uifpp">${pcN(r.uifpp)}</a> · UP ${pcN(r.up)} ${r.up ? (r.anormal ? 'anormal' : 'normal') : ''}</small></td>
                    <td class="num">${pcS(r.cargo)}</td><td></td><td class="num"><b>CU ${pcCU(r.cuAcum)}</b></td>
                    ${td(`dpto:${r.i}:ut`, pcS(r.costoUT))}<td class="num">${pcS(r.costoIF)}</td><td class="num">${pcS(r.costoUP)}</td>
                    <td>${Math.abs(r.diferencia) < 0.05 ? '<span class="pc-ok">✔</span>' : '<span class="pc-bad">✖</span>'}</td></tr>
                ${r.elementos.map((e, k) => `<tr>
                    <td class="pc-indent"><span class="pc-el pc-el-${esc(e.tipo)}">${esc(e.transferido ? 'DA' : e.cod)}</span> ${esc(e.transferido ? 'Costo del dpto anterior' : e.nombre)}</td>
                    <td class="pc-muted">${e.transferido ? '↑ dpto ' + r.i : e.fuente === 'docs' ? '🧾 ' + e.docs + ' doc.' : '✎ manual'}</td>
                    <td class="num">${pcS(e.ciipp)}</td><td class="num">${pcS(e.costo)}</td>
                    ${td(`el:${r.i}:${k}:cargo`, pcS(e.cargo))}${td(`el:${r.i}:${k}:ueq`, pcN(e.ueq, 2))}${td(`el:${r.i}:${k}:cu`, pcCU(e.cu))}
                    ${td(`el:${r.i}:${k}:cut`, pcS(e.cUT))}${td(`el:${r.i}:${k}:cif`, pcS(e.cIF))}${td(`el:${r.i}:${k}:cup`, pcS(e.cUP))}
                    <td>${Math.abs(e.cargo - e.cUT - e.cIF - e.cUP) < 0.05 ? '<span class="pc-ok">✔</span>' : '<span class="pc-bad">✖</span>'}</td></tr>`).join('')}
            </tbody>`).join('')}
            <tbody><tr class="pc-total"><td colspan="4">Total del proceso</td><td class="num">${pcS(c.ciipp + c.costoPeriodo)}</td><td></td>
                ${td('cu', pcCU(c.cuTotal))}${td('terminada', pcS(c.produccionTerminada) + ' <small>al almacén</small>')}${td('ifpp', pcS(c.ifpp))}${td('perdida', pcS(c.perdidaAnormal))}<td></td></tr></tbody>
        </table></div>`, '', ' <small>(clic en cualquier número)</small>');
}

// ==================== VISTA: RENTABILIDAD ====================
function procCtlRentabilidad(c, m, I, comp) {
    const a = c.almacen, u = a.unidad;
    const porCliente = {};
    a.ventas.forEach(v => { const k = v.cliente || 'Sin cliente'; porCliente[k] = porCliente[k] || { u: 0, s: 0 }; porCliente[k].u += v.unidades; porCliente[k].s += v.unidades * v.precio; });
    const clientes = Object.entries(porCliente).sort((x, y) => y[1].s - x[1].s);
    const precioProm = a.ventasU ? a.ventasS / a.ventasU : 0;
    return `
        ${procCtlKpis(c, comp, PROC_CTL_KPIS.filter(k => ['ventas', 'utilBruta', 'utilOper'].includes(k[0])).concat([
            ['costoVentas', 'Costo de ventas', x => x.almacen.costoVentas, 'S', x => `${pcP(x.almacen.ventasS ? x.almacen.costoVentas / x.almacen.ventasS * 100 : 0)} de las ventas`, '#F58220', -1]]))}
        <div class="pc-ctl-kpis pc-ctl-kpis-4">
            ${[['Precio promedio de venta', pcCU(precioProm), `por unidad (${esc(u)})`, 'ventas'], ['Costo promedio del almacén', pcCU(a.cuProm), `por unidad (${esc(u)})`, 'costoVentas'],
               ['Margen por unidad', pcCU(precioProm - a.cuProm), pcP(precioProm ? (precioProm - a.cuProm) / precioProm * 100 : 0) + ' del precio', 'utilBruta'],
               ['Cobertura de inventario PT', pcN(I.diasInv, 1) + ' días', `${pcN(a.ifptU)} ${esc(u)} en stock`, 'costoVentas']]
               .map(([t, v, s, tz]) => `<button class="pc-ctl-kpi pc-kpi-mini" data-traza="${tz}"><span>${t}</span><b>${v}</b><small>${s}</small></button>`).join('')}
        </div>
        <div class="pc-ctl-grid">
            ${procCtlCard('Del ingreso a la utilidad operativa', procCtlCanvas('pcCtlEERR', 280), 'pc-span2')}
            ${procCtlCard('Ventas por cliente', procCtlCanvas('pcCtlClientes', 280))}
        </div>
        <div class="pc-ctl-grid pc-ctl-grid2">
            ${procCtlCard('Evolución de ventas, costo de ventas y utilidad', procCtlCanvas('pcCtlTendVtas', 260))}
            ${procCtlCard('Ranking de clientes', `<table class="pc-mini pc-ctl-tabla"><thead><tr><th>#</th><th>Cliente</th><th class="num">${esc(u)}</th><th class="num">Ventas</th><th class="num">Participación</th></tr></thead>
                <tbody>${clientes.map(([k, x], j) => `<tr><td>${j + 1}</td><td>${esc(k)}</td><td class="num">${pcN(x.u)}</td><td class="num">${pcS(x.s, 0)}</td>
                    <td class="num"><div class="pc-barra pc-barra-in"><i style="width:${a.ventasS ? x.s / a.ventasS * 100 : 0}%"></i><span>${pcP(a.ventasS ? x.s / a.ventasS * 100 : 0)}</span></div></td></tr>`).join('') || '<tr><td colspan="5" class="pc-muted">Sin ventas.</td></tr>'}</tbody></table>`)}
        </div>`;
}

// ==================== VISTA: CONTROL Y AUDITORÍA ====================
function procCtlControl(c, m, I, comp) {
    const F = procPresupuestoFilas(m, c), movs = m.movimientos || [];
    const celda = (x) => { if (!x || !x.presu) return '<td class="pc-heat pc-heat-0">—</td>';
        const t = x.varP <= 0 ? 'v' : x.varP <= 5 ? 'a' : 'r';
        return `<td class="pc-heat pc-heat-${t} pc-tz" data-traza="presu"><b>${x.varP > 0 ? '+' : ''}${pcP(x.varP)}</b><small>${pcS(x.varS, 0)}</small></td>`; };
    const porTipo = {};
    movs.forEach(x => { porTipo[x.tipo] = (porTipo[x.tipo] || 0) + procNum(x.monto); });
    return `
        <div class="pc-ctl-kpis pc-ctl-kpis-4">
            ${[['Controles de cuadre', `${I.ctlOk} / ${I.ctl.length}`, I.ctlOk === I.ctl.length ? 'todo cuadra' : 'revisar', null, I.ctlOk === I.ctl.length ? 'ok' : 'bad'],
               ['Documentos fuente', String(movs.length), `${pcS(movs.reduce((s, x) => s + procNum(x.monto), 0), 0)} documentados`, 'docs', 'n'],
               ['Variación vs presupuesto', (I.varPresu > 0 ? '+' : '') + pcS(I.varPresu, 0), I.presu ? pcP(I.varPresu / I.presu * 100) + (I.varPresu > 0 ? ' desfavorable' : ' favorable') : 'sin presupuesto', 'presu', I.varPresu > 0 ? 'bad' : 'ok'],
               ['Avisos del cálculo', String(c.avisos.length), c.avisos.length ? 'ver detalle abajo' : 'sin observaciones', null, c.avisos.length ? 'bad' : 'ok']]
               .map(([t, v, s, tz, tono]) => `<button class="pc-ctl-kpi pc-kpi-mini pc-kpi-${tono}" ${tz ? `data-traza="${tz}"` : ''}><span>${t}</span><b>${v}</b><small>${s}</small></button>`).join('')}
        </div>
        <div class="pc-ctl-grid pc-ctl-grid2">
            ${procCtlCard('Controles de cuadre', `<ul class="pc-ctl-checks">${I.ctl.map(x => `<li class="${x.ok ? 'ok' : 'bad'}"><span>${x.ok ? '✔' : '✖'}</span><div>${esc(x.t)}<small>${esc(x.v)}</small></div></li>`).join('')}</ul>`)}
            ${procCtlCard('Mapa de calor del presupuesto (variación real vs presupuesto)', `
                <table class="pc-heatmap"><thead><tr><th>Departamento</th><th>MP</th><th>MOD</th><th>CIF</th><th>Total</th><th>CU vs estándar</th></tr></thead>
                <tbody>${F.map(f => `<tr><td><span class="pc-dnum">${f.r.i + 1}</span>${esc(f.r.nombre)}</td>
                    ${['MP', 'MOD', 'CIF'].map(t => celda(f.els.find(x => x.e.cod === t))).join('')}${celda({ presu: f.presu, varP: f.varP, varS: f.varS })}
                    ${f.cuEst ? `<td class="pc-heat pc-heat-${f.varCU <= 0 ? 'v' : f.varCU <= 5 ? 'a' : 'r'}"><b>${f.varCU > 0 ? '+' : ''}${pcP(f.varCU)}</b><small>${pcCU(f.r.cuDpto)} vs ${pcCU(f.cuEst)}</small></td>` : '<td class="pc-heat pc-heat-0">—</td>'}</tr>`).join('')}</tbody></table>
                <div class="pc-heat-ley"><span class="pc-heat-v">favorable</span><span class="pc-heat-a">hasta +5%</span><span class="pc-heat-r">más de +5%</span></div>`)}
        </div>
        <div class="pc-ctl-grid">
            ${procCtlCard('Documentos por tipo', procCtlCanvas('pcCtlDocs', 240))}
            ${procCtlCard('Presupuesto vs real por departamento', procCtlCanvas('pcCtlPresu', 240), 'pc-span2')}
        </div>
        <div class="pc-ctl-grid pc-ctl-grid2">
            ${procCtlCard('Avisos del cálculo', c.avisos.length ? `<ul class="pc-ctl-checks">${c.avisos.map(x => `<li class="bad"><span>${x.t === 'error' ? '⛔' : '⚠️'}</span><div>${esc(x.m)}</div></li>`).join('')}</ul>` : '<div class="pc-muted">✔ El cálculo no tiene observaciones.</div>')}
            ${procCtlCard('Rastro de auditoría · ' + esc(procNombreMes(proc.periodo)), `<ul class="pc-ctl-audit">${proc.bitacora.filter(b => b.periodo === proc.periodo).slice(0, 15).map(b => `<li>
                <b>${esc(b.accion)}</b><span>${esc(b.detalle || '')}</span>
                <small>${b.created_at ? new Date(b.created_at).toLocaleString('es-PE') : ''}${b.usuario ? ' · ' + esc(b.usuario) : ''}</small></li>`).join('') || '<li class="pc-muted">Sin movimientos registrados.</li>'}</ul>`)}
        </div>`;
}

// ==================== GRÁFICAS ====================
function procCtlDibujar(c, m, I, comp) {
    if (typeof Chart === 'undefined') return;
    const ex = id => document.getElementById(id);
    const soles = v => 'S/ ' + Number(v).toLocaleString('es-PE', { maximumFractionDigits: 0 });
    const base = { responsive: true, maintainAspectRatio: false, animation: false,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
            tooltip: { callbacks: { label: x => `${x.dataset.label || x.label}: ${soles(Array.isArray(x.raw) ? x.raw[1] - x.raw[0] : x.raw)}` } } } };
    const labels = c.dptos.map(r => r.nombre);
    const H = procCtlSerie(), hl = H.map(h => procNombreMes(h.periodo).replace(/ \d{4}$/, '').slice(0, 3) + ' ' + h.periodo.slice(2, 4));

    // Sparklines de los indicadores
    document.querySelectorAll('.pc-ctl-kpis-x').forEach(box => {
        const lista = [...box.querySelectorAll('.pc-ctl-kpi')].map(b => b.dataset.traza);
        lista.forEach((clave, j) => {
            const k = PROC_CTL_KPIS.find(x => x[0] === clave) || (clave === 'costoVentas' ? [clave, '', x => x.almacen.costoVentas, 'S', null, '#F58220'] : null);
            const cv = box.querySelectorAll('canvas')[j];
            if (!k || !cv || H.length < 2) return;
            procChart(cv.id, { type: 'line', data: { labels: hl, datasets: [{ data: H.map(h => k[2](h.c)), borderColor: k[5], backgroundColor: k[5] + '22', fill: true, borderWidth: 2, pointRadius: H.map((h, i) => i === H.length - 1 ? 3 : 0), tension: .35 }] },
                options: { responsive: true, maintainAspectRatio: false, animation: false, events: [], plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false } } } });
        });
    });

    // Medidores (semicírculo)
    [I.rendimiento, I.margenBruto, Math.min(I.cumplimiento, 120), I.ctl.length ? I.ctlOk / I.ctl.length * 100 : 0].forEach((v, j) => {
        if (!ex('pcCtlG' + j)) return;
        const umb = [[97, 99], [30, 45], [95, 100], [99.9, 100]][j], max = j === 2 ? 120 : 100;
        const col = v >= umb[1] ? '#087565' : v >= umb[0] ? '#f59e0b' : '#c81e1e';
        procChart('pcCtlG' + j, { type: 'doughnut', data: { datasets: [{ data: [Math.max(Math.min(v, max), 0), Math.max(max - v, 0)], backgroundColor: [col, '#e8edf3'], borderWidth: 0 }] },
            options: { responsive: true, maintainAspectRatio: false, rotation: -90, circumference: 180, cutout: '74%', events: [], plugins: { legend: { display: false }, tooltip: { enabled: false } } } });
    });

    if (ex('pcCtlCascada')) {
        const tot = t => c.dptos.reduce((s, r) => s + r.elementos.filter(e => !e.transferido && e.tipo === t).reduce((x, e) => x + e.costo, 0), 0);
        const pasos = [['Inv. inicial', c.ciipp, '#64748b'], ['MP', tot('MP'), '#1765bc'], ['MOD', tot('MOD'), '#E30613'], ['CIF', tot('CIF'), '#F58220'],
                       ['(−) IFPP', -c.ifpp, '#f59e0b'], ['(−) UTNT', -c.utnt, '#3b82f6'], ['(−) Pérdida', -c.perdidaAnormal, '#b00510']];
        let acc = 0;
        const b = pasos.map(([l, v, col]) => { const ini = acc; acc += v; return { l, d: [Math.min(ini, acc), Math.max(ini, acc)], col }; });
        b.push({ l: 'Producción terminada', d: [0, acc], col: '#087565' });
        procChart('pcCtlCascada', { type: 'bar', data: { labels: b.map(x => x.l), datasets: [{ label: 'Costo', data: b.map(x => x.d), backgroundColor: b.map(x => x.col), borderRadius: 4 }] },
            options: { ...base, plugins: { ...base.plugins, legend: { display: false } }, scales: { y: { ticks: { callback: soles } } } } });
    }
    if (ex('pcCtlDestino')) procChart('pcCtlDestino', { type: 'doughnut', data: { labels: ['Producción terminada', 'Inv. final en proceso', 'Terminadas no transferidas', 'Pérdida anormal'],
        datasets: [{ data: [c.produccionTerminada, c.ifpp, c.utnt, c.perdidaAnormal], backgroundColor: ['#087565', '#f59e0b', '#3b82f6', '#E30613'], borderWidth: 2 }] }, options: { ...base, cutout: '62%' } });
    if (ex('pcCtlTendCU')) procChart('pcCtlTendCU', { type: 'line', data: { labels: hl, datasets: [
        { label: 'CU total', data: H.map(h => h.c.cuTotal), borderColor: '#E30613', backgroundColor: '#E3061318', fill: true, borderWidth: 3, tension: .3 }] },
        options: { ...base, plugins: { ...base.plugins, legend: { display: false }, tooltip: { callbacks: { label: x => 'CU: S/ ' + Number(x.raw).toFixed(4) } } } } });
    if (ex('pcCtlTendProd')) procChart('pcCtlTendProd', { type: 'bar', data: { labels: hl, datasets: [
        { label: 'Producción terminada S/', data: H.map(h => h.c.produccionTerminada), backgroundColor: H.map(h => h.periodo === proc.periodo ? '#087565' : '#08756566'), borderRadius: 4 }] },
        options: { ...base, plugins: { ...base.plugins, legend: { display: false } }, scales: { y: { ticks: { callback: soles } } } } });
    if (ex('pcCtlTendMargen')) procChart('pcCtlTendMargen', { type: 'line', data: { labels: hl, datasets: [
        { label: 'Margen bruto %', data: H.map(h => procCtlIndicadores(h.c, h.m).margenBruto), borderColor: '#087565', backgroundColor: '#087565', tension: .3 },
        { label: 'Margen operativo %', data: H.map(h => procCtlIndicadores(h.c, h.m).margenOper), borderColor: '#0e9aa7', backgroundColor: '#0e9aa7', borderDash: [5, 4], tension: .3 }] },
        options: { ...base, plugins: { ...base.plugins, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${Number(x.raw).toFixed(1)}%` } } }, scales: { y: { ticks: { callback: v => v + '%' } } } } });

    // Producción
    if (ex('pcCtlUnid')) procChart('pcCtlUnid', { type: 'bar', data: { labels, datasets: [
        { label: 'UTT', data: c.dptos.map(r => r.utt), backgroundColor: '#087565', stack: 's' }, { label: 'UTNT', data: c.dptos.map(r => r.utnt), backgroundColor: '#3b82f6', stack: 's' },
        { label: 'UIFPP', data: c.dptos.map(r => Math.max(r.uifpp, 0)), backgroundColor: '#f59e0b', stack: 's' }, { label: 'UP', data: c.dptos.map(r => r.up), backgroundColor: '#E30613', stack: 's' },
        { type: 'line', label: 'Por contabilizar', data: c.dptos.map(r => r.porContabilizar), borderColor: '#162c44', backgroundColor: '#162c44', borderDash: [5, 4] }] },
        options: { ...base, plugins: { ...base.plugins, tooltip: {} }, scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: v => Number(v).toLocaleString('es-PE') } } } } });
    if (ex('pcCtlRend')) procChart('pcCtlRend', { type: 'bar', data: { labels, datasets: [
        { label: 'Merma %', data: c.dptos.map(r => r.porContabilizar ? r.up / r.porContabilizar * 100 : 0), backgroundColor: '#E30613', borderRadius: 4 },
        { label: 'En proceso %', data: c.dptos.map(r => r.porContabilizar ? Math.max(r.uifpp, 0) / r.porContabilizar * 100 : 0), backgroundColor: '#f59e0b', borderRadius: 4 }] },
        options: { ...base, indexAxis: 'y', plugins: { ...base.plugins, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${Number(x.raw).toFixed(2)}%` } } }, scales: { x: { ticks: { callback: v => v + '%' } } } } });
    if (ex('pcCtlUEQ')) { const tipos = ['DA', 'MP', 'MOD', 'CIF'];
        procChart('pcCtlUEQ', { type: 'bar', data: { labels, datasets: tipos.map(t => ({ label: t === 'DA' ? 'Dpto anterior' : t, backgroundColor: PROC_COLORES[t],
            data: c.dptos.map(r => { const e = r.elementos.find(x => (t === 'DA' ? x.transferido : !x.transferido && x.tipo === t)); return e ? e.ueq : null; }), borderRadius: 3 })) },
            options: { ...base, plugins: { ...base.plugins, tooltip: { callbacks: { label: x => `${x.dataset.label}: ${Number(x.raw).toLocaleString('es-PE')} UEQ` } } }, scales: { y: { ticks: { callback: v => Number(v).toLocaleString('es-PE') } } } } }); }

    // Costos
    if (ex('pcCtlSankey')) procCtlSankey(c);
    if (ex('pcCtlEstr')) { const est = procEstructuraCU(c).pop() || {};
        procChart('pcCtlEstr', { type: 'bar', data: { labels: ['CU final'], datasets: c.dptos.flatMap(r => ['MP', 'MOD', 'CIF'].map((t, j) => ({
            label: `${t} · ${r.nombre}`, data: [est[r.i + '|' + t] || 0], backgroundColor: PROC_COLORES[t] + ['', 'cc', '99', '77', '55'][r.i % 5], stack: 's' }))) },
            options: { ...base, indexAxis: 'y', plugins: { ...base.plugins, legend: { display: false }, tooltip: { callbacks: { label: x => `${x.dataset.label}: S/ ${Number(x.raw).toFixed(4)}` } } },
                scales: { x: { stacked: true, ticks: { callback: v => 'S/ ' + v } }, y: { stacked: true } } } }); }
    if (ex('pcCtlElem')) { const est = procEstructuraCU(c).pop() || {}; const tp = t => Object.entries(est).filter(([k]) => k.endsWith('|' + t)).reduce((s, [, v]) => s + v, 0);
        procChart('pcCtlElem', { type: 'doughnut', data: { labels: ['Materia prima', 'Mano de obra directa', 'CIF'], datasets: [{ data: ['MP', 'MOD', 'CIF'].map(tp), backgroundColor: ['#1765bc', '#E30613', '#F58220'] }] },
            options: { ...base, cutout: '58%', plugins: { ...base.plugins, tooltip: { callbacks: { label: x => `${x.label}: S/ ${Number(x.raw).toFixed(4)} (${(x.raw / c.cuTotal * 100).toFixed(1)}%)` } } } } }); }
    if (ex('pcCtlDptos')) { const ds = ['MP', 'MOD', 'CIF'].map(t => ({ label: t, backgroundColor: PROC_COLORES[t], borderRadius: 3, data: c.dptos.map(r => r.elementos.filter(e => !e.transferido && e.tipo === t).reduce((s, e) => s + e.cargo, 0)) }));
        ds.push({ label: 'Dpto anterior', backgroundColor: PROC_COLORES.DA, borderRadius: 3, data: c.dptos.map(r => r.elementos.filter(e => e.transferido).reduce((s, e) => s + e.cargo, 0)) });
        procChart('pcCtlDptos', { type: 'bar', data: { labels, datasets: ds }, options: { ...base, scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: soles } } } } }); }
    if (ex('pcCtlCUd')) procChart('pcCtlCUd', { type: 'bar', data: { labels, datasets: [
        { type: 'line', label: 'CU acumulado', data: c.dptos.map(r => r.cuAcum), borderColor: '#E30613', backgroundColor: '#E30613', tension: .3 },
        { label: 'CU del dpto', data: c.dptos.map(r => r.cuDpto), backgroundColor: '#1765bc99', borderRadius: 4 },
        ...(comp ? [{ label: 'CU dpto ' + procNombreMes(comp.periodo), data: c.dptos.map((r, i) => comp.c.dptos[i] ? comp.c.dptos[i].cuDpto : null), backgroundColor: '#9aa7b6', borderRadius: 4 }] : [])] },
        options: { ...base, plugins: { ...base.plugins, tooltip: { callbacks: { label: x => `${x.dataset.label}: S/ ${Number(x.raw).toFixed(4)}` } } }, scales: { y: { beginAtZero: true } } } });
    if (ex('pcCtlVarCU') && comp) { const ea = procEstructuraCU(c).pop() || {}, eb = procEstructuraCU(comp.c).pop() || {};
        const ks = [...new Set([...Object.keys(ea), ...Object.keys(eb)])].sort();
        const nom = k => { const [i, t] = k.split('|'); return `${t} · D${+i + 1}`; };
        procChart('pcCtlVarCU', { type: 'bar', data: { labels: ks.map(nom), datasets: [{ label: 'Δ CU', data: ks.map(k => (ea[k] || 0) - (eb[k] || 0)),
            backgroundColor: ks.map(k => (ea[k] || 0) - (eb[k] || 0) > 0 ? '#E30613' : '#087565'), borderRadius: 3 }] },
            options: { ...base, indexAxis: 'y', plugins: { ...base.plugins, legend: { display: false }, tooltip: { callbacks: { label: x => `Δ S/ ${Number(x.raw).toFixed(4)} por unidad` } } } } }); }

    // Rentabilidad
    const a = c.almacen;
    if (ex('pcCtlEERR')) { const pasos = [['Ventas', a.ventasS, '#1765bc'], ['(−) Costo de ventas', -a.costoVentas, '#F58220'], ['(−) Gastos adm.', -a.gastosAdm, '#94a3b8'],
            ['(−) Gastos de ventas', -a.gastosVta, '#64748b'], ['(−) Pérdida anormal', -c.perdidaAnormal, '#b00510']];
        let acc = 0; const b = pasos.map(([l, v, col]) => { const ini = acc; acc += v; return { l, d: [Math.min(ini, acc), Math.max(ini, acc)], col }; });
        b.splice(2, 0, { l: '= Utilidad bruta', d: [0, a.utilBruta], col: '#087565' });
        b.push({ l: '= Utilidad operativa', d: [0, acc], col: '#0e9aa7' });
        procChart('pcCtlEERR', { type: 'bar', data: { labels: b.map(x => x.l), datasets: [{ label: 'S/', data: b.map(x => x.d), backgroundColor: b.map(x => x.col), borderRadius: 4 }] },
            options: { ...base, plugins: { ...base.plugins, legend: { display: false } }, scales: { y: { ticks: { callback: soles } } } } }); }
    if (ex('pcCtlClientes')) { const pc = {}; a.ventas.forEach(v => { const k = v.cliente || 'Sin cliente'; pc[k] = (pc[k] || 0) + v.unidades * v.precio; });
        const L = Object.entries(pc).sort((x, y) => y[1] - x[1]);
        procChart('pcCtlClientes', { type: 'doughnut', data: { labels: L.map(x => x[0]), datasets: [{ data: L.map(x => x[1]), backgroundColor: ['#1765bc', '#087565', '#F58220', '#7c3aed', '#0e9aa7', '#E30613'] }] },
            options: { ...base, cutout: '55%' } }); }
    if (ex('pcCtlTendVtas')) procChart('pcCtlTendVtas', { type: 'bar', data: { labels: hl, datasets: [
        { label: 'Ventas', data: H.map(h => h.c.almacen.ventasS), backgroundColor: '#1765bc', borderRadius: 4 },
        { label: 'Costo de ventas', data: H.map(h => h.c.almacen.costoVentas), backgroundColor: '#F58220', borderRadius: 4 },
        { type: 'line', label: 'Utilidad operativa', data: H.map(h => h.c.almacen.utilOper), borderColor: '#0e9aa7', backgroundColor: '#0e9aa7', borderWidth: 3, tension: .3 }] },
        options: { ...base, scales: { y: { ticks: { callback: soles } } } } });

    // Control
    if (ex('pcCtlDocs')) { const pt = {}; (m.movimientos || []).forEach(x => { pt[x.tipo] = (pt[x.tipo] || 0) + procNum(x.monto); });
        const L = Object.entries(pt);
        procChart('pcCtlDocs', { type: 'doughnut', data: { labels: L.map(([k]) => PROC_TIPOS_DOC[k] ? PROC_TIPOS_DOC[k].nombre : k), datasets: [{ data: L.map(x => x[1]), backgroundColor: ['#1765bc', '#E30613', '#F58220', '#7c3aed', '#0e9aa7', '#64748b'] }] },
            options: { ...base, cutout: '55%' } }); }
    if (ex('pcCtlPresu')) { const F = procPresupuestoFilas(m, c);
        procChart('pcCtlPresu', { type: 'bar', data: { labels: F.flatMap(f => f.els.map(x => `${x.e.cod} · D${f.r.i + 1}`)), datasets: [
            { label: 'Presupuesto', data: F.flatMap(f => f.els.map(x => x.presu)), backgroundColor: '#9aa7b6', borderRadius: 3 },
            { label: 'Real', data: F.flatMap(f => f.els.map(x => x.real)), backgroundColor: F.flatMap(f => f.els.map(x => x.presu && x.varP > 5 ? '#E30613' : x.presu && x.varP > 0 ? '#f59e0b' : '#087565')), borderRadius: 3 }] },
            options: { ...base, scales: { y: { ticks: { callback: soles } } } } }); }
}

// Diagrama de flujo de costos (Sankey). Si el complemento no cargó, se muestra una tabla de flujos.
function procCtlSankey(c) {
    const a = c.almacen, flujos = [], nombres = { MP: 'Materia prima', MOD: 'Mano de obra', CIF: 'CIF', IIPP: 'Inv. inicial en proceso', IFPP: 'Inv. final en proceso',
        UTNT: 'Terminadas no transferidas', PERD: 'Pérdida anormal', ALM: 'Almacén PT', IIPT: 'Inv. inicial PT', CV: 'Costo de ventas', IFPT: 'Inv. final PT' };
    const add = (from, to, flow) => { if (flow > 0.5) flujos.push({ from, to, flow: Math.round(flow * 100) / 100 }); };
    c.dptos.forEach((r, i) => {
        const D = 'D' + i;
        nombres[D] = (i + 1) + '. ' + r.nombre;
        ['MP', 'MOD', 'CIF'].forEach(t => add(t, D, r.elementos.filter(e => !e.transferido && e.tipo === t).reduce((s, e) => s + e.costo, 0)));
        add('IIPP', D, r.ciippTotal);
        add(D, i < c.dptos.length - 1 ? 'D' + (i + 1) : 'ALM', r.costoUTT);
        add(D, 'IFPP', r.costoIF); add(D, 'UTNT', r.costoUTNT); add(D, 'PERD', r.costoUP);
    });
    add('IIPT', 'ALM', a.iiptC); add('ALM', 'CV', a.costoVentas); add('ALM', 'IFPT', a.ifptC);
    const color = k => PROC_CTL_NODOS[k] || ['#7c3aed', '#6d28d9', '#5b21b6', '#4c1d95'][+k.slice(1) % 4];
    const ok = typeof Chart !== 'undefined' && Chart.registry && (() => { try { return !!Chart.registry.getController('sankey'); } catch (e) { return false; } })();
    if (!ok) {
        const alt = document.getElementById('pcSankeyAlt'), cv = document.getElementById('pcCtlSankey');
        if (cv) cv.hidden = true;
        if (alt) { alt.hidden = false; alt.innerHTML = `<table class="pc-mini"><thead><tr><th>Desde</th><th>Hacia</th><th class="num">Costo</th></tr></thead>${flujos.map(f => `<tr><td>${esc(nombres[f.from])}</td><td>${esc(nombres[f.to])}</td><td class="num">${pcS(f.flow)}</td></tr>`).join('')}</table>`; }
        return;
    }
    procChart('pcCtlSankey', { type: 'sankey', data: { datasets: [{ label: 'Flujo de costos', data: flujos, labels: nombres,
        colorFrom: x => color(x.dataset.data[x.dataIndex].from), colorTo: x => color(x.dataset.data[x.dataIndex].to), colorMode: 'gradient',
        size: 'max', borderWidth: 0, nodeWidth: 14, font: { size: 11, weight: '600' } }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false },
            tooltip: { callbacks: { label: x => { const d = x.raw; return `${nombres[d.from]} → ${nombres[d.to]}: ${pcS(d.flow)}`; } } } } } });
}
