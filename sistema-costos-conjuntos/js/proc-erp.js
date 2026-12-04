// ==================== MÓDULOS ERP: DOCUMENTOS, ALMACÉN, ESTADOS, PRESUPUESTO, HISTÓRICO ====================
// Todo se guarda dentro del modelo JSON del período (proc_modelos.datos):
//   movimientos: documentos fuente [{ id, fecha, tipo, numero, dpto, elem, glosa, monto }]
//                → si un elemento tiene documentos, su costo del período = Σ documentos
//   almacen:     { iiptU, iiptC, ventas: [{ id, fecha, numero, cliente, unidades, precio }], gastosAdm, gastosVta }
//   presupuesto: { [idDpto]: { [codElemento]: monto, cuEst } }

const PROC_TIPOS_DOC = {
    VS: { nombre: 'Vale de salida de almacén', elem: 'MP' },
    PL: { nombre: 'Planilla de remuneraciones', elem: 'MOD' },
    FA: { nombre: 'Factura de proveedor', elem: 'CIF' },
    RS: { nombre: 'Recibo de servicios', elem: 'CIF' },
    DP: { nombre: 'Asiento de depreciación', elem: 'CIF' },
    OT: { nombre: 'Otro documento', elem: '' }
};

// ==================== CÁLCULOS ====================
function procDocsDe(m, d, e) {
    const docs = (m.movimientos || []).filter(x => x.dpto === d.id && x.elem === e.cod);
    return { n: docs.length, total: docs.reduce((s, x) => s + procNum(x.monto), 0), docs };
}

function procCostoElemento(m, d, e) {
    const x = procDocsDe(m, d, e);
    return x.n ? { costo: x.total, fuente: 'docs', docs: x.n } : { costo: procNum(e.costo), fuente: 'manual', docs: 0 };
}

function procCalcularAlmacen(m, c) {
    const a = m.almacen || {};
    const unidad = c.ultimo ? c.ultimo.unidad : 'unidades';
    const iiptU = procNum(a.iiptU), iiptC = procNum(a.iiptC);
    const prodU = c.unidadesTerminadas, prodC = c.produccionTerminada;
    const dispU = iiptU + prodU, dispC = iiptC + prodC;
    const cuProm = dispU > 0 ? dispC / dispU : 0;
    const ventas = (a.ventas || []).map(v => ({ ...v, unidades: procNum(v.unidades), precio: procNum(v.precio) }))
        .sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
    const ventasU = ventas.reduce((s, v) => s + v.unidades, 0);
    const ventasS = ventas.reduce((s, v) => s + v.unidades * v.precio, 0);
    const costoVentas = ventasU * cuProm;
    const gastosAdm = procNum(a.gastosAdm), gastosVta = procNum(a.gastosVta);
    const utilBruta = ventasS - costoVentas;
    const utilOper = utilBruta - gastosAdm - gastosVta - c.perdidaAnormal;
    if (ventasU > dispU + 1e-6) c.avisos.push({ t: 'error', m: `Almacén: se vendieron ${pcN(ventasU)} ${unidad} pero solo hay ${pcN(dispU)} disponibles.` });
    // Documentos que no apuntan a ningún elemento existente
    const huerfanos = (m.movimientos || []).filter(x => !m.dptos.some(d => d.id === x.dpto && d.elementos.some(e => e.cod === x.elem)));
    if (huerfanos.length) c.avisos.push({ t: 'warn', m: `${huerfanos.length} documento(s) fuente no corresponden a ningún dpto/elemento y no se están costeando.` });
    return { unidad, iiptU, iiptC, prodU, prodC, dispU, dispC, cuProm, ventas, ventasU, ventasS, costoVentas,
             ifptU: dispU - ventasU, ifptC: dispC - costoVentas, gastosAdm, gastosVta, utilBruta, utilOper, huerfanos: huerfanos.length };
}

// Genera documentos fuente de ejemplo que suman exactamente el costo actual de cada elemento
function procGenerarDocs(m, periodo) {
    const plan = {
        MP:  [['VS', .45, 'Salida de almacén – 1ra semana', 5], ['VS', .35, 'Salida de almacén – 2da y 3ra semana', 15], ['VS', .20, 'Salida de almacén – cierre de mes', 26]],
        MOD: [['PL', .50, 'Planilla 1ra quincena', 15], ['PL', .50, 'Planilla 2da quincena', 28]],
        CIF: [['RS', .30, 'Recibo de energía eléctrica y agua', 10], ['FA', .30, 'Factura de mantenimiento y repuestos', 20], ['DP', .40, 'Depreciación de maquinaria del mes', 28]]
    };
    const cont = {}, mm = periodo.slice(2, 4) + periodo.slice(5, 7), movs = [];
    m.dptos.forEach(d => d.elementos.forEach(e => {
        const total = procNum(e.costo);
        if (total <= 0 || procDocsDe(m, d, e).n) return;
        const partes = plan[e.tipo || e.cod] || [['OT', 1, 'Costo del período', 28]];
        let resto = Math.round(total * 100);
        partes.forEach(([tipo, f, glosa, dia], j) => {
            const cent = j === partes.length - 1 ? resto : Math.round(total * f * 100);
            resto -= cent;
            cont[tipo] = (cont[tipo] || 0) + 1;
            movs.push({ id: 'M' + periodo.replace('-', '') + tipo + cont[tipo], fecha: `${periodo}-${String(dia).padStart(2, '0')}`, tipo,
                numero: `${tipo}-${mm}-${String(cont[tipo]).padStart(4, '0')}`, dpto: d.id, elem: e.cod,
                glosa: `${glosa} · ${e.nombre}`, monto: cent / 100 });
        });
    }));
    m.movimientos = [...(m.movimientos || []), ...movs];
    return movs.length;
}

// ==================== DOCUMENTOS FUENTE ====================
proc.docFiltro = { dpto: '', elem: '', q: '' };
proc.docForm = { dpto: '', tipo: 'VS' };

function procIrDocumentos(dpto, elem) {
    proc.docFiltro = { dpto: dpto || '', elem: elem || '', q: '' };
    procMostrarTab('documentos');
    procRenderDocumentos();
}

