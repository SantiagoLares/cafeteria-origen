import { ApolloServer } from '@apollo/server';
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
  // `opciones.produccion` se usa en las fallas 25 y 31 (introspección y sugerencias).
  void opciones;

  return new ApolloServer<Contexto>({
    typeDefs,
    resolvers,
    // Exige Content-Type JSON o un header propio: frena el CSRF con formularios.
    csrfPrevention: true,
    // El stack trace nunca sale al cliente.
    includeStacktraceInErrorResponses: false,
    validationRules: reglasDeValidacion(),
    formatError: formatearError,
  });
}
