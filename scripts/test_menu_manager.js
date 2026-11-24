const BASE = 'http://localhost:3000';
const SLUG = 'bella-italia';

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function run() {
  console.log('======================================================');
  console.log('🧪 TESTE DE GESTÃO DE CARDÁPIO (PRODUTOS CRUD)');
  console.log('======================================================\n');

  let passed = 0;
  let total = 0;
  function assert(cond, msg) {
    total++;
    if (cond) {
      console.log(`✅ [PASSOU] ${msg}`);
      passed++;
    } else {
      console.error(`❌ [FALHOU] ${msg}`);
    }
  }

  // 1. Criar novo produto
  console.log('1. Criando novo produto no cardápio...');
  const createRes = await fetchJson(`${BASE}/api/${SLUG}/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Smash Bacon Monster Trufado',
      category: 'Burgers Especiais',
      price: 42.50,
      description: 'Blend 180g, muito bacon crocante, cheddar inglês e maionese trufada.',
      image_url: 'https://images.unsplash.com/photo-1550547660-d9450f859349?w=400&q=80'
    })
  });
  assert(createRes.ok && createRes.data.name.includes('Smash Bacon'), `Produto criado com ID: ${createRes.data.id}`);
  const prodId = createRes.data.id;

  // 2. Pausar produto (1 clique - item esgotado)
  console.log('\n2. Pausando produto com 1 clique (Esgotado)...');
  const pauseRes = await fetchJson(`${BASE}/api/products/${prodId}/toggle-pause`, { method: 'PATCH' });
  assert(pauseRes.ok && pauseRes.data.is_paused === 1, 'Produto pausado (is_paused = 1)');

  // 3. Reativar produto
  console.log('\n3. Reativando produto...');
  const unpauseRes = await fetchJson(`${BASE}/api/products/${prodId}/toggle-pause`, { method: 'PATCH' });
  assert(unpauseRes.ok && unpauseRes.data.is_paused === 0, 'Produto reativado (is_paused = 0)');

  // 4. Editar produto (atualizar preço)
  console.log('\n4. Editando preço do produto...');
  const editRes = await fetchJson(`${BASE}/api/${SLUG}/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: prodId,
      name: 'Smash Bacon Monster Trufado 2.0',
      category: 'Burgers Especiais',
      price: 45.90,
      description: 'Receita nova atualizada com maionese trufada artesanal.',
      image_url: 'https://images.unsplash.com/photo-1550547660-d9450f859349?w=400&q=80'
    })
  });
  assert(editRes.ok && editRes.data.price === 45.90 && editRes.data.name.includes('2.0'), `Produto editado: R$ ${editRes.data.price}`);

  // 5. Excluir produto
  console.log('\n5. Excluindo produto...');
  const delRes = await fetchJson(`${BASE}/api/products/${prodId}`, { method: 'DELETE' });
  assert(delRes.ok && delRes.data.success, 'Produto excluído com sucesso');

  console.log('\n======================================================');
  console.log(`📊 RESULTADO: ${passed}/${total} TESTES PASSARAM (${((passed/total)*100).toFixed(0)}%)`);
  console.log('======================================================\n');
}

run().catch(console.error);
