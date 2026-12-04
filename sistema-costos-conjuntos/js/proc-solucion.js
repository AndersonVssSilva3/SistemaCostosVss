// ==================== SOLUCIÓN PASO A PASO Y GLOSARIO ====================
// Resuelve cada departamento como en la pizarra de la clase:
//   Paso 1 Plan de cantidades → Paso 2 Unidades equivalentes → Paso 3 Costo unitario equivalente → Paso 4 Asignación
//   y al final: Costo total unitario = Σ CUᵢ.
// Las siglas llevan <abbr> con su significado (se ve al pasar el mouse).

const PROC_GLOSARIO = [
    ['UIIPP', 'Unidades de inventario inicial de productos en proceso', 'Unidades que quedaron a medio hacer el mes anterior.'],
    ['UPROD', 'Unidades producidas (iniciadas) en el departamento', 'En el Dpto 1 son las que empiezan; del Dpto 2 en adelante, las que llegan del departamento anterior.'],
    ['UAg', 'Unidades agregadas al departamento', 'Aumentan la cantidad sin traer costo del dpto anterior (ej.: agua que se añade a la mezcla).'],
    ['UTT', 'Unidades terminadas y transferidas', 'Pasan al siguiente departamento o al almacén.'],
    ['UTNT', 'Unidades terminadas y no transferidas', 'Están terminadas pero se quedan en el departamento.'],
    ['UT', 'Unidades terminadas', 'UT = UTT + UTNT.'],
    ['UP', 'Unidades perdidas', 'Normales: su costo lo absorben las unidades buenas. Anormales: su costo va a gastos del período.'],
    ['UIFPP', 'Unidades de inventario final de productos en proceso', 'Quedan a medio hacer al cierre. Se calculan: lo que entra menos lo que sale.'],
    ['% avance', 'Grado de avance', 'Qué parte de un elemento del costo ya recibieron las unidades en proceso (MP al inicio = 100%).'],
    ['UEQ', 'Unidades equivalentes', 'UT + % avance × UIFPP: convierte las unidades a medio hacer en unidades "completas".'],
    ['CUEQ', 'Costo unitario equivalente', 'Costo del elemento ÷ UEQ.'],
    ['CU', 'Costo unitario del departamento', 'Suma de los CUEQ de MP, MOD y CIF.'],
    ['DA', 'Costo del departamento anterior', 'Lo que costaron las unidades que llegan. Se trata como un elemento con 100% de avance.'],
    ['MP', 'Materia prima', ''],
    ['MOD', 'Mano de obra directa', ''],
    ['CIF', 'Costos indirectos de fabricación', 'Energía, depreciación, mantenimiento, supervisión, etc.'],
    ['IIPP / IFPP', 'Inventario inicial / final de productos en proceso (en soles)', ''],
    ['PT', 'Productos terminados (almacén)', '']
];
const PROC_GLOS = Object.fromEntries(PROC_GLOSARIO.map(([k, n, d]) => [k, n + (d ? '. ' + d : '')]));
const ab = (k, txt) => `<abbr class="pc-ab" title="${esc(PROC_GLOS[k] || '')}">${txt || k}</abbr>`;

proc.ctlDpto = 0;

function procCtlGlosario() {
    const box = document.getElementById('pcTraza');
    if (!box) return;
    box.innerHTML = `
        <div class="pc-tz-head"><div><div class="pc-tz-eyebrow">📖 Glosario</div><h3>Notación de costos por proceso</h3></div>
            <button class="pc-x" onclick="procTrazaCerrar()" title="Cerrar">✕</button></div>
        <div class="pc-formula">UIIPPᵢ + UPRODᵢ + UAgᵢ = UTTᵢ + UTNTᵢ + UPᵢ + UIFPPᵢ</div>
        <dl class="pc-glos">${PROC_GLOSARIO.map(([k, n, d]) => `<dt>${esc(k)}</dt><dd><b>${esc(n)}</b>${d ? `<br><span>${esc(d)}</span>` : ''}</dd>`).join('')}</dl>
        <div class="pc-tz-pie">El subíndice i indica el número de departamento.</div>`;
    box.classList.add('abierto');
}

