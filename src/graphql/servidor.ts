import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Contexto } from './contexto';
import { resolvers } from './resolvers';
import { formatearError, reglasDeValidacion } from './seguridad';

const typeDefs = readFileSync(join(__dirname, 'schema.graphql'), 'utf8');

export interface OpcionesServidor {
  produccion: boolean;
}

export function crearServidor(opciones: OpcionesServidor): ApolloServer<Contexto> {
  return new ApolloServer<Contexto>({
    typeDefs,
    resolvers,
    // Exige Content-Type JSON o un header propio: frena el CSRF con formularios.
    csrfPrevention: true,
    // El stack trace nunca sale al cliente.
    includeStacktraceInErrorResponses: false,
    // Falla 25: en producción no se puede descargar el esquema ni hay página de pruebas.
    introspection: !opciones.produccion,
    plugins: [ApolloServerPluginLandingPageDisabled()],
    validationRules: reglasDeValidacion(),
    // Falla 31: en producción los mensajes no traen sugerencias del esquema.
    formatError: (formateado, original) =>
      formatearError(formateado, original, opciones.produccion),
  });
}
