import {
  test,
  expect,
  type APIRequestContext,
} from '@playwright/test';

interface Producto {
  id: string;
  nombre: string;
  precio: number;
}

interface Pedido {
  id: string;
  estado: string;
  total: number;
  mesa: { numero: number } | null;
  items: Array<{
    cantidad: number;
    producto: {
      id: string;
      nombre: string;
    };
  }>;
}

async function graphql<T>(
  request: APIRequestContext,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const respuesta = await request.post('/graphql', {
    data: { query, variables },
  });

  expect(respuesta.ok()).toBeTruthy();

  const cuerpo = await respuesta.json();

  expect(cuerpo.errors).toBeUndefined();
  expect(cuerpo.data).toBeDefined();

  return cuerpo.data as T;
}

async function consultarPedido(
  request: APIRequestContext,
  id: string,
): Promise<Pedido> {
  const datos = await graphql<{ pedido: Pedido }>(
    request,
    `
      query ConsultarPedido($id: ID!) {
        pedido(id: $id) {
          id
          estado
          total
          mesa { numero }
          items {
            cantidad
            producto { id nombre }
          }
        }
      }
    `,
    { id },
  );

  return datos.pedido;
}

test.beforeEach(async ({ request }) => {
  const reset = await graphql<{ resetear: boolean }>(
    request,
    'mutation Resetear { resetear }',
  );

  expect(reset.resetear).toBe(true);

  const seed = await graphql<{ sembrar: boolean }>(
    request,
    'mutation Sembrar { sembrar }',
  );

  expect(seed.sembrar).toBe(true);
});

test('CA-13: el cliente arma y envía un pedido desde el menú', async ({
  page,
  request,
}) => {
  const { productos } = await graphql<{
    productos: Producto[];
  }>(
    request,
    `
      query CatalogoE2E {
        productos(limite: 2) {
          id
          nombre
          precio
        }
      }
    `,
  );

  expect(productos).toHaveLength(2);

  const primero = productos[0];
  const segundo = productos[1];

  await page.goto('/');

  const tarjetaPrimera = page.locator('.product-card').filter({
    has: page.getByRole('heading', {
      name: primero.nombre,
      exact: true,
    }),
  });

  const tarjetaSegunda = page.locator('.product-card').filter({
    has: page.getByRole('heading', {
      name: segundo.nombre,
      exact: true,
    }),
  });

  await tarjetaPrimera
    .getByRole('button', { name: 'Agregar' })
    .click();

  await tarjetaSegunda
    .getByRole('button', { name: 'Agregar' })
    .click();

  await expect(page.locator('#carrito'))
    .toContainText(primero.nombre);

  await expect(page.locator('#carrito'))
    .toContainText(segundo.nombre);

  await page.locator('#pedido-mesa').fill('1');

  await page.getByRole('button', {
    name: 'Enviar pedido a la barra',
  }).click();

  await expect(page.locator('#pedido-feedback'))
    .toContainText(/Pedido #\d+ enviado/);

  const id = await page
    .locator('#seguir-pedido-id')
    .inputValue();

  expect(id).toMatch(/^\d+$/);

  const pedido = await consultarPedido(request, id);

  expect(pedido.estado).toBe('PENDIENTE');

  expect(pedido.total)
    .toBe(primero.precio + segundo.precio);

  expect(pedido.mesa?.numero).toBe(1);

  expect(pedido.items).toHaveLength(2);

  expect(pedido.items).toEqual(
    expect.arrayContaining([
      {
        cantidad: 1,
        producto: {
          id: primero.id,
          nombre: primero.nombre,
        },
      },
      {
        cantidad: 1,
        producto: {
          id: segundo.id,
          nombre: segundo.nombre,
        },
      },
    ]),
  );

  await expect(page.locator('#carrito'))
    .toContainText('El carrito está vacío.');
});

test('CA-14: la barista prepara un pedido y lo marca como listo', async ({
  page,
  request,
}) => {
  const { productos } = await graphql<{
    productos: Producto[];
  }>(
    request,
    `
      query ProductoE2E {
        productos(limite: 1) {
          id nombre precio
        }
      }
    `,
  );

  const producto = productos[0];

  const { crearPedido } = await graphql<{
    crearPedido: { id: string; estado: string };
  }>(
    request,
    `
      mutation PedidoE2E($input: NuevoPedidoInput!) {
        crearPedido(input: $input) {
          id
          estado
        }
      }
    `,
    {
      input: {
        mesaId: 1,
        items: [
          {
            productoId: producto.id,
            cantidad: 2,
          },
        ],
      },
    },
  );

  expect(crearPedido.estado).toBe('PENDIENTE');

  const id = crearPedido.id;

  await page.goto('/barra.html');

  await page.locator('#login-usuario').fill('barista');
  await page.locator('#login-password').fill('cafe123');

  await page.getByRole('button', {
    name: 'Entrar',
    exact: true,
  }).click();

  const pendiente = page.locator(
    `#cola-pendientes [data-pedido-id="${id}"]`,
  );

  await expect(pendiente).toBeVisible();

  await expect(pendiente)
    .toContainText(producto.nombre);

  await expect(pendiente)
    .toContainText('Mesa 1');

  await pendiente.getByRole('button', {
    name: 'Preparar',
    exact: true,
  }).click();

  const preparando = page.locator(
    `#cola-preparacion [data-pedido-id="${id}"]`,
  );

  await expect(preparando).toBeVisible();

  expect((await consultarPedido(request, id)).estado)
    .toBe('EN_PREPARACION');

  await preparando.getByRole('button', {
    name: 'Marcar listo',
    exact: true,
  }).click();

  await expect(preparando).toHaveCount(0);
  await expect(pendiente).toHaveCount(0);

  expect((await consultarPedido(request, id)).estado)
    .toBe('LISTO');
});