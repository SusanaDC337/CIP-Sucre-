/*
 * Sección "Espacios del CIP" — vista de máquinas a pantalla completa.
 *
 * Solo las tarjetas con la clase .espacio-toggle abren la vista. Los datos
 * salen de data/maquinas.json: nada de contenido de máquinas escrito acá.
 */
(function () {
  'use strict';

  var grid = document.querySelector('.espacios-grid');
  if (!grid) return;

  var panel = document.getElementById('panel-maquinas');
  var tabsEl = panel && panel.querySelector('.mp-tabs');
  var contenido = panel && panel.querySelector('.mp-content');
  var tituloEl = document.getElementById('mp-titulo');
  var cerrarBtn = document.getElementById('mp-cerrar');
  var burbujas = Array.prototype.slice.call(document.querySelectorAll('.burbuja-maquinas'));
  var seccion = document.getElementById('espacios');
  var toggles = Array.prototype.slice.call(document.querySelectorAll('.espacio-toggle'));

  if (!panel || !tabsEl || !contenido || !toggles.length) return;

  var DATA_URL = 'data/maquinas.json';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  var datos = null;
  var cargando = null;
  var indicePorLab = {};
  var abierta = null;
  var seccionEnVista = false;
  var temporizadorCierre = null;
  var timerSlides = null;

  /* ---------- datos ---------- */

  function cargarDatos() {
    if (datos) return Promise.resolve(datos);
    if (cargando) return cargando;

    cargando = fetch(DATA_URL, { credentials: 'same-origin', cache: 'no-cache' })
      .then(function (respuesta) {
        if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
        return respuesta.json();
      })
      .then(function (json) {
        if (!json || !Array.isArray(json.maquinas)) throw new Error('formato inválido');
        datos = json;
        return datos;
      })
      .catch(function (error) {
        cargando = null;
        throw error;
      });

    return cargando;
  }

  function maquinasDe(labId) {
    return datos.maquinas.filter(function (m) { return m.laboratorio === labId; });
  }

  function nombreLaboratorio(labId) {
    if (datos && datos.laboratorios && datos.laboratorios[labId]) {
      return datos.laboratorios[labId];
    }
    return 'Laboratorio';
  }

  /* ---------- abrir / cerrar ---------- */

  function abrir(tarjeta) {
    var labId = tarjeta.getAttribute('data-laboratorio');

    clearTimeout(temporizadorCierre);
    abierta = tarjeta;

    toggles.forEach(function (t) {
      t.setAttribute('aria-expanded', t === tarjeta ? 'true' : 'false');
    });

    ocultarBurbujas();

    if (tituloEl) tituloEl.textContent = 'Cargando máquinas…';
    contenido.textContent = '';
    tabsEl.textContent = '';

    panel.hidden = false;
    document.body.classList.add('mp-bloqueado');

    if (reduce.matches) {
      panel.classList.add('is-visible');
    } else {
      void panel.offsetHeight;
      requestAnimationFrame(function () {
        panel.classList.add('is-visible');
      });
    }

    if (cerrarBtn) cerrarBtn.focus();

    cargarDatos()
      .then(function () {
        if (abierta !== tarjeta) return;
        if (tituloEl) tituloEl.textContent = 'Máquinas — ' + nombreLaboratorio(labId);
        pintar(labId);
      })
      .catch(function () {
        if (abierta !== tarjeta) return;
        if (tituloEl) tituloEl.textContent = 'Máquinas del laboratorio';
        contenido.textContent = '';
        var error = document.createElement('p');
        error.className = 'mp-estado';
        error.textContent = 'No se pudieron cargar las máquinas. Intenta de nuevo en unos minutos.';
        contenido.appendChild(error);
      });
  }

  function cerrar() {
    if (!abierta) return;

    detenerSlideshow();

    var origen = abierta;
    abierta = null;

    toggles.forEach(function (t) { t.setAttribute('aria-expanded', 'false'); });

    panel.classList.remove('is-visible');
    document.body.classList.remove('mp-bloqueado');

    var terminar = function () {
      panel.hidden = true;
      clearTimeout(temporizadorCierre);
    };

    if (reduce.matches) {
      terminar();
    } else {
      temporizadorCierre = setTimeout(terminar, 260);
    }

    if (origen && origen.focus) origen.focus();

    if (seccionEnVista) {
      setTimeout(mostrarBurbujas, reduce.matches ? 0 : 280);
    }
  }

  /* ---------- render ---------- */

  function crearImagen(im) {
    var img = document.createElement('img');
    img.src = im.archivo;
    img.alt = im.alt || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    if (im.ancho && im.alto) {
      img.width = im.ancho;
      img.height = im.alto;
    }
    return img;
  }

  /* ---------- galería alternada: foto de catálogo + fotos reales ---------- */

  function detenerSlideshow() {
    if (timerSlides !== null) {
      clearInterval(timerSlides);
      timerSlides = null;
    }
  }

  function iniciarSlideshow(capas) {
    detenerSlideshow();
    if (reduce.matches || capas.length < 2) return;

    var actual = 0;
    timerSlides = setInterval(function () {
      if (!abierta) { detenerSlideshow(); return; }
      capas[actual].classList.remove('is-activa');
      actual = (actual + 1) % capas.length;
      capas[actual].classList.add('is-activa');
    }, 3000);
  }

  function crearSlideshow(principal, reales) {
    var caja = document.createElement('div');
    caja.className = 'mp-foto mp-slideshow';

    var capas = [principal].concat(reales).map(function (im, i) {
      var img = crearImagen(im);
      img.classList.add('mp-slide');
      img.loading = 'eager';
      if (i === 0) img.classList.add('is-activa');
      caja.appendChild(img);
      return img;
    });

    iniciarSlideshow(capas);
    return caja;
  }

  function bloqueLista(titulo, items) {
    var bloque = document.createElement('div');
    bloque.className = 'mp-bloque';
    var h4 = document.createElement('h4');
    h4.textContent = titulo;
    var ul = document.createElement('ul');
    items.forEach(function (texto) {
      var li = document.createElement('li');
      li.textContent = texto;
      ul.appendChild(li);
    });
    bloque.appendChild(h4);
    bloque.appendChild(ul);
    return bloque;
  }

  function bloqueTexto(titulo, texto) {
    var bloque = document.createElement('div');
    bloque.className = 'mp-bloque';
    var h4 = document.createElement('h4');
    h4.textContent = titulo;
    var p = document.createElement('p');
    p.textContent = texto;
    bloque.appendChild(h4);
    bloque.appendChild(p);
    return bloque;
  }

  function renderMaquina(maquina) {
    detenerSlideshow();

    var imagenes = maquina.imagenes || [];
    var principal = imagenes.filter(function (i) { return i.tipo === 'maquina'; })[0];
    var reales = imagenes.filter(function (i) { return i.tipo === 'real'; });
    var extras = imagenes.filter(function (i) { return i.tipo !== 'maquina' && i.tipo !== 'real'; });

    contenido.textContent = '';
    contenido.setAttribute('aria-labelledby', 'mp-tab-' + maquina.id);

    // el nombre de la máquina va arriba, a todo el ancho
    var h3 = document.createElement('h3');
    h3.className = 'mp-titulo';
    h3.textContent = maquina.nombre;
    contenido.appendChild(h3);

    if (maquina.subtitulo && String(maquina.subtitulo).trim()) {
      var sub = document.createElement('p');
      sub.className = 'mp-sub mp-sub--arriba';
      sub.textContent = maquina.subtitulo;
      contenido.appendChild(sub);
    }

    var fila = document.createElement('div');
    fila.className = 'mp-grid';

    if (principal) {
      if (reales.length) {
        fila.appendChild(crearSlideshow(principal, reales));
      } else {
        var foto = document.createElement('div');
        foto.className = 'mp-foto';
        foto.appendChild(crearImagen(principal));
        fila.appendChild(foto);
      }
    } else {
      fila.className += ' mp-grid--simple';
    }

    var info = document.createElement('div');
    info.className = 'mp-info';

    if (Array.isArray(maquina.caracteristicas) && maquina.caracteristicas.length) {
      info.appendChild(bloqueLista('Características', maquina.caracteristicas));
    }

    if (maquina.trabajos_que_puedes_realizar && String(maquina.trabajos_que_puedes_realizar).trim()) {
      info.appendChild(bloqueTexto('Trabajos que puedes realizar', maquina.trabajos_que_puedes_realizar));
    }

    fila.appendChild(info);
    contenido.appendChild(fila);

    if (extras.length) {
      var filaExtras = document.createElement('div');
      filaExtras.className = 'mp-extra';
      extras.forEach(function (im) {
        var figura = document.createElement('figure');
        figura.appendChild(crearImagen(im));
        filaExtras.appendChild(figura);
      });
      contenido.appendChild(filaExtras);
    }
  }

  function seleccionar(labId, lista, indice, moverFoco) {
    indicePorLab[labId] = indice;

    Array.prototype.forEach.call(tabsEl.children, function (tab, i) {
      var activo = i === indice;
      tab.setAttribute('aria-selected', activo ? 'true' : 'false');
      tab.tabIndex = activo ? 0 : -1;
    });

    if (moverFoco && tabsEl.children[indice]) tabsEl.children[indice].focus();
    renderMaquina(lista[indice]);
  }

  function pintar(labId) {
    var lista = maquinasDe(labId);

    tabsEl.textContent = '';
    contenido.textContent = '';

    if (!lista.length) {
      var vacio = document.createElement('p');
      vacio.className = 'mp-estado';
      vacio.textContent = 'Este laboratorio todavía no tiene máquinas registradas.';
      contenido.appendChild(vacio);
      return;
    }

    var indice = Math.min(indicePorLab[labId] || 0, lista.length - 1);
    indicePorLab[labId] = indice;

    lista.forEach(function (maquina, i) {
      var tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'mp-dot';
      tab.id = 'mp-tab-' + maquina.id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', i === indice ? 'true' : 'false');
      tab.setAttribute('aria-controls', 'mp-tabpanel');
      tab.setAttribute('aria-label', maquina.nombre);
      tab.tabIndex = i === indice ? 0 : -1;

      // burbuja con el nombre de la máquina al pasar el cursor o enfocar
      var tip = document.createElement('span');
      tip.className = 'mp-dot-tip';
      tip.setAttribute('aria-hidden', 'true');
      tip.textContent = maquina.nombre;
      tab.appendChild(tip);

      tab.addEventListener('click', function () {
        seleccionar(labId, lista, i, false);
      });

      tab.addEventListener('keydown', function (evento) {
        var total = lista.length;
        var destino = null;

        if (evento.key === 'ArrowRight') destino = (i + 1) % total;
        else if (evento.key === 'ArrowLeft') destino = (i - 1 + total) % total;
        else if (evento.key === 'Home') destino = 0;
        else if (evento.key === 'End') destino = total - 1;

        if (destino === null) return;
        evento.preventDefault();
        seleccionar(labId, lista, destino, true);
      });

      tabsEl.appendChild(tab);
    });

    renderMaquina(lista[indice]);
  }

  /* ---------- burbuja ---------- */

  function posicionarBurbujas() {
    var cajaGrid = grid.getBoundingClientRect();

    burbujas.forEach(function (burbuja) {
      if (burbuja.hidden) return;

      var indice = parseInt(burbuja.getAttribute('data-destino'), 10) || 0;
      var tarjeta = toggles[indice] || toggles[0];
      var cajaTarjeta = tarjeta.getBoundingClientRect();
      var alto = burbuja.offsetHeight;
      var ancho = burbuja.offsetWidth;

      var izquierda = cajaTarjeta.left - cajaGrid.left;
      var arriba = cajaTarjeta.top - cajaGrid.top - alto - 22;

      var maxIzquierda = grid.clientWidth - ancho - 8;
      izquierda = Math.max(8, Math.min(izquierda, maxIzquierda));
      arriba = Math.max(-(alto + 30), arriba);

      burbuja.style.left = izquierda + 'px';
      burbuja.style.top = arriba + 'px';
    });
  }

  function mostrarBurbujas() {
    // nunca por encima de la vista de máquinas
    if (abierta || !burbujas.length) return;
    var algunaOculta = false;
    burbujas.forEach(function (b) {
      if (b.hidden) { b.hidden = false; algunaOculta = true; }
    });
    if (algunaOculta) posicionarBurbujas();
  }

  function ocultarBurbujas() {
    burbujas.forEach(function (b) { b.hidden = true; });
  }

  /* ---------- eventos ---------- */

  toggles.forEach(function (tarjeta) {
    tarjeta.addEventListener('click', function () {
      abrir(tarjeta);
    });
  });

  if (cerrarBtn) cerrarBtn.addEventListener('click', cerrar);

  panel.addEventListener('click', function (evento) {
    if (evento.target === panel) cerrar();
  });

  document.addEventListener('keydown', function (evento) {
    if (!abierta) return;

    if (evento.key === 'Escape') {
      evento.preventDefault();
      cerrar();
      return;
    }

    // foco encerrado dentro de la vista
    if (evento.key !== 'Tab') return;
    var foco = Array.prototype.slice.call(
      panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
    ).filter(function (el) { return el.offsetParent !== null; });
    if (!foco.length) return;

    var primero = foco[0];
    var ultimo = foco[foco.length - 1];

    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  });

  var temporizador;
  window.addEventListener('resize', function () {
    clearTimeout(temporizador);
    temporizador = setTimeout(posicionarBurbujas, 150);
  });

  if (seccion && burbujas.length && 'IntersectionObserver' in window) {
    var observador = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (entrada) {
        seccionEnVista = entrada.isIntersecting && entrada.intersectionRatio > 0.12;
        if (seccionEnVista) mostrarBurbujas();
        else if (!entrada.isIntersecting) ocultarBurbujas();
      });
    }, { threshold: [0, 0.12, 0.4] });

    observador.observe(seccion);
  }
})();
