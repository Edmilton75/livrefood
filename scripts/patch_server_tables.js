const fs = require('fs');
const path = require('path');

const serverFile = path.resolve(__dirname, '../server/index.js');
let serverCode = fs.readFileSync(serverFile, 'utf8');

console.log('Original server size:', serverCode.length);

// 1. Injetar criação da tabela dining_tables e colunas em orders
const tableSchemaCode = `
  CREATE TABLE IF NOT EXISTS dining_tables (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    table_number INTEGER NOT NULL,
    name TEXT,
    capacity INTEGER DEFAULT 4,
    status TEXT NOT NULL DEFAULT 'AVAILABLE',
    customer_name TEXT,
    people_count INTEGER DEFAULT 2,
    waiter_name TEXT,
    opened_at TEXT,
    total_amount REAL DEFAULT 0.00,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
\`);
try { db.exec("ALTER TABLE orders ADD COLUMN table_number INTEGER DEFAULT 0;"); } catch (e) {}
try { db.exec("ALTER TABLE orders ADD COLUMN order_type TEXT DEFAULT 'DELIVERY';"); } catch (e) {}
`;

const schemaAnchor = "  CREATE TABLE IF NOT EXISTS webhook_logs (\n    id TEXT PRIMARY KEY,\n    tenant_slug TEXT NOT NULL,\n    event TEXT NOT NULL,\n    payload_json TEXT NOT NULL,\n    target_url TEXT NOT NULL,\n    response_status INTEGER,\n    response_body TEXT,\n    error_message TEXT,\n    sent_at TEXT DEFAULT CURRENT_TIMESTAMP\n  );\n`);";

if (!serverCode.includes(schemaAnchor)) {
  console.error('Cannot find schemaAnchor!');
  process.exit(1);
}

serverCode = serverCode.replace(schemaAnchor, schemaAnchor.slice(0, -3) + tableSchemaCode);
console.log('1. Injected dining_tables table schema and columns.');

// 2. Injetar endpoints de Mesas & Comandas logo após switch-pin
const switchPinAnchor = `    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }`;

