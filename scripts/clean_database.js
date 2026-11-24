/**
 * Script de Limpeza Comercial do Banco SQLite - LivreFood
 * Uso:
 *   node scripts/clean_database.js --keep-demo  (Mantém apenas a loja vitrine 'bella-italia' e zera todas as outras 49 lojas e pedidos)
 *   node scripts/clean_database.js --all        (Zera 100% de todas as lojas, produtos e pedidos para início do zero)
 */

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.join(__dirname, '..', 'server', 'delivery.db');
const backupPath = path.join(__dirname, '..', 'server', `delivery_backup_${Date.now()}.db`);

// 1. Fazer Backup de Segurança
if (fs.existsSync(dbPath)) {
  fs.copyFileSync(dbPath, backupPath);
  console.log(`🛡️ Backup de segurança criado em: ${backupPath}`);
}

const db = new DatabaseSync(dbPath);

const keepDemo = process.argv.includes('--keep-demo') || !process.argv.includes('--all');

if (keepDemo) {
  console.log("🧹 Limpando todas as lojas de teste e pedidos (mantendo apenas 'bella-italia' como vitrine de demonstração)...");
  
  // Excluir pedidos de teste
  db.exec("DELETE FROM orders WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM orders WHERE status = 'CANCELLED' OR customer_name LIKE '%Stress%' OR customer_name LIKE '%QA%';");
  
  // Excluir produtos, zonas, motoboys, mesas e usuários de lojas que não sejam a vitrine
  db.exec("DELETE FROM products WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM delivery_zones WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM drivers WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM coupons WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM dining_tables WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM cash_shifts WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM cash_movements WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM store_users WHERE tenant_slug != 'bella-italia';");
  db.exec("DELETE FROM webhook_logs WHERE tenant_slug != 'bella-italia';");

  // Excluir as outras lojas
  db.exec("DELETE FROM tenants WHERE slug != 'bella-italia';");

  console.log("✅ Limpeza concluída com sucesso! Apenas a loja vitrine 'bella-italia' foi mantida.");
} else {
  console.log("🧹 Zerando 100% do banco de dados para início comercial absoluto...");
  
  db.exec("DELETE FROM orders;");
  db.exec("DELETE FROM products;");
  db.exec("DELETE FROM delivery_zones;");
  db.exec("DELETE FROM drivers;");
  db.exec("DELETE FROM coupons;");
  db.exec("DELETE FROM dining_tables;");
  db.exec("DELETE FROM cash_shifts;");
  db.exec("DELETE FROM cash_movements;");
  db.exec("DELETE FROM store_users;");
  db.exec("DELETE FROM webhook_logs;");
  db.exec("DELETE FROM tenants;");

  console.log("✅ Banco zerado 100%! Pronto para cadastro comercial do zero.");
}

// Resumo pós-limpeza
const tenants = db.prepare('SELECT id, slug, name FROM tenants').all();
const ordersCount = db.prepare('SELECT COUNT(*) as c FROM orders').get().c;
const productsCount = db.prepare('SELECT COUNT(*) as c FROM products').get().c;

console.log("\n📊 Estado Atual do Banco:");
console.log(`Lojas ativas (${tenants.length}):`, tenants.map(t => `${t.name} (${t.slug})`));
console.log(`Produtos: ${productsCount}`);
console.log(`Pedidos: ${ordersCount}`);
