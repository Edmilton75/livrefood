# ========================================================
# Dockerfile Multi-Tenant Delivery SaaS (Produção)
# Baseado em Node.js 22 LTS Alpine (Leve, Seguro e Rápido)
# ========================================================
FROM node:22-alpine

# Instala curl para healthcheck e tzdata para fuso horário de Brasília
RUN apk add --no-cache curl tzdata

# Configura Timezone oficial para o Brasil (Horário de Brasília)
ENV TZ=America/Sao_Paulo

WORKDIR /app

# Instala dependências e compila os bundles React (esbuild -> dist/)
COPY package*.json ./
RUN npm ci

# Copia todos os arquivos da aplicação e gera dist/ pré-compilado
COPY . .
RUN npm run build && npm prune --omit=dev

# Cria os diretórios necessários para persistência de dados, uploads e backups
RUN mkdir -p /app/data /app/data/uploads /app/backups

# Define as variáveis de ambiente padrão para container
ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/delivery.db
ENV UPLOADS_DIR=/app/data/uploads

# Expõe a porta interna da aplicação
EXPOSE 3000

# Healthcheck nativo do Docker verificando a API e o banco SQLite
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

# Comando de inicialização do servidor
CMD ["node", "server/index.js"]