function procRenderDocumentos() {
    const box = document.getElementById('pcDocs');
    if (!box) return;
    const m = proc.modelo, movs = m.movimientos || [], dis = proc.cerrado ? 'disabled' : '';
    const nomD = id => (m.dptos.find(d => d.id === id) || {}).nombre || '¿' + id + '?';
    const nomE = (dId, cod) => { const d = m.dptos.find(x => x.id === dId); const e = d && d.elementos.find(x => x.cod === cod); return e ? e.nombre : '¿' + cod + '?'; };
    const f = proc.docFiltro;
    const lista = movs.filter(x => (!f.dpto || x.dpto === f.dpto) && (!f.elem || x.elem === f.elem)
        && (!f.q || (x.numero + ' ' + x.glosa).toLowerCase().includes(f.q.toLowerCase())))
        .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || String(a.numero).localeCompare(String(b.numero)));
    if (!proc.docForm.dpto || !m.dptos.some(d => d.id === proc.docForm.dpto)) proc.docForm.dpto = m.dptos[0].id;
    const dForm = m.dptos.find(d => d.id === proc.docForm.dpto);
    const elemSug = PROC_TIPOS_DOC[proc.docForm.tipo].elem;
    const cerrados = m.dptos.reduce((s, d) => s + d.elementos.filter(e => procDocsDe(m, d, e).n).length, 0);
    const totalEl = m.dptos.reduce((s, d) => s + d.elementos.length, 0);
    const [a, mm] = proc.periodo.split('-').map(Number);
    const ultimoDia = new Date(a, mm, 0).getDate();

    box.innerHTML = `
        <div class="pc-erp-kpis">
            <div><span>Documentos del período</span><b>${movs.length}</b></div>
            <div><span>Importe documentado</span><b>${pcS(movs.reduce((s, x) => s + procNum(x.monto), 0))}</b></div>
            <div><span>Elementos costeados con documentos</span><b>${cerrados} / ${totalEl}</b></div>
            <div><span>Elementos con monto manual</span><b>${totalEl - cerrados}</b></div>
        </div>

        <div class="card">
            <h2>🧾 Registrar documento</h2>
            <div class="pc-doc-form">
                <div class="form-group"><label>Fecha</label><input type="date" id="docFecha" class="pc-in-txt" min="${proc.periodo}-01" max="${proc.periodo}-${ultimoDia}" value="${proc.periodo}-${String(Math.min(new Date().getDate(), ultimoDia)).padStart(2, '0')}" ${dis}></div>
                <div class="form-group"><label>Tipo de documento</label><select id="docTipo" class="pc-in-sel" onchange="proc.docForm.tipo=this.value; procRenderDocumentos()" ${dis}>
                    ${Object.entries(PROC_TIPOS_DOC).map(([k, t]) => `<option value="${k}" ${proc.docForm.tipo === k ? 'selected' : ''}>${k} · ${esc(t.nombre)}</option>`).join('')}</select></div>
                <div class="form-group"><label>N° documento</label><input id="docNumero" class="pc-in-txt" value="${esc(procSiguienteNumero(proc.docForm.tipo))}" ${dis}></div>
                <div class="form-group"><label>Departamento</label><select id="docDpto" class="pc-in-sel" onchange="proc.docForm.dpto=this.value; procRenderDocumentos()" ${dis}>
                    ${m.dptos.map((d, i) => `<option value="${esc(d.id)}" ${d.id === proc.docForm.dpto ? 'selected' : ''}>${i + 1}. ${esc(d.nombre)}</option>`).join('')}</select></div>
                <div class="form-group"><label>Elemento del costo</label><select id="docElem" class="pc-in-sel" ${dis}>
                    ${dForm.elementos.map(e => `<option value="${esc(e.cod)}" ${(e.tipo || e.cod) === elemSug ? 'selected' : ''}>${esc(e.tipo || e.cod)} · ${esc(e.nombre)}</option>`).join('')}</select></div>
                <div class="form-group pc-doc-glosa"><label>Glosa / descripción</label><input id="docGlosa" class="pc-in-txt" placeholder="Ej. Consumo de azúcar refinada" ${dis}></div>
                <div class="form-group"><label>Importe (S/)</label><input id="docMonto" type="number" step="0.01" min="0" class="pc-in-num" ${dis}></div>
                <div class="form-group pc-doc-btn"><button class="btn btn-success" onclick="procRegistrarDoc()" ${dis}>＋ Registrar</button></div>
            </div>
            ${!movs.length ? `<div class="pc-nota">Este período aún no tiene documentos: los costos se toman de los montos ingresados a mano.
                <button class="btn btn-sm" onclick="procGenerarDocsUI()" ${dis}>⚡ Generar documentos de respaldo con los costos actuales</button></div>` : ''}
        </div>

        <div class="card">
            <h2>📚 Matriz documentos → costo del período</h2>
            <div class="table-container pc-sin-limite"><table>
                <thead><tr><th>Departamento</th>${['MP', 'MOD', 'CIF'].map(t => `<th class="num">${t}</th>`).join('')}<th class="num">Otros</th><th class="num">Total</th></tr></thead>
                <tbody>${m.dptos.map((d, i) => {
                    const celda = es => {
                        if (!es.length) return '<td class="num pc-muted">—</td>';
                        return `<td class="num">${es.map(e => { const x = procDocsDe(m, d, e);
                            return x.n ? `<a class="pc-doc-link" onclick="proc.docFiltro={dpto:'${esc(d.id)}',elem:'${esc(e.cod)}',q:''}; procRenderDocumentos()">${pcS(x.total)} <small>🧾${x.n}</small></a>`
                                       : `<span class="pc-muted" title="Monto ingresado a mano">${pcS(procNum(e.costo))} ✎</span>`; }).join('<br>')}</td>`;
                    };
                    const t = d.elementos.reduce((s, e) => s + procCostoElemento(m, d, e).costo, 0);
                    return `<tr><td><span class="pc-dnum">${i + 1}</span>${esc(d.nombre)}</td>
                        ${['MP', 'MOD', 'CIF'].map(tp => celda(d.elementos.filter(e => e.cod === tp))).join('')}
                        ${celda(d.elementos.filter(e => !['MP', 'MOD', 'CIF'].includes(e.cod)))}
                        <td class="num"><b>${pcS(t)}</b></td></tr>`;
                }).join('')}</tbody>
            </table></div>
            <div class="pc-muted pc-nota-sm">🧾 = costo armado con documentos · ✎ = monto ingresado a mano en "Datos de producción".</div>
        </div>

        <div class="card">
            <h2>📋 Registro de documentos <small class="pc-muted">${lista.length} de ${movs.length}</small></h2>
            <div class="pc-doc-filtros">
                <select class="pc-in-sel" onchange="proc.docFiltro.dpto=this.value; proc.docFiltro.elem=''; procRenderDocumentos()">
                    <option value="">Todos los departamentos</option>
                    ${m.dptos.map(d => `<option value="${esc(d.id)}" ${f.dpto === d.id ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}</select>
                <select class="pc-in-sel" onchange="proc.docFiltro.elem=this.value; procRenderDocumentos()">
                    <option value="">Todos los elementos</option>
                    ${[...new Set(m.dptos.filter(d => !f.dpto || d.id === f.dpto).flatMap(d => d.elementos.map(e => e.cod)))].map(c => `<option ${f.elem === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
                <input class="pc-in-txt" placeholder="Buscar N° o glosa…" value="${esc(f.q)}" onchange="proc.docFiltro.q=this.value; procRenderDocumentos()">
                ${f.dpto || f.elem || f.q ? `<button class="btn btn-sm" onclick="proc.docFiltro={dpto:'',elem:'',q:''}; procRenderDocumentos()">✕ Quitar filtros</button>` : ''}
            </div>
            <div class="table-container"><table>
                <thead><tr><th>Fecha</th><th>Documento</th><th>Departamento</th><th>Elemento</th><th>Glosa</th><th class="num">Importe</th><th></th></tr></thead>
                <tbody>${lista.map(x => `<tr>
                    <td>${esc(x.fecha)}</td><td><span class="pc-tag">${esc(x.tipo)}</span> ${esc(x.numero)}</td>
                    <td>${esc(nomD(x.dpto))}</td><td><span class="pc-el pc-el-${esc(x.elem)}">${esc(x.elem)}</span> ${esc(nomE(x.dpto, x.elem))}</td>
                    <td>${esc(x.glosa)}</td><td class="num">${pcS(procNum(x.monto))}</td>
                    <td><button class="pc-x" onclick="procQuitarDoc('${esc(x.id)}')" ${dis}>✕</button></td></tr>`).join('')
                    || '<tr><td colspan="7" class="pc-muted">Sin documentos para este filtro.</td></tr>'}
                    ${lista.length ? `<tr class="pc-total"><td colspan="5">Total</td><td class="num">${pcS(lista.reduce((s, x) => s + procNum(x.monto), 0))}</td><td></td></tr>` : ''}
                </tbody></table></div>
        </div>`;
}

function procSiguienteNumero(tipo) {
    const mm = proc.periodo.slice(2, 4) + proc.periodo.slice(5, 7);
    const n = (proc.modelo.movimientos || []).filter(x => x.tipo === tipo).length + 1;
    return `${tipo}-${mm}-${String(n).padStart(4, '0')}`;
}

async function procRegistrarDoc() {
    if (procBloqueado()) return;
    const v = id => document.getElementById(id).value;
    const monto = procNum(v('docMonto'));
    if (!v('docFecha') || !v('docFecha').startsWith(proc.periodo)) { showAlert('La fecha debe estar dentro de ' + procNombreMes(proc.periodo) + '.', 'error'); return; }
    if (monto <= 0) { showAlert('Ingrese un importe mayor a cero.', 'error'); return; }
    if (!v('docNumero').trim()) { showAlert('Ingrese el número de documento.', 'error'); return; }
    const m = proc.modelo;
    m.movimientos = m.movimientos || [];
    if (m.movimientos.some(x => x.numero === v('docNumero').trim())) { showAlert('Ese número de documento ya está registrado.', 'error'); return; }
    const d = m.dptos.find(x => x.id === v('docDpto')), e = d.elementos.find(x => x.cod === v('docElem'));
    // Al registrar el primer documento de un elemento, su monto manual deja de usarse
    const primero = !procDocsDe(m, d, e).n && procNum(e.costo) > 0;
    m.movimientos.push({ id: 'M' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), fecha: v('docFecha'), tipo: v('docTipo'),
        numero: v('docNumero').trim(), dpto: d.id, elem: e.cod, glosa: v('docGlosa').trim() || PROC_TIPOS_DOC[v('docTipo')].nombre, monto });
    procCambio(true);
    await procRegistrar('Documento registrado', `${v('docNumero')} · ${d.nombre} · ${e.cod} · ${pcS(monto)}`);
    showAlert(primero ? `✅ Registrado. Desde ahora el costo de ${e.cod} en ${d.nombre} es la suma de sus documentos (antes ${pcS(procNum(e.costo))} manual).` : '✅ Documento registrado.', 'success');
}

