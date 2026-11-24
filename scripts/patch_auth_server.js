const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\server\\index.js';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Adicionar crypto e funções de hash logo no topo
const cryptoAnchor = "const http = require('node:http');";
const cryptoNew = `const http = require('node:http');
const crypto = require('node:crypto');

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password) + '_delivery_saas_salt').digest('hex');
}

function verifyPassword(password, storedHash) {
  if (!storedHash) return String(password) === '123456';
  return hashPassword(password) === storedHash;
}

// Map de sessões ativas
const activeSessions = new Map();`;
src = src.replace(cryptoAnchor, cryptoNew);

// 2. Adicionar migração de senha padrão para lojas já existentes
const migrationAnchor = `try { db.exec('ALTER TABLE products ADD COLUMN options_json TEXT;'); } catch (e) {}`;
const migrationNew = `${migrationAnchor}
try { db.exec(\`UPDATE tenants SET password_hash = '\${hashPassword("123456")}' WHERE password_hash IS NULL;\`); } catch (e) {}`;
src = src.replace(migrationAnchor, migrationNew);

// 3. Atualizar INSERT INTO tenants no register-tenant para salvar password_hash
const regInsertAnchor = `// 1. Inserir Loja no Banco Multi-Tenant
      db.prepare(\`
        INSERT INTO tenants (
          id, slug, name, phone, segment, plan_price, subscription_status,
          address, email, trial_ends_at, allow_pickup
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      \`).run(
        tenantId,
        slug,
        data.name.trim(),
        data.phone.trim(),
        data.segment || 'Pizzaria',
        149.00,
        'TRIAL',
        data.address || \`\${data.city || 'São Paulo'} - SP\`,
        data.email || '',
        trialEndsAt
      );`;

const regInsertNew = `// 1. Inserir Loja no Banco Multi-Tenant
      const passHash = data.password ? hashPassword(data.password) : hashPassword('123456');
      db.prepare(\`
        INSERT INTO tenants (
          id, slug, name, phone, segment, plan_price, subscription_status,
          address, email, trial_ends_at, allow_pickup, password_hash
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      \`).run(
        tenantId,
        slug,
        data.name.trim(),
        data.phone.trim(),
        data.segment || 'Pizzaria',
        149.00,
        'TRIAL',
        data.address || \`\${data.city || 'São Paulo'} - SP\`,
        data.email || '',
        trialEndsAt,
        passHash
      );`;
src = src.replace(regInsertAnchor, regInsertNew);

// 4. Inserir POST /api/auth/login antes de POST /api/auth/register-tenant
const loginRouteAnchor = `// POST /api/auth/register-tenant (Criação automática de restaurante com Trial de 14 dias)`;
const loginRouteNew = `// POST /api/auth/login (Autenticação do Lojista com Senha)
  if (pathname === '/api/auth/login' && method === 'POST') {
    try {
      const data = await parseJsonBody(req);
      const term = (data.emailOrSlug || '').trim().toLowerCase();
      const password = String(data.password || '');

      if (!term || !password) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe seu e-mail ou link da loja e sua senha.' }));
        return;
      }

      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ? OR LOWER(email) = ?').get(term, term);
      if (!tenant) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nenhum restaurante encontrado com este link ou e-mail.' }));
        return;
      }

      if (!verifyPassword(password, tenant.password_hash)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Senha incorreta. Tente novamente.' }));
        return;
      }

      const token = 'tok_' + crypto.randomBytes(16).toString('hex');
      activeSessions.set(token, { slug: tenant.slug, name: tenant.name, loggedAt: Date.now() });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        token,
        redirect: \`/loja/\${tenant.slug}/kds\`,
        tenant: {
          slug: tenant.slug,
          name: tenant.name,
          email: tenant.email,
          subscription_status: tenant.subscription_status
        }
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro no login: ' + err.message }));
    }
    return;
  }

  // POST /api/auth/register-tenant (Criação automática de restaurante com Trial de 14 dias)`;
src = src.replace(loginRouteAnchor, loginRouteNew);

// 5. Servir /login no roteador estático
const serveLoginAnchor = `if (pathname === '/cadastrar' || pathname === '/onboarding' || pathname === '/criar-conta') {
    serveHtml(path.join(ROOT_DIR, 'public', 'cadastrar.html'));
    return;
  }`;

const serveLoginNew = `if (pathname === '/login' || pathname === '/entrar') {
    serveHtml(path.join(ROOT_DIR, 'public', 'login.html'));
    return;
  }

  if (pathname === '/cadastrar' || pathname === '/onboarding' || pathname === '/criar-conta') {
    serveHtml(path.join(ROOT_DIR, 'public', 'cadastrar.html'));
    return;
  }`;
src = src.replace(serveLoginAnchor, serveLoginNew);

fs.writeFileSync(filePath, src, 'utf8');
console.log('Server patched with Authentication! Lines:', src.split('\n').length);
