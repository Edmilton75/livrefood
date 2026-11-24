const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\server\\index.js';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Inserir customerOtpStore logo após activeSessions
const sessionAnchor = 'const activeSessions = new Map();';
const newOtpStore = `const activeSessions = new Map();
const customerOtpStore = new Map(); // phone -> { code, name, expiresAt }`;

if (!src.includes('const customerOtpStore')) {
  src = src.replace(sessionAnchor, newOtpStore);
}

// 2. Inserir rotas de Customer Auth e Customer Orders antes de /api/auth/register-tenant
const routeAnchor = '  // POST /api/auth/register-tenant';

const customerRoutes = `  // =========================================================================
  // AUTENTICAÇÃO DO CLIENTE FINAL VIA TELEFONE / WHATSAPP (CÓDIGO FAKE / OTP)
  // =========================================================================

  // POST /api/customer/send-otp
  if (pathname === '/api/customer/send-otp' && method === 'POST') {
    try {
      const data = await parseJsonBody(req);
      const rawPhone = String(data.phone || '').replace(/\\D/g, '');
      const name = String(data.name || '').trim();

      if (!rawPhone || rawPhone.length < 8) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Número de telefone/WhatsApp inválido.' }));
        return;
      }

      // Código fake fixo '1234' para agilizar testes e homologação
      const fakeCode = '1234';
      customerOtpStore.set(rawPhone, {
        code: fakeCode,
        name: name || 'Cliente',
        expiresAt: Date.now() + 15 * 60 * 1000 // 15 minutos
      });

      console.log(\`📲 [SMS/WhatsApp Fake] Para: \${rawPhone} | Código de Acesso: \${fakeCode}\`);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        message: 'Código de verificação enviado por SMS/WhatsApp!',
        testCode: fakeCode,
        phone: rawPhone
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao gerar código: ' + err.message }));
    }
    return;
  }

  // POST /api/customer/verify-otp
  if (pathname === '/api/customer/verify-otp' && method === 'POST') {
    try {
      const data = await parseJsonBody(req);
      const rawPhone = String(data.phone || '').replace(/\\D/g, '');
      const code = String(data.code || '').trim();
      const name = String(data.name || '').trim();

      if (!rawPhone) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Telefone é obrigatório.' }));
        return;
      }

      const stored = customerOtpStore.get(rawPhone);
      // Aceita tanto o código gravado quanto o curinga '1234' para testes rápidos
      if (code !== '1234' && (!stored || stored.code !== code || Date.now() > stored.expiresAt)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Código inválido ou expirado. Use o código de teste 1234.' }));
        return;
      }

      const clientName = name || (stored && stored.name !== 'Cliente' ? stored.name : 'Cliente');
      const token = 'cust_' + crypto.randomBytes(16).toString('hex');

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        customer: {
          phone: rawPhone,
          name: clientName,
          token
        }
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao verificar código: ' + err.message }));
    }
    return;
  }

  // GET /api/:slug/customer/orders (Listar histórico de pedidos pelo telefone)
  const custOrdersMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/customer\\/orders$/);
  if (custOrdersMatch && method === 'GET') {
    const slug = custOrdersMatch[1];
    const rawPhone = String(urlObj.searchParams.get('phone') || '').replace(/\\D/g, '');

    if (!rawPhone) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Telefone é obrigatório.' }));
      return;
    }

    try {
      const rows = db.prepare(\`
        SELECT * FROM orders 
        WHERE tenant_slug = ? 
          AND (REPLACE(REPLACE(REPLACE(REPLACE(customer_phone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?)
        ORDER BY created_at DESC
        LIMIT 25
      \`).all(slug, \`%\${rawPhone}%\`);

      const parsed = rows.map(r => {
        let items = [];
        try { items = JSON.parse(r.items_json); } catch (e) {}
        return {
          ...r,
          items,
          items_json: undefined
        };
      });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(parsed));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao buscar pedidos: ' + err.message }));
    }
    return;
  }

  // GET /api/:slug/orders/:id/track (Dados de rastreamento estilo iFood com estimativa)
  const trackOrderMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/orders\\/([a-zA-Z0-9_-]+)\\/track$/);
  if (trackOrderMatch && method === 'GET') {
    const slug = trackOrderMatch[1];
    const orderId = trackOrderMatch[2];
    try {
      const order = db.prepare('SELECT * FROM orders WHERE tenant_slug = ? AND id = ?').get(slug, orderId);
      if (!order) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não encontrado.' }));
        return;
      }

      let items = [];
      try { items = JSON.parse(order.items_json); } catch (e) {}

      let driver = null;
      if (order.driver_id) {
        const dRow = db.prepare('SELECT id, name, vehicle, phone, lat, lng FROM drivers WHERE id = ?').get(order.driver_id);
        if (dRow) driver = dRow;
      }

      const store = db.prepare('SELECT name, phone, address FROM tenants WHERE slug = ?').get(slug);

      // Estimativa estilo iFood: 35 a 50 min do created_at
      const createdAt = new Date(order.created_at || Date.now()).getTime();
      const minPrepTime = 30; // minutos
      const maxPrepTime = 45; // minutos
      const estMinDate = new Date(createdAt + minPrepTime * 60000);
      const estMaxDate = new Date(createdAt + maxPrepTime * 60000);

      const fmtTime = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const estimatedWindow = \`\${fmtTime(estMinDate)} - \${fmtTime(estMaxDate)}\`;

      const elapsedMinutes = Math.floor((Date.now() - createdAt) / 60000);
      const remainingMin = Math.max(5, maxPrepTime - elapsedMinutes);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ...order,
        items,
        driver,
        store,
        estimated_delivery_window: estimatedWindow,
        estimated_minutes_remaining: remainingMin,
        elapsed_minutes: elapsedMinutes
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao rastrear pedido: ' + err.message }));
    }
    return;
  }

  // POST /api/auth/register-tenant`;

if (!src.includes('/api/customer/send-otp')) {
  src = src.replace(routeAnchor, customerRoutes);
}

fs.writeFileSync(filePath, src, 'utf8');
console.log('server/index.js patched with Customer Auth & Tracking routes!');
