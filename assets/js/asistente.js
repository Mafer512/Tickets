/* =====================================================================
   Asistente de soporte por botones (formulario público)
   Flujo: menú de temas → pregunta → solución de la guía → ¿se resolvió?
          Sí → confirmar y cerrar
          No → resumen del caso → ¿hay colaborador en línea?
               Sí → chat en vivo con el resumen (alarma en el gestor)
               No → crear ticket y mostrar folio
   Con el chat en vivo desactivado (botón del gestor) no se ofrece hablar
   con un colaborador: se sigue buscando en el manual y, tras
   ASISTENTE_INTENTOS_SIN_CHAT intentos sin solución, se genera el ticket
   y se ofrecen los manuales para descargar.
   ===================================================================== */
(function () {
  'use strict';
  var S = window.SAGA, esc = S.esc, KB = window.ASISTENTE, CFG = window.SAGA_CONFIG;
  var NOMBRE_BOT = 'Asistente de Soporte';
  var CLAVE_SESION = 'saga-chat-activo';

  var ui = null;          // referencias del DOM
  var ctx = null;         // { modo, datos, imagen, ticket, alTicket, alCerrar }
  var caso = { tema: null, intentos: [], textos: [] };
  var chatVivo = true;    // interruptor general del chat en vivo
  var fallos = 0;         // intentos sin solución con el chat desactivado
  var esperaTexto = null; // resolver mientras se espera una descripción libre
  var conv = null;        // { id, token } cuando hay chat en vivo
  var ultimoId = 0, sondeo = null, tEspera = null, leyendo = false;
  var miembroUnido = false, chatCerrado = false, terminado = false;
  var notaPendiente = false; // seguimiento sin colaboradores: el texto se guarda en el folio
  var ultimoAutor = null;
  // Inactividad: cuándo respondió el colaborador por última vez sin que la persona contestara
  var tMiembro = null, avisoInactividad = false, ultIntentoCierre = 0;
  var TEXTO_CIERRE_INACT = 'Chat cerrado por inactividad';

  /* ---------- Utilidades ---------- */
  function espera(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function hora(iso) {
    return (iso ? new Date(iso) : new Date()).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: CFG.ZONA_HORARIA });
  }
  function primerNombre() { return (ctx.datos.solicitante_nombre || '').trim().split(/\s+/)[0] || ''; }
  function folioTicket() { return ctx.ticket && ctx.ticket.folio; }

  /* ---------- Búsqueda en la guía (sin IA) ---------- */
  var VACIAS = ('de la el en y a que no se los las un una por con para mi me es lo al del ya pero como cuando sin sus su o le hay muy mas ' +
    'esta este esto eso ese son fue ser tiene tengo puedo puede hace hacer cual algo todo todos sale aparece pasa porque donde quiero').split(' ');
  function normalizar(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ\s]/g, ' '); }
  var indice = null;
  function construirIndice() {
    indice = Object.keys(KB.items).map(function (id) {
      var it = KB.items[id];
      return { id: id, t: normalizar(it.t), k: normalizar(it.k), p: normalizar(it.p), s: normalizar((it.s || []).join(' ') + ' ' + (it.e || '')) };
    });
  }
  function buscar(texto) {
    if (!indice) construirIndice();
    var palabras = normalizar(texto).split(/\s+/).filter(function (w, i, a) { return w.length > 2 && VACIAS.indexOf(w) < 0 && a.indexOf(w) === i; });
    if (!palabras.length) return [];
    var res = indice.map(function (x) {
      var pts = 0;
      palabras.forEach(function (w) {
        var raiz = w.length > 5 ? w.slice(0, w.length - 2) : w;
        if (x.t.indexOf(raiz) >= 0) pts += 3;
        if (x.k.indexOf(raiz) >= 0) pts += 2;
        if (x.p.indexOf(raiz) >= 0) pts += 1;
        if (x.s.indexOf(raiz) >= 0) pts += 0.5;
      });
      return { id: x.id, pts: pts };
    }).filter(function (r) { return r.pts >= 4; }).sort(function (a, b) { return b.pts - a.pts; });
    if (!res.length) return [];
    var tope = res[0].pts;
    return res.filter(function (r) { return r.pts >= tope * 0.6; }).slice(0, 3).map(function (r) { return r.id; });
  }
  // Consulta el interruptor general; si la base aún no lo tiene, el chat sigue disponible
  async function chatDisponible() {
    try { var e = await API.estadoChatEnVivo(); chatVivo = !e || e.activo !== false; }
    catch (er) { chatVivo = true; }
    return chatVivo;
  }
  function limiteSinChat() { return CFG.ASISTENTE_INTENTOS_SIN_CHAT || 5; }
  function temaDe(id) { return KB.temas.filter(function (t) { return t.items.indexOf(id) >= 0; })[0] || null; }

  /* ---------- Interfaz ---------- */
  function construir() {
    if (ui) return;
    var cont = document.createElement('div');
    cont.innerHTML =
      '<section class="chatbot oculto" role="dialog" aria-label="' + NOMBRE_BOT + '">' +
        '<header class="cb-cab">' +
          '<span class="cb-logo">' + icono('bot', 22) + '</span>' +
          '<div class="cb-titulo"><b>' + NOMBRE_BOT + '</b><small id="cb-estado">Asistente automático</small></div>' +
          '<button type="button" class="cb-btn" data-cb="min" aria-label="Minimizar">' + icono('menos', 20) + '</button>' +
          '<button type="button" class="cb-btn" data-cb="cerrar" aria-label="Cerrar">' + icono('cerrar', 20) + '</button>' +
        '</header>' +
        '<div class="cb-cuerpo" id="cb-cuerpo" role="log" aria-live="polite">' +
          '<div class="cb-aviso">Estás conversando con un asistente automático. Te guía con la <b>' + esc(KB.fuente) + '</b>.</div>' +
        '</div>' +
        '<button type="button" class="cb-abajo oculto" aria-label="Ir al último mensaje">' + icono('abajo', 18) + '</button>' +
        '<form class="cb-pie" autocomplete="off">' +
          '<input class="cb-input" maxlength="2000" placeholder="Elige una opción de arriba" aria-label="Mensaje" disabled>' +
          '<button type="submit" class="cb-enviar" aria-label="Enviar" disabled>' + icono('enviar', 18) + '</button>' +
        '</form>' +
      '</section>' +
      '<button type="button" class="cb-burbuja oculto" aria-label="Abrir el asistente">' + icono('chat', 22) + '<span>Asistente</span><i class="cb-punto oculto"></i></button>';
    while (cont.firstChild) document.body.appendChild(cont.firstChild);
    ui = {
      panel: document.querySelector('.chatbot'), cuerpo: document.getElementById('cb-cuerpo'), estado: document.getElementById('cb-estado'),
      input: document.querySelector('.cb-input'), enviar: document.querySelector('.cb-enviar'), form: document.querySelector('.cb-pie'),
      abajo: document.querySelector('.cb-abajo'), burbuja: document.querySelector('.cb-burbuja'), punto: document.querySelector('.cb-punto')
    };
    ui.panel.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cb]');
      if (!b) return;
      if (b.dataset.cb === 'min') minimizar();
      else if (b.dataset.cb === 'cerrar') cerrar();
    });
    ui.burbuja.addEventListener('click', mostrar);
    ui.form.addEventListener('submit', enviarTexto);
    ui.cuerpo.addEventListener('scroll', function () {
      var lejos = ui.cuerpo.scrollHeight - ui.cuerpo.scrollTop - ui.cuerpo.clientHeight > 80;
      ui.abajo.classList.toggle('oculto', !lejos);
    });
    ui.abajo.addEventListener('click', bajar);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !ui.panel.classList.contains('oculto')) minimizar(); });
  }

  function mostrar() {
    ui.panel.classList.remove('oculto');
    ui.burbuja.classList.add('oculto');
    ui.punto.classList.add('oculto');
    document.documentElement.classList.add('cb-abierto');
    bajar();
  }
  function minimizar() {
    ui.panel.classList.add('oculto');
    ui.burbuja.classList.remove('oculto');
    document.documentElement.classList.remove('cb-abierto');
  }
  async function cerrar() {
    if (conv && !chatCerrado) {
      if (!confirm('¿Salir del chat? El colaborador ya no podrá responderte aquí.')) return;
      try { await API.cerrarConversacionPublica(conv.id, conv.token); } catch (e) {}
      finChat(null);
    }
    if (!terminado && !conv) { minimizar(); return; }
    ui.panel.classList.add('oculto');
    ui.burbuja.classList.add('oculto');
    document.documentElement.classList.remove('cb-abierto');
    if (ctx && ctx.alCerrar) ctx.alCerrar();
  }
  function bajar() { ui.cuerpo.scrollTop = ui.cuerpo.scrollHeight; }
  function estado(txt) { ui.estado.textContent = txt; }
  function entrada(activa, ph) {
    ui.input.disabled = !activa; ui.enviar.disabled = !activa;
    ui.input.placeholder = ph || (activa ? 'Escribe tu mensaje…' : 'Elige una opción de arriba');
    if (activa && !('ontouchstart' in window)) ui.input.focus();
  }

  /* ---------- Mensajes ---------- */
  function agregar(autor, html, opc) {
    opc = opc || {};
    var d = document.createElement('div');
    var nombre = opc.nombre || (autor === 'bot' ? NOMBRE_BOT : '');
    var agrupado = ultimoAutor === autor + '|' + nombre && !opc.meta;
    d.className = 'cb-msg ' + autor + (agrupado ? ' agrupado' : '');
    if (autor === 'sistema') d.innerHTML = '<div class="cb-sis">' + html + '</div>';
    else if (autor === 'usuario') d.innerHTML = '<div class="cb-burb">' + html + '</div><div class="cb-hora">' + hora(opc.cuando) + '</div>';
    else {
      var av = autor === 'bot' ? '<span class="cb-av">' + icono('bot', 16) + '</span>' : S.avatar(nombre);
      d.innerHTML = (agrupado ? '' : '<div class="cb-meta">' + av + '<b>' + esc(nombre) + '</b>' + (autor === 'miembro' ? '<span class="cb-rol">Equipo de soporte</span>' : '') + '<span>· ' + hora(opc.cuando) + '</span></div>') +
        '<div class="cb-burb' + (opc.clase ? ' ' + opc.clase : '') + '">' + html + '</div>';
    }
    ultimoAutor = autor === 'sistema' ? null : autor + '|' + nombre;
    ui.cuerpo.appendChild(d);
    bajar();
    if (ui.panel.classList.contains('oculto') && autor !== 'usuario') ui.punto.classList.remove('oculto');
    return d;
  }
  function escribiendo() {
    var d = document.createElement('div');
    d.className = 'cb-msg bot cb-escribiendo';
    d.innerHTML = '<div class="cb-burb" aria-label="Escribiendo"><i></i><i></i><i></i></div>';
    ui.cuerpo.appendChild(d); bajar();
    return function () { d.remove(); };
  }
  async function bot(html, ms, opc) {
    var fin = escribiendo();
    await espera(ms == null ? 650 : ms);
    fin();
    return agregar('bot', html, opc);
  }
  // Muestra opciones como botones y espera la elección
  function elegir(ops, estilo) {
    return new Promise(function (res) {
      var d = document.createElement('div');
      d.className = 'cb-opciones' + (estilo ? ' ' + estilo : '');
      d.innerHTML = ops.map(function (o, i) {
        return '<button type="button" class="cb-op' + (o.sec ? ' sec' : '') + '" data-i="' + i + '">' + (o.ic ? icono(o.ic, 16) : '') + '<span>' + esc(o.t) + '</span></button>';
      }).join('');
      ui.cuerpo.appendChild(d); bajar();
      d.addEventListener('click', function (e) {
        var b = e.target.closest('.cb-op');
        if (!b) return;
        var o = ops[+b.dataset.i];
        d.remove();
        if (o.eco !== false) agregar('usuario', esc(o.t));
        res(o.v);
      });
    });
  }

  /* ---------- Contenido ---------- */
  function htmlSolucion(id, it) {
    var esProblema = id.indexOf('P-') === 0;
    return '<div class="cb-sol">' +
      '<div class="cb-sol-t">' + (esProblema ? '<span class="cb-cod">' + id + '</span>' : '') + esc(it.t) + '</div>' +
      (it.p ? '<p>' + (esProblema ? '<b>Por qué pasa:</b> ' : '') + S.marcado(it.p) + '</p>' : '') +
      '<p class="cb-sub">' + (esProblema ? 'Qué hacer:' : 'Paso a paso:') + '</p>' +
      '<ol>' + it.s.map(function (p) { return '<li>' + S.marcado(p) + '</li>'; }).join('') + '</ol>' +
      (it.e ? '<p class="cb-tip"><b>' + (esProblema ? 'Para evitarlo:' : 'Importante:') + '</b> ' + S.marcado(it.e) + '</p>' : '') +
      '<small>Fuente: ' + esc(KB.fuente) + (esProblema ? ', ' + id : '') + '</small>' +
    '</div>';
  }
  function intentosTexto() {
    return caso.intentos.length ? caso.intentos.map(function (id) { return (id.indexOf('P-') === 0 ? id + ' ' : '') + KB.items[id].t; }).join('; ') : 'Ninguna solución de la guía aplicaba a su caso';
  }
  function resumenFilas() {
    var d = ctx.datos;
    if (ctx.modo === 'seguimiento') {
      var sg = ctx.seguimiento || {};
      return [
        ['Nombre', d.solicitante_nombre], ['Área', d.solicitante_area || '—'], ['Plataforma', d.plataforma],
        ['Tipo', 'Seguimiento del folio ' + folioTicket()],
        ['Estado del folio', (S.ESTADOS[sg.estado] || {}).nombre || sg.estado || '—'],
        ['Motivo', sg.motivo === 'validar' ? 'La solución no le funcionó o quiere comentarla' : 'Comentario o sugerencia sobre el avance'],
        ['Asunto', d.asunto], ['Mensaje original', d.mensaje]
      ];
    }
    return [
      ['Nombre', d.solicitante_nombre], ['Área', d.solicitante_area || '—'], ['Plataforma', d.plataforma],
      ['Tipo', ctx.modo === 'incidencia' ? 'Reportar problema' + (folioTicket() ? ' · folio ' + folioTicket() : '') : 'Necesito ayuda'],
      ['Asunto', d.asunto], ['Mensaje', d.mensaje],
      ['Tema elegido', caso.tema ? caso.tema.titulo : '—']
    ].concat(caso.textos.length ? [['Lo describió así', caso.textos.join(' / ')]] : []).concat([
      ['Probó con el asistente', intentosTexto()],
      ['Resultado', chatVivo ? 'Sin resolver; requiere atención del equipo' : 'Sin resolver con el manual (chat en vivo desactivado); el equipo debe contactarlo']
    ]);
  }
  function resumenTexto() { return resumenFilas().map(function (f) { return f[0] + ': ' + f[1]; }).join('\n'); }
  function htmlResumen() {
    return '<div class="cb-resumen"><div class="cb-sol-t">' + icono('documento', 16) + 'Resumen del caso</div><dl>' +
      resumenFilas().map(function (f) { return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join('') + '</dl></div>';
  }

  /* ---------- Flujo del asistente ---------- */
  async function inicio() {
    var n = primerNombre();
    await chatDisponible();
    if (ctx.modo === 'seguimiento') return inicioSeguimiento();
    if (ctx.modo === 'incidencia') {
      await bot('Hola' + (n ? ', <b>' + esc(n) + '</b>' : '') + '. Tu reporte quedó registrado con el folio <b class="mono">' + esc(folioTicket()) + '</b> y el equipo ya puede verlo.', 500);
      if (!chatVivo) await bot('En este momento el chat con el equipo no está disponible, pero <b>el equipo de soporte te contactará a la brevedad</b> por tu folio.');
      await bot('Mientras lo atienden, puedo ayudarte a resolverlo ahora mismo con la guía de usuario. ¿Lo intentamos?');
      var v = await elegir([{ t: 'Sí, intentemos', v: 'si', ic: 'exito' }, { t: 'No, gracias', v: 'no', sec: true }]);
      if (v === 'no') return despedida('De acuerdo. Tu folio <b class="mono">' + esc(folioTicket()) + '</b> sigue activo y <b>se resolverá a la brevedad</b>. Puedes ver su avance con el botón <b>Consultar folio</b>.');
    } else {
      await bot('Hola' + (n ? ', <b>' + esc(n) + '</b>' : '') + '. Soy el asistente de soporte. Te ayudo paso a paso con la guía de usuario de Conciliación de Manifiestos.', 500);
      if (!chatVivo) await bot('En este momento el chat con el equipo no está disponible. Buscaremos la solución en el manual y, si no la encontramos, generaré un ticket para que <b>el equipo de soporte te contacte a la brevedad</b>.');
    }
    return sugerencias();
  }

  async function sugerencias() {
    var sug = buscar(ctx.datos.asunto + ' ' + ctx.datos.mensaje);
    if (!sug.length) return menu();
    await bot('Por lo que escribiste, quizá sea alguno de estos casos:');
    var v = await elegir(sug.map(function (id) { return { t: KB.items[id].t, v: id, ic: 'derecha' }; })
      .concat([{ t: 'Ver todos los temas', v: '__menu', sec: true, ic: 'menu' }]));
    if (v === '__menu') return menu();
    return solucion(v, temaDe(v));
  }

  async function menu(texto) {
    await bot(texto || '¿En qué te ayudo? Elige el tema que más se parece a tu caso:');
    var v = await elegir(KB.temas.map(function (t) { return { t: t.titulo, v: t.id, ic: t.icono, sec: t.id === 'otro' }; }), 'rejilla');
    var tema = KB.temas.filter(function (t) { return t.id === v; })[0];
    caso.tema = tema;
    if (!tema.items.length) {
      await bot(chatVivo ? 'Entendido. Ese caso no viene en la guía, así que lo paso al equipo.' : 'Entendido. Ese tema no viene en la lista de la guía.');
      return sinSolucion();
    }
    return problema(tema);
  }

  async function problema(tema) {
    await bot('<b>' + esc(tema.titulo) + '</b>. ¿Qué pasa exactamente?');
    var v = await elegir(tema.items.map(function (id) { return { t: KB.items[id].t, v: id }; })
      .concat([{ t: 'Mi caso no está en la lista', v: '__no', sec: true, ic: 'ayuda' }, { t: 'Volver a los temas', v: '__menu', sec: true, ic: 'regresar' }]));
    if (v === '__menu') return menu('Claro. ¿Qué tema revisamos?');
    if (v === '__no') { await bot(chatVivo ? 'Entendido. Como no hay una solución automática para tu caso, lo paso al equipo.' : 'Entendido. Busquemos de otra forma.'); return sinSolucion(); }
    return solucion(v, tema);
  }

  async function solucion(id, tema) {
    var it = KB.items[id];
    caso.tema = tema || caso.tema;
    if (caso.intentos.indexOf(id) < 0) caso.intentos.push(id);
    await bot('Esto dice la guía:', 500);
    await bot(htmlSolucion(id, it), 900, { clase: 'ancha' });
    await bot(esc(it.q || '¿Se resolvió el problema?'), 700);
    var v = await elegir([
      { t: 'Sí, ya quedó', v: 'si', ic: 'exito' },
      { t: 'No, sigue igual', v: 'no', ic: 'cerrar' },
      { t: 'Ver otro tema', v: 'otro', sec: true, ic: 'menu' }
    ]);
    if (v === 'si') return resuelto();
    if (v === 'otro') return menu('Claro. ¿Qué otro tema revisamos?');
    await bot('Lamento que siga igual.', 400);
    return sinSolucion();
  }

  async function resuelto() {
    if (ctx.modo === 'incidencia' && ctx.ticket) {
      try {
        await API.notaTicketPublico(ctx.ticket.folio, ctx.ticket.token, 'El solicitante indicó que el asistente resolvió el problema con: ' + intentosTexto() + '.', true);
        await bot('¡Excelente! Marqué tu folio <b class="mono">' + esc(ctx.ticket.folio) + '</b> como resuelto. Si vuelve a pasar, envía un nuevo reporte.');
      } catch (e) {
        await bot('¡Excelente! Me da gusto que quedara resuelto.');
      }
    } else {
      await bot('¡Excelente! Me da gusto que quedara resuelto.');
    }
    var v = await elegir([{ t: 'Tengo otra duda', v: 'otra', ic: 'ayuda' }, { t: 'Terminar', v: 'fin', sec: true }]);
    if (v === 'otra') return menu('Claro. ¿Qué tema revisamos?');
    return despedida();
  }

  async function sinSolucion() {
    if (!(await chatDisponible())) return sinChat();
    await bot('Preparo un resumen de tu caso para que el equipo no tenga que preguntarte lo mismo:', 600);
    await bot(htmlResumen(), 700, { clase: 'ancha' });
    estado('Buscando un colaborador…');
    var fin = escribiendo();
    var hay = await Promise.all([API.hayColaboradores().catch(function () { return false; }), espera(1200)]).then(function (r) { return r[0]; });
    fin();
    estado('Asistente automático');

    if (hay) {
      await bot('Hay colaboradores del equipo de soporte en línea. ¿Cómo prefieres seguir?', 300);
      var ops = [{ t: 'Hablar con un colaborador', v: 'chat', ic: 'comunicacion' }];
      if (ctx.modo === 'consulta') ops.push({ t: 'Crear ticket', v: 'ticket', ic: 'documento', sec: true });
      else ops.push({ t: 'Esperar el seguimiento de mi folio', v: 'esperar', sec: true });
      ops.push({ t: 'Volver a los temas', v: 'menu', sec: true, ic: 'regresar' });
      var v = await elegir(ops);
      if (v === 'chat') return iniciarChat();
      if (v === 'ticket') return crearTicket();
      if (v === 'menu') return menu('Claro. ¿Qué tema revisamos?');
      return notaYDespedida();
    }

    if (ctx.modo === 'incidencia') return notaYDespedida(true);
    await bot('En este momento no hay colaboradores en línea. Puedo crear un ticket con tu resumen para que te atiendan a la brevedad.', 300);
    var w = await elegir([{ t: 'Crear ticket', v: 'ticket', ic: 'documento' }, { t: 'Volver a los temas', v: 'menu', sec: true, ic: 'regresar' }]);
    if (w === 'menu') return menu('Claro. ¿Qué tema revisamos?');
    return crearTicket();
  }

  /* ---------- Chat en vivo desactivado: seguir con el manual ---------- */
  async function sinChat() {
    fallos++;
    var lim = limiteSinChat();
    if (fallos >= lim) {
      await bot('Llevamos ' + lim + ' intentos sin encontrar la solución en el manual, así que lo paso al equipo de soporte.');
      return cierreSinChat();
    }
    await bot('Sigamos buscando en el manual <span class="cb-cuenta">' + fallos + ' de ' + lim + ' intentos</span>. ¿Cómo prefieres buscar?');
    var v = await elegir([
      { t: 'Describirlo con mis palabras', v: 'texto', ic: 'editar' },
      { t: 'Ver todos los temas', v: 'menu', ic: 'menu', sec: true },
      { t: 'Prefiero que me contacten', v: 'contacto', ic: 'documento', sec: true }
    ]);
    if (v === 'menu') return menu('Claro. ¿Qué tema revisamos?');
    if (v === 'contacto') return cierreSinChat();
    return describir();
  }
  async function describir() {
    await bot('Escribe en pocas palabras qué pasa. Por ejemplo: «no me deja guardar el vuelo» o «no aparece el código de demora».');
    var txt = await pedirTexto('Describe qué pasa…');
    caso.textos.push(txt);
    var sug = buscar(txt);
    if (!sug.length) { await bot('No encontré nada en el manual con esas palabras.'); return sinChat(); }
    await bot('Esto encontré en el manual:');
    var v = await elegir(sug.map(function (id) { return { t: KB.items[id].t, v: id, ic: 'derecha' }; })
      .concat([{ t: 'Ninguno es mi caso', v: '__no', sec: true, ic: 'ayuda' }]));
    if (v === '__no') return sinChat();
    return solucion(v, temaDe(v));
  }
  function pedirTexto(ph) {
    return new Promise(function (res) { esperaTexto = res; entrada(true, ph); estado('Esperando tu descripción'); });
  }
  async function cierreSinChat() {
    await bot('Preparo un resumen de tu caso para que el equipo no tenga que preguntarte lo mismo:', 600);
    await bot(htmlResumen(), 700, { clase: 'ancha' });
    if (ctx.modo === 'incidencia' && ctx.ticket) {
      try { await API.notaTicketPublico(ctx.ticket.folio, ctx.ticket.token, 'Resumen del asistente (chat en vivo desactivado):\n' + resumenTexto(), false); } catch (e) {}
      await bot('Agregué el resumen a tu folio <b class="mono">' + esc(folioTicket()) + '</b>. <b>El equipo de soporte te contactará a la brevedad.</b>');
      await manuales();
      return despedida();
    }
    return crearTicket({ sinChat: true });
  }
  async function manuales() {
    var ms = CFG.MANUALES || [];
    if (!ms.length) return;
    await bot('Mientras tanto, puedes descargar el manual completo para consultarlo:', 400);
    await bot('<div class="cb-manuales">' + ms.map(function (m) {
      return '<a class="cb-descarga" href="' + esc(m.archivo) + '" download target="_blank" rel="noopener">' + icono('descargar', 18) +
        '<span><b>' + esc(m.nombre) + '</b><small>PDF' + (m.tam ? ' · ' + esc(m.tam) : '') + '</small></span></a>';
    }).join('') + '</div>', 500, { clase: 'ancha' });
  }

  // Seguimiento de un folio (desde «Consultar folio»): chat con el equipo o comentario en el folio
  async function inicioSeguimiento() {
    var n = primerNombre(), sg = ctx.seguimiento || {};
    await bot('Hola' + (n ? ', <b>' + esc(n) + '</b>' : '') + '. Vamos a dar seguimiento a tu folio <b class="mono">' + esc(folioTicket()) + '</b>' +
      (S.ESTADOS[sg.estado] ? ' (' + S.ESTADOS[sg.estado].nombre.toLowerCase() + ')' : '') + '.', 500);
    if (!chatVivo) return pedirNota('En este momento el chat con el equipo no está disponible.');
    estado('Buscando un colaborador…');
    var fin = escribiendo();
    var hay = await Promise.all([API.hayColaboradores().catch(function () { return false; }), espera(1000)]).then(function (r) { return r[0]; });
    fin();
    estado('Asistente automático');
    if (hay) {
      await bot('Te comunico con un colaborador del equipo de soporte. Le envío el resumen de tu folio para que no tengas que repetirlo.', 300);
      return iniciarChat();
    }
    return pedirNota('En este momento no hay colaboradores en línea.');
  }
  async function pedirNota(previo) {
    await bot((previo ? previo + ' ' : '') + 'Escribe tu ' + ((ctx.seguimiento || {}).motivo === 'validar' ? 'comentario' : 'comentario o sugerencia') +
      ' y lo agrego a tu folio <b class="mono">' + esc(folioTicket()) + '</b> para que el equipo lo vea en cuanto lo retome.', 300);
    notaPendiente = true;
    entrada(true, 'Escribe tu comentario…');
    estado('Esperando tu comentario');
  }
  async function guardarNota(txt) {
    notaPendiente = false;
    entrada(false);
    agregar('usuario', esc(txt));
    var fin = escribiendo();
    try {
      await API.notaTicketPublico(ctx.ticket.folio, ctx.ticket.token, 'Comentario del solicitante (seguimiento):\n' + txt, false);
      fin();
      return despedida('Listo. Agregué tu comentario al folio <b class="mono">' + esc(folioTicket()) + '</b>. El equipo lo revisará y <b>se resolverá a la brevedad</b>.');
    } catch (e) {
      fin();
      await bot('No pude guardar tu comentario: ' + esc(e.message) + ' Intenta de nuevo.');
      notaPendiente = true;
      entrada(true, 'Escribe tu comentario…');
    }
  }

  // Incidencia sin chat: el resumen se agrega al folio que ya existe
  async function notaYDespedida(sinColaboradores) {
    try { await API.notaTicketPublico(ctx.ticket.folio, ctx.ticket.token, 'Resumen del asistente:\n' + resumenTexto(), false); } catch (e) {}
    return despedida((sinColaboradores ? 'En este momento no hay colaboradores en línea. ' : '') +
      'Agregué el resumen a tu folio <b class="mono">' + esc(folioTicket()) + '</b>. El equipo lo atenderá y <b>se resolverá a la brevedad</b>.');
  }

  // opc.sinChat: el chat en vivo está desactivado (avisa del contacto y ofrece los manuales)
  async function crearTicket(opc) {
    opc = opc || {};
    var fin = escribiendo();
    try {
      var d = Object.assign({}, ctx.datos, { tipo: 'consulta' });
      d.mensaje = (d.mensaje + '\n\n— Resumen del asistente —\n' + resumenTexto()).slice(0, 2000);
      var r = await API.crearTicketPublico(d, ctx.imagen);
      ctx.ticket = r;
      if (conv) await API.vincularTicketConversacion(conv.id, conv.token, r.folio, r.token).catch(function () {});
      fin();
      await bot('Listo. Tu ticket quedó registrado con el folio:', 300);
      var m = await bot('<div class="cb-folio"><span class="mono">' + esc(r.folio) + '</span><button type="button" class="cb-copiar">' + icono('copiar', 14) + 'Copiar</button></div>', 300);
      m.querySelector('.cb-copiar').addEventListener('click', function () {
        navigator.clipboard.writeText(r.folio).then(function () { S.aviso('Folio copiado', r.folio); });
      });
      if (ctx.alTicket) ctx.alTicket(r);
      if (opc.sinChat) {
        await bot('Guárdalo para consultar su avance. <b>El equipo de soporte te contactará a la brevedad.</b>');
        await manuales();
        return despedida();
      }
      if (conv && !chatCerrado) {
        await bot('Guárdalo para consultar su avance. Puedes seguir en este chat mientras se une un colaborador.');
        return;
      }
      return despedida('Guárdalo para consultar su avance. <b>Se resolverá a la brevedad.</b>');
    } catch (e) {
      fin();
      await bot('No pude crear el ticket: ' + esc(e.message));
      var v = await elegir([{ t: 'Reintentar', v: 'otra', ic: 'actualizar' }, { t: 'Terminar', v: 'fin', sec: true }]);
      if (v === 'otra') return crearTicket(opc);
      return despedida();
    }
  }

  async function despedida(texto) {
    if (texto) await bot(texto);
    await bot('Gracias por usar el asistente. ¡Que tengas buen turno!', 500);
    terminado = true;
    entrada(false, 'Conversación terminada');
    estado('Conversación terminada');
    var v = await elegir([{ t: 'Cerrar ventana', v: 'cerrar', ic: 'cerrar', eco: false }]);
    if (v === 'cerrar') cerrar();
  }

  /* ---------- Chat en vivo ---------- */
  async function iniciarChat() {
    var fin = escribiendo();
    try {
      var seg = ctx.modo === 'seguimiento';
      conv = await API.iniciarConversacion({
        tipo: seg ? ctx.datos.tipo : ctx.modo, nombre: ctx.datos.solicitante_nombre, area: ctx.datos.solicitante_area, plataforma: ctx.datos.plataforma,
        asunto: (seg ? 'Seguimiento ' + folioTicket() + ' · ' + ctx.datos.asunto : ctx.datos.asunto).slice(0, 120), resumen: resumenTexto(),
        mensaje_inicial: seg ? null : ctx.datos.mensaje,
        folio: ctx.ticket ? ctx.ticket.folio : null, token_ticket: ctx.ticket ? ctx.ticket.token : null
      });
    } catch (e) {
      fin();
      await bot('No pude conectar con el equipo: ' + esc(e.message));
      if (ctx.modo === 'seguimiento') return pedirNota();
      if (ctx.modo === 'consulta') return crearTicket();
      return notaYDespedida();
    }
    fin();
    guardarSesion();
    agregar('sistema', icono('avisos', 14) + 'Avisé al equipo de soporte');
    if (ctx.modo === 'seguimiento') await bot('Un colaborador se unirá a este chat en breve. Mientras tanto, escribe aquí tu comentario o sugerencia sobre el folio <b class="mono">' + esc(folioTicket()) + '</b>.');
    else await bot('Un colaborador se unirá a este chat en breve. <b>Se resolverá a la brevedad.</b> Ya le envié tu resumen; si quieres, escribe aquí más detalles.');
    entrada(true);
    estado('Esperando a un colaborador…');
    tEspera = setTimeout(sinRespuesta, 120000);
    sondear();
  }

  function sondear() { clearInterval(sondeo); sondeo = setInterval(leer, 2500); leer(); }

  async function leer() {
    if (leyendo || !conv) return;
    leyendo = true;
    try {
      var r = await API.leerConversacion(conv.id, conv.token, ultimoId);
      if (r.atiende && !miembroUnido) {
        miembroUnido = true; clearTimeout(tEspera);
        estado('Conversando con ' + r.atiende);
        agregar('sistema', icono('perfil', 14) + esc(r.atiende) + ' se unió al chat');
      }
      var porInactividad = false;
      (r.mensajes || []).forEach(function (m) {
        ultimoId = Math.max(ultimoId, m.id);
        if (m.autor === 'usuario') { tMiembro = null; avisoInactividad = false; agregar('usuario', esc(m.texto), { cuando: m.creado_en }); }
        else if (m.autor === 'miembro') {
          // La cuenta empieza con la primera respuesta sin contestar; otra respuesta no la reinicia
          if (!tMiembro) { tMiembro = Math.min(Date.now(), Date.parse(m.creado_en) || Date.now()); avisoInactividad = false; }
          agregar('miembro', esc(m.texto), { nombre: m.nombre || 'Colaborador', cuando: m.creado_en });
        }
        else if (m.texto.indexOf(TEXTO_CIERRE_INACT) === 0) porInactividad = true;
        else if (m.texto !== 'La persona salió del chat.' && m.texto !== 'El colaborador cerró la conversación.') agregar('sistema', esc(m.texto));
      });
      if (r.folio && ctx && !ctx.ticket) ctx.ticket = { folio: r.folio };
      if (r.estado === 'cerrada' && !chatCerrado) {
        if (porInactividad) finChat('El chat se cerró por inactividad: no recibimos tu respuesta en ' + minutosInactividad() + ' minutos. ' +
          (folioTicket() ? 'Tu folio <b class="mono">' + esc(folioTicket()) + '</b> sigue activo.' : 'Si aún necesitas ayuda, envía un nuevo reporte.'), true);
        else finChat('El colaborador cerró la conversación. ¡Gracias por escribirnos!');
      }
      if (!chatCerrado) revisarInactividad();
    } catch (e) {
      if (/no encontrada/i.test(e.message)) finChat('La conversación ya no está disponible.');
    } finally { leyendo = false; }
  }

  function minutosInactividad() { return CFG.CHAT_INACTIVIDAD_MIN || 5; }
  // Solo cuenta cuando el colaborador ya respondió y la persona no ha contestado: esperar al equipo no tiene límite
  function revisarInactividad() {
    if (!tMiembro) return;
    var lim = minutosInactividad() * 60000, t = Date.now() - tMiembro;
    if (t >= lim * 0.8 && !avisoInactividad) {
      avisoInactividad = true;
      var resta = Math.max(1, Math.ceil((lim - t) / 60000));
      agregar('sistema', icono('reloj', 14) + '¿Sigues ahí? Si no respondes en ' + resta + (resta === 1 ? ' minuto' : ' minutos') + ', el chat se cerrará por inactividad.');
    }
    if (t >= lim && Date.now() - ultIntentoCierre > 20000) {
      ultIntentoCierre = Date.now();
      API.cerrarChatsInactivos().catch(function () {}).then(function () { setTimeout(leer, 300); });
    }
  }

  async function enviarTexto(e) {
    e.preventDefault();
    var txt = ui.input.value.trim();
    if (txt && esperaTexto) {
      var r = esperaTexto; esperaTexto = null;
      ui.input.value = ''; entrada(false); estado('Asistente automático');
      agregar('usuario', esc(txt));
      return r(txt.slice(0, 500));
    }
    if (txt && notaPendiente && !conv) { ui.input.value = ''; return guardarNota(txt.slice(0, 1900)); }
    if (!txt || !conv || chatCerrado) return;
    ui.input.disabled = true; ui.enviar.disabled = true;
    try {
      await API.enviarMensajePublico(conv.id, conv.token, txt);
      ui.input.value = '';
      await leer();
    } catch (ex) { S.aviso('No se envió el mensaje', ex.message, 'critico'); }
    if (!chatCerrado) entrada(true);
  }

  async function sinRespuesta() {
    if (miembroUnido || chatCerrado) return;
    if (ctx.modo === 'consulta' && !ctx.ticket) {
      await bot('Seguimos avisando al equipo. Si prefieres no esperar, creo un ticket con tu resumen y te atenderán a la brevedad.');
      var v = await elegir([{ t: 'Crear ticket', v: 'ticket', ic: 'documento' }, { t: 'Seguir esperando', v: 'esperar', sec: true }]);
      if (v === 'ticket' && !chatCerrado) return crearTicket();
      if (v === 'esperar') await bot('Perfecto, sigo aquí contigo.', 300);
    } else if (ctx.modo === 'seguimiento') {
      await bot('Seguimos avisando al equipo. Si no puedes esperar, lo que escribas aquí queda guardado y lo verán junto con tu folio <b class="mono">' + esc(folioTicket()) + '</b>.');
    } else {
      await bot('Seguimos avisando al equipo. Tu folio <b class="mono">' + esc(folioTicket() || '') + '</b> sigue activo y <b>se resolverá a la brevedad</b>.');
    }
  }

  function finChat(texto, esHtml) {
    chatCerrado = true; terminado = true;
    clearInterval(sondeo); clearTimeout(tEspera);
    try { sessionStorage.removeItem(CLAVE_SESION); } catch (e) {}
    entrada(false, 'Conversación terminada');
    estado('Conversación terminada');
    if (texto) {
      agregar('sistema', esHtml ? texto : esc(texto));
      elegir([{ t: 'Cerrar ventana', v: 'cerrar', ic: 'cerrar', eco: false }]).then(cerrar);
    }
  }

  function guardarSesion() {
    try { sessionStorage.setItem(CLAVE_SESION, JSON.stringify({ conv: conv, modo: ctx.modo, datos: ctx.datos, ticket: ctx.ticket })); } catch (e) {}
  }

  /* ---------- API pública ---------- */
  function reiniciar() {
    clearInterval(sondeo); clearTimeout(tEspera);
    caso = { tema: null, intentos: [], textos: [] }; chatVivo = true; fallos = 0; esperaTexto = null; conv = null; ultimoId = 0; tMiembro = null; avisoInactividad = false; ultIntentoCierre = 0; miembroUnido = false; chatCerrado = false; terminado = false; ultimoAutor = null; notaPendiente = false;
    if (ui) $$('.cb-msg, .cb-opciones', ui.cuerpo).forEach(function (n) { n.remove(); });
  }
  function $$(sel, c) { return Array.prototype.slice.call(c.querySelectorAll(sel)); }

  window.Asistente = {
    // opc: { modo: 'consulta'|'incidencia'|'seguimiento', datos, imagen, ticket, seguimiento: { estado, motivo }, alTicket(r), alCerrar() }
    abrir: function (opc) {
      construir(); reiniciar();
      ctx = opc;
      estado('Asistente automático'); entrada(false);
      mostrar();
      inicio().catch(function (e) { console.error(e); agregar('sistema', 'Ocurrió un error en el asistente: ' + esc(e.message)); });
    },
    mostrar: function () { if (ui) mostrar(); },
    activo: function () { return !!ui && !terminado; },
    // Hay un chat en vivo abierto con el equipo
    enChat: function () { return !!conv && !chatCerrado; },
    // Recupera un chat en vivo si se recargó la página
    reanudar: function () {
      var g; try { g = JSON.parse(sessionStorage.getItem(CLAVE_SESION) || 'null'); } catch (e) { g = null; }
      if (!g || !g.conv) return false;
      construir(); reiniciar();
      ctx = { modo: g.modo, datos: g.datos, ticket: g.ticket, imagen: null };
      conv = g.conv;
      agregar('sistema', 'Retomamos tu conversación con el equipo de soporte');
      entrada(true); estado('Esperando a un colaborador…');
      mostrar(); sondear();
      return true;
    }
  };
})();
