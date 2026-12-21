import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { buildSchema, Kind, parse, validate, visit } from 'graphql';
import { reglasDeValidacion } from '../../src/graphql/seguridad';

// Permite usar un navegador instalado cuando falta el Chromium de Playwright.
if (process.env.E2E_CANAL) test.use({ channel: process.env.E2E_CANAL });

const claves = { admin: 'admin', cliente: 'cliente', barista: 'cafe123', mozo: 'mozo123' };
type Cuenta = keyof typeof claves;
type Llamada = { query: string; variables: Record<string, unknown> };
type Ventana = {
  document: { addEventListener(evento: string, accion: () => void, opciones: { once: boolean }): void };
  Origen: { consultar: (query: string, variables?: Record<string, unknown>) => Promise<unknown> };
  llamadas: Llamada[];
};
const esquema = buildSchema(readFileSync('src/graphql/schema.graphql', 'utf8'));
const marcado = '<b data-prueba="panel">Mensaje de prueba</b>';
const error = { errors: [{ message: marcado, extensions: { code: 'BAD_USER_INPUT' } }] };

async function graphql<T>(request: APIRequestContext, query: string, variables: Record<string, unknown> = {}) {
  const respuesta = await request.post('/graphql', { data: { query, variables } });
  expect(respuesta.ok()).toBe(true);
  const cuerpo = await respuesta.json();
  expect(cuerpo.errors).toBeUndefined();
  return cuerpo.data as T;
}

test.beforeEach(async ({ page, request }) => {
  const inicio = await graphql(request, 'mutation PrepararPanel { resetear sembrar }');
  expect(inicio).toEqual({ resetear: true, sembrar: true });
  page.on('dialog', dialogo => dialogo.accept());
  await page.route('**/api/admin/probar-conexion', ruta =>
    ruta.fulfill({ status: 400, json: { error: 'Conexión REST deshabilitada en pruebas' } }));
  // Interceptar también GraphQL para que ningún recorrido pueda iniciar un ping.
  await page.route('**/graphql', ruta => {
    const cuerpo = ruta.request().postDataJSON();
    if (/\bprobarConexion\b/.test(cuerpo.query)) {
      const local = Object.values(cuerpo.variables ?? {}).includes('localhost');
      return ruta.fulfill({ json: { data: { probarConexion: local } } });
    }
    return ruta.continue();
  });
  await page.addInitScript(() => {
    const app = globalThis as unknown as Ventana;
    app.document.addEventListener('DOMContentLoaded', () => {
      if (!app.Origen?.consultar) return;
      const consultar = app.Origen.consultar;
      app.llamadas = [];
      app.Origen.consultar = (query, variables = {}) => {
        app.llamadas.push({ query, variables: structuredClone(variables) });
        return consultar(query, variables);
      };
    }, { once: true });
  });
});

async function ingresar(page: Page, cuenta: Cuenta = 'admin', clave = claves[cuenta]) {
  await page.locator('#login-usuario').fill(cuenta);
  await page.locator('#login-password').fill(clave);
  await page.locator('#form-login button').click();
  await expect(page.locator('#admin-user')).toContainText(cuenta);
}

async function abrir(page: Page, cuenta: Cuenta = 'admin') {
  const rest: string[] = [];
  const peticiones: Llamada[] = [];
  page.on('request', req => {
    const ruta = new URL(req.url()).pathname;
    if (ruta === '/graphql') peticiones.push(req.postDataJSON());
    if (ruta.startsWith('/api/') && !(ruta === '/api/admin/imagenes' && req.method() === 'POST')) {
      rest.push(ruta);
    }
  });
  await page.goto('/admin.html');
  await ingresar(page, cuenta);
  return async (...esperadas: string[]) => {
    const llamadas = await page.evaluate(() => (globalThis as unknown as Ventana).llamadas);
    const campos = new Set<string>();
    for (const peticion of peticiones) {
      expect(Array.isArray(peticion)).toBe(false);
      const documento = parse(peticion.query);
      expect(validate(esquema, documento, reglasDeValidacion())).toEqual([]);
      const operaciones = documento.definitions.filter(d => d.kind === Kind.OPERATION_DEFINITION);
      expect(operaciones).toHaveLength(1);
      expect(operaciones[0].name?.value).toBeTruthy();
      expect(llamadas.some(l => l.query === peticion.query &&
        JSON.stringify(l.variables) === JSON.stringify(peticion.variables ?? {})),
      'La solicitud debe pasar por Origen.consultar').toBe(true);
      visit(documento, {
        Field(nodo) {
          campos.add(nodo.name.value);
          for (const arg of nodo.arguments ?? []) {
            if (['limite', 'offset'].includes(arg.name.value) && arg.value.kind === Kind.INT) continue;
            expect(arg.value.kind, nodo.name.value + '.' + arg.name.value).toBe(Kind.VARIABLE);
          }
        },
      });
    }
    expect(rest, 'Operaciones del panel que aún consumen REST').toEqual([]);
    expect([...campos]).toEqual(expect.arrayContaining(['yo', 'login', ...esperadas]));
    expect(campos.has('diagnostico')).toBe(false);
    return campos;
  };
}