async function procQuitarDoc(id) {
    if (procBloqueado()) return;
    const m = proc.modelo, x = (m.movimientos || []).find(y => y.id === id);
    if (!x || !confirm(`¿Anular el documento ${x.numero} por ${pcS(procNum(x.monto))}?`)) return;
    m.movimientos = m.movimientos.filter(y => y.id !== id);
    procCambio(true);
    await procRegistrar('Documento anulado', `${x.numero} · ${pcS(procNum(x.monto))}`);
}

async function procGenerarDocsUI() {
    if (procBloqueado()) return;
    const n = procGenerarDocs(proc.modelo, proc.periodo);
    procCambio(true);
    await procRegistrar('Documentos generados', `${n} documentos de respaldo con los costos del período`);
    showAlert(`✅ Se generaron ${n} documentos. Los costos no cambian: ahora están respaldados documento por documento.`, 'success');
}

// ==================== ALMACÉN Y VENTAS ====================
function procRenderAlmacen() {
    const box = document.getElementById('pcAlmacen');
    if (!box) return;
    const a = proc.calc.almacen, m = proc.modelo, al = m.almacen || {}, dis = proc.cerrado ? 'disabled' : '', u = a.unidad;
    let saldoU = a.iiptU, saldoC = a.iiptC;
    const filas = [[`${proc.periodo}-01`, 'Saldo inicial', '', '', '', '', saldoU, saldoC]];
    saldoU += a.prodU; saldoC += a.prodC;
    filas.push([`${proc.periodo}-mes`, `Ingreso de producción terminada del mes (${proc.calc.ultimo ? proc.calc.ultimo.nombre : ''})`, a.prodU, a.prodU ? a.prodC / a.prodU : 0, a.prodC, '', saldoU, saldoC]);
    a.ventas.forEach(v => { saldoU -= v.unidades; saldoC -= v.unidades * a.cuProm;
        filas.push([v.fecha, `Venta ${v.numero} · ${v.cliente || ''}`, '', '', '', v.unidades, saldoU, saldoC, v.unidades * a.cuProm]); });

    box.innerHTML = `
        <div class="pc-erp-kpis">
            <div><span>Disponible para la venta</span><b>${pcN(a.dispU)} ${esc(u)}</b><small>${pcS(a.dispC)}</small></div>
            <div><span>Costo promedio ponderado</span><b>${pcCU(a.cuProm)}</b><small>costo por unidad (${esc(u)})</small></div>
            <div><span>Vendido</span><b>${pcN(a.ventasU)} ${esc(u)}</b><small>Ventas ${pcS(a.ventasS)}</small></div>
            <div><span>Inventario final PT</span><b>${pcN(a.ifptU)} ${esc(u)}</b><small>${pcS(a.ifptC)}</small></div>
        </div>
        <div class="pc-grid2 pc-grid-gap">
            <div class="card">
                <h2>🏬 Inventario inicial y gastos del período</h2>
                <div class="pc-asis-grid">
                    <div class="form-group"><label>Inventario inicial PT (${esc(u)})</label><input type="number" step="any" class="pc-in-num" value="${esc(al.iiptU || 0)}" oninput="procSetAlm('iiptU', this.value)" ${dis}></div>
                    <div class="form-group"><label>Costo del inventario inicial (S/)</label><input type="number" step="any" class="pc-in-num" value="${esc(al.iiptC || 0)}" oninput="procSetAlm('iiptC', this.value)" ${dis}></div>
                    <div class="form-group"><label>Gastos de administración (S/)</label><input type="number" step="any" class="pc-in-num" value="${esc(al.gastosAdm || 0)}" oninput="procSetAlm('gastosAdm', this.value)" ${dis}></div>
                    <div class="form-group"><label>Gastos de ventas (S/)</label><input type="number" step="any" class="pc-in-num" value="${esc(al.gastosVta || 0)}" oninput="procSetAlm('gastosVta', this.value)" ${dis}></div>
                </div>
                <div class="pc-nota">El inventario inicial se arrastra solo del cierre del mes anterior al crear un nuevo período.</div>
            </div>
            <div class="card">
                <h2>🧾 Registrar venta</h2>
                <div class="pc-asis-grid">
                    <div class="form-group"><label>Fecha</label><input type="date" id="vtaFecha" class="pc-in-txt" value="${proc.periodo}-15" ${dis}></div>
                    <div class="form-group"><label>Comprobante</label><input id="vtaNumero" class="pc-in-txt" value="F001-${String((al.ventas || []).length + 1).padStart(6, '0')}" ${dis}></div>
                    <div class="form-group"><label>Cliente</label><input id="vtaCliente" class="pc-in-txt" placeholder="Ej. Distribuidora Lima Norte" ${dis}></div>
                    <div class="form-group"><label>Cantidad (${esc(u)})</label><input id="vtaUnidades" type="number" step="any" min="0" class="pc-in-num" ${dis}></div>
                    <div class="form-group"><label>Precio unitario S/ (sin IGV)</label><input id="vtaPrecio" type="number" step="0.0001" min="0" class="pc-in-num" ${dis}></div>
                    <div class="form-group pc-doc-btn"><button class="btn btn-success" onclick="procAgregarVenta()" ${dis}>＋ Registrar venta</button></div>
                </div>
            </div>
        </div>
        <div class="card">
            <h2>📦 Kardex de productos terminados <small class="pc-muted">método promedio ponderado</small></h2>
            <div class="table-container pc-sin-limite"><table>
                <thead><tr><th>Fecha</th><th>Detalle</th><th class="num">Entrada</th><th class="num">C. unitario</th><th class="num">Costo entrada</th>
                    <th class="num">Salida</th><th class="num">Costo salida</th><th class="num">Saldo</th><th class="num">Saldo S/</th><th></th></tr></thead>
                <tbody>${filas.map((f, j) => `<tr class="${j === 0 ? 'pc-sub' : ''}">
                    <td>${esc(String(f[0]).replace('-mes', ' (mes)'))}</td><td>${esc(f[1])}</td>
                    <td class="num">${f[2] !== '' ? pcN(f[2]) : ''}</td><td class="num">${f[3] !== '' ? pcCU(f[3]) : (f[5] !== '' ? pcCU(a.cuProm) : '')}</td>
                    <td class="num">${f[4] !== '' ? pcS(f[4]) : ''}</td><td class="num">${f[5] !== '' ? pcN(f[5]) : ''}</td><td class="num">${f[8] !== undefined ? pcS(f[8]) : ''}</td>
                    <td class="num"><b>${pcN(f[6])}</b></td><td class="num ${f[6] < 0 ? 'pc-neg' : ''}"><b>${pcS(f[7])}</b></td>
                    <td>${j >= 2 ? `<button class="pc-x" onclick="procQuitarVenta('${esc(a.ventas[j - 2].id)}')" ${dis}>✕</button>` : ''}</td></tr>`).join('')}
                <tr class="pc-total"><td colspan="2">Totales</td><td class="num">${pcN(a.prodU)}</td><td></td><td class="num">${pcS(a.prodC)}</td>
                    <td class="num">${pcN(a.ventasU)}</td><td class="num">${pcS(a.costoVentas)}</td><td class="num">${pcN(a.ifptU)}</td><td class="num">${pcS(a.ifptC)}</td><td></td></tr>
                </tbody></table></div>
        </div>
        <div class="card">
            <h2>💰 Ventas del período</h2>
            <div class="table-container"><table>
                <thead><tr><th>Fecha</th><th>Comprobante</th><th>Cliente</th><th class="num">Cantidad</th><th class="num">Precio</th><th class="num">Valor venta</th>
                    <th class="num">IGV 18%</th><th class="num">Total</th><th class="num">Costo de ventas</th><th class="num">Margen</th></tr></thead>
                <tbody>${a.ventas.map(v => { const vv = v.unidades * v.precio, cv = v.unidades * a.cuProm; return `<tr>
                    <td>${esc(v.fecha)}</td><td>${esc(v.numero)}</td><td>${esc(v.cliente || '')}</td><td class="num">${pcN(v.unidades)}</td><td class="num">${pcCU(v.precio)}</td>
                    <td class="num">${pcS(vv)}</td><td class="num">${pcS(vv * .18)}</td><td class="num">${pcS(vv * 1.18)}</td><td class="num">${pcS(cv)}</td>
                    <td class="num ${vv - cv < 0 ? 'pc-neg' : 'pc-pos'}">${pcP(vv ? (vv - cv) / vv * 100 : 0)}</td></tr>`; }).join('') || '<tr><td colspan="10" class="pc-muted">Sin ventas registradas.</td></tr>'}
                ${a.ventas.length ? `<tr class="pc-total"><td colspan="3">Total</td><td class="num">${pcN(a.ventasU)}</td><td></td><td class="num">${pcS(a.ventasS)}</td>
                    <td class="num">${pcS(a.ventasS * .18)}</td><td class="num">${pcS(a.ventasS * 1.18)}</td><td class="num">${pcS(a.costoVentas)}</td>
                    <td class="num">${pcP(a.ventasS ? a.utilBruta / a.ventasS * 100 : 0)}</td></tr>` : ''}</tbody></table></div>
        </div>`;
}

