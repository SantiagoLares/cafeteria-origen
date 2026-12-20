import type { CodegenConfig } from '@graphql-codegen/cli';

/**
 * Genera los tipos de TypeScript a partir del esquema SDL.
 *   npm run codegen
 *
 * "mappers" le dice a codegen qué objeto devuelve realmente el servicio para
 * cada tipo del esquema (la fila de la base), así los resolvers quedan tipados
 * sin usar `any`. Cada integrante agrega sus mappers al sumar sus resolvers.
 */
const config: CodegenConfig = {
  schema: 'src/graphql/schema.graphql',
  generates: {
    'src/graphql/generated/tipos.ts': {
      plugins: ['typescript', 'typescript-resolvers'],
      config: {
        contextType: '../contexto#Contexto',
        enumsAsTypes: true,
        useIndexSignature: true,
        mappers: {
          Producto: '../../tipos#ProductoConPrecio',
          Pedido: '../../tipos#Pedido as PedidoFila',
          ItemPedido: '../../tipos#PedidoItemFila',
          Mesa: '../../tipos#Mesa as MesaFila',
          Usuario: '../../tipos#UsuarioSesion',
          Resena: '../../tipos#Comentario',
        },
      },
    },
  },
};

export default config;
