// Texto de la promesa de venta: arma las cláusulas a partir de los datos del formulario (js/promesas.js)
// y el document.xml del Word. No toca la página: también se usa desde node para probarlo.
// Un contrato son párrafos; cada párrafo, una lista de trozos { t: texto, b: negrita, u: subrayado }.
(function (raiz) {
  // ---------- Números en letras ----------
  const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece',
    'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés',
    'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

  // g: 'm' = "uno" (días, cantidades sueltas), 'a' = "un" (antes de un sustantivo: un lempira, veintiún mil), 'f' = femenino (varas)
  function menorMil(n, g) {
    if (!n) return '';
    if (n === 100) return 'cien';
    const c = Math.floor(n / 100), r = n % 100, partes = [];
    if (c) partes.push(g === 'f' && c > 1 ? CENTENAS[c].replace(/os$/, 'as') : CENTENAS[c]);
    if (r) {
      let w = r < 30 ? UNIDADES[r] : DECENAS[Math.floor(r / 10)] + (r % 10 ? ` y ${UNIDADES[r % 10]}` : '');
      if (g !== 'm' && /uno$/.test(w)) w = w === 'veintiuno' ? (g === 'f' ? 'veintiuna' : 'veintiún') : w.replace(/uno$/, g === 'f' ? 'una' : 'un');
      partes.push(w);
    }
    return partes.join(' ');
  }

  function letras(n, g = 'm') {
    n = Math.floor(Math.abs(n));
    if (!n) return 'cero';
    const millones = Math.floor(n / 1e6), miles = Math.floor(n / 1000) % 1000, resto = n % 1000, partes = [];
    if (millones) partes.push(millones === 1 ? 'un millón' : `${letras(millones, 'a')} millones`);
    if (miles) partes.push(miles === 1 ? 'mil' : `${menorMil(miles, g === 'f' ? 'f' : 'a')} mil`);
    if (resto) partes.push(menorMil(resto, g));
    return partes.join(' ');
  }

  // ---------- Formatos ----------
  const r2 = n => Math.round(Number(n || 0) * 100) / 100;
  const cifra = n => r2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const centavos = n => Math.round(r2(n) * 100) % 100;
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  // L 289,997.00 -> "DOSCIENTOS OCHENTA Y NUEVE MIL NOVECIENTOS NOVENTA Y SIETE LEMPIRAS (L 289,997.00)"
  function dinero(n) {
    const entero = Math.floor(r2(n)), c = centavos(n);
    let t = letras(entero, 'a');
    if (entero >= 1e6 && entero % 1e6 === 0) t += ' de';
    t += entero === 1 ? ' lempira' : ' lempiras';
    if (c) t += ` con ${letras(c, 'a')} ${c === 1 ? 'centavo' : 'centavos'}`;
    return `${t.toUpperCase()} (L ${cifra(n)})`;
  }

  // 212.84 -> "doscientos doce punto ochenta y cuatro"; 1728.09 -> "mil setecientos veintiocho punto cero nueve"
  function medida(n, g = 'm') {
    const entero = Math.floor(r2(n)), dec = String(centavos(n)).padStart(2, '0');
    let t = letras(entero, g);
    if (dec !== '00') t += ` punto ${dec[0] === '0' ? `cero ${UNIDADES[+dec[1]]}` : letras(+dec)}`;
    return t;
  }

  const partesFecha = iso => { const [y, m, d] = String(iso).split('-').map(Number); return { y, m, d }; };
  // "veintiocho (28) del mes de febrero del año 2027"
  const fechaLetras = iso => { const { y, m, d } = partesFecha(iso); return `${letras(d)} (${d}) del mes de ${MESES[m - 1]} del año ${y}`; };
  // "a los cuatro días del mes de diciembre del año 2026" (el 1: "al primer día…")
  const firmaLetras = iso => { const { y, m, d } = partesFecha(iso); return `${d === 1 ? 'al primer día' : `a los ${letras(d)} días`} del mes de ${MESES[m - 1]} del año ${y}`; };
  const ultimoDia = (y, m) => new Date(y, m, 0).getDate();

  // DNI hondureño de 13 dígitos -> 0506-1981-00646
  const dni = s => { const d = String(s || '').replace(/\D/g, ''); return d.length === 13 ? `${d.slice(0, 4)}-${d.slice(4, 8)}-${d.slice(8)}` : String(s || '').trim(); };

  // Cuotas: monto redondeado y la última ajusta los centavos (1,491,497.50 en 12 -> 11 de 124,291.46 y una de 124,291.44)
  function cuotas(saldo, n, fija) {
    if (!(n > 0)) return null;
    const c = r2(fija > 0 ? fija : saldo / n), ultima = r2(saldo - c * (n - 1));
    return { n, cuota: c, ultima, iguales: Math.abs(ultima - c) < 0.005 };
  }

  // ---------- Personas ----------
  const mujer = p => p?.sexo === 'F';
  const flexion = (p, palabra) => { const w = String(palabra || '').trim(); return mujer(p) && /o$/.test(w) ? w.replace(/o$/, 'a') : w; };
  const senor = p => (mujer(p) ? 'la señora' : 'el señor');
  const ORD = ['PRIMERO', 'SEGUNDO', 'TERCERO', 'CUARTO', 'QUINTO', 'SEXTO', 'SÉPTIMO', 'OCTAVO'];

  // Generales: "mayor de edad, soltera, Ingeniera en Informática, hondureña"
  function generales(p) {
    return ['mayor de edad', flexion(p, p.estado_civil), p.profesion, flexion(p, p.nacionalidad || 'hondureño')]
      .map(s => String(s || '').trim()).filter(Boolean).join(', ');
  }

  // Lo que falta para poder generar el contrato (lista vacía = listo)
  function faltantes(c) {
    const f = [], V = c.vendedor || {}, C = c.comprador || {}, R = c.representante;
    if (!V.nombre) f.push('vendedor');
    else { if (!V.dni) f.push('DNI del vendedor'); if (!V.domicilio) f.push('domicilio del vendedor'); }
    if (!C.nombre) f.push('nombre del comprador');
    if (!C.dni) f.push('DNI del comprador');
    if (!C.domicilio) f.push('domicilio del comprador');
    if (R) { if (!R.nombre) f.push('nombre del representante'); if (!R.dni) f.push('DNI del representante'); if (!R.domicilio) f.push('domicilio del representante'); }
    if (!(c.area_m2 > 0) || !(c.area_vrs2 > 0)) f.push('área del terreno');
    for (const lado of ['norte', 'sur', 'este', 'oeste']) if (!String(c.colindancias?.[lado] || '').trim()) f.push(`colindancia ${lado}`);
    if (!(c.precio > 0)) f.push('precio total');
    if (c.condicion !== 'contado') {
      if (!(c.prima >= 0) || c.prima >= c.precio) f.push('prima menor que el precio');
      if (c.condicion === 'pago_final' && !c.fecha_pago_final) f.push('fecha del pago final');
      if (c.condicion === 'cuotas') {
        if (!(c.cuotas > 0)) f.push('número de cuotas');
        if (!c.inicio_cuotas) f.push('mes de la primera cuota');
        if (!c.fecha_limite) f.push('fecha límite de pago');
      }
    }
    if (!c.fecha_firma) f.push('fecha de firma');
    return f;
  }

  // ---------- El contrato ----------
  // c: { vendedor, comprador, representante|null, lotes[], area_m2, area_vrs2, ubicacion, colindancias{norte,sur,este,oeste},
  //      condicion: contado|pago_final|cuotas, precio, prima, prima_recibida, fecha_pago_final, cuotas, cuota, inicio_cuotas (aaaa-mm-dd),
  //      dia_pago (null = último día del mes), fecha_limite, mora (%), gastos: comprador|vendedor|ambos, fecha_firma }
  function contrato(c) {
    const V = c.vendedor, C = c.comprador, R = c.representante || null;
    const VEND = mujer(V) ? 'LA VENDEDORA' : 'EL VENDEDOR', COMP = mujer(C) ? 'LA COMPRADORA' : 'EL COMPRADOR';
    const t = s => ({ t: s }), b = s => ({ t: s, b: true }), bu = s => ({ t: s, b: true, u: true });
    const nombre = p => b(String(p.nombre || '').trim().toUpperCase());
    const quita = s => String(s || '').trim().replace(/[.;,\s]+$/, '');
    const saldo = r2(Number(c.precio) - Number(c.prima || 0));
    const contado = c.condicion === 'contado';
    const pct = r2(c.mora || 0);
    let n = 0;
    const clausula = () => bu(`${ORD[n++]}:`);

    // Comparecencia, PRIMERO, SEGUNDO y TERCERO
    const A = [
      t('Nosotros '), nombre(V), t(`, ${generales(V)}, del domicilio de ${quita(V.domicilio)}, con DNI ${dni(V.dni)}, quien en adelante se denominará ${VEND}, y `),
    ];
    if (R) {
      A.push(nombre(R), t(`, ${generales(R)}, con domicilio en ${quita(R.domicilio)}, con DNI ${dni(R.dni)}, actuando en representación ${mujer(C) ? 'de la señora' : 'del señor'} `),
        nombre(C), t(`, ${generales(C)}, con domicilio en ${quita(C.domicilio)}, con DNI ${dni(C.dni)}, quien en adelante se denominará ${COMP}, `));
    } else {
      A.push(nombre(C), t(`, ${generales(C)}, con domicilio en ${quita(C.domicilio)}, con DNI ${dni(C.dni)}, quien en adelante se denominará ${COMP}, `));
    }
    const varios = (c.lotes || []).length > 1;
    const col = c.colindancias || {};
    A.push(t('quienes comparecemos en el pleno uso de nuestras facultades mentales y voluntariamente, por este acto decimos: '),
      clausula(), t(` Manifiesta ${senor(V)} `), nombre(V),
      t(` que es ${mujer(V) ? 'la legítima poseedora' : 'el legítimo poseedor'} de un terreno que se encuentra ubicado en ${quita(c.ubicacion) || 'el Barrio Lomas del Puerto'}, con un área ${varios ? 'total ' : ''}de ${medida(c.area_m2)} metros cuadrados (${cifra(c.area_m2)} m²), equivalentes a ${medida(c.area_vrs2, 'f')} varas cuadradas (${cifra(c.area_vrs2)} vrs²), jurisdicción del Municipio de Puerto Cortés, Departamento de Cortés, el cual tiene las medidas y colindancias siguientes: `),
      b('AL NORTE:'), t(` ${quita(col.norte)}; `), b('AL SUR:'), t(` ${quita(col.sur)}; `),
      b('AL ESTE:'), t(` ${quita(col.este)}; `), b('AL OESTE:'), t(` ${quita(col.oeste)}. `),
      clausula(), t(` Continúa manifestando ${senor(V)} `), nombre(V),
      t(` que tiene convenida la venta y enajenación del lote de terreno descrito en la cláusula anterior con ${senor(C)} `), nombre(C),
      t(', por la cantidad de '), b(dinero(c.precio)), t(', '));

    const recibida = c.prima_recibida ? `, que ${VEND} declara haber recibido a su entera satisfacción` : '';
    if (contado) {
      A.push(t(`cantidad que ${VEND} declara haber recibido en su totalidad, a su entera satisfacción. Habiendo `), b(COMP), t(' pagado la totalidad del precio pactado, '));
    } else if (c.condicion === 'pago_final') {
      A.push(t(`la cual se pagará de la siguiente manera: a) una prima inicial de ${dinero(c.prima)}${recibida}; b) un pago final de ${dinero(saldo)}, a pagar el día ${fechaLetras(c.fecha_pago_final)}. Una vez que `),
        b(COMP), t(' haya pagado la totalidad del precio pactado, '));
    } else {
      const q = cuotas(saldo, Number(c.cuotas), Number(c.cuota));
      const { y, m } = partesFecha(c.inicio_cuotas);
      const detalle = q.iguales
        ? ` de ${dinero(q.cuota)} cada una`
        : `: ${letras(q.n - 1, 'f')} (${q.n - 1}) ${q.n - 1 === 1 ? 'cuota' : 'cuotas'} de ${dinero(q.cuota)} y una última cuota de ${dinero(q.ultima)}`;
      const dia = c.dia_pago ? `el día ${letras(c.dia_pago)} (${c.dia_pago}) de cada mes` : 'el último día de cada mes';
      A.push(t(`la cual se pagará de la siguiente manera: a) una prima inicial de ${dinero(c.prima)}${recibida}; b) el saldo de ${dinero(saldo)} en ${letras(q.n, 'f')} (${q.n}) cuotas mensuales${detalle}, pagaderas a más tardar ${dia}, iniciando en el mes de ${MESES[m - 1]} del año ${y}, debiendo quedar cancelada la totalidad del precio a más tardar el día ${fechaLetras(c.fecha_limite)}. Una vez que `),
        b(COMP), t(' haya pagado la totalidad del precio pactado, '));
    }
    const gastos = { vendedor: VEND, ambos: 'ambas partes en partes iguales' }[c.gastos] || COMP;
    A.push(b(VEND), t(' se obliga a comparecer ante el notario que acuerden las partes y otorgar la correspondiente escritura pública de compraventa y traspaso del inmueble a favor de '),
      b(COMP), t('. Los gastos, honorarios e impuestos derivados del otorgamiento e inscripción de dicha escritura serán asumidos por '), b(gastos), t('. '),
      clausula(), t(' '), b(VEND), t(` declara que es ${mujer(V) ? 'legítima propietaria' : 'legítimo propietario'} del inmueble descrito en este contrato y que tiene capacidad legal para venderlo. En consecuencia, se obliga a otorgar a favor de `),
      b(COMP), t(`, ${contado ? 'habiéndose pagado' : 'una vez pagado'} íntegramente el precio convenido, la correspondiente escritura pública de compraventa, haciendo constar en ella la tradición del inmueble y la aceptación de esta por `),
      b(COMP), t('. La transferencia comprenderá el terreno y todo cuanto legalmente le corresponda: construcciones, mejoras, anexidades, usos, servidumbres y demás derechos inherentes, conforme a la descripción y los datos registrales consignados en este contrato. '),
      b(VEND), t(' manifiesta que el inmueble se encuentra libre de gravámenes, anotaciones, embargos, litigios, arrendamientos y derechos de terceros, salvo los que se hayan indicado expresamente en este contrato. Asimismo, se obliga a entregar la documentación necesaria para el otorgamiento e inscripción de la escritura y a responder por el saneamiento legal de la venta, incluida la evicción, conforme a la ley.'));

    // Incumplimiento (solo si queda saldo), aceptación y firma
    const B = [];
    if (!contado) {
      const mora = pct > 0 ? `, y en tal caso ${COMP} incurrirá en una mora equivalente al ${medida(pct)} por ciento (${pct}%) del saldo adeudado` : '';
      B.push(clausula(), t(' '));
      if (c.condicion === 'pago_final') B.push(t(`La falta del pago final de ${dinero(saldo)} en la fecha convenida, el día ${fechaLetras(c.fecha_pago_final)}, constituirá incumplimiento del presente contrato${mora}. Asimismo, `));
      else B.push(t('La falta de pago de '), b('dos (2) cuotas, consecutivas o no'), t(`, en las fechas convenidas, o no haber cancelado la totalidad del precio a más tardar el día ${fechaLetras(c.fecha_limite)}, constituirá incumplimiento del presente contrato${mora}. Asimismo, `));
      B.push(b(VEND), t(' podrá requerir por escrito a '), b(COMP), t(` para que pague ${c.condicion === 'pago_final' ? 'el saldo pendiente' : 'lo adeudado'} dentro de un plazo de `), b('quince (15) días calendario'),
        t(' contados desde la recepción del requerimiento. Si transcurrido ese plazo no se realiza el pago, '), b(VEND),
        t(` podrá optar entre exigir el pago del saldo pendiente${pct > 0 ? ', la mora' : ''} y las demás obligaciones a cargo de `), b(COMP),
        t(', o solicitar la resolución del contrato conforme a la ley. La resolución dará lugar a la liquidación de las cantidades pagadas y de las obligaciones pendientes, según corresponda. '));
    }
    B.push(clausula(), t(' Ambas partes manifiestan que aceptan el presente '), b('DOCUMENTO PRIVADO DE PROMESA DE VENTA DE UN LOTE DE TERRENO'),
      t(', así como cada una de las cláusulas aquí estipuladas. Para cualquier controversia relacionada con la interpretación, cumplimiento o ejecución de este contrato, las partes acuerdan someterse expresamente a los juzgados y tribunales competentes de '),
      b('Puerto Cortés, departamento de Cortés'), t(', y renuncian al fuero territorial que pudiera corresponderles por razón de su domicilio, '),
      b('siempre que dicha renuncia sea permitida por la ley'), t('. '),
      clausula(), t(` Ambas partes firman para constancia en la Ciudad de Puerto Cortés ${firmaLetras(c.fecha_firma)}.`));

    const firmante = R || C;
    return {
      titulo: 'DOCUMENTO PRIVADO DE PROMESA DE VENTA DE UN LOTE DE TERRENO',
      parrafos: [A, B],
      firmas: [[String(V.nombre).trim().toUpperCase(), `DNI ${dni(V.dni)}`], [String(firmante.nombre).trim().toUpperCase(), `DNI ${dni(firmante.dni)}`]],
    };
  }

  // Texto plano (vista previa y pruebas)
  const textoPlano = k => [k.titulo, ...k.parrafos.map(p => p.map(s => s.t).join(''))].join('\n\n');

  // ---------- Word: document.xml con el formato de la plantilla (plantillas/promesa-venta.docx) ----------
  const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const FUENTE = '<w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi" w:cstheme="minorHAnsi"/>';
  const run = (s, tam) => `<w:r><w:rPr>${FUENTE}${s.b ? '<w:b/><w:bCs/>' : ''}${s.u ? '<w:u w:val="single"/>' : ''}${tam ? `<w:sz w:val="${tam}"/><w:szCs w:val="${tam}"/>` : ''}</w:rPr><w:t xml:space="preserve">${xmlEsc(s.t)}</w:t></w:r>`;
  const parrafo = (runs, { seguir = false, centro = false, sinEspacio = false, interlineado = 360, tabs = '' } = {}) =>
    `<w:p><w:pPr><w:pStyle w:val="NormalWeb"/>${seguir ? '<w:keepNext/>' : ''}${tabs}<w:spacing ${sinEspacio ? 'w:before="0" w:beforeAutospacing="0" w:after="0" w:afterAutospacing="0" ' : ''}w:line="${interlineado}" w:lineRule="auto"/><w:jc w:val="${centro ? 'center' : 'both'}"/></w:pPr>${runs}</w:p>`;

  // plantilla: el document.xml de la plantilla (se conservan su encabezado y la página: tamaño oficio y márgenes)
  function documentoXml(k, plantilla) {
    const inicio = plantilla.slice(0, plantilla.indexOf('<w:body>') + '<w:body>'.length);
    const sect = plantilla.match(/<w:sectPr[\s\S]*<\/w:sectPr>/)[0];
    const TABS = '<w:tabs><w:tab w:val="center" w:pos="2100"/><w:tab w:val="center" w:pos="6700"/></w:tabs>';
    const firma = (a, b, negrita, tam) => `<w:r><w:rPr>${FUENTE}${negrita ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${tam}"/><w:szCs w:val="${tam}"/></w:rPr><w:tab/><w:t xml:space="preserve">${xmlEsc(a)}</w:t><w:tab/><w:t xml:space="preserve">${xmlEsc(b)}</w:t></w:r>`;
    const [fv, fc] = k.firmas, LINEA = '____________________________';
    const cuerpo = [
      parrafo(run({ t: k.titulo, b: true }, 28), { centro: true }),
      parrafo('', {}),
      parrafo(k.parrafos[0].map(s => run(s)).join('')),
      // El final del texto va con las firmas: nunca quedan solas en una página
      parrafo(k.parrafos[1].map(s => run(s)).join(''), { seguir: true }),
      parrafo('', { seguir: true, sinEspacio: true }),
      parrafo('', { seguir: true, sinEspacio: true }),
      parrafo(firma(LINEA, LINEA, true, 26), { seguir: true, sinEspacio: true, tabs: TABS }),
      parrafo(firma(fv[0], fc[0], true, 22), { seguir: true, sinEspacio: true, interlineado: 240, tabs: TABS }),
      parrafo(firma(fv[1], fc[1], false, 22), { sinEspacio: true, interlineado: 240, tabs: TABS }),
    ].join('');
    return `${inicio}${cuerpo}${sect}</w:body></w:document>`;
  }

  const API = { letras, dinero, medida, fechaLetras, firmaLetras, dni, cuotas, faltantes, contrato, textoPlano, documentoXml, cifra, r2, ultimoDia, MESES };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else raiz.PromesaTexto = API;
})(typeof window !== 'undefined' ? window : globalThis);
