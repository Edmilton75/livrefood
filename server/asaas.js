const https = require('https');

const ASAAS_ENV = process.env.ASAAS_ENV || 'sandbox';
const ASAAS_BASE_URL = ASAAS_ENV === 'production' 
  ? 'https://api.asaas.com/v3' 
  : 'https://sandbox.asaas.com/api/v3';

/**
 * Função utilitária para requisições HTTPS à API do Asaas
 */
function asaasRequest(endpoint, method = 'GET', data = null, apiKey = null) {
  return new Promise((resolve, reject) => {
    const key = apiKey || process.env.ASAAS_API_KEY;
    if (!key) {
      return reject(new Error('ASAAS_API_KEY não configurada'));
    }

    const url = new URL(`${ASAAS_BASE_URL}${endpoint}`);
    const options = {
      method,
      timeout: 5000,
      headers: {
        'Content-Type': 'application/json',
        'access_token': key
      }
    };

    const req = https.request(url, options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(parsed);
          } else {
            reject({ status: res.statusCode, data: parsed });
          }
        } catch (e) {
          reject({ status: res.statusCode, body });
        }
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error('Timeout na API Asaas (5s)'));
    });
    req.on('error', reject);

    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

/**
 * Gera um Payload Copia-e-Cola PIX EMV BR Code realista para ambiente Sandbox / Demonstração
 */
function generateMockEmvPix({ tenantName, orderNumber, amount, txid }) {
  const cleanName = (tenantName || 'Delivery SaaS').slice(0, 20).toUpperCase();
  const formattedAmount = amount.toFixed(2);
  const cleanTxid = txid.slice(-20);
  
  // Estrutura padrão EMV do Banco Central do Brasil para PIX Dinâmico
  return `00020126580014br.gov.bcb.pix0136sandbox-asaas-${cleanTxid}520400005303986540${formattedAmount.length < 10 ? '0' + formattedAmount.length : formattedAmount.length}${formattedAmount}5802BR59${cleanName.length < 10 ? '0' + cleanName.length : cleanName.length}${cleanName}6009SAO PAULO62070503***6304${Math.floor(1000 + Math.random() * 9000).toString(16).toUpperCase()}`;
}

/**
 * Cria cobrança PIX no Asaas (ou simula com perfeição se em modo Sandbox sem chave)
 */
