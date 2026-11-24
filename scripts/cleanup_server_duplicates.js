const fs = require('fs');
const path = require('path');

const serverFile = path.join(__dirname, '..', 'server', 'index.js');
let content = fs.readFileSync(serverFile, 'utf8');

const targetBlock = `  // POST /api/:slug/pos/order (Lançador de Pedidos PDV Frente de Caixa / Balcão e Telefone)
  const posOrderMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/pos\\/order$/);
  if (posOrderMatch && method === 'POST') {
    try {
      const slug = posOrderMatch[1];
      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Loja não encontrada' }));
        return;
      }

      const data = await parseJsonBody(req);
      if (!data.items || !Array.isArray(data.items) || data.items.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Adicione pelo menos 1 item ao pedido no PDV.' }));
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

      const deliveryMode = data.delivery_mode || 'DELIVERY'; // 'DELIVERY', 'PICKUP', 'DINE_IN'
      let deliveryFee = deliveryMode === 'DELIVERY' ? (parseFloat(data.delivery_fee) || 0) : 0.00;
      let discount = parseFloat(data.discount) || 0.00;
      const total = Math.max(0, parseFloat((subtotal - discount + deliveryFee).toFixed(2)));

      // Coordenadas
      const baseLat = tenant.lat || -23.55052;
      const baseLng = tenant.lng || -46.633308;
      const orderLat = deliveryMode === 'DELIVERY' ? (baseLat + (Math.random() - 0.5) * 0.02) : baseLat;
      const orderLng = deliveryMode === 'DELIVERY' ? (baseLng + (Math.random() - 0.5) * 0.02) : baseLng;

      const paymentMethod = data.payment_method || 'DINHEIRO';
      const paymentStatus = data.payment_status || (data.is_paid ? 'PAID' : 'PENDING_ON_DELIVERY');
      const initialStatus = data.initial_status || 'PREPARING'; // No PDV, já nasce em preparo ou confirmado
      const orderSource = data.order_source || (deliveryMode === 'DINE_IN' ? 'POS_TABLE' : (deliveryMode === 'PICKUP' ? 'POS_COUNTER' : 'POS_PHONE'));
      const customerName = data.customer_name ? data.customer_name.trim() : (deliveryMode === 'DINE_IN' ? \`Mesa \${data.table_number || 'Balcão'}\` : 'Cliente Balcão');
      const customerPhone = data.customer_phone ? data.customer_phone.trim() : 'Balcão';
      const customerAddress = deliveryMode === 'DELIVERY' ? (data.customer_address || 'Endereço não informado') : (deliveryMode === 'DINE_IN' ? \`Consumo Local - Mesa \${data.table_number || 'Salão'}\` : 'Retirada no Balcão da Loja');
      const neighborhood = deliveryMode === 'DELIVERY' ? (data.neighborhood || 'Centro') : 'Balcão';

      db.prepare(\`
        INSERT INTO orders (
          id, tenant_slug, order_number, customer_name, customer_phone, customer_address, 
          neighborhood, items_json, subtotal, delivery_fee, total, 
          payment_method, payment_status, status, pin_code, lat, lng,
          delivery_mode, discount, coupon_code, order_source, table_number, change_for, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      \`).run(
        orderId,
        slug,
        nextNum,
        customerName,
        customerPhone,
        customerAddress,
        neighborhood,
        JSON.stringify(data.items),
        subtotal,
        deliveryFee,
        total,
        paymentMethod,
        paymentStatus,
        initialStatus,
        pinCode,
        orderLat,
        orderLng,
        deliveryMode,
        discount,
        data.coupon_code || null,
        orderSource,
        data.table_number || null,
        data.change_for ? parseFloat(data.change_for) : null,
        data.notes || null
      );

      const createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      createdOrder.items = data.items;

      // Notificar KDS em tempo real
      broadcastEvent('NEW_ORDER', createdOrder, slug);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, order: createdOrder }));
    } catch (err) {
      console.error('Erro no PDV:', err);
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }`;

// Remove all occurrences
content = content.replaceAll(targetBlock, '');

// Now insert exactly once right before "// WEBHOOK OFICIAL DO ASAAS"
const asaasMarker = '  // WEBHOOK OFICIAL DO ASAAS';
if (content.includes(asaasMarker)) {
  content = content.replace(asaasMarker, targetBlock + '\n\n' + asaasMarker);
  console.log('Inserted pos/order endpoint exactly once before asaasMarker.');
} else {
  console.error('Could not find asaasMarker!');
}

fs.writeFileSync(serverFile, content, 'utf8');
console.log('Successfully cleaned up server/index.js duplicates!');