let procTimerAlm = null;
function procSetAlm(campo, valor) {
    if (procBloqueado()) return;
    proc.modelo.almacen = proc.modelo.almacen || { ventas: [] };
    proc.modelo.almacen[campo] = procNum(valor);
    proc.calc = procCalcular(proc.modelo);
    procProgramarGuardado();
    clearTimeout(procTimerAlm);
    procTimerAlm = setTimeout(() => procRecalcular(false), 500);
}

async function procAgregarVenta() {
    if (procBloqueado()) return;
    const v = id => document.getElementById(id).value;
    const unidades = procNum(v('vtaUnidades')), precio = procNum(v('vtaPrecio')), a = proc.calc.almacen;
    if (!v('vtaFecha').startsWith(proc.periodo)) { showAlert('La fecha debe estar dentro de ' + procNombreMes(proc.periodo) + '.', 'error'); return; }
    if (unidades <= 0 || precio <= 0) { showAlert('Ingrese cantidad y precio mayores a cero.', 'error'); return; }
    if (unidades > a.ifptU + 1e-6) { showAlert(`Solo hay ${pcN(a.ifptU)} ${a.unidad} disponibles en el almacén.`, 'error'); return; }
    proc.modelo.almacen = proc.modelo.almacen || { ventas: [] };
    proc.modelo.almacen.ventas = proc.modelo.almacen.ventas || [];
    proc.modelo.almacen.ventas.push({ id: 'V' + Date.now().toString(36), fecha: v('vtaFecha'), numero: v('vtaNumero').trim(), cliente: v('vtaCliente').trim(), unidades, precio });
    procCambio(false);
    await procRegistrar('Venta registrada', `${v('vtaNumero')} · ${pcN(unidades)} ${a.unidad} × ${pcCU(precio)}`);
}

