# =============================================================================
# Imagen de la aplicación Cafetería Origen
# =============================================================================
FROM node:22-alpine

LABEL org.opencontainers.image.title="Cafetería Origen" \
      org.opencontainers.image.description="Sitio web + API GraphQL"

WORKDIR /app

# Herramienta utilizada por la operación probarConexion.
RUN apk add --no-cache iputils

# Instalación reproducible de dependencias, incluyendo las de pruebas.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Configuración de TypeScript, Vitest y GraphQL.
COPY tsconfig.json vitest.config.ts codegen.ts ./
COPY playwright.config.ts ./

# Código fuente y pruebas.
COPY src ./src
COPY scripts ./scripts
COPY tests ./tests
COPY docker ./docker

# Archivos utilizados por el checklist de seguridad.
COPY docker-compose.yml Dockerfile ./

# Permisos para ejecutar la aplicación sin privilegios de root.
RUN mkdir -p /app/uploads && chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/salud || exit 1

CMD ["node", "--import", "tsx", "src/server.ts"]