#!/bin/bash
# ========================================================
# Script de Deploy e Atualização 1-Clique - Delivery SaaS
# ========================================================

set -e

# Cores para terminal
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}======================================================${NC}"
echo -e "${BLUE}  🚀 INICIANDO DEPLOY EM PRODUÇÃO - DELIVERY SAAS     ${NC}"
echo -e "${BLUE}======================================================${NC}"

# 1. Verificar se o arquivo .env existe
if [ ! -f .env ]; then
  echo -e "${YELLOW}⚠️ Arquivo .env não encontrado. Criando a partir de .env.example...${NC}"
  cp .env.example .env
  echo -e "${RED}⚠️ ATENÇÃO: Edite o arquivo .env com seu domínio e chaves antes de continuar!${NC}"
  echo -e "Comando: nano .env"
  exit 1
fi

# Carregar variáveis do .env
export $(grep -v '^#' .env | xargs)

echo -e "\n${YELLOW}[1/4] Construindo imagens Docker...${NC}"
docker compose build --pull

echo -e "\n${YELLOW}[2/4] Iniciando containers em segundo plano...${NC}"
docker compose up -d --remove-orphans

echo -e "\n${YELLOW}[3/4] Aguardando inicialização e verificação de saúde (Healthcheck)...${NC}"
MAX_TRIES=15
COUNT=0
HEALTHY=false

while [ $COUNT -lt $MAX_TRIES ]; do
  STATUS=$(docker inspect --format='{{json .State.Health.Status}}' delivery-saas-app 2>/dev/null || echo '"unknown"')
  if [ "$STATUS" == '"healthy"' ]; then
    HEALTHY=true
    break
  fi
  echo -n "."
  sleep 2
  COUNT=$((COUNT + 1))
done

echo ""

if [ "$HEALTHY" = true ]; then
  echo -e "${GREEN}✅ Aplicação ativa e saudável (Healthcheck OK)!${NC}"
else
  echo -e "${YELLOW}⚠️ O container ainda está iniciando ou com status: ${STATUS}.${NC}"
  echo -e "Verifique os logs com: ${BLUE}docker compose logs -f app${NC}"
fi

echo -e "\n${YELLOW}[4/4] Status dos Serviços:${NC}"
docker compose ps

echo -e "\n${GREEN}======================================================${NC}"
echo -e "${GREEN}  🎉 DEPLOY CONCLUÍDO COM SUCESSO!                    ${NC}"
echo -e "${GREEN}======================================================${NC}"
echo -e "🌐 Acesse sua plataforma em:"
if [ "$DOMAIN" != "localhost" ] && [ -n "$DOMAIN" ]; then
  echo -e " 👉 Painel SuperAdmin:   ${BLUE}https://${DOMAIN}/superadmin${NC}"
  echo -e " 👉 Loja Exemplo:        ${BLUE}https://${DOMAIN}/loja/bella-italia${NC}"
  echo -e " 👉 KDS da Cozinha:      ${BLUE}https://${DOMAIN}/loja/bella-italia/kds${NC}"
  echo -e " 👉 App do Entregador:   ${BLUE}https://${DOMAIN}/driver${NC}"
else
  echo -e " 👉 Localhost:           ${BLUE}http://localhost:3000/superadmin${NC}"
fi
echo -e "\nPara visualizar logs em tempo real: ${BLUE}docker compose logs -f${NC}"
echo -e "Para reiniciar os serviços:         ${BLUE}docker compose restart${NC}"
echo -e "======================================================\n"
