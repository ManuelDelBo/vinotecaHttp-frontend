# Etapa 1: compila Angular. Misma version de Node que la integracion continua.
FROM node:24.22.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY angular.json tsconfig.json tsconfig.app.json .postcssrc.json ./
COPY public ./public
COPY src ./src
# Solo elige entre dos entornos publicos, los dos de Sandbox. Ninguna clave entra en la imagen.
ARG MERCADOPAGO_SANDBOX=false
RUN if [ "$MERCADOPAGO_SANDBOX" = "true" ]; then config=docker-sandbox; else config=docker; fi \
    && npm run build -- --configuration "production,$config"

# Etapa 2: Caddy con los archivos compilados. Ni Node, ni node_modules, ni fuentes.
FROM caddy:2.11.9-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist/vinoteca-frontend/browser /srv
# Sin root: solo lee la configuracion y los archivos.
RUN addgroup -S web && adduser -S -D -H -G web web
ENV XDG_CONFIG_HOME=/tmp XDG_DATA_HOME=/tmp
USER web
EXPOSE 80
