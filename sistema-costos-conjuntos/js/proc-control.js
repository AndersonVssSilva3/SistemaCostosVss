// ==================== ASISTENTE DE INGRESO Y TABLERO DE CONTROL ====================
// Asistente: el usuario ingresa los datos paso a paso (configuración → unidades y costos de cada dpto → resultado)
// y a la derecha el proceso se va armando con los cálculos en vivo. Trabaja sobre un borrador; al terminar
// se guarda en el período y se abre el Tablero de control en pantalla completa.
// Tablero de control: indicadores, gráficas, controles de cuadre y matriz de trazabilidad; cada número es
// clic-able y muestra de dónde sale (fórmula, valores y dato de origen).

const PROC_BORRADOR_KEY = 'proc_borrador';

// ==================== ASISTENTE ====================
function procModeloVacio(n = 2) {
    return {
        empresa: 'VSS S.A.C.', metodo: 'promedio', moneda: 'S/', caso: 'manual',
        dptos: Array.from({ length: n }, (_, i) => procDpto('D' + (i + 1), 'Dpto ' + (i + 1), { unidad: 'unidades', enlazar: i > 0 }))
    };
}

function procAsisCargarBorrador() {
    if (proc.asis) return;
    let b = null;
    try { b = JSON.parse(localStorage.getItem(PROC_BORRADOR_KEY) || 'null'); } catch (e) { /* sin almacenamiento */ }
    proc.asis = b && b.m && b.m.dptos ? b : { paso: 0, m: JSON.parse(JSON.stringify(proc.modelo)), origen: 'actual' };
}

function procAsisGuardarBorrador() {
    try { localStorage.setItem(PROC_BORRADOR_KEY, JSON.stringify(proc.asis)); } catch (e) { /* sin almacenamiento */ }
}

function procAsisPasos() {
    const pasos = [{ t: 'config', nombre: 'Configuración' }];
    proc.asis.m.dptos.forEach((d, i) => {
        pasos.push({ t: 'unidades', i, nombre: `Dpto ${i + 1} · Unidades` });
        pasos.push({ t: 'costos', i, nombre: `Dpto ${i + 1} · Costos` });
    });
    pasos.push({ t: 'resultado', nombre: 'Resultado' });
    return pasos;
}

function procAsisIniciar(origen) {
    const msg = { blanco: 'Empezar en blanco', actual: 'Partir de los datos actuales del período' }[origen] || ('Cargar el caso ' + PROC_CASOS[origen].nombre);
    if (proc.asis && !confirm(msg + '. Se descartará el borrador actual. ¿Continuar?')) return;
    let m;
    if (origen === 'blanco') m = procModeloVacio(2);
    else if (origen === 'actual') m = JSON.parse(JSON.stringify(proc.modelo));
    else { m = PROC_CASOS[origen].crear(); m.caso = origen; }
    proc.asis = { paso: 0, m, origen };
    procAsisGuardarBorrador();
    procRenderAsistente();
}

function procRenderAsistente() {
    const box = document.getElementById('pcAsis');
    if (!box) return;
    procAsisCargarBorrador();
    const pasos = procAsisPasos();
    if (proc.asis.paso >= pasos.length) proc.asis.paso = pasos.length - 1;
    const actual = pasos[proc.asis.paso];
    proc.asis.calc = procCalcular(proc.asis.m);

    box.innerHTML = `
        <div class="card pc-asis-top">
            <div class="pc-asis-inicio">
                <span class="pc-muted">Borrador:</span>
                <button class="btn btn-sm" onclick="procAsisIniciar('blanco')">📄 En blanco</button>
                <button class="btn btn-sm" onclick="procAsisIniciar('actual')">📋 Datos del período</button>
                <select class="pc-in-sel pc-w-auto" onchange="if(this.value){procAsisIniciar(this.value); this.value='';}">
                    <option value="">📁 Cargar un caso…</option>
                    ${Object.entries(PROC_CASOS).map(([k, c]) => `<option value="${k}">${esc(c.nombre)}</option>`).join('')}
                </select>
            </div>
            <div class="pc-stepper">${pasos.map((p, j) => `
                <button class="pc-step ${j === proc.asis.paso ? 'activo' : ''} ${j < proc.asis.paso ? 'hecho' : ''}" onclick="procAsisIr(${j})">
                    <span>${j < proc.asis.paso ? '✔' : j + 1}</span>${esc(p.nombre)}</button>`).join('<i class="pc-step-linea"></i>')}
            </div>
            <div class="pc-asis-barra"><div style="width:${(proc.asis.paso / (pasos.length - 1)) * 100}%"></div></div>
        </div>
        <div class="pc-asis-layout ${actual.t === 'resultado' ? 'pc-asis-full' : ''}">
            <div class="card pc-asis-form" id="pcAsisForm">${procAsisForm(actual)}</div>
            ${actual.t === 'resultado' ? '' : `<div class="card pc-asis-vivo"><h2>🏗️ Proceso en construcción</h2><div id="pcAsisVivo"></div></div>`}
        </div>`;
    procAsisVivo();
}

function procAsisNav(actual) {
    const pasos = procAsisPasos();
    const ult = proc.asis.paso === pasos.length - 2;
    return `<div class="pc-asis-nav">
        <button class="btn" onclick="procAsisIr(${proc.asis.paso - 1})" ${proc.asis.paso === 0 ? 'disabled' : ''}>← Anterior</button>
        <div class="pc-asis-error" id="pcAsisError"></div>
        <button class="btn btn-primary" onclick="procAsisSiguiente()">${ult ? 'Ver resultado ✔' : 'Siguiente →'}</button>
    </div>`;
}

