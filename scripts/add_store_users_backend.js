const fs = require('fs');
const path = require('path');

const serverFile = path.join(__dirname, '..', 'server', 'index.js');
let content = fs.readFileSync(serverFile, 'utf8');

// 1. Add schema for store_users
const targetMigration = 'CREATE TABLE IF NOT EXISTS webhook_logs (';
const newUsersTable = `CREATE TABLE IF NOT EXISTS store_users (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    name TEXT NOT NULL,
    pin TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'CASHIER',
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS webhook_logs (`;

if (!content.includes('CREATE TABLE IF NOT EXISTS store_users')) {
  content = content.replace(targetMigration, newUsersTable);
  console.log('Added store_users table schema.');
}

// 2. Add seeding for default users if none exist for a tenant
const targetSeed = `// Iniciar servidor`;
const seedCode = `// Garantir usuários padrão por loja (Gerente, Caixa, Cozinha)
try {
  const allTenants = db.prepare('SELECT slug FROM tenants').all();
  allTenants.forEach(t => {
    const existing = db.prepare('SELECT COUNT(*) as count FROM store_users WHERE tenant_slug = ?').get(t.slug);
    if (existing.count === 0) {
      db.prepare(\`
        INSERT INTO store_users (id, tenant_slug, name, pin, role, is_active) VALUES
        ('usr_\${t.slug}_admin', ?, 'Gerente Geral', '1234', 'ADMIN', 1),
        ('usr_\${t.slug}_cashier', ?, 'Operador de Caixa', '1111', 'CASHIER', 1),
        ('usr_\${t.slug}_kitchen', ?, 'Cozinha / KDS', '0000', 'KITCHEN', 1)
      \`).run(t.slug, t.slug, t.slug);
    }
  });
} catch (e) {
  console.error('Erro ao semear usuários:', e.message);
}

// Iniciar servidor`;

if (!content.includes('Garantir usuários padrão por loja')) {
  content = content.replace(targetSeed, seedCode);
  console.log('Added auto-seeding for default store_users.');
}

// 3. Add Store Users Endpoints
const targetEndpointsMarker = '  // =========================================================================\n  // HUB DE INTEGRAÇÕES PDV & OPEN API V1';
const usersEndpointsCode = `  // =========================================================================
  // GESTÃO DE EQUIPE & OPERADORES DA LOJA (RBAC)
  // =========================================================================

  // GET /api/:slug/users (Listar operadores da loja)
  const getUsersMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/users$/);
  if (getUsersMatch && method === 'GET') {
    const slug = getUsersMatch[1];
    const users = db.prepare('SELECT id, tenant_slug, name, pin, role, is_active, created_at FROM store_users WHERE tenant_slug = ? ORDER BY role, name').all(slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(users));
    return;
  }

  // POST /api/:slug/users (Criar novo operador)
  if (getUsersMatch && method === 'POST') {
    try {
      const slug = getUsersMatch[1];
      const data = await parseJsonBody(req);
      if (!data.name || !data.pin) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nome e PIN são obrigatórios.' }));
        return;
      }

      // Verificar se PIN já existe na mesma loja
      const existingPin = db.prepare('SELECT id FROM store_users WHERE tenant_slug = ? AND pin = ?').get(slug, String(data.pin).trim());
      if (existingPin) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Este PIN já está sendo usado por outro operador desta loja.' }));
        return;
      }

      const id = 'usr_' + Date.now();
      const role = data.role || 'CASHIER';
      db.prepare(\`
        INSERT INTO store_users (id, tenant_slug, name, pin, role, is_active)
        VALUES (?, ?, ?, ?, ?, 1)
      \`).run(id, slug, data.name.trim(), String(data.pin).trim(), role);

      const created = db.prepare('SELECT id, tenant_slug, name, pin, role, is_active FROM store_users WHERE id = ?').get(id);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, user: created }));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // PATCH /api/:slug/users/:id (Editar operador)
  const userSingleMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/users\\/([^/]+)$/);
  if (userSingleMatch && method === 'PATCH') {
    try {
      const slug = userSingleMatch[1];
      const userId = userSingleMatch[2];
      const data = await parseJsonBody(req);

      const currentUser = db.prepare('SELECT * FROM store_users WHERE id = ? AND tenant_slug = ?').get(userId, slug);
      if (!currentUser) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Operador não encontrado.' }));
        return;
      }

      const name = data.name !== undefined ? data.name.trim() : currentUser.name;
      const pin = data.pin !== undefined ? String(data.pin).trim() : currentUser.pin;
      const role = data.role !== undefined ? data.role : currentUser.role;
      const isActive = data.is_active !== undefined ? (data.is_active ? 1 : 0) : currentUser.is_active;

      db.prepare(\`
        UPDATE store_users SET name = ?, pin = ?, role = ?, is_active = ?
        WHERE id = ? AND tenant_slug = ?
      \`).run(name, pin, role, isActive, userId, slug);

      const updated = db.prepare('SELECT id, tenant_slug, name, pin, role, is_active FROM store_users WHERE id = ?').get(userId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, user: updated }));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // DELETE /api/:slug/users/:id (Excluir operador)
  if (userSingleMatch && method === 'DELETE') {
    const slug = userSingleMatch[1];
    const userId = userSingleMatch[2];

    const adminCount = db.prepare("SELECT COUNT(*) as count FROM store_users WHERE tenant_slug = ? AND role = 'ADMIN'").get(slug).count;
    const userToDelete = db.prepare('SELECT * FROM store_users WHERE id = ? AND tenant_slug = ?').get(userId, slug);

    if (userToDelete && userToDelete.role === 'ADMIN' && adminCount <= 1) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Não é possível excluir o único Administrador da loja.' }));
      return;
    }

    db.prepare('DELETE FROM store_users WHERE id = ? AND tenant_slug = ?').run(userId, slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Operador excluído com sucesso.' }));
    return;
  }

  // POST /api/:slug/users/switch-pin (Validação rápida de PIN para troca de operador)
  const switchPinMatch = pathname.match(/^\\/api\\/([a-z0-9-]+)\\/users\\/switch-pin$/);
  if (switchPinMatch && method === 'POST') {
    try {
      const slug = switchPinMatch[1];
      const data = await parseJsonBody(req);
      const pin = String(data.pin || '').trim();

      const user = db.prepare('SELECT id, tenant_slug, name, role, is_active FROM store_users WHERE tenant_slug = ? AND pin = ? AND is_active = 1').get(slug, pin);
      if (user) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, user }));
      } else {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'PIN incorreto ou operador inativo.' }));
      }
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // =========================================================================
  // HUB DE INTEGRAÇÕES PDV & OPEN API V1`;

if (!content.includes('GESTÃO DE EQUIPE & OPERADORES DA LOJA (RBAC)')) {
  content = content.replace(targetEndpointsMarker, usersEndpointsCode);
  console.log('Inserted store users endpoints.');
}

fs.writeFileSync(serverFile, content, 'utf8');
console.log('Successfully updated server/index.js with store_users system!');
