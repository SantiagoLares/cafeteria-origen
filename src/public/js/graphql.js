/* =============================================================================
  Cliente GraphQL: el único módulo del front que habla con /graphql.
  Uso:  Origen.consultar(OPERACION, { variable: valor }).then(function (data) {...})
  - Los valores del usuario viajan SIEMPRE en `variables`, nunca dentro del texto.
  - Si la respuesta trae `errors` (aunque el HTTP sea 200), la promesa se rechaza
  con el mensaje del servidor; quien llama lo muestra con textContent.
   ============================================================================= */
(function () {
  'use strict';

  function consultar(operacion, variables) {
    return fetch('/graphql', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: operacion, variables: variables || {} }),
    })
      .then(function (res) { return res.json(); })
      .then(function (cuerpo) {
        if (cuerpo.errors && cuerpo.errors.length) {
          var error = new Error(cuerpo.errors[0].message);
          error.codigo = cuerpo.errors[0].extensions && cuerpo.errors[0].extensions.code;
          throw error;
        }
        return cuerpo.data;
      });
  }

  window.Origen = window.Origen || {};
  window.Origen.consultar = consultar;
})();
