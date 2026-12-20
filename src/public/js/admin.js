/* =============================================================================
   Cafetería Origen — lógica del panel de administración
   ============================================================================= */
(function () {
  'use strict';

  var usuario = null;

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

  function feedback(el, mensaje, ok) {
    el.className =
      'form-feedback ' + (ok ? 'is-ok' : 'is-error');

    el.textContent = mensaje;
  }

  const SESION_PANEL = 'query SesionPanel { yo { id usuario rol } }';
  const LOGIN_PANEL = `mutation LoginPanel($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) { id usuario rol }
  }`;
  const LOGOUT_PANEL = 'mutation LogoutPanel { logout }';
  const CLAVE = 'mutation ClavePanel($nueva: String!) { cambiarContrasena(nueva: $nueva) }';
  const CONEXION = 'mutation ConexionPanel($host: String!) { probarConexion(host: $host) }';

  function esAdmin() {
    return usuario?.rol === 'ADMIN';
  }

  function vistaPermitida(vista) {
    return usuario && (vista === 'cuenta' || esAdmin() || (vista === 'pedidos' && puedeConsultarPedidos()));
  }

  function mostrarVista(vista) {
    if (!vistaPermitida(vista)) return;
    $$('.tab').forEach(tab => tab.classList.toggle('is-active', tab.dataset.vista === vista));
    $$('.tab-panel').forEach(panel => panel.classList.toggle('is-active', panel.dataset.panel === vista));
  }

  function mostrarPanel(cuenta) {
    usuario = cuenta;
    $('#vista-login').hidden = true;
    $('#vista-panel').hidden = false;
    $('#admin-user').textContent = 'Sesión de ' + cuenta.usuario + ' · rol: ' + cuenta.rol;
    $('#panel-bienvenida').textContent = 'Hola, ' + cuenta.usuario;
    $$('.tab').forEach(tab => { tab.hidden = !vistaPermitida(tab.dataset.vista); });
    $('#btn-refrescar').hidden = !puedeConsultarPedidos();
    mostrarVista(esAdmin() ? 'resumen' : puedeConsultarPedidos() ? 'pedidos' : 'cuenta');
    cargarTodo();
  }

  function limpiarSesion() {
    usuario = null;
    sesionPedidos = null;
    $$('#vista-panel form button').forEach(boton => { boton.disabled = false; });
    solicitudes.clear();
    limpiarPedidosPanel();
    paginas = {};
    $('#vista-panel').hidden = true;
    $('#vista-login').hidden = false;
    $$('form').forEach(form => form.reset());
    limpiarFormularioProducto();
    $$('.form-feedback, #admin-user, #panel-bienvenida, #salida-conexion, .kpi-grid, table, [id^="paginas-"]')
      .forEach(el => el.replaceChildren());
    $$('.tab, .tab-panel').forEach(el => el.classList.remove('is-active'));
  }

  async function iniciarSesion(evento) {
    evento.preventDefault();
    const boton = $('#form-login button');
    boton.disabled = true;
    try {
      const datos = await window.Origen.consultar(LOGIN_PANEL, {
        usuario: $('#login-usuario').value,
        contrasena: $('#login-password').value
      });
      $('#form-login').reset();
      $('#login-feedback').textContent = '';
      mostrarPanel(datos.login);
    } catch (error) {
      feedback($('#login-feedback'), 'No pudimos iniciar sesión. ' + error.message, false);
    } finally {
      boton.disabled = false;
    }
  }

  async function cerrarSesion() {
    const boton = $('#btn-logout');
    boton.disabled = true;
    try {
      await window.Origen.consultar(LOGOUT_PANEL, {});
      limpiarSesion();
    } catch (error) {
      feedback($('#panel-feedback'), error.message, false);
    } finally {
      boton.disabled = false;
    }
  }

  // Cada sección solo aplica su respuesta más reciente y dentro de la sesión que la inició.
  const solicitudes = new Map();
  async function consultarPanel(operacion, variables, caja, aplicar, opciones = {}) {
    if (!usuario || (!opciones.personal && !esAdmin())) return;
    const clave = opciones.boton || caja;
    const solicitud = {};
    solicitudes.set(clave, solicitud);
    if (opciones.boton) opciones.boton.disabled = true;
    try {
      const datos = await window.Origen.consultar(operacion, variables);
      if (solicitudes.get(clave) !== solicitud) return;
      if (!datos) throw new Error('No se recibió una respuesta válida.');
      caja.textContent = '';
      aplicar(datos);
    } catch (error) {
      if (solicitudes.get(clave) !== solicitud) return;
      if (error.codigo === 'UNAUTHENTICATED') {
        limpiarSesion();
        feedback($('#login-feedback'), 'La sesión venció. Volvé a ingresar.', false);
        return;
      }
      if (opciones.revertir) opciones.revertir();
      const mensaje = opciones.personal && variables.nueva && error.message.includes(variables.nueva)
        ? 'No se pudo cambiar la contraseña.' : error.message;
      feedback(caja, mensaje, false);
    } finally {
      if (solicitudes.get(clave) === solicitud) {
        solicitudes.delete(clave);
        if (opciones.boton) opciones.boton.disabled = false;
      }
    }
  }

  function cargarTodo() {
    if (puedeConsultarPedidos()) cargarPedidos();
    if (!esAdmin()) return;
    cargarMetricas();
    cargarOrigenes();
    cargarPagina('productos');
    cargarPagina('usuarios');
    if (paginas.ventas) cargarPagina('ventas');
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

  const LISTA_PRODUCTOS = `query ProductosPanel($limite: Int!, $offset: Int!) {
    productos(limite: $limite, offset: $offset) { id nombre tipo variedad { nombre } precio }
  }`;
  const DETALLE_PRODUCTO = `query EditarProductoPanel($id: ID!) {
    productoAdmin(id: $id) {
      producto { id nombre tipo variedad { nombre } tamanio gramosCafe descripcion }
      precioBase precioPorGramo activo
    }
  }`;
  const ALTA = `mutation AltaPanel($input: ProductoInput!) {
    crearProducto(input: $input) { id nombre precio }
  }`;
  const EDICION = `mutation EdicionPanel($id: ID!, $input: ProductoInput!) {
    actualizarProducto(id: $id, input: $input) { id nombre precio }
  }`;
  const BAJA = 'mutation BajaPanel($id: ID!) { eliminarProducto(id: $id) }';
  const USUARIOS = `query UsuariosPanel($limite: Int!, $offset: Int!) {
    usuarios(limite: $limite, offset: $offset) { id usuario nombre rol }
  }`;
  const ROL = `mutation RolPanel($id: ID!, $rol: Rol!) {
    cambiarRol(usuarioId: $id, rol: $rol) { id rol }
  }`;
  const VENTAS = `query VentasPanel($origen: String!, $limite: Int!, $offset: Int!) {
    ventasPorVariedad(origen: $origen, limite: $limite, offset: $offset) { origen nombre unidades total }
  }`;

  function boton(texto, accion, clase = 'btn btn-ghost') {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = clase;
    control.textContent = texto;
    control.addEventListener('click', accion);
    return control;
  }

  function tabla(selector, titulos, filas) {
    const cabecera = document.createElement('thead');
    const encabezado = cabecera.insertRow();
    titulos.forEach(titulo => {
      const th = document.createElement('th');
      th.textContent = titulo;
      encabezado.append(th);
    });
    const cuerpo = document.createElement('tbody');
    for (const valores of filas) {
      const fila = cuerpo.insertRow();
      for (const valor of valores) {
        const celda = fila.insertCell();
        if (valor instanceof Node) celda.append(valor);
        else celda.textContent = valor ?? '—';
      }
    }
    if (!filas.length) {
      const vacio = cuerpo.insertRow().insertCell();
      vacio.colSpan = titulos.length;
      vacio.textContent = 'No hay resultados.';
    }
    $(selector).replaceChildren(cabecera, cuerpo);
  }

  const LIMITE = 50;
  let paginas = {};
  const listas = {
    productos: {
      consulta: LISTA_PRODUCTOS, campo: 'productos', aviso: '#catalogo-feedback',
      columnas: ['#', 'Nombre', 'Tipo', 'Origen', 'Precio', 'Acciones'], fila: filaProducto
    },
    usuarios: {
      consulta: USUARIOS, campo: 'usuarios', aviso: '#usuarios-feedback',
      columnas: ['#', 'Usuario', 'Nombre', 'Rol', 'Acciones'], fila: filaUsuario
    },
    ventas: {
      consulta: VENTAS, campo: 'ventasPorVariedad', aviso: '#reporte-feedback',
      columnas: ['Origen', 'Producto', 'Unidades', 'Total'],
      fila: v => [v.origen, v.nombre, v.unidades, money(v.total)]
    }
  };

  function cargarPagina(nombre, offset = paginas[nombre]?.offset ?? 0, filtros = paginas[nombre]?.filtros ?? {}) {
    const lista = listas[nombre];
    const variables = { ...filtros, limite: LIMITE, offset };
    consultarPanel(lista.consulta, variables, $(lista.aviso), datos => {
      const filas = datos[lista.campo];
      if (!filas.length && offset > 0) {
        // Última página borrada o página anterior con exactamente 50 filas.
        if (paginas[nombre]?.offset === offset) cargarPagina(nombre, offset - LIMITE, filtros);
        else $('#paginas-' + nombre + ' button:last-child').disabled = true;
        return;
      }
      tabla('#tabla-' + nombre, lista.columnas, filas.map(lista.fila));
      paginas[nombre] = { offset, filtros };
      const anterior = boton('Anterior', () => cargarPagina(nombre, offset - LIMITE));
      const siguiente = boton('Siguiente', () => cargarPagina(nombre, offset + LIMITE));
      anterior.disabled = offset === 0;
      siguiente.disabled = filas.length < LIMITE;
      const pagina = document.createElement('span');
      pagina.textContent = 'Página ' + (offset / LIMITE + 1);
      $('#paginas-' + nombre).replaceChildren(anterior, pagina, siguiente);
    });
  }

  function filaProducto(p) {
    const acciones = document.createElement('div');
    acciones.className = 'form-actions';
    acciones.append(
      boton('Editar', () => editarProducto(p.id)),
      boton('Borrar', evento => borrarProducto(p.id, evento.currentTarget), 'link-danger')
    );
    return [p.id, p.nombre, p.tipo, p.variedad?.nombre, money(p.precio), acciones];
  }

  function camposCafe() {
    const pasteleria = $('#p-tipo').value === 'PASTELERIA';
    for (const campo of ['variedad', 'tamano', 'gramos', 'precio-gramo']) {
      $('#p-' + campo).disabled = pasteleria;
    }
  }

  function limpiarFormularioProducto() {
    solicitudes.delete($('#producto-feedback'));
    $('#form-producto').reset();
    $('#producto-id').value = '';
    $('#producto-feedback').textContent = '';
    camposCafe();
  }

  function editarProducto(id) {
    consultarPanel(DETALLE_PRODUCTO, { id }, $('#producto-feedback'), ({ productoAdmin }) => {
      const p = productoAdmin.producto;
      $('#producto-id').value = p.id;
      $('#p-nombre').value = p.nombre;
      $('#p-tipo').value = p.tipo;
      $('#p-variedad').value = p.variedad?.nombre ?? '';
      $('#p-tamano').value = p.tamanio ?? '';
      $('#p-gramos').value = p.gramosCafe ?? '';
      $('#p-precio-base').value = productoAdmin.precioBase;
      $('#p-precio-gramo').value = productoAdmin.precioPorGramo;
      $('#p-descripcion').value = p.descripcion ?? '';
      camposCafe();
      $('#p-nombre').focus();
    });
  }

  function guardarProducto(evento) {
    evento.preventDefault();
    const id = $('#producto-id').value;
    const tipo = $('#p-tipo').value;
    const cafe = tipo !== 'PASTELERIA';
    const input = {
      nombre: $('#p-nombre').value,
      tipo,
      origen: cafe ? $('#p-variedad').value : null,
      tamanio: cafe ? $('#p-tamano').value : null,
      gramosCafe: cafe ? $('#p-gramos').valueAsNumber : null,
      precioBase: $('#p-precio-base').valueAsNumber,
      precioPorGramo: cafe ? $('#p-precio-gramo').valueAsNumber : 0,
      descripcion: $('#p-descripcion').value
    };
    const caja = $('#producto-feedback');
    solicitudes.delete(caja);
    consultarPanel(id ? EDICION : ALTA, id ? { id, input } : { input }, caja, datos => {
      const p = datos.actualizarProducto || datos.crearProducto;
      limpiarFormularioProducto();
      feedback(caja, 'Producto guardado. ' + p.nombre + ' · ' + money(p.precio), true);
      cargarPagina('productos');
    }, { boton: $('#form-producto button[type=submit]') });
  }

  function borrarProducto(id, control) {
    if (!esAdmin() || !confirm('¿Borrar el producto #' + id + '?')) return;
    const caja = $('#producto-feedback');
    consultarPanel(BAJA, { id }, caja, datos => {
      if (!datos.eliminarProducto) throw new Error('No se pudo borrar el producto.');
      if ($('#producto-id').value === id) limpiarFormularioProducto();
      feedback(caja, 'Producto eliminado.', true);
      cargarPagina('productos');
    }, { boton: control });
  }

  function filaUsuario(u) {
    const insignia = document.createElement('span');
    const selector = document.createElement('select');
    selector.className = 'sel-rol';
    selector.setAttribute('aria-label', 'Rol de ' + u.usuario);
    for (const rol of ['CLIENTE', 'MOZO', 'BARISTA', 'ADMIN']) {
      const opcion = document.createElement('option');
      opcion.value = rol;
      opcion.textContent = rol;
      selector.append(opcion);
    }
    function confirmarRol(rol) {
      insignia.textContent = rol;
      insignia.className = rol === 'ADMIN' ? 'badge badge-admin' : 'badge';
      selector.value = rol;
    }
    confirmarRol(u.rol);
    selector.disabled = u.id === usuario.id;
    selector.addEventListener('change', () => {
      if (u.id === usuario.id) return;
      const caja = $('#usuarios-feedback');
      consultarPanel(ROL, { id: u.id, rol: selector.value }, caja, datos => {
        confirmarRol(datos.cambiarRol.rol);
        feedback(caja, 'Rol actualizado.', true);
      }, { boton: selector, revertir: () => { selector.value = insignia.textContent; } });
    });
    return [u.id, u.usuario, u.nombre, insignia, selector];
  }

  function cambiarPassword(evento) {
    evento.preventDefault();
    const campo = $('#nueva-password');
    const caja = $('#password-feedback');
    consultarPanel(CLAVE, { nueva: campo.value }, caja, datos => {
      if (!datos.cambiarContrasena) throw new Error('No se pudo cambiar la contraseña.');
      campo.value = '';
      feedback(caja, 'Contraseña actualizada.', true);
    }, { personal: true, boton: $('#form-password button') });
  }

  function probarConexion(evento) {
    evento.preventDefault();
    const salida = $('#salida-conexion');
    consultarPanel(CONEXION, { host: $('#conexion-host').value }, salida, datos => {
      salida.className = 'output';
      salida.textContent = datos.probarConexion ? 'Conexión exitosa.' : 'No se pudo establecer la conexión.';
    }, { boton: $('#form-conexion button') });
  }

  // Única operación REST del panel. El token y la imagen viajan con la misma sesión.
  async function subirArchivo(evento) {
    evento.preventDefault();
    if (!esAdmin()) return;
    const sesion = usuario;
    const caja = $('#upload-feedback');
    const archivo = $('#archivo-subida').files[0];
    if (!archivo) {
      feedback(caja, 'Elegí un archivo primero.', false);
      return;
    }
    const boton = $('#form-upload button');
    boton.disabled = true;
    try {
      const contenidoBase64 = await new Promise((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = () => resolve(lector.result.split(',')[1]);
        lector.onerror = () => reject(new Error('No se pudo leer el archivo.'));
        lector.readAsDataURL(archivo);
      });
      if (usuario !== sesion) return;
      const token = await fetch('/api/csrf-token', { credentials: 'same-origin' });
      const { csrfToken } = await token.json();
      if (usuario !== sesion) return;
      if (!token.ok || !csrfToken) throw new Error('No se pudo validar la solicitud.');
      const respuesta = await fetch('/api/admin/subir-archivo', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ nombre: archivo.name, contenidoBase64 })
      });
      const datos = await respuesta.json();
      if (usuario !== sesion) return;
      if (!respuesta.ok) throw new Error(datos.error || 'No se pudo subir el archivo.');
      feedback(caja, 'Archivo subido a ' + datos.url, true);
      $('#form-upload').reset();
    } catch (error) {
      if (usuario === sesion) feedback(caja, error.message, false);
    } finally {
      if (usuario === sesion) boton.disabled = false;
    }
  }

  const METRICAS = `query MetricasPanel {
    facturacion { facturado pedidos }
    cantidadVendidaPorTipo { tipo unidades }
    productoMasVendido { nombre unidades }
    ticketPromedio { promedio }
  }`;
  const ORIGENES = `query OrigenesPanel($desde: String, $hasta: String) {
    reportePorOrigen(desde: $desde, hasta: $hasta) { origen unidades facturado }
  }`;

  function cargarMetricas() {
    consultarPanel(METRICAS, {}, $('#panel-feedback'), datos => {
      const mas = datos.productoMasVendido;
      const facturacion = { label: 'Facturación total', value: money(datos.facturacion.facturado) };
      const pedidos = { label: 'Pedidos registrados', value: datos.facturacion.pedidos };
      const producto = { label: 'Producto más vendido', value: mas ? mas.nombre + ' (' + mas.unidades + ')' : '—' };
      const cantidades = datos.cantidadVendidaPorTipo.map(v => v.tipo + ': ' + v.unidades);
      renderKpis($('#kpis'), [
        facturacion, pedidos, producto, { label: 'Unidades por tipo', value: cantidades.join(' · ') || '—' }
      ]);
      renderKpis($('#kpis-reportes'), [
        facturacion, pedidos, { label: 'Ticket promedio', value: money(datos.ticketPromedio.promedio) }, producto
      ]);
    });
  }

  function cargarOrigenes() {
    const desde = $('#reporte-desde').value || null;
    const hasta = $('#reporte-hasta').value || null;
    consultarPanel(ORIGENES, { desde, hasta }, $('#origenes-feedback'), datos => {
      tabla('#tabla-origenes', ['Origen', 'Unidades', 'Facturado'],
        datos.reportePorOrigen.map(v => [v.origen, v.unidades, money(v.facturado)]));
    });
  }

  function init() {
    $('#form-login').addEventListener('submit', iniciarSesion);
    $('#btn-logout').addEventListener('click', cerrarSesion);
    $('#btn-refrescar').addEventListener('click', cargarTodo);
    $$('.tab').forEach(tab => tab.addEventListener('click', () => mostrarVista(tab.dataset.vista)));
    $('#tabla-pedidos').addEventListener('change', cambiarEstado);
    $('#btn-filtrar-pedidos').addEventListener('click', filtrarPedidos);
    $('#pedidos-anterior').addEventListener('click', () => cargarPedidos(Math.max(0, offsetPedidos - LIMITE_PEDIDOS)));
    $('#pedidos-siguiente').addEventListener('click', () => {
      if (hayMasPedidos) cargarPedidos(offsetPedidos + LIMITE_PEDIDOS);
    });
    $('#p-tipo').addEventListener('change', camposCafe);
    $('#form-producto').addEventListener('submit', guardarProducto);
    $('#btn-limpiar-producto').addEventListener('click', limpiarFormularioProducto);
    $('#form-upload').addEventListener('submit', subirArchivo);
    $('#form-password').addEventListener('submit', cambiarPassword);
    $('#form-conexion').addEventListener('submit', probarConexion);
    $('#form-origenes').addEventListener('submit', evento => {
      evento.preventDefault();
      cargarOrigenes();
    });
    $('#form-ventas').addEventListener('submit', evento => {
      evento.preventDefault();
      cargarPagina('ventas', 0, { origen: $('#reporte-variedad').value.trim() });
    });
    window.Origen.consultar(SESION_PANEL, {}).then(datos => {
      if (datos.yo && !usuario) mostrarPanel(datos.yo);
    }).catch(() => feedback($('#login-feedback'), 'No se pudo recuperar la sesión.', false));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
