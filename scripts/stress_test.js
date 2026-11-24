/**
 * 🔥 TESTE MASSIVO - Delivery SaaS Stress Test
 * 
 * Simula N restaurantes operando simultaneamente com:
 * - Cadastro self-service de restaurantes
 * - Criação de produtos em cada loja
 * - Clientes fazendo pedidos concorrentes
 * - Ciclo completo de pedido (Novo → Preparo → Pronto → Despachado → Entregue)
 * - Métricas de performance (latência, throughput, erros)
 */

const BASE = 'http://localhost:3000';
const NUM_RESTAURANTS = 20;        // Restaurantes simultâneos
const ORDERS_PER_RESTAURANT = 10;  // Pedidos por restaurante
const CONCURRENCY = 10;            // Requests simultâneos

// ─── Helpers ──────────────────────────────────────────────
const stats = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  latencies: [],
  errors: [],
  startTime: 0,
  endTime: 0,
};

async function timedFetch(url, options = {}) {
  const start = performance.now();
  stats.totalRequests++;
  try {
    const res = await fetch(url, options);
    const elapsed = performance.now() - start;
    stats.latencies.push(elapsed);
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      stats.failedRequests++;
      stats.errors.push({ url, status: res.status, body: body.slice(0, 200), elapsed });
      return null;
    }
    stats.successfulRequests++;
    const data = await res.json().catch(() => ({}));
    return { data, elapsed };
  } catch (err) {
    const elapsed = performance.now() - start;
    stats.failedRequests++;
    stats.errors.push({ url, error: err.message, elapsed });
    return null;
  }
}

