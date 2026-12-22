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
  function nombreArchivo(blob) {
    var ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
    return id + '.' + ext;
  }
  function errorLegible(e) {
    var m = (e && (e.message || e.error_description || e.msg)) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'Usuario o contraseña incorrectos.';
    if (/Email not confirmed/i.test(m)) return 'El correo de este usuario aún no está confirmado.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'No hay conexión con el servidor. Revisa tu red e intenta de nuevo.';
    if (/row-level security|permission denied/i.test(m)) return 'No tienes permiso para realizar esta acción.';
    if (/schema cache|Could not find the (function|table)/i.test(m)) return 'La base de datos no está actualizada. Ejecuta de nuevo supabase/schema.sql en el SQL Editor de Supabase.';
    if (/check constraint/i.test(m)) return 'Algún dato no cumple con el formato permitido (revisa longitudes de asunto y mensaje).';
    return m;
  }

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
        var r = await sb.auth.signInWithPassword({ email: normalizarUsuario(usuario), password: pass });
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
      async crearTicketPublico(d, imagen) {
        var ruta = imagen ? await subir('publico', imagen) : null;
        return chk(await sb.rpc('crear_ticket_publico', {
          p_tipo: d.tipo, p_prioridad: d.prioridad, p_asunto: d.asunto, p_mensaje: d.mensaje,
          p_nombre: d.solicitante_nombre, p_area: d.solicitante_area || '', p_plataforma: d.plataforma || 'Web',
          p_pagina: d.pagina_origen || '', p_navegador: d.navegador || '', p_imagen_path: ruta
        }));
      },
      async consultarFolio(folio) {
        var r = chk(await sb.rpc('consultar_folio', { p_folio: folio }));
        return r && r[0] || null;
      },
      async actualizarTicket(id, cambios) {
        return chk(await sb.from('tickets').update(cambios).eq('id', id).select().single());
      },
      async eliminarTicket(t) {
        chk(await sb.from('tickets').delete().eq('id', t.id));
        if (t.imagen_path) await sb.storage.from(CFG.BUCKET).remove([t.imagen_path]);
      },
      async actividad(ticketId) {
        return chk(await sb.from('ticket_actividad').select('*').eq('ticket_id', ticketId).order('creado_en'));
      },
      async comentar(ticketId, texto) {
        return chk(await sb.from('ticket_actividad').insert({ ticket_id: ticketId, autor_id: perfilActual.id, tipo: 'comentario', texto: texto }).select().single());
      },
      async urlImagen(ruta) {
        if (!ruta) return null;
        var c = cacheUrls[ruta];
        if (c && c.exp > Date.now()) return c.url;
        var r = chk(await sb.storage.from(CFG.BUCKET).createSignedUrl(ruta, 3600));
        cacheUrls[ruta] = { url: r.signedUrl, exp: Date.now() + 50 * 60 * 1000 };
        return r.signedUrl;
      },
      suscribir(cb) {
        var canal = sb.channel('tickets-cambios')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, function (p) { cb(p); })
          .subscribe();
        return function () { sb.removeChannel(canal); };
      }
    };
  }

  /* =================================================================
     Backend de demostración (localStorage) — imita las reglas del SQL
     ================================================================= */
  function backendDemo() {
    var K = { u: 'saga-demo-usuarios', t: 'saga-demo-tickets', a: 'saga-demo-actividad', s: 'saga-demo-sesion', img: 'saga-demo-img:' };
    function leer(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
    function guardar(k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); }
      catch (e) { throw new Error('El almacenamiento del navegador está lleno (modo demo). Borra datos de demostración o usa imágenes más pequeñas.'); }
    }
    function espera(ms) { return new Promise(function (r) { setTimeout(r, ms || 150); }); }
    function ahora() { return new Date().toISOString(); }
    function uid() { return 'u-' + Math.random().toString(36).slice(2, 10); }

    sembrar();
    var perfilActual = null;

    function folio(id, iso) { return 'TCK-' + new Date(iso).getFullYear() + '-' + String(id).padStart(5, '0'); }
    function log(ticketId, autor, tipo, texto, cuando) {
      var a = leer(K.a, []);
      a.push({ id: a.length + 1, ticket_id: ticketId, autor_id: autor, tipo: tipo, texto: texto, creado_en: cuando || ahora() });
      guardar(K.a, a);
    }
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
      }, d, { id: id, folio: folio(id, cuando), creado_en: cuando, actualizado_en: cuando });
      t.estado = t.asignado_a ? 'asignado' : 'nuevo';
      if (t.asignado_a) { t.asignado_en = cuando; t.asignado_por = autor; }
      ts.push(t); guardar(K.t, ts);
      log(id, autor, 'creacion', t.origen === 'publico' ? 'Recibido desde ' + t.plataforma + ' (formulario público)' : 'Registrado internamente', cuando);
      return t;
    }

    function validar(d) {
      if (!window.SAGA.TIPOS[d.tipo]) throw new Error('Tipo de ticket no válido.');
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
        ['sugerencia', 'Agregar filtro por aerolínea', 'Sería útil filtrar las operaciones por aerolínea en la vista de aviación comercial.', 'Aviación Comercial'],
        ['opinion', 'La nueva vista es más clara', 'El rediseño del menú principal facilita encontrar los módulos. Buen trabajo.', 'Ingeniería'],
        ['incidencia', 'Error al guardar bitácora', 'Al guardar la bitácora del turno nocturno aparece "Error 500" y se pierde la información.', 'Centro de Control'],
        ['consulta', 'Alta de usuario nuevo', 'Ingresó personal nuevo al área y requiere acceso a la plataforma.', 'Recursos Humanos'],
        ['sugerencia', 'Modo oscuro para turno nocturno', 'Proponemos un modo oscuro para reducir el cansancio visual en el turno de noche.', 'Centro de Control'],
        ['incidencia', 'Cifras de combustible duplicadas', 'En el módulo de combustibles los totales del día aparecen duplicados.', 'Combustibles'],
        ['opinion', 'Tiempos de carga lentos', 'En horas pico la plataforma tarda bastante en responder.', 'Aviación General'],
        ['consulta', 'Permisos para editar carga', 'No puedo editar los registros de carga aunque mi jefe dice que debería poder.', 'Carga'],
        ['sugerencia', 'Notificaciones por correo', 'Que llegue un correo cuando se asigne una operación crítica.', 'Gestión Energética'],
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

    function sinPass(u) { var c = Object.assign({}, u); delete c.pass; return c; }

    return {
      modo: 'demo',
      async login(usuario, pass) {
        await espera(300);
        var u = String(usuario || '').trim().toLowerCase().split('@')[0];
        var x = leer(K.u, []).filter(function (p) { return p.email === u; })[0];
        if (!x || x.pass !== pass) throw new Error('Usuario o contraseña incorrectos.');
        if (!x.activo) throw new Error('Tu usuario está desactivado. Contacta al coordinador.');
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
        if (!esCoord() && (id !== perfilActual.id || 'rol' in cambios || 'activo' in cambios)) throw new Error('Solo el coordinador puede cambiar roles o activar/desactivar usuarios.');
        var us = leer(K.u, []), res;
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
        if (String(d.nombre || '').trim().length < 2) throw new Error('Escribe el nombre del integrante.');
        var us = leer(K.u, []);
        if (us.some(function (u) { return u.email === email; })) throw new Error('Ya existe un usuario con ese correo.');
        var id = 'u-' + Date.now().toString(36);
        us.push({ id: id, email: email, nombre: d.nombre.trim(), area: (d.area || '').trim(), rol: d.rol || 'agente', activo: true, pass: d.password, creado_en: ahora() });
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
        return insertar(Object.assign({}, d, { imagen_path: ruta, origen: 'publico', asignado_a: null }), null).folio;
      },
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
        guardar(K.a, leer(K.a, []).filter(function (x) { return x.ticket_id !== t.id; }));
        if (t.imagen_path) localStorage.removeItem(K.img + t.imagen_path);
      },
      async actividad(ticketId) {
        requiereSesion();
        return leer(K.a, []).filter(function (a) { return a.ticket_id === ticketId; }).sort(function (a, b) { return a.creado_en < b.creado_en ? -1 : 1; });
      },
      async comentar(ticketId, texto) { requiereSesion(); log(ticketId, perfilActual.id, 'comentario', texto); },
      async urlImagen(ruta) { return ruta ? localStorage.getItem(K.img + ruta) : null; },
      suscribir(cb) {
        function f(e) { if (e.key === K.t) cb({}); }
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
      actualizarTicket: err, eliminarTicket: err, actividad: err, comentar: err, urlImagen: err, suscribir: function () { return function () {}; } };
  }

  if (!CON_SUPABASE) window.API = backendDemo();
  else if (window.supabase) window.API = backendSupabase();
  else { console.error('No se pudo cargar la librería de Supabase.'); window.API = backendSinConexion(); }
  window.API.errorLegible = errorLegible;
})();
