const fs = require('fs');
const path = require('path');

const serverFile = path.join(__dirname, '..', 'server', 'index.js');
let content = fs.readFileSync(serverFile, 'utf8');

// 1. Add schema migrations for API keys & Webhooks
const targetMigration = 'try { db.exec(\'ALTER TABLE orders ADD COLUMN notes TEXT;\'); } catch (e) {}';
const newMigration = `try { db.exec('ALTER TABLE orders ADD COLUMN notes TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN api_key TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN webhook_url TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN webhook_events TEXT DEFAULT "order.created,order.status_updated";'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN webhook_secret TEXT;'); } catch (e) {}
try { db.exec("UPDATE tenants SET api_key = 'sk_live_' || hex(randomblob(16)) WHERE api_key IS NULL;"); } catch (e) {}
try { db.exec("UPDATE tenants SET webhook_secret = 'whsec_' || hex(randomblob(12)) WHERE webhook_secret IS NULL;"); } catch (e) {}

db.exec(\`
  CREATE TABLE IF NOT EXISTS webhook_logs (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    event TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    target_url TEXT NOT NULL,
    response_status INTEGER,
    response_body TEXT,
    error_message TEXT,
    sent_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
\`);`;

if (!content.includes('CREATE TABLE IF NOT EXISTS webhook_logs')) {
  content = content.replace(targetMigration, newMigration);
  console.log('Added schema migration for API keys and Webhook logs.');
}

// 2. Add dispatchWebhook function
const targetHelper = `function broadcastEvent(type, data, targetSlug = null) {`;
const webhookHelperCode = `// Função de Disparo de Webhook para PDVs e Softwares Externos
async function dispatchWebhook(tenantSlug, event, payload) {
  try {
    const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(tenantSlug);
    if (!tenant || !tenant.webhook_url) return;

    const allowedEvents = (tenant.webhook_events || '').split(',').map(e => e.trim());
    if (allowedEvents.length > 0 && !allowedEvents.includes(event) && !allowedEvents.includes('*')) {
      return;
    }

    const logId = 'whl_' + Date.now() + Math.random().toString(36).substring(2, 7);
    const bodyString = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      tenant: { slug: tenant.slug, name: tenant.name },
      data: payload
    });

    let respStatus = null;
    let respBody = null;
    let errorMsg = null;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);

      const res = await fetch(tenant.webhook_url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Delivery-Event': event,
          'X-Delivery-Tenant': tenantSlug,
          'X-Delivery-Signature': tenant.webhook_secret || 'live'
        },
        body: bodyString,
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      respStatus = res.status;
      respBody = (await res.text()).slice(0, 500);
    } catch (e) {
      errorMsg = e.message;
    }

    db.prepare(\`
      INSERT INTO webhook_logs (id, tenant_slug, event, payload_json, target_url, response_status, response_body, error_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    \`).run(logId, tenantSlug, event, bodyString, tenant.webhook_url, respStatus, respBody, errorMsg);

  } catch (err) {
    console.error('Erro ao despachar webhook:', err);
  }
}

function broadcastEvent(type, data, targetSlug = null) {`;

if (!content.includes('async function dispatchWebhook')) {
  content = content.replace(targetHelper, webhookHelperCode);
  console.log('Added dispatchWebhook helper function.');
}

