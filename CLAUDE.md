# VSS S.A.C. · Sistema de Costos

Sistema web de costos de una planta embotelladora (agua San Luis y Coca-Cola), en español y en soles (PEN).
Es HTML + CSS + JavaScript puro (sin frameworks ni compilación) con base de datos en **Supabase**.
Se abre desde `index.html` (inicio de sesión) y cada módulo es una carpeta independiente.

## Módulos

| Carpeta | Qué es |
|---|---|
| `index.html` | Inicio de sesión |
| `sistema-ordenes/` | Costeo por órdenes; contiene los **archivos compartidos** (CSS, `js/supabase-config.js`, `js/db.js`, `js/utils.js`) que usan los demás módulos |
| `sistema-contable/` | Contabilidad |
| `sistema-costeo-abc/` | Costeo basado en actividades (ABC) — el módulo más desarrollado |
| `sistema-costos-conjuntos/` | Costos por proceso (la carpeta conserva el nombre antiguo; ver sección abajo) |
| `aurora/` y `supabase/functions/aurora/` | Asistente "Aurora" (lee el resumen ABC desde `localStorage['aurora_abc']`) |

## Supabase

- Proyecto correcto: **`cngdylllnpwbcscbeucq`** (URL y clave pública en `sistema-ordenes/js/supabase-config.js`).
  ⚠️ Ya pasó una vez que el SQL se ejecutó en otro proyecto por error: verificar siempre el código del proyecto.
- Acceso de administrador: `.env` (ignorado por git) tiene `SUPABASE_ACCESS_TOKEN` (sbp_…) y `SUPABASE_SECRET_KEY`.
  El SQL se ejecuta con la Management API: `POST https://api.supabase.com/v1/projects/<ref>/database/query`
  con `{"query": "..."}` y `Authorization: Bearer <token>`. Leer el `.env` con Python quitando espacios
  (los valores tienen un espacio después del `=`); nunca hacer `source .env` ni imprimir los valores.
  Aun así, guardar los cambios de estructura también como SQL re-ejecutable en el repositorio.
- Los scripts SQL deben ser **re-ejecutables sin borrar datos** (`create table if not exists`, `drop policy if exists`, etc.).
- Las tablas usan RLS con una política abierta para `anon` y `authenticated` (mismo criterio en todo el sistema).

## Costeo ABC (`sistema-costeo-abc/`)

Archivos: `index.html`, `js/abc.js` (lógica e interfaz), `js/abc-seed.js` (datos de ejemplo), `css/abc.css`,
`sql/abc_schema.sql` (todas las tablas `abc_*`), `sw.js` + `manifest.webmanifest` + `icons/` (app instalable / PWA).

- **Modelo de 5 etapas como mínimo** (se pueden agregar más, tablas `abc_etapas` y `abc_etapa_dist`):
  ① Recursos → Centros · ② Centros de apoyo → Centros · ③ Centros → Actividades ·
  ④ Actividades de apoyo → Actividades principales · ⑤ Actividades → Productos.
  Las etapas extra son de nivel `centro` o `actividad`; la numeración se calcula sola (`abcEtapasModelo()`).
- MOD/MOI salen de la tabla `planillas`; los demás gastos tienen monto base (`abc_recursos`) y monto por mes (`abc_recursos_mes`).
- **Alertas de presupuesto** por centro y actividad (`abc_presupuestos`): presupuesto mensual + umbral (90% por defecto);
  presupuesto sugerido = promedio mensual + 15%. Gráfica mes a mes con tendencia y proyección (Chart.js).
- **Exportar a Excel** (.xlsx con SheetJS) por tabla y libro completo.
- **En vivo · Simulación** (`abc_simulacion`, `abc_movimientos`, Supabase Realtime): simula del día 1 al 30 en 10 minutos;
  un dispositivo controla y los demás ven los cambios al instante (o cada 3 s si Realtime no conecta). No modifica datos reales.
- Si faltan tablas nuevas, la página sigue funcionando en memoria y muestra un aviso para ejecutar `sql/abc_schema.sql`.
- Menú: solo el lateral (agrupado, se oculta solo, pestaña en el borde para abrirlo, opción "Mantener menú fijo").

## Costos por proceso (`sistema-costos-conjuntos/`)

Archivos: `index.html`, `js/proc.js` (motor de cálculo + interfaz, prefijo `proc…`), `js/proc-casos.js` (casos de ejemplo),
`css/proc.css` (prefijo `pc-`), `sql/proc_schema.sql` (tablas `proc_modelos` y `proc_bitacora`).

