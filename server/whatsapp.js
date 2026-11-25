const https = require('https');
const http = require('http');

/**
 * MÓDULO DE AUTOMAÇÃO WHATSAPP (Evolution API / Z-API / Simulação Inteligente)
 * Envia atualizações de status em tempo real direto para o WhatsApp do cliente.
 */

// Buffer em memória para histórico de mensagens enviadas (visível no painel da loja)
const whatsappMessageLogs = [];

/**
 * Formata telefone brasileiro para o formato internacional do WhatsApp (DDI + DDD + Número)
 * Ex: "(11) 98765-4321" -> "5511987654321"
 */
function formatWhatsAppNumber(phone) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) {
    return '55' + digits;
  }
  return digits;
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return '*****-' + digits.slice(-4);
}

/**
 * Envia uma mensagem de texto via WhatsApp
 */
async function sendWhatsAppMessage({ phone, message, tenant = null, orderNumber = null, requireDelivery = false }) {
  const isProd = process.env.NODE_ENV === 'production';
  const formattedPhone = formatWhatsAppNumber(phone);
  const maskedPhone = maskPhone(phone);
  const logEntry = {
    id: 'wpp_' + Date.now() + Math.floor(Math.random() * 100),
    tenantSlug: tenant?.slug || 'global',
    storeName: tenant?.name || 'Restaurante',
    recipientPhone: maskedPhone,
    orderNumber,
    message: isProd ? `[Mensagem enviada para ${maskedPhone}]` : message,
    sentAt: new Date().toISOString(),
    status: 'SENT',
    gateway: 'SIMULATED'
  };

  const apiUrl = process.env.WHATSAPP_API_URL || tenant?.whatsapp_api_url;
  const apiKey = process.env.WHATSAPP_API_KEY || tenant?.whatsapp_token;
  const instance = process.env.WHATSAPP_INSTANCE || tenant?.whatsapp_instance || 'delivery';

  // Se houver Evolution API ou Z-API configurada, faz a requisição HTTP real
  if (apiUrl && apiKey && formattedPhone) {
    try {
      logEntry.gateway = 'EVOLUTION_API';
      const endpoint = `${apiUrl.replace(/\/$/, '')}/message/sendText/${instance}`;
      const url = new URL(endpoint);
      const isHttps = url.protocol === 'https:';
      const client = isHttps ? https : http;

      const payload = JSON.stringify({
        number: formattedPhone,
        text: message
      });

      const options = {
        method: 'POST',
        timeout: 5000,
        headers: {
          'Content-Type': 'application/json',
          'apikey': apiKey,
          'Content-Length': Buffer.byteLength(payload)
        }
      };

      await new Promise((resolve, reject) => {
        const req = client.request(url, options, (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(data);
            } else {
              reject(new Error(`Gateway WhatsApp retornou HTTP ${res.statusCode}`));
            }
          });
        });
        req.on('timeout', () => {
          req.destroy(new Error('Timeout na API WhatsApp (5s)'));
        });
        req.on('error', reject);
        req.write(payload);
        req.end();
      });

      console.log(`📱 [WHATSAPP REAL ENVIADO] Para ${maskedPhone} (${logEntry.tenantSlug})`);
    } catch (err) {
      console.warn(`⚠️ Erro ao enviar via gateway real de WhatsApp: ${err.message}`);
      logEntry.status = isProd ? 'FAILED' : 'SIMULATED_FALLBACK';
      logEntry.error = err.message;
      if (isProd && requireDelivery) {
        whatsappMessageLogs.unshift(logEntry);
        if (whatsappMessageLogs.length > 50) whatsappMessageLogs.pop();
        const deliveryErr = new Error('Não foi possível enviar o código via WhatsApp no momento. Tente novamente em instantes.');
        deliveryErr.statusCode = 502;
        throw deliveryErr;
      }
    }
  } else {
    if (isProd && requireDelivery) {
      logEntry.status = 'FAILED_UNCONFIGURED';
      whatsappMessageLogs.unshift(logEntry);
      if (whatsappMessageLogs.length > 50) whatsappMessageLogs.pop();
      const cfgErr = new Error('Gateway WhatsApp não configurado para envio de código em produção.');
      cfgErr.statusCode = 503;
      throw cfgErr;
    }
    // Modo de Simulação (sem expor PII completa em logs)
    if (!isProd) {
      console.log(`📱 [WHATSAPP SIMULADO] Para: ${maskedPhone} (${logEntry.storeName}) | Pedido #${orderNumber || '-'}`);
    }
  }

  // Registrar no histórico de logs (mantém os últimos 50 disparos)
  whatsappMessageLogs.unshift(logEntry);
  if (whatsappMessageLogs.length > 50) whatsappMessageLogs.pop();

  return logEntry;
}

