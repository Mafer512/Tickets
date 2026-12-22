/* Utilidades compartidas: catálogos, formato, avisos, tema, imágenes */
(function () {
  'use strict';
  var CFG = window.SAGA_CONFIG;

  /* ---------- Catálogos ---------- */
  var TIPOS = {
    sugerencia: { nombre: 'Sugerencia', plural: 'Sugerencias', publico: 'Idea de mejora', icono: 'idea', color: 'var(--t-sugerencia)', desc: 'Propuestas para mejorar la plataforma' },
    opinion:    { nombre: 'Opinión',    plural: 'Opiniones',   publico: 'Opinión',         icono: 'opinion', color: 'var(--t-opinion)', desc: 'Comentarios sobre la experiencia' },
    consulta:   { nombre: 'Consulta',   plural: 'Consultas',   publico: 'Necesito ayuda',  icono: 'ayuda', color: 'var(--t-consulta)', desc: 'Dudas y solicitudes de apoyo' },
    incidencia: { nombre: 'Incidencia', plural: 'Incidencias', publico: 'Reportar problema', icono: 'advertencia', color: 'var(--t-incidencia)', desc: 'Fallas o errores detectados' }
  };
  var ORDEN_TIPOS = ['sugerencia', 'opinion', 'consulta', 'incidencia'];
  // Orden de series en gráficas: validado para daltonismo (pares adyacentes)
  var ORDEN_TIPOS_GRAF = ['sugerencia', 'opinion', 'incidencia', 'consulta'];
  // Solo incidencias y consultas son tickets; ideas y opiniones van a la Comunidad
  var TIPOS_TICKET = ['incidencia', 'consulta'];
  var TIPOS_COMUNIDAD = ['sugerencia', 'opinion'];

  var ESTADOS_COMUNIDAD = {
    abierta:      { nombre: 'Abierta',      icono: 'opinion',   color: 'var(--info-c)' },
    en_analisis:  { nombre: 'En análisis',  icono: 'proceso',   color: 'var(--warn-c)' },
    aceptada:     { nombre: 'Aceptada',     icono: 'checklist', color: 'var(--v600)' },
    implementada: { nombre: 'Implementada', icono: 'exito',     color: 'var(--ok-c)' },
    cerrada:      { nombre: 'Cerrada',      icono: 'cancelado', color: 'var(--mute-c)' }
  };
  var ORDEN_ESTADOS_COMUNIDAD = ['abierta', 'en_analisis', 'aceptada', 'implementada', 'cerrada'];

  var ESTADOS_CHAT = {
    esperando: { nombre: 'En espera', icono: 'reloj',     color: 'var(--crit-c)' },
    activa:    { nombre: 'En curso',  icono: 'comunicacion', color: 'var(--ok-c)' },
    cerrada:   { nombre: 'Cerrada',   icono: 'cancelado', color: 'var(--mute-c)' }
  };

  var PRIORIDADES = {
    baja:    { nombre: 'Baja',    icono: 'desplegar',   color: 'var(--mute-c)', peso: 1 },
    media:   { nombre: 'Media',   icono: 'info',        color: 'var(--info-c)', peso: 2 },
    alta:    { nombre: 'Alta',    icono: 'advertencia', color: 'var(--warn-c)', peso: 3 },
    critica: { nombre: 'Crítica', icono: 'critico',     color: 'var(--crit-c)', peso: 4 }
  };
  var ORDEN_PRIORIDADES = ['baja', 'media', 'alta', 'critica'];

  var ESTADOS = {
    nuevo:      { nombre: 'Nuevo',      icono: 'nuevo',     color: 'var(--info-c)', abierto: true },
    asignado:   { nombre: 'Asignado',   icono: 'asignar',   color: 'var(--n500)',   abierto: true },
    en_proceso: { nombre: 'En proceso', icono: 'proceso',   color: 'var(--warn-c)', abierto: true },
    resuelto:   { nombre: 'Resuelto',   icono: 'exito',     color: 'var(--ok-c)',   abierto: false },
    cerrado:    { nombre: 'Cerrado',    icono: 'cancelado', color: 'var(--mute-c)', abierto: false }
  };
  var ORDEN_ESTADOS = ['nuevo', 'asignado', 'en_proceso', 'resuelto', 'cerrado'];

  /* ---------- Texto y HTML ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function iniciales(nombre) {
    var p = String(nombre || '?').trim().split(/\s+/).filter(Boolean);
    return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  /* ---------- Fechas (zona horaria de operación) ---------- */
  var TZ = CFG.ZONA_HORARIA;
  var fmtFH = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  var fmtF = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' });
  var fmtDiaCorto = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, day: 'numeric', month: 'short' });
  var fmtClave = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

  function fechaHora(iso) { return iso ? fmtFH.format(new Date(iso)).replace(',', '') + ' h' : '—'; }
  function fecha(iso) { return iso ? fmtF.format(new Date(iso)) : '—'; }
  function diaCorto(d) { return fmtDiaCorto.format(d); }
  function claveDia(d) { return fmtClave.format(d instanceof Date ? d : new Date(d)); } // AAAA-MM-DD en hora local de operación
  function relativo(iso) {
    if (!iso) return '';
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'hace un momento';
    var m = s / 60; if (m < 60) return 'hace ' + Math.floor(m) + ' min';
    var h = m / 60; if (h < 24) return 'hace ' + Math.floor(h) + ' h';
    var d = h / 24; if (d < 30) return 'hace ' + Math.floor(d) + (Math.floor(d) === 1 ? ' día' : ' días');
    return fecha(iso);
  }
  function duracion(ms) {
    if (ms == null || isNaN(ms)) return '—';
    var h = ms / 36e5;
    if (h < 1) return Math.max(1, Math.round(ms / 6e4)) + ' min';
    if (h < 48) return (Math.round(h * 10) / 10).toLocaleString('es-MX') + ' h';
    return (Math.round(h / 24 * 10) / 10).toLocaleString('es-MX') + ' días';
  }
  function num(n) { return Number(n || 0).toLocaleString('es-MX'); }
  function pct(a, b) { return b ? Math.round(a / b * 1000) / 10 : 0; }

  /* ---------- Componentes HTML ---------- */
  function chipTipo(t) {
    var T = TIPOS[t] || { nombre: t, color: 'var(--n400)' };
    return '<span class="chip chip-tipo"><i class="punto" style="background:' + T.color + '"></i>' + esc(T.nombre) + '</span>';
  }
  function chipPrioridad(p) {
    var P = PRIORIDADES[p] || PRIORIDADES.media;
    return '<span class="chip pri-' + p + '" title="Prioridad ' + P.nombre.toLowerCase() + '">' + icono(P.icono, 14) + P.nombre + '</span>';
  }
  function chipEstado(e) {
    var E = ESTADOS[e] || ESTADOS.nuevo;
    return '<span class="chip est-' + e + '">' + icono(E.icono, 14) + E.nombre + '</span>';
  }
  function avatar(nombre, clase) {
    if (!nombre) return '<span class="avatar vacio ' + (clase || '') + '" title="Sin asignar">' + icono('perfil', 14) + '</span>';
    return '<span class="avatar ' + (clase || '') + '" title="' + esc(nombre) + '">' + esc(iniciales(nombre)) + '</span>';
  }

  /* ---------- Avisos (alertas de la guía) ---------- */
  var ICONO_ALERTA = { exito: 'exito', aviso: 'advertencia', critico: 'critico', info: 'info' };
  function aviso(titulo, mensaje, tipo, ms) {
    tipo = tipo || 'exito';
    var cont = $('.toasts');
    if (!cont) { cont = document.createElement('div'); cont.className = 'toasts'; cont.setAttribute('role', 'status'); cont.setAttribute('aria-live', 'polite'); document.body.appendChild(cont); }
    var el = document.createElement('div');
    el.className = 'alerta ' + tipo;
    el.innerHTML = icono(ICONO_ALERTA[tipo] || 'info', 20) + '<div><b>' + esc(titulo) + '</b>' + (mensaje ? '<p>' + esc(mensaje) + '</p>' : '') + '</div>';
    cont.appendChild(el);
    setTimeout(function () { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 300); }, ms || (tipo === 'critico' ? 7000 : 4000));
  }

  /* Marcado ligero del asistente: [[botón]], {{tecla}}, ``dato`` */
  function marcado(s) {
    return esc(s)
      .replace(/\[\[(.+?)\]\]/g, '<b class="ui">$1</b>')
      .replace(/\{\{(.+?)\}\}/g, '<kbd>$1</kbd>')
      .replace(/``(.+?)``/g, '<code>$1</code>');
  }
  function chipEstadoCom(k) {
    var E = ESTADOS_COMUNIDAD[k] || { nombre: k, color: 'var(--n400)' };
    return '<span class="chip"><i class="punto" style="background:' + E.color + '"></i>' + esc(E.nombre) + '</span>';
  }

  /* ---------- Tema claro / oscuro ---------- */
  function aplicarTema(t) {
    if (t === 'oscuro') document.documentElement.setAttribute('data-tema', 'oscuro');
    else document.documentElement.removeAttribute('data-tema');
  }
  function temaActual() { return document.documentElement.getAttribute('data-tema') === 'oscuro' ? 'oscuro' : 'claro'; }
  function alternarTema() {
    var t = temaActual() === 'oscuro' ? 'claro' : 'oscuro';
    try { localStorage.setItem('saga-tema', t); } catch (e) {}
    aplicarTema(t);
    document.dispatchEvent(new CustomEvent('saga:tema', { detail: t }));
    return t;
  }
  try { aplicarTema(localStorage.getItem('saga-tema')); } catch (e) {}

  /* ---------- Imágenes: compresión antes de subir ---------- */
  function comprimirImagen(archivo, maxLado, calidad) {
    maxLado = maxLado || 1920; calidad = calidad || 0.86;
    return new Promise(function (resolve, reject) {
      if (!archivo || !/^image\//.test(archivo.type)) return reject(new Error('El archivo no es una imagen.'));
      if (archivo.type === 'image/gif') return resolve(archivo);
      var url = URL.createObjectURL(archivo);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var esc = Math.min(1, maxLado / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) {
          if (b && b.type === 'image/webp') return resolve(b);
          c.toBlob(function (j) { j ? resolve(j) : reject(new Error('No se pudo procesar la imagen.')); }, 'image/jpeg', calidad);
        }, 'image/webp', calidad);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
      img.src = url;
    });
  }

  /* ---------- Datos del navegador / plataforma ---------- */
  function navegadorActual() {
    var ua = navigator.userAgent, nav = 'Otro', so = 'Otro';
    if (/Edg\//.test(ua)) nav = 'Edge'; else if (/OPR\//.test(ua)) nav = 'Opera'; else if (/Chrome\//.test(ua)) nav = 'Chrome';
    else if (/Firefox\//.test(ua)) nav = 'Firefox'; else if (/Safari\//.test(ua)) nav = 'Safari';
    if (/Windows/.test(ua)) so = 'Windows'; else if (/Android/.test(ua)) so = 'Android'; else if (/iPhone|iPad|iPod/.test(ua)) so = 'iOS';
    else if (/Mac OS X/.test(ua)) so = 'macOS'; else if (/Linux/.test(ua)) so = 'Linux';
    var movil = /Mobi|Android|iPhone|iPad/.test(ua) ? ' · móvil' : '';
    return nav + ' · ' + so + movil + ' · ' + window.screen.width + '×' + window.screen.height;
  }

  /* ---------- Descarga CSV ---------- */
  function descargarCSV(nombre, filas) {
    var csv = filas.map(function (f) {
      return f.map(function (v) { v = v == null ? '' : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',');
    }).join('\r\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  window.SAGA = {
    TIPOS: TIPOS, ORDEN_TIPOS: ORDEN_TIPOS, ORDEN_TIPOS_GRAF: ORDEN_TIPOS_GRAF,
    PRIORIDADES: PRIORIDADES, ORDEN_PRIORIDADES: ORDEN_PRIORIDADES,
    ESTADOS: ESTADOS, ORDEN_ESTADOS: ORDEN_ESTADOS,
    TIPOS_TICKET: TIPOS_TICKET, TIPOS_COMUNIDAD: TIPOS_COMUNIDAD,
    ESTADOS_COMUNIDAD: ESTADOS_COMUNIDAD, ORDEN_ESTADOS_COMUNIDAD: ORDEN_ESTADOS_COMUNIDAD, ESTADOS_CHAT: ESTADOS_CHAT,
    marcado: marcado, chipEstadoCom: chipEstadoCom,
    esc: esc, iniciales: iniciales, $: $, $$: $$,
    fechaHora: fechaHora, fecha: fecha, diaCorto: diaCorto, claveDia: claveDia, relativo: relativo, duracion: duracion, num: num, pct: pct,
    chipTipo: chipTipo, chipPrioridad: chipPrioridad, chipEstado: chipEstado, avatar: avatar,
    aviso: aviso, alternarTema: alternarTema, temaActual: temaActual,
    comprimirImagen: comprimirImagen, navegadorActual: navegadorActual, descargarCSV: descargarCSV
  };
})();
