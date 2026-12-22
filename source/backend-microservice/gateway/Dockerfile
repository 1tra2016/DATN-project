FROM node:24-bookworm-slim AS assets
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
FROM nginx:alpine-otel
RUN sed -i '1iload_module modules/ngx_otel_module.so;' /etc/nginx/nginx.conf
COPY default.conf /etc/nginx/conf.d/default.conf
COPY --from=assets /app/node_modules/swagger-ui-dist/ /usr/share/nginx/html/api/docs/
COPY index.html /usr/share/nginx/html/api/docs/index.html
COPY openapi.json /usr/share/nginx/html/api/docs-json
