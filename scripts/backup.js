const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const defaultPath = fs.existsSync(path.join(__dirname, '..', 'data', 'delivery.db'))
  ? path.join(__dirname, '..', 'data', 'delivery.db')
  : path.join(__dirname, '..', 'server', 'delivery.db');

const DB_PATH = process.env.DB_PATH || defaultPath;
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');

function runBackup() {
  if (!fs.existsSync(DB_PATH)) {
    console.error(`[Backup Error] Banco de dados não encontrado em: ${DB_PATH}`);
    process.exit(1);
  }

  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupFileName = `delivery_backup_${timestamp}.db`;
  const backupFilePath = path.join(BACKUP_DIR, backupFileName);

  console.log(`[Backup] Iniciando backup online do banco de dados...`);
  console.log(`[Backup] Origem: ${DB_PATH}`);
  console.log(`[Backup] Destino: ${backupFilePath}`);

  try {
    // 1. Forçar checkpoint seguro do WAL para garantir integridade total
    const db = new DatabaseSync(DB_PATH);
    try {
      db.exec('PRAGMA wal_checkpoint(PASSIVE);');
    } catch (e) {
      console.warn('[Backup Warning] Checkpoint WAL:', e.message);
    }
    db.close();

    // 2. Copiar arquivo de banco com segurança
    fs.copyFileSync(DB_PATH, backupFilePath);

    const stat = fs.statSync(backupFilePath);
    const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
    console.log(`✅ [Backup Concluído] Arquivo salvo: ${backupFileName} (${sizeMb} MB)`);

    // 3. Limpeza automática: manter os últimos 14 dias
    cleanOldBackups(BACKUP_DIR, 14);
  } catch (err) {
    console.error(`❌ [Backup Falhou]:`, err);
    process.exit(1);
  }
}

function cleanOldBackups(dir, maxDays = 14) {
  try {
    const files = fs.readdirSync(dir);
    const now = Date.now();
    const maxAgeMs = maxDays * 24 * 60 * 60 * 1000;

    let removed = 0;
    files.forEach(file => {
      if (file.startsWith('delivery_backup_') && file.endsWith('.db')) {
        const filePath = path.join(dir, file);
        const stats = fs.statSync(filePath);
        if (now - stats.mtimeMs > maxAgeMs) {
          fs.unlinkSync(filePath);
          removed++;
        }
      }
    });

    if (removed > 0) {
      console.log(`🧹 [Limpeza] Removidos ${removed} backups antigos (> ${maxDays} dias)`);
    }
  } catch (e) {
    console.warn('[Limpeza Warning]:', e.message);
  }
}

runBackup();