// Una línea de fórmula: [texto con HTML, clave de traza opcional, clase]
const procLinea = (html, tz, cls = '') => `<div class="pc-sol-f ${cls} ${tz ? 'pc-tz' : ''}" ${tz ? `data-traza="${tz}"` : ''}>${html}</div>`;

function procCtlSolucion(c, m) {
    const n = c.dptos.length;
    if (proc.ctlDpto !== 'final' && (proc.ctlDpto >= n || proc.ctlDpto < 0)) proc.ctlDpto = 0;
    const chips = `<div class="pc-sol-chips">${c.dptos.map((r, j) => `
        <button class="${proc.ctlDpto === j ? 'activo' : ''}" onclick="proc.ctlDpto=${j}; procRenderControl()"><span>${j + 1}</span>${esc(r.nombre)}</button><i>→</i>`).join('')}
        <button class="pc-sol-fin ${proc.ctlDpto === 'final' ? 'activo' : ''}" onclick="proc.ctlDpto='final'; procRenderControl()"><span>Σ</span>Resultado final</button></div>`;
    return chips + (proc.ctlDpto === 'final' ? procSolFinal(c, m) : procSolDpto(c, m, c.dptos[proc.ctlDpto]));
}

function procSolDpto(c, m, r) {
    const i = r.i + 1, u = r.unidad, peps = c.metodo === 'peps';
    const s = k => `${ab(k)}<sub>${i}</sub>`;
    const N = v => `<b>${pcN(v)}</b>`;
    const propios = r.elementos.filter(e => !e.transferido), da = r.elementos.find(e => e.transferido);
    const nomE = e => e.transferido ? ab('DA', 'Dpto anterior') : ab(e.tipo, e.cod);
    const idx = e => r.elementos.indexOf(e);
    const sig = c.dptos[r.i + 1];

    // Datos del departamento
    const datos = `
        <div class="pc-sol-datos">
            <table class="pc-mini"><thead><tr><th colspan="2">Unidades (${esc(u)})</th></tr></thead><tbody>
                ${[['UIIPP', r.uiipp], ['UPROD', r.uprod], ['UAg', r.uag], ['UTT', r.utt], ['UTNT', r.utnt], ['UP', r.up]].map(([k, v]) =>
                    `<tr><td>${s(k)}${k === 'UPROD' && r.i ? ' <small class="pc-muted">(llegan del Dpto ' + r.i + ')</small>' : ''}${k === 'UP' && v ? ` <small class="pc-muted">(${r.anormal ? 'anormal' : 'normal'})</small>` : ''}</td><td class="num">${pcN(v)}</td></tr>`).join('')}
            </tbody></table>
            <table class="pc-mini"><thead><tr><th>Elemento</th>${r.ciippTotal ? '<th class="num">Costo en UIIPP</th>' : ''}<th class="num">Costo del período</th><th class="num">${ab('% avance')} del UIFPP</th></tr></thead><tbody>
                ${r.elementos.map(e => `<tr><td>${nomE(e)} <small class="pc-muted">${esc(e.transferido ? 'recibido' : e.nombre)}</small></td>
                    ${r.ciippTotal ? `<td class="num">${pcS(e.ciipp)}</td>` : ''}<td class="num">${pcS(e.costo)}</td><td class="num">${pcP(e.avIF, 0)}</td></tr>`).join('')}
            </tbody></table>
        </div>`;

    // Paso 1
    const p1 = `
        ${procLinea(`${s('UIIPP')} + ${s('UPROD')} + ${s('UAg')} = ${s('UTT')} + ${s('UTNT')} + ${s('UP')} + ${s('UIFPP')}`, null, 'pc-sol-gen')}
        ${procLinea(`${pcN(r.uiipp)} + ${pcN(r.uprod)} + ${pcN(r.uag)} = ${pcN(r.utt)} + ${pcN(r.utnt)} + ${pcN(r.up)} + ${s('UIFPP')}`)}
        ${procLinea(`${s('UIFPP')} = ${pcN(r.porContabilizar)} − ${pcN(r.utt + r.utnt + r.up)} = ${N(r.uifpp)} ${esc(u)}`, `dpto:${r.i}:uifpp`, 'pc-sol-res')}
        <p class="pc-sol-nota">Entran ${pcN(r.porContabilizar)} ${esc(u)} y salen ${pcN(r.utt + r.utnt + r.up)} (terminadas o perdidas): las ${pcN(r.uifpp)} restantes quedan en proceso. ${r.balanceOk ? '<span class="pc-ok">✔ cuadra</span>' : '<span class="pc-bad">✖ no cuadra</span>'}</p>`;

    // Paso 2
    const p2 = `
        ${procLinea(`${s('UT')} = ${s('UTT')} + ${s('UTNT')} = ${pcN(r.utt)} + ${pcN(r.utnt)} = ${N(r.ut)}`)}
        ${procLinea(`${s('UEQ')} = ${s('UT')}${peps ? ` − %avance × ${s('UIIPP')}` : ''} + %avance × ${s('UIFPP')}${r.anormal && r.up ? ` + %avance × ${s('UP')}` : ''}`, null, 'pc-sol-gen')}
        ${r.elementos.map(e => procLinea(`${ab('UEQ')}<sub>${nomE(e)}</sub> = ${pcN(r.ut)}${peps && r.uiipp ? ` − ${pcP(e.avII, 0)} × ${pcN(r.uiipp)}` : ''} + ${pcP(e.avIF, 0)} × ${pcN(r.uifpp)}${e.ueqUP ? ` + ${pcP(e.transferido ? 100 : r.d.avPerdida, 0)} × ${pcN(r.up)}` : ''} = ${N(e.ueq)}`, `el:${r.i}:${idx(e)}:ueq`)).join('')}
        <p class="pc-sol-nota">Las unidades a medio hacer cuentan solo por la parte que tienen avanzada.${r.up && !r.anormal ? ` Las ${pcN(r.up)} ${ab('UP')} son <b>normales</b>: no se suman, así su costo se reparte entre las unidades buenas.` : ''}${r.up && r.anormal ? ` Las ${pcN(r.up)} ${ab('UP')} son <b>anormales</b>: se suman para costearlas y llevarlas a gasto.` : ''}</p>`;

    // Paso 3
    const p3 = `
        ${procLinea(`${ab('CUEQ')} = ${peps ? 'costo del período' : '(costo en UIIPP + costo del período)'} ÷ ${ab('UEQ')}`, null, 'pc-sol-gen')}
        ${r.elementos.map(e => procLinea(`${ab('CUEQ')}<sub>${nomE(e)}</sub> = ${!peps && e.ciipp ? `(${pcS(e.ciipp)} + ${pcS(e.costo)})` : pcS(peps ? e.costo : e.cargo)} ÷ ${pcN(e.ueq)} = <b>${pcCU(e.cu)}</b>`, `el:${r.i}:${idx(e)}:cu`)).join('')}
        ${procLinea(`${s('CU')} = ${propios.map(e => pcCU(e.cu)).join(' + ')} = <b>${pcCU(r.cuDpto)}</b> <small>(costo agregado en este dpto)</small>`, 'cu', 'pc-sol-res')}
        ${da ? procLinea(`CU acumulado = ${ab('DA', 'Dpto anterior')} + ${s('CU')} = ${pcCU(da.cu)} + ${pcCU(r.cuDpto)} = <b>${pcCU(r.cuAcum)}</b>`, `el:${r.i}:${idx(da)}:cu`, 'pc-sol-res') : ''}
        ${da && Math.abs(r.ajuste) > 1e-9 ? `<p class="pc-sol-nota">El costo del dpto anterior llegó a ${pcCU(r.cuRecibido)} por unidad (${pcS(da.costo)} ÷ ${pcN(r.uprod)}). Como ${r.uag ? `se agregaron ${pcN(r.uag)} unidades` : ''}${r.uag && r.up && !r.anormal ? ' y ' : ''}${r.up && !r.anormal ? `se perdieron ${pcN(r.up)}` : ''}${!r.uag && !(r.up && !r.anormal) ? 'hay inventario inicial' : ''}, ese mismo costo se reparte entre más (o menos) unidades: queda en <b>${pcCU(r.cuAjustado)}</b> por unidad.</p>` : ''}`;

    // Paso 4
    const ifEls = r.elementos.filter(e => e.cIF > 0.000001);
    const p4 = `
        ${procLinea(`Costo de ${s('UTT')} = ${pcN(r.utt)} × ${pcCU(r.cuUTT)} = <b>${pcS(r.costoUTT)}</b> → ${sig ? 'pasa al Dpto ' + (r.i + 2) + ' · ' + esc(sig.nombre) : 'al almacén de productos terminados'}`, `dpto:${r.i}:ut`, 'pc-sol-res')}
        ${r.utnt ? procLinea(`Costo de ${s('UTNT')} = ${pcN(r.utnt)} × ${pcCU(r.costoUTNT / r.utnt)} = <b>${pcS(r.costoUTNT)}</b> → se queda terminado en el dpto`, 'utnt') : ''}
        ${procLinea(`Costo de ${s('UIFPP')} = Σ ${ab('UIFPP')} × %avance × ${ab('CUEQ')}`, null, 'pc-sol-gen')}
        ${ifEls.map(e => procLinea(`${nomE(e)}: ${pcN(r.uifpp)} × ${pcP(e.avIF, 0)} × ${pcCU(e.cu)} = ${pcS(e.cIF)}`, `el:${r.i}:${idx(e)}:cif`, 'pc-sol-sub')).join('')}
        ${procLinea(`Costo de ${s('UIFPP')} = <b>${pcS(r.costoIF)}</b> → queda en proceso`, 'ifpp', 'pc-sol-res')}
        ${r.costoUP ? procLinea(`Pérdida anormal = ${pcN(r.up)} × ${pcP(r.d.avPerdida, 0)} × CUEQ = <b>${pcS(r.costoUP)}</b> → gasto del período`, 'perdida') : ''}
        <table class="pc-mini pc-sol-comp"><tbody>
            <tr><td>Costos por contabilizar (${r.ciippTotal ? 'inventario inicial + ' : ''}${da ? 'recibido + ' : ''}costos del período)</td><td class="num"><b>${pcS(r.cargo)}</b></td></tr>
            <tr><td>Costos contabilizados (${s('UTT')}${r.utnt ? ' + ' + s('UTNT') : ''} + ${s('UIFPP')}${r.costoUP ? ' + pérdida' : ''})</td><td class="num"><b>${pcS(r.asignado)}</b></td></tr>
            <tr class="${Math.abs(r.diferencia) < 0.05 ? 'pc-ok-row' : 'pc-bad-row'}"><td>Diferencia</td><td class="num">${pcS(r.diferencia)} ${Math.abs(r.diferencia) < 0.05 ? '✔' : '✖'}</td></tr>
        </tbody></table>`;

    const paso = (n, t, html) => `<section class="pc-sol-paso"><div class="pc-sol-n">${n}</div><div class="pc-sol-c"><h3>${t}</h3>${html}</div></section>`;
    return `
        <div class="pc-sol">
            <div class="pc-sol-tit"><span class="pc-dnum">${i}</span><div><h2>${esc(r.nombre)}</h2>
                <small>${esc(procNombreMes(proc.periodo))} · ${peps ? 'PEPS' : 'Promedio ponderado'} · unidad: ${esc(u)}</small></div></div>
            ${paso('📋', 'Datos del departamento', datos)}
            ${paso(1, 'Plan de cantidades (flujo físico)', p1)}
            ${paso(2, 'Unidades equivalentes', p2)}
            ${paso(3, 'Costo unitario equivalente', p3)}
            ${paso(4, 'Asignación de costos', p4)}
            <div class="pc-sol-nav">
                ${r.i > 0 ? `<button class="btn" onclick="proc.ctlDpto=${r.i - 1}; procRenderControl()">← Dpto ${r.i}</button>` : '<span></span>'}
                <button class="btn btn-primary" onclick="proc.ctlDpto=${sig ? r.i + 1 : "'final'"}; procRenderControl(); document.querySelector('.pc-ctl-main').scrollTop=0">
                    ${sig ? `Siguiente: Dpto ${r.i + 2} · ${esc(sig.nombre)} →` : 'Ver resultado final →'}</button>
            </div>
        </div>`;
}