function slug(name) {
  return name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

// ─── Fase 1: Cadastro de Restaurantes ─────────────────────
async function registerRestaurants() {
  console.log('\n📋 FASE 1: Cadastrando', NUM_RESTAURANTS, 'restaurantes...');
  const restaurants = [];
  const names = [
    'Burger King Test', 'Pizza Express QA', 'Sushi Master Load',
    'Taco Bell Stress', 'KFC Bench', 'Subway Runner', 
    'McDonalds Sim', 'Popeyes Test', 'Wendys QA', 'Chilis Load',
    'Dominos Stress', 'PapaJohns Bench', 'FiveGuys Runner',
    'ShakeShack Sim', 'Chipotle Test'
  ];
  
  const ts = Date.now();
  const promises = [];
  for (let i = 0; i < NUM_RESTAURANTS; i++) {
    const name = `${names[i % names.length]} ${ts % 10000}${i}`;
    const s = slug(name);
    const segments = ['Pizzaria', 'Hambúrgueria', 'Japonesa', 'Açaí', 'Marmitaria'];
    promises.push(
      timedFetch(`${BASE}/api/auth/register-tenant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name,
          slug: s,
          phone: `1199900${String(i).padStart(4, '0')}`,
          email: `test${i}_${ts}@stress.com`,
          segment: segments[i % segments.length],
          city: 'São Paulo',
        }),
      }).then(res => {
        if (res) {
          restaurants.push({ name, slug: res.data.slug || s, index: i });
          process.stdout.write(`  ✅ ${name}\n`);
        } else {
          process.stdout.write(`  ❌ Falhou: ${name}\n`);
        }
      })
    );
  }
  await Promise.all(promises);
  console.log(`  → ${restaurants.length}/${NUM_RESTAURANTS} registrados com sucesso`);
  return restaurants;
}

// ─── Fase 2: Verificar Produtos (já criados no onboarding) ───
async function addProducts(restaurants) {
  console.log('\n🍕 FASE 2: Verificando produtos de cada restaurante...');
  let totalProducts = 0;
  const promises = restaurants.map(r =>
    timedFetch(`${BASE}/api/${r.slug}/products`).then(res => {
      if (res && res.data) totalProducts += res.data.length;
    })
  );
  await Promise.all(promises);
  console.log(`  → ${totalProducts} produtos encontrados em ${restaurants.length} restaurantes`);
}

// ─── Fase 3: Verificar Zonas de Entrega (já criadas no onboarding) ──
async function addDeliveryZones(restaurants) {
  console.log('\n🗺️  FASE 3: Verificando zonas de entrega...');
  let totalZones = 0;
  const promises = restaurants.map(r =>
    timedFetch(`${BASE}/api/${r.slug}/delivery-zones`).then(res => {
      if (res && res.data) totalZones += res.data.length;
    })
  );
  await Promise.all(promises);
  console.log(`  → ${totalZones} zonas encontradas em ${restaurants.length} restaurantes`);
}

// ─── Fase 4: Pedidos Massivos ────────────────────────────
async function placeOrders(restaurants) {
  console.log(`\n🛒 FASE 4: Enviando ${NUM_RESTAURANTS * ORDERS_PER_RESTAURANT} pedidos simultâneos...`);
  const orderIds = [];

  // Primeiro precisamos buscar os IDs dos produtos de cada restaurante
  const restaurantProducts = {};
  for (const r of restaurants) {
    const res = await timedFetch(`${BASE}/api/${r.slug}/products`);
    if (res) {
      restaurantProducts[r.slug] = res.data;
    }
  }

  const promises = [];
  for (const r of restaurants) {
    const prods = restaurantProducts[r.slug];
    if (!prods || prods.length === 0) continue;

    for (let i = 0; i < ORDERS_PER_RESTAURANT; i++) {
      // Selecionar 1-3 itens aleatórios
      const numItems = 1 + Math.floor(Math.random() * 3);
      const items = [];
      for (let j = 0; j < numItems; j++) {
        const p = prods[Math.floor(Math.random() * prods.length)];
        items.push({ productId: p.id, name: p.name, price: p.price, qty: 1 + Math.floor(Math.random() * 2) });
      }

      const customerNames = ['João Silva', 'Maria Santos', 'Pedro Oliveira', 'Ana Costa', 'Lucas Souza',
        'Fernanda Lima', 'Carlos Pereira', 'Juliana Almeida', 'Ricardo Gomes', 'Beatriz Ferreira'];

      const neighborhoods = ['Centro / Bairro Local', 'Bairros Vizinhos', 'Região Expandida'];
      
      promises.push(
        timedFetch(`${BASE}/api/${r.slug}/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: customerNames[i % customerNames.length],
            customer_phone: `119${String(Math.floor(Math.random() * 100000000)).padStart(8, '0')}`,
            customer_address: `Rua Teste ${i + 1}, nº ${100 + i}, São Paulo`,
            neighborhood: neighborhoods[i % 3],
            items,
            delivery_fee: 5 + Math.floor(Math.random() * 6),
            delivery_mode: 'DELIVERY',
            payment_method: 'DINHEIRO',
          }),
        }).then(res => {
          if (res && res.data && res.data.id) {
            orderIds.push({ id: res.data.id, slug: r.slug });
          }
        })
      );
    }
  }

  // Enviar em lotes para não explodir
  const batchSize = CONCURRENCY;
  for (let i = 0; i < promises.length; i += batchSize) {
    await Promise.all(promises.slice(i, i + batchSize));
  }
  
  console.log(`  → ${orderIds.length}/${NUM_RESTAURANTS * ORDERS_PER_RESTAURANT} pedidos criados com sucesso`);
  return orderIds;
}

