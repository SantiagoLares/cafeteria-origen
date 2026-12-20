/* =============================================================================
   Cafetería Origen — carrito, envío y seguimiento de pedidos vía GraphQL
   ============================================================================= */
(function () {
  'use strict';

  var CARRITO_KEY = 'origen.carrito';

  var MUTATION_CREAR_PEDIDO =
    'mutation CrearPedido($input: NuevoPedidoInput!) {' +
    '  crearPedido(input: $input) { id estado total mesa { numero } }' +
    '}';

  var QUERY_PEDIDO =
    'query Pedido($id: ID!) {' +
    '  pedido(id: $id) {' +
    '    id estado total mesa { numero }' +
    '    items { cantidad subtotal producto { nombre } }' +
    '  }' +
    '}';

  var carrito = cargarCarrito();

  function $(sel) { return document.querySelector(sel); }

  function money(valor) {
    return Number(valor || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  }

  function guardarCarrito() {
    try {
      localStorage.setItem(CARRITO_KEY, JSON.stringify(carrito));
    } catch (e) { /* almacenamiento no disponible */ }
  }

  function cargarCarrito() {
    try {
      return JSON.parse(localStorage.getItem(CARRITO_KEY)) || [];
    } catch (e) {
      return [];
    }
  }

  function agregarAlCarrito(producto) {
    if (!producto) return;
    var existente = null;
    for (var i = 0; i < carrito.length; i++) {
      if (String(carrito[i].id) === String(producto.id)) existente = carrito[i];
    }
    if (existente) {
      existente.cantidad += 1;
    } else {
      carrito.push({
        id: String(producto.id),
        nombre: producto.nombre || 'Producto',
        precio: Number(producto.precio || 0),
        cantidad: 1,
      });
    }
    guardarCarrito();
    renderCarrito();
  }

  function cambiarCantidad(indice, delta) {
    var item = carrito[indice];
    if (!item) return;
    item.cantidad += delta;
    if (item.cantidad <= 0) carrito.splice(indice, 1);
    guardarCarrito();
    renderCarrito();
  }

  function quitarDelCarrito(indice) {
    carrito.splice(indice, 1);
    guardarCarrito();
    renderCarrito();
  }

  function renderCarrito() {
    var cont = $('#carrito');
    var lista = $('#resumen-carrito');
    var totalEl = $('#resumen-total');
    if (!cont || !lista || !totalEl) return;

    var total = 0;
    cont.textContent = '';
    lista.textContent = '';

    if (carrito.length === 0) {
      var mensaje = document.createElement('p');
      mensaje.className = 'empty';
      mensaje.textContent = 'El carrito está vacío.';
      cont.appendChild(mensaje);
      totalEl.textContent = money(0);
      return;
    }

    carrito.forEach(function (item, i) {
      var subtotal = item.precio * item.cantidad;
      total += subtotal;

      var cartItem = document.createElement('div');
      cartItem.className = 'cart-item';

      var info = document.createElement('div');
      var nombre = document.createElement('div');
      nombre.className = 'cart-item-name';
      nombre.textContent = item.nombre;
      var meta = document.createElement('div');
      meta.className = 'cart-item-meta';
      meta.textContent = money(item.precio) + ' c/u';
      info.appendChild(nombre);
      info.appendChild(meta);

      var cantidadControl = document.createElement('div');
      cantidadControl.className = 'qty-control';

      var menos = document.createElement('button');
      menos.type = 'button';
      menos.setAttribute('data-acc', 'menos');
      menos.setAttribute('data-i', String(i));
      menos.textContent = '−';

      var cantidad = document.createElement('span');
      cantidad.textContent = String(item.cantidad);

      var mas = document.createElement('button');
      mas.type = 'button';
      mas.setAttribute('data-acc', 'mas');
      mas.setAttribute('data-i', String(i));
      mas.textContent = '+';

      cantidadControl.appendChild(menos);
      cantidadControl.appendChild(cantidad);
      cantidadControl.appendChild(mas);

      var acciones = document.createElement('div');
      var precio = document.createElement('div');
      precio.className = 'cart-item-price';
      precio.textContent = money(subtotal);

      var quitar = document.createElement('button');
      quitar.type = 'button';
      quitar.className = 'link-danger';
      quitar.setAttribute('data-acc', 'quitar');
      quitar.setAttribute('data-i', String(i));
      quitar.textContent = 'Quitar';

      acciones.appendChild(precio);
      acciones.appendChild(quitar);

      cartItem.appendChild(info);
      cartItem.appendChild(cantidadControl);
      cartItem.appendChild(acciones);
      cont.appendChild(cartItem);

      var li = document.createElement('li');
      var detalle = document.createElement('span');
      detalle.textContent = item.nombre + ' × ' + item.cantidad;
      var subtotalResumen = document.createElement('span');
      subtotalResumen.textContent = money(subtotal);
      li.appendChild(detalle);
      li.appendChild(subtotalResumen);
      lista.appendChild(li);
    });

    totalEl.textContent = money(total);
  }

  function enviarPedido(evento) {
    evento.preventDefault();
    var feedback = $('#pedido-feedback');
    feedback.className = 'form-feedback';
    feedback.textContent = 'Enviando…';

    var mesaRaw = $('#pedido-mesa').value.trim();
    var mesaId = null;
    if (mesaRaw !== '') {
      if (!/^\d+$/.test(mesaRaw)) {
        feedback.className = 'form-feedback is-error';
        feedback.textContent = 'El número de mesa debe ser un entero positivo.';
        return;
      }
      mesaId = Number(mesaRaw);
    }

    var input = {
      mesaId: mesaId,
      items: carrito.map(function (item) {
        return { productoId: String(item.id), cantidad: Number(item.cantidad) };
      }),
    };

    window.Origen.consultar(MUTATION_CREAR_PEDIDO, { input: input })
      .then(function (data) {
        var pedido = data.crearPedido;
        var destino = pedido.mesa ? 'Mesa ' + pedido.mesa.numero : 'Retiro en barra';
        feedback.className = 'form-feedback is-ok';
        feedback.textContent =
          '¡Pedido #' + pedido.id + ' enviado! (' + destino + ' · Total ' + money(pedido.total) + ')';

        var inputSeguimiento = $('#seguir-pedido-id');
        if (inputSeguimiento) inputSeguimiento.value = String(pedido.id);

        carrito = [];
        guardarCarrito();
        renderCarrito();
        $('#form-pedido').reset();
      })
      .catch(function (err) {
        // Conserva el estado del carrito si el pedido es rechazado.
        feedback.className = 'form-feedback is-error';
        feedback.textContent = 'No pudimos enviar el pedido: ' + (err.message || 'error desconocido');
      });
  }

  function seguirPedido(evento) {
    evento.preventDefault();
    var salida = $('#seguimiento-resultado');
    var id = ($('#seguir-pedido-id').value || '').trim();
    salida.textContent = 'Consultando…';

    window.Origen.consultar(QUERY_PEDIDO, { id: id })
      .then(function (data) {
        salida.textContent = '';
        if (!data.pedido) {
          salida.textContent = 'No encontramos un pedido con ese número.';
          return;
        }
        var p = data.pedido;
        var cabecera = document.createElement('p');
        var destino = p.mesa ? 'Mesa ' + p.mesa.numero : 'Retiro en barra';
        cabecera.textContent =
          'Pedido #' + p.id + ' · Estado: ' + p.estado + ' · ' + destino + ' · Total: ' + money(p.total);
        salida.appendChild(cabecera);

        var ul = document.createElement('ul');
        ul.className = 'summary-list';
        p.items.forEach(function (it) {
          var li = document.createElement('li');
          var nombre = document.createElement('span');
          nombre.textContent = it.producto.nombre + ' × ' + it.cantidad;
          var sub = document.createElement('span');
          sub.textContent = money(it.subtotal);
          li.appendChild(nombre);
          li.appendChild(sub);
          ul.appendChild(li);
        });
        salida.appendChild(ul);
      })
      .catch(function (err) {
        salida.textContent = 'Error al consultar el pedido: ' + (err.message || 'error desconocido');
      });
  }

  function init() {
    var cont = $('#carrito');
    if (cont) {
      cont.addEventListener('click', function (e) {
        var btn = e.target.closest('button');
        if (!btn) return;
        var i = Number(btn.getAttribute('data-i'));
        var accion = btn.getAttribute('data-acc');
        if (accion === 'mas') cambiarCantidad(i, 1);
        else if (accion === 'menos') cambiarCantidad(i, -1);
        else if (accion === 'quitar') quitarDelCarrito(i);
      });
    }

    var formPedido = $('#form-pedido');
    if (formPedido) formPedido.addEventListener('submit', enviarPedido);

    var formSeguir = $('#form-seguir-pedido');
    if (formSeguir) formSeguir.addEventListener('submit', seguirPedido);

    renderCarrito();
  }

  window.Origen = window.Origen || {};
  window.Origen.agregarAlCarrito = agregarAlCarrito;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();