- Notación de la clase: UIIPP + UPROD + UAg = UTT + UTNT + UP + UIFPP; UT = UTT + UTNT; UEQ = UT + %avance × UIFPP;
  CUEQ = costo / UEQ; costo total unitario = Σ CUᵢ. UIFPP se calcula solo.
- El costo del dpto anterior entra como un elemento más con 100% de avance; así las unidades agregadas y las pérdidas
  normales (que no entran a UEQ) ajustan solas el costo unitario. Pérdida anormal: entra a UEQ y se carga a gasto (65.9).
- Promedio ponderado (por defecto) y PEPS. Un modelo JSON por período (`proc_modelos.datos`); "Nuevo período" arrastra
  el UIFPP y su costo como UIIPP del mes siguiente. Período cerrado = no editable.
- Solo costos por proceso: el usuario NO quiere productos conjuntos (se quitaron a pedido). El último dpto envía al almacén.
- `js/proc-control.js`: **asistente "Ingresar datos"** (pasos: configuración → unidades y costos de cada dpto → resultado;
  borrador en `localStorage['proc_borrador']`, panel derecho "Proceso en construcción" con cálculos en vivo) y
  **Tablero de control** en `js/proc-tablero.js` (botón arriba a la derecha, pantalla completa, también `#control`):
  6 vistas (**Solución paso a paso** por defecto, en `js/proc-solucion.js`: resuelve cada dpto como en la pizarra
  con números reales y notas en lenguaje simple · Resumen ejecutivo · Producción · Costos · Rentabilidad · Control y auditoría),
  glosario de siglas (`<abbr>` + botón 📖),, selector de período y
  "comparar con" (por defecto el mes anterior), KPIs con variación y mini tendencia, medidores, hallazgos automáticos,
  diagrama Sankey del flujo de costos (chartjs-chart-sankey@0.12.1), estructura del CU final por dpto × elemento
  (`procEstructuraCU`), mapa de calor del presupuesto, controles de cuadre (`procControles`) y auditoría.
  Cada número con `data-traza` abre el panel de trazabilidad (`procTraza(clave)` en proc-control.js).
- El menú lateral NO tiene "Tablero": el resultado se ve solo con el botón "Tablero de control" (pedido del usuario).
- `js/proc-erp.js` (módulos ERP, todo dentro del JSON del período): **Documentos fuente** (`movimientos`: vales VS,
  planillas PL, facturas FA, recibos RS, depreciación DP; si un elemento tiene documentos, su costo = Σ documentos y
  el campo manual queda de solo lectura), **Almacén y ventas** (`almacen`: kardex PT a promedio ponderado, ventas con
  IGV 18%, gastos adm./ventas), **Estados de costos** (estado de costo de producción y ventas + resultados, con
  conciliación), **Presupuesto y variaciones** (`presupuesto[idDpto][cod]`, CU estándar, semáforo ±5%) y
  **Análisis histórico** (todos los períodos). `procArrastre()` pasa IFPP→IIPP e IFPT→IIPT al crear un período.
- En Supabase hay sep–dic 2026 (sep–nov cerrados) encadenados con la línea Coca-Cola, con documentos, ventas y presupuesto.
- Caso por defecto: `cocacola` (Línea Coca-Cola 500 ml: jarabe → mezcla con 300 000 L agregados → embotellado).
- El Excel de la clase (`2025 2 UNI CCP MODELO DE COSTOS POR PROCESO.xlsx`) tiene errores: no resta unidades perdidas
  del costo del dpto anterior, `#REF!` en PROTECHO y UTNT inconsistente. Los casos de `proc-casos.js` usan sus datos con el cálculo correcto.
- Sin la tabla en Supabase trabaja en `localStorage['proc_modelos']` y muestra un aviso.

## Forma de trabajar

- Responder en **español**, con explicaciones sencillas (proyecto universitario de costos).
- Mantener el estilo existente: funciones con prefijo `abc…`, textos de la interfaz en español, montos con `abcSoles()`.
- Al subir de versión archivos del ABC, cambiar `CACHE` en `sistema-costeo-abc/sw.js` para que la app instalada se actualice.
- Las librerías externas se cargan desde `cdn.jsdelivr.net` con versión fija.

- Prioridad del usuario: que sea **usable y que el profesor lo entienda** (no agregar funciones por agregar). Usar la
  notación de la clase (UIIPP, UPROD, UAg, UTT, UTNT, UP, UIFPP, UEQ, CUEQ, CU = Σ CUᵢ) y explicar en lenguaje simple.
