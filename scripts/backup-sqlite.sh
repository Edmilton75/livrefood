#!/bin/bash
# ========================================================
# Script de Backup Automático do SQLite - Delivery SaaS
# Agende no crontab da VPS para rodar diariamente às 03:00:
# 0 3 * * * /caminho/delivery-saas/scripts/backup-sqlite.sh >> /var/log/delivery-backup.log 2>&1
# ========================================================

set -e

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${PROJECT_DIR}/backups"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/delivery_backup_${TIMESTAMP}.db"

mkdir -p "${BACKUP_DIR}"

echo "=========================================="
echo " [$(date +"%Y-%m-%d %H:%M:%S")] Iniciando Backup..."
echo "=========================================="

# Executa backup dentro do container Docker
if docker ps | grep -q "delivery-saas-app"; then
  echo "Executando backup via container Docker ativo..."
  docker exec delivery-saas-app node scripts/backup.js
else
  echo "Container não está ativo, executando localmente via node..."
  node "${PROJECT_DIR}/scripts/backup.js"
fi

echo "=========================================="
echo " [$(date +"%Y-%m-%d %H:%M:%S")] Backup finalizado com sucesso!"
echo "=========================================="
