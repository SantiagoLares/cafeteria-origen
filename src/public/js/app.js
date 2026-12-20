/* =============================================================================
   Cafetería Origen — lógica del sitio público (menú)
   El carrito y seguimiento viven en /js/carrito.js y las reseñas en /js/resenas.js.
   ============================================================================= */
(function () {
  'use strict';

  var estado = {
    tipo: '',
    variedad: '',
    q: '',
  };

  /* ---------------------------------------------------------------- utils */
  function $(sel) { return document.querySelector(sel); }

  function money(valor) {
    var n = Number(valor || 0);
    return n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  }

  /* ------------------------------------------------------------- catálogo */
  var QUERY_PRODUCTOS =
    'query Productos($filtro: FiltroProductos) {' +
    '  productos(filtro: $filtro) { id nombre tipo tamanio precio descripcion variedad { nombre } }' +
    '}';

  var TIPOS = { espresso: 'EXPRESO', filtrado: 'FILTRADO', pasteleria: 'PASTELERIA' };

  function aFormaDelMenu(p) {
    return {
      id: p.id,
      nombre: p.nombre,
      precio: p.precio,
      descripcion: p.descripcion,
      tipo: p.tipo.toLowerCase(),
      variedad: p.variedad ? p.variedad.nombre : null,
      tamano: p.tamanio,
    };
  }

  function cargarProductos() {
    var filtro = {};
    if (estado.tipo) filtro.tipo = TIPOS[estado.tipo];
    if (estado.variedad) filtro.origen = estado.variedad;
    if (estado.q) filtro.texto = estado.q;

    return Origen.consultar(QUERY_PRODUCTOS, { filtro: filtro })
      .then(function (data) {
        var productos = data.productos.map(aFormaDelMenu);
        renderProductos(productos);
        renderResultado({ q: estado.q }, productos.length);
      })
      .catch(function (err) {
        renderErrorProductos(err.message);
      });
  }

  function renderProductos(productos) {
    var grid = $('#productos-grid');

    if (!productos || productos.length === 0) {
      grid.textContent = '';
      var mensaje = document.createElement('p');
      mensaje.className = 'empty';
      mensaje.textContent = 'No encontramos productos con esos filtros.';
      grid.appendChild(mensaje);
      return;
    }

    grid.textContent = '';

    productos.forEach(function (p) {
      window.__productos[p.id] = p;

      var article = document.createElement('article');
      article.className = 'product-card';

      var top = document.createElement('div');
      top.className = 'product-top';

      var nombre = document.createElement('h3');
      nombre.className = 'product-name';
      nombre.textContent = p.nombre;

      var precio = document.createElement('span');
      precio.className = 'product-price';
      precio.textContent = money(p.precio);

      top.appendChild(nombre);
      top.appendChild(precio);

      var tags = document.createElement('div');
      tags.className = 'product-tags';

      function agregarTag(texto, clase) {
        var tag = document.createElement('span');
        tag.className = clase;
        tag.textContent = texto;
        tags.appendChild(tag);
      }

      agregarTag(p.tipo, 'tag');
      if (p.variedad) agregarTag(p.variedad, 'tag tag-origen');
      if (p.tamano) agregarTag(p.tamano, 'tag');

      var descripcion = document.createElement('p');
      descripcion.className = 'product-desc';
      descripcion.textContent = p.descripcion;

      var boton = document.createElement('button');
      boton.className = 'btn btn-ghost btn-agregar';
      boton.setAttribute('data-id', p.id);
      boton.textContent = 'Agregar';

      article.appendChild(top);
      article.appendChild(tags);
      article.appendChild(descripcion);
      article.appendChild(boton);

      grid.appendChild(article);
    });
  }

  function renderResultado(filtros, total) {
    var el = $('#resultado-busqueda');
    el.textContent = '';

    if (filtros && filtros.q) {
      var strong = document.createElement('strong');
      strong.textContent = filtros.q;
      el.appendChild(document.createTextNode('Resultados para '));
      el.appendChild(strong);
      el.appendChild(document.createTextNode(' — ' + total + ' producto(s)'));
    } else {
      el.textContent = total + ' producto(s) en el menú';
    }
  }

  function renderErrorProductos(mensaje) {
    var grid = $('#productos-grid');
    var error = document.createElement('p');
    error.className = 'empty';
    error.textContent = 'No se pudo cargar el menú: ' + (mensaje || 'error desconocido');
    grid.textContent = '';
    grid.appendChild(error);
  }

  /* ------------------------------------------------------------- listeners */
  function init() {
    window.__productos = {};

    document.querySelectorAll('.chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        document.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        estado.tipo = chip.getAttribute('data-tipo');
        cargarProductos();
      });
    });

    $('#filtro-variedad').addEventListener('change', function (e) {
      estado.variedad = e.target.value;
      cargarProductos();
    });

    var temporizador = null;
    $('#filtro-busqueda').addEventListener('input', function (e) {
      estado.q = e.target.value;
      clearTimeout(temporizador);
      temporizador = setTimeout(cargarProductos, 250);
    });

    $('#productos-grid').addEventListener('click', function (e) {
      var btn = e.target.closest('.btn-agregar');
      if (!btn) return;
      var producto = window.__productos[btn.getAttribute('data-id')];
      if (window.Origen && window.Origen.agregarAlCarrito) {
        window.Origen.agregarAlCarrito(producto);
      }
    });

    cargarProductos();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();