import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import * as db from '../db';
import type { Contexto } from './contexto';
import { resolvers } from './resolvers';
import { resolversPruebas } from './resolvers/pruebas';
import { formatearError, reglasDeValidacion } from './seguridad';

const typeDefs = readFileSync(
  join(__dirname, 'schema.graphql'),
  'utf8',
);

export interface OpcionesServidor {
  produccion: boolean;
  pruebas?: boolean;
}

export function crearServidor(
  opciones: OpcionesServidor,
): ApolloServer<Contexto> {
  /**
   * Las mutaciones de prueba requieren simultáneamente:
   * - NODE_ENV=test.
   * - Habilitación explícita.
   * - Base aislada verificada.
   * - No estar en producción.
   */
  const habilitarPruebas =
    !opciones.produccion &&
    opciones.pruebas === true &&
    process.env.NODE_ENV === 'test' &&
    db.esBaseDePruebaAislada();

  const esquema = habilitarPruebas
    ? [
        typeDefs,
        readFileSync(
          join(__dirname, 'schema.test.graphql'),
          'utf8',
        ),
      ]
    : typeDefs;

  const resolversActivos = habilitarPruebas
    ? {
        ...resolvers,

        Mutation: {
          ...resolvers.Mutation,
          ...resolversPruebas.Mutation,
        },
      }
    : resolvers;

  return new ApolloServer<Contexto>({
    typeDefs: esquema,
    resolvers: resolversActivos,

    // Falla 8: rechaza las peticiones "simples" que un formulario ajeno puede mandar.
    csrfPrevention: true,

    // Falla 29: un arreglo de operaciones en un solo POST se rechaza con 400.
    allowBatchedHttpRequests: false,

    includeStacktraceInErrorResponses: false,

    // Falla 25: introspección deshabilitada en producción.
    introspection: !opciones.produccion,

    plugins: [
      ApolloServerPluginLandingPageDisabled(),
    ],

    // Conserva todas las reglas de seguridad existentes.
    validationRules: reglasDeValidacion(),

    // Falla 31: ocultar sugerencias en producción.
    formatError: (formateado, original) =>
      formatearError(
        formateado,
        original,
        opciones.produccion,
      ),
  });
}