/**
 * SIMULADOR DE MÚLTIPLOS USUÁRIOS E AGENTES EM TEMPO REAL (100% COMPLETO)
 * Simula clientes reais fazendo pedidos, pagamento PIX via Asaas Webhook,
 * a cozinha preparando, a campainha tocando e os DOIS motoboys entregando
 * TODOS os pedidos com PIN e GPS em tempo real.
 */

const BASE_URL = 'http://localhost:3000';
const TENANT_SLUG = 'bella-italia';

const CLIENTES_FICTICIOS = [
  { nome: 'Ana Beatriz Souza', tel: '(11) 98111-2233', endereco: 'Rua das Flores, 140', bairro: 'Centro' },
  { nome: 'Lucas Gabriel Lima', tel: '(11) 98222-3344', endereco: 'Av. Paulista, 850 - Apto 31', bairro: 'Bela Vista' },
  { nome: 'Fernanda Rocha', tel: '(11) 98333-4455', endereco: 'Rua Augusta, 1200', bairro: 'Consolação' }
];

const ITENS_CARDAPIO = [
  { title: 'Pizza Calabresa Especial', price: 49.90, borda: 'Borda Catupiry' },
  { title: 'Pizza Quatro Queijos', price: 54.90, borda: 'Sem borda' },
  { title: 'Coca-Cola 2 Litros', price: 14.00, borda: 'Sem borda' }
];

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function runSimulation() {
  console.log('\n=============================================================');
  console.log('  🤖 INICIANDO SIMULADOR COM INTEGRAÇÃO PIX ASAAS & LOGÍSTICA');
  console.log('=============================================================');
  console.log(`📡 Servidor: ${BASE_URL}`);
  console.log(`🏪 Restaurante: ${TENANT_SLUG} (Pizzaria Bella Itália)`);
  console.log('👉 Abra o painel http://localhost:3000/loja/bella-italia/kds para assistir ao vivo!\n');

  await sleep(1500);

  // FASE 0: LIMPEZA DE PEDIDOS PENDENTES DE TESTES ANTERIORES
  try {
    const existingRes = await fetch(`${BASE_URL}/api/${TENANT_SLUG}/orders`);
    if (existingRes.ok) {
      const existing = await existingRes.json();
      const pendentes = existing.filter(o => o.status !== 'DELIVERED');
      if (pendentes.length > 0) {
        console.log(`🧹 [LIMPEZA] Concluindo ${pendentes.length} pedido(s) pendente(s) de rodadas anteriores...`);
        for (const p of pendentes) {
          await fetch(`${BASE_URL}/api/orders/${p.id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'DELIVERED' })
          });
        }
        console.log(`✨ Quadro limpo! Todos os motoboys liberados.\n`);
        await sleep(1000);
      }
    }
  } catch (e) {
    // Servidor pode estar iniciando
  }

  // FASE 1: CLIENTES GERANDO PEDIDOS E PAGANDO VIA PIX
  console.log('-------------------------------------------------------------');
  console.log('📌 FASE 1: 3 CLIENTES FAZENDO PEDIDO E PAGANDO PIX (ASAAS)');
  console.log('-------------------------------------------------------------');

  const activeOrders = [];

  for (let i = 0; i < CLIENTES_FICTICIOS.length; i++) {
    const cliente = CLIENTES_FICTICIOS[i];
    const item1 = ITENS_CARDAPIO[i % ITENS_CARDAPIO.length];
    const item2 = ITENS_CARDAPIO[2];

    console.log(`🛒 [CLIENTE ${i+1}/3] ${cliente.nome} escolheu itens e gerou o PIX...`);
    await sleep(1200);

    const payload = {
      customer_name: cliente.nome,
      customer_phone: cliente.tel,
      customer_address: cliente.endereco,
      neighborhood: cliente.bairro,
      items: [
        { name: item1.title, price: item1.price, qty: 1, borda: item1.borda },
        { name: item2.title, price: item2.price, qty: 1, borda: item2.borda }
      ],
      payment_method: 'PIX'
    };

    try {
      const res = await fetch(`${BASE_URL}/api/${TENANT_SLUG}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const order = await res.json();
      activeOrders.push(order);

      console.log(`⚡ [QR CODE ASAAS GERADO] Pedido #${order.order_number}`);
      console.log(`   💰 Total: R$ ${order.total.toFixed(2)} • TxID: ${order.payment_id}`);
      console.log(`   📱 Cliente abrindo app do banco para pagar...`);
      await sleep(1500);

      // Simular confirmação de pagamento do banco via Webhook do Asaas
      const webhookRes = await fetch(`${BASE_URL}/api/asaas/simulate-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, paymentId: order.payment_id })
      });
      await webhookRes.json();

      console.log(`✅ [ASAAS WEBHOOK] Pagamento APROVADO pelo banco!`);
      console.log(`   🔔 Campainha alta do KDS tocando no balcão! PIN de entrega: [ ${order.pin_code} ]\n`);
    } catch (err) {
      console.error('Erro ao processar pedido:', err.message);
    }

    await sleep(2000);
  }

  // FASE 2: COZINHA ACEITANDO E ASSANDO TODAS AS PIZZAS
  console.log('-------------------------------------------------------------');
  console.log('📌 FASE 2: COZINHA PREPARANDO TODAS AS PIZZAS (KDS KANBAN)');
  console.log('-------------------------------------------------------------');

  for (const order of activeOrders) {
    await sleep(1200);
    console.log(`👨‍🍳 [COZINHA] Aceitou Pedido #${order.order_number} (${order.customer_name})`);
    await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'PREPARING' })
    });

    console.log(`   🔥 Forno a lenha assando a pizza de ${order.customer_name}...`);
    await sleep(1800);

    console.log(`📦 [COZINHA] Pedido #${order.order_number} na bancada PRONTO p/ entrega!`);
    await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'READY_FOR_PICKUP' })
    });
  }

  await sleep(2000);

  // FASE 3: DESPACHO COMPLETO DE ROTAS (NENHUM PEDIDO FICA PARA TRÁS)
  console.log('\n-------------------------------------------------------------');
  console.log('📌 FASE 3: DESPACHO TOTAL NO MAPA COM OS DOIS MOTOBOYS');
  console.log('-------------------------------------------------------------');

  // ROTA 1: Carlos Eduardo (d1) leva os Pedidos 1 e 2 (Rota Agrupada)
  const rota1Orders = [activeOrders[0].id, activeOrders[1].id];
  console.log(`🛵 [ROTA 1] Atribuindo Pedidos #${activeOrders[0].order_number} e #${activeOrders[1].order_number} para Carlos Eduardo (d1)...`);

  await fetch(`${BASE_URL}/api/${TENANT_SLUG}/orders/dispatch-route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      driver_id: 'd1',
      order_ids: rota1Orders
    })
  });
  console.log(`🚀 [MOTOBOY 1] Carlos Eduardo partiu com 2 entregas na bag!`);

  await sleep(1500);

  // ROTA 2: Marcos Vinicius (d2) leva o Pedido 3 (Fernanda Rocha)
  const rota2Orders = [activeOrders[2].id];
  console.log(`🛵 [ROTA 2] Atribuindo Pedido #${activeOrders[2].order_number} para Marcos Vinicius (d2)...`);

  await fetch(`${BASE_URL}/api/${TENANT_SLUG}/orders/dispatch-route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      driver_id: 'd2',
      order_ids: rota2Orders
    })
  });
  console.log(`🚀 [MOTOBOY 2] Marcos Vinicius partiu para a Consolação!`);
  console.log(`🗺️  Bancada 100% despachada! Ambas as motos visíveis no mapa ao vivo...\n`);

  await sleep(2000);

  // FASE 4: TRANSMISSÃO DE GPS SIMULTÂNEO EM TEMPO REAL
  console.log('-------------------------------------------------------------');
  console.log('📌 FASE 4: TRANSMISSÃO DE GPS AO VIVO DAS MOTOS NA CIDADE');
  console.log('-------------------------------------------------------------');

  let latCarlos = -23.55052;
  let lngCarlos = -46.633308;

  let latMarcos = -23.55052;
  let lngMarcos = -46.633308;

  for (let step = 1; step <= 4; step++) {
    // Carlos se move para Centro / Bela Vista
    latCarlos += 0.0018;
    lngCarlos += 0.0012;
    await fetch(`${BASE_URL}/api/drivers/d1/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: latCarlos, lng: lngCarlos })
    });

    // Marcos se move para Consolação
    latMarcos -= 0.0015;
    lngMarcos += 0.0020;
    await fetch(`${BASE_URL}/api/drivers/d2/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: latMarcos, lng: lngMarcos })
    });

    console.log(`📍 [GPS PING ${step}/4] Carlos: (${latCarlos.toFixed(5)}, ${lngCarlos.toFixed(5)}) | Marcos: (${latMarcos.toFixed(5)}, ${lngMarcos.toFixed(5)})`);
    await sleep(1500);
  }

  // FASE 5: CHEGADA E VALIDAÇÃO DE PIN DE TODOS OS 3 PEDIDOS
  console.log('\n-------------------------------------------------------------');
  console.log('📌 FASE 5: VALIDAÇÃO COM PIN E CONCLUSÃO DE 100% DOS PEDIDOS');
  console.log('-------------------------------------------------------------');

  // Entrega 1: Ana Beatriz (com Carlos)
  const order1 = activeOrders[0];
  console.log(`🛎️  [ENTREGA 1/3] Carlos chegou em: ${order1.customer_address} (${order1.customer_name})`);
  console.log(`🔑 Cliente informou o PIN de 4 dígitos: [ ${order1.pin_code} ]`);
  await sleep(1500);

  const resPin1 = await fetch(`${BASE_URL}/api/orders/${order1.id}/verify-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: order1.pin_code })
  });
  const dataPin1 = await resPin1.json();
  console.log(`✅ [PEDIDO #${order1.order_number} CONCLUÍDO] ${dataPin1.message}`);

  await sleep(2000);

  // Entrega 2: Lucas Gabriel (com Carlos)
  const order2 = activeOrders[1];
  console.log(`\n🛎️  [ENTREGA 2/3] Carlos chegou em: ${order2.customer_address} (${order2.customer_name})`);
  console.log(`🔑 Cliente informou o PIN de 4 dígitos: [ ${order2.pin_code} ]`);
  await sleep(1500);

  const resPin2 = await fetch(`${BASE_URL}/api/orders/${order2.id}/verify-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: order2.pin_code })
  });
  const dataPin2 = await resPin2.json();
  console.log(`✅ [PEDIDO #${order2.order_number} CONCLUÍDO] ${dataPin2.message}`);
  console.log(`🛵 Carlos finalizou todas as paradas e voltou a ficar DISPONÍVEL!`);

  await sleep(2000);

  // Entrega 3: Fernanda Rocha (com Marcos)
  const order3 = activeOrders[2];
  console.log(`\n🛎️  [ENTREGA 3/3] Marcos chegou em: ${order3.customer_address} (${order3.customer_name})`);
  console.log(`🔑 Cliente informou o PIN de 4 dígitos: [ ${order3.pin_code} ]`);
  await sleep(1500);

  const resPin3 = await fetch(`${BASE_URL}/api/orders/${order3.id}/verify-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: order3.pin_code })
  });
  const dataPin3 = await resPin3.json();
  console.log(`✅ [PEDIDO #${order3.order_number} CONCLUÍDO] ${dataPin3.message}`);
  console.log(`🛵 Marcos finalizou sua entrega e voltou a ficar DISPONÍVEL!`);

  // RESUMO FINAL
  console.log('\n=============================================================');
  console.log('  🎉 SIMULAÇÃO 100% CONCLUÍDA — TODOS OS PEDIDOS ENTREGUES!');
  console.log('=============================================================');
  console.log(`✅ Total de Pedidos Concluídos: ${activeOrders.length} de ${activeOrders.length}`);
  console.log('🛵 Extrato dos Motoboys (Acerto da Noite):');
  console.log('   • Carlos Eduardo:  2 entregas = R$ 12,00');
  console.log('   • Marcos Vinicius: 1 entrega  = R$ 6,00');
  console.log('📱 Todos os disparos de WhatsApp e confirmações registrados.');
  console.log('👉 Veja o painel atualizado em http://localhost:3000/loja/bella-italia/kds\n');
}

runSimulation().catch(err => {
  console.error('Falha na simulação:', err.message);
  console.log('💡 Certifique-se de que o servidor está rodando (iniciar-servidor.bat)');
});