async function pestaña(page: Page, vista: string) {
  await page.locator(`[data-vista="${vista}"]`).click();
}

async function pedido(request: APIRequestContext) {
  const { productos } = await graphql<{ productos: { id: string; nombre: string }[] }>(
    request, 'query Elegir { productos(filtro: { origen: "Brasil" }, limite: 1) { id nombre } }');
  const { crearPedido } = await graphql<{ crearPedido: { total: number } }>(request,
    'mutation PrepararVenta($input: NuevoPedidoInput!) { crearPedido(input: $input) { total } }',
    { input: { items: [{ productoId: productos[0].id, cantidad: 2 }] } });
  return { nombre: productos[0].nombre, total: crearPedido.total };
}

async function fallar(page: Page, campo: string) {
  let pendiente = true;
  await page.route('**/graphql', ruta => {
    const consulta = ruta.request().postDataJSON().query;
    if (!pendiente || !new RegExp('\\b' + campo + '\\b').test(consulta)) return ruta.fallback();
    pendiente = false;
    return ruta.fulfill({ json: error });
  });
}

async function formulario(page: Page, nombre: string) {
  await page.locator('#p-nombre').fill(nombre);
  await page.locator('#p-tipo').selectOption({ label: 'Filtrado' });
  await page.locator('#p-variedad').selectOption({ label: 'Brasil' });
  await page.locator('#p-tamano').selectOption({ label: 'Mediano' });
  await page.locator('#p-gramos').fill('15');
  await page.locator('#p-precio-base').fill('3400');
  await page.locator('#p-precio-gramo').fill('120');
  await page.locator('#p-descripcion').fill('Notas de cacao');
}

async function abrirClave(page: Page) {
  if (await page.locator('#form-password').isVisible()) return;
  const vista = await page.locator('#form-password').evaluate(form =>
    form.closest('[data-panel]')?.getAttribute('data-panel'));
  if (vista) await pestaña(page, vista);
  await expect(page.locator('#form-password')).toBeVisible();
}

test('CA-23: el panel ya no ofrece diagnóstico', async ({ page }) => {
  await abrir(page);
  expect(await page.locator('#btn-diagnostico, #salida-diagnostico').count()).toBe(0);
  await expect(page.getByRole('button', { name: /diagnóstico/i })).toHaveCount(0);
});