// ─── Fase 5: Ciclo de Status dos Pedidos ─────────────────
async function cycleOrders(orderIds) {
  console.log(`\n🔄 FASE 5: Ciclando ${orderIds.length} pedidos pelo fluxo completo...`);
  const statuses = ['PREPARING', 'READY', 'DISPATCHED', 'DELIVERED'];
  
  for (const status of statuses) {
    const promises = orderIds.map(o =>
      timedFetch(`${BASE}/api/orders/${o.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
    );

    // Em lotes
    const batchSize = CONCURRENCY;
    for (let i = 0; i < promises.length; i += batchSize) {
      await Promise.all(promises.slice(i, i + batchSize));
    }
    console.log(`  → ${status}: ${orderIds.length} pedidos atualizados`);
  }
}

// ─── Fase 6: Consultas Concorrentes ao KDS ───────────────
async function kdsPolling(restaurants) {
  console.log(`\n📺 FASE 6: Simulando ${restaurants.length} KDS consultando pedidos simultaneamente...`);
  const rounds = 3;
  
  for (let round = 0; round < rounds; round++) {
    const promises = restaurants.map(r =>
      timedFetch(`${BASE}/api/${r.slug}/orders`)
    );
    await Promise.all(promises);
    console.log(`  → Round ${round + 1}/${rounds}: ${restaurants.length} consultas simultâneas`);
  }
}

// ─── Relatório Final ─────────────────────────────────────
function printReport() {
  const elapsed = (stats.endTime - stats.startTime) / 1000;
  const sorted = [...stats.latencies].sort((a, b) => a - b);
  const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  const p50 = sorted[Math.floor(sorted.length * 0.50)];
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  const p99 = sorted[Math.floor(sorted.length * 0.99)];
  const rps = stats.totalRequests / elapsed;

  console.log('\n' + '═'.repeat(60));
  console.log('  📊 RELATÓRIO DO TESTE MASSIVO');
  console.log('═'.repeat(60));
  console.log(`
  🏪 Restaurantes simultâneos:  ${NUM_RESTAURANTS}
  🛒 Pedidos por restaurante:   ${ORDERS_PER_RESTAURANT}
  📦 Total de pedidos:          ${NUM_RESTAURANTS * ORDERS_PER_RESTAURANT}
  
  ⏱️  Tempo total:              ${elapsed.toFixed(1)}s
  📡 Total de requests:         ${stats.totalRequests}
  ✅ Sucesso:                   ${stats.successfulRequests} (${(stats.successfulRequests/stats.totalRequests*100).toFixed(1)}%)
  ❌ Falhas:                    ${stats.failedRequests} (${(stats.failedRequests/stats.totalRequests*100).toFixed(1)}%)
  🚀 Requests/segundo:         ${rps.toFixed(1)}

  📈 LATÊNCIA (ms):
  ├─ Média:    ${avg.toFixed(1)}ms
  ├─ P50:      ${p50.toFixed(1)}ms
  ├─ P95:      ${p95.toFixed(1)}ms
  └─ P99:      ${p99.toFixed(1)}ms
  `);

  if (stats.errors.length > 0) {
    console.log(`  ⚠️  ERROS (${stats.errors.length}):`);
    const unique = {};
    for (const e of stats.errors) {
      const key = e.error || `HTTP ${e.status}`;
      unique[key] = (unique[key] || 0) + 1;
    }
    for (const [key, count] of Object.entries(unique)) {
      console.log(`    - ${key}: ${count}x`);
    }
  }

  console.log('\n' + '═'.repeat(60));
  
  // Veredicto
  const successRate = stats.successfulRequests / stats.totalRequests * 100;
  if (successRate >= 99 && avg < 100) {
    console.log('  🏆 VEREDICTO: EXCELENTE - Pronto para produção!');
  } else if (successRate >= 95 && avg < 500) {
    console.log('  ✅ VEREDICTO: BOM - Funcional, otimizar se escalar mais');
  } else if (successRate >= 80) {
    console.log('  ⚠️  VEREDICTO: ATENÇÃO - Erros ou lentidão sob carga');
  } else {
    console.log('  🔴 VEREDICTO: CRÍTICO - Muitas falhas, investigar');
  }
  console.log('═'.repeat(60) + '\n');
}

// ─── Main ─────────────────────────────────────────────────
async function main() {
  console.log('🔥'.repeat(30));
  console.log('  TESTE MASSIVO - DELIVERY SAAS STRESS TEST');
  console.log(`  ${NUM_RESTAURANTS} restaurantes × ${ORDERS_PER_RESTAURANT} pedidos = ${NUM_RESTAURANTS * ORDERS_PER_RESTAURANT} pedidos`);
  console.log('🔥'.repeat(30));

  stats.startTime = performance.now();

  // Fase 1: Cadastrar restaurantes
  const restaurants = await registerRestaurants();
  if (restaurants.length === 0) {
    console.log('❌ Nenhum restaurante cadastrado. Abortando.');
    return;
  }

  // Fase 2: Adicionar produtos
  await addProducts(restaurants);

  // Fase 3: Zonas de entrega
  await addDeliveryZones(restaurants);

  // Fase 4: Pedidos massivos
  const orderIds = await placeOrders(restaurants);

  // Fase 5: Ciclo completo dos pedidos
  if (orderIds.length > 0) {
    await cycleOrders(orderIds);
  }

  // Fase 6: KDS polling concorrente
  await kdsPolling(restaurants);

  stats.endTime = performance.now();

  // Relatório
  printReport();
}

main().catch(err => {
  console.error('💥 ERRO FATAL:', err);
  process.exit(1);
});