function procAsisCampo(attrs, valor, extra = '') {
    return `<input type="number" step="any" class="pc-in-num" ${attrs} value="${esc(valor)}" oninput="procAsisSet(this)" ${extra}>`;
}

function procAsisForm(p) {
    const m = proc.asis.m;
    if (p.t === 'config') {
        return `<h2>① Configuración del proceso</h2>
            <div class="pc-asis-grid">
                <div class="form-group"><label>Empresa</label><input class="pc-in-txt" data-f="empresa" value="${esc(m.empresa || '')}" oninput="procAsisSet(this)"></div>
                <div class="form-group"><label>Unidad de medida (todos los dptos)</label><input class="pc-in-txt" data-f="unidad" value="${esc(m.dptos[0].unidad)}" oninput="procAsisSet(this)"></div>
                <div class="form-group"><label>Método de valuación</label>
                    <select class="pc-in-sel" data-f="metodo" onchange="procAsisSet(this)">
                        <option value="promedio" ${m.metodo !== 'peps' ? 'selected' : ''}>Promedio ponderado</option>
                        <option value="peps" ${m.metodo === 'peps' ? 'selected' : ''}>PEPS</option></select></div>
                <div class="form-group"><label>Número de departamentos</label>
                    <select class="pc-in-sel" onchange="procAsisNumDptos(+this.value)">
                        ${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<option ${n === m.dptos.length ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            </div>
            <h3 class="pc-h3">Nombre de cada departamento (en el orden del proceso)</h3>
            <div class="pc-asis-nombres">${m.dptos.map((d, i) => `
                <div class="pc-asis-nombre"><span class="pc-dnum">${i + 1}</span>
                    <input class="pc-in-txt" data-d="${i}" data-f="nombre" value="${esc(d.nombre)}" oninput="procAsisSet(this)"></div>
                ${i < m.dptos.length - 1 ? '<span class="pc-chip-arrow">→</span>' : '<span class="pc-chip-arrow">→ 🏬</span>'}`).join('')}
            </div>
            ${procAsisNav(p)}`;
    }
    if (p.t === 'unidades') {
        const i = p.i, d = m.dptos[i], r = proc.asis.calc.dptos[i];
        const fila = (f, sig, txt, extra = '') => `<div class="pc-ufila"><label><span>${sig}<sub>${i + 1}</sub></span><small>${txt}</small></label>${extra || procAsisCampo(`data-d="${i}" data-f="${f}" min="0"`, d[f])}</div>`;
        return `<h2><span class="pc-dnum">${i + 1}</span> ${esc(d.nombre)} · Flujo de unidades</h2>
            <div class="pc-grid2">
                <div>
                    <h3 class="pc-h3">Unidades por contabilizar</h3>
                    ${fila('uiipp', 'UIIPP', 'Inventario inicial en proceso')}
                    ${i === 0 ? fila('uprod', 'UPROD', 'Unidades iniciadas en el dpto')
                              : fila('uprod', 'UPROD', 'Recibidas del dpto anterior (automático)', `<b class="pc-asis-auto" id="pcAsisUprod">${pcN(r.uprod)}</b>`)}
                    ${fila('uag', 'UAg', 'Unidades agregadas al dpto')}
                </div>
                <div>
                    <h3 class="pc-h3">Unidades contabilizadas</h3>
                    ${fila('utt', 'UTT', 'Terminadas y transferidas')}
                    ${fila('utnt', 'UTNT', 'Terminadas y no transferidas')}
                    ${fila('up', 'UP', 'Unidades perdidas')}
                    <div class="pc-ufila pc-perdida">
                        <select class="pc-in-sel" data-d="${i}" data-f="perdida" onchange="procAsisSet(this)">
                            <option value="normal" ${d.perdida !== 'anormal' ? 'selected' : ''}>Pérdida normal</option>
                            <option value="anormal" ${d.perdida === 'anormal' ? 'selected' : ''}>Pérdida anormal</option></select>
                        <span>% avance al perderse ${procAsisCampo(`data-d="${i}" data-f="avPerdida" style="width:80px"`, d.avPerdida)}</span>
                    </div>
                    <div class="pc-ufila pc-uifpp"><label><span>UIFPP<sub>${i + 1}</sub></span><small>Se calcula solo: lo que queda en proceso</small></label><b id="pcAsisUifpp"></b></div>
                </div>
            </div>
            ${procAsisNav(p)}`;
    }
    if (p.t === 'costos') {
        const i = p.i, d = m.dptos[i], conII = procNum(d.uiipp) > 0;
        return `<h2><span class="pc-dnum">${i + 1}</span> ${esc(d.nombre)} · Elementos del costo</h2>
            ${i > 0 ? `<div class="pc-da-fila"><span>Costo recibido del dpto anterior: <b id="pcAsisDA"></b> (lo calcula el sistema)</span>
                ${conII ? `<span>Costo del dpto anterior en el inventario inicial ${procAsisCampo(`data-d="${i}" data-f="ciippAnt" style="width:130px"`, d.ciippAnt)}</span>` : ''}</div>` : ''}
            <div class="table-container"><table class="pc-tabla-form">
                <thead><tr><th>Elemento</th><th>Costo del período (S/)</th><th>% avance del UIFPP</th>
                    ${conII ? '<th>Costo en UIIPP (S/)</th><th>% avance del UIIPP</th>' : ''}<th class="num">UEQ</th><th class="num">CUEQ</th></tr></thead>
                <tbody>${d.elementos.map((e, k) => `<tr>
                    <td><span class="pc-el pc-el-${esc(e.tipo || e.cod)}">${esc(e.tipo || e.cod)}</span> ${esc(e.nombre)}</td>
                    <td>${procDocsDe(m, d, e).n ? `<div class="pc-docs-celda"><b>${pcS(procDocsDe(m, d, e).total)}</b><small>🧾 ${procDocsDe(m, d, e).n} documentos</small></div>`
                        : procAsisCampo(`data-d="${i}" data-k="${k}" data-f="costo" min="0"`, e.costo)}</td>
                    <td>${procAsisCampo(`data-d="${i}" data-k="${k}" data-f="avIF" min="0" max="100"`, +(+e.avIF).toFixed(4))}</td>
                    ${conII ? `<td>${procAsisCampo(`data-d="${i}" data-k="${k}" data-f="ciipp" min="0"`, e.ciipp)}</td>
                               <td>${procAsisCampo(`data-d="${i}" data-k="${k}" data-f="avII" min="0" max="100"`, +(+e.avII).toFixed(4))}</td>` : ''}
                    <td class="num" id="pcAsisUEQ${k}"></td><td class="num" id="pcAsisCU${k}"></td></tr>`).join('')}
                </tbody></table></div>
            <div class="pc-nota">El % de avance indica cuánto de ese elemento ya recibieron las unidades que quedan en proceso (MP al inicio = 100%).</div>
            ${procAsisNav(p)}`;
    }
    // Resultado
    const c = proc.asis.calc;
    const ctl = procControles(c, proc.asis.m);
    const ok = ctl.filter(x => x.ok).length;
    return `<h2>✔ Resultado del proceso</h2>
        <div class="metrics pc-kpis">
            ${[['Costos del período', pcS(c.costoPeriodo, 0)], ['Producción terminada', pcS(c.produccionTerminada, 0)], ['Costo unitario total', pcCU(c.cuTotal)],
               ['Inventario final en proceso', pcS(c.ifpp, 0)], ['Pérdida anormal', pcS(c.perdidaAnormal, 0)], ['Controles de cuadre', ok + ' / ' + ctl.length]]
               .map(([l, v]) => `<div class="metric"><div class="metric-label">${l}</div><strong>${v}</strong></div>`).join('')}
        </div>
        <div class="table-container"><table>
            <thead><tr><th>Departamento</th><th class="num">UTT</th><th class="num">UIFPP</th><th class="num">UP</th><th class="num">Costos del período</th>
                <th class="num">CU dpto</th><th class="num">CU acumulado</th><th class="num">Costo transferido</th><th>Cuadre</th></tr></thead>
            <tbody>${c.dptos.map(r => `<tr><td><span class="pc-dnum">${r.i + 1}</span>${esc(r.nombre)}</td><td class="num">${pcN(r.utt)}</td><td class="num">${pcN(r.uifpp)}</td>
                <td class="num">${pcN(r.up)}</td><td class="num">${pcS(r.costoPeriodo)}</td><td class="num">${pcCU(r.cuDpto)}</td><td class="num"><b>${pcCU(r.cuAcum)}</b></td>
                <td class="num">${pcS(r.costoUTT)}</td><td>${r.balanceOk && Math.abs(r.diferencia) < 0.05 ? '<span class="pc-ok">✔</span>' : '<span class="pc-bad">✖</span>'}</td></tr>`).join('')}</tbody>
        </table></div>
        ${c.avisos.length ? `<div class="pc-avisos">${c.avisos.map(a => `<div class="pc-aviso pc-aviso-${a.t}">${esc(a.m)}</div>`).join('')}</div>` : ''}
        <div class="pc-asis-nav">
            <button class="btn" onclick="procAsisIr(${proc.asis.paso - 1})">← Corregir datos</button>
            <div></div>
            <button class="btn btn-success pc-btn-grande" onclick="procAsisAplicar()" ${proc.cerrado ? 'disabled title="Período cerrado"' : ''}>
                💾 Guardar en ${esc(procNombreMes(proc.periodo))} y abrir el Tablero de control</button>
        </div>`;
}