test('CA-22 y CA-24: alta, edición de la misma fila y baja confirmada con texto literal', async ({ page }) => {
  const verificar = await abrir(page);
  await pestaña(page, 'productos');
  const tabla = page.locator('#tabla-productos');
  await expect(tabla).toContainText('Muffin de chocolate');
  await formulario(page, marcado);
  const guardar = page.locator('#form-producto button[type=submit]');
  await guardar.click();
  const fila = tabla.getByRole('row').filter({ hasText: marcado });
  await expect(fila).toBeVisible();
  await expect(tabla.locator('[data-prueba]')).toHaveCount(0);
  const id = await fila.getByRole('cell').first().innerText();
  await fila.getByRole('button', { name: /editar/i }).click({ timeout: 3000 });
  await expect(page.locator('#producto-id')).toHaveValue(id);
  for (const [campo, valor] of Object.entries({
    nombre: marcado, variedad: 'Brasil', tamano: 'Mediano', gramos: '15',
    'precio-base': '3400', 'precio-gramo': '120', descripcion: 'Notas de cacao',
  })) await expect(page.locator('#p-' + campo)).toHaveValue(valor);
  await expect(page.locator('#p-tipo option:checked')).toHaveText('Filtrado');
  await page.locator('#p-nombre').fill('Filtrado editado');
  await page.locator('#p-precio-base').fill('4100');
  await guardar.click();
  const editada = tabla.getByRole('row').filter({ hasText: 'Filtrado editado' });
  await expect(editada.getByRole('cell').first()).toHaveText(id);
  await expect(fila).toHaveCount(0);
  const datos = await graphql<{ producto: { precio: number } }>(page.request,
    'query Precio($id: ID!) { producto(id: $id) { precio } }', { id });
  await expect(editada).toContainText(datos.producto.precio.toLocaleString('es-AR'));
  const borrar = editada.getByRole('button', { name: /borrar|eliminar/i });
  await fallar(page, 'eliminarProducto');
  await borrar.click();
  await expect(page.locator('#producto-feedback')).toContainText(marcado);
  await expect(editada).toBeVisible();
  await borrar.click();
  await expect(editada).toHaveCount(0);
  await verificar('productos', 'crearProducto', 'productoAdmin', 'actualizarProducto', 'eliminarProducto');
});

test('CA-23: el listado identifica al administrador e impide seleccionar su propio rol', async ({ page }) => {
  await abrir(page);
  await pestaña(page, 'usuarios');
  const tabla = page.locator('#tabla-usuarios');
  await expect(tabla).toContainText('Administración');
  const propia = tabla.getByRole('row').filter({ hasText: 'Administración' });
  await expect(propia).toHaveCount(1);
  expect(await propia.locator('select:enabled').count()).toBe(0);
});

test('CA-23: el cambio de rol ajeno persiste y se refleja en la tabla', async ({ page }) => {
  const verificar = await abrir(page);
  await pestaña(page, 'usuarios');
  const fila = page.locator('#tabla-usuarios tr').filter({ hasText: 'Mozo de sala' });
  const selector = fila.locator('select');
  await selector.selectOption({ value: await selector.locator('option').filter({ hasText: /^barista$/i }).evaluate(
    opcion => (opcion as { value: string }).value) });
  await expect.poll(async () => {
    const { usuarios } = await graphql<{ usuarios: { usuario: string; rol: string }[] }>(
      page.request, 'query ConfirmarRol { usuarios { usuario rol } }');
    return usuarios.find(u => u.usuario === 'mozo')?.rol;
  }).toBe('BARISTA');
  await expect(fila.locator('option:checked')).toHaveText(/^barista$/i);
  await verificar('usuarios', 'cambiarRol');
});

test('CA-23 y CA-24: cambia la clave propia sin mostrarla y permite volver a ingresar', async ({ page }) => {
  const verificar = await abrir(page);
  await abrirClave(page);
  const clave = 'ClaveTemporal_2026!';
  await page.locator('#nueva-password').fill(clave);
  await page.locator('#form-password button').click();
  await expect(page.locator('#nueva-password')).toHaveValue('');
  await expect(page.locator('body')).not.toContainText(clave);
  await page.locator('#btn-logout').click();
  await ingresar(page, 'admin', clave);
  await verificar('cambiarContrasena', 'logout');
});

test('CA-24: el error de contraseña se muestra como texto sin revelar la clave', async ({ page }) => {
  await abrir(page);
  await abrirClave(page);
  await fallar(page, 'cambiarContrasena');
  const clave = 'DatoPrivado_92!';
  await page.locator('#nueva-password').fill(clave);
  await page.locator('#form-password button').click();
  const mensaje = page.locator('#password-feedback');
  await expect(mensaje).toContainText(marcado);
  await expect(mensaje).not.toContainText(clave);
  await expect(mensaje.locator('[data-prueba]')).toHaveCount(0);
});

