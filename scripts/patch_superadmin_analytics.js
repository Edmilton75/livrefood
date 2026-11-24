const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\server\\index.js';
let src = fs.readFileSync(filePath, 'utf8');

const targetOldTenantsRoute = `  if (pathname === '/api/tenants' && method === 'GET') {
    const tenants = db.prepare('SELECT * FROM tenants ORDER BY created_at DESC').all();
    const totalStores = tenants.length;
    const activeStores = tenants.filter(t => t.subscription_status === 'ACTIVE').length;
    const mrr = tenants
      .filter(t => t.subscription_status === 'ACTIVE')
      .reduce((acc, t) => acc + (t.plan_price || 0), 0);
    const totalOrders = db.prepare('SELECT COUNT(*) as count FROM orders').get().count;

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      metrics: { totalStores, activeStores, mrr, totalOrders },
      tenants
    }));
    return;
  }`;

const newTenantsRoute = `  if (pathname === '/api/tenants' && method === 'GET') {
    const tenants = db.prepare('SELECT * FROM tenants ORDER BY created_at DESC').all();
    const totalStores = tenants.length;
    const activeStores = tenants.filter(t => t.subscription_status === 'ACTIVE').length;
    const trialStores = tenants.filter(t => t.subscription_status === 'TRIAL').length;
    const suspendedStores = tenants.filter(t => t.subscription_status === 'SUSPENDED').length;

    const mrr = tenants
      .filter(t => t.subscription_status === 'ACTIVE')
      .reduce((acc, t) => acc + (t.plan_price || 0), 0);

    // Estatísticas de pedidos agrupadas por loja
    const orderStats = db.prepare(\`
      SELECT 
        tenant_slug, 
        COUNT(*) as order_count, 
        COALESCE(SUM(total), 0) as total_gmv,
        MAX(created_at) as last_order_at
      FROM orders 
      GROUP BY tenant_slug
    \`).all();

    const statsMap = new Map();
    orderStats.forEach(s => statsMap.set(s.tenant_slug, s));

    const enrichedTenants = tenants.map(t => {
      const stat = statsMap.get(t.slug) || { order_count: 0, total_gmv: 0, last_order_at: null };
      return {
        ...t,
        order_count: stat.order_count,
        total_gmv: Number(Number(stat.total_gmv).toFixed(2)),
        last_order_at: stat.last_order_at
      };
    });

    const totalOrdersRow = db.prepare('SELECT COUNT(*) as count, COALESCE(SUM(total), 0) as total_gmv FROM orders').get();
    const totalOrders = totalOrdersRow.count;
    const totalGmv = Number(Number(totalOrdersRow.total_gmv).toFixed(2));
    const ifoodSavings = Number((totalGmv * 0.20).toFixed(2)); // Média de 20% do iFood economizada
    const averageTicket = totalOrders > 0 ? Number((totalGmv / totalOrders).toFixed(2)) : 0;

    // Top 10 lojas por GMV
    const topTenants = [...enrichedTenants]
      .filter(t => t.order_count > 0)
      .sort((a, b) => b.total_gmv - a.total_gmv)
      .slice(0, 10);

    // Distribuição por segmento
    const segmentMap = {};
    enrichedTenants.forEach(t => {
      const seg = t.segment || 'Outros';
      if (!segmentMap[seg]) segmentMap[seg] = { count: 0, gmv: 0, orders: 0 };
      segmentMap[seg].count += 1;
      segmentMap[seg].gmv += t.total_gmv;
      segmentMap[seg].orders += t.order_count;
    });

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      metrics: { 
        totalStores, 
        activeStores, 
        trialStores,
        suspendedStores,
        mrr, 
        totalOrders,
        totalGmv,
        ifoodSavings,
        averageTicket
      },
      tenants: enrichedTenants,
      topTenants,
      segmentDistribution: segmentMap
    }));
    return;
  }`;

if (!src.includes(targetOldTenantsRoute)) {
  console.error("targetOldTenantsRoute not found!");
  process.exit(1);
}

src = src.replace(targetOldTenantsRoute, newTenantsRoute);
fs.writeFileSync(filePath, src, 'utf8');
console.log("server/index.js enriched with Master Analytics!");