async function procQuitarVenta(id) {
    if (procBloqueado()) return;
    const al = proc.modelo.almacen, x = al.ventas.find(y => y.id === id);
    if (!x || !confirm(`¿Anular la venta ${x.numero}?`)) return;
    al.ventas = al.ventas.filter(y => y.id !== id);
    procCambio(false);
    await procRegistrar('Venta anulada', x.numero);
}

// ==================== ESTADOS DE COSTOS Y RESULTADOS ====================
function procEstadoCostos(c) {
    const a = c.almacen;
    const tot = t => c.dptos.reduce((s, r) => s + r.elementos.filter(e => !e.transferido && e.tipo === t).reduce((x, e) => x + e.costo, 0), 0);
    const otros = c.costoPeriodo - tot('MP') - tot('MOD') - tot('CIF');
    const disp = c.ciipp + c.costoPeriodo;
    const terminado = disp - c.ifpp - c.utnt - c.perdidaAnormal;
    return {
        costo: [
            ['Materia prima consumida', tot('MP')], ['Mano de obra directa', tot('MOD')], ['Costos indirectos de fabricación', tot('CIF')],
            ...(Math.abs(otros) > 0.005 ? [['Otros elementos', otros]] : []),
            ['= Costo de producción del período', c.costoPeriodo, 'sub'],
            ['(+) Inventario inicial de productos en proceso', c.ciipp],
            ['= Costo de producción por contabilizar', disp, 'sub'],
            ['(−) Inventario final de productos en proceso', -c.ifpp],
            ['(−) Productos terminados no transferidos', -c.utnt],
            ['(−) Pérdida anormal (se lleva a gastos)', -c.perdidaAnormal],
            ['= Costo de la producción terminada', terminado, 'total'],
            ['(+) Inventario inicial de productos terminados', a.iiptC],
            ['= Costo de productos disponibles para la venta', terminado + a.iiptC, 'sub'],
            ['(−) Inventario final de productos terminados', -a.ifptC],
            ['= Costo de ventas', terminado + a.iiptC - a.ifptC, 'total']
        ],
        resultados: [
            ['Ventas netas', a.ventasS], ['(−) Costo de ventas', -a.costoVentas], ['= Utilidad bruta', a.utilBruta, 'sub'],
            ['(−) Gastos de administración', -a.gastosAdm], ['(−) Gastos de ventas', -a.gastosVta],
            ['(−) Pérdida anormal de producción', -c.perdidaAnormal], ['= Utilidad operativa', a.utilOper, 'total']
        ],
        terminado
    };
}

function procRenderEstados() {
    const box = document.getElementById('pcEstados');
    if (!box) return;
    const c = proc.calc, e = procEstadoCostos(c), a = c.almacen, m = proc.modelo;
    const tabla = filas => `<table class="pc-estado">${filas.map(([t, v, cls]) => `<tr class="${cls ? 'pc-est-' + cls : ''}">
        <td>${esc(t)}</td><td class="num ${v < 0 ? 'pc-neg' : ''}">${v < 0 ? '(' + pcS(-v).replace('S/ ', 'S/ ') + ')' : pcS(v)}</td></tr>`).join('')}</table>`;
    const cuadra = Math.abs(e.terminado - c.produccionTerminada) < 0.05 && Math.abs((e.terminado + a.iiptC - a.ifptC) - a.costoVentas) < 0.05;
    const enc = t => `<div class="pc-est-head"><b>${esc(m.empresa || 'VSS S.A.C.')}</b><span>${t}</span><small>Del 1 al ${new Date(+proc.periodo.slice(0, 4), +proc.periodo.slice(5, 7), 0).getDate()} de ${esc(procNombreMes(proc.periodo))} · Expresado en soles</small></div>`;
    box.innerHTML = `
        <div class="pc-grid2 pc-grid-gap">
            <div class="card pc-est-card">${enc('Estado de costo de producción y de ventas')}${tabla(e.costo)}</div>
            <div class="card pc-est-card">${enc('Estado de resultados (por función)')}${tabla(e.resultados)}
                <div class="pc-est-ratios">
                    <div><span>Margen bruto</span><b>${pcP(a.ventasS ? a.utilBruta / a.ventasS * 100 : 0)}</b></div>
                    <div><span>Margen operativo</span><b>${pcP(a.ventasS ? a.utilOper / a.ventasS * 100 : 0)}</b></div>
                    <div><span>Costo de ventas / ventas</span><b>${pcP(a.ventasS ? a.costoVentas / a.ventasS * 100 : 0)}</b></div>
                </div>
            </div>
        </div>
        <div class="card ${cuadra ? 'pc-ok-card' : 'pc-bad-card'}">
            ${cuadra ? '✔' : '✖'} <b>Conciliación:</b> costo de la producción terminada del estado (${pcS(e.terminado)}) = transferido al almacén por el último dpto (${pcS(c.produccionTerminada)}),
            y costo de ventas del estado = kardex (${pcS(a.costoVentas)}).
        </div>`;
}