test('CA-23: resumen, ticket y ventas filtradas por origen', async ({ page, request }) => {
  const venta = await pedido(request);
  const verificar = await abrir(page);
  await expect(page.locator('#kpis')).toContainText(venta.nombre);
  await expect(page.locator('#kpis')).toContainText(venta.total.toLocaleString('es-AR'));
  await pestaña(page, 'reportes');
  await expect(page.locator('#kpis-reportes')).toContainText(/ticket promedio/i);
  await expect(page.locator('#kpis-reportes')).toContainText(venta.nombre);
  const filtro = page.locator('#reporte-variedad');
  await filtro.fill('Brasil');
  await page.locator('#btn-reporte-variedad').click();
  await expect(page.locator('#tabla-ventas')).toContainText(venta.nombre);
  await expect(page.locator('#tabla-ventas')).toContainText(venta.total.toLocaleString('es-AR'));
  await filtro.fill('Colombia');
  await page.locator('#btn-reporte-variedad').click();
  await expect(page.locator('#tabla-ventas')).not.toContainText(venta.nombre);
  await verificar('facturacion', 'cantidadVendidaPorTipo', 'ticketPromedio', 'productoMasVendido', 'ventasPorVariedad');
});

test('CA-23: informa éxito y fallo de conexión sin mostrar comandos', async ({ page }) => {
  const verificar = await abrir(page);
  await pestaña(page, 'herramientas');
  const salida = page.locator('#salida-conexion');
  for (const [host, resultado] of [
    ['localhost', /exitosa|éxito|correcta|conectado|disponible|^ok$/i],
    ['127.0.0.1', /fall|sin conexión|no se pudo|no disponible/i],
  ] as const) {
    await page.locator('#conexion-host').fill(host);
    await page.locator('#form-conexion button').click();
    await expect(salida).toHaveText(resultado);
    await expect(salida).not.toContainText(/ping|stderr/i);
  }
  await verificar('probarConexion');
});

test('CA-21 y CA-23: carga el panel por Origen.consultar sin REST ni diagnóstico', async ({ page }) => {
  const verificar = await abrir(page);
  await expect(page.locator('#kpis')).toContainText(/facturación/i);
  await pestaña(page, 'usuarios');
  await expect(page.locator('#tabla-usuarios')).toContainText('Valentina');
  await pestaña(page, 'productos');
  await expect(page.locator('#tabla-productos')).toContainText('Muffin');
  await verificar('productos', 'usuarios', 'facturacion', 'pedidos');
});

test('CA-24: un error mantiene el detalle de ventas, el filtro y el mensaje como texto', async ({ page, request }) => {
  const venta = await pedido(request);
  await abrir(page);
  await pestaña(page, 'reportes');
  const tabla = page.locator('#tabla-ventas');
  const filtro = page.locator('#reporte-variedad');
  await filtro.fill('Brasil');
  await page.locator('#btn-reporte-variedad').click();
  await expect(tabla).toContainText(venta.nombre);
  const anterior = await tabla.innerText();
  await fallar(page, 'ventasPorVariedad');
  await page.locator('#btn-reporte-variedad').click();
  await expect(page.locator('#reporte-feedback')).toContainText(marcado);
  await expect(page.locator('[data-prueba]')).toHaveCount(0);
  await expect(tabla).toHaveText(anterior, { useInnerText: true });
  await expect(filtro).toHaveValue('Brasil');
});

test('CA-24: un rechazo revierte el selector de rol y mantiene la tabla', async ({ page }) => {
  await abrir(page);
  await pestaña(page, 'usuarios');
  const fila = page.locator('#tabla-usuarios tr').filter({ hasText: 'Mozo de sala' });
  const selector = fila.locator('select');
  await expect(selector).toBeVisible();
  const previo = await selector.inputValue();
  await fallar(page, 'cambiarRol');
  const otro = await selector.locator('option').filter({ hasText: /^cliente$/i }).evaluate(
    opcion => (opcion as { value: string }).value);
  await selector.selectOption(otro);
  await expect(page.locator('#vista-panel')).toContainText(marcado);
  await expect(selector).toHaveValue(previo);
  await expect(page.locator('#tabla-usuarios')).toContainText('Valentina');
  await expect(page.locator('[data-prueba]')).toHaveCount(0);
});

