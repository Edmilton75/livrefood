const fs = require('fs');
const path = require('path');

const serverFile = path.resolve(__dirname, '../server/index.js');
let serverCode = fs.readFileSync(serverFile, 'utf8');

console.log('Original server size:', serverCode.length);

// 1. Injetar criação das tabelas cash_shifts e cash_movements
const schemaAnchor = "  CREATE TABLE IF NOT EXISTS dining_tables (\n    id TEXT PRIMARY KEY,\n    tenant_slug TEXT NOT NULL,\n    table_number INTEGER NOT NULL,\n    name TEXT,\n    capacity INTEGER DEFAULT 4,\n    status TEXT NOT NULL DEFAULT 'AVAILABLE',\n    customer_name TEXT,\n    people_count INTEGER DEFAULT 2,\n    waiter_name TEXT,\n    opened_at TEXT,\n    total_amount REAL DEFAULT 0.00,\n    notes TEXT,\n    created_at TEXT DEFAULT CURRENT_TIMESTAMP\n  );\n`);";

const newCashSchema = `  CREATE TABLE IF NOT EXISTS dining_tables (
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

  CREATE TABLE IF NOT EXISTS cash_shifts (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    shift_number INTEGER NOT NULL,
    opened_by TEXT NOT NULL,
    closed_by TEXT,
    opened_at TEXT DEFAULT CURRENT_TIMESTAMP,
    closed_at TEXT,
    initial_balance REAL NOT NULL DEFAULT 0.00,
    expected_cash REAL DEFAULT 0.00,
    final_cash_counted REAL DEFAULT 0.00,
    final_credit_counted REAL DEFAULT 0.00,
    final_debit_counted REAL DEFAULT 0.00,
    final_pix_counted REAL DEFAULT 0.00,
    difference_cash REAL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'OPEN',
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS cash_movements (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    shift_id TEXT NOT NULL,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    reason TEXT NOT NULL,
    operator_name TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(shift_id) REFERENCES cash_shifts(id)
  );
\`);`;

if (!serverCode.includes(schemaAnchor)) {
  console.error('Cannot find schemaAnchor in server/index.js!');
  process.exit(1);
}

serverCode = serverCode.replace(schemaAnchor, newCashSchema);
console.log('1. Injected cash_shifts and cash_movements schema.');

// 2. Injetar endpoints do Caixa
const routesAnchor = `      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Mesa excluída com sucesso.' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }`;

