(function () {
  'use strict';

  var PAGINA = 10;
  var INTERVALO = 10000;

  var usuario = null;
  var offset = 0;
  var haySiguiente = false;
  var ocupado = false;

  var CONSULTA_YO =
    'query SesionBarra {' +
    '  yo { id usuario rol }' +
    '}';

  var LOGIN =
    'mutation LoginBarra($usuario: String!, $contrasena: String!) {' +
    '  login(usuario: $usuario, contrasena: $contrasena) {' +
    '    id usuario rol' +
    '  }' +
    '}';

  var LOGOUT =
    'mutation LogoutBarra { logout }';

  var CONSULTA_COLA =
    'query ColaBarra($offset: Int!) {' +
    '  pendientes: pedidos(estado: PENDIENTE, limite: 10, offset: $offset) {' +
    '    id estado mesa { numero }' +
    '    items { cantidad producto { nombre } }' +
    '  }' +
    '  preparando: pedidos(estado: EN_PREPARACION, limite: 10, offset: $offset) {' +
    '    id estado mesa { numero }' +
    '    items { cantidad producto { nombre } }' +
    '  }' +
    '}';

  var CAMBIAR_ESTADO =
    'mutation CambiarEstadoBarra($id: ID!, $estado: EstadoPedido!) {' +
    '  cambiarEstadoPedido(id: $id, estado: $estado) {' +
    '    id estado' +
    '  }' +
    '}';

  function $(selector) {
    return document.querySelector(selector);
  }

  function tieneAcceso(persona) {
    return persona &&
      ['BARISTA', 'ADMIN', 'MOZO'].includes(persona.rol);
  }

  function puedeModificar() {
    return usuario &&
      ['BARISTA', 'ADMIN'].includes(usuario.rol);
  }

  function mensaje(selector, texto, error) {
    var elemento = $(selector);

    elemento.textContent = texto || '';

    elemento.className =
      'form-feedback' +
      (error ? ' is-error' : '');
  }

  function bloquear(valor) {
    ocupado = valor;

    $('#btn-login').disabled = valor;
    $('#btn-actualizar').disabled = valor;
    $('#btn-logout').disabled = valor;

    $('#btn-anterior').disabled =
      valor || offset === 0;

    $('#btn-siguiente').disabled =
      valor || !haySiguiente;

    document
      .querySelectorAll('[data-accion-pedido]')
      .forEach(function (boton) {
        boton.disabled = valor;
      });
  }

  function mostrarLogin() {
    usuario = null;
    offset = 0;
    haySiguiente = false;

    $('#vista-login').hidden = false;
    $('#vista-barra').hidden = true;

    $('#cola-pendientes').textContent = '';
    $('#cola-preparacion').textContent = '';

    $('#barra-usuario').textContent = '';
  }

  function mostrarBarra(persona) {
    if (!tieneAcceso(persona)) {
      mostrarLogin();

      mensaje(
        '#login-feedback',
        'Tu cuenta no tiene permisos para acceder a la barra.',
        true
      );

      return false;
    }

    usuario = persona;
    offset = 0;
    haySiguiente = false;

    $('#vista-login').hidden = true;
    $('#vista-barra').hidden = false;

    $('#barra-usuario').textContent =
      persona.usuario + ' · ' + persona.rol;

    mensaje('#barra-feedback', '', false);

    return true;
  }

  function manejarError(error) {
    var texto = error.message || 'Ocurrió un error inesperado.';

    if (
      error.codigo === 'UNAUTHENTICATED' ||
      error.codigo === 'FORBIDDEN'
    ) {
      mostrarLogin();

      mensaje('#login-feedback', texto, true);

      return;
    }

    mensaje('#barra-feedback', texto, true);
  }

  function crearBoton(texto, clase, pedido, destino) {
    var boton = document.createElement('button');

    boton.type = 'button';
    boton.className = clase;
    boton.textContent = texto;

    boton.setAttribute('data-accion-pedido', destino);

    boton.addEventListener('click', function () {
      if (
        destino === 'CANCELADO' &&
        !window.confirm('¿Cancelar este pedido?')
      ) {
        return;
      }

      cambiarEstado(pedido.id, destino);
    });

    return boton;
  }

  function crearTarjeta(pedido) {
    var tarjeta = document.createElement('article');

    tarjeta.className = 'barra-pedido';

    tarjeta.setAttribute(
      'data-pedido-id',
      String(pedido.id)
    );

    var titulo = document.createElement('h3');
    titulo.textContent = 'Pedido #' + pedido.id;

    var destino = document.createElement('p');
    destino.className = 'barra-destino';

    destino.textContent = pedido.mesa
      ? 'Mesa ' + pedido.mesa.numero
      : 'Retiro en barra';

    var lista = document.createElement('ul');
    lista.className = 'barra-items';

    pedido.items.forEach(function (item) {
      var renglon = document.createElement('li');

      renglon.textContent =
        item.cantidad + ' × ' + item.producto.nombre;

      lista.appendChild(renglon);
    });

    tarjeta.appendChild(titulo);
    tarjeta.appendChild(destino);
    tarjeta.appendChild(lista);

    if (puedeModificar()) {
      var acciones = document.createElement('div');

      acciones.className = 'barra-pedido-acciones';

      if (pedido.estado === 'PENDIENTE') {
        acciones.appendChild(
          crearBoton(
            'Preparar',
            'btn btn-primary',
            pedido,
            'EN_PREPARACION'
          )
        );

        acciones.appendChild(
          crearBoton(
            'Cancelar',
            'btn btn-ghost',
            pedido,
            'CANCELADO'
          )
        );
      }

      if (pedido.estado === 'EN_PREPARACION') {
        acciones.appendChild(
          crearBoton(
            'Marcar listo',
            'btn btn-primary',
            pedido,
            'LISTO'
          )
        );
      }

      tarjeta.appendChild(acciones);
    }

    return tarjeta;
  }

  function renderizarColumna(selector, pedidos) {
    var contenedor = $(selector);

    contenedor.textContent = '';

    if (pedidos.length === 0) {
      var mensajeVacio = document.createElement('p');

      mensajeVacio.className = 'empty';
      mensajeVacio.textContent = 'No hay pedidos en esta página.';

      contenedor.appendChild(mensajeVacio);

      return;
    }

    pedidos.forEach(function (pedido) {
      contenedor.appendChild(crearTarjeta(pedido));
    });
  }

  async function cargarCola(nuevoOffset) {
    var datos = await window.Origen.consultar(
      CONSULTA_COLA,
      { offset: nuevoOffset }
    );

    // Solo actualizamos la pantalla si la consulta fue exitosa.
    offset = nuevoOffset;

    haySiguiente =
      datos.pendientes.length === PAGINA ||
      datos.preparando.length === PAGINA;

    renderizarColumna(
      '#cola-pendientes',
      datos.pendientes
    );

    renderizarColumna(
      '#cola-preparacion',
      datos.preparando
    );

    $('#cantidad-pendientes').textContent =
      String(datos.pendientes.length);

    $('#cantidad-preparacion').textContent =
      String(datos.preparando.length);

    $('#barra-pagina').textContent =
      'Página ' + (Math.floor(offset / PAGINA) + 1);

    $('#barra-actualizacion').textContent =
      'Última actualización: ' +
      new Date().toLocaleTimeString('es-AR') +
      ' · Automática cada 10 segundos';

    mensaje('#barra-feedback', '', false);
  }

  async function actualizar(nuevoOffset) {
    if (!usuario || ocupado) {
      return;
    }

    bloquear(true);

    try {
      await cargarCola(nuevoOffset);
    } catch (error) {
      manejarError(error);
    } finally {
      bloquear(false);
    }
  }

  async function cambiarEstado(id, estado) {
    if (ocupado || !puedeModificar()) {
      return;
    }

    bloquear(true);

    try {
      await window.Origen.consultar(
        CAMBIAR_ESTADO,
        {
          id: String(id),
          estado: estado,
        }
      );

      await cargarCola(offset);

      mensaje(
        '#barra-feedback',
        'Estado del pedido actualizado.',
        false
      );
    } catch (error) {
      manejarError(error);
    } finally {
      bloquear(false);
    }
  }

  async function iniciarSesion(evento) {
    evento.preventDefault();

    if (ocupado) {
      return;
    }

    bloquear(true);

    mensaje('#login-feedback', 'Ingresando…', false);

    try {
      var datos = await window.Origen.consultar(
        LOGIN,
        {
          usuario: $('#login-usuario').value.trim(),
          contrasena: $('#login-password').value,
        }
      );

      if (mostrarBarra(datos.login)) {
        $('#form-login').reset();

        mensaje('#login-feedback', '', false);

        await cargarCola(0);
      }
    } catch (error) {
      if (usuario) {
        manejarError(error);
      } else {
        mensaje('#login-feedback', error.message, true);
      }
    } finally {
      $('#login-password').value = '';
      bloquear(false);
    }
  }

  async function cerrarSesion() {
    if (ocupado) {
      return;
    }

    bloquear(true);

    try {
      await window.Origen.consultar(LOGOUT, {});

      mostrarLogin();

      mensaje(
        '#login-feedback',
        'Sesión cerrada correctamente.',
        false
      );
    } catch (error) {
      manejarError(error);
    } finally {
      bloquear(false);
    }
  }

  async function recuperarSesion() {
    bloquear(true);

    try {
      var datos = await window.Origen.consultar(
        CONSULTA_YO,
        {}
      );

      if (datos.yo && mostrarBarra(datos.yo)) {
        await cargarCola(0);
      }
    } catch (error) {
      if (usuario) {
        manejarError(error);
      } else {
        mensaje('#login-feedback', error.message, true);
      }
    } finally {
      bloquear(false);
    }
  }

  function init() {
    $('#form-login').addEventListener(
      'submit',
      iniciarSesion
    );

    $('#btn-logout').addEventListener(
      'click',
      cerrarSesion
    );

    $('#btn-actualizar').addEventListener(
      'click',
      function () {
        actualizar(offset);
      }
    );

    $('#btn-anterior').addEventListener(
      'click',
      function () {
        actualizar(Math.max(0, offset - PAGINA));
      }
    );

    $('#btn-siguiente').addEventListener(
      'click',
      function () {
        if (haySiguiente) {
          actualizar(offset + PAGINA);
        }
      }
    );

    recuperarSesion();

    window.setInterval(function () {
      actualizar(offset);
    }, INTERVALO);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();