// ==================== PRESUPUESTO Y VARIACIONES ====================
function procPresupuestoFilas(m, c) {
    const pres = m.presupuesto || {};
    return c.dptos.map(r => {
        const p = pres[r.d.id] || {};
        const els = r.elementos.filter(e => !e.transferido).map(e => {
            const presu = procNum(p[e.cod]), real = e.costo, varS = real - presu;
            return { e, presu, real, varS, varP: presu ? varS / presu * 100 : 0 };
        });
        const presu = els.reduce((s, x) => s + x.presu, 0), real = els.reduce((s, x) => s + x.real, 0);
        const cuEst = procNum(p.cuEst);
        return { r, els, presu, real, varS: real - presu, varP: presu ? (real - presu) / presu * 100 : 0, cuEst, varCU: cuEst ? (r.cuDpto - cuEst) / cuEst * 100 : 0 };
    });
}

function procSemaforo(varP, presu) {
    if (!presu) return '<span class="pc-tag">sin presupuesto</span>';
    if (varP <= 0) return '<span class="pc-sem pc-sem-v">● Favorable</span>';
    if (varP <= 5) return '<span class="pc-sem pc-sem-a">● Atención</span>';
    return '<span class="pc-sem pc-sem-r">● Desfavorable</span>';
}

function procRenderPresupuesto() {
    const box = document.getElementById('pcPresu');
    if (!box) return;
    const m = proc.modelo, c = proc.calc, filas = procPresupuestoFilas(m, c), dis = proc.cerrado ? 'disabled' : '';
    const tp = filas.reduce((s, f) => s + f.presu, 0), tr = filas.reduce((s, f) => s + f.real, 0);
    const desf = filas.reduce((s, f) => s + f.els.filter(x => x.presu && x.varP > 5).length, 0);
    box.innerHTML = `
        <div class="pc-erp-kpis">
            <div><span>Presupuesto del período</span><b>${pcS(tp, 0)}</b></div>
            <div><span>Costo real</span><b>${pcS(tr, 0)}</b></div>
            <div class="${tr - tp > 0 ? 'pc-k-bad' : 'pc-k-ok'}"><span>Variación total</span><b>${tr - tp > 0 ? '+' : ''}${pcS(tr - tp, 0)}</b><small>${pcP(tp ? (tr - tp) / tp * 100 : 0)} ${tr - tp > 0 ? 'desfavorable' : 'favorable'}</small></div>
            <div class="${desf ? 'pc-k-bad' : 'pc-k-ok'}"><span>Elementos desfavorables (&gt; 5%)</span><b>${desf}</b></div>
        </div>
        <div class="card">
            <div class="pc-card-tools"><h2>🎯 Presupuesto vs real por departamento</h2>
                <button class="btn btn-sm" onclick="procCopiarPresupuesto()" ${dis}>📋 Usar el costo real actual como presupuesto</button></div>
            <div class="table-container pc-sin-limite"><table>
                <thead><tr><th>Departamento / elemento</th><th class="num">Presupuesto (S/)</th><th class="num">Real</th><th class="num">Variación S/</th><th class="num">Variación %</th><th>Estado</th></tr></thead>
                ${filas.map(f => `<tbody>
                    <tr class="pc-ctl-dpto"><td><span class="pc-dnum">${f.r.i + 1}</span>${esc(f.r.nombre)}</td><td class="num">${pcS(f.presu)}</td><td class="num">${pcS(f.real)}</td>
                        <td class="num ${f.varS > 0 ? 'pc-neg' : 'pc-pos'}">${f.varS > 0 ? '+' : ''}${pcS(f.varS)}</td><td class="num">${pcP(f.varP)}</td><td>${procSemaforo(f.varP, f.presu)}</td></tr>
                    ${f.els.map(x => `<tr><td class="pc-indent"><span class="pc-el pc-el-${esc(x.e.tipo)}">${esc(x.e.cod)}</span> ${esc(x.e.nombre)}</td>
                        <td class="num"><input type="number" step="any" class="pc-in-num pc-in-presu" value="${esc(x.presu || '')}" placeholder="0" oninput="procSetPresu('${esc(f.r.d.id)}', '${esc(x.e.cod)}', this.value)" ${dis}></td>
                        <td class="num">${pcS(x.real)}</td><td class="num ${x.varS > 0 ? 'pc-neg' : 'pc-pos'}">${x.varS > 0 ? '+' : ''}${pcS(x.varS)}</td>
                        <td class="num">${pcP(x.varP)}</td><td>${procSemaforo(x.varP, x.presu)}</td></tr>`).join('')}
                    <tr><td class="pc-indent"><b>Costo unitario del dpto</b> <small class="pc-muted">estándar vs real</small></td>
                        <td class="num"><input type="number" step="0.0001" class="pc-in-num pc-in-presu" value="${esc(f.cuEst || '')}" placeholder="CU estándar" oninput="procSetPresu('${esc(f.r.d.id)}', 'cuEst', this.value)" ${dis}></td>
                        <td class="num">${pcCU(f.r.cuDpto)}</td><td class="num ${f.cuEst && f.r.cuDpto > f.cuEst ? 'pc-neg' : 'pc-pos'}">${f.cuEst ? pcCU(f.r.cuDpto - f.cuEst) : ''}</td>
                        <td class="num">${f.cuEst ? pcP(f.varCU) : ''}</td><td>${procSemaforo(f.varCU, f.cuEst)}</td></tr>
                </tbody>`).join('')}
            </table></div>
        </div>
        <div class="card"><h2>📊 Presupuesto vs real</h2><div class="pc-chart-box"><canvas id="pcChartPresu"></canvas></div></div>`;
    if (proc.tab === 'presupuesto') setTimeout(procDibujarPresupuesto, 30);
}

let procTimerPresu = null;
function procSetPresu(dpto, campo, valor) {
    if (procBloqueado()) return;
    const m = proc.modelo;
    m.presupuesto = m.presupuesto || {};
    m.presupuesto[dpto] = m.presupuesto[dpto] || {};
    m.presupuesto[dpto][campo] = procNum(valor);
    procProgramarGuardado();
    clearTimeout(procTimerPresu);
    procTimerPresu = setTimeout(() => { procRecalcular(false); }, 700);
}

