# Dos imágenes desde el mismo repo:
#   target "api"  -> la API (Express, corre con tsx; lee db/migrations al arrancar)
#   target "web"  -> nginx con los 4 fronts + la bandeja de mails, la pública en la raíz y los demás en /tecnicos, /recaudaciones, /administracion y /mail, y el proxy de /api a la API
#
# Los VITE_* se "queman" en el JavaScript al compilar: se pasan como build args (ver docker-compose.yml).

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
COPY apps/paneles/package.json apps/paneles/
COPY apps/sistema/package.json apps/sistema/
COPY apps/relevamiento/package.json apps/relevamiento/
COPY packages/shared/package.json packages/shared/
COPY packages/marca/package.json packages/marca/
COPY packages/sesion/package.json packages/sesion/
COPY packages/sso-kit/package.json packages/sso-kit/
RUN npm ci

# ---------- API ----------
FROM node:24-alpine AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
# Herramienta de desarrollo para el banco: no va en la imagen que tiene las credenciales.
RUN rm -rf node_modules/clickdepago-mcp-server node_modules/.bin/clickdepago*
COPY package.json ./
COPY apps/api ./apps/api
COPY packages ./packages
COPY db/migrations ./db/migrations
COPY db/base-propia.sql ./db/base-propia.sql
# Carpeta del buzón de mails de prueba (volumen): tiene que ser escribible por el usuario node.
RUN mkdir -p /data/mail && chown node:node /data/mail
USER node
EXPOSE 3001
WORKDIR /app/apps/api
CMD ["/app/node_modules/.bin/tsx", "src/server.ts"]

# ---------- Fronts ----------
FROM deps AS build
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
# Prefijo de la API que usan los fronts y pago simulado (1 = muestra el botón de pago de demostración).
ARG VITE_API_BASE=/api
ARG VITE_PAGO_SIMULADO=0
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY \
    VITE_API_BASE=$VITE_API_BASE VITE_PAGO_SIMULADO=$VITE_PAGO_SIMULADO
COPY apps ./apps
COPY packages ./packages
COPY tsconfig.base.json ./
# La botonera pública es la raíz del dominio; cada panel cuelga de su ruta.
RUN VITE_BASE=/                      npm run build -w @botonera/web \
 && VITE_BASE=/recaudaciones/   npm run build -w @botonera/admin \
 && VITE_BASE=/tecnicos/        npm run build -w @botonera/paneles \
 && VITE_BASE=/administracion/  npm run build -w @botonera/sistema

FROM nginx:1.27-alpine AS web
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/seguridad.conf /etc/nginx/snippets/seguridad.conf
COPY --from=build /app/apps/web/dist      /usr/share/nginx/html/
COPY --from=build /app/apps/admin/dist    /usr/share/nginx/html/recaudaciones
COPY --from=build /app/apps/paneles/dist  /usr/share/nginx/html/tecnicos
COPY --from=build /app/apps/sistema/dist  /usr/share/nginx/html/administracion
COPY docker/404.html docker/50x.html /usr/share/nginx/html/
COPY docker/mail/index.html /usr/share/nginx/html/mail/index.html
EXPOSE 80