function procAsisSet(el) {
    const m = proc.asis.m, f = el.dataset.f;
    const texto = ['empresa', 'unidad', 'metodo', 'nombre', 'perdida'].includes(f);
    const v = texto ? el.value : procNum(el.value);
    if (f === 'empresa' || f === 'metodo') m[f] = v;
    else if (f === 'unidad') m.dptos.forEach(d => { d.unidad = v; });
    else if (el.dataset.k !== undefined) m.dptos[+el.dataset.d].elementos[+el.dataset.k][f] = v;
    else m.dptos[+el.dataset.d][f] = v;
    proc.asis.calc = procCalcular(m);
    procAsisGuardarBorrador();
    procAsisVivo();
}

function procAsisNumDptos(n) {
    const m = proc.asis.m, u = m.dptos[0].unidad;
    while (m.dptos.length < n) {
        const k = m.dptos.length + 1;
        let id = 'D' + k;
        while (m.dptos.some(d => d.id === id)) id = 'D' + Math.floor(Math.random() * 9000 + 1000);
        m.dptos.push(procDpto(id, 'Dpto ' + k, { unidad: u, enlazar: true }));
    }
    if (m.dptos.length > n) {
        if (!confirm(`Se quitarán ${m.dptos.length - n} departamento(s) con sus datos. ¿Continuar?`)) { procRenderAsistente(); return; }
        m.dptos.length = n;
    }
    m.dptos[0].enlazar = false;
    procAsisGuardarBorrador();
    procRenderAsistente();
}

