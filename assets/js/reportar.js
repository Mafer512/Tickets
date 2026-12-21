/* Formulario público de reportes (sin inicio de sesión) */
(function () {
  'use strict';
  var S = window.SAGA, $ = S.$, CFG = window.SAGA_CONFIG;
  var params = new URLSearchParams(location.search);
  var embebido = params.get('embed') === '1';
  var imagen = null; // Blob comprimido listo para subir
  var tarjetaHTML;

  var AYUDA_PRI = {
    baja: 'Puede esperar; no afecta la operación.',
    media: 'Afecta mi trabajo, pero tengo una alternativa.',
    alta: 'Me impide trabajar en una parte importante.',
    critica: 'Detiene la operación. Requiere atención inmediata.'
  };

  if (params.get('tema') === 'oscuro') document.documentElement.setAttribute('data-tema', 'oscuro');
  if (embebido) document.body.classList.add('embebido');

  function construir() {
    $('#ic-cab').innerHTML = icono('enviar', 22);
    $('#ic-img').outerHTML = icono('imagen', 20);
    $('#btn-consultar').innerHTML = icono('buscar', 16) + 'Consultar folio';
    $('#btn-enviar').innerHTML = icono('enviar', 20) + 'Enviar reporte';
    $('#quitar-img').innerHTML = icono('eliminar', 16) + 'Quitar';
    $('#aviso-priv').innerHTML = icono('candado', 14) + 'Tu mensaje se envía directamente al equipo de soporte. No se comparte con terceros.';
    if (embebido) { var c = $('#btn-cerrar-embed'); c.classList.remove('oculto'); c.innerHTML = icono('cerrar', 18); }

    var tipoIni = S.TIPOS[params.get('tipo')] ? params.get('tipo') : 'sugerencia';
    $('#tipos').innerHTML = S.ORDEN_TIPOS.map(function (k) {
      var T = S.TIPOS[k];
      return '<label class="opcion"><input type="radio" name="tipo" value="' + k + '"' + (k === tipoIni ? ' checked' : '') + '><span>' + icono(T.icono, 22) + T.publico + '</span></label>';
    }).join('');
    $('#prioridades').innerHTML = S.ORDEN_PRIORIDADES.map(function (k) {
      var P = S.PRIORIDADES[k];
      return '<label><input type="radio" name="prioridad" value="' + k + '"' + (k === 'media' ? ' checked' : '') + '><span>' + icono(P.icono, 16) + P.nombre + '</span></label>';
    }).join('');
    $('#ayuda-pri').textContent = AYUDA_PRI.media;

    var origen = params.get('origen') || params.get('plataforma') || '';
    var plats = CFG.PLATAFORMAS.slice();
    if (origen && plats.indexOf(origen) < 0) plats.unshift(origen);
    $('#plataforma').innerHTML = plats.map(function (p) { return '<option' + (p === (origen || plats[0]) ? ' selected' : '') + '>' + S.esc(p) + '</option>'; }).join('');

    try {
      var rec = JSON.parse(localStorage.getItem('saga-reportante') || '{}');
      if (rec.nombre) $('#nombre').value = rec.nombre;
      if (rec.area) $('#area').value = rec.area;
    } catch (e) {}
  }

  function eventos() {
    $('#prioridades').addEventListener('change', function (e) { $('#ayuda-pri').textContent = AYUDA_PRI[e.target.value]; });
    $('#plataforma').addEventListener('change', function () { $('#plataforma-otra').classList.toggle('oculto', this.value !== 'Otra'); });
    $('#mensaje').addEventListener('input', function () { $('#contador').textContent = this.value.length + ' / 2000'; });
    ['nombre', 'asunto', 'mensaje'].forEach(function (id) { $('#' + id).addEventListener('input', function () { $('#c-' + id).classList.remove('error'); }); });

    var dz = $('#dropzona'), inp = $('#archivo');
    dz.addEventListener('click', function () { inp.click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
    inp.addEventListener('change', function () { if (inp.files[0]) tomarImagen(inp.files[0]); inp.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('activa'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('activa'); }); });
    dz.addEventListener('drop', function (e) { var f = e.dataTransfer.files[0]; if (f) tomarImagen(f); });
    document.addEventListener('paste', function (e) {
      if (!$('#form')) return;
      var items = (e.clipboardData || {}).items || [];
      for (var i = 0; i < items.length; i++) if (items[i].type.indexOf('image/') === 0) { tomarImagen(items[i].getAsFile()); e.preventDefault(); return; }
    });
    $('#quitar-img').addEventListener('click', quitarImagen);
    $('#form').addEventListener('submit', enviar);
    $('#btn-consultar').addEventListener('click', consultarFolio);
    $('#btn-cerrar-embed').addEventListener('click', function () { window.parent.postMessage({ tipo: 'saga-tickets:cerrar' }, '*'); });
  }

  async function tomarImagen(f) {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) return S.aviso('Formato no permitido', 'Adjunta una imagen PNG, JPG, WEBP o GIF.', 'aviso');
    if (f.size > 20 * 1024 * 1024) return S.aviso('Imagen demasiado grande', 'El archivo original no debe superar 20 MB.', 'aviso');
    try {
      var b = await S.comprimirImagen(f);
      if (b.size > CFG.MAX_IMAGEN_MB * 1024 * 1024) return S.aviso('Imagen demasiado grande', 'Después de optimizarla sigue pesando más de ' + CFG.MAX_IMAGEN_MB + ' MB.', 'aviso');
      imagen = b;
      $('#preview-img').src = URL.createObjectURL(b);
      $('#preview-nombre').textContent = f.name || 'captura-pegada.png';
      $('#preview-tam').textContent = (b.size / 1024).toFixed(0) + ' KB · optimizada';
      $('#preview').classList.remove('oculto');
      $('#dropzona').classList.add('oculto');
    } catch (e) { S.aviso('No se pudo adjuntar', e.message, 'critico'); }
  }
  function quitarImagen() {
    imagen = null;
    $('#preview').classList.add('oculto');
    $('#dropzona').classList.remove('oculto');
  }

  function validar() {
    var ok = true;
    if ($('#nombre').value.trim().length < 2) { $('#c-nombre').classList.add('error'); ok = false; }
    if ($('#asunto').value.trim().length < 3) { $('#c-asunto').classList.add('error'); ok = false; }
    if ($('#mensaje').value.trim().length < 5) { $('#c-mensaje').classList.add('error'); ok = false; }
    if (!ok) { var f = document.querySelector('.campo.error input, .campo.error textarea'); if (f) f.focus(); }
    return ok;
  }

  async function enviar(e) {
    e.preventDefault();
    var err = $('#error-envio'); err.classList.add('oculto');
    if (!validar()) return;
    var plat = $('#plataforma').value === 'Otra' ? ($('#plataforma-otra').value.trim() || 'Otra') : $('#plataforma').value;
    var datos = {
      tipo: document.querySelector('input[name=tipo]:checked').value,
      prioridad: document.querySelector('input[name=prioridad]:checked').value,
      solicitante_nombre: $('#nombre').value.trim(),
      solicitante_area: $('#area').value.trim(),
      plataforma: plat,
      asunto: $('#asunto').value.trim(),
      mensaje: $('#mensaje').value.trim(),
      pagina_origen: (params.get('pagina') || document.referrer || '').slice(0, 500),
      navegador: S.navegadorActual()
    };
    var btn = $('#btn-enviar');
    btn.disabled = true; btn.innerHTML = icono('actualizar', 20, 'spin') + 'Enviando…';
    try {
      var folio = await API.crearTicketPublico(datos, imagen);
      try { localStorage.setItem('saga-reportante', JSON.stringify({ nombre: datos.solicitante_nombre, area: datos.solicitante_area })); } catch (x) {}
      mostrarExito(folio, datos);
      if (embebido) window.parent.postMessage({ tipo: 'saga-tickets:enviado', folio: folio }, '*');
    } catch (ex) {
      err.innerHTML = icono('critico', 20) + '<div><b>No se pudo enviar el reporte</b><p>' + S.esc(ex.message) + ' Tus datos siguen en pantalla.</p></div>';
      err.classList.remove('oculto');
      btn.disabled = false; btn.innerHTML = icono('enviar', 20) + 'Reintentar';
    }
  }

  function mostrarExito(folio, d) {
    tarjetaHTML = tarjetaHTML || $('#tarjeta').innerHTML;
    $('#tarjeta').innerHTML =
      '<div class="exito-envio">' +
        '<div class="ic-grande">' + icono('exito', 34) + '</div>' +
        '<h1 style="font-size:22px">¡Reporte enviado!</h1>' +
        '<p style="margin:0;color:var(--tx-2);max-width:420px">Gracias, ' + S.esc(d.solicitante_nombre.split(' ')[0]) + '. Tu ' + S.TIPOS[d.tipo].nombre.toLowerCase() +
        ' quedó registrada el ' + S.fechaHora(new Date().toISOString()) + '. Guarda tu folio para consultar su avance:</p>' +
        '<div class="folio-grande" id="folio-txt">' + S.esc(folio) + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:8px">' +
          '<button class="btn btn-secundario" id="copiar">' + icono('copiar', 18) + 'Copiar folio</button>' +
          '<button class="btn btn-primario" id="otro">' + icono('nuevo', 18) + 'Enviar otro reporte</button>' +
        '</div>' +
      '</div>';
    $('#copiar').addEventListener('click', function () {
      navigator.clipboard.writeText(folio).then(function () { S.aviso('Folio copiado', folio); });
    });
    $('#otro').addEventListener('click', function () {
      $('#tarjeta').innerHTML = tarjetaHTML; imagen = null; construir(); eventos();
    });
  }

  function consultarFolio() {
    var v = document.createElement('div');
    v.className = 'velo';
    v.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="t-folio" style="width:min(460px,100%)">' +
      '<div class="modal-head"><h3 id="t-folio">Consultar avance</h3><button class="btn btn-terciario btn-icono btn-sm" data-cerrar aria-label="Cerrar">' + icono('cerrar', 18) + '</button></div>' +
      '<form class="modal-body" id="f-folio"><div class="campo"><label for="in-folio">Folio</label>' +
      '<input class="input mono" id="in-folio" placeholder="TCK-2026-00001" autocomplete="off" required></div>' +
      '<div id="res-folio"></div><button class="btn btn-primario" type="submit">' + icono('buscar', 18) + 'Consultar</button></form></div>';
    document.body.appendChild(v);
    var cerrar = function () { v.remove(); };
    v.addEventListener('click', function (e) { if (e.target === v || e.target.closest('[data-cerrar]')) cerrar(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { cerrar(); document.removeEventListener('keydown', k); } });
    v.querySelector('#in-folio').focus();
    v.querySelector('#f-folio').addEventListener('submit', async function (e) {
      e.preventDefault();
      var res = v.querySelector('#res-folio');
      res.innerHTML = '<div class="cargando">' + icono('actualizar', 18, 'spin') + 'Buscando…</div>';
      try {
        var t = await API.consultarFolio(v.querySelector('#in-folio').value);
        if (!t) { res.innerHTML = '<div class="alerta aviso" style="box-shadow:none">' + icono('advertencia', 20) + '<div><b>Folio no encontrado</b><p>Revisa que esté escrito igual que en tu comprobante.</p></div></div>'; return; }
        res.innerHTML = '<div class="det-grid" style="padding:14px;border:1px solid var(--border);border-radius:8px">' +
          '<div><div class="k">Folio</div><div class="v mono">' + S.esc(t.folio) + '</div></div>' +
          '<div><div class="k">Estado</div><div class="v">' + S.chipEstado(t.estado) + '</div></div>' +
          '<div><div class="k">Tipo</div><div class="v">' + S.chipTipo(t.tipo) + '</div></div>' +
          '<div><div class="k">Última actualización</div><div class="v">' + S.fechaHora(t.actualizado_en) + '</div></div></div>';
      } catch (ex) { res.innerHTML = '<p style="color:var(--crit-t)">' + S.esc(ex.message) + '</p>'; }
    });
  }

  if (API.modo === 'demo') {
    var b = document.createElement('div'); b.className = 'banner-demo';
    b.innerHTML = icono('info', 16) + 'Modo demostración: los reportes se guardan solo en este navegador.';
    document.body.prepend(b);
  }
  construir();
  eventos();
})();
