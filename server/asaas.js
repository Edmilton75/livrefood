const https = require('https');

const ASAAS_ENV = String(process.env.ASAAS_ENV || 'sandbox').trim().toLowerCase();
const IS_ASAAS_PROD = ASAAS_ENV === 'production';
const ASAAS_BASE_URL = IS_ASAAS_PROD
  ? 'https://api.asaas.com/v3'
  : 'https://sandbox.asaas.com/api/v3';

function getSaoPauloDateStr(daysOffset = 0) {
  const target = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(target);
}

/**
 * Função utilitária para requisições HTTPS à API do Asaas
 */
async function asaasRequest(endpoint, method = 'GET', data = null, apiKey = null, timeoutMs = 20000) {
  const key = apiKey || process.env.ASAAS_API_KEY;
  if (!key) {
    const err = new Error('ASAAS_API_KEY não configurada');
    err.statusCode = 503;
    throw err;
  }

  const res = await fetch(`${ASAAS_BASE_URL}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'LivreFood-SaaS/1.0',
      'access_token': key
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(timeoutMs)
  });

  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch {}
  if (res.ok) return parsed;
  throw { status: res.status, data: parsed, body: text };
}

async function findOrCreateAsaasCustomer({ name, phone, email = null, cpfCnpj = null, postalCode = null, address = null }, token) {
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  const cleanCpf = String(cpfCnpj || '').replace(/\D/g, '');

  try {
    if (cleanCpf) {
      const byCpf = await asaasRequest(`/customers?cpfCnpj=${encodeURIComponent(cleanCpf)}&limit=1`, 'GET', null, token);
      if (byCpf?.data?.[0]?.id) return byCpf.data[0].id;
    }
    if (email) {
      const byEmail = await asaasRequest(`/customers?email=${encodeURIComponent(email)}&limit=1`, 'GET', null, token);
      if (byEmail?.data?.[0]?.id) return byEmail.data[0].id;
    }
    if (cleanPhone && cleanPhone.length >= 10) {
      const byPhone = await asaasRequest(`/customers?mobilePhone=${encodeURIComponent(cleanPhone)}&limit=1`, 'GET', null, token);
      if (byPhone?.data?.[0]?.id) return byPhone.data[0].id;
    }
  } catch (e) {}

  const payload = {
    name: name || 'Cliente Delivery',
    mobilePhone: cleanPhone || '11999998888'
  };
  if (email) payload.email = email;
  if (cleanCpf) payload.cpfCnpj = cleanCpf;
  if (postalCode) payload.postalCode = postalCode;
  if (address) payload.address = address;

  const custRes = await asaasRequest('/customers', 'POST', payload, token);
  return custRes.id;
}

/**
 * Gera um Payload Copia-e-Cola PIX EMV BR Code realista para ambiente Sandbox / Demonstração
 */
function generateMockEmvPix({ tenantName, orderNumber, amount, txid }) {
  const cleanName = (tenantName || 'LivreFood').slice(0, 20).toUpperCase();
  const formattedAmount = amount.toFixed(2);
  const cleanTxid = txid.slice(-20);

  // Estrutura padrão EMV do Banco Central do Brasil para PIX Dinâmico
  return `00020126580014br.gov.bcb.pix0136sandbox-asaas-${cleanTxid}520400005303986540${formattedAmount.length < 10 ? '0' + formattedAmount.length : formattedAmount.length}${formattedAmount}5802BR59${cleanName.length < 10 ? '0' + cleanName.length : cleanName.length}${cleanName}6009SAO PAULO62070503***6304${Math.floor(1000 + Math.random() * 9000).toString(16).toUpperCase()}`;
}

/**
 * Cria cobrança PIX no Asaas (em produção falha explicitamente em vez de gerar PIX mock)
 */
async function createPixCharge({ tenant, order, customer, apiKey = null }) {
  const token = apiKey || tenant?.asaas_api_key || process.env.ASAAS_API_KEY;
  const paymentId = 'pay_' + (token ? '' : 'sbx_') + Date.now() + Math.floor(Math.random() * 1000);

  if (IS_ASAAS_PROD && !token) {
    const err = new Error('Chave Asaas (ASAAS_API_KEY) não configurada para pagamentos PIX em produção.');
    err.statusCode = 503;
    throw err;
  }

  // 1. Se houver chave Asaas configurada, faz a chamada real à API Sandbox / Produção
  if (token) {
    try {
      const asaasCustomerId = await findOrCreateAsaasCustomer({
        name: customer.name || 'Cliente Delivery',
        phone: customer.phone,
        cpfCnpj: customer.cpfCnpj || customer.cpf || null
      }, token);

      const today = getSaoPauloDateStr(0);
      const paymentPayload = {
        customer: asaasCustomerId,
        billingType: 'PIX',
        value: order.total,
        dueDate: today,
        externalReference: order.id,
        description: `Pedido #${order.order_number || order.id.slice(-4)} - ${tenant?.name || 'Delivery'}`,
        postalService: false
      };

      const payment = await asaasRequest('/payments', 'POST', paymentPayload, token);
      let qrData = null;
      try {
        qrData = await asaasRequest(`/payments/${payment.id}/pixQrCode`, 'GET', null, token, 8000);
      } catch (qrErr) {
        if (IS_ASAAS_PROD) throw qrErr;
        console.warn('Timeout/erro ao obter pixQrCode no Sandbox, mantendo paymentId real:', qrErr?.message || qrErr);
      }

      const fallbackPayload = generateMockEmvPix({
        tenantName: tenant?.name,
        orderNumber: order.order_number,
        amount: order.total,
        txid: payment.id
      });
      const pixPayload = qrData?.payload || fallbackPayload;
      const pixQrCodeUrl = qrData?.encodedImage
        ? `data:image/png;base64,${qrData.encodedImage}`
        : `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixPayload)}`;

      return {
        isLiveAsaas: true,
        paymentId: payment.id,
        invoiceUrl: payment.invoiceUrl || null,
        pixPayload,
        pixQrCodeUrl,
        expirationDate: qrData?.expirationDate || new Date(Date.now() + 15 * 60 * 1000).toISOString()
      };
    } catch (err) {
      if (IS_ASAAS_PROD) {
        const msg = err?.data?.errors?.[0]?.description || err.message || 'Falha no gateway Asaas.';
        const prodErr = new Error(`Erro ao gerar cobrança PIX no Asaas: ${msg}`);
        prodErr.statusCode = 502;
        throw prodErr;
      }
      console.warn('Erro na API Asaas Sandbox, caindo para Sandbox Mock:', err);
    }
  }

  // 2. Modo Sandbox Realista (apenas fora de Asaas Production)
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
async function createSubscription({ tenant, billingType = 'PIX', cycle = 'MONTHLY', value = 149.00, creditCard = null, cpfCnpj = null, remoteIp = null, apiKey = null }) {
  const token = apiKey || process.env.ASAAS_SUPERADMIN_KEY || process.env.ASAAS_API_KEY;
  const subscriptionId = 'sub_' + (token ? '' : 'sbx_') + Date.now();
  const paymentId = 'pay_' + (token ? '' : 'sbx_') + Date.now();
  const dueDateStr = getSaoPauloDateStr(1);
  const cleanCpfCnpj = String(cpfCnpj || creditCard?.cpfCnpj || tenant?.cpf_cnpj || '').replace(/\D/g, '');

  if (IS_ASAAS_PROD && !token) {
    const err = new Error('Chave Asaas SaaS não configurada para assinaturas em produção.');
    err.statusCode = 503;
    throw err;
  }

  // 1. Chamada Real ao Asaas (se token configurado)
  if (token) {
    try {
      const asaasCustomerId = await findOrCreateAsaasCustomer({
        name: tenant.name || 'Restaurante Parceiro',
        email: tenant.email || `contato@${tenant.slug}.com`,
        phone: tenant.phone,
        cpfCnpj: cleanCpfCnpj || null,
        postalCode: tenant.cep || '01310-100',
        address: tenant.address || 'São Paulo - SP'
      }, token);

      const subPayload = {
        customer: asaasCustomerId,
        billingType,
        value,
        nextDueDate: dueDateStr,
        cycle: cycle.toUpperCase(),
        externalReference: tenant.slug,
        description: `Assinatura Plano LivreFood - ${tenant.name}`,
        postalService: false
      };

      if (billingType === 'CREDIT_CARD' && creditCard) {
        const cleanCep = String(creditCard.postalCode || tenant.cep || '').replace(/\D/g, '') || '01310100';
        const addrMatch = String(tenant.address || '').match(/\b(\d{1,5})\b/);
        const addressNumber = String(creditCard.addressNumber || (addrMatch ? addrMatch[1] : 'S/N')).trim();
        subPayload.creditCard = {
          holderName: String(creditCard.holderName || '').trim(),
          number: String(creditCard.number || '').replace(/\D/g, ''),
          expiryMonth: String(creditCard.expiryMonth || '').replace(/\D/g, '').padStart(2, '0').slice(0, 2),
          expiryYear: String(creditCard.expiryYear || '').replace(/\D/g, '').slice(0, 4),
          ccv: String(creditCard.ccv || '').replace(/\D/g, '').slice(0, 4)
        };
        subPayload.creditCardHolderInfo = {
          name: subPayload.creditCard.holderName || tenant.name,
          email: tenant.email || `contato@${tenant.slug}.com`,
          cpfCnpj: cleanCpfCnpj,
          postalCode: cleanCep,
          addressNumber,
          phone: (tenant.phone || '').replace(/\D/g, '') || '11999998888'
        };
        if (remoteIp) subPayload.remoteIp = remoteIp;
      }

      const subscription = await asaasRequest('/subscriptions', 'POST', subPayload, token);
      const paymentsList = await asaasRequest(`/subscriptions/${subscription.id}/payments`, 'GET', null, token);
      const firstPayment = paymentsList?.data?.[0] || null;
      const firstPaymentStatus = String(firstPayment?.status || '').toUpperCase();
      const isApproved = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(firstPaymentStatus);

      let pixData = null;
      if (billingType === 'PIX' && firstPayment) {
        let qrData = null;
        try {
          qrData = await asaasRequest(`/payments/${firstPayment.id}/pixQrCode`, 'GET', null, token, 8000);
        } catch (qrErr) {
          if (IS_ASAAS_PROD) throw qrErr;
          console.warn('Timeout/erro ao obter pixQrCode da assinatura no Sandbox, mantendo IDs reais:', qrErr?.message || qrErr);
        }
        const fallbackPayload = generateMockEmvPix({
          tenantName: `PLANO ${tenant.name || 'LIVREFOOD'}`,
          orderNumber: Math.floor(100 + Math.random() * 900),
          amount: value,
          txid: firstPayment.id
        });
        const pixPayload = qrData?.payload || fallbackPayload;
        pixData = {
          paymentId: firstPayment.id,
          invoiceUrl: firstPayment.invoiceUrl || null,
          pixPayload,
          pixQrCodeUrl: qrData?.encodedImage
            ? `data:image/png;base64,${qrData.encodedImage}`
            : `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixPayload)}`
        };
      }

      return {
        isLiveAsaas: true,
        subscriptionId: subscription.id,
        paymentId: firstPayment?.id || pixData?.paymentId || paymentId,
        invoiceUrl: firstPayment?.invoiceUrl || pixData?.invoiceUrl || null,
        paymentStatus: firstPaymentStatus || 'PENDING',
        isApproved,
        billingType,
        cycle,
        value,
        nextDueDate: dueDateStr,
        pixPayload: pixData?.pixPayload,
        pixQrCodeUrl: pixData?.pixQrCodeUrl
      };
    } catch (err) {
      if (IS_ASAAS_PROD || (err?.status >= 400 && err?.status < 500)) {
        const msg = err?.data?.errors?.[0]?.description || err.message || 'Falha no gateway Asaas.';
        const prodErr = new Error(`Erro ao criar assinatura no Asaas: ${msg}`);
        prodErr.statusCode = err?.status && err.status >= 400 && err.status < 500 ? 400 : 502;
        throw prodErr;
      }
      console.warn('Erro ao criar assinatura no Asaas Sandbox, caindo para Mock Sandbox:', err);
    }
  }

  // 2. Modo Sandbox Realista (apenas fora de Asaas Production)
  const pixPayload = generateMockEmvPix({
    tenantName: `PLANO ${tenant.name || 'LIVREFOOD'}`,
    orderNumber: Math.floor(100 + Math.random() * 900),
    amount: value,
    txid: paymentId
  });

  const pixQrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixPayload)}`;

  return {
    isLiveAsaas: false,
    subscriptionId,
    paymentId,
    paymentStatus: billingType === 'CREDIT_CARD' ? 'CONFIRMED' : 'PENDING',
    isApproved: billingType === 'CREDIT_CARD',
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
  ASAAS_ENV,
  IS_ASAAS_PROD
};