// 3. Add Open API & Integrations endpoints
const targetRouteMarker = '  // POST /api/:slug/pos/order (Lançador de Pedidos PDV Frente de Caixa / Balcão e Telefone)';
const newEndpointsCode = `  // =========================================================================
  // HUB DE INTEGRAÇÕES PDV & OPEN API V1
  // =========================================================================

  // GET /api/:slug/integrations (Configurações de API & Webhook da Loja)
  const getIntegMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/integrations$/);
  if (getIntegMatch && method === 'GET') {
    const slug = getIntegMatch[1];
    const tenant = db.prepare('SELECT api_key, webhook_url, webhook_events, webhook_secret FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada' }));
      return;
    }

    const logs = db.prepare('SELECT * FROM webhook_logs WHERE tenant_slug = ? ORDER BY sent_at DESC LIMIT 15').all(slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      api_key: tenant.api_key,
      webhook_url: tenant.webhook_url,
      webhook_events: tenant.webhook_events || 'order.created,order.status_updated',
      webhook_secret: tenant.webhook_secret,
      logs: logs.map(l => ({ ...l, payload: JSON.parse(l.payload_json || '{}') }))
    }));
    return;
  }

  // PATCH /api/:slug/integrations/webhook (Salvar URL do Webhook)
  const patchIntegMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/integrations\\/webhook$/);
  if (patchIntegMatch && method === 'PATCH') {
    try {
      const slug = patchIntegMatch[1];
      const data = await parseJsonBody(req);
      db.prepare('UPDATE tenants SET webhook_url = ?, webhook_events = ? WHERE slug = ?')
        .run(data.webhook_url || null, data.webhook_events || 'order.created,order.status_updated', slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Configurações de Webhook salvas!' }));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/integrations/api-key/regenerate (Regerar chave de API da loja)
  const regenKeyMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/integrations\\/api-key\\/regenerate$/);
  if (regenKeyMatch && method === 'POST') {
    const slug = regenKeyMatch[1];
    const crypto = require('crypto');
    const newKey = 'sk_live_' + crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE tenants SET api_key = ? WHERE slug = ?').run(newKey, slug);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, api_key: newKey }));
    return;
  }

  // POST /api/:slug/integrations/webhook/test (Disparar Teste de Webhook)
  const testWhMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/integrations\\/webhook\\/test$/);
  if (testWhMatch && method === 'POST') {
    const slug = testWhMatch[1];
    const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
    if (!tenant || !tenant.webhook_url) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Configure uma URL de Webhook válida antes de testar.' }));
      return;
    }

    const mockOrder = {
      id: 'ord_test_' + Date.now(),
      order_number: 9999,
      customer_name: 'Cliente Teste Integração PDV',
      customer_phone: '(11) 99999-0000',
      customer_address: 'Av. Paulista, 1000 - Bela Vista',
      neighborhood: 'Bela Vista',
      total: 89.90,
      payment_method: 'PIX',
      status: 'CONFIRMED',
      items: [
        { id: 'p_1', name: 'Pizza Calabresa Especial (Teste)', price: 49.90, qty: 1 },
        { id: 'p_2', name: 'Refrigerante 2L', price: 14.00, qty: 1 }
      ]
    };

    await dispatchWebhook(slug, 'order.created', mockOrder);
    const lastLog = db.prepare('SELECT * FROM webhook_logs WHERE tenant_slug = ? ORDER BY sent_at DESC LIMIT 1').get(slug);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      success: lastLog ? (lastLog.response_status >= 200 && lastLog.response_status < 300) : false,
      log: lastLog
    }));
    return;
  }

  // ─── ENDPOINTS DA OPEN API V1 (AUTENTICADOS COM BEARER / X-API-KEY) ───
  if (pathname.startsWith('/api/v1/store/')) {
    const authHeader = req.headers['authorization'] || '';
    const apiKey = authHeader.replace(/^Bearer\\s+/i, '').trim() || req.headers['x-api-key'];

    if (!apiKey) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Não autorizado. Envie a chave de API via Authorization: Bearer <api_key> ou cabeçalho x-api-key.' }));
      return;
    }

    const tenant = db.prepare('SELECT * FROM tenants WHERE api_key = ?').get(apiKey);
    if (!tenant) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Chave de API inválida.' }));
      return;
    }

    // GET /api/v1/store/info
    if (pathname === '/api/v1/store/info' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: tenant.id,
        slug: tenant.slug,
        name: tenant.name,
        phone: tenant.phone,
        is_open: tenant.is_open === 1,
        address: tenant.address,
        segment: tenant.segment
      }));
      return;
    }

    // GET /api/v1/store/orders (Listagem de pedidos para o PDV)
    if (pathname === '/api/v1/store/orders' && method === 'GET') {
      const statusFilter = parsedUrl.searchParams.get('status');
      const limit = Math.min(parseInt(parsedUrl.searchParams.get('limit') || '50'), 100);

      let query = 'SELECT * FROM orders WHERE tenant_slug = ?';
      const params = [tenant.slug];

      if (statusFilter) {
        query += ' AND status = ?';
        params.push(statusFilter.toUpperCase());
      }

      query += ' ORDER BY created_at DESC LIMIT ?';
      params.push(limit);

      const rows = db.prepare(query).all(...params);
      const orders = rows.map(r => ({
        ...r,
        items: JSON.parse(r.items_json || '[]')
      }));

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, count: orders.length, orders }));
      return;
    }

    // GET /api/v1/store/orders/:id
    const singleOrderMatch = pathname.match(/^\\/api\\/v1\\/store\\/orders\\/([^/]+)$/);
    if (singleOrderMatch && method === 'GET') {
      const orderId = singleOrderMatch[1];
      const ord = db.prepare('SELECT * FROM orders WHERE (id = ? OR order_number = ?) AND tenant_slug = ?').get(orderId, orderId, tenant.slug);
      if (!ord) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não encontrado.' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, order: { ...ord, items: JSON.parse(ord.items_json || '[]') } }));
      return;
    }

    // PATCH /api/v1/store/orders/:id/status (Atualizar status via PDV externo)
    if (singleOrderMatch && (method === 'PATCH' || method === 'POST')) {
      const orderId = singleOrderMatch[1];
      const data = await parseJsonBody(req);
      const newStatus = (data.status || '').toUpperCase();

      const validStatuses = ['CONFIRMED', 'PREPARING', 'READY', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];
      if (!validStatuses.includes(newStatus)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: \`Status inválido. Use um de: \${validStatuses.join(', ')}\` }));
        return;
      }

      db.prepare('UPDATE orders SET status = ? WHERE (id = ? OR order_number = ?) AND tenant_slug = ?')
        .run(newStatus, orderId, orderId, tenant.slug);

      const updated = db.prepare('SELECT * FROM orders WHERE (id = ? OR order_number = ?) AND tenant_slug = ?').get(orderId, orderId, tenant.slug);
      broadcastEvent('ORDER_STATUS_CHANGED', { orderId: updated.id, status: newStatus }, tenant.slug);
      dispatchWebhook(tenant.slug, 'order.status_updated', { orderId: updated.id, order_number: updated.order_number, status: newStatus });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, order: { ...updated, items: JSON.parse(updated.items_json || '[]') } }));
      return;
    }

    // GET /api/v1/store/menu (Cardápio da loja para o PDV sincronizar)
    if (pathname === '/api/v1/store/menu' && method === 'GET') {
      const products = db.prepare('SELECT * FROM products WHERE tenant_slug = ? ORDER BY category, name').all(tenant.slug);
      const parsedProds = products.map(p => ({
        ...p,
        options: p.options_json ? JSON.parse(p.options_json) : []
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, count: parsedProds.length, menu: parsedProds }));
      return;
    }

    // PATCH /api/v1/store/menu/:id/toggle-pause (Pausar item pelo PDV)
    const prodPauseMatch = pathname.match(/^\\/api\\/v1\\/store\\/menu\\/([^/]+)\\/toggle-pause$/);
    if (prodPauseMatch && (method === 'PATCH' || method === 'POST')) {
      const prodId = prodPauseMatch[1];
      const data = await parseJsonBody(req);
      const isPaused = data.is_paused !== undefined ? (data.is_paused ? 1 : 0) : 1;

      db.prepare('UPDATE products SET is_paused = ? WHERE id = ? AND tenant_slug = ?').run(isPaused, prodId, tenant.slug);
      broadcastEvent('PRODUCT_PAUSED_CHANGED', { id: prodId, is_paused: isPaused }, tenant.slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, id: prodId, is_paused: isPaused }));
      return;
    }
  }

  // POST /api/:slug/pos/order (Lançador de Pedidos PDV Frente de Caixa / Balcão e Telefone)`;

if (!content.includes('HUB DE INTEGRAÇÕES PDV & OPEN API V1')) {
  content = content.replace(targetRouteMarker, newEndpointsCode);
  console.log('Inserted Open API V1 and Store Integrations routes.');
}

// 4. Hook dispatchWebhook into order creation
const targetOrderCreate = `broadcastEvent('NEW_ORDER', createdOrder, slug);`;
const newOrderCreate = `broadcastEvent('NEW_ORDER', createdOrder, slug);
      dispatchWebhook(slug, 'order.created', createdOrder);`;

if (!content.includes("dispatchWebhook(slug, 'order.created', createdOrder);")) {
  content = content.replaceAll(targetOrderCreate, newOrderCreate);
  console.log('Hooked dispatchWebhook into order creations.');
}

fs.writeFileSync(serverFile, content, 'utf8');
console.log('Successfully updated server/index.js with POS Integrations Hub & Open API!');