function procAsisValidar() {
    const p = procAsisPasos()[proc.asis.paso], c = proc.asis.calc;
    if (p.t === 'config' && proc.asis.m.dptos.some(d => !String(d.nombre).trim())) return 'Escriba el nombre de todos los departamentos.';
    if (p.t === 'unidades') {
        const r = c.dptos[p.i];
        if (r.porContabilizar <= 0) return 'Ingrese las unidades iniciadas o recibidas.';
        if (r.uifpp < 0) return `Las unidades contabilizadas superan a las por contabilizar en ${pcN(-r.uifpp)}.`;
        if (r.ut <= 0) return 'Debe haber unidades terminadas (UTT o UTNT).';
    }
    if (p.t === 'costos') {
        const r = c.dptos[p.i];
        if (r.elementos.some(e => e.avIF < 0 || e.avIF > 100 || e.avII < 0 || e.avII > 100)) return 'Los % de avance deben estar entre 0 y 100.';
        if (r.costoPeriodo <= 0) return 'Ingrese al menos un costo del período.';
    }
    return '';
}

function procAsisSiguiente() {
    const err = procAsisValidar();
    if (err) { document.getElementById('pcAsisError').textContent = '⚠️ ' + err; return; }
    procAsisIr(proc.asis.paso + 1);
}