async function procCopiarPresupuesto() {
    if (procBloqueado()) return;
    if (!confirm('¿Reemplazar el presupuesto por el costo real actual de cada elemento?')) return;
    const m = proc.modelo;
    m.presupuesto = {};
    proc.calc.dptos.forEach(r => {
        m.presupuesto[r.d.id] = { cuEst: Math.round(r.cuDpto * 10000) / 10000 };
        r.elementos.filter(e => !e.transferido).forEach(e => { m.presupuesto[r.d.id][e.cod] = Math.round(e.costo * 100) / 100; });
    });
    procCambio(false);
    await procRegistrar('Presupuesto actualizado', 'Copiado del costo real');
}

function procDibujarPresupuesto() {
    if (!document.getElementById('pcChartPresu')) return;
    const filas = procPresupuestoFilas(proc.modelo, proc.calc);
    const soles = v => 'S/ ' + Number(v).toLocaleString('es-PE', { maximumFractionDigits: 0 });
    procChart('pcChartPresu', { type: 'bar', data: { labels: filas.map(f => f.r.nombre), datasets: [
        { label: 'Presupuesto', data: filas.map(f => f.presu), backgroundColor: '#9aa7b6', borderRadius: 4 },
        { label: 'Real', data: filas.map(f => f.real), backgroundColor: filas.map(f => f.presu && f.real > f.presu * 1.05 ? '#E30613' : f.presu && f.real > f.presu ? '#F58220' : '#087565'), borderRadius: 4 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { position: 'bottom' },
            tooltip: { callbacks: { label: x => `${x.dataset.label}: ${soles(x.raw)}` } } }, scales: { y: { ticks: { callback: soles } } } } });
}

// ==================== ANÁLISIS HISTÓRICO ====================
proc.historico = null;

async function procCargarHistorico() {
    let filas = [];
    if (proc.modo === 'db') {
        const { data, error } = await supabaseClient.from('proc_modelos').select('periodo, datos, cerrado').order('periodo');
        if (!error) filas = data;
    } else {
        const todos = procLocalLeer();
        filas = Object.keys(todos).sort().map(p => ({ periodo: p, datos: todos[p].datos, cerrado: todos[p].cerrado }));
    }
    proc.historico = filas.filter(f => f.datos && f.datos.dptos).map(f => {
        const m = f.periodo === proc.periodo ? proc.modelo : f.datos;
        return { periodo: f.periodo, cerrado: f.periodo === proc.periodo ? proc.cerrado : f.cerrado, m, c: procCalcular(m) };
    });
}

async function procRenderHistorico(recargar) {
    const box = document.getElementById('pcHist');
    if (!box) return;
    if (!proc.historico || recargar) {
        box.innerHTML = '<div class="card pc-muted">⏳ Cargando períodos…</div>';
        await procCargarHistorico();
    } else {
        const h = proc.historico.find(x => x.periodo === proc.periodo);
        if (h) { h.m = proc.modelo; h.c = proc.calc; }
    }
    const H = proc.historico;
    if (!H.length) { box.innerHTML = '<div class="card pc-muted">No hay períodos guardados.</div>'; return; }
    const ult = H[H.length - 1], prim = H[0];
    const delta = (a, b) => b ? (a - b) / b * 100 : 0;
    const flecha = (v, inverso) => { if (Math.abs(v) < 0.05) return '<span class="pc-muted">＝</span>'; const malo = inverso ? v < 0 : v > 0;
        return `<span class="${malo ? 'pc-neg' : 'pc-pos'}">${v > 0 ? '▲' : '▼'} ${pcP(Math.abs(v))}</span>`; };
    box.innerHTML = `
        <div class="pc-erp-kpis">
            <div><span>Períodos analizados</span><b>${H.length}</b><small>${esc(procNombreMes(prim.periodo))} → ${esc(procNombreMes(ult.periodo))}</small></div>
            <div><span>CU total ${esc(procNombreMes(ult.periodo))}</span><b>${pcCU(ult.c.cuTotal)}</b><small>${flecha(delta(ult.c.cuTotal, prim.c.cuTotal))} vs ${esc(procNombreMes(prim.periodo))}</small></div>
            <div><span>Producción acumulada</span><b>${pcN(H.reduce((s, h) => s + h.c.unidadesTerminadas, 0))}</b><small>${esc(ult.c.ultimo ? ult.c.ultimo.unidad : '')}</small></div>
            <div><span>Utilidad bruta acumulada</span><b>${pcS(H.reduce((s, h) => s + h.c.almacen.utilBruta, 0), 0)}</b></div>
        </div>
        <div class="pc-grid2 pc-grid-gap">
            <div class="card"><h2>📈 Evolución del costo unitario</h2><div class="pc-chart-box"><canvas id="pcChartHist1"></canvas></div></div>
            <div class="card"><h2>🏭 Costos del período vs producción terminada</h2><div class="pc-chart-box"><canvas id="pcChartHist2"></canvas></div></div>
        </div>
        <div class="card"><h2>💰 Ventas, costo de ventas y utilidad bruta</h2><div class="pc-chart-box pc-chart-sm"><canvas id="pcChartHist3"></canvas></div></div>
        <div class="card">
            <div class="pc-card-tools"><h2>📋 Comparativo mensual</h2><button class="btn btn-sm" onclick="procRenderHistorico(true)">↻ Actualizar</button></div>
            <div class="table-container pc-sin-limite"><table>
                <thead><tr><th>Período</th><th>Estado</th><th class="num">Costos del período</th><th class="num">Producción terminada</th><th class="num">Unidades</th>
                    <th class="num">CU total</th><th class="num">Δ CU</th><th class="num">IFPP</th><th class="num">Pérdida anormal</th><th class="num">Ventas</th><th class="num">Utilidad bruta</th><th></th></tr></thead>
                <tbody>${H.map((h, j) => { const p = H[j - 1]; return `<tr class="${h.periodo === proc.periodo ? 'pc-sel' : ''}">
                    <td><b>${esc(procNombreMes(h.periodo))}</b></td><td>${h.cerrado ? '<span class="pc-tag">🔒 Cerrado</span>' : '<span class="pc-tag pc-tag-ok">Abierto</span>'}</td>
                    <td class="num">${pcS(h.c.costoPeriodo, 0)}</td><td class="num">${pcS(h.c.produccionTerminada, 0)}</td><td class="num">${pcN(h.c.unidadesTerminadas)}</td>
                    <td class="num"><b>${pcCU(h.c.cuTotal)}</b></td><td class="num">${p ? flecha(delta(h.c.cuTotal, p.c.cuTotal)) : ''}</td>
                    <td class="num">${pcS(h.c.ifpp, 0)}</td><td class="num">${pcS(h.c.perdidaAnormal, 0)}</td><td class="num">${pcS(h.c.almacen.ventasS, 0)}</td>
                    <td class="num">${pcS(h.c.almacen.utilBruta, 0)}</td>
                    <td>${h.periodo === proc.periodo ? '<span class="pc-muted">actual</span>' : `<button class="btn btn-sm" onclick="procAbrirPeriodo('${esc(h.periodo)}')">Abrir</button>`}</td></tr>`; }).join('')}</tbody>
            </table></div>
            <h3 class="pc-h3">Costo unitario por departamento</h3>
            <div class="table-container pc-sin-limite"><table>
                <thead><tr><th>Departamento</th>${H.map(h => `<th class="num">${esc(procNombreMes(h.periodo))}</th>`).join('')}<th class="num">Δ total</th></tr></thead>
                <tbody>${ult.c.dptos.map((r, i) => `<tr><td><span class="pc-dnum">${i + 1}</span>${esc(r.nombre)}</td>
                    ${H.map(h => `<td class="num">${h.c.dptos[i] ? pcCU(h.c.dptos[i].cuDpto) : '—'}</td>`).join('')}
                    <td class="num">${prim.c.dptos[i] ? flecha(delta(r.cuDpto, prim.c.dptos[i].cuDpto)) : ''}</td></tr>`).join('')}</tbody>
            </table></div>
        </div>`;
    setTimeout(procDibujarHistorico, 30);
}

function procDibujarHistorico() {
    const H = proc.historico;
    if (!H || !document.getElementById('pcChartHist1')) return;
    const labels = H.map(h => procNombreMes(h.periodo));
    const soles = v => 'S/ ' + Number(v).toLocaleString('es-PE', { maximumFractionDigits: 0 });
    const base = { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { position: 'bottom' } } };
    const cols = ['#1765bc', '#F58220', '#087565', '#7c3aed', '#0e9aa7', '#b45309'];
    procChart('pcChartHist1', { type: 'line', data: { labels, datasets: [
        { label: 'CU total', data: H.map(h => h.c.cuTotal), borderColor: '#E30613', backgroundColor: '#E30613', borderWidth: 3, tension: .3 },
        ...H[H.length - 1].c.dptos.map((r, i) => ({ label: 'CU ' + r.nombre, data: H.map(h => h.c.dptos[i] ? h.c.dptos[i].cuDpto : null), borderColor: cols[i % 6], backgroundColor: cols[i % 6], borderDash: [5, 4], tension: .3 }))] },
        options: { ...base, plugins: { ...base.plugins, tooltip: { callbacks: { label: x => `${x.dataset.label}: S/ ${Number(x.raw).toFixed(4)}` } } } } });
    procChart('pcChartHist2', { type: 'bar', data: { labels, datasets: [
        { label: 'Costos del período', data: H.map(h => h.c.costoPeriodo), backgroundColor: '#1765bc', borderRadius: 4 },
        { label: 'Producción terminada', data: H.map(h => h.c.produccionTerminada), backgroundColor: '#087565', borderRadius: 4 }] },
        options: { ...base, scales: { y: { ticks: { callback: soles } } } } });
    procChart('pcChartHist3', { type: 'bar', data: { labels, datasets: [
        { label: 'Ventas', data: H.map(h => h.c.almacen.ventasS), backgroundColor: '#1765bc', borderRadius: 4 },
        { label: 'Costo de ventas', data: H.map(h => h.c.almacen.costoVentas), backgroundColor: '#F58220', borderRadius: 4 },
        { type: 'line', label: 'Utilidad bruta', data: H.map(h => h.c.almacen.utilBruta), borderColor: '#087565', backgroundColor: '#087565', borderWidth: 3 }] },
        options: { ...base, scales: { y: { ticks: { callback: soles } } } } });
}

