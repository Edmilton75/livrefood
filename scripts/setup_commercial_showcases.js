/**
 * Setup Comercial LivreFood - Vitrines de Venda Porta a Porta
 * Limpa todos os tenants de teste/estresse e prepara 5 lojas vitrine impecáveis:
 * 1. Pizzaria (Pizzaria Bella Itália)
 * 2. Hamburgueria (Top Burger Artesanal)
 * 3. Japonês / Sushi (Sushi Prime Express)
 * 4. Açaí & Sobremesas (Açaí Tropical Brasil)
 * 5. Marmitaria & Restaurante Caseiro (Fogão a Lenha Restaurante)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password) + '_delivery_saas_salt').digest('hex');
}

const dbPath = path.join(__dirname, '..', 'server', 'delivery.db');
const backupPath = path.join(__dirname, '..', 'server', `delivery_backup_pre_showcases_${Date.now()}.db`);

if (fs.existsSync(dbPath)) {
  fs.copyFileSync(dbPath, backupPath);
  console.log(`🛡️ Backup de segurança criado em: ${backupPath}`);
}

const db = new DatabaseSync(dbPath);

console.log('🧹 Limpando dados de teste anteriores...');

db.exec('PRAGMA foreign_keys = OFF;');

// Limpar tudo para reconstruir o estado comercial limpo com as vitrines oficiais
db.exec('DELETE FROM orders;');
db.exec('DELETE FROM products;');
db.exec('DELETE FROM delivery_zones;');
db.exec('DELETE FROM drivers;');
db.exec('DELETE FROM coupons;');
db.exec('DELETE FROM dining_tables;');
db.exec('DELETE FROM cash_movements;');
db.exec('DELETE FROM cash_shifts;');
db.exec('DELETE FROM store_users;');
db.exec('DELETE FROM webhook_logs;');
db.exec('DELETE FROM tenants;');

db.exec('PRAGMA foreign_keys = ON;');

const defaultPasswordHash = hashPassword('123456');

// 5 Lojas Vitrine para Venda Comercial Porta a Porta
const showcaseStores = [
  {
    id: 't_pizzaria',
    slug: 'bella-italia',
    name: 'Pizzaria Bella Itália',
    segment: 'Pizzaria & Calzones',
    phone: '(11) 98765-4321',
    address: 'Rua das Palmeiras, 100 - Centro',
    logo_url: 'https://images.unsplash.com/photo-1590846406792-0adc7f938f1d?w=200&q=80',
    banner_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=800&q=80',
    lat: -23.550520,
    lng: -46.633308,
    products: [
      { name: 'Pizza Calabresa Especial', cat: 'Pizzas Salgadas', price: 49.90, desc: 'Molho artesanal, mussarela premium, calabresa fatiada fina, cebola e orégano.', img: 'https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=400&q=80' },
      { name: 'Pizza Quatro Queijos Nobre', cat: 'Pizzas Salgadas', price: 56.90, desc: 'Mussarela de búfala, provolone defumado, gorgonzola e Catupiry legítimo.', img: 'https://images.unsplash.com/photo-1573821663912-569905455b1c?w=400&q=80' },
      { name: 'Pizza Frango com Catupiry', cat: 'Pizzas Salgadas', price: 52.90, desc: 'Peito de frango desfiado temperado com ervas finas e legítimo Catupiry.', img: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=400&q=80' },
      { name: 'Pizza Portuguesa Tradicional', cat: 'Pizzas Salgadas', price: 54.90, desc: 'Presunto cozido magro, ovos, cebola roxa, ervilha e azeitonas pretas.', img: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=400&q=80' },
      { name: 'Pizza Chocolate com Morango', cat: 'Pizzas Doces', price: 44.90, desc: 'Ganache de chocolate ao leite nobre com morangos frescos selecionados.', img: 'https://images.unsplash.com/photo-1588315029754-2dd089d39a1a?w=400&q=80' },
      { name: 'Coca-Cola 2 Litros', cat: 'Bebidas', price: 14.00, desc: 'Garrafa 2 Litros super gelada.', img: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&q=80' },
      { name: 'Guaraná Antarctica 2L', cat: 'Bebidas', price: 12.00, desc: 'Garrafa 2L trincando de gelada.', img: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=400&q=80' }
    ]
  },
  {
    id: 't_burger',
    slug: 'top-burger',
    name: 'Top Burger Artesanal',
    segment: 'Hamburgueria & Lanches',
    phone: '(11) 99888-7766',
    address: 'Av. dos Estados, 450 - Jardins',
    logo_url: 'https://images.unsplash.com/photo-1550547660-d9450f859349?w=200&q=80',
    banner_url: 'https://images.unsplash.com/photo-1551782450-a2132b4ba21d?w=800&q=80',
    lat: -23.560520,
    lng: -46.643308,
    products: [
      { name: 'Smash Burger Duplo Cheddar', cat: 'Burgers Artesanais', price: 34.90, desc: '2x smash burgers 100g, cheddar inglês derretido, cebola caramelizada e molho da casa.', img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80' },
      { name: 'Bacon Monster Supreme', cat: 'Burgers Artesanais', price: 39.90, desc: 'Blend 180g grelhado no fogo, 4 fatias de bacon crocante, queijo prato e barbecue.', img: 'https://images.unsplash.com/photo-1550547660-d9450f859349?w=400&q=80' },
      { name: 'Classic Cheese Salad', cat: 'Burgers Artesanais', price: 29.90, desc: 'Blend 160g, queijo estepe, alface americana, tomate fresco e maionese verde artesanal.', img: 'https://images.unsplash.com/photo-1551782450-a2132b4ba21d?w=400&q=80' },
      { name: 'Batata Rústica da Casa (300g)', cat: 'Acompanhamentos', price: 22.00, desc: 'Batatas rústicas com alecrim fresco, alho confitado e páprica defumada.', img: 'https://images.unsplash.com/photo-1576107232684-1279f3908594?w=400&q=80' },
      { name: 'Milk-shake de Nutella Pura 500ml', cat: 'Sobremesas', price: 24.00, desc: 'Sorvete de baunilha batido com muita Nutella e borda trufada.', img: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=400&q=80' },
      { name: 'Coca-Cola Lata 350ml', cat: 'Bebidas', price: 7.00, desc: 'Lata 350ml gelada.', img: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&q=80' }
    ]
  },
  {
    id: 't_sushi',
    slug: 'sushi-prime',
    name: 'Sushi Prime Express',
    segment: 'Comida Japonesa & Temakis',
    phone: '(11) 97654-3210',
    address: 'Alameda dos Ypês, 210 - Moema',
    logo_url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=200&q=80',
    banner_url: 'https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?w=800&q=80',
    lat: -23.590520,
    lng: -46.663308,
    products: [
      { name: 'Combo Salmão Prime (24 Peças)', cat: 'Combos Especiais', price: 79.90, desc: '8 uramakis salmão, 8 hossomakis, 4 niguiris maçaricados e 4 sashimis de salmão fresco.', img: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=400&q=80' },
      { name: 'Hot Roll Philadelphia Crocante (10 Unid)', cat: 'Hot Rolls', price: 34.90, desc: 'Empanado na farinha panko, salmão fresco, cream cheese, molho tarê e cebolinha.', img: 'https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?w=400&q=80' },
      { name: 'Temaki Salmão Especial Completo', cat: 'Temakis', price: 31.90, desc: 'Alga nori crocante, arroz japonês, generoso recheio de salmão fresco e cream cheese.', img: 'https://images.unsplash.com/photo-1579584425555-c3ce17fd4351?w=400&q=80' },
      { name: 'Guioza Suíno Dourado na Chapa (6 Unid)', cat: 'Entradas', price: 26.00, desc: 'Massa fina artesanal recheada com lombo e legumes, acompanha molho ponzu.', img: 'https://images.unsplash.com/photo-1541696432-82c6da8ce7bf?w=400&q=80' },
      { name: 'Chá Gelado Japonês de Pêssego 500ml', cat: 'Bebidas', price: 10.00, desc: 'Infusão aromática servida bem gelada.', img: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=400&q=80' }
    ]
  },
  {
    id: 't_acai',
    slug: 'acai-tropical',
    name: 'Açaí Tropical Brasil',
    segment: 'Açaí, Sorvetes & Sobremesas',
    phone: '(11) 96543-2109',
    address: 'Rua do Comércio, 88 - Vila Nova',
    logo_url: 'https://images.unsplash.com/photo-1590301157890-4810ed352733?w=200&q=80',
    banner_url: 'https://images.unsplash.com/photo-1587314168485-3236d6710814?w=800&q=80',
    lat: -23.570520,
    lng: -46.653308,
    products: [
      { name: 'Copo Turbinado Açaí 500ml', cat: 'Copos Montados', price: 26.90, desc: 'Açaí premium cremoso batido na hora com leite condensado, leite Ninho, banana e granola.', img: 'https://images.unsplash.com/photo-1590301157890-4810ed352733?w=400&q=80' },
      { name: 'Tigela Açaí Tradicional 700ml', cat: 'Tigelas', price: 34.90, desc: 'Açaí artesanal da Amazônia com morangos frescos, paçoca e cobertura de Nutella.', img: 'https://images.unsplash.com/photo-1590301157890-4810ed352733?w=400&q=80' },
      { name: 'Barca Especial Casal (1 Litro)', cat: 'Barcas & Família', price: 58.90, desc: '1 Litro de açaí montado com morangos, kiwi, banana, KitKat, leite condensado e M&Ms.', img: 'https://images.unsplash.com/photo-1587314168485-3236d6710814?w=400&q=80' },
      { name: 'Picolé Gourmet Ninho com Trufa', cat: 'Picolés', price: 9.00, desc: 'Feito com leite Ninho integral e recheio cremoso de trufa de chocolate.', img: 'https://images.unsplash.com/photo-1501443762994-82bd5dace89a?w=400&q=80' },
      { name: 'Água Mineral Crystal 500ml', cat: 'Bebidas', price: 5.00, desc: 'Sem gás bem gelada.', img: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=400&q=80' }
    ]
  },
  {
    id: 't_marmitaria',
    slug: 'fogao-a-lenha',
    name: 'Restaurante Fogão a Lenha',
    segment: 'Marmitex, Prato Feito & Carnes',
    phone: '(11) 95432-1098',
    address: 'Av. Brasil, 1200 - Bairro Industrial',
    logo_url: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=200&q=80',
    banner_url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=800&q=80',
    lat: -23.540520,
    lng: -46.623308,
    products: [
      { name: 'Marmitex Executiva de Picanha', cat: 'Marmitex & Almoço', price: 34.90, desc: 'Picanha fatiada grelhada, arroz branco soltinho, feijão caseiro, farofa crocante e vinagrete.', img: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=400&q=80' },
      { name: 'Prato Feito Bife a Cavalo', cat: 'Marmitex & Almoço', price: 29.90, desc: 'Bife de alcatra macio com dois ovos estalados, arroz, feijão tropeiro e batata frita.', img: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=400&q=80' },
      { name: 'Feijoada Completa Tradicional (Serve 2)', cat: 'Especiais de Quarta & Sábado', price: 62.00, desc: 'Feijoada rica com costelinha, lombo, paio e calabresa. Acompanha couve refogada, farofa e laranja.', img: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=400&q=80' },
      { name: 'Filé de Frango Grelhado com Salada', cat: 'Linha Saudável', price: 27.90, desc: 'Peito de frango marinado no limão e ervas, arroz integral e salada mista colorida.', img: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&q=80' },
      { name: 'Suco Natural de Laranja 500ml', cat: 'Bebidas', price: 10.00, desc: 'Espremido na hora, 100% natural sem adição de açúcar.', img: 'https://images.unsplash.com/photo-1613478223719-2ab802602423?w=400&q=80' }
    ]
  }
];

const insertTenant = db.prepare(`
  INSERT INTO tenants (
    id, slug, name, phone, segment, plan_price, subscription_status,
    logo_url, banner_url, address, lat, lng, trial_ends_at, allow_pickup,
    password_hash, plan_tier, api_key, webhook_url, webhook_events, webhook_secret
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertProduct = db.prepare(`
  INSERT INTO products (id, tenant_slug, name, description, price, category, image_url, is_paused)
  VALUES (?, ?, ?, ?, ?, ?, ?, 0)
`);

const insertZone = db.prepare(`
  INSERT INTO delivery_zones (id, tenant_slug, name, fee, min_order, estimated_time, is_active)
  VALUES (?, ?, ?, ?, ?, ?, 1)
`);

const insertDriver = db.prepare(`
  INSERT INTO drivers (id, tenant_slug, name, phone, vehicle, fee_per_delivery, status, lat, lng)
  VALUES (?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?)
`);

const insertTable = db.prepare(`
  INSERT INTO dining_tables (id, tenant_slug, table_number, name, capacity, status, people_count, total_amount)
  VALUES (?, ?, ?, ?, ?, 'AVAILABLE', 2, 0.00)
`);

const insertUser = db.prepare(`
  INSERT INTO store_users (id, tenant_slug, name, pin, role, is_active)
  VALUES (?, ?, ?, ?, ?, 1)
`);

const insertCoupon = db.prepare(`
  INSERT INTO coupons (id, tenant_slug, code, discount_type, discount_value, min_order, max_uses, times_used, expires_at, is_active)
  VALUES (?, ?, ?, 'PERCENT', 10, 30.00, 500, 3, '2027-12-31', 1)
`);

const insertOrder = db.prepare(`
  INSERT INTO orders (
    id, tenant_slug, order_number, customer_name, customer_phone,
    customer_address, neighborhood, pin_code, items_json, subtotal, delivery_fee, total,
    payment_method, payment_status, status, order_source, table_number, order_type, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const now = new Date();
const trialFuture = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

console.log('🚀 Criando as 5 lojas vitrine com cardápios de alta conversão...');

for (const store of showcaseStores) {
  // 1. Cadastrar Tenant
  insertTenant.run(
    store.id,
    store.slug,
    store.name,
    store.phone,
    store.segment,
    149.00,
    'ACTIVE',
    store.logo_url,
    store.banner_url,
    store.address,
    store.lat,
    store.lng,
    trialFuture,
    1,
    defaultPasswordHash,
    'PRO',
    'sk_live_' + crypto.randomBytes(12).toString('hex'),
    '',
    'order.created,order.status_updated',
    'whsec_' + crypto.randomBytes(10).toString('hex')
  );

  // 2. Inserir Produtos
  store.products.forEach((p, idx) => {
    insertProduct.run(`p_${store.slug}_${idx + 1}`, store.slug, p.name, p.desc, p.price, p.cat, p.img);
  });

  // 3. Inserir Zonas de Entrega
  insertZone.run(`z_${store.slug}_1`, store.slug, 'Centro / Bairro Principal', 5.00, 25.00, '25-35 min');
  insertZone.run(`z_${store.slug}_2`, store.slug, 'Bairros Vizinhos', 8.00, 35.00, '35-45 min');
  insertZone.run(`z_${store.slug}_3`, store.slug, 'Região Expandida / Periferia', 12.00, 50.00, '45-55 min');

  // 4. Inserir Motoboy
  insertDriver.run(
    `d_${store.slug}_1`,
    store.slug,
    'Carlos Eduardo (Entregador Parceiro)',
    '(11) 98765-1111',
    'Honda CG 160 Fan (ABC-4E29)',
    6.00,
    store.lat + 0.002,
    store.lng + 0.002
  );

  // 5. Inserir 10 Mesas no Salão
  for (let m = 1; m <= 10; m++) {
    const cap = m <= 3 ? 2 : m <= 7 ? 4 : m <= 9 ? 6 : 8;
    const tableName = m <= 6 ? `Mesa ${String(m).padStart(2, '0')}` : m <= 8 ? `Mesa ${String(m).padStart(2, '0')} (Varanda)` : `Mesa ${String(m).padStart(2, '0')} (Salão VIP)`;
    insertTable.run(`tbl_${store.slug}_${m}`, store.slug, m, tableName, cap);
  }

  // 6. Inserir Equipe & PINs (RBAC Comercial)
  insertUser.run(`usr_${store.slug}_1`, store.slug, 'Gerente Geral (Admin)', '1234', 'ADMIN');
  insertUser.run(`usr_${store.slug}_2`, store.slug, 'Operador de Caixa / PDV', '1111', 'CASHIER');
  insertUser.run(`usr_${store.slug}_3`, store.slug, 'Cozinha / KDS', '0000', 'KITCHEN');

  // 7. Inserir Cupom de Boas-Vindas
  insertCoupon.run(`cpn_${store.slug}_1`, store.slug, 'PRIMEIRACOMPRA');

  // 8. Inserir 2 Pedidos de Exemplo (para a tela da Cozinha já abrir viva durante a demonstração!)
  const item1 = store.products[0];
  const item2 = store.products[store.products.length - 1];
  
  const sampleItems1 = JSON.stringify([
    { id: `p_${store.slug}_1`, name: item1.name, price: item1.price, quantity: 1, notes: 'Sem cebola por favor' },
    { id: `p_${store.slug}_bebida`, name: item2.name, price: item2.price, quantity: 1 }
  ]);
  const sub1 = item1.price + item2.price;
  const tot1 = sub1 + 5.00;

  insertOrder.run(
    `ord_${store.slug}_101`,
    store.slug,
    101,
    'Mariana Ribeiro',
    '(11) 98765-8888',
    'Rua das Flores, 240, Apto 42',
    'Centro',
    '4321',
    sampleItems1,
    sub1,
    5.00,
    tot1,
    'PIX',
    'PAID',
    'PREPARING',
    'ONLINE',
    0,
    'DELIVERY',
    new Date(Date.now() - 12 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19)
  );

  const sampleItems2 = JSON.stringify([
    { id: `p_${store.slug}_1`, name: item1.name, price: item1.price, quantity: 2, notes: 'Bem caprichado!' }
  ]);
  const sub2 = item1.price * 2;
  const tot2 = sub2 + 8.00;

  insertOrder.run(
    `ord_${store.slug}_102`,
    store.slug,
    102,
    'Rodrigo Santos',
    '(11) 99123-4455',
    'Av. Central, 1500',
    'Bairro Novo',
    '9876',
    sampleItems2,
    sub2,
    8.00,
    tot2,
    'CARTAO',
    'PENDING',
    'NEW',
    'ONLINE',
    0,
    'DELIVERY',
    new Date(Date.now() - 3 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19)
  );

  console.log(`  ✓ [${store.segment}] ${store.name} -> Pronta com cardápio, 10 mesas, motoboy e pedidos vivos!`);
}

console.log('\n✅ TODAS AS 5 LOJAS VITRINE FORAM CRIADAS COM SUCESSO!\n');
console.log('--------------------------------------------------------------------------------------');
console.log('📌 LISTA DE VITRINES PARA VENDA PORTA A PORTA (LivreFood):');
console.log('--------------------------------------------------------------------------------------');
for (const s of showcaseStores) {
  console.log(`🍴 ${s.segment.toUpperCase()}:`);
  console.log(`   • Cardápio do Cliente:  http://localhost:3000/loja/${s.slug}`);
  console.log(`   • Painel KDS / Cozinha: http://localhost:3000/loja/${s.slug}/kds (Senha: 123456)`);
  console.log(`   • PINs de Teste:        Gerente [1234] | Caixa [1111] | Cozinha [0000]`);
  console.log('--------------------------------------------------------------------------------------');
}
