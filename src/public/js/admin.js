/* =============================================================================
   Cafetería Origen — lógica del panel de administración
   ============================================================================= */
(function () {
  'use strict';

  var API = '/api';
  var usuario = null;
  var productosCache = {};

  function $(sel) {
    return document.querySelector(sel);
  }

  function $$(sel) {
    return Array.prototype.slice.call(document.querySelectorAll(sel));
  }

  function money(valor) {
    return Number(valor || 0).toLocaleString('es-AR', {
      style: 'currency',
      currency: 'ARS'
    });
  }

  function renderKpis(contenedor, kpis) {
    contenedor.textContent = '';

    kpis.forEach(function (k) {
      var tarjeta = document.createElement('div');
      tarjeta.className = 'kpi';

      var label = document.createElement('div');
      label.className = 'kpi-label';
      label.textContent = k.label;

      var value = document.createElement('div');
      value.className = 'kpi-value';
      value.textContent = k.value;

      tarjeta.appendChild(label);
      tarjeta.appendChild(value);
      contenedor.appendChild(tarjeta);
    });
  }

  /* ------------------------------------------------------------ Token CSRF */

  var tokenCsrf = null;

  function obtenerToken() {
    if (tokenCsrf) return Promise.resolve(tokenCsrf);

    return fetch(API + '/csrf-token', {
      credentials: 'same-origin'
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        tokenCsrf = d.csrfToken;
        return tokenCsrf;
      });
  }

  function api(url, opciones) {
    opciones = opciones || {};

    var metodo = (opciones.method || 'GET').toUpperCase();

    var pedirToken = metodo === 'GET'
      ? Promise.resolve(null)
      : obtenerToken();

    return pedirToken.then(function (token) {
      if (token) {
        opciones.headers = Object.assign(
          {},
          opciones.headers,
          { 'X-CSRF-Token': token }
        );
      }

      return fetch(API + url, opciones);
    }).then(function (res) {
      if (res.status === 403) {
        tokenCsrf = null;
      }

      return res.json().catch(function () {
        return {};
      }).then(function (data) {
        return {
          ok: res.ok,
          status: res.status,
          data: data
        };
      });
    });
  }

  function postJSON(url, cuerpo) {
    return api(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {})
    });
  }

  function putJSON(url, cuerpo) {
    return api(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {})
    });
  }

  function patchJSON(url, cuerpo) {
    return api(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {})
    });
  }

  function feedback(el, mensaje, ok) {
    el.className =
      'form-feedback ' + (ok ? 'is-ok' : 'is-error');

    el.textContent = mensaje;
  }

  /* ------------------------------------------------------------------ login */

  var SESION_PANEL =
    'query SesionPanel { yo { id usuario rol } }';

  var LOGIN_PANEL =
    'mutation LoginPanel($usuario: String!, $contrasena: String!) {' +
    '  login(usuario: $usuario, contrasena: $contrasena) { id usuario rol }' +
    '}';

  var LOGOUT_PANEL =
    'mutation LogoutPanel { logout }';

  function iniciarSesion(evento) {
    evento.preventDefault();

    var caja = $('#login-feedback');
    caja.className = 'form-feedback';

    window.Origen.consultar(LOGIN_PANEL, {
      usuario: $('#login-usuario').value,
      contrasena: $('#login-password').value
    }).then(function (datos) {
      usuario = datos.login;
      $('#login-password').value = '';
      mostrarPanel();
    }).catch(function (error) {
      feedback(
        caja,
        'No pudimos iniciar sesión: ' + error.message,
        false
      );
    });
  }

  function cerrarSesion() {
    window.Origen.consultar(LOGOUT_PANEL, {}).then(function () {
      usuario = null;

      $('#vista-login').hidden = false;
      $('#vista-panel').hidden = true;
      $('#admin-user').textContent = '';
    });
  }

  function mostrarPanel() {
    $('#vista-login').hidden = true;
    $('#vista-panel').hidden = false;

    var adminUser = $('#admin-user');

    adminUser.textContent =
      'Sesión de ' + usuario.usuario + ' · rol: ' + usuario.rol;

    $('#panel-bienvenida').textContent =
      'Hola, ' + usuario.usuario;

    cargarTodo();
  }

  function cargarTodo() {
    cargarResumen();
    cargarPedidos();
    cargarProductos();
    cargarReportes();
    cargarUsuarios();
  }

  /* ---------------------------------------------------------------- resumen */

  function cargarResumen() {
    api('/reportes/facturacion').then(function (f) {
      api('/reportes/mas-vendido').then(function (m) {
        api('/reportes/cantidad-vendida').then(function (c) {
          var mas = m.data.producto;

          var kpis = [
            {
              label: 'Facturación total',
              value: money(f.data.facturado)
            },
            {
              label: 'Pedidos registrados',
              value: f.data.pedidos
            },
            {
              label: 'Producto más vendido',
              value: mas ? mas.nombre : '—'
            },
            {
              label: 'Unidades por tipo',
              value: Object.keys(c.data.cantidadVendida || {})
                .map(function (k) {
                  return k + ': ' + c.data.cantidadVendida[k];
                })
                .join(' · ') || '—'
            }
          ];

          renderKpis($('#kpis'), kpis);
        });
      });
    });
  }

  /* --------------------------------------------------------------- pedidos */

  var LIMITE_PEDIDOS = 20;
  var offsetPedidos = 0;
  var hayMasPedidos = false;
  var cargandoPedidos = false;
  var sesionPedidos = null;

  var filtrosPedidos = {
    estado: null,
    mesaId: null
  };

  var QUERY_PEDIDOS =
    'query PedidosPanel($estado: EstadoPedido, $mesaId: Int, $offset: Int!) {' +
    '  pedidos(estado: $estado, mesaId: $mesaId, limite: 20, offset: $offset) {' +
    '    id mesa { numero } estado total creadoEn' +
    '  }' +
    '  ultimos: pedidos(limite: 5) {' +
    '    id mesa { numero } estado total creadoEn' +
    '  }' +
    '}';

  var MUTATION_ESTADO_PEDIDO =
    'mutation CambiarEstadoPanel($id: ID!, $estado: EstadoPedido!) {' +
    '  cambiarEstadoPedido(id: $id, estado: $estado) {' +
    '    id estado' +
    '  }' +
    '}';

  var TRANSICIONES_PEDIDOS = {
    PENDIENTE: ['EN_PREPARACION', 'CANCELADO'],
    EN_PREPARACION: ['LISTO'],
    LISTO: ['ENTREGADO'],
    ENTREGADO: [],
    CANCELADO: []
  };

  var ETIQUETAS_ESTADOS = {
    PENDIENTE: 'Pendiente',
    EN_PREPARACION: 'En preparación',
    LISTO: 'Listo',
    ENTREGADO: 'Entregado',
    CANCELADO: 'Cancelado'
  };

  var CLASES_ESTADOS = {
    PENDIENTE: 'badge-abierto',
    EN_PREPARACION: 'badge-preparando',
    LISTO: 'badge-listo',
    ENTREGADO: 'badge-entregado',
    CANCELADO: ''
  };

  function rolPedidos() {
    return usuario
      ? String(usuario.rol || '').toUpperCase()
      : '';
  }

  function puedeConsultarPedidos() {
    return ['ADMIN', 'BARISTA', 'MOZO']
      .includes(rolPedidos());
  }

  function puedeCambiarPedidos() {
    return ['ADMIN', 'BARISTA']
      .includes(rolPedidos());
  }

  function mensajePedidos(texto, ok) {
    ['#pedidos-feedback', '#ultimos-feedback']
      .forEach(function (selector) {
        var elemento = $(selector);

        if (texto) {
          feedback(elemento, texto, ok);
        } else {
          elemento.textContent = '';
          elemento.className = 'form-feedback';
        }
      });
  }

  function bloquearPedidos(valor) {
    cargandoPedidos = valor;

    $('#btn-filtrar-pedidos').disabled =
      valor || !puedeConsultarPedidos();

    $('#pedidos-anterior').disabled =
      valor || offsetPedidos === 0 || !puedeConsultarPedidos();

    $('#pedidos-siguiente').disabled =
      valor || !hayMasPedidos || !puedeConsultarPedidos();

    $$('.sel-estado').forEach(function (select) {
      select.disabled =
        valor || !puedeCambiarPedidos();
    });
  }

  function limpiarPedidosPanel() {
    $('#tabla-pedidos').textContent = '';
    $('#tabla-ultimos').textContent = '';

    offsetPedidos = 0;
    hayMasPedidos = false;

    filtrosPedidos = {
      estado: null,
      mesaId: null
    };

    $('#filtro-pedido-estado').value = '';
    $('#filtro-pedido-mesa').value = '';
    $('#pedidos-pagina').textContent = 'Página 1';
  }

  function crearCelda(valor, clase) {
    var td = document.createElement('td');

    if (clase) {
      td.className = clase;
    }

    td.textContent = valor == null
      ? ''
      : String(valor);

    return td;
  }

  function tablaPedidos(contenedor, filas, conAcciones) {
    contenedor.textContent = '';

    var mostrarAcciones =
      conAcciones && puedeCambiarPedidos();

    var thead = document.createElement('thead');
    var encabezado = document.createElement('tr');

    var columnas = [
      '#',
      'Mesa / Retiro',
      'Estado',
      'Total',
      'Fecha'
    ];

    if (mostrarAcciones) {
      columnas.push('Acciones');
    }

    columnas.forEach(function (texto) {
      var th = document.createElement('th');

      th.textContent = texto;
      encabezado.appendChild(th);
    });

    thead.appendChild(encabezado);
    contenedor.appendChild(thead);

    var tbody = document.createElement('tbody');

    if (!filas || filas.length === 0) {
      var filaVacia = document.createElement('tr');

      var celdaVacia = crearCelda(
        'No hay pedidos.',
        'empty'
      );

      celdaVacia.colSpan = columnas.length;

      filaVacia.appendChild(celdaVacia);
      tbody.appendChild(filaVacia);
    }

    (filas || []).forEach(function (pedido) {
      var fila = document.createElement('tr');

      fila.appendChild(
        crearCelda(pedido.id)
      );

      fila.appendChild(
        crearCelda(
          pedido.mesa
            ? 'Mesa ' + pedido.mesa.numero
            : 'Retiro en barra'
        )
      );

      var tdEstado = document.createElement('td');

      var badge = document.createElement('span');

      badge.className =
        'badge ' + (CLASES_ESTADOS[pedido.estado] || '');

      badge.textContent =
        ETIQUETAS_ESTADOS[pedido.estado] || pedido.estado;

      tdEstado.appendChild(badge);
      fila.appendChild(tdEstado);

      fila.appendChild(
        crearCelda(money(pedido.total), 'num')
      );

      fila.appendChild(
        crearCelda(
          new Date(pedido.creadoEn)
            .toLocaleString('es-AR')
        )
      );

      if (mostrarAcciones) {
        var tdAcciones = document.createElement('td');

        var permitidos =
          TRANSICIONES_PEDIDOS[pedido.estado] || [];

        if (permitidos.length > 0) {
          var select = document.createElement('select');

          select.className = 'sel-estado';

          select.setAttribute(
            'data-pedido',
            String(pedido.id)
          );

          select.setAttribute(
            'data-estado-actual',
            pedido.estado
          );

          [pedido.estado].concat(permitidos)
            .forEach(function (estado) {
              var option = document.createElement('option');

              option.value = estado;
              option.textContent = ETIQUETAS_ESTADOS[estado];

              option.selected =
                estado === pedido.estado;

              select.appendChild(option);
            });

          tdAcciones.appendChild(select);
        } else {
          tdAcciones.textContent = 'Sin acciones';
        }

        fila.appendChild(tdAcciones);
      }

      tbody.appendChild(fila);
    });

    contenedor.appendChild(tbody);
  }

  async function obtenerPedidosPanel(
    nuevoOffset,
    filtros,
    sesionActual
  ) {
    var datos = await window.Origen.consultar(
      QUERY_PEDIDOS,
      {
        estado: filtros.estado,
        mesaId: filtros.mesaId,
        offset: nuevoOffset
      }
    );

    // Evita renderizar respuestas de una sesión anterior.
    if (usuario !== sesionActual) {
      return false;
    }

    offsetPedidos = nuevoOffset;
    filtrosPedidos = filtros;

    hayMasPedidos =
      datos.pedidos.length === LIMITE_PEDIDOS;

    tablaPedidos(
      $('#tabla-pedidos'),
      datos.pedidos,
      true
    );

    tablaPedidos(
      $('#tabla-ultimos'),
      datos.ultimos,
      false
    );

    $('#pedidos-pagina').textContent =
      'Página ' +
      (Math.floor(offsetPedidos / LIMITE_PEDIDOS) + 1);

    return true;
  }

  function errorPedidos(error, texto) {
    // Ante pérdida de autorización no conservar datos privados visibles.
    if (
      error.codigo === 'UNAUTHENTICATED' ||
      error.codigo === 'FORBIDDEN'
    ) {
      limpiarPedidosPanel();
    }

    mensajePedidos(texto, false);
  }

  async function cargarPedidos(nuevoOffset, nuevosFiltros) {
    if (sesionPedidos !== usuario) {
      limpiarPedidosPanel();

      sesionPedidos = usuario;
      cargandoPedidos = false;
    }

    if (!puedeConsultarPedidos()) {
      limpiarPedidosPanel();

      mensajePedidos(
        'No tenés permisos para consultar pedidos.',
        false
      );

      bloquearPedidos(false);

      return;
    }

    if (cargandoPedidos) return;

    var sesionActual = usuario;

    bloquearPedidos(true);

    try {
      var renderizado = await obtenerPedidosPanel(
        typeof nuevoOffset === 'number'
          ? nuevoOffset
          : offsetPedidos,

        nuevosFiltros || filtrosPedidos,

        sesionActual
      );

      if (renderizado) {
        mensajePedidos('', true);
      }
    } catch (error) {
      if (usuario === sesionActual) {
        errorPedidos(
          error,
          'No se pudieron cargar los pedidos: ' + error.message
        );
      }
    } finally {
      if (usuario === sesionActual) {
        bloquearPedidos(false);
      }
    }
  }

  function filtrarPedidos() {
    var estado = $('#filtro-pedido-estado').value;

    var mesaTexto =
      $('#filtro-pedido-mesa').value.trim();

    var mesaId = mesaTexto === ''
      ? null
      : Number(mesaTexto);

    if (
      mesaId !== null &&
      (
        !Number.isInteger(mesaId) ||
        mesaId <= 0 ||
        mesaId > 2147483647
      )
    ) {
      mensajePedidos(
        'Ingresá un número de mesa válido.',
        false
      );

      return;
    }

    cargarPedidos(0, {
      estado: estado || null,
      mesaId: mesaId
    });
  }

  async function cambiarEstado(evento) {
    var select =
      evento.target.closest('.sel-estado');

    if (
      !select ||
      cargandoPedidos ||
      !puedeCambiarPedidos()
    ) {
      return;
    }

    var id =
      select.getAttribute('data-pedido');

    var anterior =
      select.getAttribute('data-estado-actual');

    var destino = select.value;

    var permitidos =
      TRANSICIONES_PEDIDOS[anterior] || [];

    if (!permitidos.includes(destino)) {
      select.value = anterior;

      return;
    }

    if (
      destino === 'CANCELADO' &&
      !window.confirm('¿Cancelar este pedido?')
    ) {
      select.value = anterior;

      return;
    }

    var sesionActual = usuario;

    bloquearPedidos(true);

    var actualizado = false;

    try {
      await window.Origen.consultar(
        MUTATION_ESTADO_PEDIDO,
        {
          id: String(id),
          estado: destino
        }
      );

      actualizado = true;

      if (usuario !== sesionActual) {
        return;
      }

      var renderizado = await obtenerPedidosPanel(
        offsetPedidos,
        filtrosPedidos,
        sesionActual
      );

      if (renderizado) {
        mensajePedidos(
          'Estado actualizado correctamente.',
          true
        );
      }
    } catch (error) {
      if (usuario === sesionActual) {
        select.value = anterior;

        errorPedidos(
          error,
          actualizado
            ? 'Estado actualizado, pero no se pudo recargar la tabla.'
            : 'No se pudo cambiar el estado: ' + error.message
        );
      }
    } finally {
      if (usuario === sesionActual) {
        bloquearPedidos(false);
      }
    }
  }

  /* ------------------------------------------------------------- productos */

  function cargarProductos() {
    api('/productos').then(function (resp) {
      var productos = resp.data.productos || [];

      productosCache = {};

      var contenedor = $('#tabla-productos');

      contenedor.textContent = '';

      var thead = document.createElement('thead');
      var encabezado = document.createElement('tr');

      [
        '#',
        'Nombre',
        'Tipo',
        'Origen',
        'Precio',
        'Acciones'
      ].forEach(function (texto, i) {
        var th = document.createElement('th');

        th.textContent = texto;

        if (i === 4) {
          th.className = 'num';
        }

        encabezado.appendChild(th);
      });

      thead.appendChild(encabezado);
      contenedor.appendChild(thead);

      var tbody = document.createElement('tbody');

      if (productos.length === 0) {
        var filaVacia = document.createElement('tr');
        var celdaVacia = document.createElement('td');

        celdaVacia.colSpan = 6;
        celdaVacia.className = 'empty';
        celdaVacia.textContent = 'No hay productos.';

        filaVacia.appendChild(celdaVacia);
        tbody.appendChild(filaVacia);
      }

      productos.forEach(function (p) {
        productosCache[p.id] = p;

        var fila = document.createElement('tr');

        [
          p.id,
          p.nombre,
          p.tipo,
          p.variedad || '—'
        ].forEach(function (valor) {
          var td = document.createElement('td');

          td.textContent =
            valor == null ? '' : String(valor);

          fila.appendChild(td);
        });

        var tdPrecio = document.createElement('td');

        tdPrecio.className = 'num';
        tdPrecio.textContent = money(p.precio);

        fila.appendChild(tdPrecio);

        var tdAcciones = document.createElement('td');
        var botonBorrar = document.createElement('button');

        botonBorrar.className = 'link-danger';

        botonBorrar.setAttribute(
          'data-borrar',
          String(p.id)
        );

        botonBorrar.textContent = 'Borrar';

        tdAcciones.appendChild(botonBorrar);
        fila.appendChild(tdAcciones);

        tbody.appendChild(fila);
      });

      contenedor.appendChild(tbody);
    });
  }

  function guardarProducto(evento) {
    evento.preventDefault();

    var caja = $('#producto-feedback');
    var id = $('#producto-id').value;

    var cuerpo = {
      nombre: $('#p-nombre').value,
      tipo: $('#p-tipo').value,
      variedad: $('#p-variedad').value || null,
      tamano: $('#p-tamano').value || null,

      gramos: $('#p-gramos').value
        ? Number($('#p-gramos').value)
        : null,

      precio_base:
        Number($('#p-precio-base').value || 0),

      precio_por_gramo:
        Number($('#p-precio-gramo').value || 0),

      descripcion: $('#p-descripcion').value
    };

    var peticion = id
      ? putJSON('/admin/productos/' + id, cuerpo)
      : postJSON('/admin/productos', cuerpo);

    peticion.then(function (resp) {
      if (!resp.ok) {
        feedback(
          caja,
          'No se pudo guardar: ' +
            (resp.data.error || 'error desconocido'),
          false
        );

        return;
      }

      feedback(
        caja,
        'Producto guardado correctamente.',
        true
      );

      $('#form-producto').reset();
      $('#producto-id').value = '';

      cargarProductos();
    });
  }

  function borrarProducto(evento) {
    var btn = evento.target.closest('[data-borrar]');

    if (!btn) return;

    var id = btn.getAttribute('data-borrar');

    if (!confirm('¿Borrar el producto #' + id + '?')) {
      return;
    }

    api('/admin/productos/' + id, {
      method: 'DELETE'
    }).then(function (resp) {
      if (!resp.ok) {
        alert(
          'No se pudo borrar: ' +
            (resp.data.error || 'error')
        );
      }

      cargarProductos();
    });
  }

  function limpiarFormularioProducto() {
    $('#form-producto').reset();
    $('#producto-id').value = '';
  }

  /* ---------------------------------------------------------------- upload */

  function subirArchivo(evento) {
    evento.preventDefault();

    var caja = $('#upload-feedback');
    var input = $('#archivo-subida');

    if (!input.files || !input.files[0]) {
      feedback(
        caja,
        'Elegí un archivo primero.',
        false
      );

      return;
    }

    var archivo = input.files[0];
    var lector = new FileReader();

    lector.onload = function () {
      var base64 =
        String(lector.result).split(',')[1] || '';

      postJSON('/admin/subir-archivo', {
        nombre: archivo.name,
        contenidoBase64: base64
      }).then(function (resp) {
        if (!resp.ok) {
          feedback(
            caja,
            'No se pudo subir: ' +
              (resp.data.error || 'error desconocido'),
            false
          );

          return;
        }

        feedback(
          caja,
          'Archivo subido a ' + resp.data.url,
          true
        );

        $('#form-upload').reset();
      });
    };

    lector.readAsDataURL(archivo);
  }

  /* -------------------------------------------------------------- reportes */

  function cargarReportes() {
    api('/reportes/facturacion').then(function (f) {
      api('/reportes/ticket-promedio').then(function (t) {
        api('/reportes/mas-vendido').then(function (m) {
          var mas = m.data.producto;

          var kpis = [
            {
              label: 'Facturación',
              value: money(f.data.facturado)
            },
            {
              label: 'Pedidos',
              value: f.data.pedidos
            },
            {
              label: 'Ticket promedio',
              value: money(t.data.promedio)
            },
            {
              label: 'Más vendido',
              value: mas
                ? mas.nombre + ' (' + mas.unidades + ')'
                : '—'
            }
          ];

          renderKpis($('#kpis-reportes'), kpis);
        });
      });
    });
  }

  function consultarVentas() {
    var caja = $('#reporte-feedback');
    var variedad = $('#reporte-variedad').value;

    api(
      '/reportes/ventas-por-variedad?variedad=' +
        encodeURIComponent(variedad)
    ).then(function (resp) {
      var contenedor = $('#tabla-ventas');

      contenedor.textContent = '';

      if (!resp.ok) {
        feedback(
          caja,
          'Error: ' + (resp.data.error || 'desconocido'),
          false
        );

        return;
      }

      var ventas = resp.data.ventas || [];

      var thead = document.createElement('thead');
      var encabezado = document.createElement('tr');

      [
        'Origen',
        'Producto',
        'Unidades',
        'Total'
      ].forEach(function (texto, i) {
        var th = document.createElement('th');

        th.textContent = texto;

        if (i >= 2) {
          th.className = 'num';
        }

        encabezado.appendChild(th);
      });

      thead.appendChild(encabezado);
      contenedor.appendChild(thead);

      var tbody = document.createElement('tbody');

      ventas.forEach(function (v) {
        var fila = document.createElement('tr');

        [v.variedad, v.nombre].forEach(function (valor) {
          var td = document.createElement('td');

          td.textContent =
            valor == null ? '' : String(valor);

          fila.appendChild(td);
        });

        var tdUnidades = document.createElement('td');

        tdUnidades.className = 'num';
        tdUnidades.textContent = String(v.unidades);

        fila.appendChild(tdUnidades);

        var tdTotal = document.createElement('td');

        tdTotal.className = 'num';
        tdTotal.textContent = money(v.total);

        fila.appendChild(tdTotal);

        tbody.appendChild(fila);
      });

      if (ventas.length === 0) {
        var filaVacia = document.createElement('tr');
        var celdaVacia = document.createElement('td');

        celdaVacia.colSpan = 4;
        celdaVacia.className = 'empty';

        celdaVacia.textContent =
          'No hay ventas para esta variedad.';

        filaVacia.appendChild(celdaVacia);
        tbody.appendChild(filaVacia);
      }

      contenedor.appendChild(tbody);

      feedback(
        caja,
        'Consulta realizada.',
        true
      );
    });
  }

  /* -------------------------------------------------------------- usuarios */

  function cargarUsuarios() {
    api('/admin/usuarios').then(function (resp) {
      var usuarios = resp.data.usuarios || [];
      var contenedor = $('#tabla-usuarios');

      contenedor.textContent = '';

      var thead = document.createElement('thead');
      var encabezado = document.createElement('tr');

      [
        '#',
        'Usuario',
        'Nombre',
        'Rol',
        'Acciones'
      ].forEach(function (texto) {
        var th = document.createElement('th');

        th.textContent = texto;

        encabezado.appendChild(th);
      });

      thead.appendChild(encabezado);
      contenedor.appendChild(thead);

      var tbody = document.createElement('tbody');

      var rolesPermitidos = [
        'cliente',
        'mozo',
        'barista',
        'admin'
      ];

      if (usuarios.length === 0) {
        var filaVacia = document.createElement('tr');
        var celdaVacia = document.createElement('td');

        celdaVacia.colSpan = 5;
        celdaVacia.className = 'empty';
        celdaVacia.textContent = 'No hay usuarios.';

        filaVacia.appendChild(celdaVacia);
        tbody.appendChild(filaVacia);
      }

      usuarios.forEach(function (u) {
        var fila = document.createElement('tr');

        [
          u.id,
          u.username,
          u.nombre
        ].forEach(function (valor) {
          var td = document.createElement('td');

          td.textContent =
            valor == null ? '' : String(valor);

          fila.appendChild(td);
        });

        var tdRol = document.createElement('td');
        var badge = document.createElement('span');

        badge.className =
          'badge' + (u.rol === 'admin' ? ' badge-admin' : '');

        badge.textContent =
          u.rol == null ? '' : String(u.rol);

        tdRol.appendChild(badge);
        fila.appendChild(tdRol);

        var tdAcciones = document.createElement('td');
        var select = document.createElement('select');

        select.className = 'sel-rol';

        select.setAttribute(
          'data-usuario',
          String(u.id)
        );

        rolesPermitidos.forEach(function (rol) {
          var option = document.createElement('option');

          option.value = rol;
          option.textContent = rol;
          option.selected = rol === u.rol;

          select.appendChild(option);
        });

        tdAcciones.appendChild(select);
        fila.appendChild(tdAcciones);

        tbody.appendChild(fila);
      });

      contenedor.appendChild(tbody);
    });
  }

  function cambiarRol(evento) {
    var select = evento.target.closest('.sel-rol');

    if (!select) return;

    var id = select.getAttribute('data-usuario');

    putJSON(
      '/admin/usuarios/' + id,
      {
        rol: select.value
      }
    ).then(function (resp) {
      if (!resp.ok) {
        alert(
          'No se pudo actualizar: ' +
            (resp.data.error || 'error')
        );
      }

      cargarUsuarios();
    });
  }

  function cambiarPassword(evento) {
    evento.preventDefault();

    var caja = $('#password-feedback');

    postJSON('/admin/cambiar-contrasena', {
      nueva: $('#nueva-password').value
    }).then(function (resp) {
      if (!resp.ok) {
        feedback(
          caja,
          'No se pudo cambiar: ' +
            (resp.data.error || 'error desconocido'),
          false
        );

        return;
      }

      feedback(
        caja,
        'Contraseña actualizada.',
        true
      );

      $('#nueva-password').value = '';
    });
  }

  /* ----------------------------------------------------------- herramientas */

  function probarConexion(evento) {
    evento.preventDefault();

    var salida = $('#salida-conexion');

    salida.textContent = 'Probando…';

    postJSON('/admin/probar-conexion', {
      host: $('#conexion-host').value
    }).then(function (resp) {
      if (!resp.ok) {
        salida.textContent =
          'Error: ' + (resp.data.error || 'desconocido');

        return;
      }

      salida.textContent =
        '$ ' +
        resp.data.comando +
        '\n\n' +
        (resp.data.salida || '') +
        (
          resp.data.error
            ? '\n[stderr]\n' + resp.data.error
            : ''
        );
    });
  }

  function verDiagnostico() {
    var salida = $('#salida-diagnostico');

    salida.textContent = 'Cargando…';

    api('/_diagnostico').then(function (resp) {
      salida.textContent =
        JSON.stringify(resp.data, null, 2);
    });
  }

  /* ------------------------------------------------------------------ tabs */

  function activarTab(evento) {
    var tab = evento.target.closest('.tab');

    if (!tab) return;

    var vista = tab.getAttribute('data-vista');

    $$('.tab').forEach(function (t) {
      t.classList.remove('is-active');
    });

    tab.classList.add('is-active');

    $$('.tab-panel').forEach(function (p) {
      p.classList.toggle(
        'is-active',
        p.getAttribute('data-panel') === vista
      );
    });
  }

  /* ------------------------------------------------------------------ init */

  function init() {
    var params =
      new URLSearchParams(window.location.search);

    var objetivo = params.get('vista');

    if (objetivo) {
      $('#panel-bienvenida').textContent =
        'Panel ' + objetivo;
    }

    $('#form-login').addEventListener(
      'submit',
      iniciarSesion
    );

    $('#btn-logout').addEventListener(
      'click',
      cerrarSesion
    );

    $('#btn-refrescar').addEventListener(
      'click',
      cargarTodo
    );

    $('#tabs').addEventListener(
      'click',
      activarTab
    );

    $('#tabla-pedidos').addEventListener(
      'change',
      cambiarEstado
    );

    $('#btn-filtrar-pedidos').addEventListener(
      'click',
      filtrarPedidos
    );

    $('#pedidos-anterior').addEventListener(
      'click',
      function () {
        cargarPedidos(
          Math.max(0, offsetPedidos - LIMITE_PEDIDOS)
        );
      }
    );

    $('#pedidos-siguiente').addEventListener(
      'click',
      function () {
        if (hayMasPedidos) {
          cargarPedidos(
            offsetPedidos + LIMITE_PEDIDOS
          );
        }
      }
    );

    $('#tabla-productos').addEventListener(
      'click',
      borrarProducto
    );

    $('#form-producto').addEventListener(
      'submit',
      guardarProducto
    );

    $('#btn-limpiar-producto').addEventListener(
      'click',
      limpiarFormularioProducto
    );

    $('#form-upload').addEventListener(
      'submit',
      subirArchivo
    );

    $('#form-password').addEventListener(
      'submit',
      cambiarPassword
    );

    $('#btn-reporte-variedad').addEventListener(
      'click',
      consultarVentas
    );

    $('#tabla-usuarios').addEventListener(
      'change',
      cambiarRol
    );

    $('#form-conexion').addEventListener(
      'submit',
      probarConexion
    );

    $('#btn-diagnostico').addEventListener(
      'click',
      verDiagnostico
    );

    // Verificar si existe una sesión activa.
    window.Origen.consultar(SESION_PANEL, {}).then(function (datos) {
      if (datos.yo) {
        usuario = datos.yo;
        mostrarPanel();
      }
    }).catch(function () {
      // Sin sesión se queda la vista de login.
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();