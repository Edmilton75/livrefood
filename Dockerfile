# ========================================================
# Dockerfile Multi-Stage — LivreFood Delivery SaaS (Produção)
# Stage 1 (builder): compila os frontends React/JSX com esbuild
# Stage 2 (runner):  imagem enxuta node:22-alpine sem root (USER node)
# ========================================================

# ---------- Stage 1: Builder ----------
FROM node:22-alpine AS builder

WORKDIR /build

COPY package*.json ./
RUN npm ci

COPY scripts ./scripts
COPY customer-pwa ./customer-pwa
COPY restaurant-kds ./restaurant-kds
COPY restaurant-admin ./restaurant-admin
COPY superadmin ./superadmin
COPY driver-app ./driver-app

RUN npm run build

# ---------- Stage 2: Runner (Produção sem privilégios) ----------
FROM node:22-alpine AS runner

# Atualiza pacotes do sistema (corrige CVEs de OpenSSL/Alpine), instala curl e tzdata,
# e remove npm/yarn/corepack da imagem final para reduzir superfície de ataque e zerar CVEs
RUN apk upgrade --no-cache \
  && apk add --no-cache curl tzdata \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
            /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
            /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg

ENV TZ=America/Sao_Paulo
ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/delivery.db
ENV UPLOADS_DIR=/app/data/uploads

WORKDIR /app

# Copia apenas runtime e artefatos compilados com dono node:node
COPY --chown=node:node package*.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public
COPY --chown=node:node restaurant-admin ./restaurant-admin
COPY --chown=node:node scripts/backup.js ./scripts/backup.js
COPY --from=builder --chown=node:node /build/dist ./dist

# Diretórios graváveis de dados persistentes pertencentes ao usuário node
RUN mkdir -p /app/data /app/data/uploads /app/backups \
  && chown -R node:node /app/data /app/backups

# Executa com usuário sem privilégios (container hardening)
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

CMD ["node", "server/index.js"]
