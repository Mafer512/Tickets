/* =====================================================================
   Gestor de Tickets S.A.G.A. — aplicación interna (requiere sesión)
   ===================================================================== */
(function () {
  'use strict';
  var S = window.SAGA, G = window.GRAF, $ = S.$, $$ = S.$$, esc = S.esc, CFG = window.SAGA_CONFIG;

  var st = {
    yo: null,
    perfiles: [], porId: {},
    tickets: [],
    filtros: { tipo: 'todos', estado: 'abiertos', prioridad: '', asignado: '', q: '', orden: 'recientes' },
    lista: { orden: 'creado_en', dir: -1, limite: 100 },
    limiteTablero: 48,
    rango: '30',
    rutaBase: '#/tablero',
    actualizado: null,
    renderPendiente: false,
    convs: [], pubs: [], errAtencion: '',
    com: { tipo: 'todos', estado: '', q: '', orden: 'actividad' },
    convsVistas: null, vistasPub: {},
    chatVivo: { activo: true }, chatVivoErr: ''
  };
  var ESPERANDO = function (c) { return c.estado === 'esperando'; };
  // Tipos que se muestran como ticket: incidencias y consultas, más cualquier otro que aún exista en datos antiguos
  var tiposTk = function (orden) { return orden.filter(function (k) { return S.TIPOS_TICKET.indexOf(k) >= 0 || st.tickets.some(function (t) { return t.tipo === k; }); }); };
  var ABIERTO = function (t) { return S.ESTADOS[t.estado] && S.ESTADOS[t.estado].abierto; };
  var esCoord = function () { return st.yo && st.yo.rol === 'coordinador'; };
  var nombreDe = function (id) { return id && st.porId[id] ? st.porId[id].nombre : ''; };
  // Nombre para listas; si está repetido se agrega el usuario para distinguirlos
  var nombreLista = function (p) {
    var repetido = st.perfiles.some(function (x) { return x.id !== p.id && x.nombre === p.nombre; });
    return p.nombre + (repetido && p.usuario ? ' · ' + p.usuario : '');
  };
  var miembrosActivos = function () { return st.perfiles.filter(function (p) { return p.activo; }); };

  /* =================================================================
     Arranque
     ================================================================= */
  async function iniciar() {
    $('#cargando-ini').innerHTML = icono('actualizar', 20, 'spin') + 'Cargando…';
    st.yo = await API.sesion();
    if (!st.yo) { location.replace('index.html'); return; }
    try { await cargarDatos(); }
    catch (e) { $('#vista').innerHTML = '<div class="alerta critico">' + icono('critico', 20) + '<div><b>No se pudieron cargar los tickets</b><p>' + esc(e.message) + '</p></div></div>'; return; }

    if (API.modo === 'demo') {
      $('#banner').innerHTML = '<div class="banner-demo">' + icono('info', 16) + 'Modo demostración: los datos viven solo en este navegador. Configura Supabase en <span class="mono">assets/js/config.js</span> para usarlo en producción.</div>';
    }
    $('#ic-buscar').outerHTML = icono('buscar', 18);
    $('#btn-nuevo').innerHTML = icono('nuevo', 18) + '<span>Nuevo ticket</span>';
    $('#btn-menu').innerHTML = icono('menu', 20);
    pintarMenuUsuario();
    eventosGlobales();
    Alarma.preparar();
    document.addEventListener('visibilitychange', revisarChatsEnEspera);
    API.suscribir(alCambiarDatos);
    API.anunciarDisponible();
    // Respaldo del tiempo real: revisa cada 15 s si cambió la lista de chats
    setInterval(async function () {
      if (st.errAtencion) return;
      await API.cerrarChatsInactivos().catch(function () {});
      var cs = await API.conversaciones().catch(function () { return null; });
      if (!cs) return;
      var firma = function (l) { return l.map(function (c) { return c.id + c.estado + c.actualizado_en; }).join('|'); };
      if (firma(cs) !== firma(st.convs)) alCambiarDatos({ tabla: 'conversaciones' });
      var cv = await API.estadoChatEnVivo().catch(function () { return null; });
      if (cv && cv.activo !== st.chatVivo.activo) { st.chatVivo = cv; pintarChatVivo(); }
    }, 15000);
    window.addEventListener('hashchange', enrutar);
    enrutar();
    revisarChatsEnEspera();
  }

  async function cargarDatos() {
    var r = await Promise.all([
      API.perfiles(), API.tickets(),
      API.conversaciones().catch(function (e) { st.errAtencion = e.message; return null; }),
      API.publicaciones().catch(function (e) { st.errAtencion = e.message; return null; }),
      API.estadoChatEnVivo().catch(function (e) { return { error: e.message }; })
    ]);
    if (r[4] && r[4].error) st.chatVivoErr = r[4].error; else if (r[4]) { st.chatVivoErr = ''; st.chatVivo = r[4]; }
    st.perfiles = r[0]; st.tickets = r[1];
    if (r[2] && r[3]) st.errAtencion = '';
    if (r[2]) st.convs = r[2];
    if (r[3]) st.pubs = r[3];
    st.porId = {}; st.perfiles.forEach(function (p) { st.porId[p.id] = p; });
    var yo = st.porId[st.yo.id]; if (yo) st.yo = yo;
    st.actualizado = new Date();
    pintarMenu();
    pintarChatVivo();
  }

  var tCambio, tablasCambiadas = {};
  function alCambiarDatos(p) {
    if (p && p.tabla) tablasCambiadas[p.tabla] = true;
    clearTimeout(tCambio);
    tCambio = setTimeout(async function () {
      var tablas = tablasCambiadas; tablasCambiadas = {};
      var antes = {}; st.tickets.forEach(function (t) { antes[t.id] = true; });
      await cargarDatos().catch(function () {});
      var nuevos = st.tickets.filter(function (t) { return !antes[t.id]; });
      if (nuevos.length && (esCoord() || nuevos.some(function (t) { return t.asignado_a === st.yo.id; }))) {
        S.aviso(nuevos.length === 1 ? 'Nuevo ticket recibido' : nuevos.length + ' tickets nuevos', nuevos[0].folio + ' · ' + nuevos[0].asunto, 'info');
      }
      revisarChatsEnEspera();
      var v = $('#vista');
      // Las vistas de atención se actualizan en sitio para no perder lo que se está escribiendo
      if (v._refrescar) { v._refrescar(tablas); return; }
      var activo = document.activeElement;
      if (activo && v.contains(activo) && /INPUT|TEXTAREA|SELECT/.test(activo.tagName)) { st.renderPendiente = true; return; }
      pintarVistaBase(true);
    }, 300);
  }

  /* =================================================================
     Interruptor general del chat en vivo (barra superior)
     Apagado: el asistente público no ofrece hablar con un colaborador;
     busca en el manual y, si no hay solución, genera el ticket.
     ================================================================= */
  function pintarChatVivo() {
    var b = $('#btn-chat-vivo'); if (!b || !st.yo) return;
    var e = st.chatVivo || {}, on = e.activo !== false, puede = esCoord() && !st.chatVivoErr;
    b.hidden = false;
    b.className = 'chat-switch ' + (on ? 'on' : 'off') + (puede ? '' : ' solo-ver');
    b.setAttribute('aria-checked', on ? 'true' : 'false');
    b.setAttribute('aria-disabled', puede ? 'false' : 'true');
    b.setAttribute('aria-label', 'Chat en vivo: ' + (on ? 'activo' : 'desactivado'));
    b.title = st.chatVivoErr ? 'Falta actualizar la base de datos: ejecuta supabase/schema.sql en el SQL Editor de Supabase.' :
      (on ? 'Chat en vivo activo: el asistente ofrece hablar con un colaborador.' : 'Chat en vivo desactivado: el asistente busca en el manual y genera el ticket.') +
      (e.por ? ' Último cambio: ' + e.por + ', ' + S.relativo(e.actualizado_en) + '.' : '') +
      (esCoord() ? ' Clic para ' + (on ? 'desactivarlo.' : 'activarlo.') : ' Solo el coordinador puede cambiarlo.');
    b.innerHTML = icono('chat', 18) + '<span class="cs-txt">Chat en vivo</span><span class="cs-pista" aria-hidden="true"><i></i></span><span class="cs-est">' + (on ? 'Activo' : 'Apagado') + '</span>';
    var aviso = $('#ch-apagado');
    if (aviso) aviso.innerHTML = on ? '' : '<div class="alerta aviso" style="box-shadow:none;margin-bottom:16px">' + icono('advertencia', 20) +
      '<div><b>El chat en vivo está desactivado</b><p>El asistente ya no ofrece hablar con un colaborador: busca la solución en el manual y, si no la encuentra, genera un ticket. Las conversaciones que ya estaban abiertas siguen funcionando.</p></div></div>';
  }
  async function alternarChatVivo() {
    var b = $('#btn-chat-vivo');
    if (st.chatVivoErr) return S.aviso('Falta actualizar la base de datos', 'Ejecuta supabase/schema.sql en el SQL Editor de Supabase para usar este botón.', 'aviso', 7000);
    var on = st.chatVivo.activo !== false;
    if (!esCoord()) return S.aviso('Solo el coordinador puede cambiarlo', on ? 'El chat en vivo está activo.' : 'El chat en vivo está desactivado.', 'info');
    if (on && !confirm('¿Desactivar el chat en vivo para todos?\n\nEl asistente ya no ofrecerá hablar con un colaborador: buscará la solución en el manual y, si no la encuentra, generará un ticket para que el equipo contacte a la persona. Los chats que ya están abiertos continúan.')) return;
    b.disabled = true;
    try {
      await API.cambiarChatEnVivo(!on);
      st.chatVivo = await API.estadoChatEnVivo().catch(function () { return { activo: !on }; });
      pintarChatVivo();
      S.aviso(on ? 'Chat en vivo desactivado' : 'Chat en vivo activado', on ? 'El asistente buscará en el manual y generará el ticket.' : 'El asistente vuelve a ofrecer hablar con un colaborador.', on ? 'aviso' : 'exito');
    } catch (ex) { S.aviso('No se pudo cambiar el chat en vivo', ex.message, 'critico'); }
    b.disabled = false;
  }

  /* =================================================================
     Alarma de chats en espera: sonido, aviso persistente y título
     ================================================================= */
  var Alarma = (function () {
    var ctx = null, tSon = null, tTit = null, tituloBase = document.title, el = null, silenciados = {};
    function desbloquear() {
      try {
        if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
        if (ctx && ctx.state === 'suspended') ctx.resume();
      } catch (e) {}
    }
    function tono() {
      if (!ctx || ctx.state !== 'running') return;
      var t0 = ctx.currentTime;
      [[880, 0], [1175, .18], [880, .36], [1175, .54]].forEach(function (n) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t0 + n[1]);
        g.gain.exponentialRampToValueAtTime(0.22, t0 + n[1] + .02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + .16);
        o.connect(g); g.connect(ctx.destination); o.start(t0 + n[1]); o.stop(t0 + n[1] + .18);
      });
    }
    function detener() {
      clearInterval(tSon); clearInterval(tTit); tSon = tTit = null;
      document.title = tituloBase;
      if (el) { el.remove(); el = null; }
    }
    function mostrar(esperando) {
      var pend = esperando.filter(function (c) { return !silenciados[c.id]; });
      if (!pend.length) { detener(); return; }
      var c = pend[0], n = pend.length;
      if (!el) { el = document.createElement('div'); el.className = 'alarma-chat'; el.setAttribute('role', 'alert'); document.body.appendChild(el); }
      el.innerHTML = '<span class="alarma-ic">' + icono('chat', 22) + '</span>' +
        '<div class="alarma-txt"><b>' + (n === 1 ? 'Alguien pide hablar con un colaborador' : n + ' personas esperan a un colaborador') + '</b>' +
        '<p>' + esc(c.nombre) + (c.asunto ? ' · ' + esc(c.asunto) : '') + '</p><small>Esperando desde ' + esc(S.relativo(c.creado_en)) + '</small></div>' +
        '<div class="alarma-acc"><button type="button" class="btn btn-primario btn-sm" data-atender="' + esc(c.id) + '">' + icono('chat', 16) + 'Atender</button>' +
        '<button type="button" class="btn btn-terciario btn-sm" data-silenciar>Más tarde</button></div>';
      el.querySelector('[data-atender]').onclick = function () { location.hash = '#/chats/' + c.id; };
      el.querySelector('[data-silenciar]').onclick = function () { pend.forEach(function (x) { silenciados[x.id] = true; }); detener(); };
      if (!tSon) { tono(); tSon = setInterval(tono, 6000); }
      if (!tTit) { var on = false; tTit = setInterval(function () { on = !on; document.title = on ? '(' + n + ') Chat en espera' : tituloBase; }, 1000); }
      if (document.hidden && window.Notification && Notification.permission === 'granted' && !silenciados['n-' + c.id]) {
        silenciados['n-' + c.id] = true;
        try { var nt = new Notification('Chat en espera', { body: c.nombre + (c.asunto ? ': ' + c.asunto : ''), tag: 'chat-' + c.id }); nt.onclick = function () { window.focus(); location.hash = '#/chats/' + c.id; nt.close(); }; } catch (e) {}
      }
    }
    var conocidos = null;
    return {
      preparar: function () {
        ['pointerdown', 'keydown'].forEach(function (ev) { document.addEventListener(ev, desbloquear, { passive: true }); });
      },
      // En la vista de chats no se muestra el aviso (la lista ya resalta las esperas), pero sí suena cada llegada nueva
      actualizar: function (esperando, enChats) {
        var hayNuevo = conocidos !== null && esperando.some(function (c) { return !conocidos[c.id]; });
        conocidos = {}; esperando.forEach(function (c) { conocidos[c.id] = true; });
        if (enChats) { detener(); if (hayNuevo) tono(); return; }
        if (hayNuevo) { clearInterval(tSon); tSon = null; }
        mostrar(esperando);
      }
    };
  })();

  function revisarChatsEnEspera() {
    var esp = st.convs.filter(ESPERANDO).sort(function (a, b) { return a.creado_en > b.creado_en ? 1 : -1; });
    Alarma.actualizar(esp, /^#\/chats/.test(st.rutaBase) && !document.hidden);
  }

  /* =================================================================
     Navegación
     ================================================================= */
  function pintarMenu() {
    var abiertos = st.tickets.filter(ABIERTO).length;
    var mios = st.tickets.filter(function (t) { return ABIERTO(t) && t.asignado_a === st.yo.id; }).length;
    var sinAsig = st.tickets.filter(function (t) { return ABIERTO(t) && !t.asignado_a; }).length;
    var it = function (ruta, ic, txt, cuenta, alerta) {
      var n = cuenta || alerta;
      return '<a href="' + ruta + '" data-ruta="' + ruta + '">' + icono(ic, 20) + '<span>' + txt + '</span>' +
        (n ? '<span class="cuenta' + (alerta ? ' alerta' : '') + '"' + (alerta ? ' title="' + alerta + ' en espera"' : '') + '>' + n + '</span>' : '') + '</a>';
    };
    $('#menu').innerHTML =
      '<div class="grupo">Gestión</div>' +
      it('#/tablero', 'inicio', 'Tablero', abiertos) +
      it('#/tickets', 'tabla', 'Todos los tickets') +
      it('#/mis-tickets', 'checklist', 'Mis asignados', mios) +
      (esCoord() ? it('#/sin-asignar', 'asignar', 'Sin asignar', sinAsig) : '') +
      '<div class="grupo">Atención</div>' +
      it('#/chats', 'chat', 'Chats en vivo', null, st.convs.filter(ESPERANDO).length, true) +
      it('#/comunidad', 'opinion', 'Comunidad', st.pubs.filter(function (p) { return p.estado === 'abierta'; }).length) +
      '<div class="grupo">Análisis</div>' +
      it('#/estadisticas', 'indicadores', 'Estadísticas') +
      it('#/mi-desempeno', 'tendencia', 'Mi desempeño') +
      it('#/equipo', 'equipo', 'Equipo') +
      '<div class="grupo">Herramientas</div>' +
      '<a href="#" data-acc="compartir">' + icono('vincular', 20) + '<span>Formulario público</span></a>';
    marcarMenu();
  }
  function marcarMenu() {
    var base = st.rutaBase.split('/').slice(0, 2).join('/');
    $$('#menu a[data-ruta]').forEach(function (a) { a.classList.toggle('activo', a.dataset.ruta === base); });
  }
  function pintarMenuUsuario() {
    var yo = st.yo;
    $('#menu-usuario').innerHTML =
      '<button type="button" id="btn-usuario" aria-haspopup="true" aria-expanded="false">' + S.avatar(yo.nombre) +
      '<span class="quien"><b>' + esc(yo.nombre) + '</b><small>' + (yo.rol === 'coordinador' ? 'Coordinador' : 'Agente') + '</small></span>' + icono('desplegar', 16) + '</button>' +
      '<div class="desplegable oculto" id="desp-usuario" role="menu">' +
        '<button data-acc="perfil" role="menuitem">' + icono('perfil', 18) + 'Mi perfil</button>' +
        '<button data-acc="tema" role="menuitem">' + icono(S.temaActual() === 'oscuro' ? 'sol' : 'luna', 18) + (S.temaActual() === 'oscuro' ? 'Modo claro' : 'Modo oscuro') + '</button>' +
        '<a href="reportar.html" target="_blank" rel="noopener" role="menuitem">' + icono('enviar', 18) + 'Abrir formulario público</a>' +
        (API.modo === 'demo' ? '<button data-acc="reiniciar-demo" role="menuitem">' + icono('actualizar', 18) + 'Reiniciar datos de demostración</button>' : '') +
        '<button data-acc="salir" role="menuitem">' + icono('salir', 18) + 'Cerrar sesión</button>' +
      '</div>';
  }

  function enrutar() {
    var h = location.hash || '#/tablero';
    var p = h.slice(2).split('/');
    $('#nav-lateral').classList.remove('abierta');
    if (p[0] === 'ticket' && p[1]) {
      if (!$('#vista').dataset.vista) pintarVistaBase();
      abrirTicket(+p[1]);
      return;
    }
    cerrarModales();
    st.rutaBase = h;
    pintarVistaBase();
    revisarChatsEnEspera();
  }

  function pintarVistaBase(conservarScroll) {
    var y = window.scrollY;
    var p = st.rutaBase.slice(2).split('/');
    var v = $('#vista');
    st.renderPendiente = false;
    marcarMenu();
    if (v._salir) v._salir();
    v._refrescar = null; v._salir = null;
    switch (p[0]) {
      case 'chats': vistaChats(v, p[1] ? decodeURIComponent(p[1]) : null); break;
      case 'comunidad': p[1] ? vistaPublicacion(v, +p[1]) : vistaComunidad(v); break;
      case 'tickets': vistaLista(v, {}); break;
      case 'mis-tickets': vistaLista(v, { asignado: st.yo.id, titulo: 'Mis asignados', sub: 'Tickets que tienes a tu cargo.' }); break;
      case 'sin-asignar': vistaLista(v, { asignado: '__sin', titulo: 'Sin asignar', sub: 'Tickets abiertos que esperan responsable.' }); break;
      case 'estadisticas': vistaEstadisticas(v); break;
      case 'mi-desempeno': vistaPersona(v, st.yo.id, true); break;
      case 'equipo': p[1] ? vistaPersona(v, p[1], false) : vistaEquipo(v); break;
      default: st.rutaBase = '#/tablero'; vistaTablero(v);
    }
    v.dataset.vista = p[0] || 'tablero';
    if (conservarScroll) window.scrollTo(0, y);
  }

  /* =================================================================
     Filtros comunes
     ================================================================= */
  function aplicaFiltros(lista, f, ignorarTipo) {
    var q = (f.q || '').trim().toLowerCase();
    return lista.filter(function (t) {
      if (!ignorarTipo && f.tipo && f.tipo !== 'todos') {
        if (f.tipo === 'sin_asignar') { if (t.asignado_a || !ABIERTO(t)) return false; }
        else if (t.tipo !== f.tipo) return false;
      }
      if (f.estado === 'abiertos' && !ABIERTO(t)) return false;
      if (f.estado && f.estado !== 'abiertos' && f.estado !== 'todos' && t.estado !== f.estado) return false;
      if (f.prioridad && t.prioridad !== f.prioridad) return false;
      if (f.asignado === '__sin' && t.asignado_a) return false;
      if (f.asignado && f.asignado !== '__sin' && t.asignado_a !== f.asignado) return false;
      if (q) {
        var txt = [t.folio, t.asunto, t.mensaje, t.solicitante_nombre, t.solicitante_area, t.plataforma, nombreDe(t.asignado_a)].join(' ').toLowerCase();
        if (txt.indexOf(q) < 0) return false;
      }
      return true;
    });
  }
  function ordenar(lista, orden) {
    var c = lista.slice();
    if (orden === 'prioridad') c.sort(function (a, b) { return (S.PRIORIDADES[b.prioridad].peso - S.PRIORIDADES[a.prioridad].peso) || (b.creado_en > a.creado_en ? 1 : -1); });
    else if (orden === 'actualizado') c.sort(function (a, b) { return b.actualizado_en > a.actualizado_en ? 1 : -1; });
    else if (orden === 'antiguos') c.sort(function (a, b) { return a.creado_en > b.creado_en ? 1 : -1; });
    else c.sort(function (a, b) { return b.creado_en > a.creado_en ? 1 : -1; });
    return c;
  }
  function barraFiltros(f, opc) {
    opc = opc || {};
    var o = function (v, t, sel) { return '<option value="' + esc(v) + '"' + (sel === v ? ' selected' : '') + '>' + esc(t) + '</option>'; };
    return '<div class="barra-filtros">' +
      '<div class="input-icono">' + icono('buscar', 18) + '<input class="input" data-filtro="q" type="search" placeholder="Filtrar…" value="' + esc(f.q) + '" aria-label="Filtrar tickets"></div>' +
      '<select class="select" data-filtro="estado" aria-label="Estado">' + o('abiertos', 'Abiertos', f.estado) + o('todos', 'Todos los estados', f.estado) +
        S.ORDEN_ESTADOS.map(function (k) { return o(k, S.ESTADOS[k].nombre, f.estado); }).join('') + '</select>' +
      '<select class="select" data-filtro="prioridad" aria-label="Prioridad">' + o('', 'Toda prioridad', f.prioridad) +
        S.ORDEN_PRIORIDADES.slice().reverse().map(function (k) { return o(k, S.PRIORIDADES[k].nombre, f.prioridad); }).join('') + '</select>' +
      (opc.sinAsignado ? '' : '<select class="select" data-filtro="asignado" aria-label="Responsable">' + o('', 'Todos los responsables', f.asignado) + o('__sin', 'Sin asignar', f.asignado) + o(st.yo.id, 'Asignados a mí', f.asignado) +
        miembrosActivos().filter(function (p) { return p.id !== st.yo.id; }).map(function (p) { return o(p.id, nombreLista(p), f.asignado); }).join('') + '</select>') +
      '<div class="der">' + (opc.der || '') + '</div>' +
      '</div>';
  }
  function enlazarFiltros(cont, f, alCambiar) {
    $$('[data-filtro]', cont).forEach(function (el) {
      var ev = el.tagName === 'INPUT' ? 'input' : 'change';
      var t;
      el.addEventListener(ev, function () {
        f[el.dataset.filtro] = el.value;
        clearTimeout(t);
        t = setTimeout(alCambiar, ev === 'input' ? 180 : 0);
      });
    });
  }

  /* =================================================================
     Vista: Tablero
     ================================================================= */
  function vistaTablero(v) {
    var f = st.filtros;
    var base = aplicaFiltros(st.tickets, f, true);
    var cuenta = { todos: base.length, sin_asignar: base.filter(function (t) { return !t.asignado_a && ABIERTO(t); }).length };
    tiposTk(S.ORDEN_TIPOS).forEach(function (k) { cuenta[k] = base.filter(function (t) { return t.tipo === k; }).length; });
    var pest = function (k, nombre, ic, color) {
      return '<button class="pestana' + (f.tipo === k ? ' activa' : '') + '" data-tipo="' + k + '" style="--c:' + color + '" aria-pressed="' + (f.tipo === k) + '">' +
        '<span class="cuadro">' + icono(ic, 22) + '</span><span><span class="num">' + S.num(cuenta[k]) + '</span><span class="nom">' + nombre + '</span></span></button>';
    };
    v.innerHTML =
      '<div class="cab-pagina"><div><h1>Tablero de tickets</h1><p>' + (f.estado === 'abiertos' ? 'Tickets abiertos' : 'Tickets') + ' · actualizado ' + horaCorta(st.actualizado) + '</p></div>' +
        '<button class="btn btn-secundario btn-sm" data-acc="recargar">' + icono('actualizar', 16) + 'Actualizar</button></div>' +
      '<div class="pestanas" role="tablist">' +
        pest('todos', 'Todos', 'bitacora', 'var(--n600)') +
        tiposTk(S.ORDEN_TIPOS).map(function (k) { var T = S.TIPOS[k]; return pest(k, T.plural, T.icono, T.color); }).join('') +
        pest('sin_asignar', 'Sin asignar', 'asignar', 'var(--crit-c)') +
      '</div>' +
      barraFiltros(f, { der: '<select class="select" data-filtro="orden" aria-label="Ordenar">' +
        [['recientes', 'Más recientes'], ['prioridad', 'Mayor prioridad'], ['actualizado', 'Última actualización'], ['antiguos', 'Más antiguos']].map(function (x) {
          return '<option value="' + x[0] + '"' + (f.orden === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' }) +
      '<div class="tablero"><div id="rejilla"></div><aside class="panel-der" id="panel-der"></aside></div>';

    $$('.pestana', v).forEach(function (b) { b.addEventListener('click', function () { f.tipo = b.dataset.tipo; st.limiteTablero = 48; vistaTablero(v); }); });
    enlazarFiltros(v, f, function () { st.limiteTablero = 48; vistaTablero(v); var el = $('[data-filtro="q"]', v); if (f.q && el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } });
    pintarRejilla($('#rejilla', v), ordenar(aplicaFiltros(st.tickets, f), f.orden));
    pintarPanelDerecho($('#panel-der', v));
  }

  function tarjetaTicket(t) {
    var T = S.TIPOS[t.tipo];
    var asig = nombreDe(t.asignado_a);
    return '<article class="tk" tabindex="0" data-ticket="' + t.id + '" style="--c:' + T.color + '" aria-label="' + esc(t.folio + ' ' + t.asunto) + '">' +
      '<div class="sup">' + S.chipTipo(t.tipo) + S.chipPrioridad(t.prioridad) + '<span class="folio">' + esc(t.folio) + '</span></div>' +
      '<h4>' + esc(t.asunto) + '</h4>' +
      '<div class="meta">' + icono('web', 14) + '<span>' + esc(t.plataforma) + (t.solicitante_area ? ' › ' + esc(t.solicitante_area) : '') + '</span>' + (t.imagen_path ? '<span class="clip" title="Incluye captura">' + icono('imagen', 14) + '</span>' : '') + '</div>' +
      '<div class="sup">' + S.chipEstado(t.estado) + '<span class="tiempo" style="margin-left:auto" title="' + esc(S.fechaHora(t.creado_en)) + '">' + icono('reloj', 14) + S.relativo(t.creado_en) + '</span></div>' +
      '<div class="inf"><span class="persona">' + S.avatar(t.solicitante_nombre) + '<span>' + esc(t.solicitante_nombre) + '</span></span>' +
        '<span class="persona" title="Responsable">' + (asig ? '<span>' + esc(asig.split(' ')[0]) + '</span>' : '<span class="nota">Sin asignar</span>') + S.avatar(asig) + '</span></div>' +
    '</article>';
  }
  function pintarRejilla(cont, lista) {
    if (!lista.length) {
      cont.innerHTML = '<div class="card vacio-estado">' + icono('checklist', 32) + '<b>No hay tickets con estos filtros</b><span>Prueba con otro estado o categoría.</span></div>';
      return;
    }
    var vis = lista.slice(0, st.limiteTablero);
    cont.innerHTML = '<div class="rejilla-tickets">' + vis.map(tarjetaTicket).join('') + '</div>' +
      (lista.length > vis.length ? '<div style="text-align:center;margin-top:16px"><button class="btn btn-secundario" data-acc="mas-tablero">Mostrar más (' + (lista.length - vis.length) + ' restantes)</button></div>' : '');
  }

  function pintarPanelDerecho(cont) {
    var html = '';
    if (esCoord()) {
      var sin = ordenar(st.tickets.filter(function (t) { return ABIERTO(t) && !t.asignado_a; }), 'prioridad');
      html += '<section class="card card-destacada"><div class="card-head"><h3>' + icono('asignar', 20) + 'Por asignar</h3><span class="cuenta-num">' + sin.length + '</span></div>' +
        '<div class="lista-mini">' + (sin.length ? sin.slice(0, 6).map(function (t) {
          return '<div class="it" data-ticket="' + t.id + '"><div class="txt"><b>' + esc(t.asunto) + '</b><small>' + esc(t.folio) + ' · ' + S.relativo(t.creado_en) + '</small>' +
            '<div style="display:flex;gap:6px;margin-top:6px">' + S.chipTipo(t.tipo) + S.chipPrioridad(t.prioridad) + '</div>' +
            '<div class="acc" data-noabrir><select class="select" data-asignar-rapido="' + t.id + '" aria-label="Asignar ' + esc(t.folio) + '"><option value="">Asignar a…</option>' +
            opcionesMiembros('') + '</select></div></div></div>';
        }).join('') : '<div class="vacio-estado" style="padding:24px">' + icono('exito', 28) + '<span>Todo está asignado.</span></div>') +
        (sin.length > 6 ? '<a class="it" href="#/sin-asignar" style="justify-content:center;font-size:13px;text-decoration:none">Ver los ' + sin.length + ' tickets sin asignar</a>' : '') + '</div></section>';
    }
    var mios = ordenar(st.tickets.filter(function (t) { return ABIERTO(t) && t.asignado_a === st.yo.id; }), 'prioridad');
    html += '<section class="card"><div class="card-head"><h3>' + icono('checklist', 20) + 'Mis pendientes</h3><span class="cuenta-num">' + mios.length + '</span></div>' +
      '<div class="lista-mini">' + (mios.length ? mios.slice(0, 6).map(function (t) {
        var sig = t.estado === 'en_proceso' ? ['resuelto', 'exito', 'Marcar resuelto'] : ['en_proceso', 'proceso', 'Iniciar atención'];
        return '<div class="it" data-ticket="' + t.id + '"><span style="color:' + S.PRIORIDADES[t.prioridad].color + '">' + icono(S.PRIORIDADES[t.prioridad].icono, 18) + '</span>' +
          '<div class="txt"><b>' + esc(t.asunto) + '</b><small>' + esc(t.folio) + ' · ' + S.ESTADOS[t.estado].nombre + ' · ' + S.relativo(t.asignado_en || t.creado_en) + '</small>' +
          '<div class="acc" data-noabrir><button class="btn btn-secundario btn-sm" data-cambiar-estado="' + t.id + '" data-valor="' + sig[0] + '">' + icono(sig[1], 16) + sig[2] + '</button></div></div></div>';
      }).join('') : '<div class="vacio-estado" style="padding:24px">' + icono('exito', 28) + '<span>No tienes tickets pendientes.</span></div>') +
      (mios.length > 6 ? '<a class="it" href="#/mis-tickets" style="justify-content:center;font-size:13px;text-decoration:none">Ver todos mis asignados</a>' : '') + '</div></section>';

    var urg = ordenar(st.tickets.filter(function (t) { return ABIERTO(t) && (t.prioridad === 'critica' || t.prioridad === 'alta'); }), 'prioridad');
    html += '<section class="card"><div class="card-head"><h3>' + icono('advertencia', 20) + 'Alta prioridad abiertos</h3><span class="cuenta-num">' + urg.length + '</span></div>' +
      '<div class="lista-mini">' + (urg.length ? urg.slice(0, 5).map(function (t) {
        return '<div class="it" data-ticket="' + t.id + '"><span style="color:' + S.PRIORIDADES[t.prioridad].color + '">' + icono(S.PRIORIDADES[t.prioridad].icono, 18) + '</span>' +
          '<div class="txt"><b>' + esc(t.asunto) + '</b><small>' + esc(t.folio) + ' · ' + (nombreDe(t.asignado_a) || 'Sin asignar') + '</small></div></div>';
      }).join('') : '<div class="vacio-estado" style="padding:24px">' + icono('exito', 28) + '<span>Sin pendientes urgentes.</span></div>') + '</div></section>';
    cont.innerHTML = html;
  }
  function opcionesMiembros(sel) {
    var carga = {};
    st.tickets.forEach(function (t) { if (ABIERTO(t) && t.asignado_a) carga[t.asignado_a] = (carga[t.asignado_a] || 0) + 1; });
    return miembrosActivos().map(function (p) {
      return '<option value="' + p.id + '"' + (sel === p.id ? ' selected' : '') + '>' + esc(nombreLista(p)) + ' (' + (carga[p.id] || 0) + ' abiertos)</option>';
    }).join('');
  }
  function horaCorta(d) { return d ? d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: CFG.ZONA_HORARIA }) + ' h' : ''; }

  /* =================================================================
     Vista: Lista (tabla)
     ================================================================= */
  function vistaLista(v, fijo) {
    var f = Object.assign({}, st.filtros, { tipo: st.filtros.tipo === 'sin_asignar' ? 'todos' : st.filtros.tipo });
    if (fijo.asignado) { f.asignado = fijo.asignado; if (!st._estadoLista) f.estado = 'abiertos'; }
    var titulo = fijo.titulo || 'Todos los tickets', sub = fijo.sub || 'Consulta, filtra y exporta el historial completo.';
    v.innerHTML = '<div class="cab-pagina"><div><h1>' + esc(titulo) + '</h1><p>' + esc(sub) + '</p></div></div>' +
      '<section class="card">' +
      '<div class="card-body" style="border-bottom:1px solid var(--border)">' +
        '<div class="barra-filtros" style="margin-bottom:10px"><select class="select" data-filtro="tipo" aria-label="Categoría"><option value="todos">Todas las categorías</option>' +
          tiposTk(S.ORDEN_TIPOS).map(function (k) { return '<option value="' + k + '"' + (f.tipo === k ? ' selected' : '') + '>' + S.TIPOS[k].plural + '</option>'; }).join('') + '</select></div>' +
        barraFiltros(f, { sinAsignado: !!fijo.asignado, der: '<button class="btn btn-secundario btn-sm" data-acc="csv">' + icono('descargar', 16) + 'Exportar CSV</button>' }) +
      '</div><div id="tabla"></div></section>';

    var refrescar = function () {
      if (!fijo.asignado) Object.assign(st.filtros, f);
      else { st.filtros.q = f.q; st.filtros.prioridad = f.prioridad; st.filtros.tipo = f.tipo; }
      pintarTabla($('#tabla', v), aplicaFiltros(st.tickets, f));
    };
    enlazarFiltros(v, f, refrescar);
    v._exportar = function () { exportarCSV(aplicaFiltros(st.tickets, f)); };
    refrescar();
  }

  function pintarTabla(cont, lista) {
    var o = st.lista;
    var val = function (t, k) {
      if (k === 'prioridad') return S.PRIORIDADES[t.prioridad].peso;
      if (k === 'estado') return S.ORDEN_ESTADOS.indexOf(t.estado);
      if (k === 'asignado') return nombreDe(t.asignado_a) || '~';
      return t[k] || '';
    };
    lista = lista.slice().sort(function (a, b) { var x = val(a, o.orden), y = val(b, o.orden); return (x > y ? 1 : x < y ? -1 : 0) * o.dir; });
    if (!lista.length) { cont.innerHTML = '<div class="vacio-estado">' + icono('buscar', 32) + '<b>Sin resultados</b><span>Ajusta los filtros para ver más tickets.</span></div>'; return; }
    var th = function (k, t, cls) {
      var flecha = o.orden === k ? (o.dir > 0 ? ' ▲' : ' ▼') : '';
      return '<th data-orden="' + k + '" class="' + (cls || '') + '" aria-sort="' + (o.orden === k ? (o.dir > 0 ? 'ascending' : 'descending') : 'none') + '">' + t + flecha + '</th>';
    };
    var vis = lista.slice(0, o.limite);
    cont.innerHTML = '<div class="tabla-wrap"><table class="tabla"><thead><tr>' +
      th('folio', 'Folio') + th('asunto', 'Asunto') + th('tipo', 'Tipo') + th('prioridad', 'Prioridad') + th('estado', 'Estado') +
      th('solicitante_nombre', 'Solicitante') + th('plataforma', 'Plataforma') + th('asignado', 'Responsable') + th('creado_en', 'Registro') +
      '</tr></thead><tbody>' + vis.map(function (t) {
        var a = nombreDe(t.asignado_a);
        return '<tr data-ticket="' + t.id + '" tabindex="0"><td><span class="folio">' + esc(t.folio) + '</span></td>' +
          '<td class="truncar" title="' + esc(t.asunto) + '">' + esc(t.asunto) + (t.imagen_path ? ' <span class="clip" style="color:var(--tx-3)">' + icono('imagen', 14) + '</span>' : '') + '</td>' +
          '<td>' + S.chipTipo(t.tipo) + '</td><td>' + S.chipPrioridad(t.prioridad) + '</td><td>' + S.chipEstado(t.estado) + '</td>' +
          '<td class="truncar" style="max-width:180px">' + esc(t.solicitante_nombre) + (t.solicitante_area ? '<div class="nota">' + esc(t.solicitante_area) + '</div>' : '') + '</td>' +
          '<td>' + esc(t.plataforma) + '</td>' +
          '<td>' + (a ? '<span class="persona">' + S.avatar(a) + '<span>' + esc(a) + '</span></span>' : '<span class="nota">Sin asignar</span>') + '</td>' +
          '<td style="white-space:nowrap" title="' + esc(S.fechaHora(t.creado_en)) + '">' + esc(S.fechaHora(t.creado_en)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 20px" class="nota"><span>' + S.num(vis.length) + ' de ' + S.num(lista.length) + ' tickets</span>' +
      (lista.length > vis.length ? '<button class="btn btn-secundario btn-sm" data-acc="mas-lista">Mostrar más</button>' : '') + '</div>';
    $$('th[data-orden]', cont).forEach(function (h) {
      h.addEventListener('click', function () {
        if (o.orden === h.dataset.orden) o.dir *= -1; else { o.orden = h.dataset.orden; o.dir = 1; }
        pintarTabla(cont, lista);
      });
    });
    cont._lista = lista;
  }

  function exportarCSV(lista) {
    var filas = [['Folio', 'Tipo', 'Prioridad', 'Estado', 'Asunto', 'Mensaje', 'Solicitante', 'Área', 'Plataforma', 'Navegador', 'Responsable', 'Fecha de registro', 'Fecha de asignación', 'Fecha de resolución', 'Origen']];
    lista.forEach(function (t) {
      filas.push([t.folio, S.TIPOS[t.tipo].nombre, S.PRIORIDADES[t.prioridad].nombre, S.ESTADOS[t.estado].nombre, t.asunto, t.mensaje, t.solicitante_nombre, t.solicitante_area,
        t.plataforma, t.navegador, nombreDe(t.asignado_a), S.fechaHora(t.creado_en), t.asignado_en ? S.fechaHora(t.asignado_en) : '', t.resuelto_en ? S.fechaHora(t.resuelto_en) : '', t.origen === 'publico' ? 'Formulario público' : 'Interno']);
    });
    S.descargarCSV('tickets_' + S.claveDia(new Date()) + '.csv', filas);
  }

  /* =================================================================
     Detalle del ticket (panel lateral)
     ================================================================= */
  function cerrarModales() { $$('.velo').forEach(function (m) { m.remove(); }); }

  function modal(html, opc) {
    opc = opc || {};
    var v = document.createElement('div');
    v.className = 'velo' + (opc.lateral ? ' lateral' : '');
    v.innerHTML = '<div class="modal" role="dialog" aria-modal="true"' + (opc.ancho ? ' style="width:min(' + opc.ancho + 'px,100%)"' : '') + '>' + html + '</div>';
    document.body.appendChild(v);
    var cerrar = function () { v.remove(); document.removeEventListener('keydown', tecla); if (opc.alCerrar) opc.alCerrar(); };
    var tecla = function (e) { var vs = $$('.velo'); if (e.key === 'Escape' && vs[vs.length - 1] === v) cerrar(); };
    document.addEventListener('keydown', tecla);
    v.addEventListener('mousedown', function (e) { if (e.target === v) cerrar(); });
    v.addEventListener('click', function (e) { if (e.target.closest('[data-cerrar]')) cerrar(); });
    var foco = v.querySelector('[autofocus]') || v.querySelector('.modal');
    if (foco) { foco.setAttribute('tabindex', foco.getAttribute('tabindex') || '-1'); foco.focus(); }
    v.cerrar = cerrar;
    return v;
  }

  async function abrirTicket(id, scroll) {
    var t = st.tickets.filter(function (x) { return x.id === id; })[0];
    $$('.velo.lateral').forEach(function (m) { m.remove(); });
    if (!t) { S.aviso('Ticket no encontrado', 'Puede que haya sido eliminado.', 'aviso'); location.hash = st.rutaBase; return; }
    var T = S.TIPOS[t.tipo];
    var editableCoord = esCoord(), esMio = t.asignado_a === st.yo.id;
    var opEstado = S.ORDEN_ESTADOS.map(function (k) { return '<option value="' + k + '"' + (t.estado === k ? ' selected' : '') + '>' + S.ESTADOS[k].nombre + '</option>'; }).join('');
    var acciones = '';
    if (editableCoord) {
      acciones = '<div class="det-acciones">' +
        '<div class="campo"><label for="d-asig">Responsable</label><select class="select" id="d-asig"><option value="">Sin asignar</option>' + opcionesMiembros(t.asignado_a) + '</select></div>' +
        '<div class="campo"><label for="d-pri">Prioridad</label><select class="select" id="d-pri">' + S.ORDEN_PRIORIDADES.map(function (k) { return '<option value="' + k + '"' + (t.prioridad === k ? ' selected' : '') + '>' + S.PRIORIDADES[k].nombre + '</option>'; }).join('') + '</select></div>' +
        '<div class="campo"><label for="d-est">Estado</label><select class="select" id="d-est">' + opEstado + '</select></div></div>';
    } else if (esMio) {
      acciones = '<div class="det-acciones" style="grid-template-columns:1fr auto;align-items:end">' +
        '<div class="campo"><label for="d-est">Estado de tu atención</label><select class="select" id="d-est">' + opEstado + '</select></div>' +
        (ABIERTO(t) ? '<button class="btn btn-primario" data-cambiar-estado="' + t.id + '" data-valor="resuelto">' + icono('exito', 18) + 'Marcar resuelto</button>' : '') + '</div>';
    } else {
      acciones = '<div class="alerta info" style="box-shadow:none">' + icono('info', 20) + '<div><b>Solo lectura</b><p>' + (t.asignado_a ? 'Este ticket está a cargo de ' + esc(nombreDe(t.asignado_a)) + '.' : 'El coordinador asignará este ticket.') + ' Puedes dejar comentarios.</p></div></div>';
    }
    var dato = function (k, v) { return '<div><div class="k">' + k + '</div><div class="v">' + v + '</div></div>'; };

    var m = modal(
      '<div class="modal-head"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="folio" style="font-size:13px">' + esc(t.folio) + '</span>' + S.chipTipo(t.tipo) + S.chipPrioridad(t.prioridad) + S.chipEstado(t.estado) + '</div>' +
        '<div style="display:flex;gap:4px"><button class="btn btn-terciario btn-icono btn-sm" data-acc="copiar-enlace" title="Copiar enlace" aria-label="Copiar enlace">' + icono('vincular', 18) + '</button>' +
        '<button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar" autofocus>' + icono('cerrar', 20) + '</button></div></div>' +
      '<div class="modal-body">' +
        '<div><div class="etiqueta" style="color:' + T.color + ';display:flex;align-items:center;gap:6px">' + icono(T.icono, 16) + T.nombre + '</div><h2 class="det-titulo" style="margin-top:6px">' + esc(t.asunto) + '</h2></div>' +
        acciones +
        '<div class="det-mensaje">' + esc(t.mensaje) + '</div>' +
        (t.imagen_path ? '<div><div class="etiqueta" style="margin-bottom:8px">Captura adjunta</div><div id="d-img"><div class="cargando" style="padding:16px">' + icono('actualizar', 18, 'spin') + 'Cargando imagen…</div></div></div>' : '') +
        '<div class="det-grid">' +
          dato('Solicitante', '<span class="persona">' + S.avatar(t.solicitante_nombre) + '<span>' + esc(t.solicitante_nombre) + '</span></span>') +
          dato('Área / Dirección', esc(t.solicitante_area || '—')) +
          dato('Plataforma web', esc(t.plataforma)) +
          dato('Fecha y hora de registro', esc(S.fechaHora(t.creado_en))) +
          dato('Responsable', t.asignado_a ? esc(nombreDe(t.asignado_a)) : '<span class="nota">Sin asignar</span>') +
          dato('Asignado', t.asignado_en ? esc(S.fechaHora(t.asignado_en)) + (t.asignado_por ? '<div class="nota">por ' + esc(nombreDe(t.asignado_por)) + '</div>' : '') : '—') +
          dato('Resuelto', t.resuelto_en ? esc(S.fechaHora(t.resuelto_en)) + '<div class="nota">en ' + S.duracion(new Date(t.resuelto_en) - new Date(t.creado_en)) + '</div>' : '—') +
          dato('Origen', t.origen === 'publico' ? 'Formulario público' : 'Registro interno' + (t.creado_por ? ' · ' + esc(nombreDe(t.creado_por)) : '')) +
          (t.navegador ? dato('Navegador / equipo', '<span class="nota" style="font-size:13px">' + esc(t.navegador) + '</span>') : '') +
          (t.pagina_origen ? dato('Página de origen', '<span class="nota" style="font-size:13px;word-break:break-all">' + esc(t.pagina_origen) + '</span>') : '') +
        '</div>' +
        '<div><h3 style="margin-bottom:12px">Actividad</h3><div class="linea-tiempo" id="d-act"><div class="cargando" style="padding:12px">' + icono('actualizar', 18, 'spin') + '</div></div>' +
          '<form id="d-com" class="d-com"><label class="sr" for="d-com-txt">Comentario</label>' +
          '<textarea class="textarea" id="d-com-txt" maxlength="2000" style="min-height:80px" placeholder="Escribe un comentario o nota de seguimiento…"></textarea>' +
          '<div id="d-com-img"></div>' +
          '<div class="d-com-pie"><label class="check"><input type="checkbox" id="d-com-pub">' + icono('ver', 16) + 'Visible para el solicitante</label>' +
          '<button class="btn btn-secundario btn-sm" type="submit" id="d-com-btn">' + icono('enviar', 16) + 'Comentar</button></div>' +
          '<p class="nota oculto" id="d-com-ayuda">' + icono('info', 14) + ' ' + esc(t.solicitante_nombre.split(' ')[0]) + ' verá este comentario y la evidencia al consultar su folio en el formulario de reportes.</p></form></div>' +
        (editableCoord ? '<div style="border-top:1px solid var(--border);padding-top:16px;display:flex;justify-content:flex-end"><button class="btn btn-terciario btn-sm" data-acc="eliminar" style="color:var(--crit-t)">' + icono('eliminar', 16) + 'Eliminar ticket</button></div>' : '') +
      '</div>',
      { lateral: true, alCerrar: function () { if (/^#\/ticket\//.test(location.hash)) history.replaceState(null, '', st.rutaBase); if (st.renderPendiente) pintarVistaBase(true); } }
    );

    var cambiar = async function (cambios, msg) {
      try {
        if (!(await resumenAlResolver(t, cambios.estado))) { abrirTicket(t.id, $('.modal', m).scrollTop); return; }
        var n = await API.actualizarTicket(t.id, cambios);
        st.tickets = st.tickets.map(function (x) { return x.id === n.id ? n : x; });
        S.aviso(msg, n.folio);
        var sc = $('.modal', m).scrollTop;
        pintarMenu(); pintarVistaBase(true); abrirTicket(t.id, sc);
      } catch (e) { S.aviso('No se pudo guardar', e.message, 'critico'); abrirTicket(t.id, $('.modal', m).scrollTop); }
    };
    var sAsig = $('#d-asig', m), sPri = $('#d-pri', m), sEst = $('#d-est', m);
    if (sAsig) sAsig.addEventListener('change', function () { cambiar({ asignado_a: sAsig.value || null }, sAsig.value ? 'Asignado a ' + nombreDe(sAsig.value) : 'Asignación retirada'); });
    if (sPri) sPri.addEventListener('change', function () { cambiar({ prioridad: sPri.value }, 'Prioridad actualizada'); });
    if (sEst) sEst.addEventListener('change', function () { cambiar({ estado: sEst.value }, 'Estado: ' + S.ESTADOS[sEst.value].nombre); });
    m.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-acc],[data-cambiar-estado]');
      if (!b) return;
      if (b.dataset.cambiarEstado) cambiar({ estado: b.dataset.valor }, 'Estado: ' + S.ESTADOS[b.dataset.valor].nombre);
      else if (b.dataset.acc === 'copiar-enlace') {
        var url = location.href.split('#')[0] + '#/ticket/' + t.id;
        navigator.clipboard.writeText(url).then(function () { S.aviso('Enlace copiado', t.folio); });
      } else if (b.dataset.acc === 'eliminar') {
        if (!confirm('¿Eliminar definitivamente el ticket ' + t.folio + '? Esta acción no se puede deshacer.')) return;
        try {
          await API.eliminarTicket(t);
          st.tickets = st.tickets.filter(function (x) { return x.id !== t.id; });
          m.cerrar(); pintarMenu(); pintarVistaBase(true);
          S.aviso('Ticket eliminado', t.folio);
        } catch (ex) { S.aviso('No se pudo eliminar', ex.message, 'critico'); }
      }
    });
    var evid = selectorImagen($('#d-com-img', m), true), chkPub = $('#d-com-pub', m), btnCom = $('#d-com-btn', m);
    chkPub.addEventListener('change', function () {
      $('#d-com-ayuda', m).classList.toggle('oculto', !chkPub.checked);
      btnCom.innerHTML = icono('enviar', 16) + (chkPub.checked ? 'Responder al solicitante' : 'Comentar');
    });
    $('#d-com', m).addEventListener('submit', async function (e) {
      e.preventDefault();
      var txt = $('#d-com-txt', m).value.trim(), img = evid.valor();
      if (!txt && !img) return $('#d-com-txt', m).focus();
      btnCom.disabled = true;
      try {
        await API.comentar(t.id, txt || 'Evidencia adjunta', { publico: chkPub.checked, imagen: img });
        $('#d-com-txt', m).value = ''; evid.limpiar();
        if (chkPub.checked) S.aviso('Respuesta enviada', t.solicitante_nombre.split(' ')[0] + ' la verá al consultar ' + t.folio);
        cargarActividad(t, m);
      } catch (ex) { S.aviso('No se pudo comentar', ex.message, 'critico'); }
      btnCom.disabled = false;
    });

    if (scroll) $('.modal', m).scrollTop = scroll;
    cargarActividad(t, m);
    if (t.imagen_path) {
      try {
        var url = await API.urlImagen(t.imagen_path);
        var c = $('#d-img', m);
        if (c) {
          c.innerHTML = url ? '<img class="det-img" src="' + esc(url) + '" alt="Captura adjunta al ticket ' + esc(t.folio) + '">' : '<span class="nota">La imagen ya no está disponible.</span>';
          var img = $('img', c);
          if (img) img.addEventListener('click', function () { modalImagen(url); });
        }
      } catch (e) { var c2 = $('#d-img', m); if (c2) c2.innerHTML = '<span class="nota">No se pudo cargar la imagen: ' + esc(e.message) + '</span>'; }
    }
  }

  async function cargarActividad(t, m) {
    var cont = $('#d-act', m);
    try {
      var acts = await API.actividad(t.id);
      var ic = { creacion: 'nuevo', comentario: 'opinion', estado: 'proceso', asignacion: 'asignar', prioridad: 'advertencia' };
      cont.innerHTML = acts.length ? acts.map(function (a) {
        var deBot = !a.autor_id && /^(Resumen del asistente|El solicitante indicó)/.test(a.texto);
        var quien = a.autor_id ? nombreDe(a.autor_id) || 'Usuario' : a.tipo === 'creacion' ? t.solicitante_nombre :
          a.tipo === 'comentario' ? (deBot ? 'Asistente de soporte' : t.solicitante_nombre + ' (solicitante)') : 'Sistema';
        return '<div class="ev ' + a.tipo + '"><span class="marca-ev">' + icono(a.tipo === 'comentario' && !a.autor_id ? (deBot ? 'bot' : 'perfil') : ic[a.tipo] || 'info', 14) + '</span><div class="cuerpo">' +
          '<div><b>' + esc(quien) + '</b> ' + (a.tipo === 'comentario' ? 'comentó' : '· ' + esc(a.texto)) +
          (a.tipo === 'comentario' && a.autor_id && a.publico ? ' <span class="chip est-resuelto" title="El solicitante lo ve al consultar su folio">' + icono('ver', 12) + 'Visible al solicitante</span>' : '') + '</div>' +
          '<small title="' + esc(S.fechaHora(a.creado_en)) + '">' + esc(S.fechaHora(a.creado_en)) + '</small>' +
          (a.tipo === 'comentario' ? '<div class="burbuja">' + esc(a.texto) + '</div>' : '') +
          (a.imagen_path ? '<div class="ev-img" data-evid="' + a.id + '"><span class="nota">' + icono('imagen', 14) + ' Cargando evidencia…</span></div>' : '') + '</div></div>';
      }).join('') : '<span class="nota">Sin actividad registrada.</span>';
      acts.filter(function (a) { return a.imagen_path; }).forEach(async function (a) {
        var c = cont.querySelector('[data-evid="' + a.id + '"]');
        try {
          var url = await API.urlEvidencia(a);
          if (!c) return;
          c.innerHTML = url ? '<img class="det-img" src="' + esc(url) + '" alt="Evidencia del comentario">' : '<span class="nota">La evidencia ya no está disponible.</span>';
          var im = $('img', c); if (im) im.addEventListener('click', function () { modalImagen(url); });
        } catch (e) { if (c) c.innerHTML = '<span class="nota">No se pudo cargar la evidencia.</span>'; }
      });
    } catch (e) { cont.innerHTML = '<span class="nota">' + esc(e.message) + '</span>'; }
  }

  // Adjuntar una imagen (clic, arrastrar o Ctrl+V) dentro de un contenedor
  function selectorImagen(cont, compacto) {
    var img = null;
    cont.innerHTML = '<div class="dropzona' + (compacto ? ' compacta' : '') + '" tabindex="0" role="button">' + icono('imagen', 18) +
        '<span>Adjuntar evidencia: haz clic, arrastra una imagen o pégala con <kbd>Ctrl+V</kbd></span></div>' +
      '<div class="preview-img oculto"><img alt="Vista previa de la evidencia"><div class="info"><b></b><span class="nota"></span></div>' +
        '<button class="btn btn-terciario btn-sm" type="button">' + icono('eliminar', 16) + 'Quitar</button></div>' +
      '<input type="file" class="oculto" accept="image/png,image/jpeg,image/webp,image/gif">';
    var dz = $('.dropzona', cont), prev = $('.preview-img', cont), file = $('input', cont);
    async function tomar(f) {
      if (!f || !/^image\/(png|jpeg|webp|gif)$/.test(f.type)) return S.aviso('Formato no permitido', 'Adjunta una imagen PNG, JPG, WEBP o GIF.', 'aviso');
      try {
        var b = await S.comprimirImagen(f);
        if (b.size > CFG.MAX_IMAGEN_MB * 1048576) return S.aviso('Imagen demasiado grande', 'Máximo ' + CFG.MAX_IMAGEN_MB + ' MB.', 'aviso');
        img = b;
        $('img', prev).src = URL.createObjectURL(b); $('b', prev).textContent = f.name || 'evidencia.png'; $('.nota', prev).textContent = (b.size / 1024).toFixed(0) + ' KB';
        prev.classList.remove('oculto'); dz.classList.add('oculto');
      } catch (e) { S.aviso('No se pudo adjuntar', e.message, 'critico'); }
    }
    function limpiar() { img = null; prev.classList.add('oculto'); dz.classList.remove('oculto'); }
    function pegar(e) {
      if (!document.body.contains(cont)) return document.removeEventListener('paste', pegar);
      var vs = $$('.velo'); if (vs.length && !vs[vs.length - 1].contains(cont)) return;
      var it = [].slice.call((e.clipboardData || {}).items || []).filter(function (i) { return i.type.indexOf('image/') === 0; })[0];
      if (it) { e.preventDefault(); tomar(it.getAsFile()); }
    }
    document.addEventListener('paste', pegar);
    dz.addEventListener('click', function () { file.click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
    file.addEventListener('change', function () { tomar(file.files[0]); file.value = ''; });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('activa'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('activa'); });
    dz.addEventListener('drop', function (e) { e.preventDefault(); dz.classList.remove('activa'); tomar(e.dataTransfer.files[0]); });
    $('button', prev).addEventListener('click', limpiar);
    return { valor: function () { return img; }, limpiar: limpiar };
  }

  // Al resolver o cerrar: resumen y evidencia que verá el solicitante. false = se canceló
  async function resumenAlResolver(t, estado) {
    if ((estado !== 'resuelto' && estado !== 'cerrado') || !ABIERTO(t)) return true;
    var r = await pedirResumen(t, estado);
    if (!r) return false;
    if (r.texto || r.imagen) await API.comentar(t.id, r.texto || 'Evidencia de la solución', { publico: true, imagen: r.imagen });
    return true;
  }
  function pedirResumen(t, estado) {
    return new Promise(function (listo) {
      var hecho = false, verbo = estado === 'cerrado' ? 'cerrar' : 'resolver';
      var m = modal(
        '<div class="modal-head"><h3>' + icono('exito', 20) + ' ' + (estado === 'cerrado' ? 'Cerrar' : 'Resolver') + ' <span class="folio">' + esc(t.folio) + '</span></h3>' +
          '<button class="btn btn-terciario btn-icono btn-sm" type="button" data-cerrar aria-label="Cancelar">' + icono('cerrar', 20) + '</button></div>' +
        '<form id="f-resumen" novalidate><div class="modal-body">' +
          '<p style="margin:0;color:var(--tx-2)">Cuéntale a <b>' + esc(t.solicitante_nombre.split(' ')[0]) + '</b> qué se hizo. Lo verá al consultar su folio, junto con la evidencia, y podrá confirmar si quedó resuelto.</p>' +
          '<div class="campo"><label for="r-txt">Resumen de la solución</label><textarea class="textarea" id="r-txt" maxlength="2000" style="min-height:110px" autofocus ' +
            'placeholder="Ej. Se restableció tu acceso al módulo y verificamos que el tablero ya carga correctamente."></textarea></div>' +
          '<div class="campo"><span class="lbl">Evidencia <span class="nota">(opcional)</span></span><div id="r-img"></div></div>' +
        '</div><div class="modal-foot"><button class="btn btn-terciario" type="button" id="r-sin">' + (estado === 'cerrado' ? 'Cerrar' : 'Resolver') + ' sin resumen</button>' +
          '<button class="btn btn-primario" type="submit">' + icono('exito', 18) + 'Guardar y ' + verbo + '</button></div></form>',
        { ancho: 560, alCerrar: function () { if (!hecho) listo(null); } }
      );
      var sel = selectorImagen($('#r-img', m));
      $('#r-sin', m).addEventListener('click', function () { hecho = true; m.cerrar(); listo({}); });
      $('#f-resumen', m).addEventListener('submit', function (e) {
        e.preventDefault();
        var txt = $('#r-txt', m).value.trim();
        if (!txt && !sel.valor()) { $('#r-txt', m).focus(); return S.aviso('Escribe el resumen', 'O usa «' + (estado === 'cerrado' ? 'Cerrar' : 'Resolver') + ' sin resumen».', 'aviso'); }
        hecho = true; m.cerrar(); listo({ texto: txt, imagen: sel.valor() });
      });
    });
  }

  function modalImagen(url) {
    var v = document.createElement('div');
    v.className = 'velo'; v.style.cursor = 'zoom-out';
    v.innerHTML = '<img class="visor-img" src="' + esc(url) + '" alt="Captura ampliada">';
    v.addEventListener('click', function () { v.remove(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { v.remove(); document.removeEventListener('keydown', k); } }, true);
    document.body.appendChild(v);
  }

  /* =================================================================
     Nuevo ticket (interno)
     ================================================================= */
  function modalNuevo() {
    var imagen = null;
    var m = modal(
      '<div class="modal-head"><h3>' + icono('nuevo', 20) + ' Nuevo ticket</h3><button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar">' + icono('cerrar', 20) + '</button></div>' +
      '<form id="f-nuevo" novalidate><div class="modal-body">' +
        '<div class="campo"><span class="lbl">Categoría</span><div class="opciones">' + S.TIPOS_TICKET.map(function (k, i) {
          return '<label class="opcion"><input type="radio" name="tipo" value="' + k + '"' + (i === 0 ? ' checked' : '') + '><span>' + icono(S.TIPOS[k].icono, 22) + S.TIPOS[k].nombre + '</span></label>'; }).join('') + '</div></div>' +
        '<div class="campo"><span class="lbl">Prioridad</span><div class="segmentos">' + S.ORDEN_PRIORIDADES.map(function (k) {
          return '<label><input type="radio" name="prioridad" value="' + k + '"' + (k === 'media' ? ' checked' : '') + '><span>' + icono(S.PRIORIDADES[k].icono, 16) + S.PRIORIDADES[k].nombre + '</span></label>'; }).join('') + '</div></div>' +
        '<div class="fila"><div class="campo"><label for="n-nombre">Solicitante <span class="req">*</span></label><input class="input" id="n-nombre" maxlength="100" value="' + esc(st.yo.nombre) + '"></div>' +
          '<div class="campo"><label for="n-area">Área / Dirección</label><input class="input" id="n-area" maxlength="100" value="' + esc(st.yo.area || '') + '"></div></div>' +
        '<div class="fila"><div class="campo"><label for="n-plat">Plataforma web</label><select class="select" id="n-plat">' + CFG.PLATAFORMAS.map(function (p) { return '<option>' + esc(p) + '</option>'; }).join('') + '</select></div>' +
          (esCoord() ? '<div class="campo"><label for="n-asig">Asignar a</label><select class="select" id="n-asig"><option value="">Sin asignar</option>' + opcionesMiembros('') + '</select></div>' : '<div></div>') + '</div>' +
        '<div class="campo" id="nc-asunto"><label for="n-asunto">Asunto <span class="req">*</span></label><input class="input" id="n-asunto" maxlength="120" autofocus><span class="msg-error">Mínimo 3 caracteres.</span></div>' +
        '<div class="campo" id="nc-mensaje"><label for="n-msg">Mensaje <span class="req">*</span></label><textarea class="textarea" id="n-msg" maxlength="2000"></textarea><span class="msg-error">Mínimo 5 caracteres.</span></div>' +
        '<div class="campo"><span class="lbl">Imagen adjunta <span class="opc">(opcional)</span></span>' +
          '<div class="dropzona" id="n-dz" tabindex="0" role="button">' + icono('imagen', 20) + '<span>Arrastra una imagen, pégala con <kbd>Ctrl+V</kbd> o haz clic aquí</span></div>' +
          '<div class="preview-img oculto" id="n-prev"><img alt="Vista previa"><div class="info"><b></b><span class="nota"></span></div><button class="btn btn-terciario btn-sm" type="button" id="n-quitar">' + icono('eliminar', 16) + 'Quitar</button></div>' +
          '<input type="file" class="oculto" id="n-file" accept="image/png,image/jpeg,image/webp,image/gif"></div>' +
      '</div><div class="modal-foot"><button class="btn btn-terciario" type="button" data-cerrar>Cancelar</button><button class="btn btn-primario" type="submit" id="n-enviar">' + icono('guardar', 18) + 'Crear ticket</button></div></form>',
      { ancho: 680, alCerrar: function () { document.removeEventListener('paste', pegar); } }
    );
    var dz = $('#n-dz', m), file = $('#n-file', m), prev = $('#n-prev', m);
    async function tomar(f) {
      if (!f || !/^image\//.test(f.type)) return;
      try {
        imagen = await S.comprimirImagen(f);
        if (imagen.size > CFG.MAX_IMAGEN_MB * 1048576) { imagen = null; return S.aviso('Imagen demasiado grande', 'Máximo ' + CFG.MAX_IMAGEN_MB + ' MB.', 'aviso'); }
        $('img', prev).src = URL.createObjectURL(imagen); $('b', prev).textContent = f.name || 'captura.png'; $('.nota', prev).textContent = (imagen.size / 1024).toFixed(0) + ' KB';
        prev.classList.remove('oculto'); dz.classList.add('oculto');
      } catch (e) { S.aviso('No se pudo adjuntar', e.message, 'critico'); }
    }
    function pegar(e) { var it = [].slice.call((e.clipboardData || {}).items || []).filter(function (i) { return i.type.indexOf('image/') === 0; })[0]; if (it) { e.preventDefault(); tomar(it.getAsFile()); } }
    document.addEventListener('paste', pegar);
    dz.addEventListener('click', function () { file.click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
    file.addEventListener('change', function () { tomar(file.files[0]); file.value = ''; });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('activa'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('activa'); });
    dz.addEventListener('drop', function (e) { e.preventDefault(); dz.classList.remove('activa'); tomar(e.dataTransfer.files[0]); });
    $('#n-quitar', m).addEventListener('click', function () { imagen = null; prev.classList.add('oculto'); dz.classList.remove('oculto'); });

    $('#f-nuevo', m).addEventListener('submit', async function (e) {
      e.preventDefault();
      var asunto = $('#n-asunto', m).value.trim(), msg = $('#n-msg', m).value.trim(), ok = true;
      $('#nc-asunto', m).classList.toggle('error', asunto.length < 3); if (asunto.length < 3) ok = false;
      $('#nc-mensaje', m).classList.toggle('error', msg.length < 5); if (msg.length < 5) ok = false;
      if ($('#n-nombre', m).value.trim().length < 2) { S.aviso('Falta el solicitante', 'Escribe el nombre de quien solicita.', 'aviso'); ok = false; }
      if (!ok) return;
      var btn = $('#n-enviar', m); btn.disabled = true; btn.innerHTML = icono('actualizar', 18, 'spin') + 'Guardando…';
      try {
        var d = {
          tipo: $('input[name=tipo]:checked', m).value, prioridad: $('input[name=prioridad]:checked', m).value,
          asunto: asunto, mensaje: msg, solicitante_nombre: $('#n-nombre', m).value.trim(), solicitante_area: $('#n-area', m).value.trim(),
          plataforma: $('#n-plat', m).value, navegador: S.navegadorActual(), pagina_origen: ''
        };
        var sa = $('#n-asig', m); if (sa && sa.value) d.asignado_a = sa.value;
        var t = await API.crearTicketInterno(d, imagen);
        st.tickets.unshift(t);
        m.cerrar(); pintarMenu(); pintarVistaBase(true);
        S.aviso('Ticket creado', t.folio + ' · ' + t.asunto);
      } catch (ex) {
        S.aviso('No se pudo crear el ticket', ex.message, 'critico');
        btn.disabled = false; btn.innerHTML = icono('guardar', 18) + 'Crear ticket';
      }
    });
  }

  /* =================================================================
     Cálculos para estadísticas
     ================================================================= */
  function inicioRango(r) {
    if (r === 'todo') {
      var min = st.tickets.reduce(function (m, t) { return t.creado_en < m ? t.creado_en : m; }, new Date().toISOString());
      var d0 = new Date(min); d0.setHours(0, 0, 0, 0); return d0;
    }
    var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (+r - 1)); return d;
  }
  function serieTiempo(desde, conjuntos) {
    var dias = Math.max(1, Math.ceil((Date.now() - desde) / 864e5));
    var paso = dias > 92 ? 7 : 1, n = Math.ceil(dias / paso);
    var etiquetas = [], titulos = [];
    for (var i = 0; i < n; i++) {
      var d = new Date(desde.getTime() + i * paso * 864e5);
      etiquetas.push(S.diaCorto(d));
      titulos.push(paso === 1 ? S.fecha(d.toISOString()) : 'Semana del ' + S.diaCorto(d));
    }
    var series = conjuntos.map(function (c) {
      var v = new Array(n).fill(0);
      c.fechas.forEach(function (iso) {
        if (!iso) return;
        var k = Math.floor((new Date(iso) - desde) / (paso * 864e5));
        if (k >= 0 && k < n) v[k]++;
      });
      return { nombre: c.nombre, color: c.color, valores: v };
    });
    return { etiquetas: etiquetas, titulos: titulos, series: series, paso: paso };
  }
  function promedioMs(lista, desdeCampo) {
    var r = lista.filter(function (t) { return t.resuelto_en && t[desdeCampo]; }).map(function (t) { return new Date(t.resuelto_en) - new Date(t[desdeCampo]); });
    return r.length ? r.reduce(function (a, b) { return a + b; }, 0) / r.length : null;
  }
  function contar(lista, campo, orden) {
    return orden.map(function (k) { return { k: k, v: lista.filter(function (t) { return t[campo] === k; }).length }; });
  }

  function selectorRango() {
    var ops = [['7', '7 días'], ['30', '30 días'], ['90', '90 días'], ['todo', 'Todo']];
    return '<div class="selector-rango" role="group" aria-label="Periodo">' + ops.map(function (o) {
      return '<button type="button" data-rango="' + o[0] + '" class="' + (st.rango === o[0] ? 'activo' : '') + '" aria-pressed="' + (st.rango === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function enlazarRango(v, repintar) {
    $$('[data-rango]', v).forEach(function (b) { b.addEventListener('click', function () { st.rango = b.dataset.rango; repintar(); }); });
  }
  function kpi(etq, ic, valor, sub) {
    return '<div class="kpi"><div class="etiqueta">' + icono(ic, 14) + etq + '</div><div class="valor">' + valor + '</div>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div>';
  }
  function tarjetaGraf(id, titulo, sub, ancho) {
    return '<section class="card gcard' + (ancho ? ' ancho' : '') + '"><div class="card-head"><div><h3>' + titulo + '</h3>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' +
      '<button class="btn btn-terciario btn-sm alternar-tabla" data-alternar="' + id + '">' + icono('tabla', 16) + 'Ver tabla</button></div>' +
      '<div class="card-body"><div id="ley-' + id + '"></div><div id="g-' + id + '"></div><div id="t-' + id + '" class="oculto"></div></div></section>';
  }
  function enlazarAlternar(v) {
    $$('[data-alternar]', v).forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.dataset.alternar, g = $('#g-' + id, v), t = $('#t-' + id, v), l = $('#ley-' + id, v);
        var aTabla = t.classList.contains('oculto');
        t.classList.toggle('oculto', !aTabla); g.classList.toggle('oculto', aTabla); l.classList.toggle('oculto', aTabla);
        b.innerHTML = aTabla ? icono('barras', 16) + 'Ver gráfica' : icono('tabla', 16) + 'Ver tabla';
      });
    });
  }

  /* =================================================================
     Vista: Estadísticas generales
     ================================================================= */
  function vistaEstadisticas(v) {
    var desde = inicioRango(st.rango);
    var enR = st.tickets.filter(function (t) { return new Date(t.creado_en) >= desde; });
    var resEnR = st.tickets.filter(function (t) { return t.resuelto_en && new Date(t.resuelto_en) >= desde; });
    var cerradosDeR = enR.filter(function (t) { return !ABIERTO(t); });
    var abiertos = st.tickets.filter(ABIERTO);
    var sinAsig = abiertos.filter(function (t) { return !t.asignado_a; });
    var prom = promedioMs(resEnR, 'creado_en');

    v.innerHTML = '<div class="cab-pagina"><div><h1>Estadísticas generales</h1><p>Panorama del servicio desde el ' + S.fecha(desde.toISOString()) + '.</p></div>' + selectorRango() + '</div>' +
      '<div class="kpis">' +
        kpi('Recibidos', 'bitacora', S.num(enR.length), 'en el periodo') +
        kpi('Resueltos', 'exito', S.num(resEnR.length), 'cerrados en el periodo') +
        kpi('Tasa de resolución', 'indicadores', S.pct(cerradosDeR.length, enR.length).toLocaleString('es-MX') + '<small>%</small>', S.num(cerradosDeR.length) + ' de ' + S.num(enR.length) + ' recibidos') +
        kpi('Pendientes hoy', 'pendiente', S.num(abiertos.length), S.num(abiertos.filter(function (t) { return t.prioridad === 'critica'; }).length) + ' críticos') +
        kpi('Sin asignar', 'asignar', S.num(sinAsig.length), 'esperando responsable') +
        kpi('Tiempo promedio', 'reloj', S.duracion(prom), 'del registro a la resolución') +
      '</div>' +
      '<div class="graficas">' +
        tarjetaGraf('tend', 'Recibidos y resueltos', 'Tickets por ' + (serieTiempo(desde, []).paso === 7 ? 'semana' : 'día'), true) +
        tarjetaGraf('tipo', 'Por categoría', 'Tickets recibidos en el periodo') +
        tarjetaGraf('pri', 'Por prioridad', 'Tickets recibidos en el periodo') +
        tarjetaGraf('est', 'Por estado', 'Situación actual de los recibidos en el periodo') +
        tarjetaGraf('plat', 'Por plataforma web', 'De dónde llegan los reportes') +
        tarjetaGraf('equipo', 'Desempeño por integrante', 'Resueltos en el periodo y pendientes actuales', true) +
      '</div>';
    enlazarRango(v, function () { vistaEstadisticas(v); });
    enlazarAlternar(v);

    var colRes = 'var(--ok-c)', colRec = 'var(--info-c)';
    var serie = serieTiempo(desde, [
      { nombre: 'Recibidos', color: colRec, fechas: enR.map(function (t) { return t.creado_en; }) },
      { nombre: 'Resueltos', color: colRes, fechas: resEnR.map(function (t) { return t.resuelto_en; }) }
    ]);
    $('#ley-tend', v).innerHTML = G.leyenda(serie.series, true);
    G.lineas($('#g-tend', v), serie, { titulo: 'Recibidos y resueltos' });
    $('#t-tend', v).innerHTML = G.tablaDatos(['Periodo', 'Recibidos', 'Resueltos'], serie.titulos.map(function (e, i) { return [e, serie.series[0].valores[i], serie.series[1].valores[i]]; }));

    var porTipo = tiposTk(S.ORDEN_TIPOS_GRAF).map(function (k) { return { etiqueta: S.TIPOS[k].plural, valor: enR.filter(function (t) { return t.tipo === k; }).length, color: S.TIPOS[k].color }; });
    G.barrasH($('#g-tipo', v), porTipo, { titulo: 'Por categoría' });
    $('#t-tipo', v).innerHTML = G.tablaDatos(['Categoría', 'Tickets', '%'], porTipo.map(function (d) { return [d.etiqueta, d.valor, S.pct(d.valor, enR.length) + ' %']; }));

    var porPri = S.ORDEN_PRIORIDADES.slice().reverse().map(function (k) { return { etiqueta: S.PRIORIDADES[k].nombre, valor: enR.filter(function (t) { return t.prioridad === k; }).length, color: S.PRIORIDADES[k].color }; });
    G.barrasH($('#g-pri', v), porPri, { titulo: 'Por prioridad' });
    $('#t-pri', v).innerHTML = G.tablaDatos(['Prioridad', 'Tickets', '%'], porPri.map(function (d) { return [d.etiqueta, d.valor, S.pct(d.valor, enR.length) + ' %']; }));

    var porEst = S.ORDEN_ESTADOS.map(function (k) { return { etiqueta: S.ESTADOS[k].nombre, valor: enR.filter(function (t) { return t.estado === k; }).length, color: S.ESTADOS[k].color }; });
    G.barrasH($('#g-est', v), porEst, { titulo: 'Por estado' });
    $('#t-est', v).innerHTML = G.tablaDatos(['Estado', 'Tickets', '%'], porEst.map(function (d) { return [d.etiqueta, d.valor, S.pct(d.valor, enR.length) + ' %']; }));

    var plats = {};
    enR.forEach(function (t) { plats[t.plataforma] = (plats[t.plataforma] || 0) + 1; });
    var listaP = Object.keys(plats).map(function (k) { return { etiqueta: k, valor: plats[k] }; }).sort(function (a, b) { return b.valor - a.valor; });
    if (listaP.length > 6) { var otros = listaP.slice(5).reduce(function (s, x) { return s + x.valor; }, 0); listaP = listaP.slice(0, 5).concat([{ etiqueta: 'Otras', valor: otros }]); }
    listaP.forEach(function (d) { d.color = 'var(--v600)'; });
    if (listaP.length) G.barrasH($('#g-plat', v), listaP, { titulo: 'Por plataforma' }); else $('#g-plat', v).innerHTML = '<div class="vacio-estado">Sin datos en el periodo.</div>';
    $('#t-plat', v).innerHTML = G.tablaDatos(['Plataforma', 'Tickets'], listaP.map(function (d) { return [d.etiqueta, d.valor]; }));

    var filas = st.perfiles.map(function (p) {
      var res = resEnR.filter(function (t) { return t.asignado_a === p.id; }).length;
      var pen = abiertos.filter(function (t) { return t.asignado_a === p.id; }).length;
      return { etiqueta: nombreLista(p), res: res, pen: pen };
    }).filter(function (f) { return f.res + f.pen > 0; }).sort(function (a, b) { return (b.res + b.pen) - (a.res + a.pen); });
    var segs = function (f) { return [{ nombre: 'Resueltos', valor: f.res, color: colRes }, { nombre: 'Pendientes', valor: f.pen, color: colRec }]; };
    $('#ley-equipo', v).innerHTML = G.leyenda([{ nombre: 'Resueltos', color: colRes }, { nombre: 'Pendientes', color: colRec }]);
    if (filas.length) G.apiladasH($('#g-equipo', v), filas.map(function (f) { return { etiqueta: f.etiqueta, segmentos: segs(f) }; }), { titulo: 'Desempeño por integrante' });
    else $('#g-equipo', v).innerHTML = '<div class="vacio-estado">Aún no hay tickets asignados.</div>';
    $('#t-equipo', v).innerHTML = G.tablaDatos(['Integrante', 'Resueltos', 'Pendientes', '% resuelto'], filas.map(function (f) { return [f.etiqueta, f.res, f.pen, S.pct(f.res, f.res + f.pen) + ' %']; }));
  }

  /* =================================================================
     Vista: Desempeño personal (propio o de un integrante)
     ================================================================= */
  function metricasPersona(id, desde) {
    var suyos = st.tickets.filter(function (t) { return t.asignado_a === id; });
    var asigEnR = suyos.filter(function (t) { return new Date(t.asignado_en || t.creado_en) >= desde; });
    var resEnR = suyos.filter(function (t) { return t.resuelto_en && new Date(t.resuelto_en) >= desde; });
    var pend = suyos.filter(ABIERTO);
    return { suyos: suyos, asigEnR: asigEnR, resEnR: resEnR, pend: pend, prom: promedioMs(resEnR, 'asignado_en') };
  }

  function vistaPersona(v, id, propio) {
    var p = st.porId[id];
    if (!p) { v.innerHTML = '<div class="card vacio-estado">' + icono('perfil', 32) + '<b>Integrante no encontrado</b><a href="#/equipo">Volver al equipo</a></div>'; return; }
    var desde = inicioRango(st.rango), m = metricasPersona(id, desde);
    var totalHist = m.suyos.length, resHist = m.suyos.filter(function (t) { return !ABIERTO(t); }).length;

    v.innerHTML = '<div class="cab-pagina"><div style="display:flex;align-items:center;gap:14px">' +
        (propio ? '' : '<a class="btn btn-terciario btn-icono" href="#/equipo" aria-label="Volver al equipo">' + icono('regresar', 20) + '</a>') +
        S.avatar(p.nombre, 'lg') + '<div><h1>' + (propio ? 'Mi desempeño' : esc(p.nombre)) + '</h1><p>' + (propio ? esc(p.nombre) + ' · ' : '') + (p.rol === 'coordinador' ? 'Coordinador' : 'Agente') + (p.area ? ' · ' + esc(p.area) : '') + '</p></div></div>' +
        selectorRango() + '</div>' +
      '<div class="kpis">' +
        kpi('Asignados', 'asignar', S.num(m.asigEnR.length), 'en el periodo') +
        kpi('Resueltos', 'exito', S.num(m.resEnR.length), 'en el periodo') +
        kpi('Pendientes', 'pendiente', S.num(m.pend.length), S.num(m.pend.filter(function (t) { return t.estado === 'en_proceso'; }).length) + ' en proceso') +
        kpi('Tiempo promedio', 'reloj', S.duracion(m.prom), 'de la asignación a la resolución') +
      '</div>' +
      '<div class="graficas">' +
        '<section class="card gcard"><div class="card-head"><div><h3>Avance histórico</h3><p>Tickets resueltos sobre el total asignado</p></div></div>' +
          '<div class="card-body"><div class="anillo">' + G.anillo(resHist, totalHist, 'var(--ok-c)') +
          '<div class="leyenda-anillo"><span class="leyenda" style="margin:0"><span><i style="background:var(--ok-c)"></i>Resueltos: <b>' + S.num(resHist) + '</b></span></span>' +
          '<span class="leyenda" style="margin:0"><span><i style="background:var(--surface-2);border:1px solid var(--border-e)"></i>Pendientes: <b>' + S.num(totalHist - resHist) + '</b></span></span>' +
          '<span class="nota">Total asignado: ' + S.num(totalHist) + '</span></div></div></div></section>' +
        tarjetaGraf('ptipo', 'Por categoría', 'Resueltos en el periodo y pendientes actuales') +
        tarjetaGraf('ptend', 'Asignados y resueltos', 'Evolución en el periodo', true) +
      '</div>' +
      '<section class="card"><div class="card-head"><h3>' + icono('checklist', 20) + (propio ? 'Mis pendientes' : 'Pendientes de ' + esc(p.nombre.split(' ')[0])) + '</h3><span class="cuenta-num">' + m.pend.length + '</span></div><div id="p-tabla"></div></section>';
    enlazarRango(v, function () { vistaPersona(v, id, propio); });
    enlazarAlternar(v);

    var colRes = 'var(--ok-c)', colAsig = 'var(--info-c)';
    var filas = tiposTk(S.ORDEN_TIPOS_GRAF).map(function (k) {
      return { etiqueta: S.TIPOS[k].plural, segmentos: [
        { nombre: 'Resueltos', valor: m.resEnR.filter(function (t) { return t.tipo === k; }).length, color: colRes },
        { nombre: 'Pendientes', valor: m.pend.filter(function (t) { return t.tipo === k; }).length, color: colAsig }] };
    });
    $('#ley-ptipo', v).innerHTML = G.leyenda([{ nombre: 'Resueltos', color: colRes }, { nombre: 'Pendientes', color: colAsig }]);
    G.apiladasH($('#g-ptipo', v), filas, { titulo: 'Por categoría' });
    $('#t-ptipo', v).innerHTML = G.tablaDatos(['Categoría', 'Resueltos', 'Pendientes'], filas.map(function (f) { return [f.etiqueta, f.segmentos[0].valor, f.segmentos[1].valor]; }));

    var serie = serieTiempo(desde, [
      { nombre: 'Asignados', color: colAsig, fechas: m.asigEnR.map(function (t) { return t.asignado_en || t.creado_en; }) },
      { nombre: 'Resueltos', color: colRes, fechas: m.resEnR.map(function (t) { return t.resuelto_en; }) }
    ]);
    $('#ley-ptend', v).innerHTML = G.leyenda(serie.series, true);
    G.lineas($('#g-ptend', v), serie, { titulo: 'Asignados y resueltos', alto: 220 });
    $('#t-ptend', v).innerHTML = G.tablaDatos(['Periodo', 'Asignados', 'Resueltos'], serie.titulos.map(function (e, i) { return [e, serie.series[0].valores[i], serie.series[1].valores[i]]; }));

    pintarTabla($('#p-tabla', v), ordenar(m.pend, 'prioridad'));
  }

  /* =================================================================
     Vista: Equipo
     ================================================================= */
  function vistaEquipo(v) {
    var desde = inicioRango(st.rango);
    v.innerHTML = '<div class="cab-pagina"><div><h1>Equipo</h1><p>Carga de trabajo y resultados de cada integrante. Selecciona una tarjeta para ver sus gráficas.</p></div>' +
      '<div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center">' +
        (esCoord() ? '<button type="button" class="btn btn-primario" id="btn-integrante">' + icono('nuevo', 18) + 'Nuevo integrante</button>' : '') +
        selectorRango() + '</div></div>' +
      '<div class="miembros">' + st.perfiles.slice().sort(function (a, b) { return (b.activo - a.activo) || a.nombre.localeCompare(b.nombre); }).map(function (p) {
        var m = metricasPersona(p.id, desde);
        var tot = m.resEnR.length + m.pend.length;
        return '<article class="card miembro" data-persona="' + p.id + '" tabindex="0"' + (p.activo ? '' : ' style="opacity:.6"') + '>' +
          '<div class="cab">' + S.avatar(p.nombre, 'lg') + '<div style="flex:1;min-width:0"><b>' + esc(p.nombre) + '</b><small>' + (p.usuario ? '<span class="mono">' + esc(p.usuario) + '</span> · ' : '') + (p.rol === 'coordinador' ? 'Coordinador' : 'Agente') + (p.activo ? '' : ' · inactivo') + '</small></div>' +
          (esCoord() ? '<button class="btn btn-terciario btn-icono btn-sm" data-editar-persona="' + p.id + '" aria-label="Administrar ' + esc(p.nombre) + '">' + icono('ajustes', 18) + '</button>' : '') + '</div>' +
          '<div class="nums"><div><b>' + m.asigEnR.length + '</b><small>Asignados</small></div><div><b>' + m.resEnR.length + '</b><small>Resueltos</small></div><div><b>' + m.pend.length + '</b><small>Pendientes</small></div></div>' +
          '<div style="display:flex;align-items:center;gap:8px"><div class="barra-progreso" style="flex:1"><i style="width:' + S.pct(m.resEnR.length, tot) + '%"></i></div><span class="nota">' + S.pct(m.resEnR.length, tot) + ' % resuelto</span></div>' +
        '</article>';
      }).join('') + '</div>';
    enlazarRango(v, function () { vistaEquipo(v); });
    var bi = $('#btn-integrante', v);
    if (bi) bi.addEventListener('click', modalNuevoIntegrante);
  }

  function generarClave() {
    var c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', r = new Uint32Array(12), s = '';
    crypto.getRandomValues(r);
    for (var i = 0; i < r.length; i++) s += c.charAt(r[i] % c.length);
    return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
  }

  function campoClave(id, etiqueta, ayuda) {
    return '<div class="campo"><label for="' + id + '">' + etiqueta + '</label>' +
      '<div style="display:flex;gap:8px"><input class="input mono" id="' + id + '" type="text" minlength="8" maxlength="72" autocomplete="new-password" spellcheck="false" required style="flex:1">' +
      '<button type="button" class="btn btn-secundario" data-generar="' + id + '">' + icono('actualizar', 18) + 'Generar</button></div>' +
      (ayuda ? '<small class="nota">' + ayuda + '</small>' : '') + '</div>';
  }

  function enlazarGenerar(m) {
    $$('[data-generar]', m).forEach(function (b) {
      b.addEventListener('click', function () { var i = $('#' + b.dataset.generar, m); i.value = generarClave(); i.focus(); i.select(); });
    });
  }

  function modalNuevoIntegrante() {
    var dominio = window.SAGA_CONFIG.DOMINIO_USUARIOS;
    var m = modal('<div class="modal-head"><h3>' + icono('equipo', 20) + ' Nuevo integrante</h3><button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar">' + icono('cerrar', 20) + '</button></div>' +
      '<form id="f-integrante"><div class="modal-body">' +
        '<div class="campo"><label for="ni-nombre">Nombre completo</label><input class="input" id="ni-nombre" maxlength="100" required autofocus>' +
          '<small class="nota">Nombres y apellidos. De aquí sale su usuario, por ejemplo j.ramirez.</small></div>' +
        '<div class="campo"><label for="ni-email">Correo</label><input class="input" id="ni-email" type="' + (dominio ? 'text' : 'email') + '" maxlength="120" required autocomplete="off" spellcheck="false" placeholder="' + (dominio ? 'usuario' : 'nombre@dominio.com') + '">' +
          '<small class="nota">Con este correo inicia sesión la primera vez.</small></div>' +
        '<div class="fila"><div class="campo"><label for="ni-area">Área</label><input class="input" id="ni-area" maxlength="100" value="' + esc(st.yo.area || '') + '"></div>' +
        '<div class="campo"><label for="ni-rol">Rol</label><select class="select" id="ni-rol"><option value="agente">Agente</option><option value="coordinador">Coordinador</option></select></div></div>' +
        campoClave('ni-pass', 'Contraseña inicial', 'Mínimo 8 caracteres. Compártela en persona o por un canal seguro.') +
      '</div><div class="modal-foot"><button type="button" class="btn btn-terciario" data-cerrar>Cancelar</button><button class="btn btn-primario" type="submit">' + icono('guardar', 18) + 'Crear integrante</button></div></form>', { ancho: 520 });
    $('#ni-pass', m).value = generarClave();
    enlazarGenerar(m);
    $('#f-integrante', m).addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = $('button[type="submit"]', m);
      var d = { nombre: $('#ni-nombre', m).value.trim(), email: $('#ni-email', m).value.trim(), area: $('#ni-area', m).value.trim(), rol: $('#ni-rol', m).value, password: $('#ni-pass', m).value };
      btn.disabled = true;
      try {
        var nuevoId = await API.crearUsuario(d);
        await cargarDatos();
        d.usuario = (st.porId[nuevoId] || {}).usuario;
        m.cerrar(); pintarVistaBase(true);
        modalCredenciales(d);
      } catch (ex) { S.aviso('No se pudo crear el integrante', ex.message, 'critico'); btn.disabled = false; }
    });
  }

  function modalCredenciales(d) {
    var texto = 'Gestor de Tickets S.A.G.A.\n' + location.href.split('#')[0].replace(/app\.html.*$/, '') + '\nPrimer acceso, con tu correo: ' + d.email + (d.usuario ? '\nDespués, con tu usuario: ' + d.usuario : '') + '\nContraseña: ' + d.password;
    var m = modal('<div class="modal-head"><h3>' + icono('exito', 20) + ' Integrante creado</h3><button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar">' + icono('cerrar', 20) + '</button></div>' +
      '<div class="modal-body">' +
        '<p style="margin:0"><b>' + esc(d.nombre) + '</b> ya puede iniciar sesión como ' + (d.rol === 'coordinador' ? 'coordinador' : 'agente') + '. Estos son sus datos de acceso:</p>' +
        '<pre class="mono" style="margin:0;padding:12px;border-radius:8px;background:var(--surface-2);white-space:pre-wrap;word-break:break-all">' + esc(texto) + '</pre>' +
        '<p class="nota" style="margin:0">La contraseña no se vuelve a mostrar. Si se pierde, puedes asignar una nueva desde el botón de ajustes del integrante.</p>' +
      '</div><div class="modal-foot"><button type="button" class="btn btn-secundario" id="cp-cred">' + icono('copiar', 18) + 'Copiar datos</button><button type="button" class="btn btn-primario" data-cerrar>Listo</button></div>', { ancho: 500 });
    $('#cp-cred', m).addEventListener('click', function () {
      navigator.clipboard.writeText(texto).then(function () { S.aviso('Datos copiados'); }, function () { S.aviso('No se pudo copiar', 'Selecciona el texto y cópialo manualmente.', 'aviso'); });
    });
  }

  function modalPersona(id) {
    var p = st.porId[id];
    var m = modal('<div class="modal-head"><h3>Administrar integrante</h3><button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar">' + icono('cerrar', 20) + '</button></div>' +
      '<form id="f-persona"><div class="modal-body">' +
        '<div class="campo"><label for="pp-nombre">Nombre</label><input class="input" id="pp-nombre" value="' + esc(p.nombre) + '" maxlength="100" required autofocus></div>' +
        (p.usuario === undefined ? '' : '<div class="campo"><label for="pp-usuario">Usuario</label><input class="input mono" id="pp-usuario" value="' + esc(p.usuario) + '" maxlength="60" autocomplete="off" autocapitalize="none" spellcheck="false">' +
          '<small class="nota">Con él inicia sesión. Déjalo vacío para generarlo a partir del nombre.</small></div>') +
        '<div class="campo"><label for="pp-area">Área</label><input class="input" id="pp-area" value="' + esc(p.area || '') + '" maxlength="100"></div>' +
        '<div class="fila"><div class="campo"><label for="pp-rol">Rol</label><select class="select" id="pp-rol"><option value="agente"' + (p.rol === 'agente' ? ' selected' : '') + '>Agente</option><option value="coordinador"' + (p.rol === 'coordinador' ? ' selected' : '') + '>Coordinador</option></select></div>' +
        '<div class="campo"><label for="pp-act">Estado</label><select class="select" id="pp-act"><option value="1"' + (p.activo ? ' selected' : '') + '>Activo</option><option value="0"' + (!p.activo ? ' selected' : '') + '>Inactivo (sin acceso)</option></select></div></div>' +
        '<p class="nota" style="margin:0">Correo: <span class="mono">' + esc(p.email) + '</span></p>' +
        '<details id="pp-clave-box"><summary style="cursor:pointer;font-weight:600">' + icono('llave', 16) + ' Asignar nueva contraseña</summary>' +
          '<div style="display:grid;gap:12px;margin-top:12px">' + campoClave('pp-clave', 'Nueva contraseña', 'Se aplica al instante. Compártela por un canal seguro.') +
          '<div><button type="button" class="btn btn-secundario" id="pp-clave-ok">' + icono('candado', 18) + 'Cambiar contraseña</button></div></div></details>' +
      '</div><div class="modal-foot"><button type="button" class="btn btn-terciario" data-cerrar>Cancelar</button><button class="btn btn-primario" type="submit">' + icono('guardar', 18) + 'Guardar</button></div></form>', { ancho: 480 });
    $('#pp-clave', m).required = false; $('#pp-clave', m).removeAttribute('minlength');
    enlazarGenerar(m);
    $('#pp-clave-ok', m).addEventListener('click', async function () {
      var b = this, clave = $('#pp-clave', m).value;
      if (clave.length < 8) { S.aviso('Contraseña muy corta', 'Debe tener al menos 8 caracteres.', 'aviso'); return; }
      b.disabled = true;
      try {
        await API.cambiarContrasena(id, clave);
        m.cerrar();
        modalCredenciales({ nombre: p.nombre, email: p.email, usuario: p.usuario, rol: p.rol, password: clave });
      } catch (ex) { S.aviso('No se pudo cambiar la contraseña', ex.message, 'critico'); b.disabled = false; }
    });
    $('#f-persona', m).addEventListener('submit', async function (e) {
      e.preventDefault();
      var c = { nombre: $('#pp-nombre', m).value.trim(), area: $('#pp-area', m).value.trim(), rol: $('#pp-rol', m).value, activo: $('#pp-act', m).value === '1' };
      var usr = $('#pp-usuario', m);
      if (usr && usr.value.trim() !== p.usuario) c.usuario = usr.value.trim();
      if (id === st.yo.id && (c.rol !== 'coordinador' || !c.activo) && !confirm('Vas a quitarte el rol de coordinador o desactivarte. ¿Continuar?')) return;
      try {
        await API.actualizarPerfil(id, c);
        await cargarDatos(); pintarMenuUsuario();
        m.cerrar(); pintarVistaBase(true); S.aviso('Integrante actualizado', c.nombre);
      } catch (ex) { S.aviso('No se pudo guardar', ex.message, 'critico'); }
    });
  }

  function modalMiPerfil() {
    var p = st.yo;
    var m = modal('<div class="modal-head"><h3>Mi perfil</h3><button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar">' + icono('cerrar', 20) + '</button></div>' +
      '<form id="f-yo"><div class="modal-body">' +
        '<div style="display:flex;align-items:center;gap:12px">' + S.avatar(p.nombre, 'lg') + '<div><b>' + esc(p.nombre) + '</b><div class="nota">' + (p.usuario ? 'Usuario: <span class="mono">' + esc(p.usuario) + '</span> · ' : '') + esc(p.email) + ' · ' + (p.rol === 'coordinador' ? 'Coordinador' : 'Agente') + '</div></div></div>' +
        '<div class="campo"><label for="yo-nombre">Nombre</label><input class="input" id="yo-nombre" value="' + esc(p.nombre) + '" maxlength="100" required autofocus></div>' +
        '<div class="campo"><label for="yo-area">Área</label><input class="input" id="yo-area" value="' + esc(p.area || '') + '" maxlength="100"></div>' +
      '</div><div class="modal-foot"><button type="button" class="btn btn-terciario" data-cerrar>Cancelar</button><button class="btn btn-primario" type="submit">' + icono('guardar', 18) + 'Guardar</button></div></form>', { ancho: 460 });
    $('#f-yo', m).addEventListener('submit', async function (e) {
      e.preventDefault();
      try {
        await API.actualizarPerfil(p.id, { nombre: $('#yo-nombre', m).value.trim(), area: $('#yo-area', m).value.trim() });
        await cargarDatos(); pintarMenuUsuario(); m.cerrar(); pintarVistaBase(true); S.aviso('Perfil actualizado');
      } catch (ex) { S.aviso('No se pudo guardar', ex.message, 'critico'); }
    });
  }

  function avisoAtencion() {
    return st.errAtencion ? '<div class="alerta aviso" style="box-shadow:none;margin-bottom:16px">' + icono('advertencia', 20) + '<div><b>Falta actualizar la base de datos</b><p>' + esc(st.errAtencion) + '</p></div></div>' : '';
  }
  function normalizar(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function primerNombre(id) { return (nombreDe(id) || '').split(' ')[0]; }

  /* =================================================================
     Vista: Chats en vivo
     ================================================================= */
  function vistaChats(v, idSel) {
    var sel = idSel ? st.convs.filter(function (c) { return c.id === idSel; })[0] : null;
    var notif = window.Notification && Notification.permission === 'default';
    v.innerHTML = '<div class="cab-pagina"><div><h1>Chats en vivo</h1><p>Personas que pidieron hablar con un colaborador desde el asistente. Mientras esperan, ven el mensaje «se resolverá a la brevedad».</p></div>' +
      (notif ? '<button class="btn btn-secundario btn-sm" id="ch-notif">' + icono('avisos', 16) + 'Avisarme aunque esté en otra pestaña</button>' : '') + '</div>' +
      avisoAtencion() + '<div id="ch-apagado"></div>' +
      '<div class="chats' + (sel ? ' con-sel' : '') + '"><aside class="card ch-lista" id="ch-lista" aria-label="Conversaciones"></aside>' +
      '<section class="card ch-panel" id="ch-panel"></section></div>';
    pintarChatVivo();
    var bn = $('#ch-notif', v);
    if (bn) bn.addEventListener('click', function () { Notification.requestPermission().then(function () { bn.remove(); }); });

    function pintarLista() {
      var grupos = [
        ['esperando', 'En espera', st.convs.filter(ESPERANDO).sort(function (a, b) { return a.creado_en > b.creado_en ? 1 : -1; })],
        ['activa', 'En curso', st.convs.filter(function (c) { return c.estado === 'activa'; })],
        ['cerrada', 'Cerradas', st.convs.filter(function (c) { return c.estado === 'cerrada'; }).slice(0, 30)]
      ];
      $('#ch-lista', v).innerHTML = grupos.map(function (g) {
        return '<div class="ch-grupo"><div class="etiqueta">' + g[1] + ' <span class="cuenta-num">' + g[2].length + '</span></div>' +
          (g[2].length ? g[2].map(function (c) {
            var E = S.ESTADOS_CHAT[c.estado];
            return '<a class="ch-it' + (sel && sel.id === c.id ? ' activo' : '') + (c.estado === 'esperando' ? ' espera' : '') + '" href="#/chats/' + encodeURIComponent(c.id) + '">' +
              S.avatar(c.nombre) + '<span class="txt"><b>' + esc(c.nombre) + '</b><small>' + esc(c.asunto || 'Sin asunto') + '</small>' +
              '<small class="ch-meta"><i class="punto" style="background:' + E.color + '"></i>' + (c.estado === 'esperando' ? 'Espera ' + S.relativo(c.creado_en) : c.estado === 'activa' ? 'Con ' + esc(primerNombre(c.atendida_por) || '…') : S.relativo(c.cerrado_en || c.actualizado_en)) +
              ' · ' + S.TIPOS[c.tipo].nombre + '</small></span></a>';
          }).join('') : '<p class="nota" style="padding:4px 12px 10px;margin:0">' + (g[0] === 'esperando' ? 'Nadie está esperando.' : 'Sin conversaciones.') + '</p>');
      }).join('') + '</div>';
    }

    var ultimoId = 0, tPoll = null, mensajes = [];
    function pintarCab() {
      var c = sel, E = S.ESTADOS_CHAT[c.estado], tk = c.ticket_id ? st.tickets.filter(function (t) { return t.id === c.ticket_id; })[0] : null;
      $('#ch-cab', v).innerHTML =
        '<a class="btn btn-terciario btn-icono btn-sm ch-volver" href="#/chats" aria-label="Volver a la lista">' + icono('regresar', 20) + '</a>' +
        S.avatar(c.nombre, 'lg') + '<div class="quien"><b>' + esc(c.nombre) + '</b><small>' + [c.area, c.plataforma].filter(Boolean).map(esc).join(' · ') + '</small></div>' +
        '<span class="chip"><i class="punto" style="background:' + E.color + '"></i>' + E.nombre + (c.estado === 'activa' && c.atendida_por ? ' · ' + esc(primerNombre(c.atendida_por)) : '') + '</span>' +
        '<div class="ch-acc">' +
          (c.estado === 'esperando' ? '<button class="btn btn-primario btn-sm" data-ch="tomar">' + icono('asignar', 16) + 'Tomar</button>' : '') +
          (tk ? '<a class="btn btn-secundario btn-sm" href="#/ticket/' + tk.id + '">' + icono('bitacora', 16) + tk.folio + '</a>' :
            '<button class="btn btn-secundario btn-sm" data-ch="ticket">' + icono('nuevo', 16) + 'Crear ticket</button>') +
          (c.estado !== 'cerrada' ? '<button class="btn btn-terciario btn-sm" data-ch="cerrar">' + icono('cancelado', 16) + 'Cerrar chat</button>' : '') +
        '</div>';
      var f = $('#ch-form', v), ta = $('#ch-txt', v);
      ta.disabled = c.estado === 'cerrada';
      ta.placeholder = c.estado === 'cerrada' ? 'La conversación está cerrada.' : 'Escribe tu respuesta… (Enter envía, Mayús+Enter salto de línea)';
      $('button', f).disabled = c.estado === 'cerrada';
      var rr = $('#ch-rapidas', v); if (rr) rr.hidden = c.estado === 'cerrada';
    }
    // Respuestas rápidas: {saludo}, {persona} (quien escribe) y {yo} (quien responde)
    var RAPIDAS = CFG.RESPUESTAS_RAPIDAS || [];
    function textoRapido(plantilla) {
      var h = +new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: CFG.ZONA_HORARIA }).format(new Date());
      var saludo = h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches';
      var yo = String(st.yo.nombre || st.yo.usuario || '').trim();
      var persona = String(sel.nombre || '').trim().split(/\s+/)[0];
      return plantilla.replace(/\{saludo\}/g, saludo).replace(/\{persona\}/g, persona).replace(/\{yo\}/g, yo);
    }
    function burbuja(m) {
      if (m.autor === 'sistema') return '<div class="ch-msg sistema"><span>' + esc(m.texto) + '</span></div>';
      var mio = m.autor === 'miembro' && m.autor_id === st.yo.id, quien = m.autor === 'usuario' ? sel.nombre : (nombreDe(m.autor_id) || 'Colaborador');
      return '<div class="ch-msg ' + (m.autor === 'usuario' ? 'usuario' : 'miembro') + (mio ? ' mio' : '') + '">' + (mio ? '' : S.avatar(quien)) +
        '<div><div class="ch-burb">' + esc(m.texto) + '</div><small>' + (mio ? 'Tú' : esc(quien.split(' ')[0])) + ' · ' + horaCorta(new Date(m.creado_en)) + '</small></div></div>';
    }
    async function cargarMensajes() {
      if (!sel) return;
      try {
        var ms = await API.mensajes(sel.id);
        var nuevos = ms.filter(function (m) { return m.id > ultimoId; });
        if (!nuevos.length) return;
        var cont = $('#ch-msgs', v); if (!cont) return;
        var abajo = cont.scrollHeight - cont.scrollTop - cont.clientHeight < 80 || ultimoId === 0;
        if (ultimoId === 0) cont.innerHTML = '';
        cont.insertAdjacentHTML('beforeend', nuevos.map(burbuja).join(''));
        mensajes = ms; ultimoId = ms[ms.length - 1].id; pintarInact();
        if (abajo) cont.scrollTop = cont.scrollHeight;
      } catch (e) { S.aviso('No se pudieron cargar los mensajes', e.message, 'critico'); }
    }
    function pintarPanel() {
      var p = $('#ch-panel', v);
      if (!sel) {
        p.innerHTML = '<div class="vacio-estado" style="height:100%">' + icono('chat', 36) + '<b>Selecciona una conversación</b><span>Las que están en espera aparecen primero. Al escribir el primer mensaje la tomas a tu cargo.</span></div>';
        return;
      }
      p.innerHTML = '<header class="ch-cab" id="ch-cab"></header>' +
        (sel.resumen ? '<details class="ch-resumen"' + (sel.estado === 'esperando' ? ' open' : '') + '><summary>' + icono('bitacora', 16) + 'Resumen que preparó el asistente</summary><pre>' + esc(sel.resumen) + '</pre></details>' : '') +
        '<div class="ch-msgs" id="ch-msgs" role="log" aria-live="polite"><div class="cargando" style="padding:16px">' + icono('actualizar', 18, 'spin') + '</div></div>' +
        '<div class="ch-inact" id="ch-inact" aria-live="polite"></div>' +
        (RAPIDAS.length ? '<div class="ch-rapidas" id="ch-rapidas" role="toolbar" aria-label="Respuestas rápidas">' + RAPIDAS.map(function (r, i) {
          return '<button type="button" class="ch-rapida" data-rapida="' + i + '" title="' + esc(textoRapido(r.texto)) + '">' + esc(r.titulo) + '</button>';
        }).join('') + '</div>' : '') +
        '<form class="ch-form" id="ch-form"><label class="sr" for="ch-txt">Mensaje</label><textarea class="textarea" id="ch-txt" rows="2" maxlength="2000"></textarea>' +
        '<button class="btn btn-primario" type="submit" aria-label="Enviar">' + icono('enviar', 18) + '<span>Enviar</span></button></form>';
      pintarCab();
      var ta = $('#ch-txt', v);
      var rr = $('#ch-rapidas', v);
      if (rr) rr.addEventListener('click', function (e) {
        var b = e.target.closest('[data-rapida]'); if (!b) return;
        var t = textoRapido(RAPIDAS[+b.dataset.rapida].texto), previo = ta.value.replace(/\s+$/, '');
        ta.value = previo ? previo + ' ' + t : t;
        ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
      });
      ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#ch-form', v).requestSubmit(); } });
      $('#ch-form', v).addEventListener('submit', async function (e) {
        e.preventDefault();
        var txt = ta.value.trim(); if (!txt) return;
        var b = $('button', this); b.disabled = true;
        try {
          await API.enviarMensaje(sel.id, txt);
          ta.value = '';
          await refrescarConv(); await cargarMensajes();
        } catch (ex) { S.aviso('No se pudo enviar', ex.message, 'critico'); }
        b.disabled = sel.estado === 'cerrada'; ta.focus();
      });
      p.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-ch]'); if (!b) return;
        var acc = b.dataset.ch;
        if (acc === 'ticket') return modalTicketDesdeChat(sel, mensajes, async function () { await refrescarConv(); await cargarMensajes(); });
        if (acc === 'cerrar' && !confirm('¿Cerrar la conversación con ' + sel.nombre + '? Verá que el chat terminó.')) return;
        b.disabled = true;
        try {
          if (acc === 'tomar') {
            await API.actualizarConversacion(sel.id, { estado: 'activa', atendida_por: st.yo.id });
          } else if (acc === 'cerrar') {
            await API.enviarMensaje(sel.id, 'El colaborador cerró la conversación.', 'sistema');
            await API.actualizarConversacion(sel.id, { estado: 'cerrada' });
          }
          await refrescarConv(); await cargarMensajes();
        } catch (ex) { S.aviso('No se pudo completar', ex.message, 'critico'); b.disabled = false; }
      });
      cargarMensajes().then(function () { if (sel.estado !== 'cerrada') ta.focus(); });
    }
    // Aviso del tiempo que le queda a la persona para contestar (el equipo no tiene límite)
    var ultIntento = 0;
    function pintarInact() {
      var el = $('#ch-inact', v); if (!el || !sel) return;
      var charla = mensajes.filter(function (m) { return m.autor !== 'sistema'; }), ult = charla[charla.length - 1];
      if (sel.estado !== 'activa' || !ult) { el.innerHTML = ''; el.className = 'ch-inact'; return; }
      var quien = esc(sel.nombre.split(' ')[0]);
      if (ult.autor === 'usuario') { el.className = 'ch-inact'; el.innerHTML = icono('reloj', 14) + quien + ' espera tu respuesta. Tú no tienes límite de tiempo.'; return; }
      // Cuenta desde la primera respuesta del equipo que la persona no ha contestado: escribir otra vez no la reinicia
      var iU = -1; charla.forEach(function (m, i) { if (m.autor === 'usuario') iU = i; });
      var resta = (CFG.CHAT_INACTIVIDAD_MIN || 5) * 60000 - (Date.now() - new Date(charla[iU + 1].creado_en).getTime());
      if (resta > 0) {
        var s = Math.ceil(resta / 1000);
        el.className = 'ch-inact' + (s <= 60 ? ' urgente' : '');
        el.innerHTML = icono('reloj', 14) + 'Esperando a ' + quien + '. Si no contesta en <b>' + Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2) + '</b>, el chat se cerrará por inactividad.';
      } else {
        el.className = 'ch-inact urgente'; el.innerHTML = icono('reloj', 14) + 'Cerrando por inactividad…';
        if (Date.now() - ultIntento > 20000) {
          ultIntento = Date.now();
          API.cerrarChatsInactivos().catch(function () {}).then(function () { return refrescarConv(); }).then(cargarMensajes);
        }
      }
    }

    async function refrescarConv() {
      var cs = await API.conversaciones().catch(function () { return null; });
      if (cs) st.convs = cs;
      if (sel) sel = st.convs.filter(function (c) { return c.id === sel.id; })[0] || sel;
      pintarMenu(); pintarLista(); if (sel) pintarCab();
      revisarChatsEnEspera();
    }

    pintarLista();
    pintarPanel();
    if (idSel && !sel) S.aviso('Conversación no encontrada', 'Puede que se haya eliminado.', 'aviso');
    // Respaldo por si se pierde el canal en tiempo real
    if (sel) tPoll = setInterval(function () { if (!document.hidden) { cargarMensajes(); } }, 5000);
    var tInact = sel ? setInterval(pintarInact, 1000) : null;
    v._refrescar = function (tablas) {
      if (sel) sel = st.convs.filter(function (c) { return c.id === sel.id; })[0] || sel;
      pintarLista(); if (sel) { pintarCab(); if (!tablas || tablas.conversacion_mensajes || tablas.conversaciones || API.modo === 'demo') cargarMensajes(); }
    };
    v._salir = function () { clearInterval(tPoll); clearInterval(tInact); };
  }

  function modalTicketDesdeChat(c, mensajes, alTerminar) {
    var charla = mensajes.filter(function (m) { return m.autor !== 'sistema'; }).map(function (m) {
      return (m.autor === 'usuario' ? c.nombre.split(' ')[0] : (primerNombre(m.autor_id) || 'Colaborador')) + ': ' + m.texto;
    }).join('\n');
    var cuerpo = (c.resumen ? c.resumen + '\n\n' : '') + (charla ? '— Conversación —\n' + charla : '');
    if (cuerpo.length < 5) cuerpo = 'Caso atendido por chat en vivo.';
    var m = modal('<div class="modal-head"><h3>' + icono('nuevo', 20) + ' Ticket desde el chat</h3><button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar">' + icono('cerrar', 20) + '</button></div>' +
      '<form id="f-chtk"><div class="modal-body">' +
        '<div class="fila"><div class="campo"><label for="ct-tipo">Categoría</label><select class="select" id="ct-tipo">' + S.TIPOS_TICKET.map(function (k) { return '<option value="' + k + '"' + (c.tipo === k ? ' selected' : '') + '>' + S.TIPOS[k].nombre + '</option>'; }).join('') + '</select></div>' +
        '<div class="campo"><label for="ct-pri">Prioridad</label><select class="select" id="ct-pri">' + S.ORDEN_PRIORIDADES.map(function (k) { return '<option value="' + k + '"' + (k === 'media' ? ' selected' : '') + '>' + S.PRIORIDADES[k].nombre + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="campo"><label for="ct-asunto">Asunto</label><input class="input" id="ct-asunto" maxlength="120" value="' + esc(c.asunto || 'Atención por chat · ' + c.nombre) + '" required autofocus></div>' +
        '<div class="campo"><label for="ct-msg">Detalle</label><textarea class="textarea" id="ct-msg" maxlength="2000" style="min-height:180px">' + esc(cuerpo.slice(0, 2000)) + '</textarea></div>' +
        '<label class="check"><input type="checkbox" id="ct-mio" checked> Asignármelo</label>' +
      '</div><div class="modal-foot"><button type="button" class="btn btn-terciario" data-cerrar>Cancelar</button><button class="btn btn-primario" type="submit">' + icono('guardar', 18) + 'Crear ticket</button></div></form>', { ancho: 600 });
    $('#f-chtk', m).addEventListener('submit', async function (e) {
      e.preventDefault();
      var b = $('button[type=submit]', m); b.disabled = true;
      try {
        var asunto = $('#ct-asunto', m).value.trim(), msg = $('#ct-msg', m).value.trim();
        if (asunto.length < 3 || msg.length < 5) throw new Error('Escribe un asunto (mín. 3) y un detalle (mín. 5 caracteres).');
        var d = { tipo: $('#ct-tipo', m).value, prioridad: $('#ct-pri', m).value, asunto: asunto, mensaje: msg,
          solicitante_nombre: c.nombre, solicitante_area: c.area || '', plataforma: c.plataforma || 'Otra', navegador: '', pagina_origen: 'Chat en vivo' };
        if ($('#ct-mio', m).checked) d.asignado_a = st.yo.id;
        var t = await API.crearTicketInterno(d, null);
        st.tickets.unshift(t);
        await API.actualizarConversacion(c.id, { ticket_id: t.id });
        await API.enviarMensaje(c.id, 'Se generó el ticket ' + t.folio + ' para dar seguimiento a tu caso.', 'sistema');
        m.cerrar(); S.aviso('Ticket creado', t.folio + ' · ' + t.asunto);
        if (alTerminar) alTerminar(t);
      } catch (ex) { S.aviso('No se pudo crear el ticket', ex.message, 'critico'); b.disabled = false; }
    });
  }

  /* =================================================================
     Vista: Comunidad (foro de ideas y opiniones)
     ================================================================= */
  function participantes(p) {
    var ids = [];
    (p.respuestas || []).forEach(function (r) { if (r.autor_id && ids.indexOf(r.autor_id) < 0) ids.push(r.autor_id); });
    return ids;
  }
  function ultimaActividad(p) {
    return (p.respuestas || []).reduce(function (m, r) { return r.creado_en > m ? r.creado_en : m; }, p.creado_en);
  }
  function iconoPub(p) {
    var E = S.ESTADOS_COMUNIDAD[p.estado] || S.ESTADOS_COMUNIDAD.abierta;
    return '<span class="foro-ic" style="--c:' + E.color + '" title="' + esc(E.nombre) + '">' + icono(p.fijada ? 'fijar' : E.icono, 18) + '</span>';
  }

  function vistaComunidad(v) {
    var f = st.com;
    var cuenta = { todos: st.pubs.length };
    S.TIPOS_COMUNIDAD.forEach(function (k) { cuenta[k] = st.pubs.filter(function (p) { return p.tipo === k; }).length; });
    var o = function (val, t, sel) { return '<option value="' + val + '"' + (sel === val ? ' selected' : '') + '>' + t + '</option>'; };
    v.innerHTML = '<div class="cab-pagina"><div><h1>Comunidad</h1><p>Ideas de mejora y opiniones que llegan desde el formulario público. Coméntalas con el equipo: no son tickets.</p></div></div>' +
      avisoAtencion() +
      '<section class="card">' +
        '<div class="foro-barra">' +
          '<div class="seg-tabs" role="tablist">' +
            [['todos', 'Todas'], ['sugerencia', 'Ideas de mejora'], ['opinion', 'Opiniones']].map(function (x) {
              return '<button type="button" role="tab" data-com-tipo="' + x[0] + '" aria-selected="' + (f.tipo === x[0]) + '" class="' + (f.tipo === x[0] ? 'activo' : '') + '">' + x[1] + ' <span>' + cuenta[x[0]] + '</span></button>';
            }).join('') + '</div>' +
          '<div class="barra-filtros" style="margin:0;flex:1">' +
            '<div class="input-icono">' + icono('buscar', 18) + '<input class="input" data-com="q" type="search" placeholder="Buscar en la comunidad…" value="' + esc(f.q) + '" aria-label="Buscar publicaciones"></div>' +
            '<select class="select" data-com="estado" aria-label="Estado">' + o('', 'Todos los estados', f.estado) + S.ORDEN_ESTADOS_COMUNIDAD.map(function (k) { return o(k, S.ESTADOS_COMUNIDAD[k].nombre, f.estado); }).join('') + '</select>' +
            '<select class="select" data-com="orden" aria-label="Ordenar">' + o('actividad', 'Actividad reciente', f.orden) + o('recientes', 'Más recientes', f.orden) + o('respuestas', 'Más comentadas', f.orden) + o('vistas', 'Más vistas', f.orden) + '</select>' +
          '</div>' +
        '</div>' +
        '<div id="foro"></div>' +
      '</section>';
    $$('[data-com-tipo]', v).forEach(function (b) { b.addEventListener('click', function () { f.tipo = b.dataset.comTipo; vistaComunidad(v); }); });
    $$('[data-com]', v).forEach(function (el) {
      var t;
      el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', function () { f[el.dataset.com] = el.value; clearTimeout(t); t = setTimeout(pintarForo, 150); });
    });
    function pintarForo() {
      var q = normalizar(f.q).trim();
      var lista = st.pubs.filter(function (p) {
        if (f.tipo !== 'todos' && p.tipo !== f.tipo) return false;
        if (f.estado && p.estado !== f.estado) return false;
        if (q) { var txt = [p.asunto, p.mensaje, p.autor_nombre, p.autor_area, p.plataforma].join(' '); txt = normalizar(txt); if (txt.indexOf(q) < 0) return false; }
        return true;
      });
      var clave = { actividad: ultimaActividad, recientes: function (p) { return p.creado_en; }, respuestas: function (p) { return (p.respuestas || []).length; }, vistas: function (p) { return p.vistas || 0; } }[f.orden] || ultimaActividad;
      lista.sort(function (a, b) { return (b.fijada - a.fijada) || (clave(b) > clave(a) ? 1 : clave(b) < clave(a) ? -1 : 0); });
      var cont = $('#foro', v);
      if (!lista.length) { cont.innerHTML = '<div class="vacio-estado">' + icono('opinion', 32) + '<b>' + (st.pubs.length ? 'Sin publicaciones con estos filtros' : 'Aún no hay publicaciones') + '</b><span>Las ideas y opiniones del formulario público aparecerán aquí.</span></div>'; return; }
      cont.innerHTML = '<div class="tabla-wrap"><table class="tabla foro"><thead><tr><th class="c-ic"><span class="sr">Estado</span></th><th>Tema</th><th class="c-cat">Categoría</th><th class="num">Respuestas</th><th class="num c-vis">Vistas</th><th class="c-usr">Participantes</th><th class="c-fecha">Actividad</th></tr></thead><tbody>' +
        lista.map(function (p) {
          var T = S.TIPOS[p.tipo], parts = participantes(p), n = (p.respuestas || []).length;
          return '<tr data-pub="' + p.id + '" tabindex="0"' + (p.fijada ? ' class="fijada"' : '') + '>' +
            '<td class="c-ic">' + iconoPub(p) + '</td>' +
            '<td><div class="foro-tema"><b>' + esc(p.asunto) + '</b>' + (p.imagen_path ? ' <span class="clip" title="Incluye imagen">' + icono('imagen', 14) + '</span>' : '') +
              '<div class="foro-etq">' + S.chipEstadoCom(p.estado) + '<span class="foro-tag">' + esc(p.plataforma) + '</span><span class="nota">por ' + esc(p.autor_nombre) + (p.autor_area ? ' · ' + esc(p.autor_area) : '') + '</span></div></div></td>' +
            '<td class="c-cat"><span class="foro-cat" style="--c:' + T.color + '">' + icono(T.icono, 14) + T.nombre + '</span></td>' +
            '<td class="num"><b>' + n + '</b></td>' +
            '<td class="num c-vis">' + S.num(p.vistas || 0) + '</td>' +
            '<td class="c-usr"><span class="pila-av">' + (parts.length ? parts.slice(0, 4).map(function (id) { return S.avatar(nombreDe(id) || '?'); }).join('') + (parts.length > 4 ? '<span class="avatar vacio">+' + (parts.length - 4) + '</span>' : '') : '<span class="nota">—</span>') + '</span></td>' +
            '<td class="c-fecha" title="' + esc(S.fechaHora(ultimaActividad(p))) + '">' + S.relativo(ultimaActividad(p)) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="nota" style="padding:12px 20px">' + S.num(lista.length) + ' de ' + S.num(st.pubs.length) + ' publicaciones</div>';
    }
    pintarForo();
    v._refrescar = function () { pintarMenu(); pintarForo(); };
  }

  async function vistaPublicacion(v, id) {
    var p = st.pubs.filter(function (x) { return x.id === id; })[0];
    if (!p) { v.innerHTML = '<div class="card vacio-estado">' + icono('opinion', 32) + '<b>Publicación no encontrada</b><a href="#/comunidad">Volver a la comunidad</a></div>'; return; }
    if (!st.vistasPub[id]) { st.vistasPub[id] = true; API.verPublicacion(id).catch(function () {}); }
    var T = S.TIPOS[p.tipo];
    v.innerHTML = '<div class="cab-pagina"><div style="display:flex;align-items:center;gap:14px"><a class="btn btn-terciario btn-icono" href="#/comunidad" aria-label="Volver a la comunidad">' + icono('regresar', 20) + '</a>' +
        '<div><div class="etiqueta" style="color:' + T.color + ';display:flex;align-items:center;gap:6px">' + icono(T.icono, 16) + T.nombre + (p.fijada ? ' · Fijada' : '') + '</div><h1 style="font-size:24px;line-height:30px">' + esc(p.asunto) + '</h1></div></div></div>' +
      '<div class="pub">' +
        '<article class="card pub-post">' +
          '<header>' + S.avatar(p.autor_nombre, 'lg') + '<div><b>' + esc(p.autor_nombre) + '</b><small>' + [p.autor_area, p.plataforma].filter(Boolean).map(esc).join(' · ') + ' · ' + esc(S.fechaHora(p.creado_en)) + '</small></div>' + S.chipEstadoCom(p.estado) + '</header>' +
          '<div class="det-mensaje">' + esc(p.mensaje) + '</div>' +
          (p.imagen_path ? '<div id="pub-img"><div class="cargando" style="padding:16px">' + icono('actualizar', 18, 'spin') + 'Cargando imagen…</div></div>' : '') +
          '<footer class="nota">' + icono('ver', 14) + ' ' + S.num(p.vistas || 0) + ((p.vistas || 0) === 1 ? ' vista' : ' vistas') + ' · ' + icono('opinion', 14) + ' <span id="pub-n">' + (p.respuestas || []).length + '</span> ' + ((p.respuestas || []).length === 1 ? 'respuesta' : 'respuestas') + '</footer>' +
        '</article>' +
        (esCoord() ? '<aside class="card pub-admin"><div class="card-head"><h3>' + icono('ajustes', 18) + 'Moderación</h3></div><div class="card-body" style="display:grid;gap:12px">' +
          '<div class="campo"><label for="pub-est">Estado</label><select class="select" id="pub-est">' + S.ORDEN_ESTADOS_COMUNIDAD.map(function (k) { return '<option value="' + k + '"' + (p.estado === k ? ' selected' : '') + '>' + S.ESTADOS_COMUNIDAD[k].nombre + '</option>'; }).join('') + '</select></div>' +
          '<button class="btn btn-secundario" data-pubacc="fijar">' + icono('fijar', 18) + (p.fijada ? 'Desfijar' : 'Fijar arriba') + '</button>' +
          '<button class="btn btn-terciario" data-pubacc="eliminar" style="color:var(--crit-t)">' + icono('eliminar', 18) + 'Eliminar publicación</button>' +
        '</div></aside>' : '') +
        '<section class="card pub-resp"><div class="card-head"><h3>' + icono('opinion', 18) + 'Conversación del equipo</h3></div>' +
          '<div class="card-body"><div id="pub-lista" class="pub-lista"><div class="cargando">' + icono('actualizar', 18, 'spin') + '</div></div>' +
          '<form id="pub-form" class="pub-form"><label class="sr" for="pub-txt">Tu respuesta</label>' + S.avatar(st.yo.nombre) +
            '<textarea class="textarea" id="pub-txt" maxlength="2000" placeholder="Comparte tu opinión, propuesta o avance…"></textarea>' +
            '<button class="btn btn-primario" type="submit">' + icono('enviar', 18) + 'Responder</button></form></div></section>' +
      '</div>';

    async function pintarRespuestas() {
      try {
        var rs = await API.respuestas(id);
        $('#pub-n', v) && ($('#pub-n', v).textContent = rs.length);
        $('#pub-lista', v).innerHTML = rs.length ? rs.map(function (r) {
          var n = nombreDe(r.autor_id) || 'Integrante', puede = esCoord() || r.autor_id === st.yo.id;
          return '<div class="pub-r">' + S.avatar(n) + '<div class="cuerpo"><div><b>' + esc(n) + '</b> <small title="' + esc(S.fechaHora(r.creado_en)) + '">' + S.relativo(r.creado_en) + '</small>' +
            (puede ? '<button class="btn btn-terciario btn-icono btn-sm" data-borrar-resp="' + r.id + '" aria-label="Borrar respuesta">' + icono('eliminar', 16) + '</button>' : '') + '</div>' +
            '<div class="burbuja">' + esc(r.texto) + '</div></div></div>';
        }).join('') : '<p class="nota" style="margin:0">Nadie ha respondido todavía. Sé el primero en comentar.</p>';
      } catch (e) { $('#pub-lista', v).innerHTML = '<span class="nota">' + esc(e.message) + '</span>'; }
    }
    $('#pub-form', v).addEventListener('submit', async function (e) {
      e.preventDefault();
      var ta = $('#pub-txt', v), txt = ta.value.trim(); if (!txt) return;
      var b = $('button', this); b.disabled = true;
      try { await API.responder(id, txt); ta.value = ''; await pintarRespuestas(); st.pubs = await API.publicaciones(); pintarMenu(); }
      catch (ex) { S.aviso('No se pudo responder', ex.message, 'critico'); }
      b.disabled = false;
    });
    $('.pub', v).addEventListener('click', async function (e) {
      var br = e.target.closest('[data-borrar-resp]');
      if (br) {
        if (!confirm('¿Borrar esta respuesta?')) return;
        try { await API.eliminarRespuesta(+br.dataset.borrarResp); await pintarRespuestas(); } catch (ex) { S.aviso('No se pudo borrar', ex.message, 'critico'); }
        return;
      }
      var b = e.target.closest('[data-pubacc]'); if (!b) return;
      try {
        if (b.dataset.pubacc === 'fijar') { await API.actualizarPublicacion(id, { fijada: !p.fijada }); S.aviso(p.fijada ? 'Publicación desfijada' : 'Publicación fijada'); }
        else if (b.dataset.pubacc === 'eliminar') {
          if (!confirm('¿Eliminar la publicación «' + p.asunto + '» y sus respuestas?')) return;
          await API.eliminarPublicacion(p); S.aviso('Publicación eliminada');
          st.pubs = st.pubs.filter(function (x) { return x.id !== id; }); location.hash = '#/comunidad'; return;
        }
        st.pubs = await API.publicaciones(); pintarMenu(); vistaPublicacion(v, id);
      } catch (ex) { S.aviso('No se pudo completar', ex.message, 'critico'); }
    });
    var se = $('#pub-est', v);
    if (se) se.addEventListener('change', async function () {
      try { await API.actualizarPublicacion(id, { estado: se.value }); S.aviso('Estado: ' + S.ESTADOS_COMUNIDAD[se.value].nombre); st.pubs = await API.publicaciones(); pintarMenu(); vistaPublicacion(v, id); }
      catch (ex) { S.aviso('No se pudo cambiar el estado', ex.message, 'critico'); }
    });
    v._refrescar = function (tablas) { pintarMenu(); if (!tablas || tablas.comunidad_respuestas || API.modo === 'demo') pintarRespuestas(); };
    pintarRespuestas();
    if (p.imagen_path) {
      try {
        var url = await API.urlImagen(p.imagen_path), c = $('#pub-img', v);
        if (c) { c.innerHTML = url ? '<img class="det-img" src="' + esc(url) + '" alt="Imagen adjunta">' : '<span class="nota">La imagen ya no está disponible.</span>'; var im = $('img', c); if (im) im.addEventListener('click', function () { modalImagen(url); }); }
      } catch (e) { var c2 = $('#pub-img', v); if (c2) c2.innerHTML = '<span class="nota">' + esc(e.message) + '</span>'; }
    }
  }

  /* =================================================================
     Compartir el formulario público
     ================================================================= */
  function modalCompartir() {
    var base = location.href.split('#')[0].replace(/app\.html.*$/, '') + 'reportar.html';
    var m = modal('<div class="modal-head"><h3>' + icono('vincular', 20) + ' Formulario público de reportes</h3><button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar">' + icono('cerrar', 20) + '</button></div>' +
      '<div class="modal-body">' +
        '<p style="margin:0;color:var(--tx-2)">Cualquier persona puede enviar reportes con este enlace, sin iniciar sesión. Agrega <span class="mono">?origen=</span> para registrar automáticamente desde qué plataforma llega.</p>' +
        '<div class="campo"><label for="c-origen">Plataforma de origen</label><select class="select" id="c-origen">' + CFG.PLATAFORMAS.filter(function (p) { return p !== 'Otra'; }).map(function (p) { return '<option>' + esc(p) + '</option>'; }).join('') + '</select></div>' +
        '<div class="campo"><label for="c-url">Enlace</label><div style="display:flex;gap:8px"><input class="input mono" id="c-url" readonly style="font-size:12.5px"><button class="btn btn-secundario" data-copiar="c-url">' + icono('copiar', 18) + 'Copiar</button></div></div>' +
        '<div class="campo"><label for="c-html">Código para el botón «Sugerencias» de la otra plataforma</label><textarea class="textarea mono" id="c-html" readonly style="font-size:12px;min-height:96px"></textarea>' +
          '<div style="display:flex;justify-content:flex-end"><button class="btn btn-secundario btn-sm" data-copiar="c-html">' + icono('copiar', 16) + 'Copiar código</button></div></div>' +
        '<a class="btn btn-primario" id="c-abrir" target="_blank" rel="noopener">' + icono('enviar', 18) + 'Abrir formulario</a>' +
      '</div>', { ancho: 600 });
    var act = function () {
      var url = base + '?origen=' + encodeURIComponent($('#c-origen', m).value);
      $('#c-url', m).value = url; $('#c-abrir', m).href = url;
      $('#c-html', m).value = '<a href="' + url + '" target="_blank" rel="noopener">Sugerencias</a>';
    };
    $('#c-origen', m).addEventListener('change', act); act();
    $$('[data-copiar]', m).forEach(function (b) { b.addEventListener('click', function () { navigator.clipboard.writeText($('#' + b.dataset.copiar, m).value).then(function () { S.aviso('Copiado al portapapeles'); }); }); });
  }

  /* =================================================================
     Eventos globales (delegación)
     ================================================================= */
  function eventosGlobales() {
    $('#btn-nuevo').addEventListener('click', modalNuevo);
    $('#btn-chat-vivo').addEventListener('click', alternarChatVivo);
    $('#btn-menu').addEventListener('click', function () { $('#nav-lateral').classList.toggle('abierta'); });
    var bg = $('#buscar-global'), tb;
    bg.addEventListener('input', function () {
      clearTimeout(tb);
      tb = setTimeout(function () {
        st.filtros.q = bg.value; st.filtros.estado = bg.value ? 'todos' : 'abiertos';
        if (!/^#\/(tickets|tablero)?$/.test(st.rutaBase)) location.hash = '#/tickets'; else pintarVistaBase();
      }, 220);
    });

    document.addEventListener('click', async function (e) {
      var u = e.target.closest('#btn-usuario'), desp = $('#desp-usuario');
      if (u) { var ab = desp.classList.toggle('oculto'); u.setAttribute('aria-expanded', String(!ab)); return; }
      if (desp && !e.target.closest('#desp-usuario')) desp.classList.add('oculto');

      if (e.target.closest('[data-noabrir]')) {
        var be = e.target.closest('[data-cambiar-estado]');
        if (be) {
          be.disabled = true;
          try {
            var tq = st.tickets.filter(function (x) { return x.id === +be.dataset.cambiarEstado; })[0];
            if (tq && !(await resumenAlResolver(tq, be.dataset.valor))) { be.disabled = false; return; }
            var n = await API.actualizarTicket(+be.dataset.cambiarEstado, { estado: be.dataset.valor });
            st.tickets = st.tickets.map(function (x) { return x.id === n.id ? n : x; });
            S.aviso('Estado: ' + S.ESTADOS[n.estado].nombre, n.folio); pintarMenu(); pintarVistaBase(true);
          } catch (ex) { S.aviso('No se pudo actualizar', ex.message, 'critico'); be.disabled = false; }
        }
        return;
      }
      var tk = e.target.closest('[data-ticket]');
      if (tk && $('#vista').contains(tk)) { location.hash = '#/ticket/' + tk.dataset.ticket; return; }
      var pb = e.target.closest('tr[data-pub]');
      if (pb && $('#vista').contains(pb)) { location.hash = '#/comunidad/' + pb.dataset.pub; return; }
      var per = e.target.closest('[data-editar-persona]');
      if (per) { e.stopPropagation(); modalPersona(per.dataset.editarPersona); return; }
      var pr = e.target.closest('[data-persona]');
      if (pr) { location.hash = pr.dataset.persona === st.yo.id ? '#/mi-desempeno' : '#/equipo/' + pr.dataset.persona; return; }

      var a = e.target.closest('[data-acc]');
      if (!a || e.target.closest('.velo.lateral')) return;
      var acc = a.dataset.acc;
      if (acc === 'compartir') { e.preventDefault(); modalCompartir(); }
      else if (acc === 'perfil') modalMiPerfil();
      else if (acc === 'tema') { S.alternarTema(); pintarMenuUsuario(); pintarVistaBase(true); }
      else if (acc === 'salir') { await API.logout(); location.replace('index.html'); }
      else if (acc === 'reiniciar-demo') { if (confirm('¿Borrar los datos de demostración y volver a generarlos?')) { API.reiniciarDemo(); location.reload(); } }
      else if (acc === 'recargar') { await cargarDatos(); pintarVistaBase(true); S.aviso('Datos actualizados'); }
      else if (acc === 'mas-tablero') { st.limiteTablero += 48; pintarVistaBase(true); }
      else if (acc === 'mas-lista') { st.lista.limite += 100; pintarVistaBase(true); }
      else if (acc === 'csv') { var v = $('#vista'); if (v._exportar) v._exportar(); }
    });

    document.addEventListener('change', async function (e) {
      var s = e.target.closest('[data-asignar-rapido]');
      if (!s || !s.value) return;
      s.disabled = true;
      try {
        var n = await API.actualizarTicket(+s.dataset.asignarRapido, { asignado_a: s.value });
        st.tickets = st.tickets.map(function (x) { return x.id === n.id ? n : x; });
        S.aviso('Asignado a ' + nombreDe(n.asignado_a), n.folio); pintarMenu(); pintarVistaBase(true);
      } catch (ex) { S.aviso('No se pudo asignar', ex.message, 'critico'); s.disabled = false; s.value = ''; }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-ticket],[data-persona],tr[data-pub]')) e.target.click();
    });
    document.addEventListener('focusout', function () {
      setTimeout(function () { if (st.renderPendiente && !$('.velo') && !($('#vista').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) pintarVistaBase(true); }, 100);
    });
    var tr, ancho = window.innerWidth;
    window.addEventListener('resize', function () {
      clearTimeout(tr);
      tr = setTimeout(function () { if (Math.abs(window.innerWidth - ancho) > 30) { ancho = window.innerWidth; var vv = $('#vista').dataset.vista; if (/estadisticas|mi-desempeno|equipo/.test(vv)) pintarVistaBase(true); } }, 250);
    });
  }

  iniciar();
})();
