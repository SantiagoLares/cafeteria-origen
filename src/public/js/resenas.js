/* =============================================================================
   Cafetería Origen — reseñas del sitio público (GraphQL)
   - Habla solo con /graphql a través de Origen.consultar.
   - Los valores del usuario viajan siempre en `variables`.
   - Todo texto (reseñas y errores) se muestra con textContent.
   ============================================================================= */
(function () {
  'use strict';

  var RESENAS =
    'query Resenas {' +
    '  resenas { autor texto puntaje }' +
    '}';

  var SESION =
    'query SesionResenas {' +
    '  yo { usuario }' +
    '}';

  var CREAR_RESENA =
    'mutation CrearResena($texto: String!, $puntaje: Int!) {' +
    '  crearResena(texto: $texto, puntaje: $puntaje) { id }' +
    '}';

  function $(sel) { return document.querySelector(sel); }

  function mostrarVacio(cont, texto) {
    var mensaje = document.createElement('p');
    mensaje.className = 'empty';
    mensaje.textContent = texto;
    cont.appendChild(mensaje);
  }

  function renderResenas(resenas) {
    var cont = $('#lista-resenas');
    cont.textContent = '';

    if (!resenas || resenas.length === 0) {
      mostrarVacio(cont, 'Todavía no hay reseñas. ¡Sé el primero!');
      return;
    }

    resenas.forEach(function (r) {
      var article = document.createElement('article');
      article.className = 'review';

      var head = document.createElement('div');
      head.className = 'review-head';

      var autor = document.createElement('span');
      autor.className = 'review-author';
      autor.textContent = r.autor;

      var estrellas = document.createElement('span');
      estrellas.className = 'review-stars';
      estrellas.textContent = '★'.repeat(Number(r.puntaje || 0));

      var texto = document.createElement('p');
      texto.className = 'review-text';
      texto.textContent = r.texto;

      head.appendChild(autor);
      head.appendChild(estrellas);
      article.appendChild(head);
      article.appendChild(texto);
      cont.appendChild(article);
    });
  }

  function cargarResenas() {
    return Origen.consultar(RESENAS, {})
      .then(function (data) { renderResenas(data.resenas); })
      .catch(function (err) {
        var cont = $('#lista-resenas');
        cont.textContent = '';
        mostrarVacio(cont, 'No se pudieron cargar las reseñas: ' + err.message);
      });
  }

  function avisarSesion() {
    var feedback = $('#resena-feedback');
    return Origen.consultar(SESION, {})
      .then(function (data) {
        if (!data.yo) {
          feedback.className = 'form-feedback';
          feedback.textContent = 'Necesitás iniciar sesión para publicar una reseña.';
        }
      })
      .catch(function () { /* el aviso es opcional: el servidor igual exige sesión */ });
  }

  function enviarResena(evento) {
    evento.preventDefault();
    var feedback = $('#resena-feedback');
    feedback.className = 'form-feedback';
    feedback.textContent = 'Publicando…';

    Origen.consultar(CREAR_RESENA, {
      texto: $('#resena-texto').value,
      puntaje: Number($('#resena-calificacion').value),
    })
      .then(function () {
        feedback.className = 'form-feedback is-ok';
        feedback.textContent = '¡Gracias por tu reseña!';
        $('#form-resena').reset();
        cargarResenas();
      })
      .catch(function (err) {
        // Se conserva lo escrito para que el usuario no lo pierda.
        feedback.className = 'form-feedback is-error';
        feedback.textContent = 'No se pudo publicar: ' + err.message;
      });
  }

  function init() {
    $('#form-resena').addEventListener('submit', enviarResena);
    cargarResenas();
    avisarSesion();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
