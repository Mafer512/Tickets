/* =====================================================================
   Capa de datos. Misma interfaz para Supabase y para el modo demo.
   ===================================================================== */
(function () {
  'use strict';
  var CFG = window.SAGA_CONFIG;
  var CON_SUPABASE = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);

  function normalizarUsuario(u) {
    u = String(u || '').trim().toLowerCase();
    if (u && u.indexOf('@') < 0 && CFG.DOMINIO_USUARIOS) u += CFG.DOMINIO_USUARIOS.charAt(0) === '@' ? CFG.DOMINIO_USUARIOS : '@' + CFG.DOMINIO_USUARIOS;
    return u;
  }
  // Misma regla que public.nombre_de_acceso en supabase/schema.sql
  function nombreDeAcceso(n) {
    return String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  }
  // Misma regla que public.generar_usuario en supabase/schema.sql (modo demostración)
  function generarUsuario(nombre, ocupado) {
    var grupos = [], iniciales = [], prefijo = '';
    nombreDeAcceso(nombre).split(' ').forEach(function (w) {
      w = w.replace(/[^a-z0-9.]/g, '');
      if (!w) return;
      if (['de', 'del', 'la', 'las', 'los', 'y', 'da', 'di', 'van', 'von'].indexOf(w) >= 0) { prefijo += w; return; }
      grupos.push(prefijo + w); iniciales.push(w.charAt(0)); prefijo = '';
    });
    var ops = [], n = grupos.length;
    if (n >= 2) {
      var ape = n >= 3 ? n - 2 : 1, apellido = grupos[ape].replace(/\./g, '').slice(0, 30), primero = grupos[0].replace(/\./g, '');
      if (apellido && primero) {
        ops.push(primero.charAt(0) + '.' + apellido);
        if (ape > 1) ops.push(iniciales.slice(0, ape).join('').replace(/\./g, '') + '.' + apellido);
        for (var i = 2; i <= Math.min(primero.length, 20); i++) ops.push(primero.slice(0, i) + '.' + apellido);
      }
    }
    if (!ops.length) {
      var b = (grupos[0] || '').replace(/\.+/g, '.').replace(/^\.|\.$/g, '').slice(0, 40).replace(/\.$/, '');
      ops.push(b.length >= 2 ? b : 'usuario');
    }
    for (var k = 0; k < ops.length; k++) if (!ocupado(ops[k])) return ops[k];
    for (var x = 2; ; x++) if (!ocupado(ops[0] + x)) return ops[0] + x;
  }
  var ERROR_NOMBRE = 'Usuario o contraseña incorrectos. Si es la primera vez que entras, usa tu correo.';
  function nombreArchivo(blob) {
    var ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
    return id + '.' + ext;
  }
  function errorLegible(e) {
    var m = (e && (e.message || e.error_description || e.msg)) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/Email not confirmed/i.test(m)) return 'El correo de este usuario aún no está confirmado.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'No hay conexión con el servidor. Revisa tu red e intenta de nuevo.';
    if (/row-level security|permission denied/i.test(m)) return 'No tienes permiso para realizar esta acción.';
    if (/schema cache|Could not find the (function|table)/i.test(m)) return 'La base de datos no está actualizada. Ejecuta de nuevo supabase/schema.sql en el SQL Editor de Supabase.';
    if (/check constraint/i.test(m)) return 'Algún dato no cumple con el formato permitido (revisa longitudes de asunto y mensaje).';
    return m;
  }

  // Canal de presencia: el gestor anuncia que hay colaboradores en línea
  var CANAL_PRESENCIA = 'saga-soporte-presencia';
  // Bucket público con las evidencias que el equipo comparte con el solicitante
  var BUCKET_EVIDENCIAS = 'evidencias';

  /* =================================================================
     Backend Supabase
     ================================================================= */
  function backendSupabase() {
    var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'saga-tickets-auth' }
    });
    var perfilActual = null;
    var cacheUrls = {};

    function chk(r) { if (r.error) throw new Error(errorLegible(r.error)); return r.data; }

    async function cargarPerfil(uid) {
      var p = chk(await sb.from('perfiles').select('*').eq('id', uid).maybeSingle());
      if (!p) throw new Error('Tu usuario no tiene perfil en el sistema. Pide al coordinador que ejecute el script de configuración.');
      if (!p.activo) { await sb.auth.signOut(); throw new Error('Tu usuario está desactivado. Contacta al coordinador.'); }
      perfilActual = p;
      return p;
    }

    async function subir(carpeta, blob) {
      var ruta = carpeta + '/' + nombreArchivo(blob);
      chk(await sb.storage.from(CFG.BUCKET).upload(ruta, blob, { contentType: blob.type, upsert: false }));
      return ruta;
    }

    return {
      modo: 'supabase',
      async login(usuario, pass) {
        // Primer acceso con correo; después también con el usuario (j.ramirez)
        var conCorreo = String(usuario || '').indexOf('@') >= 0;
        var correo = conCorreo ? normalizarUsuario(usuario) : chk(await sb.rpc('correo_de_acceso', { p_nombre: usuario }));
        if (!correo) throw new Error(ERROR_NOMBRE);
        var r = await sb.auth.signInWithPassword({ email: correo, password: pass });
        if (r.error && !conCorreo && /Invalid login credentials/i.test(r.error.message)) throw new Error(ERROR_NOMBRE);
        if (r.error) throw new Error(errorLegible(r.error));
        return cargarPerfil(r.data.user.id);
      },
      async logout() { perfilActual = null; await sb.auth.signOut(); },
      async sesion() {
        var r = await sb.auth.getSession();
        if (!r.data.session) return null;
        try { return await cargarPerfil(r.data.session.user.id); } catch (e) { return null; }
      },
      perfil: function () { return perfilActual; },
      async perfiles() { return chk(await sb.from('perfiles').select('*').order('nombre')); },
      async actualizarPerfil(id, cambios) {
        var p = chk(await sb.from('perfiles').update(cambios).eq('id', id).select().single());
        if (perfilActual && id === perfilActual.id) perfilActual = p;
        return p;
      },
      async crearUsuario(d) {
        return chk(await sb.rpc('crear_usuario', { p_email: normalizarUsuario(d.email), p_password: d.password, p_nombre: d.nombre, p_area: d.area || '', p_rol: d.rol || 'agente' }));
      },
      async cambiarContrasena(id, pass) {
        chk(await sb.rpc('cambiar_contrasena_usuario', { p_id: id, p_password: pass }));
      },
      async tickets() {
        return chk(await sb.from('tickets').select('*').order('creado_en', { ascending: false }).limit(5000));
      },
      async crearTicketInterno(d, imagen) {
        var ruta = imagen ? await subir('interno', imagen) : null;
        var fila = Object.assign({}, d, { imagen_path: ruta, origen: 'interno', creado_por: perfilActual.id });
        return chk(await sb.from('tickets').insert(fila).select().single());
      },
      // Devuelve { id, folio, token }
      async crearTicketPublico(d, imagen) {
        var ruta = imagen ? await subir('publico', imagen) : null;
        return chk(await sb.rpc('crear_ticket_publico', {
          p_tipo: d.tipo, p_prioridad: d.prioridad, p_asunto: d.asunto, p_mensaje: d.mensaje,
          p_nombre: d.solicitante_nombre, p_area: d.solicitante_area || '', p_plataforma: d.plataforma || 'Web',
          p_pagina: d.pagina_origen || '', p_navegador: d.navegador || '', p_imagen_path: ruta
        }));
      },
      async crearPublicacionPublica(d, imagen) {
        var ruta = imagen ? await subir('publico', imagen) : null;
        return chk(await sb.rpc('crear_publicacion_publica', {
          p_tipo: d.tipo, p_asunto: d.asunto, p_mensaje: d.mensaje, p_nombre: d.autor_nombre, p_area: d.autor_area || '',
          p_plataforma: d.plataforma || 'Web', p_navegador: d.navegador || '', p_imagen_path: ruta
        }));
      },
      async notaTicketPublico(folio, token, texto, resuelto) {
        chk(await sb.rpc('nota_ticket_publico', { p_folio: folio, p_token: token, p_texto: texto || '', p_resuelto: !!resuelto }));
      },

      /* ----- Chat en vivo: lado público (id + token) ----- */
      hayColaboradores() {
        return new Promise(function (res) {
          var ch = sb.channel(CANAL_PRESENCIA), hecho = false;
          var cuantos = function () { try { return Object.keys(ch.presenceState()).length; } catch (e) { return 0; } };
          var fin = function (v) { if (hecho) return; hecho = true; try { sb.removeChannel(ch); } catch (e) {} res(v); };
          ch.on('presence', { event: 'sync' }, function () { if (cuantos() > 0) fin(true); });
          ch.subscribe(function (s) {
            if (s === 'SUBSCRIBED') setTimeout(function () { fin(cuantos() > 0); }, 2500);
            if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') fin(false);
          });
          setTimeout(function () { fin(cuantos() > 0); }, 6000);
        });
      },
      async iniciarConversacion(d) {
        return chk(await sb.rpc('iniciar_conversacion', {
          p_tipo: d.tipo, p_nombre: d.nombre, p_area: d.area || '', p_plataforma: d.plataforma || 'Web', p_asunto: d.asunto || '',
          p_resumen: d.resumen || '', p_mensaje_inicial: d.mensaje_inicial || null, p_folio: d.folio || null, p_token_ticket: d.token_ticket || null
        }));
      },
      async enviarMensajePublico(id, token, texto) { return chk(await sb.rpc('enviar_mensaje_conversacion', { p_id: id, p_token: token, p_texto: texto })); },
      async leerConversacion(id, token, desde) { return chk(await sb.rpc('leer_conversacion', { p_id: id, p_token: token, p_desde: desde || 0 })); },
      async cerrarConversacionPublica(id, token) { chk(await sb.rpc('cerrar_conversacion_publica', { p_id: id, p_token: token })); },
      async cerrarChatsInactivos() { return chk(await sb.rpc('cerrar_chats_inactivos')); },
      // Interruptor general del chat en vivo: { activo, actualizado_en, por }
      async estadoChatEnVivo() { return chk(await sb.rpc('estado_chat_en_vivo')) || { activo: true }; },
      async cambiarChatEnVivo(activo) { chk(await sb.rpc('cambiar_chat_en_vivo', { p_activo: !!activo })); },
      async vincularTicketConversacion(id, token, folio, tokenTicket) {
        chk(await sb.rpc('vincular_ticket_conversacion', { p_id: id, p_token: token, p_folio: folio, p_token_ticket: tokenTicket }));
      },

      /* ----- Chat en vivo: lado del equipo ----- */
      async conversaciones() {
        return chk(await sb.from('conversaciones').select('*').order('actualizado_en', { ascending: false }).limit(300));
      },
      async mensajes(convId) {
        return chk(await sb.from('conversacion_mensajes').select('*').eq('conversacion_id', convId).order('id'));
      },
      async enviarMensaje(convId, texto, autor) {
        return chk(await sb.from('conversacion_mensajes').insert({ conversacion_id: convId, autor: autor || 'miembro', autor_id: perfilActual.id, texto: texto }).select().single());
      },
      async actualizarConversacion(id, cambios) {
        return chk(await sb.from('conversaciones').update(cambios).eq('id', id).select().single());
      },
      anunciarDisponible() {
        var ch = sb.channel(CANAL_PRESENCIA, { config: { presence: { key: 'm-' + Math.random().toString(36).slice(2, 10) } } });
        ch.subscribe(function (s) { if (s === 'SUBSCRIBED') ch.track({ en_linea: true }); });
        return function () { try { ch.untrack(); sb.removeChannel(ch); } catch (e) {} };
      },

      /* ----- Comunidad ----- */
      async publicaciones() {
        return chk(await sb.from('comunidad').select('*, comunidad_respuestas(autor_id, creado_en)').order('creado_en', { ascending: false }).limit(1000))
          .map(function (p) { p.respuestas = p.comunidad_respuestas || []; delete p.comunidad_respuestas; return p; });
      },
      async respuestas(pubId) {
        return chk(await sb.from('comunidad_respuestas').select('*').eq('publicacion_id', pubId).order('creado_en'));
      },
      async responder(pubId, texto) {
        return chk(await sb.from('comunidad_respuestas').insert({ publicacion_id: pubId, autor_id: perfilActual.id, texto: texto }).select().single());
      },
      async eliminarRespuesta(id) { chk(await sb.from('comunidad_respuestas').delete().eq('id', id)); },
      async actualizarPublicacion(id, cambios) {
        return chk(await sb.from('comunidad').update(cambios).eq('id', id).select().single());
      },
      async eliminarPublicacion(p) {
        chk(await sb.from('comunidad').delete().eq('id', p.id));
        if (p.imagen_path) await sb.storage.from(CFG.BUCKET).remove([p.imagen_path]);
      },
      async verPublicacion(id) { try { await sb.rpc('ver_publicacion', { p_id: id }); } catch (e) {} },
      async consultarFolio(folio) {
        var r = chk(await sb.rpc('consultar_folio', { p_folio: folio }));
        return r && r[0] || null;
      },
      // Seguimiento público: historial completo solo con clave o nombre del solicitante
      async seguimientoTicket(folio, token, nombre) {
        return chk(await sb.rpc('seguimiento_ticket', { p_folio: folio, p_token: token || null, p_nombre: nombre || null }));
      },
      async confirmarTicketPublico(folio, token, texto) {
        chk(await sb.rpc('confirmar_ticket_publico', { p_folio: folio, p_token: token, p_texto: texto || '' }));
      },
      urlEvidenciaPublica(ruta) { return ruta ? sb.storage.from(BUCKET_EVIDENCIAS).getPublicUrl(ruta).data.publicUrl : null; },
      async actualizarTicket(id, cambios) {
        return chk(await sb.from('tickets').update(cambios).eq('id', id).select().single());
      },
      async eliminarTicket(t) {
        var evid = (await sb.from('ticket_actividad').select('imagen_path, publico').eq('ticket_id', t.id).not('imagen_path', 'is', null)).data || [];
        chk(await sb.from('tickets').delete().eq('id', t.id));
        var priv = evid.filter(function (a) { return !a.publico; }).map(function (a) { return a.imagen_path; });
        var pub = evid.filter(function (a) { return a.publico; }).map(function (a) { return a.imagen_path; });
        if (t.imagen_path) priv.push(t.imagen_path);
        if (priv.length) await sb.storage.from(CFG.BUCKET).remove(priv);
        if (pub.length) await sb.storage.from(BUCKET_EVIDENCIAS).remove(pub);
      },
      async actividad(ticketId) {
        return chk(await sb.from('ticket_actividad').select('*').eq('ticket_id', ticketId).order('creado_en'));
      },
      // opc: { publico: visible para el solicitante, imagen: Blob de evidencia }
      async comentar(ticketId, texto, opc) {
        opc = opc || {};
        var ruta = null;
        if (opc.imagen) {
          if (opc.publico) {
            ruta = nombreArchivo(opc.imagen);
            chk(await sb.storage.from(BUCKET_EVIDENCIAS).upload(ruta, opc.imagen, { contentType: opc.imagen.type, upsert: false }));
          } else ruta = await subir('interno', opc.imagen);
        }
        return chk(await sb.from('ticket_actividad').insert({ ticket_id: ticketId, autor_id: perfilActual.id, tipo: 'comentario', texto: texto,
          publico: !!opc.publico, imagen_path: ruta }).select().single());
      },
      async urlEvidencia(a) {
        if (!a || !a.imagen_path) return null;
        return a.publico ? sb.storage.from(BUCKET_EVIDENCIAS).getPublicUrl(a.imagen_path).data.publicUrl : this.urlImagen(a.imagen_path);
      },
      async urlImagen(ruta) {
        if (!ruta) return null;
        var c = cacheUrls[ruta];
        if (c && c.exp > Date.now()) return c.url;
        var r = chk(await sb.storage.from(CFG.BUCKET).createSignedUrl(ruta, 3600));
        cacheUrls[ruta] = { url: r.signedUrl, exp: Date.now() + 50 * 60 * 1000 };
        return r.signedUrl;
      },
      // cb({ tabla, evento, nuevo, viejo })
      suscribir(cb) {
        var canal = sb.channel('saga-cambios');
        ['tickets', 'conversaciones', 'conversacion_mensajes', 'comunidad', 'comunidad_respuestas', 'ajustes'].forEach(function (t) {
          canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, function (p) {
            cb({ tabla: t, evento: p.eventType, nuevo: p.new, viejo: p.old });
          });
        });
        canal.subscribe();
        return function () { sb.removeChannel(canal); };
      }
    };
  }

  /* =================================================================
     Backend de demostración (localStorage) — imita las reglas del SQL
     ================================================================= */
  function backendDemo() {
    var K = { u: 'saga-demo-usuarios', t: 'saga-demo-tickets', a: 'saga-demo-actividad', s: 'saga-demo-sesion', img: 'saga-demo-img:',
      c: 'saga-demo-comunidad', cr: 'saga-demo-comunidad-resp', cv: 'saga-demo-conversaciones', cm: 'saga-demo-conv-mensajes', pres: 'saga-demo-presencia', aj: 'saga-demo-ajustes' };
    function leer(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
    function guardar(k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); }
      catch (e) { throw new Error('El almacenamiento del navegador está lleno (modo demo). Borra datos de demostración o usa imágenes más pequeñas.'); }
    }
    function espera(ms) { return new Promise(function (r) { setTimeout(r, ms || 150); }); }
    function ahora() { return new Date().toISOString(); }
    function uid() { return 'u-' + Math.random().toString(36).slice(2, 10); }

    sembrar();
    sembrarComunidad();
    var perfilActual = null;

    function folio(id, iso) { return 'TCK-' + new Date(iso).getFullYear() + '-' + String(id).padStart(5, '0'); }
    function log(ticketId, autor, tipo, texto, cuando, extra) {
      var a = leer(K.a, []);
      a.push(Object.assign({ id: a.reduce(function (m, x) { return Math.max(m, x.id); }, 0) + 1, ticket_id: ticketId, autor_id: autor, tipo: tipo, texto: texto,
        creado_en: cuando || ahora(), publico: false, imagen_path: null }, extra || {}));
      guardar(K.a, a);
    }
    function normalizarNombre(n) { return String(n || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').toLowerCase(); }
    function esCoord() { return perfilActual && perfilActual.rol === 'coordinador' && perfilActual.activo; }
    function requiereSesion() { if (!perfilActual) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.'); }

    function blobADataURL(blob) {
      return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(blob); });
    }
    async function guardarImagen(carpeta, blob) {
      if (!blob) return null;
      var small = await window.SAGA.comprimirImagen(blob, 1280, 0.78).catch(function () { return blob; });
      var ruta = carpeta + '/' + nombreArchivo(small);
      try { localStorage.setItem(K.img + ruta, await blobADataURL(small)); }
      catch (e) { throw new Error('La imagen es demasiado grande para el modo demostración.'); }
      return ruta;
    }

    function insertar(d, autor) {
      var ts = leer(K.t, []);
      var id = ts.reduce(function (m, t) { return Math.max(m, t.id); }, 0) + 1;
      var cuando = d.creado_en || ahora();
      var t = Object.assign({
        prioridad: 'media', solicitante_area: '', plataforma: 'Web', pagina_origen: '', navegador: '', imagen_path: null,
        asignado_a: null, asignado_por: null, asignado_en: null, resuelto_en: null, creado_por: null, origen: 'publico'
      }, d, { id: id, folio: folio(id, cuando), creado_en: cuando, actualizado_en: cuando, token_publico: 'tk-' + Math.random().toString(36).slice(2, 12) });
      t.estado = t.asignado_a ? 'asignado' : 'nuevo';
      if (t.asignado_a) { t.asignado_en = cuando; t.asignado_por = autor; }
      ts.push(t); guardar(K.t, ts);
      log(id, autor, 'creacion', t.origen === 'publico' ? 'Recibido desde ' + t.plataforma + ' (formulario público)' : 'Registrado internamente', cuando);
      return t;
    }

    function validar(d) {
      if (window.SAGA.TIPOS_TICKET.indexOf(d.tipo) < 0) throw new Error('Las ideas y opiniones se publican en la comunidad, no como ticket.');
      if (!d.asunto || d.asunto.trim().length < 3 || d.asunto.length > 120) throw new Error('El asunto debe tener entre 3 y 120 caracteres.');
      if (!d.mensaje || d.mensaje.trim().length < 5 || d.mensaje.length > 2000) throw new Error('El mensaje debe tener entre 5 y 2000 caracteres.');
      if (!d.solicitante_nombre || d.solicitante_nombre.trim().length < 2) throw new Error('Escribe el nombre de quien envía.');
    }

    function sembrar() {
      if (leer(K.u, null)) return;
      var usuarios = [
        { id: 'u-coord', email: 'coordinador', nombre: 'Mariana Fernández', area: 'Grupo de Soporte Digital', rol: 'coordinador', activo: true, pass: 'demo123' },
        { id: 'u-ana', email: 'agarcia', nombre: 'Ana García', area: 'Grupo de Soporte Digital', rol: 'agente', activo: true, pass: 'demo123' },
        { id: 'u-luis', email: 'lmartinez', nombre: 'Luis Martínez', area: 'Grupo de Soporte Digital', rol: 'agente', activo: true, pass: 'demo123' },
        { id: 'u-sofia', email: 'sramirez', nombre: 'Sofía Ramírez', area: 'Grupo de Soporte Digital', rol: 'agente', activo: true, pass: 'demo123' }
      ];
      usuarios.forEach(function (u) { u.creado_en = new Date(Date.now() - 90 * 864e5).toISOString(); });
      guardar(K.u, usuarios); guardar(K.t, []); guardar(K.a, []);

      var ejemplos = [
        ['incidencia', 'No carga el tablero de slots', 'Al entrar a Coordinación de Slots la página se queda en blanco después de iniciar sesión.', 'Coordinación de Slots'],
        ['consulta', '¿Cómo exporto el reporte mensual?', 'Necesito descargar en Excel el resumen de operaciones del mes pasado y no encuentro la opción.', 'Dirección de Operaciones'],
        ['consulta', '¿Qué código uso para una demora?', 'El vuelo llegó 40 minutos tarde y no sé qué código de demora capturar.', 'Conciliación'],
        ['incidencia', 'El contador de capturados no sube', 'Capturé la hora de recepción, pero el vuelo sigue apareciendo sin capturar.', 'Conciliación'],
        ['incidencia', 'Error al guardar bitácora', 'Al guardar la bitácora del turno nocturno aparece "Error 500" y se pierde la información.', 'Centro de Control'],
        ['consulta', 'Alta de usuario nuevo', 'Ingresó personal nuevo al área y requiere acceso a la plataforma.', 'Recursos Humanos'],
        ['consulta', 'No veo el botón de Cierre', 'Me pidieron hacer el cierre de pasajeros, pero no aparece el botón.', 'Dirección de Operaciones'],
        ['incidencia', 'Cifras de combustible duplicadas', 'En el módulo de combustibles los totales del día aparecen duplicados.', 'Combustibles'],
        ['incidencia', 'Tiempos de carga lentos', 'En horas pico la plataforma tarda bastante en responder.', 'Aviación General'],
        ['consulta', 'Permisos para editar carga', 'No puedo editar los registros de carga aunque mi jefe dice que debería poder.', 'Carga'],
        ['incidencia', 'No se puede importar el Excel', 'El archivo del itinerario marca error al importarlo.', 'Carga'],
        ['incidencia', 'La imagen del plano no se ve', 'El plano del aeródromo no se despliega en dispositivos móviles.', 'Ingeniería Civil']
      ];
      var plats = ['AIFA Operaciones', 'AIFA Operaciones', 'AIFA Operaciones', 'S.A.G.A.', 'Gestor de Tickets'];
      var nombres = ['Carlos Pérez', 'Laura Hernández', 'Jorge Díaz', 'Patricia López', 'Ricardo Torres', 'Elena Castillo', 'Miguel Ángel Ruiz', 'Diana Morales'];
      var pris = ['baja', 'media', 'media', 'alta', 'media', 'alta', 'critica', 'baja'];
      var agentes = ['u-ana', 'u-luis', 'u-sofia', 'u-coord'];
      var semilla = 7; function rnd() { semilla = (semilla * 9301 + 49297) % 233280; return semilla / 233280; }

      for (var i = 0; i < 64; i++) {
        var e = ejemplos[i % ejemplos.length];
        var diasAtras = Math.floor(Math.pow(rnd(), 1.3) * 60);
        var creado = new Date(Date.now() - diasAtras * 864e5 - Math.floor(rnd() * 10 * 36e5));
        var t = insertar({
          tipo: e[0], asunto: e[1], mensaje: e[2], solicitante_area: e[3], prioridad: pris[Math.floor(rnd() * pris.length)],
          solicitante_nombre: nombres[Math.floor(rnd() * nombres.length)], plataforma: plats[Math.floor(rnd() * plats.length)],
          navegador: rnd() > .3 ? 'Chrome · Windows · 1920×1080' : 'Safari · iOS · móvil · 390×844', creado_en: creado.toISOString()
        }, null);
        var r = rnd();
        if (diasAtras > 1 || r > .5) {
          var ag = agentes[Math.floor(rnd() * agentes.length)];
          var asignado = new Date(creado.getTime() + rnd() * 6 * 36e5);
          var cambios = { asignado_a: ag, asignado_por: 'u-coord', asignado_en: asignado.toISOString(), estado: 'asignado' };
          log(t.id, 'u-coord', 'asignacion', 'Asignado a ' + usuarios.filter(function (u) { return u.id === ag; })[0].nombre, cambios.asignado_en);
          var fin = r < .62 && diasAtras > 0 ? new Date(asignado.getTime() + (2 + rnd() * 70) * 36e5) : null;
          if (fin && fin < new Date()) {
            cambios.estado = rnd() > .15 ? 'resuelto' : 'cerrado';
            cambios.resuelto_en = fin.toISOString();
            log(t.id, ag, 'estado', 'Estado: asignado → ' + cambios.estado, cambios.resuelto_en);
          } else if (r > .8) {
            cambios.estado = 'en_proceso';
            log(t.id, ag, 'estado', 'Estado: asignado → en proceso', asignado.toISOString());
          }
          cambios.actualizado_en = (cambios.resuelto_en || cambios.asignado_en);
          var ts = leer(K.t, []);
          ts = ts.map(function (x) { return x.id === t.id ? Object.assign(x, cambios) : x; });
          guardar(K.t, ts);
        }
      }
    }

    function sembrarComunidad() {
      if (leer(K.c, null)) return;
      var hace = function (dias, horas) { return new Date(Date.now() - (dias * 24 + (horas || 0)) * 36e5).toISOString(); };
      var pubs = [
        ['sugerencia', 'Modo oscuro para el turno nocturno', 'Proponemos un modo oscuro para reducir el cansancio visual en el turno de noche.', 'Centro de Control', 'AIFA Operaciones', 'implementada', true, 41, 24],
        ['sugerencia', 'Filtro por aerolínea en Manifiestos', 'Sería útil filtrar la tabla por aerolínea sin tener que usar el embudo de cada columna.', 'Aviación Comercial', 'AIFA Operaciones', 'en_analisis', false, 18, 6],
        ['opinion', 'La nueva vista de Conciliación es más clara', 'El rediseño del menú principal facilita encontrar los módulos. Buen trabajo.', 'Ingeniería', 'AIFA Operaciones', 'abierta', false, 9, 3],
        ['sugerencia', 'Aviso por correo al asignar algo crítico', 'Que llegue un correo cuando se asigne una operación crítica a mi área.', 'Gestión Energética', 'S.A.G.A.', 'aceptada', false, 12, 10],
        ['opinion', 'En horas pico todo va lento', 'Entre 7 y 9 de la mañana la plataforma tarda en responder; cuesta capturar a tiempo.', 'Aviación General', 'AIFA Operaciones', 'abierta', false, 5, 1],
        ['sugerencia', 'Atajo para la fecha de ayer', 'Así como Ctrl + ; pone la fecha de hoy, un atajo para la de ayer ahorraría tiempo en el turno nocturno.', 'Conciliación', 'AIFA Operaciones', 'abierta', false, 2, 0]
      ];
      var resp = {
        0: [['u-coord', 'Ya quedó disponible en el menú de usuario. ¡Gracias por la idea!', 20], ['u-ana', 'Lo probé en el turno de noche y se nota mucho.', 19], ['u-luis', 'Funciona también en el celular.', 18]],
        1: [['u-luis', 'Lo revisamos con el equipo de Manifiestos; parece viable.', 5], ['u-coord', 'Lo pasamos a análisis.', 4]],
        2: [['u-sofia', '¡Gracias! Se lo compartimos al equipo de diseño.', 2]],
        3: [['u-coord', 'Aceptada. La incluiremos en la próxima versión.', 8]]
      };
      var lista = [], rs = [], rid = 1;
      pubs.forEach(function (p, i) {
        var creado = hace(p[8], 3);
        var r = (resp[i] || []).map(function (x) { return { id: rid++, publicacion_id: i + 1, autor_id: x[0], texto: x[1], creado_en: hace(x[2]) }; });
        rs = rs.concat(r);
        lista.push({ id: i + 1, tipo: p[0], asunto: p[1], mensaje: p[2], autor_nombre: ['Laura Hernández', 'Jorge Díaz', 'Patricia López', 'Ricardo Torres', 'Diana Morales', 'Miguel Ángel Ruiz'][i],
          autor_area: p[3], plataforma: p[4], navegador: 'Chrome · Windows', imagen_path: null, estado: p[5], fijada: p[6], vistas: p[7],
          creado_en: creado, actualizado_en: r.length ? r[r.length - 1].creado_en : creado });
      });
      guardar(K.c, lista); guardar(K.cr, rs); guardar(K.cv, []); guardar(K.cm, []);
    }

    function nombreCorto(id) { var u = leer(K.u, []).filter(function (x) { return x.id === id; })[0]; return u ? u.nombre.split(' ')[0] : null; }
    function conv(id, token) {
      var c = leer(K.cv, []).filter(function (x) { return x.id === id && (token === undefined || x.token === token); })[0];
      if (!c) throw new Error('Conversación no encontrada.');
      return c;
    }
    function guardarConv(c) { guardar(K.cv, leer(K.cv, []).map(function (x) { return x.id === c.id ? c : x; })); }
    function agregarMensaje(convId, autor, autorId, texto) {
      var ms = leer(K.cm, []);
      var m = { id: ms.reduce(function (a, x) { return Math.max(a, x.id); }, 0) + 1, conversacion_id: convId, autor: autor, autor_id: autorId || null, texto: String(texto).slice(0, 2000), creado_en: ahora() };
      ms.push(m); guardar(K.cm, ms);
      var c = conv(convId);
      c.actualizado_en = m.creado_en;
      if (autor === 'miembro') { if (c.estado === 'esperando') c.estado = 'activa'; if (!c.atendida_por) c.atendida_por = autorId; }
      guardarConv(c);
      return m;
    }
    function ticketPorFolio(folio, token) {
      return leer(K.t, []).filter(function (x) { return x.folio === String(folio || '').trim().toUpperCase() && x.token_publico === token; })[0];
    }

    function validarNombre(nombre) {
      if (nombreDeAcceso(nombre).length < 2) throw new Error('Escribe el nombre del integrante.');
    }
    // Devuelve el usuario pedido si es válido y está libre; vacío = generarlo
    function usuarioLibre(us, usuario, nombre, id) {
      var ocupado = function (x) { return us.some(function (u) { return u.id !== id && u.usuario === x; }); };
      var v = nombreDeAcceso(usuario);
      if (!v) return generarUsuario(nombre, ocupado);
      if (!/^[a-z0-9]+(\.[a-z0-9]+)*$/.test(v) || v.length < 2 || v.length > 60) throw new Error('El usuario solo puede llevar letras, números y puntos, por ejemplo j.ramirez.');
      if (ocupado(v)) throw new Error('El usuario ' + v + ' ya está ocupado. Elige otro o deja el campo vacío para generarlo.');
      return v;
    }
    // Datos de demostración guardados antes de que existiera el usuario
    function completarUsuarios() {
      var us = leer(K.u, []), falta = us.filter(function (u) { return !u.usuario; });
      falta.forEach(function (u) { u.usuario = usuarioLibre(us, '', u.nombre, u.id); });
      if (falta.length) guardar(K.u, us);
    }
    completarUsuarios();

    function sinPass(u) { var c = Object.assign({}, u); delete c.pass; return c; }

    return {
      modo: 'demo',
      async login(usuario, pass) {
        await espera(300);
        var conCorreo = String(usuario || '').indexOf('@') >= 0;
        var n = conCorreo ? String(usuario).trim().toLowerCase().split('@')[0] : nombreDeAcceso(usuario);
        var us = leer(K.u, []);
        var hallados = us.filter(function (p) { return conCorreo ? p.email === n : p.usuario === n && !p.primer_acceso; });
        if (!hallados.length && !conCorreo) hallados = us.filter(function (p) { return nombreDeAcceso(p.nombre) === n && !p.primer_acceso; });
        if (hallados.length > 1) throw new Error('Hay más de un integrante con ese nombre. Entra con tu usuario o tu correo.');
        var x = hallados[0];
        if (!x || x.pass !== pass) throw new Error(conCorreo ? 'Correo o contraseña incorrectos.' : ERROR_NOMBRE);
        if (!x.activo) throw new Error('Tu usuario está desactivado. Contacta al coordinador.');
        if (x.primer_acceso) { delete x.primer_acceso; guardar(K.u, us); }
        perfilActual = sinPass(x);
        try { sessionStorage.setItem(K.s, x.id); } catch (e) {}
        return perfilActual;
      },
      async logout() { perfilActual = null; try { sessionStorage.removeItem(K.s); } catch (e) {} },
      async sesion() {
        var id; try { id = sessionStorage.getItem(K.s); } catch (e) {}
        var x = id && leer(K.u, []).filter(function (p) { return p.id === id && p.activo; })[0];
        perfilActual = x ? sinPass(x) : null;
        return perfilActual;
      },
      perfil: function () { return perfilActual; },
      async perfiles() { requiereSesion(); return leer(K.u, []).map(sinPass); },
      async actualizarPerfil(id, cambios) {
        requiereSesion();
        if (!esCoord() && (id !== perfilActual.id || 'rol' in cambios || 'activo' in cambios || 'usuario' in cambios)) throw new Error('Solo el coordinador puede cambiar roles o activar/desactivar usuarios.');
        var us = leer(K.u, []), res;
        if ('nombre' in cambios) validarNombre(cambios.nombre);
        if ('usuario' in cambios) cambios = Object.assign({}, cambios, { usuario: usuarioLibre(us, cambios.usuario, cambios.nombre, id) });
        us = us.map(function (u) { if (u.id === id) { res = Object.assign(u, cambios); } return u; });
        guardar(K.u, us);
        if (id === perfilActual.id) perfilActual = sinPass(res);
        return sinPass(res);
      },
      async crearUsuario(d) {
        requiereSesion(); await espera(200);
        if (!esCoord()) throw new Error('Solo el coordinador puede dar de alta integrantes.');
        var email = String(d.email || '').trim().toLowerCase().split('@')[0];
        if (!email) throw new Error('El correo no es válido.');
        if (String(d.password || '').length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
        var us = leer(K.u, []);
        validarNombre(d.nombre);
        if (us.some(function (u) { return u.email === email; })) throw new Error('Ya existe un usuario con ese correo.');
        var id = 'u-' + Date.now().toString(36);
        us.push({ id: id, email: email, usuario: usuarioLibre(us, '', d.nombre, id), nombre: d.nombre.trim(), area: (d.area || '').trim(), rol: d.rol || 'agente', activo: true, primer_acceso: true, pass: d.password, creado_en: ahora() });
        guardar(K.u, us);
        return id;
      },
      async cambiarContrasena(id, pass) {
        requiereSesion();
        if (!esCoord()) throw new Error('Solo el coordinador puede cambiar contraseñas de otros integrantes.');
        if (String(pass || '').length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
        guardar(K.u, leer(K.u, []).map(function (u) { if (u.id === id) u.pass = pass; return u; }));
      },
      async tickets() {
        requiereSesion(); await espera(120);
        return leer(K.t, []).sort(function (a, b) { return b.creado_en < a.creado_en ? -1 : 1; });
      },
      async crearTicketInterno(d, imagen) {
        requiereSesion(); validar(d);
        if (d.asignado_a && !esCoord()) throw new Error('Solo el coordinador puede asignar tickets.');
        var ruta = await guardarImagen('interno', imagen);
        var t = insertar(Object.assign({}, d, { imagen_path: ruta, origen: 'interno', creado_por: perfilActual.id }), perfilActual.id);
        if (t.asignado_a) log(t.id, perfilActual.id, 'asignacion', 'Asignado a ' + (leer(K.u, []).filter(function (u) { return u.id === t.asignado_a; })[0] || {}).nombre);
        return t;
      },
      async crearTicketPublico(d, imagen) {
        await espera(400); validar(d);
        var ruta = await guardarImagen('publico', imagen);
        var t = insertar(Object.assign({}, d, { imagen_path: ruta, origen: 'publico', asignado_a: null }), null);
        return { id: t.id, folio: t.folio, token: t.token_publico };
      },
      async crearPublicacionPublica(d, imagen) {
        await espera(400);
        if (['sugerencia', 'opinion'].indexOf(d.tipo) < 0) throw new Error('Tipo de publicación no válido.');
        if (!d.asunto || d.asunto.trim().length < 3) throw new Error('El asunto debe tener al menos 3 caracteres.');
        if (!d.mensaje || d.mensaje.trim().length < 5) throw new Error('El mensaje debe tener al menos 5 caracteres.');
        var ruta = await guardarImagen('publico', imagen);
        var ps = leer(K.c, []), id = ps.reduce(function (m, p) { return Math.max(m, p.id); }, 0) + 1, cuando = ahora();
        ps.push({ id: id, tipo: d.tipo, asunto: d.asunto.trim(), mensaje: d.mensaje.trim(), autor_nombre: d.autor_nombre.trim(), autor_area: d.autor_area || '',
          plataforma: d.plataforma || 'Web', navegador: d.navegador || '', imagen_path: ruta, estado: 'abierta', fijada: false, vistas: 0, creado_en: cuando, actualizado_en: cuando });
        guardar(K.c, ps);
        return id;
      },
      async notaTicketPublico(folio, token, texto, resuelto) {
        await espera(150);
        var t = ticketPorFolio(folio, token);
        if (!t) throw new Error('Folio no válido.');
        if (texto) log(t.id, null, 'comentario', texto);
        if (resuelto && (t.estado === 'nuevo' || t.estado === 'asignado')) {
          log(t.id, null, 'estado', 'Estado: ' + t.estado + ' → resuelto');
          guardar(K.t, leer(K.t, []).map(function (x) { return x.id === t.id ? Object.assign(x, { estado: 'resuelto', resuelto_en: ahora(), actualizado_en: ahora() }) : x; }));
        }
      },
      async hayColaboradores() { await espera(900); return Date.now() - (+leer(K.pres, 0) || 0) < 25000; },
      async iniciarConversacion(d) {
        await espera(300);
        if (leer(K.aj, { activo: true }).activo === false) throw new Error('El chat en vivo está desactivado en este momento');
        var t = d.folio ? ticketPorFolio(d.folio, d.token_ticket) : null, cuando = ahora();
        var c = { id: 'c-' + Math.random().toString(36).slice(2, 10), token: 'k-' + Math.random().toString(36).slice(2, 14), estado: 'esperando',
          tipo: d.tipo === 'incidencia' ? 'incidencia' : 'consulta', nombre: d.nombre, area: d.area || '', plataforma: d.plataforma || 'Web',
          asunto: d.asunto || '', resumen: d.resumen || '', ticket_id: t ? t.id : null, atendida_por: null, creado_en: cuando, actualizado_en: cuando, cerrado_en: null };
        var cs = leer(K.cv, []); cs.push(c); guardar(K.cv, cs);
        if (d.mensaje_inicial) agregarMensaje(c.id, 'usuario', null, d.mensaje_inicial);
        return { id: c.id, token: c.token };
      },
      async enviarMensajePublico(id, token, texto) {
        var c = conv(id, token);
        if (c.estado === 'cerrada') throw new Error('La conversación ya fue cerrada.');
        if (!String(texto || '').trim()) throw new Error('Escribe un mensaje.');
        return agregarMensaje(id, 'usuario', null, String(texto).trim()).id;
      },
      async leerConversacion(id, token, desde) {
        var c = conv(id, token), t = c.ticket_id ? leer(K.t, []).filter(function (x) { return x.id === c.ticket_id; })[0] : null;
        return { estado: c.estado, atiende: c.atendida_por ? nombreCorto(c.atendida_por) : null, folio: t ? t.folio : null,
          mensajes: leer(K.cm, []).filter(function (m) { return m.conversacion_id === id && m.id > (desde || 0); })
            .map(function (m) { return { id: m.id, autor: m.autor, texto: m.texto, creado_en: m.creado_en, nombre: m.autor === 'miembro' ? nombreCorto(m.autor_id) : null }; }) };
      },
      async cerrarChatsInactivos() {
        var lim = Date.now() - (CFG.CHAT_INACTIVIDAD_MIN || 5) * 60000, n = 0, ms = leer(K.cm, []);
        leer(K.cv, []).forEach(function (c) {
          if (c.estado !== 'activa') return;
          // Cuenta desde la primera respuesta del colaborador que la persona no ha contestado
          var propios = ms.filter(function (m) { return m.conversacion_id === c.id; });
          var ultU = propios.filter(function (m) { return m.autor === 'usuario'; }).pop();
          var p = propios.filter(function (m) { return m.autor === 'miembro' && (!ultU || m.id > ultU.id); })[0];
          if (!p || new Date(p.creado_en).getTime() >= lim) return;
          c.estado = 'cerrada'; c.cerrado_en = ahora(); guardarConv(c);
          agregarMensaje(c.id, 'sistema', null, 'Chat cerrado por inactividad: la persona no respondió en ' + (CFG.CHAT_INACTIVIDAD_MIN || 5) + ' minutos.');
          n++;
        });
        return n;
      },
      async cerrarConversacionPublica(id, token) {
        var c = conv(id, token);
        if (c.estado === 'cerrada') return;
        c.estado = 'cerrada'; c.cerrado_en = ahora(); guardarConv(c);
        agregarMensaje(id, 'sistema', null, 'La persona salió del chat.');
      },
      async vincularTicketConversacion(id, token, folio, tokenTicket) {
        var c = conv(id, token), t = ticketPorFolio(folio, tokenTicket);
        if (!t) throw new Error('Folio no válido.');
        c.ticket_id = t.id; guardarConv(c);
        agregarMensaje(id, 'sistema', null, 'Se generó el ticket ' + t.folio + ' con el resumen del caso.');
      },
      async conversaciones() {
        requiereSesion();
        return leer(K.cv, []).sort(function (a, b) { return b.actualizado_en > a.actualizado_en ? 1 : -1; });
      },
      async mensajes(convId) { requiereSesion(); return leer(K.cm, []).filter(function (m) { return m.conversacion_id === convId; }); },
      async enviarMensaje(convId, texto, autor) { requiereSesion(); return agregarMensaje(convId, autor || 'miembro', perfilActual.id, texto); },
      async actualizarConversacion(id, cambios) {
        requiereSesion();
        var c = Object.assign(conv(id), cambios, { actualizado_en: ahora() });
        if (c.estado === 'cerrada' && !c.cerrado_en) c.cerrado_en = ahora();
        if (c.estado !== 'cerrada') c.cerrado_en = null;
        if (c.estado === 'activa' && !c.atendida_por) c.atendida_por = perfilActual.id;
        guardarConv(c);
        return c;
      },
      async estadoChatEnVivo() {
        var a = leer(K.aj, null) || { activo: true, actualizado_en: null, por_id: null };
        var p = a.por_id ? leer(K.u, []).filter(function (u) { return u.id === a.por_id; })[0] : null;
        return { activo: a.activo !== false, actualizado_en: a.actualizado_en, por: perfilActual && p ? p.nombre : null };
      },
      async cambiarChatEnVivo(activo) {
        requiereSesion(); if (!esCoord()) throw new Error('Solo el coordinador puede activar o desactivar el chat en vivo.');
        guardar(K.aj, { activo: !!activo, actualizado_en: ahora(), por_id: perfilActual.id });
      },
      anunciarDisponible() {
        var latir = function () { try { localStorage.setItem(K.pres, String(Date.now())); } catch (e) {} };
        latir();
        var iv = setInterval(latir, 8000);
        return function () { clearInterval(iv); };
      },
      async publicaciones() {
        requiereSesion();
        var rs = leer(K.cr, []);
        return leer(K.c, []).map(function (p) {
          return Object.assign({}, p, { respuestas: rs.filter(function (r) { return r.publicacion_id === p.id; }).map(function (r) { return { autor_id: r.autor_id, creado_en: r.creado_en }; }) });
        }).sort(function (a, b) { return b.creado_en > a.creado_en ? 1 : -1; });
      },
      async respuestas(pubId) { requiereSesion(); return leer(K.cr, []).filter(function (r) { return r.publicacion_id === pubId; }); },
      async responder(pubId, texto) {
        requiereSesion();
        var rs = leer(K.cr, []), r = { id: rs.reduce(function (m, x) { return Math.max(m, x.id); }, 0) + 1, publicacion_id: pubId, autor_id: perfilActual.id, texto: texto, creado_en: ahora() };
        rs.push(r); guardar(K.cr, rs);
        guardar(K.c, leer(K.c, []).map(function (p) { if (p.id === pubId) p.actualizado_en = r.creado_en; return p; }));
        return r;
      },
      async eliminarRespuesta(id) {
        requiereSesion();
        var r = leer(K.cr, []).filter(function (x) { return x.id === id; })[0];
        if (r && !esCoord() && r.autor_id !== perfilActual.id) throw new Error('Solo puedes borrar tus propias respuestas.');
        guardar(K.cr, leer(K.cr, []).filter(function (x) { return x.id !== id; }));
      },
      async actualizarPublicacion(id, cambios) {
        requiereSesion(); if (!esCoord()) throw new Error('Solo el coordinador puede cambiar el estado de una publicación.');
        var res;
        guardar(K.c, leer(K.c, []).map(function (p) { if (p.id === id) res = Object.assign(p, cambios); return p; }));
        return res;
      },
      async eliminarPublicacion(p) {
        requiereSesion(); if (!esCoord()) throw new Error('Solo el coordinador puede eliminar publicaciones.');
        guardar(K.c, leer(K.c, []).filter(function (x) { return x.id !== p.id; }));
        guardar(K.cr, leer(K.cr, []).filter(function (x) { return x.publicacion_id !== p.id; }));
        if (p.imagen_path) localStorage.removeItem(K.img + p.imagen_path);
      },
      async verPublicacion(id) { guardar(K.c, leer(K.c, []).map(function (p) { if (p.id === id) p.vistas = (p.vistas || 0) + 1; return p; })); },
      async seguimientoTicket(f, token, nombre) {
        await espera(250);
        var t = leer(K.t, []).filter(function (x) { return x.folio === String(f || '').trim().toUpperCase(); })[0];
        if (!t) return null;
        var ok = (token && token === t.token_publico) || (String(nombre || '').trim().length >= 2 && normalizarNombre(nombre) === normalizarNombre(t.solicitante_nombre));
        if (!ok) return { verificado: false, folio: t.folio, tipo: t.tipo, estado: t.estado, creado_en: t.creado_en, actualizado_en: t.actualizado_en };
        return { verificado: true, token: t.token_publico, folio: t.folio, tipo: t.tipo, estado: t.estado, prioridad: t.prioridad, asunto: t.asunto, mensaje: t.mensaje,
          nombre: t.solicitante_nombre, area: t.solicitante_area, plataforma: t.plataforma, creado_en: t.creado_en, actualizado_en: t.actualizado_en,
          asignado_en: t.asignado_en, resuelto_en: t.resuelto_en, responsable: t.asignado_a ? nombreCorto(t.asignado_a) : null,
          historial: leer(K.a, []).filter(function (a) { return a.ticket_id === t.id && a.tipo !== 'prioridad' && (a.tipo !== 'comentario' || a.publico || !a.autor_id); })
            .sort(function (a, b) { return a.creado_en < b.creado_en ? -1 : a.creado_en > b.creado_en ? 1 : a.id - b.id; })
            .map(function (a) { return { id: a.id, tipo: a.tipo, texto: a.texto, creado_en: a.creado_en, equipo: !!a.autor_id, autor: a.autor_id ? nombreCorto(a.autor_id) : null, imagen: a.publico ? a.imagen_path : null }; }) };
      },
      async confirmarTicketPublico(f, token, texto) {
        await espera(200);
        var t = ticketPorFolio(f, token);
        if (!t) throw new Error('Folio no válido.');
        if (t.estado !== 'resuelto') throw new Error('Solo se puede confirmar un reporte resuelto.');
        log(t.id, null, 'comentario', ('El solicitante confirmó que quedó resuelto.' + (String(texto || '').trim() ? '\n' + String(texto).trim() : '')).slice(0, 2000), null, { publico: true });
        log(t.id, null, 'estado', 'Estado: resuelto → cerrado');
        guardar(K.t, leer(K.t, []).map(function (x) { return x.id === t.id ? Object.assign(x, { estado: 'cerrado', actualizado_en: ahora() }) : x; }));
      },
      urlEvidenciaPublica(ruta) { return ruta ? localStorage.getItem(K.img + ruta) : null; },
      async consultarFolio(f) {
        await espera(200);
        var t = leer(K.t, []).filter(function (x) { return x.folio === String(f || '').trim().toUpperCase(); })[0];
        return t ? { folio: t.folio, tipo: t.tipo, estado: t.estado, creado_en: t.creado_en, actualizado_en: t.actualizado_en } : null;
      },
      async actualizarTicket(id, cambios) {
        requiereSesion(); await espera(120);
        var ts = leer(K.t, []), old = ts.filter(function (t) { return t.id === id; })[0];
        if (!old) throw new Error('El ticket ya no existe.');
        if (!esCoord()) {
          if (old.asignado_a !== perfilActual.id) throw new Error('No tienes permiso para realizar esta acción.');
          var permitidos = ['estado'];
          Object.keys(cambios).forEach(function (k) { if (permitidos.indexOf(k) < 0 && cambios[k] !== old[k]) throw new Error('Solo el coordinador puede modificar o reasignar el ticket.'); });
        }
        var n = Object.assign({}, old, cambios, { actualizado_en: ahora() });
        var yo = perfilActual.id;
        if (n.asignado_a !== old.asignado_a) {
          n.asignado_en = n.asignado_a ? ahora() : null; n.asignado_por = n.asignado_a ? yo : null;
          if (n.asignado_a && n.estado === 'nuevo') n.estado = 'asignado';
          if (!n.asignado_a && n.estado === 'asignado') n.estado = 'nuevo';
          var nom = (leer(K.u, []).filter(function (u) { return u.id === n.asignado_a; })[0] || {}).nombre;
          log(id, yo, 'asignacion', nom ? 'Asignado a ' + nom : 'Se retiró la asignación');
        }
        if (n.estado !== old.estado) {
          n.resuelto_en = (n.estado === 'resuelto' || n.estado === 'cerrado') ? (old.resuelto_en || ahora()) : null;
          log(id, yo, 'estado', 'Estado: ' + old.estado.replace('_', ' ') + ' → ' + n.estado.replace('_', ' '));
        }
        if (n.prioridad !== old.prioridad) log(id, yo, 'prioridad', 'Prioridad: ' + old.prioridad + ' → ' + n.prioridad);
        guardar(K.t, ts.map(function (t) { return t.id === id ? n : t; }));
        return n;
      },
      async eliminarTicket(t) {
        requiereSesion(); if (!esCoord()) throw new Error('Solo el coordinador puede eliminar tickets.');
        guardar(K.t, leer(K.t, []).filter(function (x) { return x.id !== t.id; }));
        leer(K.a, []).forEach(function (x) { if (x.ticket_id === t.id && x.imagen_path) localStorage.removeItem(K.img + x.imagen_path); });
        guardar(K.a, leer(K.a, []).filter(function (x) { return x.ticket_id !== t.id; }));
        if (t.imagen_path) localStorage.removeItem(K.img + t.imagen_path);
      },
      async actividad(ticketId) {
        requiereSesion();
        return leer(K.a, []).filter(function (a) { return a.ticket_id === ticketId; }).sort(function (a, b) { return a.creado_en < b.creado_en ? -1 : 1; });
      },
      async comentar(ticketId, texto, opc) {
        requiereSesion(); opc = opc || {};
        var ruta = opc.imagen ? await guardarImagen(opc.publico ? 'evidencias' : 'interno', opc.imagen) : null;
        log(ticketId, perfilActual.id, 'comentario', texto, null, { publico: !!opc.publico, imagen_path: ruta });
        guardar(K.t, leer(K.t, []).map(function (x) { return x.id === ticketId ? Object.assign(x, { actualizado_en: ahora() }) : x; }));
      },
      async urlImagen(ruta) { return ruta ? localStorage.getItem(K.img + ruta) : null; },
      async urlEvidencia(a) { return a && a.imagen_path ? localStorage.getItem(K.img + a.imagen_path) : null; },
      suscribir(cb) {
        var tablas = {}; tablas[K.t] = 'tickets'; tablas[K.cv] = 'conversaciones'; tablas[K.cm] = 'conversacion_mensajes'; tablas[K.c] = 'comunidad'; tablas[K.cr] = 'comunidad_respuestas'; tablas[K.aj] = 'ajustes';
        function f(e) { if (tablas[e.key]) cb({ tabla: tablas[e.key] }); }
        window.addEventListener('storage', f);
        return function () { window.removeEventListener('storage', f); };
      },
      reiniciarDemo() {
        Object.keys(localStorage).forEach(function (k) { if (k.indexOf('saga-demo') === 0) localStorage.removeItem(k); });
      }
    };
  }

  function backendSinConexion() {
    var err = function () { return Promise.reject(new Error('No se pudo cargar la conexión con el servidor. Revisa tu red y recarga la página.')); };
    return { modo: 'sin-conexion', login: err, logout: err, sesion: function () { return Promise.resolve(null); }, perfil: function () { return null; },
      perfiles: err, actualizarPerfil: err, crearUsuario: err, cambiarContrasena: err, tickets: err, crearTicketInterno: err, crearTicketPublico: err, consultarFolio: err,
      actualizarTicket: err, eliminarTicket: err, actividad: err, comentar: err, urlImagen: err, suscribir: function () { return function () {}; },
      crearPublicacionPublica: err, notaTicketPublico: err, hayColaboradores: function () { return Promise.resolve(false); }, iniciarConversacion: err,
      enviarMensajePublico: err, leerConversacion: err, cerrarConversacionPublica: err, cerrarChatsInactivos: err, vincularTicketConversacion: err, conversaciones: err, mensajes: err,
      enviarMensaje: err, actualizarConversacion: err, anunciarDisponible: function () { return function () {}; }, publicaciones: err, respuestas: err,
      responder: err, eliminarRespuesta: err, actualizarPublicacion: err, eliminarPublicacion: err, verPublicacion: err,
      seguimientoTicket: err, confirmarTicketPublico: err, urlEvidenciaPublica: function () { return null; }, urlEvidencia: err,
      estadoChatEnVivo: function () { return Promise.resolve({ activo: true }); }, cambiarChatEnVivo: err };
  }

  if (!CON_SUPABASE) window.API = backendDemo();
  else if (window.supabase) window.API = backendSupabase();
  else { console.error('No se pudo cargar la librería de Supabase.'); window.API = backendSinConexion(); }
  window.API.errorLegible = errorLegible;
})();