const tableRoutesCode = `
  // =========================================================================
  // MÓDULO: CONTROLE DE MESAS & COMANDAS (SALÃO / DINE-IN)
  // =========================================================================

  // GET /api/:slug/tables (Listar mesas e comandas com status em tempo real)
  const getTablesMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/tables$/);
  if (getTablesMatch && method === 'GET') {
    const slug = getTablesMatch[1];
    let tables = db.prepare('SELECT * FROM dining_tables WHERE tenant_slug = ? ORDER BY table_number ASC').all(slug);
    
    // Auto-seed mesas se loja nova
    if (!tables || tables.length === 0) {
      const defaultTables = [
        { id: 'tbl_1', table_number: 1, name: 'Mesa 01', capacity: 2 },
        { id: 'tbl_2', table_number: 2, name: 'Mesa 02', capacity: 4 },
        { id: 'tbl_3', table_number: 3, name: 'Mesa 03', capacity: 4 },
        { id: 'tbl_4', table_number: 4, name: 'Mesa 04 (Salão Central)', capacity: 6 },
        { id: 'tbl_5', table_number: 5, name: 'Mesa 05', capacity: 4 },
        { id: 'tbl_6', table_number: 6, name: 'Mesa 06', capacity: 4 },
        { id: 'tbl_7', table_number: 7, name: 'Mesa 07 (Varanda)', capacity: 2 },
        { id: 'tbl_8', table_number: 8, name: 'Mesa 08 (Varanda)', capacity: 2 },
        { id: 'tbl_9', table_number: 9, name: 'Mesa 09 (Família)', capacity: 6 },
        { id: 'tbl_10', table_number: 10, name: 'Mesa 10 (Espaço VIP)', capacity: 8 }
      ];
      for (const t of defaultTables) {
        db.prepare(\`
          INSERT INTO dining_tables (id, tenant_slug, table_number, name, capacity, status, people_count, total_amount)
          VALUES (?, ?, ?, ?, ?, 'AVAILABLE', 2, 0.00)
        \`).run(t.id, slug, t.table_number, t.name, t.capacity);
      }
      tables = db.prepare('SELECT * FROM dining_tables WHERE tenant_slug = ? ORDER BY table_number ASC').all(slug);
    }

    // Para mesas ocupadas ou fechando conta, recalcular e anexar pedidos ativos
    for (const t of tables) {
      if (t.status !== 'AVAILABLE') {
        const activeOrders = db.prepare(\`
          SELECT id, order_number, customer_name, items_json, subtotal, delivery_fee, total, payment_status, status, created_at
          FROM orders 
          WHERE tenant_slug = ? AND table_number = ? AND status != 'CANCELLED' AND payment_status != 'PAID'
          ORDER BY created_at ASC
        \`).all(slug, t.table_number);

        t.orders = activeOrders.map(o => {
          let parsedItems = [];
          try { parsedItems = JSON.parse(o.items_json); } catch (e) {}
          return { ...o, items: parsedItems };
        });

        // Recalcular total real somando todas as rodadas
        const sumTotal = activeOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
        t.total_amount = sumTotal;
      } else {
        t.orders = [];
        t.total_amount = 0.00;
      }
    }

    // Estatísticas operacionais do Salão
    const stats = {
      total_tables: tables.length,
      available_tables: tables.filter(t => t.status === 'AVAILABLE').length,
      occupied_tables: tables.filter(t => t.status === 'OCCUPIED').length,
      billing_tables: tables.filter(t => t.status === 'BILLING').length,
      total_revenue_open: tables.reduce((acc, t) => acc + (t.total_amount || 0), 0)
    };

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ tables, stats }));
    return;
  }

  // POST /api/:slug/tables (Criar nova mesa ou comanda avulsa)
  if (getTablesMatch && method === 'POST') {
    try {
      const slug = getTablesMatch[1];
      const data = await parseJsonBody(req);
      const tableNumber = parseInt(data.table_number, 10);
      if (!tableNumber) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Número da mesa é obrigatório.' }));
        return;
      }

      const existing = db.prepare('SELECT id FROM dining_tables WHERE tenant_slug = ? AND table_number = ?').get(slug, tableNumber);
      if (existing) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: \`A Mesa \${tableNumber} já está cadastrada.\` }));
        return;
      }

      const id = 'tbl_' + Date.now();
      const name = data.name ? data.name.trim() : \`Mesa \${tableNumber}\`;
      const capacity = parseInt(data.capacity, 10) || 4;

      db.prepare(\`
        INSERT INTO dining_tables (id, tenant_slug, table_number, name, capacity, status, people_count, total_amount)
        VALUES (?, ?, ?, ?, ?, 'AVAILABLE', 2, 0.00)
      \`).run(id, slug, tableNumber, name, capacity);

      broadcastEvent('tables_updated', { action: 'table_created', table_number: tableNumber }, slug);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Mesa cadastrada com sucesso!' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/tables/:id/open (Abrir mesa / Iniciar comanda)
  const openTableMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/tables\\/([a-zA-Z0-9_-]+)\\/open$/);
  if (openTableMatch && method === 'POST') {
    try {
      const slug = openTableMatch[1];
      const tableId = openTableMatch[2];
      const data = await parseJsonBody(req);

      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }

      const customerName = data.customer_name ? data.customer_name.trim() : \`Mesa \${table.table_number}\`;
      const peopleCount = parseInt(data.people_count, 10) || 2;
      const waiterName = data.waiter_name ? data.waiter_name.trim() : 'Atendimento Salão';
      const notes = data.notes ? data.notes.trim() : '';
      const openedAt = new Date().toISOString();

      db.prepare(\`
        UPDATE dining_tables 
        SET status = 'OCCUPIED', customer_name = ?, people_count = ?, waiter_name = ?, notes = ?, opened_at = ?, total_amount = 0.00
        WHERE id = ?
      \`).run(customerName, peopleCount, waiterName, notes, openedAt, tableId);

      broadcastEvent('tables_updated', { action: 'table_opened', table_id: tableId, table_number: table.table_number }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: \`Mesa \${table.table_number} aberta com sucesso!\` }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/tables/:id/order (Lançar rodada de itens na mesa -> envia para KDS Cozinha)
  const orderTableMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/tables\\/([a-zA-Z0-9_-]+)\\/order$/);
  if (orderTableMatch && method === 'POST') {
    try {
      const slug = orderTableMatch[1];
      const tableId = orderTableMatch[2];
      const data = await parseJsonBody(req);

      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }

      if (!data.items || !Array.isArray(data.items) || data.items.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe pelo menos um item para enviar à cozinha.' }));
        return;
      }

      const orderId = 'ord_' + Date.now();
      const pinCode = Math.floor(1000 + Math.random() * 9000).toString();

      const lastOrder = db.prepare('SELECT MAX(order_number) as max_num FROM orders WHERE tenant_slug = ?').get(slug);
      const nextNum = (lastOrder && lastOrder.max_num) ? lastOrder.max_num + 1 : 1001;

      const subtotal = data.items.reduce((acc, item) => {
        const itemPrice = Number(item.price) || 0;
        const addonsPrice = Array.isArray(item.addons) ? item.addons.reduce((sum, a) => sum + (Number(a.price) || 0), 0) : 0;
        return acc + ((itemPrice + addonsPrice) * (Number(item.qty) || 1));
      }, 0);

      const total = parseFloat(subtotal.toFixed(2));
      const customerName = table.customer_name || \`Mesa \${table.table_number}\`;

      db.prepare(\`
        INSERT INTO orders (
          id, tenant_slug, order_number, customer_name, customer_phone,
          customer_address, neighborhood, items_json, subtotal, delivery_fee,
          total, payment_method, payment_status, status, pin_code, table_number, order_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      \`).run(
        orderId, slug, nextNum,
        \`\${customerName} [MESA \${table.table_number}]\`,
        '(Salão)',
        \`Salão • Mesa \${table.table_number}\`,
        'Salão',
        JSON.stringify(data.items),
        subtotal,
        0.00,
        total,
        'A_COMBINAR',
        'PENDING',
        'PREPARING',
        pinCode,
        table.table_number,
        'DINE_IN'
      );

      // Atualizar total da mesa
      const newTotal = (Number(table.total_amount) || 0) + total;
      db.prepare('UPDATE dining_tables SET total_amount = ? WHERE id = ?').run(newTotal, tableId);

      const newOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);

      // Notificar Cozinha (KDS) e Painel de Mesas em tempo real
      broadcastEvent('order_created', newOrder, slug);
      broadcastEvent('tables_updated', { action: 'order_added', table_id: tableId, order_id: orderId }, slug);

      // Disparar Webhook para PDVs externos integrados
      triggerStoreWebhook(slug, 'order.created', newOrder).catch(() => {});

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, order: newOrder, message: 'Pedido lançado e enviado para a cozinha!' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/tables/:id/bill (Pedir a conta / Imprimir prévia da comanda)
  const billTableMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/tables\\/([a-zA-Z0-9_-]+)\\/bill$/);
  if (billTableMatch && method === 'POST') {
    try {
      const slug = billTableMatch[1];
      const tableId = billTableMatch[2];

      db.prepare("UPDATE dining_tables SET status = 'BILLING' WHERE id = ? AND tenant_slug = ?").run(tableId, slug);
      broadcastEvent('tables_updated', { action: 'bill_requested', table_id: tableId }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Conta solicitada. Mesa aguardando fechamento!' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/tables/:id/close (Fechar mesa, receber pagamento e liberar)
  const closeTableMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/tables\\/([a-zA-Z0-9_-]+)\\/close$/);
  if (closeTableMatch && method === 'POST') {
    try {
      const slug = closeTableMatch[1];
      const tableId = closeTableMatch[2];
      const data = await parseJsonBody(req);

      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }

      const paymentMethod = data.payment_method || 'DINHEIRO';

      // Marcar todos os pedidos desta mesa como pagos e finalizados
      db.prepare(\`
        UPDATE orders 
        SET payment_status = 'PAID', status = 'DELIVERED', payment_method = ?
        WHERE tenant_slug = ? AND table_number = ? AND payment_status != 'PAID'
      \`).run(paymentMethod, slug, table.table_number);

      // Liberar mesa
      db.prepare(\`
        UPDATE dining_tables 
        SET status = 'AVAILABLE', customer_name = NULL, people_count = 2, waiter_name = NULL, opened_at = NULL, total_amount = 0.00, notes = NULL
        WHERE id = ?
      \`).run(tableId);

      broadcastEvent('order_updated', { table_closed: true, table_number: table.table_number }, slug);
      broadcastEvent('tables_updated', { action: 'table_closed', table_id: tableId, table_number: table.table_number }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: \`Mesa \${table.table_number} recebida e liberada com sucesso!\` }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // DELETE /api/:slug/tables/:id (Excluir mesa)
  const deleteTableMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/tables\\/([a-zA-Z0-9_-]+)$/);
  if (deleteTableMatch && method === 'DELETE') {
    try {
      const slug = deleteTableMatch[1];
      const tableId = deleteTableMatch[2];

      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }
      if (table.status !== 'AVAILABLE') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Não é possível excluir uma mesa ocupada ou em conferência de conta.' }));
        return;
      }

      db.prepare('DELETE FROM dining_tables WHERE id = ?').run(tableId);
      broadcastEvent('tables_updated', { action: 'table_deleted', table_id: tableId }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Mesa excluída com sucesso.' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }
`;

const insertIndex = serverCode.indexOf(switchPinAnchor);
if (insertIndex === -1) {
  console.error('Cannot find switchPinAnchor!');
  process.exit(1);
}

serverCode = serverCode.slice(0, insertIndex + switchPinAnchor.length) + '\n' + tableRoutesCode + serverCode.slice(insertIndex + switchPinAnchor.length);
console.log('2. Injected all dining_tables routes into server/index.js.');

fs.writeFileSync(serverFile, serverCode, 'utf8');
console.log('Server file updated successfully!');