function procSolFinal(c, m) {
    const ult = c.ultimo, u = ult ? ult.unidad : '', a = c.almacen;
    const ajustes = c.dptos.some(r => r.i > 0 && Math.abs(r.ajuste) > 1e-9);
    return `
        <div class="pc-sol">
            <div class="pc-sol-tit"><span class="pc-dnum">Σ</span><div><h2>Resultado final del proceso</h2>
                <small>${esc(procNombreMes(proc.periodo))} · ${c.dptos.map(r => esc(r.nombre)).join(' → ')} → almacén</small></div></div>
            <section class="pc-sol-paso"><div class="pc-sol-n">5</div><div class="pc-sol-c"><h3>Costo total unitario</h3>
                <table class="pc-mini"><thead><tr><th>Departamento</th><th class="num">${ab('CU')}ᵢ (costo agregado)</th><th class="num">CU acumulado</th><th class="num">Costo transferido</th></tr></thead><tbody>
                    ${c.dptos.map(r => `<tr><td><span class="pc-dnum">${r.i + 1}</span>${esc(r.nombre)}</td><td class="num">${pcCU(r.cuDpto)}</td><td class="num">${pcCU(r.cuAcum)}</td><td class="num">${pcS(r.costoUTT)}</td></tr>`).join('')}
                </tbody></table>
                ${procLinea(`Costo total unitario = Σ ${ab('CU')}ᵢ = ${c.dptos.map(r => pcCU(r.cuDpto)).join(' + ')} = <b>${pcCU(c.sumaCU)}</b>`, 'cu', 'pc-sol-gen')}
                ${ajustes ? procLinea(`Costo real por unidad terminada (CU acumulado del último dpto) = <b>${pcCU(c.cuTotal)}</b> por ${esc(u.replace(/s$/, ''))}`, 'cu', 'pc-sol-res') : ''}
                ${ajustes ? `<p class="pc-sol-nota">La suma simple Σ CUᵢ supone que cada dpto entrega la misma cantidad de unidades. Aquí hubo unidades agregadas o perdidas, así que el costo de los dptos anteriores se repartió entre otra cantidad de unidades (Paso 3). Por eso el costo real de cada unidad terminada es <b>${pcCU(c.cuTotal)}</b>.</p>` : ''}
            </div></section>
            <section class="pc-sol-paso"><div class="pc-sol-n">6</div><div class="pc-sol-c"><h3>¿A dónde fue el costo?</h3>
                ${procLinea(`Producción terminada = ${pcN(c.unidadesTerminadas)} × ${pcCU(ult ? ult.cuUTT : 0)} = <b>${pcS(c.produccionTerminada)}</b> → almacén`, 'terminada', 'pc-sol-res')}
                <table class="pc-mini pc-sol-comp"><tbody>
                    <tr><td>Inventario inicial en proceso + costos del período</td><td class="num"><b>${pcS(c.ciipp + c.costoPeriodo)}</b></td></tr>
                    <tr class="pc-tz" data-traza="terminada"><td class="pc-indent">Producción terminada (al almacén)</td><td class="num">${pcS(c.produccionTerminada)}</td></tr>
                    <tr class="pc-tz" data-traza="ifpp"><td class="pc-indent">Inventario final en proceso</td><td class="num">${pcS(c.ifpp)}</td></tr>
                    ${c.utnt ? `<tr class="pc-tz" data-traza="utnt"><td class="pc-indent">Terminadas no transferidas</td><td class="num">${pcS(c.utnt)}</td></tr>` : ''}
                    ${c.perdidaAnormal ? `<tr class="pc-tz" data-traza="perdida"><td class="pc-indent">Pérdida anormal (gasto)</td><td class="num">${pcS(c.perdidaAnormal)}</td></tr>` : ''}
                    <tr class="pc-ok-row"><td>Total asignado</td><td class="num">${pcS(c.produccionTerminada + c.ifpp + c.utnt + c.perdidaAnormal)} ✔</td></tr>
                </tbody></table>
                ${a.ventasU ? `<p class="pc-sol-nota">En el almacén se vendieron ${pcN(a.ventasU)} ${esc(u)} a costo promedio ${pcCU(a.cuProm)}: costo de ventas ${pcS(a.costoVentas)}, utilidad bruta <b>${pcS(a.utilBruta)}</b>.</p>` : ''}
            </div></section>
        </div>`;
}
