/* =====================================================================
   Gráficas SVG ligeras (sin dependencias)
   Línea fina, barras ≤ 24 px con punta redondeada de 4 px, separación
   de 2 px entre segmentos, rejilla de 1 px, tooltip al pasar el cursor.
   ===================================================================== */
(function () {
  'use strict';
  var esc = function (s) { return window.SAGA.esc(s); };
  var NS = 'http://www.w3.org/2000/svg';

  function num(n) { return Number(n || 0).toLocaleString('es-MX'); }

  /* Barra horizontal con punta redondeada (cuadrada en la base) */
  function rutaBarraH(x, y, w, h, r) {
    if (w <= 0) return '';
    r = Math.min(r, w, h / 2);
    return 'M' + x + ',' + y + 'h' + (w - r) + 'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + r + 'v' + (h - 2 * r) + 'a' + r + ',' + r + ' 0 0 1 -' + r + ',' + r + 'h-' + (w - r) + 'z';
  }

  /* Tooltip compartido por contenedor */
  function tooltip(cont) {
    var t = cont.querySelector('.tooltip');
    if (!t) { t = document.createElement('div'); t.className = 'tooltip'; t.style.display = 'none'; cont.appendChild(t); }
    return {
      mostrar: function (html, x, y) {
        t.innerHTML = html; t.style.display = 'block';
        var cw = cont.clientWidth, tw = t.offsetWidth, th = t.offsetHeight;
        var left = x + 14; if (left + tw > cw) left = x - tw - 14; if (left < 0) left = 0;
        var top = y - th / 2; if (top < 0) top = 0;
        t.style.left = left + 'px'; t.style.top = top + 'px';
      },
      ocultar: function () { t.style.display = 'none'; }
    };
  }
  function posRel(ev, cont) { var r = cont.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
  function fila(color, nombre, valor) {
    return '<div class="r"><span><i style="background:' + color + '"></i>' + esc(nombre) + '</span><strong>' + valor + '</strong></div>';
  }

  /* Escala "bonita" para ejes */
  function escalaBonita(max, pasos) {
    pasos = pasos || 4;
    if (max <= 0) return { max: pasos, paso: 1 };
    var bruto = max / pasos, mag = Math.pow(10, Math.floor(Math.log10(bruto))), n = bruto / mag;
    var paso = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
    if (paso < 1) paso = 1;
    return { max: Math.ceil(max / paso) * paso, paso: paso };
  }

  /* ------------------------------------------------------------------
     Barras horizontales: una serie, una categoría por fila.
     datos: [{ etiqueta, valor, color, detalle? }]
     ------------------------------------------------------------------ */
  function barrasH(cont, datos, opc) {
    opc = opc || {};
    var total = opc.total != null ? opc.total : datos.reduce(function (s, d) { return s + d.valor; }, 0);
    var W = Math.max(cont.clientWidth, 260), filaH = 36, barH = 20, etqW = opc.anchoEtiqueta || Math.min(150, W * 0.34), valW = 72;
    var H = datos.length * filaH + 4;
    var max = Math.max.apply(null, datos.map(function (d) { return d.valor; }).concat([1]));
    var plotW = W - etqW - valW;
    var s = '<svg class="chart" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opc.titulo || 'Gráfica de barras') + '">';
    s += '<line class="base" x1="' + (etqW + .5) + '" x2="' + (etqW + .5) + '" y1="0" y2="' + H + '"/>';
    datos.forEach(function (d, i) {
      var y = i * filaH + (filaH - barH) / 2 + 2, w = Math.round(d.valor / max * plotW);
      var p = total ? Math.round(d.valor / total * 1000) / 10 : 0;
      s += '<g class="serie-mark" data-i="' + i + '">';
      s += '<text class="cat-txt" x="' + (etqW - 10) + '" y="' + (y + barH / 2 + 4.5) + '" text-anchor="end">' + esc(d.etiqueta) + '</text>';
      s += '<path d="' + rutaBarraH(etqW + 1, y, Math.max(w, d.valor > 0 ? 3 : 0), barH, 4) + '" style="fill:' + d.color + '"/>';
      s += '<text class="valor-txt" x="' + (etqW + 1 + w + 8) + '" y="' + (y + barH / 2 + 4.5) + '">' + num(d.valor) + '</text>';
      s += '<rect class="hit" x="0" y="' + (i * filaH) + '" width="' + W + '" height="' + filaH + '"/>';
      s += '</g>';
      d._pct = p;
    });
    s += '</svg>';
    cont.innerHTML = s;
    var svg = cont.querySelector('svg'), tt = tooltip(cont);
    cont.querySelectorAll('.serie-mark').forEach(function (g) {
      g.addEventListener('mousemove', function (ev) {
        var d = datos[+g.dataset.i], p = posRel(ev, cont);
        svg.classList.add('hovering'); g.classList.add('on');
        tt.mostrar('<b>' + esc(d.etiqueta) + '</b>' + fila(d.color, opc.unidad || 'Tickets', num(d.valor)) + fila('transparent', 'Del total', d._pct.toLocaleString('es-MX') + ' %') + (d.detalle || ''), p.x, p.y);
      });
      g.addEventListener('mouseleave', function () { svg.classList.remove('hovering'); g.classList.remove('on'); tt.ocultar(); });
    });
  }

  /* ------------------------------------------------------------------
     Barras horizontales apiladas: filas × segmentos
     filas: [{ etiqueta, segmentos: [{ nombre, valor, color }] }]
     ------------------------------------------------------------------ */
  function apiladasH(cont, filas, opc) {
    opc = opc || {};
    var W = Math.max(cont.clientWidth, 260), filaH = 38, barH = 20, etqW = opc.anchoEtiqueta || Math.min(160, W * 0.34), valW = 56;
    var H = filas.length * filaH + 4, plotW = W - etqW - valW;
    var max = Math.max.apply(null, filas.map(function (f) { return f.segmentos.reduce(function (s, x) { return s + x.valor; }, 0); }).concat([1]));
    var s = '<svg class="chart" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opc.titulo || 'Barras apiladas') + '">';
    s += '<line class="base" x1="' + (etqW + .5) + '" x2="' + (etqW + .5) + '" y1="0" y2="' + H + '"/>';
    filas.forEach(function (f, i) {
      var y = i * filaH + (filaH - barH) / 2 + 2, x = etqW + 1, tot = 0;
      s += '<g class="serie-mark" data-i="' + i + '">';
      s += '<text class="cat-txt" x="' + (etqW - 10) + '" y="' + (y + barH / 2 + 4.5) + '" text-anchor="end">' + esc(f.etiqueta) + '</text>';
      var vis = f.segmentos.filter(function (g) { return g.valor > 0; });
      vis.forEach(function (g, k) {
        var w = g.valor / max * plotW, ultimo = k === vis.length - 1;
        var wDib = Math.max(ultimo ? w : w - 2, 1);
        s += ultimo ? '<path d="' + rutaBarraH(x, y, wDib, barH, 4) + '" style="fill:' + g.color + '"/>'
                    : '<rect x="' + x + '" y="' + y + '" width="' + wDib + '" height="' + barH + '" style="fill:' + g.color + '"/>';
        x += w; tot += g.valor;
      });
      s += '<text class="valor-txt" x="' + (x + 8) + '" y="' + (y + barH / 2 + 4.5) + '">' + num(tot) + '</text>';
      s += '<rect class="hit" x="0" y="' + (i * filaH) + '" width="' + W + '" height="' + filaH + '"/></g>';
    });
    s += '</svg>';
    cont.innerHTML = s;
    var svg = cont.querySelector('svg'), tt = tooltip(cont);
    cont.querySelectorAll('.serie-mark').forEach(function (g) {
      g.addEventListener('mousemove', function (ev) {
        var f = filas[+g.dataset.i], p = posRel(ev, cont), tot = f.segmentos.reduce(function (s, x) { return s + x.valor; }, 0);
        svg.classList.add('hovering'); g.classList.add('on');
        tt.mostrar('<b>' + esc(f.etiqueta) + '</b>' + f.segmentos.map(function (x) { return fila(x.color, x.nombre, num(x.valor)); }).join('') + fila('transparent', 'Total', num(tot)), p.x, p.y);
      });
      g.addEventListener('mouseleave', function () { svg.classList.remove('hovering'); g.classList.remove('on'); tt.ocultar(); });
    });
  }

  /* ------------------------------------------------------------------
     Líneas en el tiempo con cruz y tooltip.
     d: { etiquetas: [texto por punto], series: [{ nombre, color, valores }] }
     ------------------------------------------------------------------ */
  function lineas(cont, d, opc) {
    opc = opc || {};
    var W = Math.max(cont.clientWidth, 280), H = opc.alto || 240, m = { t: 12, r: 16, b: 28, l: 36 };
    var n = d.etiquetas.length, pw = W - m.l - m.r, ph = H - m.t - m.b;
    var maxV = 0; d.series.forEach(function (s) { s.valores.forEach(function (v) { if (v > maxV) maxV = v; }); });
    var esc_ = escalaBonita(maxV, 4);
    function X(i) { return m.l + (n <= 1 ? pw / 2 : i / (n - 1) * pw); }
    function Y(v) { return m.t + ph - v / esc_.max * ph; }
    var s = '<svg class="chart" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opc.titulo || 'Tendencia') + '">';
    s += '<g class="rejilla eje">';
    for (var v = 0; v <= esc_.max; v += esc_.paso) {
      s += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (Math.round(Y(v)) + .5) + '" y2="' + (Math.round(Y(v)) + .5) + '"/>';
      s += '<text x="' + (m.l - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + num(v) + '</text>';
    }
    var cada = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 70))));
    for (var i = 0; i < n; i += cada) s += '<text x="' + X(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(d.etiquetas[i]) + '</text>';
    s += '</g>';
    d.series.forEach(function (se) {
      var pts = se.valores.map(function (v, i) { return X(i).toFixed(1) + ',' + Y(v).toFixed(1); });
      s += '<path d="M' + pts.join('L') + 'L' + X(n - 1) + ',' + Y(0) + 'L' + X(0) + ',' + Y(0) + 'Z" style="fill:' + se.color + ';opacity:.08"/>';
      s += '<polyline points="' + pts.join(' ') + '" fill="none" style="stroke:' + se.color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      var ult = se.valores.length - 1;
      s += '<circle cx="' + X(ult) + '" cy="' + Y(se.valores[ult]) + '" r="4" style="fill:' + se.color + ';stroke:var(--surface)" stroke-width="2"/>';
    });
    s += '<line class="cruz" y1="' + m.t + '" y2="' + (m.t + ph) + '" style="stroke:var(--border-e);display:none" stroke-width="1"/>';
    d.series.forEach(function (se, k) { s += '<circle class="pt pt' + k + '" r="4.5" style="fill:' + se.color + ';stroke:var(--surface);display:none" stroke-width="2"/>'; });
    s += '<rect class="hit" x="' + m.l + '" y="0" width="' + pw + '" height="' + H + '"/>';
    s += '</svg>';
    cont.innerHTML = s;
    var svg = cont.querySelector('svg'), cruz = svg.querySelector('.cruz'), hit = svg.querySelector('.hit'), tt = tooltip(cont);
    hit.addEventListener('mousemove', function (ev) {
      var p = posRel(ev, cont), i = Math.round((p.x - m.l) / pw * (n - 1));
      i = Math.max(0, Math.min(n - 1, i));
      cruz.setAttribute('x1', X(i)); cruz.setAttribute('x2', X(i)); cruz.style.display = '';
      d.series.forEach(function (se, k) { var c = svg.querySelector('.pt' + k); c.setAttribute('cx', X(i)); c.setAttribute('cy', Y(se.valores[i])); c.style.display = ''; });
      tt.mostrar('<b>' + esc(d.titulos ? d.titulos[i] : d.etiquetas[i]) + '</b>' + d.series.map(function (se) { return fila(se.color, se.nombre, num(se.valores[i])); }).join(''), X(i), p.y);
    });
    hit.addEventListener('mouseleave', function () { cruz.style.display = 'none'; svg.querySelectorAll('.pt').forEach(function (c) { c.style.display = 'none'; }); tt.ocultar(); });
  }

  /* ------------------------------------------------------------------
     Anillo de avance (un valor sobre un total)
     ------------------------------------------------------------------ */
  function anillo(valor, total, color, tam) {
    tam = tam || 132;
    var r = (tam - 16) / 2, c = 2 * Math.PI * r, p = total ? valor / total : 0;
    var txt = total ? Math.round(p * 100) + '%' : '—';
    return '<svg width="' + tam + '" height="' + tam + '" viewBox="0 0 ' + tam + ' ' + tam + '" role="img" aria-label="' + txt + ' resuelto">' +
      '<circle cx="' + tam / 2 + '" cy="' + tam / 2 + '" r="' + r + '" fill="none" style="stroke:var(--surface-2)" stroke-width="10"/>' +
      '<circle cx="' + tam / 2 + '" cy="' + tam / 2 + '" r="' + r + '" fill="none" style="stroke:' + color + '" stroke-width="10" stroke-linecap="round" ' +
      'stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 ' + tam / 2 + ' ' + tam / 2 + ')"/>' +
      '<text x="50%" y="50%" text-anchor="middle" dy="7" style="font:600 24px Inter,Segoe UI,sans-serif;fill:var(--tx-title)">' + txt + '</text></svg>';
  }

  /* ------------------------------------------------------------------
     Tarjeta de gráfica con leyenda y alternancia a tabla
     ------------------------------------------------------------------ */
  function leyenda(items, linea) {
    return '<div class="leyenda">' + items.map(function (it) { return '<span><i class="' + (linea ? 'linea' : '') + '" style="background:' + it.color + '"></i>' + esc(it.nombre) + '</span>'; }).join('') + '</div>';
  }
  function tablaDatos(cabeceras, filas) {
    return '<table class="tabla-datos"><thead><tr>' + cabeceras.map(function (c, i) { return '<th' + (i ? ' style="text-align:right"' : '') + '>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      filas.map(function (f) { return '<tr>' + f.map(function (v, i) { return i ? '<td class="n">' + (typeof v === 'number' ? num(v) : esc(v)) + '</td>' : '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }

  window.GRAF = { barrasH: barrasH, apiladasH: apiladasH, lineas: lineas, anillo: anillo, leyenda: leyenda, tablaDatos: tablaDatos };
})();
