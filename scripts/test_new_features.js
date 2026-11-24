const http = require('http');

const BASE = 'http://localhost:3000';
const SLUG = 'bella-italia';

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runTests() {
  console.log('======================================================');
  console.log('🧪 INICIANDO TESTES DAS NOVAS FUNCIONALIDADES SAAS');
  console.log('======================================================\n');

  let passed = 0;
  let total = 0;

  function assert(condition, desc) {
    total++;
    if (condition) {
      console.log(`✅ [PASSOU] ${desc}`);
      passed++;
    } else {
      console.error(`❌ [FALHOU] ${desc}`);
    }
  }

  // 1. Criar Cupom de Desconto
  console.log('📋 Teste 1: Criando cupom de 15% (PROMO15)...');
  const createCup = await fetchJson(`${BASE}/api/${SLUG}/coupons`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: 'PROMO15',
      discount_type: 'PERCENT',
      discount_value: 15,
      min_order: 30,
      max_uses: 50
    })
  });
  assert(createCup.ok && createCup.data.code === 'PROMO15', 'Cupom PROMO15 criado com sucesso');

  // 2. Validar Cupom de Desconto
  console.log('\n📋 Teste 2: Validando cupom PROMO15 com subtotal de R$ 50,00...');
  const valCup = await fetchJson(`${BASE}/api/${SLUG}/coupons/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'PROMO15', subtotal: 50 })
  });
  assert(valCup.ok && valCup.data.valid && valCup.data.discount === 7.5, 'Desconto calculado corretamente (15% de R$ 50 = R$ 7,50)');

  // 3. Fazer Pedido com Cupom Aplicado
  console.log('\n📋 Teste 3: Enviando pedido com cupom PROMO15...');
  const orderRes = await fetchJson(`${BASE}/api/${SLUG}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customer_name: 'Cliente VIP Teste',
      customer_phone: '11988887777',
      customer_address: 'Rua das Flores, 123',
      neighborhood: 'Centro',
      delivery_mode: 'DELIVERY',
      delivery_fee: 5.00,
      payment_method: 'DINHEIRO',
      coupon_code: 'PROMO15',
      items: [
        { productId: 'p1', name: 'Pizza Calabresa', price: 49.90, qty: 1 }
      ]
    })
  });
  // subtotal = 49.90, discount = 49.90 * 0.15 = 7.485 -> 7.49. total = 49.90 - 7.49 + 5.00 = 47.41
  assert(orderRes.ok && orderRes.data.coupon_code === 'PROMO15' && orderRes.data.discount > 0, 
    `Pedido criado com sucesso! Total com desconto: R$ ${orderRes.data.total} (Desconto: R$ ${orderRes.data.discount})`);

  // 4. Salvar Horários de Funcionamento
  console.log('\n📋 Teste 4: Configurando horários de funcionamento...');
  const hoursData = [
    { day_of_week: 0, open_time: '18:00', close_time: '23:30', is_active: 1 },
    { day_of_week: 1, open_time: '11:00', close_time: '23:00', is_active: 1 },
    { day_of_week: 2, open_time: '11:00', close_time: '23:00', is_active: 1 },
    { day_of_week: 3, open_time: '11:00', close_time: '23:00', is_active: 1 },
    { day_of_week: 4, open_time: '11:00', close_time: '23:00', is_active: 1 },
    { day_of_week: 5, open_time: '11:00', close_time: '00:00', is_active: 1 },
    { day_of_week: 6, open_time: '17:00', close_time: '00:00', is_active: 1 },
  ];
  const setHours = await fetchJson(`${BASE}/api/${SLUG}/business-hours`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hours: hoursData })
  });
  assert(setHours.ok && setHours.data.hours.length === 7, '7 dias de horário comercial salvos');

  // 5. Teste Loja Fechada: Fechar loja e tentar fazer pedido
  console.log('\n📋 Teste 5: Fechando loja e testando bloqueio de pedidos...');
  const toggleClose = await fetchJson(`${BASE}/api/${SLUG}/toggle-open`, { method: 'PATCH' });
  assert(toggleClose.ok && toggleClose.data.is_open === 0, 'Loja fechada com sucesso via toggle');

  const statusClosed = await fetchJson(`${BASE}/api/${SLUG}/store-status`);
  assert(statusClosed.ok && statusClosed.data.is_open === false, 'API /store-status retornou is_open: false');

  const blockedOrder = await fetchJson(`${BASE}/api/${SLUG}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customer_name: 'Cliente Tentando Fechado',
      customer_phone: '11999999999',
      customer_address: 'Rua Teste, 1',
      neighborhood: 'Centro',
      payment_method: 'DINHEIRO',
      items: [{ productId: 'p1', name: 'Pizza', price: 40, qty: 1 }]
    })
  });
  assert(blockedOrder.status === 400 && blockedOrder.data.error.includes('fechada'), 
    `Pedido bloqueado com sucesso! Mensagem: "${blockedOrder.data.error}"`);

  // 6. Reabrir a Loja
  console.log('\n📋 Teste 6: Reabrindo a loja...');
  const toggleOpen = await fetchJson(`${BASE}/api/${SLUG}/toggle-open`, { method: 'PATCH' });
  assert(toggleOpen.ok && toggleOpen.data.is_open === 1, 'Loja reaberta com sucesso via toggle');

  const statusOpen = await fetchJson(`${BASE}/api/${SLUG}/store-status`);
  assert(statusOpen.ok && statusOpen.data.is_open === true, 'API /store-status confirmou loja ABERTA');

  console.log('\n======================================================');
  console.log(`📊 RESULTADO FINAL: ${passed}/${total} TESTES PASSARAM (${((passed/total)*100).toFixed(0)}%)`);
  console.log('======================================================\n');
}

runTests().catch(console.error);