test('CA-21 y CA-24: conserva página, fila y edición ante un error al guardar', async ({ page, request }) => {
  await graphql(request, 'mutation Acceso($u: String!, $p: String!) { login(usuario: $u, contrasena: $p) { id } }',
    { u: 'admin', p: claves.admin });
  for (let n = 1; n <= 32; n++) {
    await graphql(request, 'mutation Alta($input: ProductoInput!) { crearProducto(input: $input) { id } }',
      { input: { nombre: 'Tarta ' + n, tipo: 'PASTELERIA', precioBase: 1000, precioPorGramo: 0 } });
  }
  const verificar = await abrir(page);
  await pestaña(page, 'productos');
  const panel = page.locator('[data-panel="productos"]');
  const filas = panel.locator('#tabla-productos tbody tr');
  await expect(filas.first()).toBeVisible();
  const primera = await filas.first().innerText();
  const siguiente = panel.getByRole('button', { name: /siguiente/i });
  await expect(siguiente).toBeEnabled({ timeout: 3000 });
  await siguiente.click();
  await expect(filas.first()).not.toHaveText(primera, { useInnerText: true });
  const segunda = await filas.first().innerText();
  await filas.first().getByRole('button', { name: /editar/i }).click();
  await expect(page.locator('#producto-id')).toHaveValue(/\d+/);
  const id = await page.locator('#producto-id').inputValue();
  await page.locator('#p-nombre').fill('Edición aún no guardada');
  await fallar(page, 'actualizarProducto');
  await page.locator('#form-producto button[type=submit]').click();
  await expect(page.locator('#producto-feedback')).toContainText(marcado);
  await expect(page.locator('#p-nombre')).toHaveValue('Edición aún no guardada');
  await expect(page.locator('#producto-id')).toHaveValue(id);
  await expect(filas.first()).toHaveText(segunda, { useInnerText: true });
  await expect(panel.getByRole('button', { name: /anterior/i })).toBeEnabled();
  await verificar('productos', 'productoAdmin', 'actualizarProducto');
});

for (const cuenta of ['barista', 'mozo', 'cliente'] as const) {
  test(`CA-25: ${cuenta} puede cambiar su clave sin cargar administración`, async ({ page }) => {
    const verificar = await abrir(page, cuenta);
    for (const vista of ['resumen', 'productos', 'reportes', 'herramientas']) {
      await expect.soft(page.locator(`[data-vista="${vista}"]`)).toBeHidden({ timeout: 500 });
    }
    await abrirClave(page);
    await expect.soft(page.locator('#tabla-usuarios')).toBeHidden({ timeout: 500 });
    await page.locator('#nueva-password').fill('CuentaTemporal_89!');
    await page.locator('#form-password button').click();
    await expect.soft(page.locator('#nueva-password')).toHaveValue('', { timeout: 1500 });
    const campos = await verificar('cambiarContrasena');
    for (const privado of ['usuarios', 'productos', 'facturacion', 'ticketPromedio', 'productoMasVendido',
      'cantidadVendidaPorTipo', 'ventasPorVariedad', 'reportePorOrigen', 'productoAdmin', 'probarConexion']) {
      expect(campos.has(privado)).toBe(false);
    }
    if (cuenta === 'cliente') expect(campos.has('pedidos')).toBe(false);
  });
}

test('CA-25: al salir se vacían datos privados antes de entrar como cliente', async ({ page }) => {
  await abrir(page);
  await pestaña(page, 'usuarios');
  await expect(page.locator('#tabla-usuarios')).toContainText('Valentina');
  await pestaña(page, 'cuenta');
  await page.locator('#nueva-password').fill('DatoSinEnviar_89!');
  await pestaña(page, 'productos');
  await page.locator('#p-nombre').fill('Borrador privado');
  await page.locator('#btn-logout').click();
  await expect(page.locator('#vista-login')).toBeVisible();
  await expect.soft(page.locator('#tabla-usuarios')).not.toContainText('Valentina', { timeout: 500 });
  await expect.soft(page.locator('#nueva-password')).toHaveValue('', { timeout: 500 });
  await expect.soft(page.locator('#p-nombre')).toHaveValue('', { timeout: 500 });
  await ingresar(page, 'cliente');
  await expect(page.locator('#vista-panel')).not.toContainText('Valentina', { timeout: 1000 });
});

