/* =============================================================================
  Cliente GraphQL: el único módulo del front que habla con /graphql.
  Uso:  Origen.consultar(OPERACION, { variable: valor }).then(function (data) {...})
  - Los valores del usuario viajan SIEMPRE en `variables`, nunca dentro del texto.
  - Si la respuesta trae `errors` (aunque el HTTP sea 200), la promesa se rechaza
  con el mensaje del servidor; quien llama lo muestra con textContent.
   ============================================================================= */
(function () {
  'use strict';

  const TOKEN_IMAGEN = 'query TokenImagen { yo { id rol } }';

  async function consultar(operacion, variables) {
    const headers = { 'Content-Type': 'application/json' };
    if (operacion === TOKEN_IMAGEN) headers['X-Request-CSRF-Token'] = '1';
    const respuesta = await fetch('/graphql', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({ query: operacion, variables: variables || {} }),
    });
    const cuerpo = await respuesta.json();
    if (cuerpo.errors && cuerpo.errors.length) {
      const error = new Error(cuerpo.errors[0].message);
      error.codigo = cuerpo.errors[0].extensions?.code;
      throw error;
    }
    if (operacion === TOKEN_IMAGEN) {
      const token = respuesta.headers.get('X-CSRF-Token');
      if (!respuesta.ok || cuerpo.data?.yo?.rol !== 'ADMIN' || !token) {
        throw new Error('No se pudo validar la solicitud.');
      }
      return token;
    }
    return cuerpo.data;
  }

  async function subirImagen(nombre, contenidoBase64, sesionVigente) {
    const token = await window.Origen.consultar(TOKEN_IMAGEN, {});
    if (!sesionVigente()) throw new Error('La sesión cambió.');
    const respuesta = await fetch('/api/admin/imagenes', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify({ nombre, contenidoBase64 }),
    });
    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error || 'No se pudo subir el archivo.');
    return datos;
  }

  window.Origen = window.Origen || {};
  window.Origen.consultar = consultar;
  window.Origen.subirImagen = subirImagen;
})();