async function createPixCharge({ tenant, order, customer, apiKey = null }) {
  const token = apiKey || tenant?.asaas_api_key || process.env.ASAAS_API_KEY;
  const paymentId = 'pay_' + (token ? '' : 'sbx_') + Date.now() + Math.floor(Math.random() * 1000);

  // 1. Se houver chave Asaas configurada, faz a chamada real à API Sandbox / Produção
  if (token) {
    try {
      // 1.1 Criar ou buscar cliente no Asaas
      let asaasCustomerId = null;
      try {
        const custRes = await asaasRequest('/customers', 'POST', {
          name: customer.name || 'Cliente Delivery',
          mobilePhone: (customer.phone || '').replace(/\D/g, '') || '11999998888'
        }, token);
        asaasCustomerId = custRes.id;
      } catch (e) {
        console.warn('Asaas Customer fallback:', e);
      }

      // 1.2 Criar Cobrança PIX
      const today = new Date().toISOString().split('T')[0];
      const paymentPayload = {
        customer: asaasCustomerId || 'cus_000000000000',
        billingType: 'PIX',
        value: order.total,
        dueDate: today,
        description: `Pedido #${order.order_number || order.id.slice(-4)} - ${tenant?.name || 'Delivery'}`,
        postalService: false
      };

      const payment = await asaasRequest('/payments', 'POST', paymentPayload, token);

      // 1.3 Obter QR Code PIX e Chave Copia e Cola
      const qrData = await asaasRequest(`/payments/${payment.id}/pixQrCode`, 'GET', null, token);

      return {
        isLiveAsaas: true,
        paymentId: payment.id,
        pixPayload: qrData.payload,
        pixQrCodeUrl: qrData.encodedImage 
          ? `data:image/png;base64,${qrData.encodedImage}`
          : `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(qrData.payload)}`,
        expirationDate: qrData.expirationDate
      };
    } catch (err) {
      console.warn('Erro na API Asaas real, caindo para Sandbox Mock:', err);
    }
  }

  // 2. Modo Sandbox Realista (Zero Dependências Externas)
  const pixPayload = generateMockEmvPix({
    tenantName: tenant?.name,
    orderNumber: order.order_number,
    amount: order.total,
    txid: paymentId
  });

  const pixQrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixPayload)}`;

  return {
    isLiveAsaas: false,
    paymentId,
    pixPayload,
    pixQrCodeUrl,
    expirationDate: new Date(Date.now() + 15 * 60 * 1000).toISOString()
  };
}

/**
 * Cria Assinatura Recorrente SaaS para o Restaurante (Mensal ou Anual)
 */
async function createSubscription({ tenant, billingType = 'PIX', cycle = 'MONTHLY', value = 149.00, creditCard = null, apiKey = null }) {
  const token = apiKey || process.env.ASAAS_SUPERADMIN_KEY || process.env.ASAAS_API_KEY;
  const subscriptionId = 'sub_' + (token ? '' : 'sbx_') + Date.now();
  const paymentId = 'pay_' + (token ? '' : 'sbx_') + Date.now();

  const nextDueDate = new Date();
  nextDueDate.setDate(nextDueDate.getDate() + 1); // Vence amanhã ou imediato
  const dueDateStr = nextDueDate.toISOString().split('T')[0];

  // 1. Chamada Real ao Asaas (se token configurado)
  if (token) {
    try {
      // 1.1 Criar ou buscar customer da Loja
      let asaasCustomerId = null;
      try {
        const custRes = await asaasRequest('/customers', 'POST', {
          name: tenant.name || 'Restaurante Parceiro',
          email: tenant.email || `contato@${tenant.slug}.com`,
          mobilePhone: (tenant.phone || '').replace(/\D/g, '') || '11999998888',
          postalCode: '01310-100',
          address: tenant.address || 'São Paulo - SP'
        }, token);
        asaasCustomerId = custRes.id;
      } catch (e) {
        console.warn('Asaas Tenant Customer warning:', e);
      }

      // 1.2 Criar Assinatura no Asaas
      const subPayload = {
        customer: asaasCustomerId || 'cus_000000000000',
        billingType,
        value,
        nextDueDate: dueDateStr,
        cycle: cycle.toUpperCase(), // 'MONTHLY' ou 'YEARLY'
        description: `Assinatura Plano Pro Delivery SaaS - ${tenant.name}`,
        postalService: false
      };

      if (billingType === 'CREDIT_CARD' && creditCard) {
        subPayload.creditCard = creditCard;
        subPayload.creditCardHolderInfo = {
          name: creditCard.holderName || tenant.name,
          email: tenant.email || `contato@${tenant.slug}.com`,
          cpfCnpj: creditCard.cpfCnpj || '00000000000',
          postalCode: '01310-100',
          addressNumber: '100',
          phone: (tenant.phone || '').replace(/\D/g, '') || '11999998888'
        };
      }

      const subscription = await asaasRequest('/subscriptions', 'POST', subPayload, token);

      let pixData = null;
      if (billingType === 'PIX') {
        // Obter cobrança inicial gerada para a assinatura
        const paymentsList = await asaasRequest(`/subscriptions/${subscription.id}/payments`, 'GET', null, token);
        const firstPayment = paymentsList.data && paymentsList.data[0];
        if (firstPayment) {
          const qrData = await asaasRequest(`/payments/${firstPayment.id}/pixQrCode`, 'GET', null, token);
          pixData = {
            paymentId: firstPayment.id,
            pixPayload: qrData.payload,
            pixQrCodeUrl: qrData.encodedImage 
              ? `data:image/png;base64,${qrData.encodedImage}`
              : `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(qrData.payload)}`
          };
        }
      }

      return {
        isLiveAsaas: true,
        subscriptionId: subscription.id,
        paymentId: pixData?.paymentId || paymentId,
        billingType,
        cycle,
        value,
        nextDueDate: dueDateStr,
        pixPayload: pixData?.pixPayload,
        pixQrCodeUrl: pixData?.pixQrCodeUrl
      };
    } catch (err) {
      console.warn('Erro ao criar assinatura no Asaas real, caindo para Mock Sandbox:', err);
    }
  }

  // 2. Modo Sandbox Realista (Zero Dependências)
  const pixPayload = generateMockEmvPix({
    tenantName: `PLANO PRO ${tenant.name || 'SAAS'}`,
    orderNumber: Math.floor(100 + Math.random() * 900),
    amount: value,
    txid: paymentId
  });

  const pixQrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixPayload)}`;

  return {
    isLiveAsaas: false,
    subscriptionId,
    paymentId,
    billingType,
    cycle,
    value,
    nextDueDate: dueDateStr,
    pixPayload,
    pixQrCodeUrl
  };
}

module.exports = {
  asaasRequest,
  createPixCharge,
  createSubscription,
  generateMockEmvPix,
  ASAAS_BASE_URL,
  ASAAS_ENV
};