function procAsisIr(j) {
    const n = procAsisPasos().length;
    if (j < 0 || j >= n) return;
    // No se puede saltar hacia adelante sin validar los pasos intermedios
    while (j > proc.asis.paso) {
        const err = procAsisValidar();
        if (err) { procRenderAsistente(); document.getElementById('pcAsisError').textContent = '⚠️ ' + err; return; }
        proc.asis.paso++;
    }
    proc.asis.paso = j;
    procAsisGuardarBorrador();
    procRenderAsistente();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function procAsisAplicar() {
    if (procBloqueado()) return;
    if (!confirm(`¿Reemplazar los datos de ${procNombreMes(proc.periodo)} con lo ingresado en el asistente?`)) return;
    proc.modelo = JSON.parse(JSON.stringify(proc.asis.m));
    proc.modelo.caso = proc.asis.m.caso || 'manual';
    proc.dptoActivo = 0;
    procRecalcular(true);
    await procGuardar();
    await procRegistrar('Datos ingresados con el asistente', `${proc.modelo.dptos.length} dptos · ${proc.modelo.metodo === 'peps' ? 'PEPS' : 'Promedio ponderado'} · costo terminado ${pcS(proc.calc.produccionTerminada)}`);
    proc.asis = null;
    try { localStorage.removeItem(PROC_BORRADOR_KEY); } catch (e) { /* sin almacenamiento */ }
    procRenderAsistente();
    procAbrirControl();
}

// Panel derecho: el proceso se arma a medida que se ingresan los datos
function procAsisVivo() {
    const el = document.getElementById('pcAsisVivo');
    const pasos = procAsisPasos(), p = pasos[proc.asis.paso], c = proc.asis.calc;
    const set = (id, h) => { const x = document.getElementById(id); if (x) x.innerHTML = h; };

    // Datos calculados dentro del formulario
    if (p.t === 'unidades') {
        const r = c.dptos[p.i];
        set('pcAsisUifpp', `<span class="${r.uifpp < 0 ? 'pc-neg' : ''}">${pcN(r.uifpp)} ${esc(r.unidad)}</span>`);
        set('pcAsisUprod', pcN(r.uprod));
    }
    if (p.t === 'costos') {
        const r = c.dptos[p.i];
        const da = r.elementos.find(e => e.transferido);
        if (da) set('pcAsisDA', pcS(da.costo));
        r.elementos.filter(e => !e.transferido).forEach((e, k) => { set('pcAsisUEQ' + k, pcN(e.ueq, 2)); set('pcAsisCU' + k, pcCU(e.cu)); });
    }
    if (!el) return;

    // Hasta qué dpto están completos los datos
    const hecho = i => pasos.findIndex(x => x.t === 'costos' && x.i === i) < proc.asis.paso;
    const enCurso = i => p.i === i;
    const cadena = c.dptos.map((r, i) => {
        const estado = hecho(i) ? 'listo' : enCurso(i) ? 'curso' : 'pend';
        const mostrar = estado !== 'pend';
        return `<div class="pc-v-dpto pc-v-${estado}">
            <div class="pc-v-head"><span class="pc-dnum">${i + 1}</span>${esc(r.nombre)}
                <small>${estado === 'listo' ? '✔ listo' : estado === 'curso' ? '✎ ingresando' : 'pendiente'}</small></div>
            ${mostrar ? `<div class="pc-v-datos">
                <span>Entra <b>${pcN(r.porContabilizar)}</b></span><span>UTT <b>${pcN(r.utt)}</b></span>
                <span>UIFPP <b class="${r.uifpp < 0 ? 'pc-neg' : ''}">${pcN(r.uifpp)}</b></span><span>UP <b>${pcN(r.up)}</b></span>
                ${hecho(i) || p.t === 'costos' ? `<span>CU <b>${pcCU(r.cuAcum)}</b></span><span>Transfiere <b>${pcS(r.costoUTT, 0)}</b></span>` : ''}
            </div>` : ''}
        </div>${i < c.dptos.length - 1 ? '<div class="pc-v-flecha">↓</div>' : ''}`;
    }).join('') + `<div class="pc-v-flecha">↓</div><div class="pc-v-almacen">🏬 Almacén de productos terminados
        ${hecho(c.dptos.length - 1) ? `<b>${pcN(c.unidadesTerminadas)} ${esc(c.ultimo.unidad)} · ${pcS(c.produccionTerminada)}</b>` : '<small>se completa al final</small>'}</div>`;

    let detalle = '';
    if (p.t === 'config') {
        detalle = `<div class="pc-v-detalle"><div class="pc-v-tit">Así quedará la cadena</div>
            <div class="pc-formula">${c.dptos.map(r => esc(r.nombre)).join(' → ')} → Almacén</div>
            <div class="pc-muted">Método: ${proc.asis.m.metodo === 'peps' ? 'PEPS' : 'Promedio ponderado'} · Unidad: ${esc(proc.asis.m.dptos[0].unidad)}</div></div>`;
    } else if (p.t === 'unidades') {
        const r = c.dptos[p.i];
        detalle = `<div class="pc-v-detalle"><div class="pc-v-tit">Ecuación de unidades · Dpto ${p.i + 1}</div>
            <div class="pc-formula">${pcN(r.uiipp)} + ${pcN(r.uprod)} + ${pcN(r.uag)} = ${pcN(r.utt)} + ${pcN(r.utnt)} + ${pcN(r.up)} + <b>${pcN(r.uifpp)}</b></div>
            <div class="pc-muted">UIIPP + UPROD + UAg = UTT + UTNT + UP + UIFPP</div>
            <div class="pc-v-check ${r.balanceOk ? 'ok' : 'bad'}">${r.balanceOk ? `✔ Cuadra: ${pcN(r.porContabilizar)} ${esc(r.unidad)}` : '✖ No cuadra: revise UTT, UTNT o UP'}</div></div>`;
    } else if (p.t === 'costos') {
        const r = c.dptos[p.i];
        detalle = `<div class="pc-v-detalle"><div class="pc-v-tit">Cálculo en vivo · Dpto ${p.i + 1}</div>
            <table class="pc-mini"><thead><tr><th>Elemento</th><th class="num">UEQ</th><th class="num">CUEQ</th></tr></thead>
            ${r.elementos.map(e => `<tr><td>${esc(e.transferido ? 'Dpto anterior' : e.cod)}</td><td class="num">${pcN(e.ueq, 2)}</td><td class="num">${pcCU(e.cu)}</td></tr>`).join('')}
            <tr class="pc-total"><td>CU acumulado</td><td></td><td class="num">${pcCU(r.cuAcum)}</td></tr></table>
            <div class="pc-v-asig">
                <span>Transferido <b>${pcS(r.costoUTT)}</b></span>${r.costoUTNT ? `<span>UTNT <b>${pcS(r.costoUTNT)}</b></span>` : ''}
                <span>IFPP <b>${pcS(r.costoIF)}</b></span>${r.costoUP ? `<span class="pc-neg">Pérdida <b>${pcS(r.costoUP)}</b></span>` : ''}
            </div></div>`;
    }
    el.innerHTML = `<div class="pc-v-cadena">${cadena}</div>${detalle}`;
}

// ==================== CONTROLES DE CUADRE ====================
function procControles(c, m) {
    const out = [];
    c.dptos.forEach((r, i) => {
        out.push({ ok: r.balanceOk, d: i, t: `${r.nombre}: unidades por contabilizar = contabilizadas`, v: `${pcN(r.porContabilizar)} = ${pcN(r.utt + r.utnt + r.up + r.uifpp)}` });
        out.push({ ok: Math.abs(r.diferencia) < 0.05, d: i, t: `${r.nombre}: costos por contabilizar = costos asignados`, v: `${pcS(r.cargo)} − ${pcS(r.asignado)} = ${pcS(r.diferencia)}` });
        const sig = c.dptos[i + 1];
        if (sig) {
            const da = sig.elementos.find(e => e.transferido);
            out.push({ ok: da && Math.abs(da.costo - r.costoUTT) < 0.01, d: i, t: `Transferencia ${r.nombre} → ${sig.nombre}`, v: `${pcS(r.costoUTT)} enviado = ${pcS(da ? da.costo : 0)} recibido` });
            if (sig.uprod !== r.utt) out.push({ ok: false, d: i + 1, t: `${sig.nombre}: recibe las unidades que transfirió ${r.nombre}`, v: `${pcN(r.utt)} ≠ ${pcN(sig.uprod)}` });
        }
    });
    if (c === proc.calc) {
        const as = procAsientos();
        const d = as.reduce((s, a) => s + a.debe.reduce((x, y) => x + y[2], 0), 0), h = as.reduce((s, a) => s + a.haber.reduce((x, y) => x + y[2], 0), 0);
        out.push({ ok: Math.abs(d - h) < 0.01, t: 'Libro diario: Debe = Haber', v: `${pcS(d)} = ${pcS(h)}` });
    }
    if (c.almacen) {
        const a = c.almacen, ec = procEstadoCostos(c);
        out.push({ ok: a.ventasU <= a.dispU + 1e-6, t: 'Almacén: ventas ≤ unidades disponibles', v: `${pcN(a.ventasU)} ≤ ${pcN(a.dispU)}` });
        out.push({ ok: Math.abs(ec.terminado - c.produccionTerminada) < 0.05, t: 'Estado de costos = producción transferida al almacén', v: `${pcS(ec.terminado)} = ${pcS(c.produccionTerminada)}` });
        out.push({ ok: !a.huerfanos, t: 'Documentos fuente con dpto y elemento válidos', v: `${a.huerfanos} sin destino` });
    }
    const entra = c.ciipp + c.costoPeriodo, sale = c.produccionTerminada + c.ifpp + c.utnt + c.perdidaAnormal;
    out.push({ ok: Math.abs(entra - sale) < 0.05, t: 'Costo total: inventario inicial + período = terminado + IFPP + UTNT + pérdida', v: `${pcS(entra)} = ${pcS(sale)}` });
    return out;
}

// ==================== TRAZABILIDAD ====================
// Cada clave devuelve { titulo, valor, formula, filas: [[concepto, cálculo, valor, dptoOrigen]] }
function procTraza(clave) {
    const c = proc.calc, P = clave.split(':');
    const nomEl = e => e.transferido ? 'Costo del dpto anterior' : e.cod + ' · ' + e.nombre;
    const origen = e => e.fuente === 'docs' ? `Σ ${e.docs} documentos fuente` : 'Ingresado a mano';
    const docsDe = (r, e) => (proc.modelo.movimientos || []).filter(x => x.dpto === r.d.id && x.elem === e.cod)
        .map(x => [`🧾 ${x.numero} · ${x.fecha}`, x.glosa, pcS(procNum(x.monto)), r.i]);
    const a = c.almacen;
    const porEl = (campo, calc) => c.dptos.flatMap(r => r.elementos.filter(e => e[campo] > 0.000001).map(e => [`${r.nombre} · ${nomEl(e)}`, calc(r, e), pcS(e[campo]), r.i]));
    switch (P[0]) {
        case 'costoPeriodo':
            return { titulo: 'Costos del período', valor: pcS(c.costoPeriodo), formula: 'Σ (MP + MOD + CIF) ingresados en cada departamento',
                filas: c.dptos.flatMap(r => r.elementos.filter(e => !e.transferido).map(e => [`${r.nombre} · ${nomEl(e)}`, origen(e), pcS(e.costo), r.i])) };
        case 'terminada': {
            const r = c.ultimo;
            return { titulo: 'Producción terminada (al almacén)', valor: pcS(c.produccionTerminada),
                formula: `UTT${r.i + 1} × CU acumulado = ${pcN(r.utt)} × ${pcCU(r.cuUTT)}`,
                filas: r.elementos.map(e => [nomEl(e), `${pcN(r.utt)} × ${pcCU(e.cu)}`, pcS(r.ut ? e.cUT * r.utt / r.ut : 0), r.i]) };
        }
        case 'cu':
            return { titulo: 'Costo unitario total', valor: pcCU(c.cuTotal),
                formula: 'CU acumulado del último dpto = CUEQ del dpto anterior (ajustado) + Σ CUEQ propios',
                filas: [...c.dptos.map(r => [`${r.nombre} · CU del dpto`, r.elementos.filter(e => !e.transferido).map(e => pcCU(e.cu)).join(' + '), pcCU(r.cuDpto), r.i]),
                        ...c.dptos.filter(r => r.i > 0 && Math.abs(r.ajuste) > 1e-9).map(r => [`${r.nombre} · ajuste del costo anterior`, `${pcCU(r.cuRecibido)} → ${pcCU(r.cuAjustado)} (UAg / UP)`, pcCU(r.ajuste), r.i]),
                        ['Σ CUᵢ (suma simple de la pizarra)', '', pcCU(c.sumaCU), null]] };
        case 'ifpp':
            return { titulo: 'Inventario final de productos en proceso', valor: pcS(c.ifpp), formula: 'Σ UIFPP × % avance × CUEQ', filas: porEl('cIF', (r, e) => `${pcN(r.uifpp)} × ${pcP(e.avIF, 2)} × ${pcCU(e.cu)}`) };
        case 'utnt':
            return { titulo: 'Terminadas y no transferidas', valor: pcS(c.utnt), formula: 'Σ UTNT × CU acumulado',
                filas: c.dptos.filter(r => r.costoUTNT).map(r => [r.nombre, `${pcN(r.utnt)} × ${pcCU(r.costoUTNT / r.utnt)}`, pcS(r.costoUTNT), r.i]) };
        case 'perdida':
            return { titulo: 'Pérdida anormal (gasto del período)', valor: pcS(c.perdidaAnormal), formula: 'Σ UP × % avance al perderse × CUEQ (solo pérdidas anormales)',
                filas: porEl('cUP', (r, e) => `${pcN(r.up)} × ${pcP(e.transferido ? 100 : r.d.avPerdida, 0)} × ${pcCU(e.cu)}`) };
        case 'normal':
            return { titulo: 'Pérdida normal absorbida', valor: pcS(c.costoNormal), formula: 'No entra a UEQ: su costo se reparte entre las unidades buenas',
                filas: porEl('cNormal', (r, e) => `${pcN(r.up)} × ${pcCU(e.cu)} (referencial)`) };
        case 'el': {
            const r = c.dptos[+P[1]], e = r.elementos[+P[2]], campo = P[3], peps = c.metodo === 'peps';
            const base = { titulo: `${r.nombre} · ${nomEl(e)}` };
            if (campo === 'ueq') return { ...base, valor: pcN(e.ueq, 2) + ' UEQ',
                formula: `UEQ = UT${peps ? ' − %av × UIIPP' : ''} + %av × UIFPP${e.ueqUP ? ' + %av × UP' : ''}`,
                filas: [['UT = UTT + UTNT', `${pcN(r.utt)} + ${pcN(r.utnt)}`, pcN(e.ueqUT), r.i],
                        ...(peps && r.uiipp ? [['− avance previo del UIIPP', `${pcP(e.avII, 2)} × ${pcN(r.uiipp)}`, pcN(e.ueqII, 2), r.i]] : []),
                        ['UIFPP equivalente', `${pcP(e.avIF, 2)} × ${pcN(r.uifpp)}`, pcN(e.ueqIF, 2), r.i],
                        ...(e.ueqUP ? [['Pérdida anormal equivalente', `${pcP(e.transferido ? 100 : r.d.avPerdida, 0)} × ${pcN(r.up)}`, pcN(e.ueqUP, 2), r.i]] : [])] };
            if (campo === 'cu') return { ...base, valor: pcCU(e.cu), formula: `CUEQ = ${peps ? 'costo del período' : '(costo UIIPP + costo del período)'} / UEQ`,
                filas: [...(!peps ? [['Costo en el inventario inicial', e.transferido ? 'Dato ingresado' : 'Dato ingresado', pcS(e.ciipp), r.i]] : []),
                        [e.transferido ? 'Costo recibido del dpto anterior' : 'Costo del período', e.transferido ? `UTT del ${c.dptos[r.i - 1].nombre}` : origen(e), pcS(e.costo), e.transferido ? r.i - 1 : r.i],
                        ['UEQ', 'ver fórmula de UEQ', pcN(e.ueq, 2), r.i],
                        ['CUEQ', `${pcS(e.base)} / ${pcN(e.ueq, 2)}`, pcCU(e.cu), r.i],
                        ...(e.transferido ? [] : docsDe(r, e))] };
            if (campo === 'cut') return { ...base, valor: pcS(e.cUT), formula: peps ? 'Costo UIIPP + (UT − %av × UIIPP) × CUEQ' : 'UT × CUEQ',
                filas: [['Unidades terminadas (UT)', `${pcN(r.ut)} × ${pcCU(e.cu)}`, pcS(e.cUT), r.i],
                        ['→ a UTT (transferidas)', `${pcN(r.utt)} / ${pcN(r.ut)} del total`, pcS(r.ut ? e.cUT * r.utt / r.ut : 0), r.i],
                        ['→ a UTNT (no transferidas)', `${pcN(r.utnt)} / ${pcN(r.ut)} del total`, pcS(r.ut ? e.cUT * r.utnt / r.ut : 0), r.i]] };
            if (campo === 'cif') return { ...base, valor: pcS(e.cIF), formula: 'UIFPP × % avance × CUEQ', filas: [['Inventario final', `${pcN(r.uifpp)} × ${pcP(e.avIF, 2)} × ${pcCU(e.cu)}`, pcS(e.cIF), r.i]] };
            if (campo === 'cup') return { ...base, valor: pcS(e.cUP), formula: 'UP × % avance al perderse × CUEQ', filas: [['Pérdida anormal', `${pcN(r.up)} × ${pcP(e.transferido ? 100 : r.d.avPerdida, 0)} × ${pcCU(e.cu)}`, pcS(e.cUP), r.i]] };
            return { ...base, valor: pcS(e.cargo), formula: 'Costo por contabilizar = costo en UIIPP + costo del período',
                filas: [['Costo en UIIPP', 'Dato ingresado', pcS(e.ciipp), r.i], [e.transferido ? 'Recibido del dpto anterior' : 'Costo del período', e.transferido ? 'Calculado' : origen(e), pcS(e.costo), e.transferido ? r.i - 1 : r.i],
                        ...(e.transferido ? [] : docsDe(r, e))] };
        }
        case 'ventas':
            return { titulo: 'Ventas netas del período', valor: pcS(a.ventasS), formula: 'Σ cantidad × precio de venta (sin IGV)',
                filas: a.ventas.map(v => [`${v.numero} · ${v.fecha}`, `${pcN(v.unidades)} × ${pcCU(v.precio)} · ${v.cliente || ''}`, pcS(v.unidades * v.precio), null]) };
        case 'costoVentas':
            return { titulo: 'Costo de ventas', valor: pcS(a.costoVentas), formula: 'Unidades vendidas × costo promedio ponderado del almacén',
                filas: [['Inventario inicial PT', `${pcN(a.iiptU)} ${a.unidad}`, pcS(a.iiptC), null],
                        ['(+) Producción terminada', `${pcN(a.prodU)} ${a.unidad} del último dpto`, pcS(a.prodC), c.ultimo.i],
                        ['= Disponible', `${pcN(a.dispU)} ${a.unidad}`, pcS(a.dispC), null],
                        ['Costo promedio', `${pcS(a.dispC)} / ${pcN(a.dispU)}`, pcCU(a.cuProm), null],
                        ['Costo de ventas', `${pcN(a.ventasU)} × ${pcCU(a.cuProm)}`, pcS(a.costoVentas), null],
                        ['Inventario final PT', `${pcN(a.ifptU)} ${a.unidad}`, pcS(a.ifptC), null]] };
        case 'utilBruta':
            return { titulo: 'Utilidad bruta', valor: pcS(a.utilBruta), formula: 'Ventas − costo de ventas',
                filas: [['Ventas', '', pcS(a.ventasS), null], ['(−) Costo de ventas', '', pcS(a.costoVentas), null], ['= Utilidad bruta', `margen ${pcP(a.ventasS ? a.utilBruta / a.ventasS * 100 : 0)}`, pcS(a.utilBruta), null]] };
        case 'utilOper':
            return { titulo: 'Utilidad operativa', valor: pcS(a.utilOper), formula: 'Utilidad bruta − gastos de administración − gastos de ventas − pérdida anormal',
                filas: [['Utilidad bruta', '', pcS(a.utilBruta), null], ['(−) Gastos de administración', 'Dato ingresado', pcS(a.gastosAdm), null],
                        ['(−) Gastos de ventas', 'Dato ingresado', pcS(a.gastosVta), null], ['(−) Pérdida anormal de producción', 'Calculado', pcS(c.perdidaAnormal), null]] };
        case 'presu': {
            const F = procPresupuestoFilas(proc.modelo, c);
            return { titulo: 'Variación contra presupuesto', valor: pcS(F.reduce((s, f) => s + f.varS, 0)), formula: 'Costo real − presupuesto (positivo = desfavorable)',
                filas: F.flatMap(f => f.els.filter(x => x.presu).map(x => [`${f.r.nombre} · ${x.e.cod}`, `${pcS(x.real)} − ${pcS(x.presu)} (${pcP(x.varP)})`, pcS(x.varS), f.r.i])) };
        }
        case 'docs': {
            const movs = proc.modelo.movimientos || [];
            return { titulo: 'Documentos fuente del período', valor: movs.length + ' documentos', formula: 'Cada costo del período respaldado por su documento',
                filas: movs.slice().sort((x, y) => x.fecha.localeCompare(y.fecha)).map(x => { const i = proc.modelo.dptos.findIndex(d => d.id === x.dpto);
                    return [`🧾 ${x.numero} · ${x.elem}`, `${x.fecha} · ${x.glosa}`, pcS(procNum(x.monto)), i >= 0 ? i : null]; }) };
        }
        case 'dpto': {
            const r = c.dptos[+P[1]], campo = P[2];
            if (campo === 'uifpp') return { titulo: `${r.nombre} · UIFPP`, valor: pcN(r.uifpp) + ' ' + r.unidad, formula: 'UIFPP = UIIPP + UPROD + UAg − UTT − UTNT − UP',
                filas: [['UIIPP', 'Dato ingresado', pcN(r.uiipp), r.i], ['UPROD', r.i ? 'UTT del dpto anterior' : 'Dato ingresado', pcN(r.uprod), r.i ? r.i - 1 : r.i],
                        ['UAg', 'Dato ingresado', pcN(r.uag), r.i], ['− UTT', 'Dato ingresado', pcN(r.utt), r.i], ['− UTNT', 'Dato ingresado', pcN(r.utnt), r.i],
                        ['− UP', 'Dato ingresado', pcN(r.up), r.i], ['= UIFPP', 'Calculado', pcN(r.uifpp), r.i]] };
            return { titulo: `${r.nombre} · unidades terminadas`, valor: pcS(r.costoUT), formula: `UT × CU acumulado = ${pcN(r.ut)} × ${pcCU(r.ut ? r.costoUT / r.ut : 0)}`,
                filas: [...r.elementos.map(e => [nomEl(e), `${pcN(r.ut)} × ${pcCU(e.cu)}`, pcS(e.cUT), r.i]),
                        ['→ Transferido al siguiente dpto (UTT)', `${pcN(r.utt)} unidades`, pcS(r.costoUTT), r.i],
                        ...(r.utnt ? [['→ Queda como terminado no transferido (UTNT)', `${pcN(r.utnt)} unidades`, pcS(r.costoUTNT), r.i]] : [])] };
        }
    }
    return null;
}

function procTrazaMostrar(clave) {
    const t = procTraza(clave), box = document.getElementById('pcTraza');
    if (!t || !box) return;
    document.querySelectorAll('.pc-ctl [data-traza].sel').forEach(x => x.classList.remove('sel'));
    document.querySelectorAll(`.pc-ctl [data-traza="${clave}"]`).forEach(x => x.classList.add('sel'));
    box.innerHTML = `
        <div class="pc-tz-head"><div><div class="pc-tz-eyebrow">🔎 Trazabilidad</div><h3>${esc(t.titulo)}</h3></div>
            <button class="pc-x" onclick="procTrazaCerrar()" title="Cerrar">✕</button></div>
        <div class="pc-tz-valor">${t.valor}</div>
        <div class="pc-formula">${esc(t.formula)}</div>
        <table class="pc-mini pc-tz-tabla"><thead><tr><th>Concepto</th><th>Cálculo / origen</th><th class="num">Valor</th></tr></thead>
            <tbody>${t.filas.map(f => `<tr><td>${esc(f[0])}${f[3] !== null && f[3] !== undefined ? `<br><a class="pc-tz-ir" onclick="procCtlIrDato(${f[3]})">↗ ver dato en Dpto ${f[3] + 1}</a>` : ''}</td>
                <td class="pc-calc">${esc(f[1])}</td><td class="num"><b>${f[2]}</b></td></tr>`).join('')}</tbody></table>
        <div class="pc-tz-pie">Calculado con los datos guardados de ${esc(procNombreMes(proc.periodo))} · ${proc.calc.metodo === 'peps' ? 'PEPS' : 'Promedio ponderado'}</div>`;
    box.classList.add('abierto');
}

function procTrazaCerrar() {
    const box = document.getElementById('pcTraza');
    if (box) box.classList.remove('abierto');
    document.querySelectorAll('.pc-ctl [data-traza].sel').forEach(x => x.classList.remove('sel'));
}

function procCtlIrDato(i) { procCerrarControl(); procIrDpto(i); }

// El Tablero de control está en js/proc-tablero.js