/**
 * Template 1: Pedido Criado (Aguardando PIX)
 */
async function notifyOrderCreated(tenant, order, baseUrl = 'http://localhost:3000') {
  const storeName = tenant?.name || 'Nosso Restaurante';
  const orderNum = order.order_number || order.id.slice(-4);
  const total = order.total?.toFixed(2).replace('.', ',');
  const trackingLink = `${baseUrl}/loja/${order.tenant_slug}`;

  const message = 
`🍕 *${storeName}*

Olá, *${order.customer_name}*!
Recebemos o seu *Pedido #${orderNum}* no valor de *R$ ${total}*.

⚡ *Chave PIX Copia e Cola:*
\`\`\`${order.pix_payload || 'Consulte no app da loja'}\`\`\`

👉 Acompanhe seu pedido pelo link:
${trackingLink}

Assim que o pagamento for aprovado, nossa cozinha iniciará o preparo!`;

  return sendWhatsAppMessage({
    phone: order.customer_phone,
    message,
    tenant,
    orderNumber: orderNum
  });
}

/**
 * Template 2: Pagamento PIX Confirmado
 */
async function notifyPaymentApproved(tenant, order) {
  const storeName = tenant?.name || 'Nosso Restaurante';
  const orderNum = order.order_number || order.id.slice(-4);

  const message = 
`✅ *Pagamento Confirmado!*

Olá, *${order.customer_name}*!
O seu pagamento para o *Pedido #${orderNum}* na *${storeName}* foi aprovado com sucesso.

👨‍🍳 Nossos chefs já colocaram seus itens em preparo na cozinha!`;

  return sendWhatsAppMessage({
    phone: order.customer_phone,
    message,
    tenant,
    orderNumber: orderNum
  });
}

/**
 * Template 3: Pedido Despachado com Motoboy (Crucial: Envia o PIN)
 */
async function notifyOrderDispatched(tenant, order, driver, baseUrl = 'http://localhost:3000') {
  const storeName = tenant?.name || 'Nosso Restaurante';
  const orderNum = order.order_number || order.id.slice(-4);
  const driverName = driver?.name || 'Nosso Entregador';
  const driverVehicle = driver?.vehicle || 'Moto';
  const trackingLink = `${baseUrl}/loja/${order.tenant_slug}`;

  const message = 
`🛵 *Seu pedido saiu para entrega!*

Olá, *${order.customer_name}*!
O *Pedido #${orderNum}* da *${storeName}* acabou de sair.

👤 *Entregador:* ${driverName}
🏍️ *Veículo:* ${driverVehicle}

🔑 *SEU CÓDIGO DE ENTREGA (PIN):*
👉👉 *${order.pin_code}* 👈👈
_(Por segurança, informe este código de 4 números ao motoboy na hora do recebimento)._

📍 Acompanhe o motoboy ao vivo pelo link:
${trackingLink}`;

  return sendWhatsAppMessage({
    phone: order.customer_phone,
    message,
    tenant,
    orderNumber: orderNum
  });
}

/**
 * Template 4: Pedido Entregue com Sucesso
 */
async function notifyOrderDelivered(tenant, order) {
  const storeName = tenant?.name || 'Nosso Restaurante';
  const orderNum = order.order_number || order.id.slice(-4);

  const message = 
`🎉 *Pedido Entregue!*

Olá, *${order.customer_name}*!
O seu *Pedido #${orderNum}* foi entregue com sucesso e o código PIN foi confirmado.

😋 Bom apetite! Agradecemos pela sua preferência na *${storeName}*. Volte sempre!`;

  return sendWhatsAppMessage({
    phone: order.customer_phone,
    message,
    tenant,
    orderNumber: orderNum
  });
}

module.exports = {
  sendWhatsAppMessage,
  notifyOrderCreated,
  notifyPaymentApproved,
  notifyOrderDispatched,
  notifyOrderDelivered,
  getLogs: () => whatsappMessageLogs
};
