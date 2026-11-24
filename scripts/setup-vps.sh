#!/bin/bash
# ========================================================
# Script de Configuração Automatizada de VPS (Ubuntu/Debian)
# Compatível com: DigitalOcean, Hetzner, AWS Lightsail, Linode
# ========================================================

set -e

# Cores para terminal
RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${BLUE}======================================================${NC}"
echo -e "${BLUE}  🚀 CONFIGURAÇÃO AUTOMÁTICA DA VPS - DELIVERY SAAS   ${NC}"
echo -e "${BLUE}======================================================${NC}"

# 1. Verificar se é root
if [ "$EUID" -ne 0 ]; then
  echo -e "${RED}❌ Execute este script como root (sudo ./setup-vps.sh)${NC}"
  exit 1
fi

echo -e "\n${YELLOW}[1/7] Atualizando repositórios do sistema...${NC}"
apt-get update -y && apt-get upgrade -y
apt-get install -y curl git ufw htop jq ca-certificates gnupg lsb-release

# 2. Configurar Firewall UFW (Segurança Básica)
echo -e "\n${YELLOW}[2/7] Configurando Firewall UFW (Portas 22, 80 e 443)...${NC}"
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'HTTP Caddy/Nginx'
ufw allow 443/tcp comment 'HTTPS SSL Let’s Encrypt'
echo "y" | ufw enable || true
ufw status verbose

# 3. Configurar 2GB de Memória SWAP (Essencial para VPS de 1GB/2GB RAM)
echo -e "\n${YELLOW}[3/7] Configurando 2GB de Memória SWAP...${NC}"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo -e "${GREEN}✅ 2GB SWAP ativado com sucesso!${NC}"
else
  echo -e "${GREEN}ℹ️ SWAP já configurado no sistema.${NC}"
fi

# 4. Instalar Docker Engine Oficial e Docker Compose Plugin
echo -e "\n${YELLOW}[4/7] Instalando Docker Engine Oficial e Compose...${NC}"
if ! command -v docker &> /dev/null; then
  mkdir -p /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg --yes
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
    $(lsb_release -cs) stable" | tee /etc/apt/sources.list.d/docker.list > /dev/null
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable docker
  systemctl start docker
  echo -e "${GREEN}✅ Docker instalado: $(docker --version)${NC}"
else
  echo -e "${GREEN}ℹ️ Docker já está instalado: $(docker --version)${NC}"
fi

# 5. Configurar Rotação de Logs do Docker (Evita encher o disco da VPS)
echo -e "\n${YELLOW}[5/7] Configurando rotação de logs dos containers Docker...${NC}"
mkdir -p /etc/docker
cat <<EOF > /etc/docker/daemon.json
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "20m",
    "max-file": "5"
  }
}
EOF
systemctl restart docker

# 6. Agendar Backup Automático Diário às 03:00 no Crontab
echo -e "\n${YELLOW}[6/7] Configurando rotina de Backup Automático Diário no Crontab...${NC}"
CRON_JOB="0 3 * * * cd $(pwd) && docker compose exec -T app node scripts/backup.js >> /var/log/delivery-backup.log 2>&1"
(crontab -l 2>/dev/null | grep -Fv "scripts/backup.js" ; echo "$CRON_JOB") | crontab -
echo -e "${GREEN}✅ Backup agendado diariamente para as 03:00 da madrugada!${NC}"

# 7. Finalização
echo -e "\n${GREEN}======================================================${NC}"
echo -e "${GREEN}  🎉 VPS CONFIGURADA COM SUCESSO E PRONTA PARA PRODUÇÃO! ${NC}"
echo -e "${GREEN}======================================================${NC}"
echo -e "Próximos passos:"
echo -e " 1. Configure seu arquivo .env:"
echo -e "    ${BLUE}cp .env.example .env && nano .env${NC}"
echo -e " 2. Inicie a plataforma em segundo plano:"
echo -e "    ${BLUE}./deploy.sh${NC}"
echo -e ""
