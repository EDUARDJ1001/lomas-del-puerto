// Promesas de venta (privado, solo administradores): vendedores y contratos, con descarga en Word y PDF.
// Tablas: supabase/promesas.sql. Texto del contrato: js/promesa-texto.js. Word: plantillas/promesa-venta.docx (su formato y página).
// Se abre como una sección más de contabilidad (#contabilidad/promesas, #contabilidad/vendedores) y usa window.conta (js/contabilidad.js),
// y de js/admin.js: sb, aviso(), $() y CONFIG.
(() => {
  const K = window.conta, PT = window.PromesaTexto;
  const vista = $('vista-contabilidad'), modal = $('modal');
  const { esc, M, r2, hoy, fecha, plural, cabecera, abrirModal, ejecutar, enlazar, conEspera, cargarScript } = K;

  // ---------- Datos ----------
  let P = null, faltaTabla = false, cargando = null;

  async function cargar() {
    const [v, p] = await Promise.all([
      sb.from('vendedores').select('*').order('nombre'),
      sb.from('promesas').select('*').order('fecha_firma', { ascending: false, nullsFirst: false }).order('creado', { ascending: false }),
    ]);
    const err = v.error || p.error;
    if (err) {
      // Sin las tablas (falta ejecutar supabase/promesas.sql) se explica qué hacer
      faltaTabla = ['PGRST205', '42P01', 'PGRST200'].includes(err.code) || /does not exist|schema cache/i.test(err.message);
      if (!faltaTabla) aviso(`No se pudieron cargar las promesas: ${err.message}`, true);
      P = null;
      return;
    }
    faltaTabla = false;
    P = { vendedores: v.data, promesas: p.data, vendedorPorId: new Map(v.data.map(x => [x.id, x])) };
  }
  const recargar = async () => { await cargar(); pintarSeccion(); };

  let seccion = 'promesas';
  async function abrir(sec) {
    seccion = sec;
    if (!P && !faltaTabla) {
      vista.innerHTML = '<p class="mut">Cargando…</p>';
      await (cargando ||= cargar().finally(() => { cargando = null; }));
      if (K.seccion !== sec) return; // se cambió de sección mientras cargaba
    }
    pintarSeccion();
  }
  window.vistasConta.promesas = () => abrir('promesas');
  window.vistasConta.vendedores = () => abrir('vendedores');

  function pintarSeccion() {
    if (faltaTabla) {
      vista.innerHTML = `${cabecera(seccion === 'vendedores' ? 'Vendedores' : 'Promesas de venta')}
        <div class="aviso-sql"><p><b>Falta crear las tablas de promesas de venta.</b></p>
        <p>Ejecuta <code>supabase/promesas.sql</code> en el SQL Editor de Supabase y vuelve a intentarlo.</p>
        <button class="btn btn-sm" type="button" id="p-reintentar">Reintentar</button></div>`;
      $('p-reintentar').onclick = async () => { faltaTabla = false; await abrir(seccion); };
      return;
    }
    if (!P) { vista.innerHTML = '<p class="mut">No se pudieron cargar las promesas.</p>'; return; }
    VISTAS[seccion]();
  }

  // ---------- Textos ----------
  const CONDICION = { cuotas: 'En plazos (prima y cuotas)', pago_final: 'Prima y un pago final', contado: 'Pagado totalmente' };
  const ESTADOS_CIVILES = ['soltero', 'casado', 'divorciado', 'viudo', 'en unión libre'];
  const civilTxt = (ec, sexo) => (sexo === 'F' && /o$/.test(ec) ? ec.replace(/o$/, 'a') : ec);
  const lotesDe = p => (p.lotes || []).join(', ');
  const nombreArchivo = c => {
    const ids = c.lotes || [];
    return `PROMESA DE VENTA - ${String(c.comprador.nombre).trim().toUpperCase()}${ids.length ? ` - ${ids.length > 1 ? 'LOTES' : 'LOTE'} ${ids.join(' ')}` : ''}`;
  };

  // ---------- Secciones ----------
  const VISTAS = {
    promesas() {
      vista.innerHTML = cabecera('Promesas de venta', '<button class="btn btn-sm" id="p-nueva">Nueva promesa</button>') + `
        <p class="mut" style="margin:-6px 0 12px;font-size:.85rem">Llena los datos y descarga el contrato en Word o PDF.</p>
        <div class="filtro-bar"><input type="search" id="p-buscar" placeholder="Buscar comprador, vendedor o lote"></div><div id="p-tabla"></div>`;
      const pintarT = () => {
        const q = $('p-buscar').value.trim().toLowerCase();
        const xs = P.promesas.filter(p => !q || [p.comprador?.nombre, p.representante?.nombre, P.vendedorPorId.get(p.vendedor_id)?.nombre, ...(p.lotes || [])]
          .some(t => String(t || '').toLowerCase().includes(q)));
        $('p-tabla').innerHTML = `<div class="tabla-wrap"><table class="tabla">
          <thead><tr><th>Firma</th><th>Comprador</th><th>Lotes</th><th>Vendedor</th><th>Condición</th><th class="n">Precio</th></tr></thead>
          <tbody>${xs.map(p => `<tr class="clic" data-id="${p.id}"><td>${fecha(p.fecha_firma)}</td>
            <td>${esc(p.comprador?.nombre)}${p.representante ? `<br><span class="mut">Firma: ${esc(p.representante.nombre)}</span>` : ''}</td>
            <td><span class="lotes-txt">${esc(lotesDe(p)) || '—'}</span></td><td>${esc(P.vendedorPorId.get(p.vendedor_id)?.nombre)}</td>
            <td>${CONDICION[p.condicion]}</td><td class="n">${M(p.precio)}</td></tr>`).join('') || '<tr><td colspan="6" class="vacio">Sin promesas de venta todavía.</td></tr>'}</tbody>
        </table></div>`;
        enlazar('#p-tabla tr[data-id]', id => modalPromesa(P.promesas.find(p => p.id === id)));
      };
      $('p-buscar').oninput = pintarT;
      pintarT();
      $('p-nueva').onclick = () => modalPromesa();
    },

    vendedores() {
      vista.innerHTML = cabecera('Vendedores', '<button class="btn btn-sm" id="p-nuevo">Nuevo vendedor</button>') + `
        <p class="mut" style="margin:-6px 0 12px;font-size:.85rem">Quienes firman las promesas de venta como vendedor o vendedora.</p>
        <div class="tabla-wrap"><table class="tabla">
          <thead><tr><th>Nombre</th><th>DNI</th><th>Generales</th><th>Domicilio</th><th class="n">Promesas</th></tr></thead>
          <tbody>${P.vendedores.map(v => `<tr class="clic" data-id="${v.id}"><td>${esc(v.nombre)}${v.activo ? '' : ' <span class="pill libre">Inactivo</span>'}</td>
            <td>${esc(PT.dni(v.dni)) || '<span class="mut">—</span>'}</td>
            <td>${esc([civilTxt(v.estado_civil, v.sexo), v.profesion].filter(Boolean).join(', '))}</td><td>${esc(v.domicilio) || '<span class="mut">—</span>'}</td>
            <td class="n">${P.promesas.filter(p => p.vendedor_id === v.id).length}</td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Agrega a quienes venden los lotes.</td></tr>'}</tbody>
        </table></div>`;
      enlazar('tr[data-id]', id => modalVendedor(P.vendedorPorId.get(id)));
      $('p-nuevo').onclick = () => modalVendedor();
    },
  };

  // ---------- Formularios ----------
  const opciones = (lista, sel, txt = x => x) => lista.map(x => `<option value="${esc(x)}" ${x === sel ? 'selected' : ''}>${esc(txt(x))}</option>`).join('');
  const civilOpc = sel => opciones(ESTADOS_CIVILES, sel || 'soltero', x => (x === 'en unión libre' ? 'En unión libre' : `${x[0].toUpperCase()}${x.slice(1, -1)}o/a`));
  const pieBotones = (borrar, extra = '') => `<div class="modal-pie">${borrar ? '<button type="button" class="btn btn-sm btn-peligro izq" data-borrar>Eliminar</button>' : ''}
    <button type="button" class="btn btn-sm btn-outline" data-cerrar>Cancelar</button>${extra}<button type="submit" class="btn btn-sm">Guardar</button></div>`;

  // Vendedor: al guardar uno nuevo desde la promesa, vuelve a ella con el vendedor elegido
  function modalVendedor(v = null, alVolver = null) {
    const form = abrirModal(`<form><h2>${v ? 'Editar vendedor' : 'Nuevo vendedor'}</h2><div class="campos">
      <label class="full">Nombre completo <input name="nombre" required value="${esc(v?.nombre)}"></label>
      <label>DNI <input name="dni" value="${esc(v?.dni)}" placeholder="0506-1981-00646"></label>
      <label>Sexo <select name="sexo"><option value="M">Hombre</option><option value="F" ${v?.sexo === 'F' ? 'selected' : ''}>Mujer</option></select></label>
      <label>Estado civil <select name="estado_civil">${civilOpc(v?.estado_civil)}</select></label>
      <label>Nacionalidad <input name="nacionalidad" value="${esc(v?.nacionalidad ?? 'hondureño')}"></label>
      <label>Profesión u oficio <small>(opcional)</small><input name="profesion" value="${esc(v?.profesion)}" placeholder="Ingeniero en Informática"></label>
      <label>Domicilio <input name="domicilio" value="${esc(v?.domicilio)}" placeholder="Puerto Cortés"></label>
      <label class="full check"><input type="checkbox" name="activo" ${v?.activo === false ? '' : 'checked'}> Activo: aparece al elegir vendedor en una promesa</label>
      <p class="full mut nota-form">La nacionalidad, el estado civil y la profesión se escriben en masculino; el contrato los pone en femenino si es mujer.</p>
    </div>${pieBotones(v && !P.promesas.some(p => p.vendedor_id === v.id))}</form>`);
    form.onsubmit = async e => {
      e.preventDefault();
      const datos = { nombre: form.nombre.value.trim(), dni: PT.dni(form.dni.value), sexo: form.sexo.value, estado_civil: form.estado_civil.value,
        nacionalidad: form.nacionalidad.value.trim() || 'hondureño', profesion: form.profesion.value.trim(), domicilio: form.domicilio.value.trim(), activo: form.activo.checked };
      const r = v ? await sb.from('vendedores').update(datos).eq('id', v.id).select().single() : await sb.from('vendedores').insert(datos).select().single();
      if (r.error) return aviso(`No se guardó: ${r.error.message}`, true);
      aviso('Vendedor guardado');
      await cargar();
      if (alVolver) return alVolver(r.data.id);
      modal.close();
      pintarSeccion();
    };
    form.querySelector('[data-borrar]')?.addEventListener('click', async () => {
      if (confirm(`¿Eliminar a ${v.nombre}?`) && await ejecutar(sb.from('vendedores').delete().eq('id', v.id), 'Vendedor eliminado')) { modal.close(); recargar(); }
    });
    if (alVolver) form.querySelector('[data-cerrar]').onclick = () => alVolver(null);
  }

  // Campos de una persona (comprador o representante); prefijo c o r
  const persona = (k, d = {}) => `
    <label class="full">Nombre completo <input name="${k}_nombre" value="${esc(d.nombre)}"></label>
    <label>DNI <input name="${k}_dni" value="${esc(d.dni)}" placeholder="0000-0000-00000"></label>
    <label>Sexo <select name="${k}_sexo"><option value="M">Hombre</option><option value="F" ${d.sexo === 'F' ? 'selected' : ''}>Mujer</option></select></label>
    <label>Estado civil <select name="${k}_estado_civil">${civilOpc(d.estado_civil)}</select></label>
    <label>Nacionalidad <input name="${k}_nacionalidad" value="${esc(d.nacionalidad ?? 'hondureño')}"></label>
    <label>Profesión u oficio <small>(opcional)</small><input name="${k}_profesion" value="${esc(d.profesion)}"></label>
    <label class="full">Domicilio <input name="${k}_domicilio" value="${esc(d.domicilio)}" placeholder="Puerto Cortés"></label>`;
  const leerPersona = (form, k) => ({
    nombre: form[`${k}_nombre`].value.trim(), dni: PT.dni(form[`${k}_dni`].value), sexo: form[`${k}_sexo`].value,
    estado_civil: form[`${k}_estado_civil`].value, nacionalidad: form[`${k}_nacionalidad`].value.trim() || 'hondureño',
    profesion: form[`${k}_profesion`].value.trim(), domicilio: form[`${k}_domicilio`].value.trim(),
  });

  // Último día de un mes "aaaa-mm"
  const finDeMes = ym => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(PT.ultimoDia(y, m)).padStart(2, '0')}`; };

  // Datos iniciales de una promesa a partir de una venta de contabilidad
  function desdeVenta(v) {
    const D = K.D, c = D.clientePorId.get(v.cliente_id);
    const base = { venta_id: v.id, comprador: { nombre: c?.nombre || '', dni: c?.identidad || '' }, lotes: v.lotes.map(x => x.lote_id), precio: v.total };
    if (c && c.saldo <= 0.5 && c.ventas.length === 1) return { ...base, condicion: 'contado' };
    if (v.tipo === 'cuotas' && v.meses > 1) {
      const ultima = v.inicio_cuotas ? K.sumarMeses(v.inicio_cuotas, v.meses - 1) : null;
      return { ...base, condicion: 'cuotas', prima: Number(v.prima), cuotas: v.meses, cuota: v.cuota, inicio_cuotas: v.inicio_cuotas,
        fecha_limite: ultima ? finDeMes(ultima.slice(0, 7)) : null };
    }
    if (v.tipo === 'cuotas') return { ...base, condicion: 'pago_final', prima: Number(v.prima), fecha_pago_final: v.inicio_cuotas };
    return { ...base, condicion: 'pago_final', prima: c ? Math.max(0, Math.min(c.pagado, v.total)) : 0 };
  }

  // ---------- Medidas del plano: lados exteriores del terreno (uno o varios lotes) y sus vecinos ----------
  const RUMBOS = ['norte', 'este', 'sur', 'oeste'];
  const distSeg = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const aristas = l => l.poligono.map((a, i) => [a, l.poligono[(i + 1) % l.poligono.length]]);
  const tocaA = (m, l) => aristas(l).some(([a, b]) => distSeg(m, a, b) < 0.6);

  // norteContrato: hacia dónde del mapa queda el norte del contrato (los planos de topografía a veces lo giran)
  function ladosDelPlano(ids, norteContrato = 'norte') {
    const geom = K.geom, sel = geom.filter(l => ids.includes(l.id));
    if (!sel.length) return null;
    const giro = RUMBOS.indexOf(norteContrato);
    const lados = Object.fromEntries(RUMBOS.map(r => [r, { metros: 0, vecinos: new Set(), sinLote: 0 }]));
    for (const l of sel) {
      const rot = (l.sector ? CONFIG.plano2 : CONFIG.plano).rotacion * Math.PI / 180;
      const area = l.poligono.reduce((s, a, i) => { const b = l.poligono[(i + 1) % l.poligono.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
      for (const [a, b] of aristas(l)) {
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (largo < 0.05 || sel.some(o => o !== l && tocaA(m, o))) continue; // lado compartido entre los lotes elegidos
        // Normal hacia afuera, girada como el plano sobre el mapa (x al este, y al norte, giro antihorario)
        let nx = b[1] - a[1], ny = a[0] - b[0];
        if (area < 0) { nx = -nx; ny = -ny; }
        const este = nx * Math.cos(rot) - ny * Math.sin(rot), norte = nx * Math.sin(rot) + ny * Math.cos(rot);
        const enMapa = Math.abs(norte) >= Math.abs(este) ? (norte > 0 ? 0 : 2) : (este > 0 ? 1 : 3);
        const lado = lados[RUMBOS[(enMapa - giro + 4) % 4]];
        lado.metros += largo;
        const vecinos = geom.filter(o => !ids.includes(o.id) && tocaA(m, o));
        if (vecinos.length) vecinos.forEach(o => lado.vecinos.add(o.id)); else lado.sinLote += largo;
      }
    }
    return lados;
  }
  // Dueño de un lote vecino según contabilidad (comprador), si está vendido
  const duenoDe = id => K.D?.ventaDeLote.get(id)?.cliente?.nombre;

  // ---------- Promesa ----------
  function modalPromesa(p = null, pre = {}) {
    // pre: borrador al volver de agregar un vendedor o datos de una venta (manda sobre lo guardado)
    const d = { condicion: 'pago_final', prima_recibida: true, mora: 5, gastos: 'comprador', fecha_firma: hoy(), ubicacion: 'el Barrio Lomas del Puerto', ...(p || {}), ...pre };
    const comprador = d.comprador || {}, rep = d.representante || null, col = d.colindancias || {};
    let lotesSel = [...(d.lotes || [])];
    const activos = P.vendedores.filter(v => v.activo || v.id === d.vendedor_id);
    const ventas = K.D.ventas.filter(v => v.lotes.length);
    const geom = K.geom;
    const form = abrirModal(`<form class="promesa"><h2>${p ? 'Promesa de venta' : 'Nueva promesa de venta'}</h2>
      <div class="campos">
        ${ventas.length ? `<label class="full">Tomar datos de una venta registrada <select name="venta"><option value="">— Ninguna —</option>
          ${ventas.map(v => `<option value="${v.id}" ${v.id === d.venta_id ? 'selected' : ''}>${esc(v.cliente?.nombre)} · ${esc(v.lotes.map(x => x.lote_id).join(', '))}</option>`).join('')}</select></label>` : ''}
        <label class="full">Vendedor <select name="vendedor" required><option value="">Elegir…</option>
          ${activos.map(v => `<option value="${v.id}" ${v.id === d.vendedor_id ? 'selected' : ''}>${esc(v.nombre)}</option>`).join('')}
          <option value="__nuevo">+ Agregar vendedor…</option></select></label>
      </div>

      <fieldset><legend>Comprador</legend><div class="campos">${persona('c', comprador)}</div></fieldset>
      <label class="check"><input type="checkbox" name="con_rep" ${rep ? 'checked' : ''}> Firma un representante en nombre del comprador</label>
      <fieldset id="p-rep" ${rep ? '' : 'hidden'}><legend>Representante <small>(comparece y firma por el comprador)</small></legend><div class="campos">${persona('r', rep || {})}</div></fieldset>

      <fieldset><legend>Terreno</legend><div class="campos">
        <div class="full"><p class="label" style="margin-top:0">Lotes <small>(solo para identificar la promesa: el contrato no los menciona)</small></p>
          <div class="chips-lotes" id="p-lotes"></div>
          <div class="selector-lotes" style="margin-top:8px"><select id="p-agregar" aria-label="Lote para agregar"><option value="">Agregar lote…</option>
            ${geom.map(l => `<option value="${l.id}">${l.id} · ${K.num(l.area_vrs2)} vrs²</option>`).join('')}</select></div></div>
        <label>Área (m²) <input name="area_m2" type="number" min="0" step="0.01" value="${d.area_m2 ?? ''}"></label>
        <label>Área (varas²) <input name="area_vrs2" type="number" min="0" step="0.01" value="${d.area_vrs2 ?? ''}"></label>
        <label class="full">Ubicación <input name="ubicacion" value="${esc(d.ubicacion)}"></label>
        <details class="full medidas" id="p-medidas"><summary>Medidas según el plano del sistema</summary>
          <p class="mut nota-form">Lados exteriores calculados del dibujo. Si hay plano de desmembramiento, mandan sus medidas.</p>
          <label class="en-linea">El norte del contrato queda al <select id="p-norte">${RUMBOS.map(r => `<option value="${r}">${r}</option>`).join('')}</select> del mapa</label>
          <div id="p-lados"></div>
          <button type="button" class="btn btn-sm btn-outline" id="p-usar">Poner estas medidas en las colindancias</button>
        </details>
        ${['norte', 'sur', 'este', 'oeste'].map(r => `<label class="full">Al ${r} <textarea name="col_${r}" rows="2" placeholder="15.80 metros, colinda con calle">${esc(col[r])}</textarea></label>`).join('')}
      </div></fieldset>

      <fieldset><legend>Pago</legend><div class="campos">
        <label class="full">Condición <select name="condicion">${Object.entries(CONDICION).map(([k, t]) => `<option value="${k}" ${k === d.condicion ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Precio total (${CONFIG.moneda}) <input name="precio" type="number" min="0" step="0.01" value="${d.precio ?? ''}"></label>
        <label class="c-saldo">Prima (${CONFIG.moneda}) <input name="prima" type="number" min="0" step="0.01" value="${d.prima ?? ''}"></label>
        <label class="c-saldo check"><input type="checkbox" name="prima_recibida" ${d.prima_recibida ? 'checked' : ''}> La prima ya se recibió</label>
        <label class="c-final">Fecha del pago final <input name="fecha_pago_final" type="date" value="${d.fecha_pago_final || ''}"></label>
        <label class="c-cuotas">Número de cuotas <input name="cuotas" type="number" min="1" step="1" value="${d.cuotas || ''}"></label>
        <label class="c-cuotas">Cuota mensual <input name="cuota" type="number" min="0" step="0.01" value="${d.cuota ?? ''}" placeholder="Automática"></label>
        <label class="c-cuotas">Mes de la primera cuota <input name="inicio_cuotas" type="month" value="${(d.inicio_cuotas || '').slice(0, 7)}"></label>
        <label class="c-cuotas">Día de pago <input name="dia_pago" type="number" min="1" max="31" step="1" value="${d.dia_pago ?? ''}" placeholder="Último día del mes"></label>
        <label class="c-cuotas">Fecha límite para pagar todo <input name="fecha_limite" type="date" value="${d.fecha_limite || ''}"></label>
        <label class="c-saldo">Mora por incumplimiento (%) <input name="mora" type="number" min="0" step="0.01" value="${d.mora ?? 5}"></label>
        <div class="full calculo" id="p-calculo"></div>
      </div></fieldset>

      <fieldset><legend>Firma</legend><div class="campos">
        <label>Gastos de escritura los paga <select name="gastos">
          ${opciones(['comprador', 'vendedor', 'ambos'], d.gastos, x => ({ comprador: 'El comprador', vendedor: 'El vendedor', ambos: 'Ambos en partes iguales' }[x]))}</select></label>
        <label>Fecha de firma <input name="fecha_firma" type="date" value="${d.fecha_firma || ''}"></label>
        <label class="full">Nota interna <small>(no sale en el contrato)</small><input name="nota" value="${esc(d.nota)}"></label>
      </div></fieldset>

      <div class="previa"><h3>Vista previa del contrato</h3><div id="p-previa"></div></div>
      ${pieBotones(!!p, '<button type="button" class="btn btn-sm btn-outline" id="p-word">Descargar Word</button><button type="button" class="btn btn-sm btn-outline" id="p-pdf">Descargar PDF</button>')}
    </form>`);
    modal.classList.add('ancho');
    modal.addEventListener('close', () => modal.classList.remove('ancho'), { once: true });

    // Lo que dice el formulario, como lo necesitan el contrato y la tabla
    const leer = () => {
      const f = form, cond = f.condicion.value, num = n => (f[n].value === '' ? null : Number(f[n].value));
      return {
        venta_id: f.venta?.value || null,
        vendedor_id: f.vendedor.value && f.vendedor.value !== '__nuevo' ? f.vendedor.value : null,
        comprador: leerPersona(f, 'c'),
        representante: f.con_rep.checked ? leerPersona(f, 'r') : null,
        lotes: lotesSel, area_m2: num('area_m2'), area_vrs2: num('area_vrs2'), ubicacion: f.ubicacion.value.trim() || 'el Barrio Lomas del Puerto',
        colindancias: Object.fromEntries(['norte', 'sur', 'este', 'oeste'].map(r => [r, f[`col_${r}`].value.trim()])),
        condicion: cond, precio: num('precio') ?? 0,
        prima: cond === 'contado' ? 0 : num('prima') ?? 0, prima_recibida: f.prima_recibida.checked,
        fecha_pago_final: cond === 'pago_final' ? f.fecha_pago_final.value || null : null,
        cuotas: cond === 'cuotas' ? num('cuotas') ?? 0 : 0,
        cuota: cond === 'cuotas' && num('cuota') > 0 ? num('cuota') : null,
        inicio_cuotas: cond === 'cuotas' && f.inicio_cuotas.value ? `${f.inicio_cuotas.value}-01` : null,
        dia_pago: cond === 'cuotas' ? num('dia_pago') : null,
        fecha_limite: cond === 'cuotas' ? f.fecha_limite.value || null : null,
        mora: num('mora') ?? 0, gastos: f.gastos.value, fecha_firma: f.fecha_firma.value || null, nota: f.nota.value.trim(),
      };
    };
    const paraContrato = datos => ({ ...datos, vendedor: P.vendedorPorId.get(datos.vendedor_id) || {} });

    const pintarLotes = () => {
      $('p-lotes').innerHTML = lotesSel.map(id => `<span class="chip-lote">${esc(id)}<button type="button" data-quitar="${esc(id)}" aria-label="Quitar ${esc(id)}">×</button></span>`).join('')
        || '<span class="mut" style="font-size:.85rem">Sin lotes.</span>';
      pintarLados();
    };
    const cambiarLotes = () => {
      // El área se suma de los lotes elegidos (se puede corregir a mano después)
      const sel = geom.filter(l => lotesSel.includes(l.id));
      if (sel.length) {
        form.area_m2.value = r2(sel.reduce((s, l) => s + l.area_m2, 0));
        form.area_vrs2.value = r2(sel.reduce((s, l) => s + l.area_vrs2, 0));
      }
      pintarLotes();
      actualizar();
    };
    let lados = null;
    const pintarLados = () => {
      lados = ladosDelPlano(lotesSel, $('p-norte').value);
      $('p-usar').hidden = !lados;
      $('p-lados').innerHTML = !lados ? '<p class="mut nota-form">Elige los lotes para calcularlas.</p>' : `<table class="tabla mini"><thead><tr><th>Lado</th><th class="n">Metros</th><th>Colinda con</th></tr></thead><tbody>
        ${['norte', 'sur', 'este', 'oeste'].map(r => {
          const x = lados[r], vec = [...x.vecinos].map(id => { const dn = duenoDe(id); return `${id}${dn ? ` (${dn})` : ''}`; });
          if (x.sinLote > 0.3) vec.push(`${K.num(x.sinLote)} m sin lote vecino (calle, área verde u otro)`);
          return `<tr><td>${r[0].toUpperCase() + r.slice(1)}</td><td class="n">${x.metros ? K.num(x.metros) : '—'}</td><td>${esc(vec.join(' · ')) || '—'}</td></tr>`;
        }).join('')}</tbody></table>`;
    };
    $('p-lotes').addEventListener('click', e => {
      const b = e.target.closest('[data-quitar]');
      if (b) { lotesSel = lotesSel.filter(x => x !== b.dataset.quitar); cambiarLotes(); }
    });
    $('p-agregar').onchange = e => {
      if (e.target.value && !lotesSel.includes(e.target.value)) lotesSel.push(e.target.value);
      e.target.value = '';
      cambiarLotes();
    };
    $('p-norte').onchange = pintarLados;
    $('p-usar').onclick = () => {
      const vacias = ['norte', 'sur', 'este', 'oeste'].filter(r => !form[`col_${r}`].value.trim());
      if (vacias.length < 4 && !confirm('¿Reemplazar las colindancias que ya escribiste?')) return;
      for (const r of ['norte', 'sur', 'este', 'oeste']) form[`col_${r}`].value = lados[r].metros ? `${lados[r].metros.toFixed(2)} metros, colinda con ` : '';
      actualizar();
    };

    // Pago: muestra solo los campos de la condición elegida y el cálculo del saldo
    const pintarPago = () => {
      const cond = form.condicion.value;
      form.querySelectorAll('.c-saldo').forEach(x => { x.hidden = cond === 'contado'; });
      form.querySelectorAll('.c-final').forEach(x => { x.hidden = cond !== 'pago_final'; });
      form.querySelectorAll('.c-cuotas').forEach(x => { x.hidden = cond !== 'cuotas'; });
      const precio = Number(form.precio.value || 0), prima = Number(form.prima.value || 0), saldo = r2(precio - prima);
      const q = cond === 'cuotas' ? PT.cuotas(saldo, Number(form.cuotas.value), Number(form.cuota.value)) : null;
      if (q) form.cuota.placeholder = `Automática: ${K.num(r2(saldo / q.n))}`;
      $('p-calculo').innerHTML = `<div><span>Precio</span><b>${M(precio)}</b></div>` + (cond === 'contado' ? '<div><span>Saldo</span><b>Pagado</b></div>'
        : `<div><span>Prima</span><b>${M(prima)}</b></div><div><span>${cond === 'cuotas' ? 'Saldo en cuotas' : 'Pago final'}</span><b class="${saldo < 0 ? 'neg' : ''}">${M(saldo)}</b></div>`
          + (q ? `<div><span>Cuotas</span><b>${q.iguales ? `${q.n} × ${M(q.cuota)}` : `${q.n - 1} × ${M(q.cuota)} + 1 × ${M(q.ultima)}`}</b></div>` : ''));
    };

    // Vista previa: el contrato tal como saldrá, o lo que falta para poder generarlo
    let datos = null, listo = false;
    const actualizar = () => {
      if (!form.isConnected) return; // formulario ya reemplazado (p. ej. al volver de agregar un vendedor)
      pintarPago();
      datos = leer();
      const c = paraContrato(datos), falta = PT.faltantes(c);
      listo = !falta.length;
      $('p-word').disabled = $('p-pdf').disabled = !listo;
      if (!listo) { $('p-previa').innerHTML = `<p class="mut">Para generar el contrato falta: ${esc(falta.join(', '))}.</p>`; return; }
      const k = PT.contrato(c);
      const html = s => { let h = esc(s.t); if (s.u) h = `<u>${h}</u>`; return s.b ? `<b>${h}</b>` : h; };
      $('p-previa').innerHTML = `<p class="titulo">${esc(k.titulo)}</p>${k.parrafos.map(par => `<p>${par.map(html).join('')}</p>`).join('')}
        <div class="firmas">${k.firmas.map(([n, dn]) => `<div><span class="linea"></span><b>${esc(n)}</b><span>${esc(dn)}</span></div>`).join('')}</div>`;
    };
    let espera = null;
    form.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(actualizar, 150); });
    form.addEventListener('change', actualizar);
    form.con_rep.onchange = () => { $('p-rep').hidden = !form.con_rep.checked; actualizar(); };
    form.vendedor.onchange = () => {
      if (form.vendedor.value !== '__nuevo') return actualizar();
      const borrador = { ...leer(), vendedor_id: null };
      modalVendedor(null, id => modalPromesa(p, { ...borrador, vendedor_id: id }));
    };
    if (form.venta) form.venta.onchange = () => {
      const v = K.D.ventas.find(x => x.id === form.venta.value);
      if (!v) return actualizar();
      const actual = leer();
      const conDatos = actual.comprador.nombre || actual.lotes.length || actual.precio;
      if (conDatos && !confirm('¿Reemplazar el comprador, los lotes y el pago con los datos de esta venta?')) return actualizar();
      const base = desdeVenta(v);
      const geomSel = geom.filter(l => base.lotes.includes(l.id));
      modalPromesa(p, { ...actual, ...base, comprador: { ...actual.comprador, ...base.comprador },
        area_m2: r2(geomSel.reduce((s, l) => s + l.area_m2, 0)), area_vrs2: r2(geomSel.reduce((s, l) => s + l.area_vrs2, 0)) });
    };

    // Descargas: con lo que dice el formulario en este momento
    $('p-word').onclick = e => conEspera(e.target, () => descargarWord(paraContrato(datos)));
    $('p-pdf').onclick = e => conEspera(e.target, () => descargarPdf(paraContrato(datos)));

    form.onsubmit = async e => {
      e.preventDefault();
      const x = leer();
      if (!x.vendedor_id) return aviso('Elige el vendedor.', true);
      if (!x.comprador.nombre) return aviso('Escribe el nombre del comprador.', true);
      const r = p ? await sb.from('promesas').update(x).eq('id', p.id).select().single() : await sb.from('promesas').insert(x).select().single();
      if (r.error) return aviso(`No se guardó: ${r.error.message}`, true);
      aviso(listo ? 'Promesa guardada' : 'Promesa guardada. Aún faltan datos para generar el contrato.');
      p = r.data;
      await cargar();
      modal.close();
      if (K.seccion === 'promesas') pintarSeccion();
    };
    form.querySelector('[data-borrar]')?.addEventListener('click', async () => {
      if (confirm(`¿Eliminar la promesa de venta de ${p.comprador?.nombre}? Los archivos ya descargados no se borran.`)
        && await ejecutar(sb.from('promesas').delete().eq('id', p.id), 'Promesa eliminada')) { modal.close(); recargar(); }
    });

    pintarLotes();
    actualizar();
  }

  // ---------- Descargas ----------
  const bajar = (blob, nombre) => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nombre });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // Word: la plantilla con el cuerpo nuevo (conserva estilos, página oficio y márgenes)
  async function descargarWord(c) {
    try {
      if (!window.JSZip) await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
      const r = await fetch('plantillas/promesa-venta.docx');
      if (!r.ok) throw new Error('no se encontró la plantilla');
      const zip = await window.JSZip.loadAsync(await r.arrayBuffer());
      const plantilla = await zip.file('word/document.xml').async('string');
      zip.file('word/document.xml', PT.documentoXml(PT.contrato(c), plantilla));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      bajar(blob, `${nombreArchivo(c)}.docx`);
    } catch (e) { aviso(`No se pudo generar el Word: ${e.message}`, true); }
  }

  // PDF: mismo texto, página oficio y márgenes de la plantilla, texto justificado
  async function descargarPdf(c) {
    try {
      if (!window.jspdf) await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    } catch (e) { return aviso(`No se pudo generar el PDF: ${e.message}`, true); }
    const k = PT.contrato(c);
    const doc = pdfContrato(new window.jspdf.jsPDF({ unit: 'pt', format: 'legal' }), k);
    doc.setProperties({ title: k.titulo });
    bajar(doc.output('blob'), `${nombreArchivo(c)}.pdf`);
  }

  // Dibuja el contrato en el PDF. Unidades en puntos; página oficio 612 × 1008.
  function pdfContrato(doc, k) {
    const ANCHO = doc.internal.pageSize.getWidth(), ALTO = doc.internal.pageSize.getHeight();
    const IZQ = 85, DER = ANCHO - 85, ARRIBA = 85, ABAJO = ALTO - 120, AN = DER - IZQ;
    const TAM = 11, INTER = 19.5, ENTRE = 12; // letra, interlineado (1,5) y espacio entre párrafos
    const fuente = b => doc.setFont('helvetica', b ? 'bold' : 'normal').setFontSize(TAM);
    const anchoDe = (s) => { fuente(s.b); return doc.getTextWidth(s.t); };
    fuente(false);
    const ESP = doc.getTextWidth(' ');
    let y = ARRIBA;

    // Palabras: trozos sin espacios entre medio (pueden mezclar negrita, como "PERAZA" + ",")
    const palabras = trozos => {
      const out = [];
      let actual = null;
      for (const s of trozos) {
        for (const parte of s.t.split(/(\s+)/)) {
          if (!parte) continue;
          if (/^\s+$/.test(parte)) { actual = null; continue; }
          if (!actual) { actual = { partes: [], ancho: 0 }; out.push(actual); }
          const p = { t: parte, b: s.b, u: s.u };
          p.ancho = anchoDe(p);
          actual.partes.push(p);
          actual.ancho += p.ancho;
        }
      }
      return out;
    };
    const lineasDe = ps => {
      const lineas = [];
      let linea = [], ancho = 0;
      for (const w of ps) {
        const extra = linea.length ? ESP + w.ancho : w.ancho;
        if (linea.length && ancho + extra > AN) { lineas.push(linea); linea = [w]; ancho = w.ancho; } else { linea.push(w); ancho += extra; }
      }
      if (linea.length) lineas.push(linea);
      return lineas;
    };
    const dibujarLinea = (linea, justificar) => {
      const total = linea.reduce((s, w) => s + w.ancho, 0);
      const hueco = justificar && linea.length > 1 ? (AN - total) / (linea.length - 1) : ESP;
      let x = IZQ;
      for (const w of linea) {
        for (const p of w.partes) {
          fuente(p.b);
          doc.text(p.t, x, y);
          if (p.u) doc.setLineWidth(0.6).line(x, y + 1.8, x + p.ancho, y + 1.8);
          x += p.ancho;
        }
        x += hueco;
      }
    };
    const FIRMAS = ENTRE + 2 * INTER + 30; // lo que ocupan las firmas debajo de la última línea
    const parrafo = (trozos, conFirmas = false) => {
      const lineas = lineasDe(palabras(trozos));
      lineas.forEach((l, i) => {
        // Las dos últimas líneas del contrato van en la misma página que las firmas
        const hasta = conFirmas && i === lineas.length - 2 ? y + INTER + FIRMAS : y;
        if (hasta > ABAJO) { doc.addPage(); y = ARRIBA; }
        dibujarLinea(l, i < lineas.length - 1);
        y += INTER;
      });
      y += ENTRE;
    };

    // Título (más chico si no cabe en una línea)
    let tamTitulo = 13;
    while (doc.setFont('helvetica', 'bold').setFontSize(tamTitulo).getTextWidth(k.titulo) > AN && tamTitulo > 9) tamTitulo -= 0.5;
    doc.text(k.titulo, ANCHO / 2, y, { align: 'center' });
    y += INTER + 2 * ENTRE;
    parrafo(k.parrafos[0]);
    parrafo(k.parrafos[1], true);

    // Firmas: dos columnas, como en el Word
    y += 2 * INTER;
    const centros = [IZQ + 105, IZQ + 335];
    doc.setLineWidth(0.8);
    centros.forEach(cx => doc.line(cx - 95, y, cx + 95, y));
    y += 16;
    k.firmas.forEach(([nombre, dniTxt], i) => {
      doc.setFont('helvetica', 'bold').setFontSize(10).text(nombre, centros[i], y, { align: 'center' });
      doc.setFont('helvetica', 'normal').setFontSize(10).text(dniTxt, centros[i], y + 14, { align: 'center' });
    });
    return doc;
  }

  // Para probar el PDF sin abrir la ventana (tools)
  window.promesasPdf = { pdfContrato };
})();