test('CA-25: recuperar sesión, filtrar pedidos y cambiar estado conserva la cola de barra', async ({ page, request }) => {
  await pedido(request);
  await abrir(page, 'barista');
  await page.reload();
  await expect(page.locator('#admin-user')).toContainText('barista');
  await pestaña(page, 'pedidos');
  await page.locator('#filtro-pedido-estado').selectOption('PENDIENTE');
  await page.locator('#btn-filtrar-pedidos').click();
  const estado = page.locator('#tabla-pedidos .sel-estado');
  await expect(estado).toHaveValue('PENDIENTE');
  await estado.selectOption('EN_PREPARACION');
  await expect(estado).toHaveCount(0);
  await page.goto('/barra.html');
  await expect(page.locator('#cola-preparacion')).toContainText('Marcar listo');
});

test('CA-25: MOZO consulta pedidos y barra sin modificar estados', async ({ page, request }) => {
  await pedido(request);
  await abrir(page, 'mozo');
  await pestaña(page, 'pedidos');
  await expect(page.locator('#tabla-pedidos')).toContainText(/pendiente/i);
  await expect(page.locator('#tabla-pedidos select')).toHaveCount(0);
  await page.goto('/barra.html');
  await expect(page.locator('#cantidad-pendientes')).toHaveText('1');
  await expect(page.locator('[data-accion-pedido]')).toHaveCount(0);
});

test('CA-25: la sesión del panel sirve para reseñas y al salir deja de autorizar', async ({ page }) => {
  await abrir(page, 'cliente');
  const sitio = await page.context().newPage();
  await sitio.goto('/');
  await sitio.locator('#resena-texto').fill('Reseña desde la sesión del panel');
  await sitio.locator('#form-resena button').click();
  await expect(sitio.locator('#lista-resenas')).toContainText('Reseña desde la sesión del panel');
  await page.locator('#btn-logout').click();
  await expect(page.locator('#vista-login')).toBeVisible();
  await sitio.reload();
  await expect(sitio.locator('#resena-feedback')).toContainText(/iniciar sesión/i);
  await sitio.goto('/barra.html');
  await expect(sitio.locator('#form-login')).toBeVisible();
});

test('CA-25 y CA-11: la subida mantiene su excepción REST con token CSRF sin escribir archivos', async ({ page }) => {
  const verificar = await abrir(page);
  await pestaña(page, 'productos');
  const destino = /\/api\/admin\/(?:imagenes|subir-archivo)(?:\?.*)?$/;
  const documentos: string[] = [];
  const tokens: string[] = [];
  page.on('response', respuesta => {
    const req = respuesta.request();
    if (new URL(req.url()).pathname !== '/graphql') return;
    documentos.push(req.postData() ?? '');
    if (req.method() === 'POST' && req.headers()['x-request-csrf-token'] === '1'
      && /\byo\b/.test(req.postDataJSON().query)) {
      tokens.push(respuesta.headers()['x-csrf-token']);
    }
  });
  await page.route(destino, ruta =>
    ruta.fulfill({ json: { url: '/uploads/prueba.png' } }));
  await page.locator('#archivo-subida').setInputFiles({
    name: 'prueba.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex'),
  });
  const captura = page.waitForRequest(destino);
  await page.locator('#form-upload button').click();
  const subida = await captura;
  expect(subida.method()).toBe('POST');
  expect(subida.headers()['x-csrf-token']).toBeTruthy();
  expect(subida.postDataJSON()).toMatchObject({ nombre: 'prueba.png', contenidoBase64: 'iVBORw0KGgo=' });
  await expect(page.locator('#upload-feedback')).toContainText('/uploads/prueba.png');
  expect(new URL(subida.url()).pathname).toBe('/api/admin/imagenes');
  expect(new URL(subida.url()).search).toBe('');
  expect(tokens).toHaveLength(1);
  expect(tokens[0] === subida.headers()['x-csrf-token']).toBe(true);
  expect(documentos.join('')).not.toMatch(/prueba\.png|contenidoBase64|iVBORw0KGgo/);
  await verificar();
});