// ==================== EXCEL: HOJAS ERP ====================
function procExcelERP(hoja, enc, r2, r4) {
    const m = proc.modelo, c = proc.calc, a = c.almacen;
    const nomD = id => (m.dptos.find(d => d.id === id) || {}).nombre || id;
    hoja('Documentos fuente', [...enc, ['Fecha', 'Tipo', 'Número', 'Departamento', 'Elemento', 'Glosa', 'Importe'],
        ...(m.movimientos || []).map(x => [x.fecha, PROC_TIPOS_DOC[x.tipo] ? PROC_TIPOS_DOC[x.tipo].nombre : x.tipo, x.numero, nomD(x.dpto), x.elem, x.glosa, r2(procNum(x.monto))])],
        [12, 26, 16, 30, 10, 46, 14]);
    const e = procEstadoCostos(c);
    hoja('Estados', [...enc, ['ESTADO DE COSTO DE PRODUCCIÓN Y DE VENTAS'], ...e.costo.map(f => [f[0], r2(f[1])]), [],
        ['ESTADO DE RESULTADOS'], ...e.resultados.map(f => [f[0], r2(f[1])])], [52, 16]);
    hoja('Almacén PT', [...enc, ['Concepto', 'Unidades', 'Costo'], ['Inventario inicial', a.iiptU, r2(a.iiptC)], ['Producción terminada', a.prodU, r2(a.prodC)],
        ['Disponible', a.dispU, r2(a.dispC)], ['Costo promedio', '', r4(a.cuProm)], ['Ventas (costo)', a.ventasU, r2(a.costoVentas)], ['Inventario final', a.ifptU, r2(a.ifptC)], [],
        ['Fecha', 'Comprobante', 'Cliente', 'Cantidad', 'Precio', 'Valor venta', 'Costo de ventas'],
        ...a.ventas.map(v => [v.fecha, v.numero, v.cliente, v.unidades, v.precio, r2(v.unidades * v.precio), r2(v.unidades * a.cuProm)])], [14, 18, 30, 12, 12, 14, 16]);
    hoja('Presupuesto', [...enc, ['Departamento', 'Elemento', 'Presupuesto', 'Real', 'Variación S/', 'Variación %'],
        ...procPresupuestoFilas(m, c).flatMap(f => [...f.els.map(x => [f.r.nombre, x.e.cod, r2(x.presu), r2(x.real), r2(x.varS), r2(x.varP)]),
            [f.r.nombre, 'CU dpto (estándar vs real)', r4(f.cuEst), r4(f.r.cuDpto), r4(f.r.cuDpto - f.cuEst), r2(f.varCU)]])], [30, 26, 14, 14, 14, 12]);
}