const cashRoutesCode = `

  // =========================================================================
  // MÓDULO: FECHAMENTO DE TURNO / SANGRIA, SUPRIMENTO E CAIXA PDV
  // =========================================================================

  // GET /api/:slug/cash-shift/current (Consultar turno de caixa ativo)
  const currentCashShiftMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/cash-shift\\/current$/);
  if (currentCashShiftMatch && method === 'GET') {
    const slug = currentCashShiftMatch[1];
    const shift = db.prepare('SELECT * FROM cash_shifts WHERE tenant_slug = ? AND status = \\'OPEN\\' ORDER BY opened_at DESC LIMIT 1').get(slug);

    if (!shift) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ shift: null, isOpen: false, message: 'Nenhum turno de caixa aberto.' }));
      return;
    }

    // Movimentações do turno
    const movements = db.prepare('SELECT * FROM cash_movements WHERE shift_id = ? ORDER BY created_at ASC').all(shift.id);

    const totalSupplements = movements.filter(m => m.type === 'SUPPLEMENT').reduce((sum, m) => sum + Number(m.amount), 0);
    const totalBleeds = movements.filter(m => m.type === 'BLEED').reduce((sum, m) => sum + Number(m.amount), 0);

    // Vendas pagas desde a abertura deste turno
    const orders = db.prepare(\`
      SELECT id, order_number, total, payment_method, payment_status, created_at 
      FROM orders 
      WHERE tenant_slug = ? AND payment_status = 'PAID' AND created_at >= ?
      ORDER BY created_at ASC
    \`).all(slug, shift.opened_at);

    const cashSales = orders.filter(o => o.payment_method === 'DINHEIRO').reduce((sum, o) => sum + Number(o.total), 0);
    const creditSales = orders.filter(o => o.payment_method === 'CARTAO_CREDITO').reduce((sum, o) => sum + Number(o.total), 0);
    const debitSales = orders.filter(o => o.payment_method === 'CARTAO_DEBITO').reduce((sum, o) => sum + Number(o.total), 0);
    const pixSales = orders.filter(o => o.payment_method === 'PIX' || o.payment_method === 'PIX_ONLINE').reduce((sum, o) => sum + Number(o.total), 0);
    const otherSales = orders.filter(o => !['DINHEIRO', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'PIX', 'PIX_ONLINE'].includes(o.payment_method)).reduce((sum, o) => sum + Number(o.total), 0);
    const totalSales = cashSales + creditSales + debitSales + pixSales + otherSales;

    // Dinheiro que DEVE estar fisicamente na gaveta
    const expectedCashInDrawer = Number(shift.initial_balance) + totalSupplements - totalBleeds + cashSales;

    const summary = {
      initial_balance: Number(shift.initial_balance),
      total_supplements: totalSupplements,
      total_bleeds: totalBleeds,
      cash_sales: cashSales,
      credit_sales: creditSales,
      debit_sales: debitSales,
      pix_sales: pixSales,
      other_sales: otherSales,
      total_sales: totalSales,
      orders_count: orders.length,
      expected_cash: expectedCashInDrawer
    };

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ shift, isOpen: true, movements, orders, summary }));
    return;
  }

  // POST /api/:slug/cash-shift/open (Abrir novo turno de caixa com fundo de troco)
  const openCashShiftMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/cash-shift\\/open$/);
  if (openCashShiftMatch && method === 'POST') {
    try {
      const slug = openCashShiftMatch[1];
      const data = await parseJsonBody(req);

      const activeShift = db.prepare('SELECT id, shift_number FROM cash_shifts WHERE tenant_slug = ? AND status = \\'OPEN\\'').get(slug);
      if (activeShift) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: \`Já existe o Turno #\${activeShift.shift_number} aberto. Feche-o antes de abrir um novo.\` }));
        return;
      }

      const lastShift = db.prepare('SELECT MAX(shift_number) as max_num FROM cash_shifts WHERE tenant_slug = ?').get(slug);
      const nextShiftNum = (lastShift && lastShift.max_num) ? lastShift.max_num + 1 : 1;

      const shiftId = 'shift_' + Date.now();
      const initialBalance = parseFloat(data.initial_balance) || 0.00;
      const openedBy = data.opened_by ? data.opened_by.trim() : 'Operador';
      const notes = data.notes ? data.notes.trim() : '';
      const openedAt = new Date().toISOString();

      db.prepare(\`
        INSERT INTO cash_shifts (id, tenant_slug, shift_number, opened_by, initial_balance, status, opened_at, notes)
        VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?)
      \`).run(shiftId, slug, nextShiftNum, openedBy, initialBalance, openedAt, notes);

      broadcastEvent('cash_shift_updated', { action: 'shift_opened', shift_number: nextShiftNum }, slug);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: \`Turno #\${nextShiftNum} aberto com sucesso! Fundo inicial: R$ \${initialBalance.toFixed(2)}\` }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/cash-shift/movement (Registrar Sangria ou Suprimento)
  const movementCashShiftMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/cash-shift\\/movement$/);
  if (movementCashShiftMatch && method === 'POST') {
    try {
      const slug = movementCashShiftMatch[1];
      const data = await parseJsonBody(req);

      const activeShift = db.prepare('SELECT * FROM cash_shifts WHERE tenant_slug = ? AND status = \\'OPEN\\'').get(slug);
      if (!activeShift) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nenhum turno de caixa aberto para registrar movimentação.' }));
        return;
      }

      const type = (data.type || '').toUpperCase(); // 'SUPPLEMENT' ou 'BLEED'
      if (!['SUPPLEMENT', 'BLEED'].includes(type)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Tipo de movimentação inválido. Use SUPPLEMENT (Suprimento) ou BLEED (Sangria).' }));
        return;
      }

      const amount = parseFloat(data.amount);
      if (!amount || amount <= 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe um valor maior que zero.' }));
        return;
      }

      const reason = data.reason ? data.reason.trim() : (type === 'BLEED' ? 'Sangria de Caixa' : 'Suprimento de Troco');
      const operatorName = data.operator_name ? data.operator_name.trim() : 'Operador';
      const movementId = 'mov_' + Date.now();

      db.prepare(\`
        INSERT INTO cash_movements (id, tenant_slug, shift_id, type, amount, reason, operator_name)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      \`).run(movementId, slug, activeShift.id, type, amount, reason, operatorName);

      broadcastEvent('cash_shift_updated', { action: 'movement_added', type, amount }, slug);

      const typeLabel = type === 'BLEED' ? 'Sangria realizada' : 'Suprimento adicionado';
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: \`\${typeLabel} com sucesso! Valor: R$ \${amount.toFixed(2)}\` }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/cash-shift/close (Fechamento de Caixa com conferência cega/informada)
  const closeCashShiftMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/cash-shift\\/close$/);
  if (closeCashShiftMatch && method === 'POST') {
    try {
      const slug = closeCashShiftMatch[1];
      const data = await parseJsonBody(req);

      const activeShift = db.prepare('SELECT * FROM cash_shifts WHERE tenant_slug = ? AND status = \\'OPEN\\'').get(slug);
      if (!activeShift) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nenhum turno de caixa aberto para fechar.' }));
        return;
      }

      // Calcular valores esperados no momento do fechamento
      const movements = db.prepare('SELECT * FROM cash_movements WHERE shift_id = ?').all(activeShift.id);
      const totalSupplements = movements.filter(m => m.type === 'SUPPLEMENT').reduce((sum, m) => sum + Number(m.amount), 0);
      const totalBleeds = movements.filter(m => m.type === 'BLEED').reduce((sum, m) => sum + Number(m.amount), 0);

      const orders = db.prepare(\`
        SELECT total, payment_method 
        FROM orders 
        WHERE tenant_slug = ? AND payment_status = 'PAID' AND created_at >= ?
      \`).all(slug, activeShift.opened_at);

      const cashSales = orders.filter(o => o.payment_method === 'DINHEIRO').reduce((sum, o) => sum + Number(o.total), 0);
      const expectedCashInDrawer = Number(activeShift.initial_balance) + totalSupplements - totalBleeds + cashSales;

      // Valores contados informados pelo operador
      const finalCashCounted = parseFloat(data.final_cash_counted) || 0.00;
      const finalCreditCounted = parseFloat(data.final_credit_counted) || 0.00;
      const finalDebitCounted = parseFloat(data.final_debit_counted) || 0.00;
      const finalPixCounted = parseFloat(data.final_pix_counted) || 0.00;

      // Diferença em dinheiro (sobra positiva, falta negativa)
      const differenceCash = parseFloat((finalCashCounted - expectedCashInDrawer).toFixed(2));
      const closedAt = new Date().toISOString();
      const closedBy = data.closed_by ? data.closed_by.trim() : 'Operador';
      const notes = data.notes ? data.notes.trim() : '';

      db.prepare(\`
        UPDATE cash_shifts 
        SET status = 'CLOSED', closed_at = ?, closed_by = ?, expected_cash = ?,
            final_cash_counted = ?, final_credit_counted = ?, final_debit_counted = ?,
            final_pix_counted = ?, difference_cash = ?, notes = ?
        WHERE id = ?
      \`).run(closedAt, closedBy, expectedCashInDrawer, finalCashCounted, finalCreditCounted, finalDebitCounted, finalPixCounted, differenceCash, notes, activeShift.id);

      broadcastEvent('cash_shift_updated', { action: 'shift_closed', shift_number: activeShift.shift_number, difference_cash: differenceCash }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        message: \`Turno #\${activeShift.shift_number} fechado com sucesso!\`,
        shift_number: activeShift.shift_number,
        expected_cash: expectedCashInDrawer,
        final_cash_counted: finalCashCounted,
        difference_cash: differenceCash
      }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // GET /api/:slug/cash-shift/history (Histórico de turnos fechados)
  const historyCashShiftMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/cash-shift\\/history$/);
  if (historyCashShiftMatch && method === 'GET') {
    const slug = historyCashShiftMatch[1];
    const history = db.prepare(\`
      SELECT * FROM cash_shifts 
      WHERE tenant_slug = ? AND status = 'CLOSED' 
      ORDER BY closed_at DESC 
      LIMIT 30
    \`).all(slug);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(history));
    return;
  }
`;

const insertIndex = serverCode.indexOf(routesAnchor);
if (insertIndex === -1) {
  console.error('Cannot find routesAnchor!');
  process.exit(1);
}

serverCode = serverCode.slice(0, insertIndex + routesAnchor.length) + cashRoutesCode + serverCode.slice(insertIndex + routesAnchor.length);
console.log('2. Injected all cash shift routes.');

fs.writeFileSync(serverFile, serverCode, 'utf8');
console.log('Server file updated with Cash Shift management successfully!');
