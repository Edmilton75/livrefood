const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');

// Carregar .env local automaticamente (sem sobrescrever variáveis já definidas no ambiente)
(() => {
  try {
    const envPath = path.join(__dirname, '..', '.env');
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (e) {}
})();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash) {
    // Em produção, nunca aceitar senha padrão sem hash gravado
    return process.env.NODE_ENV !== 'production' && String(password) === '123456';
  }
  const str = String(storedHash);
  if (str.startsWith('scrypt$')) {
    const parts = str.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  // Retrocompatibilidade com hashes SHA-256 legados
  const legacyHex = crypto.createHash('sha256').update(String(password) + '_delivery_saas_salt').digest('hex');
  const a = Buffer.from(legacyHex, 'utf8');
  const b = Buffer.from(str, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Map de sessões em memória (cache sincronizado com SQLite)
const activeSessions = new Map();
const customerOtpStore = new Map(); // phone -> { code, name, expiresAt }
const tenantResetStore = new Map(); // slug -> { code, expiresAt, attempts }
const rateLimitStore = new Map(); // key -> { count, resetAt }
const geoCache = new Map(); // cacheKey -> { data, expiresAt }
const asaas = require('./asaas');
const whatsapp = require('./whatsapp');

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = process.env.PORT || 3000;

function getPublicBaseUrl(req) {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() || (IS_PROD ? 'https' : 'http');
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host || process.env.DOMAIN || `localhost:${PORT}`;
  return `${proto}://${host}`;
}
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'delivery.db');

// Garantir que o diretório do banco de dados e uploads existam (persistência local / Cloudflare Tunnel / Docker)
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const UPLOADS_DIR = process.env.UPLOADS_DIR || (process.env.DB_PATH ? path.join(dbDir, 'uploads') : path.join(__dirname, 'uploads'));
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const PLAN_PRICING = {
  START: { monthly: 79.00, yearly: 708.00, name: 'Start' },
  PRO: { monthly: 149.00, yearly: 1188.00, name: 'Pro' },
  ENTERPRISE: { monthly: 249.00, yearly: 2148.00, name: 'Enterprise VIP' }
};

function sanitizeImageUrl(url, fallback = null) {
  if (url === undefined || url === null) return fallback;
  const trimmed = String(url).trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/uploads/') || /^https?:\/\//i.test(trimmed)) {
    return trimmed.slice(0, 1000);
  }
  const err = new Error('URL de imagem inválida. Use envio de arquivo ou link http(s)://');
  err.statusCode = 400;
  throw err;
}

function saveUploadedImage({ dataUrl, prefix = 'img' }) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    const err = new Error('Arquivo inválido. Envie uma imagem PNG, JPG, WEBP ou GIF.');
    err.statusCode = 400;
    throw err;
  }
  const match = dataUrl.match(/^data:image\/([a-z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    const err = new Error('Formato de imagem inválido (esperado base64 PNG, JPG, WEBP ou GIF).');
    err.statusCode = 400;
    throw err;
  }
  const subtype = match[1].toLowerCase();
  if (subtype.includes('svg')) {
    const err = new Error('Imagens SVG não são permitidas por segurança. Use PNG, JPG ou WEBP.');
    err.statusCode = 400;
    throw err;
  }
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buf || buf.length === 0) {
    const err = new Error('Imagem vazia.');
    err.statusCode = 400;
    throw err;
  }
  if (buf.length > 3 * 1024 * 1024) {
    const err = new Error('Imagem muito grande (máximo 3 MB).');
    err.statusCode = 413;
    throw err;
  }

  // Verificar magic bytes reais do arquivo (não confiar apenas no MIME declarado)
  let ext = null;
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
    ext = 'png';
  } else if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
    ext = 'jpg';
  } else if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    ext = 'webp';
  } else if (buf.length >= 4 && buf.slice(0, 4).toString('ascii') === 'GIF8') {
    ext = 'gif';
  }

  if (!ext) {
    const err = new Error('Arquivo não reconhecido como imagem válida (PNG, JPG, WEBP ou GIF).');
    err.statusCode = 400;
    throw err;
  }

  const safePrefix = String(prefix || 'img').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'img';
  const fileName = `${safePrefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, fileName);
  fs.writeFileSync(fullPath, buf);
  return { url: `/uploads/${fileName}`, fileName, bytes: buf.length, ext };
}

// 1. Inicializar Banco de Dados SQLite Multi-Tenant
const db = new DatabaseSync(DB_PATH);

// Configurações de Produção: WAL (Write-Ahead Logging) para alta concorrência sem bloqueios
try {
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
} catch (e) {
  console.warn('Aviso PRAGMA SQLite:', e.message);
}

db.exec(`
  CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    segment TEXT DEFAULT 'Pizzaria',
    plan_price REAL DEFAULT 169.00,
    subscription_status TEXT DEFAULT 'ACTIVE',
    logo_url TEXT,
    banner_url TEXT,
    address TEXT,
    lat REAL DEFAULT -23.55052,
    lng REAL DEFAULT -46.633308,
    asaas_api_key TEXT,
    asaas_wallet_id TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    category TEXT NOT NULL,
    image_url TEXT,
    is_paused INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS drivers (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    vehicle TEXT,
    fee_per_delivery REAL DEFAULT 6.00,
    status TEXT DEFAULT 'AVAILABLE',
    lat REAL DEFAULT -23.55052,
    lng REAL DEFAULT -46.633308
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    order_number INTEGER,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_address TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    items_json TEXT NOT NULL,
    subtotal REAL NOT NULL,
    delivery_fee REAL NOT NULL,
    total REAL NOT NULL,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL,
    status TEXT NOT NULL,
    pin_code TEXT NOT NULL,
    driver_id TEXT,
    route_stop INTEGER DEFAULT 0,
    lat REAL,
    lng REAL,
    payment_id TEXT,
    pix_payload TEXT,
    pix_qrcode_url TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(driver_id) REFERENCES drivers(id)
  );

  CREATE TABLE IF NOT EXISTS delivery_zones (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    name TEXT NOT NULL,
    fee REAL NOT NULL DEFAULT 5.00,
    min_order REAL NOT NULL DEFAULT 20.00,
    estimated_time TEXT DEFAULT '30-45 min',
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(tenant_slug) REFERENCES tenants(slug)
  );

  CREATE TABLE IF NOT EXISTS neighborhood_geo_cache (
    region_key TEXT PRIMARY KEY,
    neighborhoods_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

// Garantir colunas novas com migrações seguras
try { db.exec('ALTER TABLE tenants ADD COLUMN lat REAL DEFAULT -23.55052;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN lng REAL DEFAULT -46.633308;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN asaas_api_key TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN asaas_wallet_id TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN trial_ends_at TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN email TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN password_hash TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN allow_pickup INTEGER DEFAULT 1;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN cpf_cnpj TEXT;'); } catch (e) {}
try { db.exec("ALTER TABLE tenants ADD COLUMN theme_id TEXT DEFAULT 'ruby_ifood';"); } catch (e) {}
try { db.exec('ALTER TABLE delivery_zones ADD COLUMN radius_km REAL;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN rating INTEGER;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN rating_comment TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN rated_at TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE drivers ADD COLUMN fee_per_delivery REAL DEFAULT 6.00;'); } catch (e) {}
try { db.exec('ALTER TABLE drivers ADD COLUMN lat REAL DEFAULT -23.55052;'); } catch (e) {}
try { db.exec('ALTER TABLE drivers ADD COLUMN lng REAL DEFAULT -46.633308;'); } catch (e) {}
try { db.exec('ALTER TABLE drivers ADD COLUMN pin_hash TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN lat REAL;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN lng REAL;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN payment_id TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN pix_payload TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN pix_qrcode_url TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN delivery_mode TEXT DEFAULT "DELIVERY";'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN discount REAL DEFAULT 0.00;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN coupon_code TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN subscription_id TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN subscription_cycle TEXT DEFAULT "MONTHLY";'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN subscription_billing_type TEXT DEFAULT "PIX";'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN subscription_payment_id TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN subscription_paid_at TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE products ADD COLUMN options_json TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN order_source TEXT DEFAULT "ONLINE";'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN table_number TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN change_for REAL;'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN notes TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN api_key TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN webhook_url TEXT;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN webhook_events TEXT DEFAULT "order.created,order.status_updated";'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN webhook_secret TEXT;'); } catch (e) {}
try { db.exec("UPDATE tenants SET api_key = 'sk_live_' || hex(randomblob(16)) WHERE api_key IS NULL;"); } catch (e) {}
try { db.exec("UPDATE tenants SET webhook_secret = 'whsec_' || hex(randomblob(12)) WHERE webhook_secret IS NULL;"); } catch (e) {}
try { db.exec("ALTER TABLE tenants ADD COLUMN plan_tier TEXT DEFAULT 'PRO';"); } catch (e) {}
try { db.exec("UPDATE tenants SET plan_tier = 'PRO' WHERE plan_tier IS NULL;"); } catch (e) {}

db.exec(`
  CREATE TABLE IF NOT EXISTS store_users (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    name TEXT NOT NULL,
    pin TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'CASHIER',
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS webhook_logs (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    event TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    target_url TEXT NOT NULL,
    response_status INTEGER,
    response_body TEXT,
    error_message TEXT,
    sent_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS dining_tables (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    table_number INTEGER NOT NULL,
    name TEXT,
    capacity INTEGER DEFAULT 4,
    status TEXT NOT NULL DEFAULT 'AVAILABLE',
    customer_name TEXT,
    people_count INTEGER DEFAULT 2,
    waiter_name TEXT,
    opened_at TEXT,
    total_amount REAL DEFAULT 0.00,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS cash_shifts (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    shift_number INTEGER NOT NULL,
    opened_by TEXT NOT NULL,
    closed_by TEXT,
    opened_at TEXT DEFAULT CURRENT_TIMESTAMP,
    closed_at TEXT,
    initial_balance REAL NOT NULL DEFAULT 0.00,
    expected_cash REAL DEFAULT 0.00,
    final_cash_counted REAL DEFAULT 0.00,
    final_credit_counted REAL DEFAULT 0.00,
    final_debit_counted REAL DEFAULT 0.00,
    final_pix_counted REAL DEFAULT 0.00,
    difference_cash REAL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'OPEN',
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS cash_movements (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    shift_id TEXT NOT NULL,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    reason TEXT NOT NULL,
    operator_name TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(shift_id) REFERENCES cash_shifts(id)
  );
`);
try { db.exec("ALTER TABLE orders ADD COLUMN table_number INTEGER DEFAULT 0;"); } catch (e) {}
try { db.exec("ALTER TABLE orders ADD COLUMN order_type TEXT DEFAULT 'DELIVERY';"); } catch (e) {}

if (!IS_PROD) {
  try { db.exec(`UPDATE tenants SET password_hash = '${hashPassword("123456")}' WHERE password_hash IS NULL;`); } catch (e) {}
}

// Migração segura: converter PINs em texto plano de store_users para scrypt
try {
  const plainPinUsers = db.prepare("SELECT id, pin FROM store_users WHERE pin IS NOT NULL AND pin NOT LIKE 'scrypt$%'").all();
  for (const u of plainPinUsers) {
    db.prepare('UPDATE store_users SET pin = ? WHERE id = ?').run(hashPassword(String(u.pin).trim()), u.id);
  }
} catch (e) {}

// Migração segura: inicializar PIN padrão '1234' para entregadores sem pin_hash apenas fora de produção
if (!IS_PROD) {
  try {
    const defaultDriverHash = hashPassword('1234');
    db.prepare("UPDATE drivers SET pin_hash = ? WHERE pin_hash IS NULL OR pin_hash = ''").run(defaultDriverHash);
  } catch (e) {}
}

// ─── NOVAS TABELAS: Cupons + Horários de Funcionamento ───
db.exec(`
  CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    code TEXT NOT NULL,
    discount_type TEXT NOT NULL DEFAULT 'PERCENT',
    discount_value REAL NOT NULL DEFAULT 10,
    min_order REAL DEFAULT 0,
    max_uses INTEGER DEFAULT 100,
    times_used INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    expires_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(tenant_slug) REFERENCES tenants(slug)
  );
  CREATE TABLE IF NOT EXISTS business_hours (
    id TEXT PRIMARY KEY,
    tenant_slug TEXT NOT NULL,
    day_of_week INTEGER NOT NULL,
    open_time TEXT NOT NULL DEFAULT '09:00',
    close_time TEXT NOT NULL DEFAULT '23:00',
    is_active INTEGER DEFAULT 1,
    FOREIGN KEY(tenant_slug) REFERENCES tenants(slug)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    slug TEXT,
    subject TEXT,
    role TEXT DEFAULT 'ADMIN',
    store_user_id TEXT,
    expires_at INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// Migração: coluna is_open, cep para tenants e role/store_user_id para sessions
try { db.exec('ALTER TABLE tenants ADD COLUMN is_open INTEGER DEFAULT 1;'); } catch (e) {}
try { db.exec('ALTER TABLE tenants ADD COLUMN cep TEXT;'); } catch (e) {}
try { db.exec("ALTER TABLE sessions ADD COLUMN role TEXT DEFAULT 'ADMIN';"); } catch (e) {}
try { db.exec('ALTER TABLE sessions ADD COLUMN store_user_id TEXT;'); } catch (e) {}
try { db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()); } catch (e) {}

function getClientIp(req) {
  const cfIp = req.headers['cf-connecting-ip'];
  if (cfIp) return String(cfIp).split(',')[0].trim();
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  const xri = req.headers['x-real-ip'];
  if (xri) return String(xri).trim();
  return req.socket?.remoteAddress || 'local';
}

function checkRateLimit(bucket, ip, maxRequests, windowMs) {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  const rec = rateLimitStore.get(key);
  if (!rec || now > rec.resetAt) {
    if (rateLimitStore.size > 5000) {
      for (const [k, v] of rateLimitStore) {
        if (now > v.resetAt) rateLimitStore.delete(k);
      }
    }
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  rec.count += 1;
  return rec.count <= maxRequests;
}

function sendRateLimited(res) {
  res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
  res.end(JSON.stringify({ error: 'Muitas tentativas. Aguarde alguns instantes e tente novamente.' }));
}

function createSession({ type, slug = null, subject = null, role = 'ADMIN', storeUserId = null, ttlMs = 7 * 24 * 3600 * 1000 }) {
  const prefix = type === 'SUPERADMIN' ? 'sa_' : type === 'CUSTOMER' ? 'cust_' : type === 'DRIVER' ? 'drv_' : 'tok_';
  const token = prefix + crypto.randomBytes(24).toString('hex');
  const expiresAt = Date.now() + ttlMs;
  db.prepare('INSERT INTO sessions (token, type, slug, subject, role, store_user_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    token, type, slug, subject, role, storeUserId, expiresAt
  );
  const sess = { token, type, slug, subject, role, storeUserId, expiresAt, loggedAt: Date.now() };
  activeSessions.set(token, sess);
  return sess;
}

function extractBearerToken(req) {
  const auth = String(req.headers['authorization'] || '');
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  if (req.headers['x-auth-token']) return String(req.headers['x-auth-token']).trim();
  return null;
}

function getSessionFromReq(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  let sess = activeSessions.get(token);
  if (!sess) {
    const row = db.prepare('SELECT token, type, slug, subject, role, store_user_id, expires_at FROM sessions WHERE token = ?').get(token);
    if (!row) return null;
    sess = {
      token: row.token,
      type: row.type,
      slug: row.slug,
      subject: row.subject,
      role: row.role || 'ADMIN',
      storeUserId: row.store_user_id || null,
      expiresAt: row.expires_at
    };
    activeSessions.set(token, sess);
  }
  if (Date.now() > sess.expiresAt) {
    activeSessions.delete(token);
    try { db.prepare('DELETE FROM sessions WHERE token = ?').run(token); } catch (e) {}
    return null;
  }
  return sess;
}

function requireSuperAdmin(req, res) {
  const sess = getSessionFromReq(req);
  if (!sess || sess.type !== 'SUPERADMIN') {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Autenticação de SuperAdmin obrigatória.' }));
    return null;
  }
  return sess;
}

function requireTenantAuth(req, res, targetSlug = null, allowedRoles = null) {
  const sess = getSessionFromReq(req);
  if (!sess) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Sessão expirada ou não autenticada. Faça login novamente.' }));
    return null;
  }
  if (sess.type === 'SUPERADMIN') return sess;
  if (sess.type === 'TENANT' && (!targetSlug || sess.slug === targetSlug)) {
    if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
      const userRole = String(sess.role || 'ADMIN').toUpperCase();
      if (!allowedRoles.includes(userRole)) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Permissão insuficiente para esta operação.' }));
        return null;
      }
    }
    return sess;
  }
  res.writeHead(403, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Acesso negado para esta loja.' }));
  return null;
}

function requireDriverOrTenantAuth(req, res, targetSlug = null) {
  const sess = getSessionFromReq(req);
  if (!sess) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Autenticação do entregador ou loja obrigatória.' }));
    return null;
  }
  if (sess.type === 'SUPERADMIN') return sess;
  if ((sess.type === 'TENANT' || sess.type === 'DRIVER') && (!targetSlug || sess.slug === targetSlug)) {
    return sess;
  }
  res.writeHead(403, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Acesso negado para esta loja.' }));
  return null;
}

function sanitizeTenant(t, { includeEmail = false } = {}) {
  if (!t) return null;
  const {
    password_hash, api_key, webhook_secret, asaas_api_key, asaas_wallet_id, email,
    ...safe
  } = t;
  if (includeEmail && email) safe.email = email;
  if (!safe.plan_tier) safe.plan_tier = 'PRO';
  if (!safe.theme_id) safe.theme_id = 'ruby_ifood';
  return safe;
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return '*****-' + digits.slice(-4);
}

function safeCompareSecret(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getSaoPauloNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hh = map.hour === '24' ? '00' : String(map.hour || '00').padStart(2, '0');
  const mm = String(map.minute || '00').padStart(2, '0');
  return {
    dayOfWeek: dayMap[map.weekday] ?? new Date().getDay(),
    currentTime: `${hh}:${mm}`
  };
}

function isWithinHours(currentTime, openTime, closeTime) {
  if (!openTime || !closeTime) return true;
  if (openTime <= closeTime) {
    return currentTime >= openTime && currentTime <= closeTime;
  }
  return currentTime >= openTime || currentTime <= closeTime;
}

function getAuthoritativeOptionGroups(product) {
  if (product && product.options_json) {
    try {
      const parsed = typeof product.options_json === 'string' ? JSON.parse(product.options_json) : product.options_json;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (e) {}
  }
  const cat = String(product?.category || '').toLowerCase();
  const nm = String(product?.name || '').toLowerCase();
  if (cat.includes('burger') || cat.includes('hambur') || cat.includes('lanche')) {
    return [
      { id: 'meat_point', name: 'Ponto da Carne', items: [{ id: 'mp_1', name: 'Ao Ponto (Suculento)', price: 0 }, { id: 'mp_2', name: 'Bem Passado', price: 0 }, { id: 'mp_3', name: 'Mal Passado', price: 0 }] },
      { id: 'addons', name: 'Turbine seu Lanche (Adicionais)', items: [{ id: 'ad_1', name: 'Bacon Crocante Extra', price: 5.00 }, { id: 'ad_2', name: 'Queijo Cheddar Extra', price: 4.50 }, { id: 'ad_3', name: 'Maionese Verde da Casa', price: 3.00 }, { id: 'ad_4', name: 'Cebola Caramelizada', price: 3.50 }] }
    ];
  }
  if (cat.includes('pizza')) {
    return [
      { id: 'borda', name: 'Borda Recheada', items: [{ id: 'b_0', name: 'Sem borda recheada', price: 0 }, { id: 'b_1', name: 'Borda de Catupiry Original', price: 10.00 }, { id: 'b_2', name: 'Borda de Cheddar Cremoso', price: 10.00 }, { id: 'b_3', name: 'Borda de Chocolate ao Leite', price: 12.00 }] },
      { id: 'adicionais_pizza', name: 'Adicionais Especiais', items: [{ id: 'ap_1', name: 'Bacon Fatiado Extra', price: 6.00 }, { id: 'ap_2', name: 'Alho Frito Dourado', price: 4.00 }, { id: 'ap_3', name: 'Mussarela Dupla', price: 8.00 }] }
    ];
  }
  if (cat.includes('açaí') || cat.includes('acai')) {
    return [
      { id: 'frutas', name: 'Escolha suas Frutas', items: [{ id: 'f_1', name: 'Banana Fatiada', price: 0 }, { id: 'f_2', name: 'Morango Fresco', price: 3.00 }, { id: 'f_3', name: 'Kiwi', price: 3.00 }] },
      { id: 'caldas', name: 'Acompanhamentos & Caldas', items: [{ id: 'c_1', name: 'Leite Ninho em Pó', price: 0 }, { id: 'c_2', name: 'Leite Condensado', price: 0 }, { id: 'c_3', name: 'Nutella Pura Extra', price: 5.00 }, { id: 'c_4', name: 'Paçoca Rolha', price: 0 }] }
    ];
  }
  if (cat.includes('bebida') || cat.includes('refri') || cat.includes('suco') || nm.includes('coca') || nm.includes('guaran') || nm.includes('água') || nm.includes('agua') || nm.includes('cerveja') || nm.includes('milk')) {
    return [];
  }
  return [
    { id: 'obs_extras', name: 'Acompanhamentos Opcionais', items: [{ id: 'ge_2', name: 'Sachês de Molho Extra', price: 1.50 }] }
  ];
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

// Geocodificação automática via ViaCEP + Nominatim (OpenStreetMap) com cache 24h e timeout de 3.5s
async function geocodeAddressOrCep({ cep = '', address = '' }) {
  const cleanCep = String(cep || '').replace(/\D/g, '');
  let resolvedAddress = String(address || '').trim();
  const cacheKey = cleanCep.length === 8 ? `cep:${cleanCep}` : `addr:${resolvedAddress.toLowerCase()}`;
  if (cacheKey !== 'addr:') {
    const cached = geoCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return { ...cached.data, address: resolvedAddress || cached.data.address };
    }
  }

  let queryForMap = resolvedAddress;

  if (cleanCep.length === 8) {
    try {
      const viaRes = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`, {
        signal: AbortSignal.timeout(3500)
      });
      if (viaRes.ok) {
        const via = await viaRes.json();
        if (!via.erro) {
          const cepFormatted = [via.logradouro, via.bairro, `${via.localidade} - ${via.uf}`].filter(Boolean).join(', ');
          if (!resolvedAddress) resolvedAddress = cepFormatted;
          queryForMap = `${via.logradouro || ''}, ${via.localidade}, ${via.uf}, Brasil`.replace(/^,\s*/, '');
        }
      }
    } catch (e) {}
  }

  let lat = null;
  let lng = null;
  if (queryForMap) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(queryForMap)}`;
      const geoRes = await fetch(url, {
        headers: { 'User-Agent': 'LivreFood-DeliverySaaS/1.0' },
        signal: AbortSignal.timeout(3500)
      });
      if (geoRes.ok) {
        const list = await geoRes.json();
        if (Array.isArray(list) && list.length > 0) {
          lat = parseFloat(list[0].lat);
          lng = parseFloat(list[0].lon);
        }
      }
    } catch (e) {}
  }

  const out = {
    cep: cleanCep ? `${cleanCep.slice(0, 5)}-${cleanCep.slice(5)}` : '',
    address: resolvedAddress,
    lat,
    lng
  };

  if (out.lat !== null && out.lng !== null && cacheKey !== 'addr:') {
    if (geoCache.size > 1000) geoCache.clear();
    geoCache.set(cacheKey, { data: out, expiresAt: Date.now() + 24 * 3600 * 1000 });
  }

  return out;
}

// Índices compostos de performance para eliminar SCAN e TEMP B-TREE nas consultas multi-tenant
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_orders_tenant_created ON orders(tenant_slug, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_orders_tenant_driver_status ON orders(tenant_slug, driver_id, status);
  CREATE INDEX IF NOT EXISTS idx_orders_tenant_table ON orders(tenant_slug, table_number, status, payment_status);
  CREATE INDEX IF NOT EXISTS idx_orders_payment_id ON orders(payment_id);
  CREATE INDEX IF NOT EXISTS idx_products_tenant_cat ON products(tenant_slug, category, name);
  CREATE INDEX IF NOT EXISTS idx_delivery_zones_tenant_fee ON delivery_zones(tenant_slug, fee);
  CREATE INDEX IF NOT EXISTS idx_dining_tables_tenant_num ON dining_tables(tenant_slug, table_number);
  CREATE INDEX IF NOT EXISTS idx_drivers_tenant ON drivers(tenant_slug, name);
  CREATE INDEX IF NOT EXISTS idx_coupons_tenant_code ON coupons(tenant_slug, code);
  CREATE INDEX IF NOT EXISTS idx_store_users_tenant_pin ON store_users(tenant_slug, pin);
  CREATE INDEX IF NOT EXISTS idx_cash_shifts_tenant_status ON cash_shifts(tenant_slug, status, opened_at DESC);
  CREATE INDEX IF NOT EXISTS idx_cash_movements_shift ON cash_movements(shift_id, created_at);
`);

// Popular Zonas Iniciais de Demonstração se vazio
const countZones = db.prepare('SELECT COUNT(*) as count FROM delivery_zones').get().count;
if (countZones === 0) {
  const insertZone = db.prepare(`
    INSERT INTO delivery_zones (id, tenant_slug, name, fee, min_order, estimated_time, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);
  // Bella Itália
  insertZone.run('z1', 'bella-italia', 'Centro', 5.00, 30.00, '25-35 min');
  insertZone.run('z2', 'bella-italia', 'Consolação', 7.00, 35.00, '35-45 min');
  insertZone.run('z3', 'bella-italia', 'Bela Vista', 8.00, 35.00, '35-45 min');
  insertZone.run('z4', 'bella-italia', 'Jardins', 12.00, 50.00, '45-55 min');

  // Top Burger
  insertZone.run('z5', 'top-burger', 'Jardim América', 5.00, 25.00, '20-30 min');
  insertZone.run('z6', 'top-burger', 'Pinheiros', 8.00, 30.00, '30-40 min');
  insertZone.run('z7', 'top-burger', 'Vila Madalena', 10.00, 40.00, '40-50 min');
}

// Templates de Cardápio Inicial por Segmento (Zero Tela Branca no Onboarding)
function getStarterMenu(segment) {
  const s = (segment || '').toLowerCase();
  if (s.includes('pizza')) {
    return [
      { name: 'Pizza Calabresa Especial', category: 'Pizzas Salgadas', price: 49.90, desc: 'Molho especial, mussarela, calabresa fatiada, cebola e orégano.', img: 'https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=400&q=80' },
      { name: 'Pizza Quatro Queijos', category: 'Pizzas Salgadas', price: 54.90, desc: 'Mussarela, provolone, gorgonzola e catupiry original.', img: 'https://images.unsplash.com/photo-1573821663912-569905455b1c?w=400&q=80' },
      { name: 'Pizza Frango com Catupiry', category: 'Pizzas Salgadas', price: 52.90, desc: 'Peito de frango desfiado temperado com legítimo Catupiry.', img: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=400&q=80' },
      { name: 'Pizza Portuguesa Tradicional', category: 'Pizzas Salgadas', price: 51.90, desc: 'Presunto magro, ovos, cebola, ervilha e cobertura de mussarela.', img: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=400&q=80' },
      { name: 'Pizza Chocolate com Morango', category: 'Pizzas Doces', price: 44.90, desc: 'Chocolate ao leite nobre ralado e morangos frescos fatiados.', img: 'https://images.unsplash.com/photo-1588315029754-2dd089d39a1a?w=400&q=80' },
      { name: 'Coca-Cola 2 Litros', category: 'Bebidas', price: 14.00, desc: 'Refrigerante 2L super gelado.', img: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&q=80' },
      { name: 'Guaraná Antarctica 2L', category: 'Bebidas', price: 12.00, desc: 'Garrafa 2L super gelada.', img: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=400&q=80' }
    ];
  } else if (s.includes('burger') || s.includes('hambur')) {
    return [
      { name: 'Smash Burger Duplo Cheddar', category: 'Burgers', price: 34.90, desc: '2x carnes smash 100g, muito cheddar derretido e molho da casa.', img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80' },
      { name: 'Bacon Monster Supreme', category: 'Burgers', price: 39.90, desc: 'Blend 180g, tiras de bacon crocante, queijo prato e barbecue.', img: 'https://images.unsplash.com/photo-1550547660-d9450f859349?w=400&q=80' },
      { name: 'Clássico Cheese Salad', category: 'Burgers', price: 28.90, desc: 'Blend 160g, queijo prato, alface americana, tomate e maionese verde.', img: 'https://images.unsplash.com/photo-1551782450-a2132b4ba21d?w=400&q=80' },
      { name: 'Batata Frita Rústica Especial', category: 'Acompanhamentos', price: 18.00, desc: 'Porção crocante temperada com alecrim e páprica defumada.', img: 'https://images.unsplash.com/photo-1576107232684-1279f3908594?w=400&q=80' },
      { name: 'Milk-shake de Chocolate Belga', category: 'Sobremesas', price: 22.00, desc: 'Cremoso 500ml com calda de chocolate e chantilly.', img: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=400&q=80' },
      { name: 'Coca-Cola Lata 350ml', category: 'Bebidas', price: 7.00, desc: 'Lata gelada.', img: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&q=80' }
    ];
  } else if (s.includes('sushi') || s.includes('jap')) {
    return [
      { name: 'Combo Salmão VIP (20 Peças)', category: 'Combos', price: 69.90, desc: '8 hossomakis, 4 uramakis, 4 niguiris e 4 sashimis de salmão fresco.', img: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=400&q=80' },
      { name: 'Hot Roll Philadelphia (10 Peças)', category: 'Hot Rolls', price: 32.90, desc: 'Empanado crocante recheado com salmão e cream cheese, tarê e gergelim.', img: 'https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?w=400&q=80' },
      { name: 'Temaki Salmão Completo', category: 'Temakis', price: 28.90, desc: 'Cone de alga crocante recheado com salmão fresco batido e cebolinha.', img: 'https://images.unsplash.com/photo-1579584425555-c3ce17fd4351?w=400&q=80' },
      { name: 'Guioza Frito na Chapa (6 Unid)', category: 'Entradas', price: 24.00, desc: 'Recheio tradicional de lombo suíno com temperos orientais.', img: 'https://images.unsplash.com/photo-1541696432-82c6da8ce7bf?w=400&q=80' },
      { name: 'Chá Gelado de Pêssego 500ml', category: 'Bebidas', price: 9.90, desc: 'Super refrescante.', img: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=400&q=80' }
    ];
  } else if (s.includes('açaí') || s.includes('acai') || s.includes('sorvete')) {
    return [
      { name: 'Copo Açaí Turbinado 500ml', category: 'Copos', price: 26.90, desc: 'Açaí puro cremoso com leite condensado, leite Ninho, banana e granola.', img: 'https://images.unsplash.com/photo-1590301157890-4810ed352733?w=400&q=80' },
      { name: 'Tigela Açaí Tradicional 700ml', category: 'Tigelas', price: 32.90, desc: 'Açaí artesanal batido com xarope de guaraná e 3 adicionais à escolha.', img: 'https://images.unsplash.com/photo-1590301157890-4810ed352733?w=400&q=80' },
      { name: 'Barca de Açaí Especial Casal', category: 'Especiais', price: 54.90, desc: '1 Litro de açaí com morango, uva verde, Nutella, leite Ninho e KitKat.', img: 'https://images.unsplash.com/photo-1587314168485-3236d6710814?w=400&q=80' },
      { name: 'Água Mineral 500ml', category: 'Bebidas', price: 5.00, desc: 'Sem gás.', img: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=400&q=80' }
    ];
  } else {
    return [
      { name: 'X-Tudo Artesanal Especial', category: 'Lanches', price: 32.90, desc: 'Pão brioche, hambúrguer artesanal, bacon, ovo, queijo, presunto e salada.', img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80' },
      { name: 'Pastel Especial de Carne e Ovo', category: 'Pastéis', price: 16.00, desc: 'Massa crocante e sequinha bem recheada.', img: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=400&q=80' },
      { name: 'Pastel de Queijo com Tomate', category: 'Pastéis', price: 14.00, desc: 'Muito queijo derretido com orégano e tomate.', img: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=400&q=80' },
      { name: 'Suco de Laranja Natural 500ml', category: 'Bebidas', price: 11.00, desc: 'Feito na hora, 100% fruta pura.', img: 'https://images.unsplash.com/photo-1613478223719-2ab802602423?w=400&q=80' },
      { name: 'Coca-Cola Lata 350ml', category: 'Bebidas', price: 7.00, desc: 'Lata gelada.', img: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&q=80' }
    ];
  }
}

// Popular Lojas de Demonstração (Tenants)
const countTenants = db.prepare('SELECT COUNT(*) as count FROM tenants').get().count;
if (countTenants === 0) {
  const insertTenant = db.prepare(`
    INSERT INTO tenants (id, slug, name, phone, segment, plan_price, subscription_status, logo_url, banner_url, address, lat, lng)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTenant.run(
    't_bella',
    'bella-italia',
    'Pizzaria Bella Itália',
    '(11) 98765-4321',
    'Pizzas & Calzones',
    169.00,
    'ACTIVE',
    'https://images.unsplash.com/photo-1590846406792-0adc7f938f1d?w=200&q=80',
    'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=800&q=80',
    'Rua das Palmeiras, 100 - Centro',
    -23.550520,
    -46.633308
  );

  insertTenant.run(
    't_smash',
    'top-burger',
    'Top Burger Artesanal',
    '(11) 99888-7766',
    'Hambúrgueres & Porções',
    149.00,
    'ACTIVE',
    'https://images.unsplash.com/photo-1550547660-d9450f859349?w=200&q=80',
    'https://images.unsplash.com/photo-1551782450-a2132b4ba21d?w=800&q=80',
    'Av. dos Estados, 450 - Jardim América',
    -23.560520,
    -46.643308
  );

  const insertProd = db.prepare('INSERT INTO products (id, tenant_slug, name, description, price, category, image_url, is_paused) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insertProd.run('p1', 'bella-italia', 'Pizza Calabresa Especial', 'Molho artesanal, mussarela premium, calabresa fatiada e cebola.', 49.90, 'pizzas', 'https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=400&q=80', 0);
  insertProd.run('p2', 'bella-italia', 'Pizza Quatro Queijos', 'Mussarela, provolone, parmesão e catupiry original.', 54.90, 'pizzas', 'https://images.unsplash.com/photo-1573821663912-569905455b1c?w=400&q=80', 0);
  insertProd.run('p3', 'bella-italia', 'Coca-Cola 2 Litros', 'Garrafa 2L super gelada.', 14.00, 'bebidas', 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&q=80', 0);

  insertProd.run('b1', 'top-burger', 'Smash Burger Duplo', 'Dois burgers de 90g na chapa, queijo cheddar derretido e bacon crocante.', 34.90, 'lanches', 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80', 0);
  insertProd.run('b2', 'top-burger', 'Batata Frita Rústica Especial', 'Porção de 300g com páprica defumada e maionese verde da casa.', 22.00, 'porcoes', 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=400&q=80', 0);
  insertProd.run('b3', 'top-burger', 'Milkshake de Nutella 500ml', 'Sorvete artesanal batido com Nutella pura e chantilly.', 19.90, 'sobremesas', 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=400&q=80', 0);

  const insertDriver = db.prepare('INSERT INTO drivers (id, tenant_slug, name, phone, vehicle, fee_per_delivery, status, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertDriver.run('d1', 'bella-italia', 'Carlos Eduardo', '(11) 98765-1111', 'Honda CG 160 (ABC-4E29)', 6.00, 'AVAILABLE', -23.548520, -46.635308);
  insertDriver.run('d2', 'bella-italia', 'Marcos Vinicius', '(11) 98765-2222', 'Yamaha Fazer 250 (XYZ-9D88)', 6.00, 'AVAILABLE', -23.552520, -46.631308);
  insertDriver.run('d3', 'top-burger', 'Lucas Oliveira', '(11) 98765-3333', 'Honda Biz 125 (DEF-2B10)', 5.50, 'AVAILABLE', -23.562520, -46.645308);
}

// 2. Sistema de Eventos em Tempo Real (SSE)
const sseClients = new Set();

// Função de Disparo de Webhook para PDVs e Softwares Externos
async function dispatchWebhook(tenantSlug, event, payload) {
  try {
    const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(tenantSlug);
    if (!tenant || !tenant.webhook_url) return;

    const allowedEvents = (tenant.webhook_events || '').split(',').map(e => e.trim());
    if (allowedEvents.length > 0 && !allowedEvents.includes(event) && !allowedEvents.includes('*')) {
      return;
    }

    const logId = 'whl_' + Date.now() + Math.random().toString(36).substring(2, 7);
    const bodyString = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      tenant: { slug: tenant.slug, name: tenant.name },
      data: payload
    });

    let respStatus = null;
    let respBody = null;
    let errorMsg = null;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);

      const res = await fetch(tenant.webhook_url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Delivery-Event': event,
          'X-Delivery-Tenant': tenantSlug,
          'X-Delivery-Signature': tenant.webhook_secret || 'live'
        },
        body: bodyString,
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      respStatus = res.status;
      respBody = (await res.text()).slice(0, 500);
    } catch (e) {
      errorMsg = e.message;
    }

    db.prepare(`
      INSERT INTO webhook_logs (id, tenant_slug, event, payload_json, target_url, response_status, response_body, error_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(logId, tenantSlug, event, bodyString, tenant.webhook_url, respStatus, respBody, errorMsg);

  } catch (err) {
    console.error('Erro ao despachar webhook:', err);
  }
}

function broadcastEvent(type, data, targetSlug = null) {
  const payload = `data: ${JSON.stringify({ type, data, targetSlug })}\n\n`;
  for (const client of sseClients) {
    try {
      if (!client.tenantFilter || !targetSlug || client.tenantFilter === targetSlug) {
        client.write(payload);
      }
    } catch {
      sseClients.delete(client);
    }
  }
}

function parseJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    let aborted = false;
    req.on('data', chunk => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error('Payload muito grande (máximo 1MB).');
        err.statusCode = 413;
        try { req.pause(); } catch (e) {}
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

// 3. Servidor HTTP
const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method;
  const clientIp = getClientIp(req);

  if (pathname !== '/api/events') {
    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      if (elapsedMs > 500) {
        console.warn(`🐢 [SLOW ROUTE] ${method} ${pathname} -> ${elapsedMs.toFixed(1)}ms (status ${res.statusCode})`);
      }
    });
  }

  // Cabeçalhos de Segurança HTTP (OWASP)
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com https://unpkg.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; img-src 'self' data: blob: https:; connect-src 'self' https://viacep.com.br https://api.bigdatacloud.net https://nominatim.openstreetmap.org https://*.tile.openstreetmap.org; frame-ancestors 'self'; base-uri 'self'; object-src 'none'"
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // CORS configurável via ALLOWED_ORIGINS em produção
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const reqOrigin = req.headers.origin;
  if (allowedOrigins.length > 0 && reqOrigin) {
    if (allowedOrigins.includes(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
    }
  } else if (!IS_PROD) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (reqOrigin) {
    try {
      const originUrl = new URL(reqOrigin);
      if (originUrl.host === req.headers.host) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
        res.setHeader('Vary', 'Origin');
      }
    } catch (e) {}
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-auth-token, access_token');

  // Compressão assíncrona Brotli/Gzip para HTML, JSON, JS, CSS e SVG (>= 1KB), exceto SSE
  if (pathname !== '/api/events') {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const origWriteHead = res.writeHead.bind(res);
    const origEnd = res.end.bind(res);
    let capturedStatus = 200;
    let capturedHeaders = {};

    res.writeHead = (statusCode, headers = {}) => {
      capturedStatus = statusCode;
      if (typeof headers === 'object' && headers !== null) {
        capturedHeaders = { ...headers };
      }
      return res;
    };

    res.end = (chunk, encoding, cb) => {
      if (!chunk || res.headersSent) {
        origWriteHead(capturedStatus, capturedHeaders);
        return origEnd(chunk, encoding, cb);
      }
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8');
      const ct = String(capturedHeaders['Content-Type'] || capturedHeaders['content-type'] || res.getHeader('Content-Type') || '').toLowerCase();
      const isCompressible = /text\/|application\/json|javascript|svg\+xml|manifest\+json/.test(ct);

      if (isCompressible && buf.length >= 1024 && !capturedHeaders['Content-Encoding']) {
        if (/\bbr\b/.test(acceptEnc)) {
          zlib.brotliCompress(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }, (err, compressed) => {
            if (err || !compressed) {
              origWriteHead(capturedStatus, capturedHeaders);
              return origEnd(buf, cb);
            }
            capturedHeaders['Content-Encoding'] = 'br';
            capturedHeaders['Vary'] = 'Accept-Encoding';
            capturedHeaders['Content-Length'] = compressed.length;
            origWriteHead(capturedStatus, capturedHeaders);
            origEnd(compressed, cb);
          });
          return res;
        }
        if (/\bgzip\b/.test(acceptEnc)) {
          zlib.gzip(buf, { level: 6 }, (err, compressed) => {
            if (err || !compressed) {
              origWriteHead(capturedStatus, capturedHeaders);
              return origEnd(buf, cb);
            }
            capturedHeaders['Content-Encoding'] = 'gzip';
            capturedHeaders['Vary'] = 'Accept-Encoding';
            capturedHeaders['Content-Length'] = compressed.length;
            origWriteHead(capturedStatus, capturedHeaders);
            origEnd(compressed, cb);
          });
          return res;
        }
      }
      origWriteHead(capturedStatus, capturedHeaders);
      return origEnd(buf, cb);
    };
  }

  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }



  // GET /api/health (Endpoint de Verificação de Saúde / Docker Healthcheck)
  if (pathname === '/api/health' && method === 'GET') {
    try {
      const result = db.prepare('SELECT 1 as alive').get();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        status: 'ok',
        database: result && result.alive === 1 ? 'connected' : 'error',
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString()
      }));
      return;
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'error', error: e.message }));
      return;
    }
  }

  // GET /api/public-config (Flags públicas seguras de ambiente para os frontends)
  if (pathname === '/api/public-config' && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      is_production: IS_PROD,
      is_sandbox: !asaas.IS_ASAAS_PROD,
      allow_test_otp: !IS_PROD || process.env.ALLOW_TEST_OTP === 'true'
    }));
    return;
  }

  // --- STREAM EM TEMPO REAL (SSE) ---
  if (pathname === '/api/events') {
    // Limitar a 2 conexões SSE por IP real para não esgotar o pool de 6 conexões HTTP/1.1 do navegador
    const sameIpClients = Array.from(sseClients).filter(c => c.clientIp === clientIp);
    while (sameIpClients.length >= 2) {
      const oldest = sameIpClients.shift();
      sseClients.delete(oldest);
      try { oldest.end(); } catch (e) {}
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    res.write('retry: 10000\n\n');

    const tenantFilter = parsedUrl.searchParams.get('tenant');
    const client = res;
    client.tenantFilter = tenantFilter;
    client.clientIp = clientIp;
    sseClients.add(client);

    req.on('close', () => {
      sseClients.delete(client);
    });
    return;
  }

  

  // ==========================================
  // SELF-SERVICE ONBOARDING (ASSINATURA SAAS & CADASTRO DE LOJISTAS)
  // ==========================================

  // GET /api/check-slug/:slug (Verificação em tempo real no formulário)
  if (pathname.startsWith('/api/check-slug/') && method === 'GET') {
    const rawSlug = pathname.split('/')[3] || '';
    const cleanSlug = rawSlug.toLowerCase().replace(/[^a-z0-9-]/g, '');
    const exists = db.prepare('SELECT id FROM tenants WHERE slug = ?').get(cleanSlug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      slug: cleanSlug,
      available: !exists && cleanSlug.length >= 3,
      error: exists ? 'Link já em uso' : cleanSlug.length < 3 ? 'Mínimo de 3 letras' : null
    }));
    return;
  }

  

  // POST /api/superadmin/login (Autenticação do Dono do SaaS)
  if (pathname === '/api/superadmin/login' && method === 'POST') {
    if (!checkRateLimit('sa_login', clientIp, 10, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const data = await parseJsonBody(req);
      const email = String(data.email || '').trim().toLowerCase();
      const password = String(data.password || '');
      const expectedEmail = String(process.env.SUPERADMIN_EMAIL || 'admin@delivery.com.br').trim().toLowerCase();
      const expectedPass = process.env.SUPERADMIN_PASSWORD || (IS_PROD ? '' : '123456');

      if (!expectedPass) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'SUPERADMIN_PASSWORD não configurada no ambiente de produção.' }));
        return;
      }

      if (!safeCompareSecret(email, expectedEmail) || !safeCompareSecret(password, expectedPass)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Credenciais de SuperAdmin inválidas.' }));
        return;
      }

      const sess = createSession({ type: 'SUPERADMIN', subject: expectedEmail });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, token: sess.token, email: expectedEmail }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // POST /api/auth/login (Autenticação do Lojista com Senha)
  if (pathname === '/api/auth/login' && method === 'POST') {
    if (!checkRateLimit('login', clientIp, 10, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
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
      if (!tenant || !verifyPassword(password, tenant.password_hash)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Credenciais inválidas. Verifique seu link/e-mail e senha.' }));
        return;
      }

      // Migração transparente de hash SHA-256 legado para scrypt
      if (!tenant.password_hash || !String(tenant.password_hash).startsWith('scrypt$')) {
        try {
          db.prepare('UPDATE tenants SET password_hash = ? WHERE id = ?').run(hashPassword(password), tenant.id);
        } catch (e) {}
      }

      const sess = createSession({ type: 'TENANT', slug: tenant.slug, subject: tenant.name });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        token: sess.token,
        redirect: `/loja/${tenant.slug}/kds`,
        tenant: {
          slug: tenant.slug,
          name: tenant.name,
          email: tenant.email,
          subscription_status: tenant.subscription_status
        }
      }));
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro no login: ' + err.message }));
    }
    return;
  }

  // POST /api/auth/forgot-password (Enviar código de recuperação para o WhatsApp do restaurante)
  if (pathname === '/api/auth/forgot-password' && method === 'POST') {
    if (!checkRateLimit('forgot_pw', clientIp, 5, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const data = await parseJsonBody(req);
      const term = String(data.emailOrSlug || '').trim().toLowerCase();
      if (!term) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe o link da loja (slug) ou e-mail cadastrado.' }));
        return;
      }

      const tenant = db.prepare('SELECT id, slug, name, phone, email FROM tenants WHERE slug = ? OR LOWER(email) = ?').get(term, term);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Restaurante não encontrado com esse link ou e-mail.' }));
        return;
      }

      const allowTestOtp = !IS_PROD || process.env.ALLOW_TEST_OTP === 'true';
      if (!tenant.phone && !allowTestOtp) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Esta loja não possui WhatsApp cadastrado. Solicite a redefinição ao SuperAdmin.' }));
        return;
      }

      const code = allowTestOtp ? '123456' : String(crypto.randomInt(100000, 1000000));
      tenantResetStore.set(tenant.slug, {
        code,
        expiresAt: Date.now() + 15 * 60 * 1000,
        attempts: 0
      });

      if (tenant.phone) {
        await whatsapp.sendWhatsAppMessage({
          phone: tenant.phone,
          tenant,
          message: `🔐 *Recuperação de Senha LivreFood*\n\nLoja: *${tenant.name}*\nSeu código para redefinir a senha é: *${code}*.\n\nVálido por 15 minutos.`,
          requireDelivery: !allowTestOtp
        });
      } else if (!IS_PROD) {
        console.log(`🔐 [RESET SENHA LOJA] ${tenant.slug} | Código: ${code}`);
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        slug: tenant.slug,
        storeName: tenant.name,
        maskedPhone: tenant.phone ? maskPhone(tenant.phone) : 'Modo Teste',
        message: 'Código de recuperação enviado!',
        ...(allowTestOtp ? { testCode: code } : {})
      }));
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message || 'Erro ao solicitar recuperação de senha.' }));
    }
    return;
  }

  // POST /api/auth/reset-password (Validar código e definir nova senha do restaurante)
  if (pathname === '/api/auth/reset-password' && method === 'POST') {
    if (!checkRateLimit('reset_pw', clientIp, 10, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const data = await parseJsonBody(req);
      const term = String(data.emailOrSlug || '').trim().toLowerCase();
      const code = String(data.code || '').trim();
      const newPassword = String(data.newPassword || '');

      if (!term || !code) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe a loja e o código de verificação.' }));
        return;
      }
      if (newPassword.length < 8) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'A nova senha deve ter no mínimo 8 caracteres.' }));
        return;
      }

      const tenant = db.prepare('SELECT id, slug, name FROM tenants WHERE slug = ? OR LOWER(email) = ?').get(term, term);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Restaurante não encontrado.' }));
        return;
      }

      const record = tenantResetStore.get(tenant.slug);
      if (!record || Date.now() > record.expiresAt) {
        tenantResetStore.delete(tenant.slug);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Código expirado ou não solicitado. Peça um novo código.' }));
        return;
      }

      if (record.attempts >= 5) {
        tenantResetStore.delete(tenant.slug);
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Muitas tentativas incorretas. Solicite um novo código.' }));
        return;
      }

      if (!safeCompareSecret(code, record.code)) {
        record.attempts += 1;
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Código de verificação inválido.' }));
        return;
      }

      const nextHash = hashPassword(newPassword);
      db.prepare('UPDATE tenants SET password_hash = ? WHERE id = ?').run(nextHash, tenant.id);
      tenantResetStore.delete(tenant.slug);

      // Revogar sessões antigas dessa loja por segurança
      try {
        db.prepare("DELETE FROM sessions WHERE slug = ? AND type = 'TENANT'").run(tenant.slug);
      } catch (e) {}
      for (const [tok, s] of activeSessions.entries()) {
        if (s.slug === tenant.slug && s.type === 'TENANT') activeSessions.delete(tok);
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        slug: tenant.slug,
        message: 'Senha redefinida com sucesso! Você já pode entrar no painel.'
      }));
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message || 'Erro ao redefinir senha.' }));
    }
    return;
  }



  // =========================================================================
  // AUTENTICAÇÃO DO CLIENTE FINAL VIA TELEFONE / WHATSAPP (OTP)
  // =========================================================================

  // POST /api/customer/send-otp
  if (pathname === '/api/customer/send-otp' && method === 'POST') {
    if (!checkRateLimit('send_otp', clientIp, 10, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const data = await parseJsonBody(req);
      const rawPhone = String(data.phone || '').replace(/\D/g, '');
      const name = String(data.name || '').trim();

      if (!rawPhone || rawPhone.length < 8) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Número de telefone/WhatsApp inválido.' }));
        return;
      }

      const allowTestOtp = !IS_PROD || process.env.ALLOW_TEST_OTP === 'true';
      const otpCode = allowTestOtp ? '1234' : String(crypto.randomInt(1000, 10000));
      customerOtpStore.set(rawPhone, {
        code: otpCode,
        name: name || 'Cliente',
        expiresAt: Date.now() + 15 * 60 * 1000 // 15 minutos
      });

      if (!IS_PROD) {
        console.log(`📲 [OTP] Para: ${maskPhone(rawPhone)} | Código: ${otpCode}`);
      } else {
        await whatsapp.sendWhatsAppMessage({
          phone: rawPhone,
          message: `🔐 Seu código de verificação LivreFood é: *${otpCode}*. Válido por 15 minutos.`,
          requireDelivery: !allowTestOtp
        });
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        message: 'Código de verificação enviado por SMS/WhatsApp!',
        ...(allowTestOtp ? { testCode: otpCode } : {}),
        phone: rawPhone
      }));
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao gerar código: ' + err.message }));
    }
    return;
  }



  // POST /api/customer/verify-otp
  if (pathname === '/api/customer/verify-otp' && method === 'POST') {
    if (!checkRateLimit('verify_otp', clientIp, 10, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const data = await parseJsonBody(req);
      const rawPhone = String(data.phone || '').replace(/\D/g, '');
      const code = String(data.code || '').trim();
      const name = String(data.name || '').trim();

      if (!rawPhone) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Telefone é obrigatório.' }));
        return;
      }

      const allowTestOtp = !IS_PROD || process.env.ALLOW_TEST_OTP === 'true';
      const stored = customerOtpStore.get(rawPhone);
      const validStored = stored && Date.now() <= stored.expiresAt && safeCompareSecret(stored.code, code);
      const validTest = allowTestOtp && code === '1234';
      if (!validStored && !validTest) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Código inválido ou expirado.' }));
        return;
      }

      customerOtpStore.delete(rawPhone);
      const clientName = name || (stored && stored.name !== 'Cliente' ? stored.name : 'Cliente');
      const sess = createSession({ type: 'CUSTOMER', subject: rawPhone, ttlMs: 30 * 24 * 3600 * 1000 });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        customer: {
          phone: rawPhone,
          name: clientName,
          token: sess.token
        }
      }));
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao verificar código: ' + err.message }));
    }
    return;
  }



  // GET /api/:slug/customer/orders (Listar histórico de pedidos pelo telefone — requer autenticação do titular ou loja)
  const custOrdersMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/customer\/orders$/);
  if (custOrdersMatch && method === 'GET') {
    const slug = custOrdersMatch[1];
    const sess = getSessionFromReq(req);
    if (!sess) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Faça login com seu telefone para consultar seu histórico.' }));
      return;
    }

    const rawPhone = String(parsedUrl.searchParams.get('phone') || sess.subject || '').replace(/\D/g, '');
    if (!rawPhone) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Telefone é obrigatório.' }));
      return;
    }

    const isAllowed = sess.type === 'SUPERADMIN'
      || (sess.type === 'TENANT' && sess.slug === slug)
      || (sess.type === 'CUSTOMER' && sess.subject === rawPhone);
    if (!isAllowed) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Acesso negado ao histórico de outro cliente.' }));
      return;
    }

    try {
      const rows = db.prepare(`
        SELECT * FROM orders 
        WHERE tenant_slug = ? 
          AND (REPLACE(REPLACE(REPLACE(REPLACE(customer_phone, '(', ''), ')', ''), '-', ''), ' ', '') = ?)
        ORDER BY created_at DESC
        LIMIT 25
      `).all(slug, rawPhone);

      const parsed = rows.map(r => {
        let items = [];
        try { items = JSON.parse(r.items_json); } catch (e) {}
        return {
          ...r,
          items,
          items_json: undefined
        };
      });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(parsed));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao buscar pedidos: ' + err.message }));
    }
    return;
  }

  // POST /api/:slug/customer/anonymize (Direito do Titular LGPD — anonimizar dados pessoais)
  const custAnonMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/customer\/anonymize$/);
  if (custAnonMatch && method === 'POST') {
    const slug = custAnonMatch[1];
    const sess = getSessionFromReq(req);
    if (!sess) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Autenticação obrigatória para solicitar exclusão/anonimização (LGPD).' }));
      return;
    }
    try {
      const data = await parseJsonBody(req);
      const rawPhone = String(data.phone || sess.subject || '').replace(/\D/g, '');
      const isAllowed = sess.type === 'SUPERADMIN'
        || (sess.type === 'TENANT' && sess.slug === slug)
        || (sess.type === 'CUSTOMER' && sess.subject === rawPhone);
      if (!isAllowed || !rawPhone) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Não autorizado a anonimizar dados de outro titular.' }));
        return;
      }

      const info = db.prepare(`
        UPDATE orders
        SET customer_name = 'Cliente Anonimizado',
            customer_phone = 'ANONIMIZADO',
            customer_address = 'Endereço removido (LGPD)',
            lat = NULL,
            lng = NULL
        WHERE tenant_slug = ?
          AND REPLACE(REPLACE(REPLACE(REPLACE(customer_phone, '(', ''), ')', ''), '-', ''), ' ', '') = ?
      `).run(slug, rawPhone);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        anonymized_orders: info.changes || 0,
        message: 'Seus dados pessoais identificáveis foram anonimizados conforme a LGPD.'
      }));
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  // GET /api/:slug/orders/:id/track (Dados de rastreamento estilo iFood com proteção contra vazamento de PII)
  const trackOrderMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/orders\/([a-zA-Z0-9_-]+)\/track$/);
  if (trackOrderMatch && method === 'GET') {
    const slug = trackOrderMatch[1];
    const orderId = trackOrderMatch[2];
    try {
      const order = db.prepare('SELECT * FROM orders WHERE tenant_slug = ? AND id = ?').get(slug, orderId);
      if (!order) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não encontrado.' }));
        return;
      }

      const sess = getSessionFromReq(req);
      const orderDigits = String(order.customer_phone || '').replace(/\D/g, '');
      const hasFullAccess = !!sess && (
        sess.type === 'SUPERADMIN'
        || (sess.type === 'TENANT' && sess.slug === slug)
        || (sess.type === 'CUSTOMER' && sess.subject === orderDigits)
      );

      let items = [];
      try { items = JSON.parse(order.items_json); } catch (e) {}

      let driver = null;
      if (order.driver_id) {
        const dRow = db.prepare('SELECT id, name, vehicle, lat, lng FROM drivers WHERE id = ?').get(order.driver_id);
        if (dRow) driver = dRow;
      }

      const store = db.prepare('SELECT name, phone, address FROM tenants WHERE slug = ?').get(slug);

      // Estimativa estilo iFood: 35 a 50 min do created_at
      const createdAt = new Date(order.created_at || Date.now()).getTime();
      const minPrepTime = 30; // minutos
      const maxPrepTime = 45; // minutos
      const estMinDate = new Date(createdAt + minPrepTime * 60000);
      const estMaxDate = new Date(createdAt + maxPrepTime * 60000);

      const fmtTime = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const estimatedWindow = `${fmtTime(estMinDate)} - ${fmtTime(estMaxDate)}`;

      const elapsedMinutes = Math.floor((Date.now() - createdAt) / 60000);
      const remainingMin = Math.max(5, maxPrepTime - elapsedMinutes);

      const safeOrder = hasFullAccess ? order : {
        id: order.id,
        tenant_slug: order.tenant_slug,
        order_number: order.order_number,
        customer_name: String(order.customer_name || '').split(' ')[0],
        customer_phone: maskPhone(order.customer_phone),
        customer_address: order.neighborhood || 'Endereço protegido',
        neighborhood: order.neighborhood,
        subtotal: order.subtotal,
        delivery_fee: order.delivery_fee,
        discount: order.discount,
        total: order.total,
        delivery_mode: order.delivery_mode,
        payment_method: order.payment_method,
        payment_status: order.payment_status,
        status: order.status,
        driver_id: order.driver_id,
        rating: order.rating || null,
        rating_comment: order.rating_comment || null,
        rated_at: order.rated_at || null,
        created_at: order.created_at
      };

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ...safeOrder,
        items,
        driver,
        store,
        estimated_delivery_window: estimatedWindow,
        estimated_minutes_remaining: remainingMin,
        elapsed_minutes: elapsedMinutes
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao rastrear pedido: ' + err.message }));
    }
    return;
  }

  // POST /api/:slug/orders/:id/rate (Avaliação pós-entrega 1 a 5 estrelas + comentário)
  const rateOrderMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/orders\/([a-zA-Z0-9_-]+)\/rate$/);
  if (rateOrderMatch && method === 'POST') {
    const slug = rateOrderMatch[1];
    const orderId = rateOrderMatch[2];
    try {
      const order = db.prepare('SELECT * FROM orders WHERE tenant_slug = ? AND id = ?').get(slug, orderId);
      if (!order) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não encontrado.' }));
        return;
      }
      if (order.status !== 'DELIVERED') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'A avaliação só fica disponível após a entrega do pedido.' }));
        return;
      }
      const sess = getSessionFromReq(req);
      const orderDigits = String(order.customer_phone || '').replace(/\D/g, '');
      if (sess && sess.type === 'CUSTOMER' && sess.subject !== orderDigits) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Você não tem permissão para avaliar este pedido.' }));
        return;
      }
      if (order.rating && (!sess || (sess.type !== 'CUSTOMER' && sess.type !== 'TENANT' && sess.type !== 'SUPERADMIN'))) {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Este pedido já foi avaliado.' }));
        return;
      }
      const data = await parseJsonBody(req);
      const rating = parseInt(data.rating, 10);
      if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe uma nota de 1 a 5 estrelas.' }));
        return;
      }
      const comment = String(data.comment || '').trim().slice(0, 500);
      const ratedAt = new Date().toISOString();
      db.prepare('UPDATE orders SET rating = ?, rating_comment = ?, rated_at = ? WHERE id = ?').run(rating, comment || null, ratedAt, order.id);
      broadcastEvent('ORDER_RATED', { orderId: order.id, orderNumber: order.order_number, rating, rating_comment: comment || null, rated_at: ratedAt }, slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, rating, rating_comment: comment || null, rated_at: ratedAt }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  // POST /api/auth/register-tenant (Criação automática de restaurante com Trial de 14 dias)
  if (pathname === '/api/auth/register-tenant' && method === 'POST') {
    if (!checkRateLimit('register_tenant', clientIp, 10, 60 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const data = await parseJsonBody(req);
      if (!data.name || !data.slug || !data.phone) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nome do restaurante, WhatsApp e Link da loja são obrigatórios.' }));
        return;
      }

      const rawPassword = String(data.password || '');
      if (rawPassword.length < 8) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'A senha da loja deve ter no mínimo 8 caracteres.' }));
        return;
      }

      const slug = data.slug.toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (slug.length < 3) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'O link da loja precisa ter pelo menos 3 letras ou números.' }));
        return;
      }

      const existing = db.prepare('SELECT id FROM tenants WHERE slug = ?').get(slug);
      if (existing) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Este link já está em uso por outro restaurante.' }));
        return;
      }

      const tenantId = 't_' + Date.now();
      const trialDays = 14;
      const trialEndsAt = new Date(Date.now() + trialDays * 24 * 3600 * 1000).toISOString();

      // Sincronizar CEP / Endereço com coordenadas reais do mapa
      const geo = await geocodeAddressOrCep({
        cep: data.cep || '',
        address: data.address || `${data.city || 'São Paulo'} - SP`
      });

      // 1. Inserir Loja no Banco Multi-Tenant
      const passHash = hashPassword(rawPassword);
      db.prepare(`
        INSERT INTO tenants (
          id, slug, name, phone, segment, plan_price, subscription_status,
          cep, address, lat, lng, email, trial_ends_at, allow_pickup, password_hash
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        tenantId,
        slug,
        data.name.trim(),
        data.phone.trim(),
        data.segment || 'Pizzaria',
        149.00,
        'TRIAL',
        geo.cep,
        geo.address || data.address || `${data.city || 'São Paulo'} - SP`,
        geo.lat ?? -23.550520,
        geo.lng ?? -46.633308,
        data.email || '',
        trialEndsAt,
        passHash
      );

      // 2. Inserir Cardápio Inicial Baseado no Segmento (Zero Tela Branca!)
      const starterItems = getStarterMenu(data.segment);
      const insertProd = db.prepare(`
        INSERT INTO products (id, tenant_slug, name, description, price, category, image_url, is_paused)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      `);
      starterItems.forEach((item, idx) => {
        insertProd.run('p_' + tenantId + '_' + idx, slug, item.name, item.desc, item.price, item.category, item.img);
      });

      // 3. Inserir Zonas de Entrega Iniciais Padrão
      const insertZone = db.prepare(`
        INSERT INTO delivery_zones (id, tenant_slug, name, fee, min_order, estimated_time, is_active)
        VALUES (?, ?, ?, ?, ?, ?, 1)
      `);
      insertZone.run('z_' + tenantId + '_1', slug, 'Centro / Bairro Local', 5.00, 25.00, '25-35 min');
      insertZone.run('z_' + tenantId + '_2', slug, 'Bairros Vizinhos', 8.00, 35.00, '35-45 min');
      insertZone.run('z_' + tenantId + '_3', slug, 'Região Expandida', 12.00, 50.00, '45-55 min');

      // 4. Inserir Primeiro Motoboy de Teste da Loja com PIN protegido
      const starterDriverPinHash = hashPassword(String(data.driver_pin || '1234').trim());
      db.prepare(`
        INSERT INTO drivers (id, tenant_slug, name, phone, vehicle, fee_per_delivery, status, pin_hash)
        VALUES (?, ?, ?, ?, ?, ?, 'AVAILABLE', ?)
      `).run('d_' + tenantId + '_1', slug, 'Carlos Eduardo (Entregador)', data.phone.trim(), 'Honda CG 160', 6.00, starterDriverPinHash);

      broadcastEvent('TENANT_CREATED', { id: tenantId, slug, name: data.name, segment: data.segment });

      const sess = createSession({ type: 'TENANT', slug, subject: data.name.trim() });

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        slug,
        tenantId,
        token: sess.token,
        trialDays,
        redirect: `/loja/${slug}/kds`,
        message: 'Loja criada com sucesso! Seu cardápio e zonas de entrega já estão prontos.'
      }));
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao cadastrar loja: ' + err.message }));
    }
    return;
  }



  // ==========================================
  // COBRANÇA DE ASSINATURA RECORRENTE (ASAAS)
  // ==========================================

  // GET /api/:slug/subscription-status
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/subscription-status$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER', 'KITCHEN'])) return;
    const tenant = db.prepare('SELECT id, slug, name, plan_tier, plan_price, subscription_status, subscription_id, subscription_cycle, subscription_billing_type, subscription_paid_at, trial_ends_at FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(tenant));
    return;
  }

  // POST /api/:slug/subscribe (Gerar Assinatura Mensal/Anual Asaas)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/subscribe$/) && method === 'POST') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    try {
      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Loja não encontrada' }));
        return;
      }

      const data = await parseJsonBody(req);
      const cycle = (data.cycle || 'MONTHLY').toUpperCase();
      const billingType = (data.billingType || 'PIX').toUpperCase();
      const planTier = String(data.plan_tier || tenant.plan_tier || 'PRO').toUpperCase();
      if (!PLAN_PRICING[planTier]) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Plano inválido. Use START, PRO ou ENTERPRISE.' }));
        return;
      }

      const rawCpfCnpj = String(data.cpfCnpj || data.creditCard?.cpfCnpj || tenant.cpf_cnpj || '').replace(/\D/g, '');
      const hasAsaasSubKey = !!(process.env.ASAAS_SUPERADMIN_KEY || process.env.ASAAS_API_KEY);
      if (rawCpfCnpj && rawCpfCnpj.length !== 11 && rawCpfCnpj.length !== 14) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'CPF/CNPJ inválido. Informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).' }));
        return;
      }
      if (hasAsaasSubKey && !rawCpfCnpj) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para gerar a cobrança no Asaas.' }));
        return;
      }
      if (rawCpfCnpj && rawCpfCnpj !== tenant.cpf_cnpj) {
        db.prepare('UPDATE tenants SET cpf_cnpj = ? WHERE slug = ?').run(rawCpfCnpj, slug);
      }

      const remoteIp = req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || null;
      const planPrice = cycle === 'YEARLY' ? PLAN_PRICING[planTier].yearly : PLAN_PRICING[planTier].monthly;

      const subRes = await asaas.createSubscription({
        tenant: { ...tenant, cpf_cnpj: rawCpfCnpj || tenant.cpf_cnpj },
        billingType,
        cycle,
        value: planPrice,
        creditCard: data.creditCard || null,
        cpfCnpj: rawCpfCnpj || null,
        remoteIp
      });

      // Só ativa imediatamente quando o pagamento for confirmado de fato (ex.: cartão aprovado na hora)
      const isInstantApproved = subRes.isApproved === true;
      const newStatus = isInstantApproved ? 'ACTIVE' : tenant.subscription_status;
      const paidAt = isInstantApproved ? new Date().toISOString() : tenant.subscription_paid_at || null;
      const trialEnds = isInstantApproved ? null : tenant.trial_ends_at;

      db.prepare(`
        UPDATE tenants 
        SET subscription_id = ?,
            subscription_cycle = ?,
            subscription_billing_type = ?,
            subscription_payment_id = ?,
            plan_tier = ?,
            plan_price = ?,
            subscription_status = ?,
            subscription_paid_at = ?,
            trial_ends_at = ?
        WHERE slug = ?
      `).run(
        subRes.subscriptionId,
        cycle,
        billingType,
        subRes.paymentId,
        planTier,
        planPrice,
        newStatus,
        paidAt,
        trialEnds,
        slug
      );

      const updated = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      const safeUpdated = sanitizeTenant(updated);
      broadcastEvent('PLAN_UPDATED', { slug, plan_tier: planTier, plan_price: planPrice }, slug);
      broadcastEvent('TENANT_UPDATED', safeUpdated, slug);
      if (isInstantApproved) {
        broadcastEvent('SUBSCRIPTION_ACTIVATED', { slug, status: 'ACTIVE', cycle, plan_tier: planTier, plan_price: planPrice }, slug);
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        ...subRes,
        isApproved: isInstantApproved,
        pendingConfirmation: !isInstantApproved && billingType === 'CREDIT_CARD',
        plan_tier: planTier,
        plan_price: planPrice,
        subscriptionStatus: newStatus,
        tenant: safeUpdated
      }));
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao gerar assinatura: ' + err.message }));
    }
    return;
  }



  // POST /api/:slug/simulate-subscription-payment (Aprovação Instantânea em Modo Teste)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/simulate-subscription-payment$/) && method === 'POST') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    if (IS_PROD && asaas.IS_ASAAS_PROD) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Simulação de assinatura desabilitada em produção.' }));
      return;
    }
    try {
      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Loja não encontrada' }));
        return;
      }

      const now = new Date().toISOString();
      db.prepare(`
        UPDATE tenants 
        SET subscription_status = 'ACTIVE',
            subscription_paid_at = ?,
            trial_ends_at = NULL
        WHERE slug = ?
      `).run(now, slug);

      const updated = db.prepare('SELECT id, slug, name, subscription_status, subscription_paid_at, plan_tier, plan_price FROM tenants WHERE slug = ?').get(slug);
      const tierLabel = PLAN_PRICING[(updated.plan_tier || 'PRO').toUpperCase()]?.name || 'Pro';

      broadcastEvent('SUBSCRIPTION_ACTIVATED', { slug, status: 'ACTIVE', plan_tier: updated.plan_tier, plan_price: updated.plan_price }, slug);
      broadcastEvent('TENANT_UPDATED', sanitizeTenant(db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug)), slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        message: `Assinatura Plano ${tierLabel} ativada com sucesso!`,
        tenant: updated
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // ==========================================
  // GESTÃO DE ZONAS & TAXAS DE ENTREGA (ESTILO IFOOD)
  // ==========================================

  // GET /api/:slug/delivery-quote?cep=...&bairro=...&address=... (Calcula taxa, distância e se entrega no CEP estilo iFood/99Food)
  const quoteMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/delivery-quote$/);
  if (quoteMatch && method === 'GET') {
    const slug = quoteMatch[1];
    try {
      const tenant = db.prepare('SELECT id, slug, name, lat, lng, address FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Loja não encontrada' }));
        return;
      }

      const cep = parsedUrl.searchParams.get('cep') || '';
      const bairroParam = parsedUrl.searchParams.get('bairro') || '';
      const addrParam = parsedUrl.searchParams.get('address') || '';

      const geo = await geocodeAddressOrCep({ cep, address: addrParam });
      const zones = db.prepare('SELECT * FROM delivery_zones WHERE tenant_slug = ? AND is_active = 1 ORDER BY fee ASC').all(slug);

      // B-03: CEP inválido ou não geocodificado → rejeitar com 422
      if (geo.lat === null || geo.lng === null) {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          deliverable: false,
          reason: 'CEP não encontrado ou inválido. Verifique o CEP e tente novamente.',
          cep
        }));
        return;
      }

      let distanceKm = null;
      if (geo.lat !== null && geo.lng !== null && tenant.lat && tenant.lng) {
        distanceKm = Number(haversineKm(tenant.lat, tenant.lng, geo.lat, geo.lng).toFixed(2));
      }

      const maxRadiusKm = 20;
      if (distanceKm !== null && distanceKm > maxRadiusKm) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          deliverable: false,
          distanceKm,
          maxRadiusKm,
          lat: geo.lat,
          lng: geo.lng,
          address: geo.address || addrParam,
          reason: `Fora da área de entrega (${distanceKm.toFixed(1)} km da loja; limite de ${maxRadiusKm} km).`
        }));
        return;
      }

      // Tentar casar pelo nome do bairro nas zonas da loja
      const cleanBairro = bairroParam.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      let matchedZone = zones.find(z => {
        const zn = (z.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return cleanBairro && (zn.includes(cleanBairro) || cleanBairro.includes(zn));
      });

      let fee = matchedZone ? Number(matchedZone.fee) : (zones[0] ? Number(zones[0].fee) : 6.00);
      let estimatedTime = matchedZone ? matchedZone.estimated_time : '30-45 min';
      let minOrder = matchedZone ? Number(matchedZone.min_order || 0) : 0;

      // Se temos distância real e não casou bairro exato, tentar zonas configuradas por raio (radius_km) e depois faixas padrão
      if (!matchedZone && distanceKm !== null) {
        const radiusZone = zones
          .filter(z => Number(z.radius_km) > 0)
          .sort((a, b) => Number(a.radius_km) - Number(b.radius_km))
          .find(z => distanceKm <= Number(z.radius_km));
        if (radiusZone) {
          matchedZone = radiusZone;
          fee = Number(radiusZone.fee);
          estimatedTime = radiusZone.estimated_time || '30-45 min';
          minOrder = Number(radiusZone.min_order || 0);
        } else if (distanceKm <= 3) { fee = 5.00; estimatedTime = '20-30 min'; }
        else if (distanceKm <= 7) { fee = 8.00; estimatedTime = '30-40 min'; }
        else if (distanceKm <= 12) { fee = 12.00; estimatedTime = '40-50 min'; }
        else { fee = 16.00; estimatedTime = '50-65 min'; }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        deliverable: true,
        distanceKm,
        fee,
        minOrder,
        estimatedTime,
        zoneId: matchedZone ? matchedZone.id : null,
        zoneName: matchedZone ? matchedZone.name : (bairroParam || 'Entrega por Distância'),
        lat: geo.lat,
        lng: geo.lng,
        address: geo.address || addrParam
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Cache simples em memória para bairros próximos
  if (!global.__nearbyNeighborhoodsCache) global.__nearbyNeighborhoodsCache = new Map();

  // Gera células Voronoi recortadas pelo círculo do raio (estilo iFood) para bairros sem polígono explícito
  function buildVoronoiCellsInCircle(centerLat, centerLng, radiusKm, items) {
    if (!Array.isArray(items) || items.length === 0) return items;
    const cosLat = Math.cos((centerLat * Math.PI) / 180) || 1;
    const toXY = (la, ln) => [(ln - centerLng) * 111.32 * cosLat, (la - centerLat) * 111.32];
    const toLatLng = (x, y) => [centerLat + y / 111.32, centerLng + x / (111.32 * cosLat)];

    const circlePoly = [];
    const steps = 36;
    for (let i = 0; i < steps; i++) {
      const a = (2 * Math.PI * i) / steps;
      circlePoly.push([radiusKm * Math.cos(a), radiusKm * Math.sin(a)]);
    }

    const clipHalfPlane = (poly, ax, ay, bx, by) => {
      // Mantém pontos p mais próximos de A (ax,ay) do que de B (bx,by)
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const nx = ax - bx, ny = ay - by;
      const side = (px, py) => (px - mx) * nx + (py - my) * ny;
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const cur = poly[i];
        const prev = poly[(i + poly.length - 1) % poly.length];
        const dc = side(cur[0], cur[1]);
        const dp = side(prev[0], prev[1]);
        if (dc >= 0) {
          if (dp < 0) {
            const t = dp / (dp - dc);
            out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]);
          }
          out.push(cur);
        } else if (dp >= 0) {
          const t = dp / (dp - dc);
          out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]);
        }
      }
      return out;
    };

    const ptsXY = items.map(it => toXY(it.lat, it.lng));
    // Limita cada célula a um raio local máximo para evitar que um único bairro englobe metade da cidade
    const maxCellKm = items.length <= 4 ? 1.8 : items.length <= 10 ? 2.2 : 2.8;
    const octAngles = [0, 1, 2, 3, 4, 5, 6, 7].map(k => (Math.PI * k) / 4);

    return items.map((it, idx) => {
      if (Array.isArray(it.polygon) && it.polygon.length >= 3) return it;
      let cell = circlePoly.slice();
      const [ax, ay] = ptsXY[idx];
      // Recorte pelo limite local ao redor do centro do próprio bairro
      for (const ang of octAngles) {
        const bx = ax + 2 * maxCellKm * Math.cos(ang);
        const by = ay + 2 * maxCellKm * Math.sin(ang);
        cell = clipHalfPlane(cell, ax, ay, bx, by);
        if (cell.length < 3) break;
      }
      // Recorte Voronoi pelos bairros vizinhos
      for (let j = 0; j < ptsXY.length; j++) {
        if (j === idx || cell.length < 3) continue;
        const [bx, by] = ptsXY[j];
        if (Math.hypot(ax - bx, ay - by) < 0.02) continue;
        cell = clipHalfPlane(cell, ax, ay, bx, by);
      }
      const polygon = cell.length >= 3 ? cell.map(([x, y]) => toLatLng(x, y)) : null;
      return { ...it, polygon };
    });
  }

  // Enriquecimento em background com todos os bairros reais da região via lz4.overpass-api.de
  if (!global.__overpassInflight) global.__overpassInflight = new Set();
  function triggerOverpassRegionEnrich(regionKey, lat, lng) {
    if (global.__overpassInflight.has(regionKey)) return;
    global.__overpassInflight.add(regionKey);
    const rDeg = 0.115; // ~12.5 km
    const bbox = `${(lat - rDeg).toFixed(4)},${(lng - rDeg).toFixed(4)},${(lat + rDeg).toFixed(4)},${(lng + rDeg).toFixed(4)}`;
    const q = `[out:json][timeout:35];node["place"~"^(suburb|neighbourhood|quarter|borough)$"]["name"](${bbox});out 120;`;
    fetch('https://lz4.overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'LivreFood-SaaS/1.0' },
      body: 'data=' + encodeURIComponent(q)
    })
      .then(r => r.text())
      .then(txt => {
        const data = JSON.parse(txt);
        const els = Array.isArray(data?.elements) ? data.elements : [];
        if (els.length === 0) return;
        const row = db.prepare('SELECT neighborhoods_json FROM neighborhood_geo_cache WHERE region_key = ?').get(regionKey);
        const existing = row ? JSON.parse(row.neighborhoods_json) : [];
        const byNorm = new Map(existing.map(it => [it.norm, it]));
        for (const el of els) {
          const clean = String(el.tags?.name || '').trim();
          if (!clean || clean.length < 2) continue;
          const norm = clean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          if (!byNorm.has(norm) && Number.isFinite(el.lat) && Number.isFinite(el.lon)) {
            byNorm.set(norm, { norm, name: clean, lat: el.lat, lng: el.lon });
          }
        }
        const merged = Array.from(byNorm.values());
        db.prepare('INSERT OR REPLACE INTO neighborhood_geo_cache (region_key, neighborhoods_json, updated_at) VALUES (?, ?, ?)')
          .run(regionKey, JSON.stringify(merged), Date.now());
      })
      .catch(() => {})
      .finally(() => global.__overpassInflight.delete(regionKey));
  }

  // GET /api/:slug/nearby-neighborhoods?radius_km=3
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/nearby-neighborhoods$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    const tenant = db.prepare('SELECT lat, lng, name, address, cep FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada' }));
      return;
    }

    const lat = Number(tenant.lat) || -23.55052;
    const lng = Number(tenant.lng) || -46.633308;
    const radiusKm = Math.min(25, Math.max(0.5, parseFloat(parsedUrl.searchParams.get('radius_km')) || 3));
    const regionKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;

    try {
      const byNorm = new Map();
      let cityContext = '';
      const addPoint = (rawName, pLat, pLng) => {
        const clean = String(rawName || '').trim();
        if (!clean || clean.length < 2) return;
        const norm = clean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!byNorm.has(norm)) byNorm.set(norm, { norm, name: clean, lat: Number(pLat), lng: Number(pLng) });
      };

      // 1) Lê cache persistente do SQLite (válido por 7 dias)
      const cachedRow = db.prepare('SELECT neighborhoods_json, updated_at FROM neighborhood_geo_cache WHERE region_key = ?').get(regionKey);
      if (cachedRow && Date.now() - cachedRow.updated_at < 7 * 24 * 60 * 60 * 1000) {
        try {
          for (const item of JSON.parse(cachedRow.neighborhoods_json)) {
            addPoint(item.name, item.lat, item.lng);
          }
        } catch (_) {}
      }

      // 2) Se ainda tiver poucos bairros (< 15), faz amostragem rápida no Nominatim e dispara enriquecimento Overpass em background
      if (byNorm.size < 15) {
        triggerOverpassRegionEnrich(regionKey, lat, lng);
        const cosLat = Math.cos((lat * Math.PI) / 180) || 1;
        const scanMaxKm = Math.max(radiusKm, 6);
        const samplePoints = [[lat, lng]];
        for (const frac of [0.28, 0.56, 0.84]) {
          const count = frac < 0.4 ? 4 : 6;
          for (let i = 0; i < count; i++) {
            const ang = (2 * Math.PI * i) / count + frac;
            samplePoints.push([
              lat + ((scanMaxKm * frac) / 111.32) * Math.cos(ang),
              lng + ((scanMaxKm * frac) / (111.32 * cosLat)) * Math.sin(ang)
            ]);
          }
        }

        // Descoberta rápida em paralelo via BigDataCloud (sem rate-limit 429/629, ~300ms)
        await Promise.all(samplePoints.map(async ([pLat, pLng]) => {
          try {
            const cGeo = new AbortController();
            setTimeout(() => cGeo.abort(), 4500);
            const rGeo = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${pLat}&longitude=${pLng}&localityLanguage=pt`, {
              signal: cGeo.signal
            });
            if (rGeo.ok) {
              const dGeo = await rGeo.json();
              const admins = Array.isArray(dGeo?.localityInfo?.administrative) ? dGeo.localityInfo.administrative : [];
              const deepest = admins[admins.length - 1];
              const cityName = dGeo?.locality || dGeo?.city || '';
              if (!cityContext && cityName) cityContext = cityName;
              // Usa o nível mais específico se for diferente da cidade/estado/país
              const nb = deepest?.name && deepest.name !== cityName && (deepest.adminLevel >= 9 || admins.length >= 6)
                ? deepest.name
                : null;
              if (nb) addPoint(nb, pLat, pLng);
            }
          } catch (_) {}
        }));
      }

      // 3) Garante que bairros já cadastrados em delivery_zones também apareçam no mapa
      const existingZones = db.prepare('SELECT name FROM delivery_zones WHERE tenant_slug = ?').all(slug);
      for (const z of existingZones) {
        const zName = String(z.name || '').trim();
        if (!zName || /^raio\b/i.test(zName)) continue;
        const norm = zName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!byNorm.has(norm)) {
          try {
            const c = new AbortController();
            setTimeout(() => c.abort(), 3000);
            const q = cityContext ? `${zName}, ${cityContext}` : zName;
            const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`, {
              headers: { 'User-Agent': 'LivreFood-SaaS/1.0' },
              signal: c.signal
            });
            if (r.ok) {
              const d = await r.json();
              if (Array.isArray(d) && d[0]?.lat && d[0]?.lon) {
                addPoint(zName, Number(d[0].lat), Number(d[0].lon));
              }
            }
          } catch (_) {}
        }
      }

      // Salva no cache persistente SQLite
      const allRegionItems = Array.from(byNorm.values());
      if (allRegionItems.length > 0) {
        db.prepare('INSERT OR REPLACE INTO neighborhood_geo_cache (region_key, neighborhoods_json, updated_at) VALUES (?, ?, ?)')
          .run(regionKey, JSON.stringify(allRegionItems), Date.now());
      }

      // Filtra apenas os bairros dentro do raio solicitado + calcula distância e taxa sugerida
      const inRadius = allRegionItems
        .map(it => {
          const distanceKm = Number(haversineKm(lat, lng, it.lat, it.lng).toFixed(2));
          const suggestedFee = distanceKm <= 2 ? 5.00 : distanceKm <= 4.5 ? 7.00 : distanceKm <= 7.5 ? 10.00 : 14.00;
          return { name: it.name, lat: it.lat, lng: it.lng, distance_km: distanceKm, suggested_fee: suggestedFee, polygon: null };
        })
        .filter(it => it.distance_km <= radiusKm + 0.5)
        .sort((a, b) => a.distance_km - b.distance_km)
        .slice(0, 45);

      const neighborhoods = buildVoronoiCellsInCircle(lat, lng, radiusKm, inRadius);
      const payload = {
        center: { lat, lng },
        radius_km: radiusKm,
        neighborhoods,
        enriching: global.__overpassInflight.has(regionKey),
        source: neighborhoods.length > 0 ? 'osm+voronoi' : 'fallback'
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    } catch (err) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ center: { lat, lng }, radius_km: radiusKm, neighborhoods: [], source: 'fallback', warning: err.message }));
    }
    return;
  }

  // GET /api/:slug/delivery-zones
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/delivery-zones$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    const zones = db.prepare('SELECT * FROM delivery_zones WHERE tenant_slug = ? ORDER BY fee ASC').all(slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(zones));
    return;
  }

  

  // POST /api/:slug/delivery-zones (Criar nova zona/bairro)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/delivery-zones$/) && method === 'POST') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req);
      if (!data.name) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nome do bairro ou região é obrigatório' }));
        return;
      }
      const zoneId = 'z_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      const parsedRadius = data.radius_km !== undefined && data.radius_km !== null && data.radius_km !== '' ? parseFloat(data.radius_km) : null;
      db.prepare(`
        INSERT INTO delivery_zones (id, tenant_slug, name, fee, min_order, estimated_time, radius_km, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      `).run(
        zoneId,
        slug,
        data.name.trim(),
        parseFloat(data.fee) || 5.00,
        parseFloat(data.min_order) || 20.00,
        data.estimated_time || '30-45 min',
        Number.isFinite(parsedRadius) && parsedRadius > 0 ? parsedRadius : null
      );
      const created = db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(zoneId);
      broadcastEvent('ZONE_UPDATED', created, slug);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(created));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // PATCH /api/delivery-zones/:id (Editar ou pausar entrega no bairro com 1 clique)
  if (pathname.startsWith('/api/delivery-zones/') && method === 'PATCH') {
    const zoneId = pathname.split('/')[3];
    try {
      const zone = db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(zoneId);
      if (!zone) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Zona não encontrada' }));
        return;
      }
      if (!requireTenantAuth(req, res, zone.tenant_slug, ['ADMIN', 'CASHIER'])) return;
      const data = await parseJsonBody(req);
      const newActive = data.is_active !== undefined ? (data.is_active ? 1 : 0) : (data.toggle ? (zone.is_active === 1 ? 0 : 1) : zone.is_active);
      const newFee = data.fee !== undefined ? parseFloat(data.fee) : zone.fee;
      const newMin = data.min_order !== undefined ? parseFloat(data.min_order) : zone.min_order;
      const newTime = data.estimated_time !== undefined ? data.estimated_time : zone.estimated_time;
      const newName = data.name !== undefined ? data.name.trim() : zone.name;

      db.prepare(`
        UPDATE delivery_zones 
        SET name = ?, fee = ?, min_order = ?, estimated_time = ?, is_active = ?
        WHERE id = ?
      `).run(newName, newFee, newMin, newTime, newActive, zoneId);

      const updated = db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(zoneId);
      broadcastEvent('ZONE_UPDATED', updated, zone.tenant_slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(updated));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // DELETE /api/delivery-zones/:id (Remover bairro)
  if (pathname.startsWith('/api/delivery-zones/') && method === 'DELETE') {
    const zoneId = pathname.split('/')[3];
    const zone = db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(zoneId);
    if (!zone) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Zona não encontrada' }));
      return;
    }
    if (!requireTenantAuth(req, res, zone.tenant_slug, ['ADMIN', 'CASHIER'])) return;
    db.prepare('DELETE FROM delivery_zones WHERE id = ?').run(zoneId);
    broadcastEvent('ZONE_DELETED', { id: zoneId }, zone.tenant_slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, id: zoneId }));
    return;
  }

    // ==========================================
  // CUPONS DE DESCONTO
  // ==========================================

  // GET /api/:slug/coupons
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/coupons$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    const coupons = db.prepare('SELECT * FROM coupons WHERE tenant_slug = ? ORDER BY created_at DESC').all(slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(coupons));
    return;
  }

  // POST /api/:slug/coupons (Criar cupom)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/coupons$/) && method === 'POST') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req);
      if (!data.code || !data.discount_value) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Código e valor do desconto são obrigatórios.' }));
        return;
      }
      const id = 'cup_' + Date.now();
      const code = data.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const existing = db.prepare('SELECT id FROM coupons WHERE tenant_slug = ? AND code = ?').get(slug, code);
      if (existing) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Já existe um cupom com esse código.' }));
        return;
      }
      db.prepare(`
        INSERT INTO coupons (id, tenant_slug, code, discount_type, discount_value, min_order, max_uses, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, slug, code, data.discount_type || 'PERCENT', parseFloat(data.discount_value), parseFloat(data.min_order) || 0, parseInt(data.max_uses) || 100, data.expires_at || null);
      const created = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
      broadcastEvent('COUPON_CREATED', created, slug);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(created));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  // POST /api/:slug/coupons/validate (Validar cupom na hora do pedido)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/coupons\/validate$/) && method === 'POST') {
    const slug = pathname.split('/')[2];
    try {
      const data = await parseJsonBody(req);
      const code = (data.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const coupon = db.prepare('SELECT * FROM coupons WHERE tenant_slug = ? AND code = ? AND is_active = 1').get(slug, code);
      if (!coupon) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ valid: false, error: 'Cupom não encontrado ou expirado.' }));
        return;
      }
      if (coupon.max_uses > 0 && coupon.times_used >= coupon.max_uses) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ valid: false, error: 'Este cupom já atingiu o limite de usos.' }));
        return;
      }
      if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ valid: false, error: 'Este cupom está expirado.' }));
        return;
      }
      const subtotal = parseFloat(data.subtotal) || 0;
      if (subtotal < coupon.min_order) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ valid: false, error: `Pedido mínimo para este cupom: R$ ${coupon.min_order.toFixed(2)}` }));
        return;
      }
      let discount = 0;
      if (coupon.discount_type === 'PERCENT') {
        discount = subtotal * (coupon.discount_value / 100);
      } else {
        discount = Math.min(coupon.discount_value, subtotal);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valid: true, coupon, discount: parseFloat(discount.toFixed(2)) }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  // PATCH /api/coupons/:id (Ativar/desativar cupom)
  if (pathname.match(/^\/api\/coupons\/([a-z0-9_]+)$/) && method === 'PATCH') {
    const id = pathname.split('/')[3];
    try {
      const coupon = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
      if (!coupon) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Cupom não encontrado' }));
        return;
      }
      if (!requireTenantAuth(req, res, coupon.tenant_slug, ['ADMIN', 'CASHIER'])) return;
      const data = await parseJsonBody(req);
      const newActive = data.is_active !== undefined ? (data.is_active ? 1 : 0) : coupon.is_active;
      db.prepare('UPDATE coupons SET is_active = ? WHERE id = ?').run(newActive, id);
      const updated = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(updated));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  // DELETE /api/coupons/:id (Remover cupom)
  if (pathname.match(/^\/api\/coupons\/([a-z0-9_]+)$/) && method === 'DELETE') {
    const id = pathname.split('/')[3];
    const coupon = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
    if (!coupon) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Cupom não encontrado' }));
      return;
    }
    if (!requireTenantAuth(req, res, coupon.tenant_slug, ['ADMIN', 'CASHIER'])) return;
    db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, id }));
    return;
  }

  // ==========================================
  // HORÁRIOS DE FUNCIONAMENTO
  // ==========================================

  // GET /api/:slug/business-hours
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/business-hours$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    const hours = db.prepare('SELECT * FROM business_hours WHERE tenant_slug = ? ORDER BY day_of_week ASC').all(slug);
    const tenant = db.prepare('SELECT is_open FROM tenants WHERE slug = ?').get(slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ hours, is_open: tenant ? tenant.is_open : 1 }));
    return;
  }

  // POST /api/:slug/business-hours (Salvar horários - upsert completo)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/business-hours$/) && method === 'POST') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req);
      // data.hours = [{ day_of_week: 0-6, open_time: "09:00", close_time: "23:00", is_active: 1 }]
      db.prepare('DELETE FROM business_hours WHERE tenant_slug = ?').run(slug);
      const insert = db.prepare(`
        INSERT INTO business_hours (id, tenant_slug, day_of_week, open_time, close_time, is_active)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const h of (data.hours || [])) {
        insert.run('bh_' + Date.now() + '_' + h.day_of_week, slug, h.day_of_week, h.open_time || '09:00', h.close_time || '23:00', h.is_active !== undefined ? (h.is_active ? 1 : 0) : 1);
      }
      const hours = db.prepare('SELECT * FROM business_hours WHERE tenant_slug = ? ORDER BY day_of_week ASC').all(slug);
      broadcastEvent('HOURS_UPDATED', { slug, hours }, slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, hours }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  // PATCH /api/:slug/toggle-open (Abrir/fechar loja manualmente)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/toggle-open$/) && method === 'PATCH') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada' }));
      return;
    }
    const newOpen = tenant.is_open === 1 ? 0 : 1;
    db.prepare('UPDATE tenants SET is_open = ? WHERE slug = ?').run(newOpen, slug);
    broadcastEvent('STORE_TOGGLE', { slug, is_open: newOpen }, slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, is_open: newOpen }));
    return;
  }

  // GET /api/:slug/store-status (Verifica se loja está aberta no fuso America/Sao_Paulo - usado pela PWA)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/store-status$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    const tenant = db.prepare('SELECT is_open, name FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada' }));
      return;
    }
    const { dayOfWeek, currentTime } = getSaoPauloNow();
    const todayHours = db.prepare('SELECT * FROM business_hours WHERE tenant_slug = ? AND day_of_week = ? AND is_active = 1').get(slug, dayOfWeek);
    
    let autoOpen = true;
    let schedule = null;
    if (todayHours) {
      autoOpen = isWithinHours(currentTime, todayHours.open_time, todayHours.close_time);
      schedule = { open: todayHours.open_time, close: todayHours.close_time };
    }
    const isOpen = tenant.is_open === 1 && autoOpen;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ is_open: isOpen, manual: tenant.is_open, auto: autoOpen, schedule, name: tenant.name }));
    return;
  }

  

  // ==========================================
  // APIS DO SUPERADMIN
  // ==========================================
  if (pathname === '/api/tenants' && method === 'GET') {
    if (!requireSuperAdmin(req, res)) return;
    const tenants = db.prepare(`
      SELECT id, slug, name, email, phone, segment, plan_price, subscription_status,
             logo_url, banner_url, address, created_at, lat, lng, trial_ends_at,
             allow_pickup, is_open, plan_tier
      FROM tenants
      ORDER BY created_at DESC
    `).all();
    const totalStores = tenants.length;
    const activeStores = tenants.filter(t => t.subscription_status === 'ACTIVE').length;
    const trialStores = tenants.filter(t => t.subscription_status === 'TRIAL').length;
    const suspendedStores = tenants.filter(t => t.subscription_status === 'SUSPENDED').length;

    const mrr = tenants
      .filter(t => t.subscription_status === 'ACTIVE')
      .reduce((acc, t) => acc + (t.plan_price || 0), 0);

    // Estatísticas de pedidos agrupadas por loja
    const orderStats = db.prepare(`
      SELECT 
        tenant_slug, 
        COUNT(*) as order_count, 
        COALESCE(SUM(total), 0) as total_gmv,
        MAX(created_at) as last_order_at
      FROM orders 
      GROUP BY tenant_slug
    `).all();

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
  }

  

  if (pathname === '/api/tenants' && method === 'POST') {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const data = await parseJsonBody(req);
      if (!data.name || !data.slug) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nome e slug são obrigatórios' }));
        return;
      }

      const id = 't_' + Date.now();
      const slug = data.slug.toLowerCase().trim().replace(/[^a-z0-9-]/g, '-');
      const rawPass = String(data.password || '').trim();
      if (rawPass && rawPass.length < 6) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'A senha do lojista deve ter no mínimo 6 caracteres.' }));
        return;
      }
      const passHash = rawPass ? hashPassword(rawPass) : (!IS_PROD ? hashPassword('123456') : hashPassword(crypto.randomBytes(16).toString('hex')));
      const planTier = String(data.plan_tier || 'PRO').toUpperCase();
      if (!PLAN_PRICING[planTier]) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Plano inválido. Use START, PRO ou ENTERPRISE.' }));
        return;
      }
      const parsedPrice = data.plan_price !== undefined && data.plan_price !== '' ? parseFloat(data.plan_price) : NaN;
      const planPrice = !isNaN(parsedPrice) ? parsedPrice : PLAN_PRICING[planTier].monthly;
      const subStatus = String(data.subscription_status || 'ACTIVE').toUpperCase();
      if (!['ACTIVE', 'TRIAL', 'SUSPENDED'].includes(subStatus)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Status de assinatura inválido. Use ACTIVE, TRIAL ou SUSPENDED.' }));
        return;
      }
      const logoUrl = sanitizeImageUrl(data.logo_url) || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=200&q=80';
      const bannerUrl = sanitizeImageUrl(data.banner_url) || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&q=80';

      db.prepare(`
        INSERT INTO tenants (id, slug, name, email, phone, segment, plan_tier, plan_price, subscription_status, logo_url, banner_url, address, lat, lng, asaas_api_key, password_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        slug,
        data.name.trim(),
        String(data.email || '').trim().toLowerCase(),
        data.phone || '',
        data.segment || 'Alimentação',
        planTier,
        planPrice,
        subStatus,
        logoUrl,
        bannerUrl,
        data.address || 'Endereço da Loja',
        data.lat || -23.55052,
        data.lng || -46.633308,
        data.asaas_api_key || '',
        passHash
      );

      const created = db.prepare('SELECT * FROM tenants WHERE id = ?').get(id);
      const safeCreated = sanitizeTenant(created, { includeEmail: true });
      broadcastEvent('TENANT_CREATED', sanitizeTenant(created));

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(safeCreated));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // POST /api/superadmin/upload (Upload de imagem de logo/banner pelo SuperAdmin)
  if (pathname === '/api/superadmin/upload' && method === 'POST') {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const data = await parseJsonBody(req, 5 * 1024 * 1024);
      const kind = String(data.kind || 'image').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 16) || 'image';
      const slugHint = String(data.slug || 'store').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'store';
      const saved = saveUploadedImage({ dataUrl: data.dataUrl, prefix: `${slugHint}_${kind}` });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, ...saved }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  if (pathname.startsWith('/api/tenants/') && pathname.endsWith('/toggle-status') && method === 'PATCH') {
    if (!requireSuperAdmin(req, res)) return;
    const parts = pathname.split('/');
    const slug = parts[3];
    const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Restaurante não encontrado' }));
      return;
    }

    const newStatus = tenant.subscription_status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    db.prepare('UPDATE tenants SET subscription_status = ? WHERE slug = ?').run(newStatus, slug);
    broadcastEvent('TENANT_STATUS_CHANGED', { slug, subscription_status: newStatus });

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, slug, subscription_status: newStatus }));
    return;
  }

  // POST /api/tenants/:slug/impersonate (SuperAdmin entra no painel KDS/Cardápio de qualquer loja sem precisar da senha dela)
  const tenantImpersonateMatch = pathname.match(/^\/api\/tenants\/([a-z0-9-]+)\/impersonate$/);
  if (tenantImpersonateMatch && method === 'POST') {
    if (!requireSuperAdmin(req, res)) return;
    const slug = tenantImpersonateMatch[1];
    const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Restaurante não encontrado' }));
      return;
    }
    const sess = createSession({
      type: 'TENANT',
      slug: tenant.slug,
      subject: `${tenant.name} (SuperAdmin)`,
      role: 'ADMIN'
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      success: true,
      token: sess.token,
      redirect: `/loja/${tenant.slug}/kds`,
      tenant: sanitizeTenant(tenant, { includeEmail: true })
    }));
    return;
  }

  // PATCH /api/tenants/:slug (Editar dados, plano, senha e imagens da loja no SuperAdmin)
  const tenantSingleMatch = pathname.match(/^\/api\/tenants\/([a-z0-9-]+)$/);
  if (tenantSingleMatch && (method === 'PATCH' || method === 'PUT')) {
    if (!requireSuperAdmin(req, res)) return;
    const slug = tenantSingleMatch[1];
    try {
      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Restaurante não encontrado' }));
        return;
      }
      const data = await parseJsonBody(req);
      const name = data.name !== undefined ? String(data.name).trim() : tenant.name;
      const email = data.email !== undefined ? String(data.email).trim().toLowerCase() : (tenant.email || '');
      const phone = data.phone !== undefined ? String(data.phone).trim() : tenant.phone;
      const segment = data.segment !== undefined ? String(data.segment).trim() : tenant.segment;
      const address = data.address !== undefined ? String(data.address).trim() : tenant.address;

      let passHash = tenant.password_hash;
      const newPassword = data.password !== undefined ? String(data.password).trim() : '';
      if (newPassword) {
        if (newPassword.length < 6) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'A nova senha do lojista deve ter no mínimo 6 caracteres.' }));
          return;
        }
        passHash = hashPassword(newPassword);
      }

      let planTier = tenant.plan_tier || 'PRO';
      if (data.plan_tier !== undefined) {
        const candidateTier = String(data.plan_tier).toUpperCase().trim();
        if (!PLAN_PRICING[candidateTier]) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Plano inválido. Use START, PRO ou ENTERPRISE.' }));
          return;
        }
        planTier = candidateTier;
      }

      let planPrice = tenant.plan_price;
      if (data.plan_price !== undefined && data.plan_price !== '') {
        const parsed = parseFloat(data.plan_price);
        if (!isNaN(parsed) && parsed >= 0) planPrice = parsed;
      } else if (data.plan_tier !== undefined) {
        planPrice = PLAN_PRICING[planTier].monthly;
      }

      let subStatus = tenant.subscription_status;
      if (data.subscription_status !== undefined) {
        const candidateStatus = String(data.subscription_status).toUpperCase().trim();
        if (!['ACTIVE', 'TRIAL', 'SUSPENDED'].includes(candidateStatus)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Status de assinatura inválido. Use ACTIVE, TRIAL ou SUSPENDED.' }));
          return;
        }
        subStatus = candidateStatus;
      }

      const logoUrl = data.logo_url !== undefined ? (sanitizeImageUrl(data.logo_url) || tenant.logo_url) : tenant.logo_url;
      const bannerUrl = data.banner_url !== undefined ? (sanitizeImageUrl(data.banner_url) || tenant.banner_url) : tenant.banner_url;

      db.prepare(`
        UPDATE tenants
        SET name = ?, email = ?, phone = ?, segment = ?, address = ?, plan_tier = ?, plan_price = ?, subscription_status = ?, logo_url = ?, banner_url = ?, password_hash = ?
        WHERE slug = ?
      `).run(name, email, phone, segment, address, planTier, planPrice, subStatus, logoUrl, bannerUrl, passHash, slug);

      const updated = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      const safeUpdated = sanitizeTenant(updated, { includeEmail: true });
      broadcastEvent('TENANT_UPDATED', sanitizeTenant(updated), slug);
      broadcastEvent('PLAN_UPDATED', { slug, plan_tier: planTier, plan_price: planPrice }, slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, tenant: safeUpdated }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // DELETE /api/tenants/:slug (Excluir loja e todos os seus dados no SuperAdmin)
  if (tenantSingleMatch && method === 'DELETE') {
    if (!requireSuperAdmin(req, res)) return;
    const slug = tenantSingleMatch[1];
    try {
      const tenant = db.prepare('SELECT id, slug, name FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Restaurante não encontrado' }));
        return;
      }
      db.exec('BEGIN');
      db.prepare('DELETE FROM cash_movements WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM cash_shifts WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM orders WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM products WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM delivery_zones WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM drivers WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM coupons WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM business_hours WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM dining_tables WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM store_users WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM webhook_logs WHERE tenant_slug = ?').run(slug);
      db.prepare('DELETE FROM sessions WHERE slug = ?').run(slug);
      db.prepare('DELETE FROM tenants WHERE slug = ?').run(slug);
      db.exec('COMMIT');

      for (const [tok, s] of activeSessions.entries()) {
        if (s.slug === slug) activeSessions.delete(tok);
      }

      broadcastEvent('TENANT_DELETED', { slug });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, slug, message: 'Restaurante excluído com sucesso!' }));
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch (e) {}
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao excluir restaurante: ' + err.message }));
    }
    return;
  }

  

  // ==========================================
  // APIS MULTI-TENANT (LOJISTA, CARDÁPIO, MOTOBOYS, KDS)
  // ==========================================

  // GET /api/:slug/info
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/info$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(sanitizeTenant(tenant)));
    return;
  }

  // POST /api/:slug/upload (Upload de imagem de logo, banner ou produto pela loja)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/upload$/) && method === 'POST') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req, 5 * 1024 * 1024);
      const kind = String(data.kind || 'image').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 16) || 'image';
      const saved = saveUploadedImage({ dataUrl: data.dataUrl, prefix: `${slug}_${kind}` });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, ...saved }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // PATCH /api/:slug/profile (Atualizar Meu Perfil / Endereço / CEP / Coordenadas do Mapa)
  const profileMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/profile$/);
  if (profileMatch && (method === 'PATCH' || method === 'PUT')) {
    const slug = profileMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    try {
      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Loja não encontrada' }));
        return;
      }
      const data = await parseJsonBody(req);
      const name = data.name !== undefined ? String(data.name).trim() : tenant.name;
      const phone = data.phone !== undefined ? String(data.phone).trim() : tenant.phone;
      const segment = data.segment !== undefined ? String(data.segment).trim() : tenant.segment;
      const logoUrl = data.logo_url !== undefined ? (sanitizeImageUrl(data.logo_url) || tenant.logo_url) : tenant.logo_url;
      const bannerUrl = data.banner_url !== undefined ? (sanitizeImageUrl(data.banner_url) || tenant.banner_url) : tenant.banner_url;
      const allowPickup = data.allow_pickup !== undefined ? (data.allow_pickup ? 1 : 0) : tenant.allow_pickup;
      const VALID_THEMES = ['ruby_ifood', 'brasa_burger', 'acai_roxo', 'verde_natural', 'oceano_azul', 'sushi_gourmet', 'cafe_bistro', 'rosa_doceria'];
      const themeId = data.theme_id !== undefined && VALID_THEMES.includes(String(data.theme_id).trim())
        ? String(data.theme_id).trim()
        : (tenant.theme_id || 'ruby_ifood');

      let cep = data.cep !== undefined ? String(data.cep).trim() : (tenant.cep || '');
      let address = data.address !== undefined ? String(data.address).trim() : (tenant.address || '');
      let lat = data.lat !== undefined && data.lat !== '' ? parseFloat(data.lat) : tenant.lat;
      let lng = data.lng !== undefined && data.lng !== '' ? parseFloat(data.lng) : tenant.lng;

      // Sincronizar mapa se solicitado ou se CEP/endereço mudou sem lat/lng manual
      const addressChanged = address !== (tenant.address || '') || cep !== (tenant.cep || '');
      if (data.syncMap || (addressChanged && data.lat === undefined && data.lng === undefined)) {
        const geo = await geocodeAddressOrCep({ cep, address });
        if (geo.cep) cep = geo.cep;
        if (geo.address && !address) address = geo.address;
        if (geo.lat !== null && geo.lng !== null) {
          lat = geo.lat;
          lng = geo.lng;
        }
      }

      db.prepare(`
        UPDATE tenants
        SET name = ?, phone = ?, segment = ?, cep = ?, address = ?, lat = ?, lng = ?,
            logo_url = ?, banner_url = ?, allow_pickup = ?, theme_id = ?
        WHERE slug = ?
      `).run(name, phone, segment, cep, address, lat, lng, logoUrl, bannerUrl, allowPickup, themeId, slug);

      const updated = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      const safeUpdated = sanitizeTenant(updated);
      broadcastEvent('TENANT_UPDATED', safeUpdated, slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, tenant: safeUpdated }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // POST /api/:slug/plan (Alterar Plano SaaS: START, PRO, ENTERPRISE)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/plan$/) && method === 'POST') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    try {
      const data = await parseJsonBody(req);
      const tier = String(data.plan_tier || 'PRO').toUpperCase();
      if (!PLAN_PRICING[tier]) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Plano inválido. Use START, PRO ou ENTERPRISE.' }));
        return;
      }
      const price = PLAN_PRICING[tier].monthly;
      db.prepare('UPDATE tenants SET plan_tier = ?, plan_price = ? WHERE slug = ?').run(tier, price, slug);
      const updatedTenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      if (!updatedTenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Loja não encontrada.' }));
        return;
      }
      const safeTenant = sanitizeTenant(updatedTenant);
      broadcastEvent('PLAN_UPDATED', { slug, plan_tier: tier, plan_price: price }, slug);
      broadcastEvent('TENANT_UPDATED', safeTenant, slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, plan_tier: tier, plan_price: price, tenant: safeTenant }));
      return;
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao atualizar plano: ' + e.message }));
      return;
    }
  }

  

  // GET /api/:slug/products
  if ((pathname.endsWith('/products') || pathname === '/api/products') && method === 'GET') {
    let slug = 'bella-italia';
    const match = pathname.match(/^\/api\/([a-z0-9-]+)\/products$/);
    if (match) slug = match[1];

    // B-04: Bloquear cardápio de lojas suspensas
    const tenantCheck = db.prepare('SELECT subscription_status FROM tenants WHERE slug = ?').get(slug);
    if (!tenantCheck) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada.' }));
      return;
    }
    if (tenantCheck.subscription_status === 'SUSPENDED') {
      const sess = getSessionFromReq(req);
      const canPreview = sess && (sess.type === 'SUPERADMIN' || (sess.type === 'TENANT' && sess.slug === slug));
      if (!canPreview) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Esta loja está temporariamente indisponível.' }));
        return;
      }
    }

    const products = db.prepare('SELECT * FROM products WHERE tenant_slug = ? ORDER BY category, name').all(slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(products));
    return;
  }

  

  // POST /api/:slug/products (Criar ou Atualizar Produto)
  if ((pathname.endsWith('/products') || pathname === '/api/products') && method === 'POST') {
    try {
      let slug = 'bella-italia';
      const match = pathname.match(/^\/api\/([a-z0-9-]+)\/products$/);
      if (match) slug = match[1];
      if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;

      const data = await parseJsonBody(req);
      const parsedPrice = parseFloat(data.price);
      if (!data.name || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nome e preço válido (> 0) são obrigatórios' }));
        return;
      }

      const optionsJson = data.options 
        ? (typeof data.options === 'string' ? data.options : JSON.stringify(data.options))
        : (data.options_json || null);
      const defaultProductImg = 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&q=80';
      const safeImageUrl = sanitizeImageUrl(data.image_url, '') || defaultProductImg;

      if (data.id) {
        // Atualizar produto existente
        db.prepare(`
          UPDATE products 
          SET name = ?, description = ?, price = ?, category = ?, image_url = ?, options_json = ?
          WHERE id = ? AND tenant_slug = ?
        `).run(
          data.name.trim(),
          data.description || '',
          parsedPrice,
          data.category || 'geral',
          safeImageUrl,
          optionsJson,
          data.id,
          slug
        );
        const updated = db.prepare('SELECT * FROM products WHERE id = ? AND tenant_slug = ?').get(data.id, slug);
        if (!updated) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Produto não encontrado para esta loja.' }));
          return;
        }
        broadcastEvent('PRODUCT_UPDATED', updated, slug);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(updated));
        return;
      }

      const id = 'p_' + Date.now();
      db.prepare(`
        INSERT INTO products (id, tenant_slug, name, description, price, category, image_url, is_paused, options_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        id,
        slug,
        data.name.trim(),
        data.description || '',
        parsedPrice,
        data.category || 'geral',
        safeImageUrl,
        optionsJson
      );

      const created = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      broadcastEvent('PRODUCT_UPDATED', created, slug);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(created));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // PATCH /api/products/:id/toggle-pause (1-Clique para pausar item esgotado)
  if (pathname.startsWith('/api/products/') && pathname.endsWith('/toggle-pause') && method === 'PATCH') {
    const parts = pathname.split('/');
    const prodId = parts[3];
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(prodId);
    if (!product) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Produto não encontrado' }));
      return;
    }
    if (!requireTenantAuth(req, res, product.tenant_slug, ['ADMIN', 'CASHIER'])) return;

    const newPaused = product.is_paused === 1 ? 0 : 1;
    db.prepare('UPDATE products SET is_paused = ? WHERE id = ?').run(newPaused, prodId);
    broadcastEvent('PRODUCT_PAUSED_CHANGED', { id: prodId, is_paused: newPaused }, product.tenant_slug);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, id: prodId, is_paused: newPaused }));
    return;
  }

  

  // DELETE /api/products/:id
  if (pathname.startsWith('/api/products/') && method === 'DELETE') {
    const parts = pathname.split('/');
    const prodId = parts[3];
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(prodId);
    if (!product) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Produto não encontrado' }));
      return;
    }
    if (!requireTenantAuth(req, res, product.tenant_slug, ['ADMIN', 'CASHIER'])) return;
    db.prepare('DELETE FROM products WHERE id = ?').run(prodId);
    broadcastEvent('PRODUCT_UPDATED', { deletedId: prodId }, product.tenant_slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, id: prodId }));
    return;
  }

  

  // ==========================================
  // FROTA DE MOTOBOYS DA LOJA
  // ==========================================

  // POST /api/:slug/drivers/login (Login do Motoboy com PIN protegido por scrypt)
  const driverLoginMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/drivers\/login$/);
  if (driverLoginMatch && method === 'POST') {
    const slug = driverLoginMatch[1];
    if (!checkRateLimit('driver_login', `${clientIp}:${slug}`, 10, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const data = await parseJsonBody(req);
      const pin = String(data.pin || '').trim();
      const driverId = String(data.driverId || data.driver_id || '').trim();
      const rawPhone = String(data.phone || '').replace(/\D/g, '');

      if (!pin || (!driverId && !rawPhone)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Selecione o entregador (ou informe telefone) e digite o PIN.' }));
        return;
      }

      let driver = null;
      if (driverId) {
        const candidate = db.prepare('SELECT * FROM drivers WHERE id = ? AND tenant_slug = ?').get(driverId, slug);
        if (candidate && candidate.pin_hash && verifyPassword(pin, candidate.pin_hash)) {
          driver = candidate;
        }
      } else {
        const list = db.prepare('SELECT * FROM drivers WHERE tenant_slug = ?').all(slug);
        driver = list.find(d => String(d.phone || '').replace(/\D/g, '') === rawPhone && d.pin_hash && verifyPassword(pin, d.pin_hash)) || null;
      }

      if (!driver) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'PIN de entregador inválido.' }));
        return;
      }

      const sess = createSession({ type: 'DRIVER', slug, subject: driver.id, role: 'DRIVER' });
      const { pin_hash, ...safeDriver } = driver;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, token: sess.token, driver: safeDriver }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // GET /api/:slug/drivers
  if ((pathname.endsWith('/drivers') || pathname === '/api/drivers') && method === 'GET') {
    let slug = 'bella-italia';
    const match = pathname.match(/^\/api\/([a-z0-9-]+)\/drivers$/);
    if (match) slug = match[1];

    const sess = getSessionFromReq(req);
    const isStoreAuth = !!sess && (sess.type === 'SUPERADMIN' || (sess.type === 'TENANT' && sess.slug === slug));
    const isDriverAuth = !!sess && sess.type === 'DRIVER' && sess.slug === slug;
    const drivers = db.prepare('SELECT id, tenant_slug, name, phone, vehicle, fee_per_delivery, status, lat, lng FROM drivers WHERE tenant_slug = ? ORDER BY name').all(slug);
    const result = isStoreAuth
      ? drivers
      : drivers.map(d => {
          if (isDriverAuth && d.id === sess.subject) return d;
          return {
            id: d.id,
            tenant_slug: d.tenant_slug,
            name: d.name,
            vehicle: d.vehicle,
            status: d.status
          };
        });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
    return;
  }

  

  // POST /api/:slug/drivers (Cadastrar motoboy na loja)
  if ((pathname.endsWith('/drivers') || pathname === '/api/drivers') && method === 'POST') {
    try {
      let slug = 'bella-italia';
      const match = pathname.match(/^\/api\/([a-z0-9-]+)\/drivers$/);
      if (match) slug = match[1];
      if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;

      const data = await parseJsonBody(req);
      if (!data.name) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nome do motoboy é obrigatório' }));
        return;
      }

      const id = 'd_' + Date.now();
      const tenant = db.prepare('SELECT lat, lng FROM tenants WHERE slug = ?').get(slug);
      const baseLat = tenant ? tenant.lat : -23.55052;
      const baseLng = tenant ? tenant.lng : -46.633308;
      const rawPin = String(data.pin || '1234').trim();
      const pinHash = hashPassword(rawPin);

      const rawFee = data.fee_per_delivery;
      let feePerDelivery = null;
      if (rawFee !== undefined && rawFee !== null && String(rawFee).trim() !== '') {
        const parsedFee = parseFloat(String(rawFee).replace(',', '.'));
        if (!Number.isFinite(parsedFee) || parsedFee < 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Taxa fixa inválida. Informe um valor >= 0 ou deixe vazio para usar a taxa do pedido.' }));
          return;
        }
        feePerDelivery = parsedFee;
      }

      db.prepare(`
        INSERT INTO drivers (id, tenant_slug, name, phone, vehicle, fee_per_delivery, status, lat, lng, pin_hash)
        VALUES (?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?, ?)
      `).run(
        id,
        slug,
        data.name.trim(),
        data.phone || '',
        data.vehicle || 'Moto',
        feePerDelivery,
        baseLat + (Math.random() - 0.5) * 0.01,
        baseLng + (Math.random() - 0.5) * 0.01,
        pinHash
      );

      const created = db.prepare('SELECT id, tenant_slug, name, phone, vehicle, fee_per_delivery, status, lat, lng FROM drivers WHERE id = ?').get(id);
      broadcastEvent('DRIVERS_UPDATED', { action: 'CREATED', driver: created }, slug);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(created));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  // PATCH /api/drivers/:id/status (Atualizar status online/pausa do motoboy ou redefinir PIN pela loja)
  if (pathname.startsWith('/api/drivers/') && pathname.endsWith('/status') && method === 'PATCH') {
    const parts = pathname.split('/');
    const driverId = parts[3];
    try {
      const driver = db.prepare('SELECT id, tenant_slug, name, vehicle, status, fee_per_delivery FROM drivers WHERE id = ?').get(driverId);
      if (!driver) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Motoboy não encontrado.' }));
        return;
      }
      const sess = requireDriverOrTenantAuth(req, res, driver.tenant_slug);
      if (!sess) return;
      if (sess.type === 'DRIVER' && sess.subject !== driverId) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Entregador só pode alterar o próprio status.' }));
        return;
      }

      const data = await parseJsonBody(req);
      let nextStatus = driver.status;
      if (data.status !== undefined) {
        const candidate = String(data.status).toUpperCase();
        if (!['AVAILABLE', 'BUSY', 'OFFLINE'].includes(candidate)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Status inválido. Use AVAILABLE, BUSY ou OFFLINE.' }));
          return;
        }
        nextStatus = candidate;
      }

      if (data.pin !== undefined && sess.type !== 'DRIVER') {
        const newPin = String(data.pin).trim();
        if (newPin.length < 4) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'O PIN deve ter pelo menos 4 dígitos.' }));
          return;
        }
        db.prepare('UPDATE drivers SET status = ?, pin_hash = ? WHERE id = ?').run(nextStatus, hashPassword(newPin), driverId);
      } else {
        db.prepare('UPDATE drivers SET status = ? WHERE id = ?').run(nextStatus, driverId);
      }

      const updated = db.prepare('SELECT id, tenant_slug, name, phone, vehicle, fee_per_delivery, status, lat, lng FROM drivers WHERE id = ?').get(driverId);
      broadcastEvent('DRIVERS_UPDATED', { action: 'STATUS_UPDATED', driver: updated }, driver.tenant_slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, driver: updated }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  

  // DELETE /api/drivers/:id (Remover motoboy da loja)
  if (pathname.startsWith('/api/drivers/') && method === 'DELETE') {
    const parts = pathname.split('/');
    const driverId = parts[3];
    const driver = db.prepare('SELECT * FROM drivers WHERE id = ?').get(driverId);
    if (!driver) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Motoboy não encontrado' }));
      return;
    }
    if (!requireTenantAuth(req, res, driver.tenant_slug, ['ADMIN', 'CASHIER'])) return;
    try {
      db.exec('BEGIN');
      db.prepare('UPDATE orders SET driver_id = NULL WHERE driver_id = ?').run(driverId);
      db.prepare("DELETE FROM sessions WHERE type = 'DRIVER' AND subject = ?").run(driverId);
      db.prepare('DELETE FROM drivers WHERE id = ?').run(driverId);
      db.exec('COMMIT');
      for (const [tok, s] of activeSessions.entries()) {
        if (s.type === 'DRIVER' && s.subject === driverId) activeSessions.delete(tok);
      }
      broadcastEvent('DRIVERS_UPDATED', { action: 'DELETED', driverId }, driver.tenant_slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, driverId }));
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch (e) {}
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro ao remover motoboy: ' + err.message }));
    }
    return;
  }

  

  // POST /api/drivers/:id/location (Atualizar GPS do motoboy autenticado)
  if (pathname.startsWith('/api/drivers/') && pathname.endsWith('/location') && method === 'POST') {
    const parts = pathname.split('/');
    const driverId = parts[3];
    try {
      const driver = db.prepare('SELECT id, tenant_slug FROM drivers WHERE id = ?').get(driverId);
      if (!driver) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Motoboy não encontrado.' }));
        return;
      }
      const sess = requireDriverOrTenantAuth(req, res, driver.tenant_slug);
      if (!sess) return;
      if (sess.type === 'DRIVER' && sess.subject !== driverId) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Entregador só pode atualizar a própria localização.' }));
        return;
      }
      const body = await parseJsonBody(req);
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Coordenadas inválidas.' }));
        return;
      }
      db.prepare('UPDATE drivers SET lat = ?, lng = ? WHERE id = ?').run(lat, lng, driverId);
      broadcastEvent('DRIVER_LOCATION_UPDATED', { driverId, lat, lng }, driver.tenant_slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, driverId, lat, lng }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // GET /api/:slug/settlement (Fechamento financeiro da noite por motoboy - sem N+1)
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/settlement$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    const rows = db.prepare(`
      SELECT d.id, d.name, d.vehicle, d.phone, d.fee_per_delivery,
             COUNT(o.id) as deliveries_count,
             COALESCE(SUM(o.delivery_fee), 0) as order_fees_sum
      FROM drivers d
      LEFT JOIN orders o
        ON o.tenant_slug = d.tenant_slug AND o.driver_id = d.id AND o.status = 'DELIVERED'
      WHERE d.tenant_slug = ?
      GROUP BY d.id
      ORDER BY d.name ASC
    `).all(slug);

    const report = rows.map(d => {
      const hasFixedFee = d.fee_per_delivery !== null && d.fee_per_delivery !== undefined;
      const fee = hasFixedFee ? Number(d.fee_per_delivery) : null;
      const deliveries = d.deliveries_count || 0;
      const totalEarnings = hasFixedFee
        ? deliveries * fee
        : Number(d.order_fees_sum || 0);
      return {
        driverId: d.id,
        driverName: d.name,
        vehicle: d.vehicle,
        phone: d.phone,
        deliveriesCount: deliveries,
        feeMode: hasFixedFee ? 'FIXED' : 'ORDER_FEE',
        feePerDelivery: fee,
        totalEarnings: Number(totalEarnings.toFixed(2))
      };
    });

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(report));
    return;
  }

  

  // ==========================================
  // PEDIDOS & INTEGRAÇÃO PIX ASAAS
  // ==========================================

  // GET /api/:slug/orders (com colunas explícitas, paginação por cursor e visão limitada para motoboy)
  if (!pathname.startsWith('/api/v1/') && (pathname.endsWith('/orders') || pathname === '/api/orders') && method === 'GET') {
    let slug = 'bella-italia';
    const match = pathname.match(/^\/api\/([a-z0-9-]+)\/orders$/);
    if (match) slug = match[1];

    // B-05: Verificar se tenant existe
    const tenantExists = db.prepare('SELECT id FROM tenants WHERE slug = ?').get(slug);
    if (!tenantExists) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada.' }));
      return;
    }

    const view = parsedUrl.searchParams.get('view');
    if (view === 'driver') {
      const sess = requireDriverOrTenantAuth(req, res, slug);
      if (!sess) return;
      const isDriver = sess.type === 'DRIVER';
      const activeOrders = isDriver
        ? db.prepare(`
            SELECT id, tenant_slug, order_number, customer_name, customer_address, neighborhood,
                   delivery_fee, total, payment_method, payment_status, change_for, notes, status, driver_id,
                   route_stop, delivery_mode, lat, lng, created_at
            FROM orders
            WHERE tenant_slug = ? AND driver_id = ? AND status IN ('IN_TRANSIT', 'READY_FOR_PICKUP')
            ORDER BY route_stop ASC, created_at DESC
            LIMIT 100
          `).all(slug, sess.subject)
        : db.prepare(`
            SELECT id, tenant_slug, order_number, customer_name, customer_address, neighborhood,
                   delivery_fee, total, payment_method, payment_status, change_for, notes, status, driver_id,
                   route_stop, delivery_mode, lat, lng, created_at
            FROM orders
            WHERE tenant_slug = ? AND status IN ('IN_TRANSIT', 'READY_FOR_PICKUP')
            ORDER BY route_stop ASC, created_at DESC
            LIMIT 100
          `).all(slug);
      const deliveredToday = isDriver
        ? db.prepare(`
            SELECT id, tenant_slug, order_number, delivery_fee, status, driver_id, created_at
            FROM orders
            WHERE tenant_slug = ? AND driver_id = ? AND status = 'DELIVERED' AND date(created_at, '-3 hours') = date('now', '-3 hours')
            ORDER BY created_at DESC
            LIMIT 200
          `).all(slug, sess.subject)
        : db.prepare(`
            SELECT id, tenant_slug, order_number, delivery_fee, status, driver_id, created_at
            FROM orders
            WHERE tenant_slug = ? AND status = 'DELIVERED' AND date(created_at, '-3 hours') = date('now', '-3 hours')
            ORDER BY created_at DESC
            LIMIT 200
          `).all(slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([...activeOrders, ...deliveredToday]));
      return;
    }

    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER', 'KITCHEN'])) return;

    const limitParam = parseInt(parsedUrl.searchParams.get('limit') || '100', 10);
    const limit = Math.min(Math.max(isNaN(limitParam) ? 100 : limitParam, 1), 200);
    const before = parsedUrl.searchParams.get('before');
    const paginated = parsedUrl.searchParams.get('paginated') === '1';

    const cols = `id, tenant_slug, order_number, customer_name, customer_phone, customer_address,
                  neighborhood, items_json, subtotal, delivery_fee, discount, coupon_code, total,
                  payment_method, payment_status, status, pin_code, driver_id, route_stop,
                  lat, lng, delivery_mode, order_source, table_number, change_for, notes, order_type, created_at`;

    const orders = before
      ? db.prepare(`SELECT ${cols} FROM orders WHERE tenant_slug = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?`).all(slug, before, limit + 1)
      : db.prepare(`SELECT ${cols} FROM orders WHERE tenant_slug = ? ORDER BY created_at DESC LIMIT ?`).all(slug, limit + 1);

    const hasMore = orders.length > limit;
    const slice = hasMore ? orders.slice(0, limit) : orders;
    const formatted = slice.map(o => ({
      ...o,
      items: JSON.parse(o.items_json || '[]')
    }));

    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (paginated) {
      const nextCursor = hasMore && slice.length > 0 ? slice[slice.length - 1].created_at : null;
      res.end(JSON.stringify({ items: formatted, nextCursor, hasMore }));
    } else {
      res.end(JSON.stringify(formatted));
    }
    return;
  }

  

  // GET /api/orders/:id/status (Consultar status individual de pedido/pagamento sem expor PIN)
  if (pathname.match(/^\/api\/orders\/([a-z0-9_-]+)\/status$/) && method === 'GET') {
    const orderId = pathname.split('/')[3];
    const order = db.prepare('SELECT id, order_number, status, payment_status, total FROM orders WHERE id = ?').get(orderId);
    if (!order) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Pedido não encontrado' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(order));
    return;
  }

  

  // POST /api/:slug/orders (Criar Pedido com PIX Asaas e validação de integridade de preço/tenant)
  if (!pathname.startsWith('/api/v1/') && (pathname.endsWith('/orders') || pathname === '/api/orders') && method === 'POST') {
    if (!checkRateLimit('create_order', clientIp, 30, 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      let slug = 'bella-italia';
      const match = pathname.match(/^\/api\/([a-z0-9-]+)\/orders$/);
      if (match) slug = match[1];

      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Loja não encontrada.' }));
        return;
      }
      if (tenant.subscription_status === 'SUSPENDED') {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Esta loja está temporariamente indisponível para pedidos.' }));
        return;
      }
      if (tenant.is_open === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Esta loja está fechada no momento e não está recebendo novos pedidos.' }));
        return;
      }

      // Validar horário automático de funcionamento no fuso America/Sao_Paulo
      const { dayOfWeek, currentTime } = getSaoPauloNow();
      const todayHours = db.prepare('SELECT * FROM business_hours WHERE tenant_slug = ? AND day_of_week = ? AND is_active = 1').get(slug, dayOfWeek);
      if (todayHours && !isWithinHours(currentTime, todayHours.open_time, todayHours.close_time)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Esta loja está fora do horário de funcionamento (${todayHours.open_time} às ${todayHours.close_time}).` }));
        return;
      }

      const data = await parseJsonBody(req);

      // B-01: Normalizar campo items — aceita tanto `items` (array) quanto `items_json` (string JSON)
      if (!data.items && data.items_json) {
        try {
          data.items = typeof data.items_json === 'string'
            ? JSON.parse(data.items_json)
            : data.items_json;
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Campo items_json inválido. Envie um JSON array válido.' }));
          return;
        }
      }

      // Validação antecipada de campos obrigatórios
      if (!Array.isArray(data.items) || data.items.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'O pedido deve conter ao menos um item (campo items).' }));
        return;
      }
      if (!data.customer_name || !data.customer_phone || !data.customer_address) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Campos obrigatórios: customer_name, customer_phone, customer_address.' }));
        return;
      }

      // Validação autoritativa de preços, opcionais e quantidades contra o catálogo da loja
      const catalogRows = db.prepare('SELECT id, price, is_paused, category, options_json FROM products WHERE tenant_slug = ?').all(slug);
      const catalogMap = new Map(catalogRows.map(p => [p.id, p]));
      let computedSubtotal = 0;

      for (const item of data.items) {
        const qty = Number(item?.quantity ?? item?.qty ?? 1);
        const unitPrice = Number(item?.price);
        if (!Number.isFinite(qty) || qty < 1 || qty > 100 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Item do pedido com preço ou quantidade inválida.' }));
          return;
        }
        const prodId = item?.id || item?.productId;
        if (catalogRows.length > 0 && (!prodId || !catalogMap.has(prodId))) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Item "${item?.name || prodId || 'desconhecido'}" não encontrado no cardápio desta loja.` }));
          return;
        }
        if (prodId && catalogMap.has(prodId)) {
          const catalogItem = catalogMap.get(prodId);
          if (catalogItem.is_paused === 1) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `O item "${item.name || prodId}" está temporariamente pausado.` }));
            return;
          }

          const optList = Array.isArray(item.selectedOptions)
            ? item.selectedOptions
            : (Array.isArray(item.addons) ? item.addons : []);
          const groups = getAuthoritativeOptionGroups(catalogItem);
          const allowedById = new Map();
          const allowedByName = new Map();
          for (const g of groups) {
            for (const opt of (g.items || [])) {
              if (opt.id) allowedById.set(String(opt.id).trim().toLowerCase(), opt);
              if (opt.name) allowedByName.set(String(opt.name).trim().toLowerCase(), opt);
            }
          }

          let serverAddonsTotal = 0;
          for (const chosen of optList) {
            const chosenId = String(chosen?.id || '').trim().toLowerCase();
            const chosenName = String(chosen?.name || '').trim().toLowerCase();
            const matchedOpt = (chosenId && allowedById.get(chosenId)) || (chosenName && allowedByName.get(chosenName));
            if (!matchedOpt || Number(chosen?.price) < 0) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: `Adicional inválido "${chosen?.name || chosen?.id || ''}" para o item selecionado.` }));
              return;
            }
            const authoritativeOptPrice = Number(matchedOpt.price) || 0;
            serverAddonsTotal += authoritativeOptPrice;
            chosen.price = authoritativeOptPrice;
          }

          const authoritativeUnitPrice = Number(catalogItem.price) + serverAddonsTotal;
          if (unitPrice + 0.01 < authoritativeUnitPrice) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Divergência de preço detectada no pedido. Atualize o cardápio e tente novamente.' }));
            return;
          }
          item.price = authoritativeUnitPrice;
          computedSubtotal += authoritativeUnitPrice * qty;
        } else {
          computedSubtotal += unitPrice * qty;
        }
      }

      const orderId = 'ord_' + Date.now();
      const pinCode = Math.floor(1000 + Math.random() * 9000).toString();
      
      const lastOrder = db.prepare('SELECT MAX(order_number) as max_num FROM orders WHERE tenant_slug = ?').get(slug);
      const nextNum = (lastOrder && lastOrder.max_num) ? lastOrder.max_num + 1 : 1001;

      const subtotal = parseFloat(computedSubtotal.toFixed(2));
      const deliveryMode = data.delivery_mode || 'DELIVERY'; // 'DELIVERY' ou 'PICKUP'
      let deliveryFee = 0.00;

      // Coordenadas reais do cliente
      const baseLat = tenant.lat || -23.55052;
      const baseLng = tenant.lng || -46.633308;
      let orderLat = (data.customer_lat !== undefined && data.customer_lat !== null && Number.isFinite(parseFloat(data.customer_lat)))
        ? parseFloat(data.customer_lat)
        : null;
      let orderLng = (data.customer_lng !== undefined && data.customer_lng !== null && Number.isFinite(parseFloat(data.customer_lng)))
        ? parseFloat(data.customer_lng)
        : null;

      if (deliveryMode === 'DELIVERY') {
        const zone = db.prepare('SELECT * FROM delivery_zones WHERE tenant_slug = ? AND name = ? AND is_active = 1').get(slug, data.neighborhood || '');
        if (zone) {
          deliveryFee = Number(zone.fee);
          if (subtotal < zone.min_order) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: `Pedido mínimo para o bairro ${zone.name} é de R$ ${zone.min_order.toFixed(2)}. Faltam R$ ${(zone.min_order - subtotal).toFixed(2)}.`
            }));
            return;
          }
        } else {
          if ((orderLat === null || orderLng === null) && (data.customer_cep || data.customer_address)) {
            const geo = await geocodeAddressOrCep({ cep: data.customer_cep || '', address: data.customer_address || '' }).catch(() => ({ lat: null, lng: null }));
            if (geo && geo.lat !== null && geo.lng !== null) {
              orderLat = geo.lat;
              orderLng = geo.lng;
            }
          }
          if (orderLat !== null && orderLng !== null && tenant.lat && tenant.lng) {
            const distanceKm = haversineKm(tenant.lat, tenant.lng, orderLat, orderLng);
            if (distanceKm > 20) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({
                error: `Endereço fora da área de entrega (${distanceKm.toFixed(1)} km da loja; limite de 20 km).`
              }));
              return;
            }
            const radiusZones = db.prepare('SELECT * FROM delivery_zones WHERE tenant_slug = ? AND is_active = 1 AND radius_km IS NOT NULL AND radius_km > 0 ORDER BY radius_km ASC').all(slug);
            const matchedRadius = radiusZones.find(z => distanceKm <= Number(z.radius_km));
            if (matchedRadius) {
              deliveryFee = Number(matchedRadius.fee);
            } else if (distanceKm <= 3) deliveryFee = 5.00;
            else if (distanceKm <= 7) deliveryFee = 8.00;
            else if (distanceKm <= 12) deliveryFee = 12.00;
            else deliveryFee = 16.00;
          } else {
            const fallbackZone = db.prepare('SELECT fee FROM delivery_zones WHERE tenant_slug = ? AND is_active = 1 ORDER BY fee ASC LIMIT 1').get(slug);
            deliveryFee = fallbackZone ? Number(fallbackZone.fee) : 6.00;
          }
        }
      } else {
        deliveryFee = 0.00;
      }

      if (orderLat === null || orderLng === null) {
        orderLat = baseLat + (Math.random() - 0.5) * 0.015;
        orderLng = baseLng + (Math.random() - 0.5) * 0.015;
      }

      // Aplicação de Cupom de Desconto (contabilizado em transação junto ao INSERT)
      let discount = 0.00;
      let couponCode = null;
      let couponIdToIncrement = null;
      if (data.coupon_code) {
        const code = String(data.coupon_code).trim().toUpperCase();
        const cp = db.prepare('SELECT * FROM coupons WHERE tenant_slug = ? AND code = ? AND is_active = 1').get(slug, code);
        if (cp) {
          const isExpired = cp.expires_at && new Date(cp.expires_at) < new Date();
          const isLimitReached = cp.max_uses > 0 && cp.times_used >= cp.max_uses;
          if (!isExpired && !isLimitReached && subtotal >= cp.min_order) {
            if (cp.discount_type === 'PERCENT') {
              discount = subtotal * (cp.discount_value / 100);
            } else {
              discount = Math.min(cp.discount_value, subtotal);
            }
            discount = parseFloat(discount.toFixed(2));
            couponCode = cp.code;
            couponIdToIncrement = cp.id;
          }
        }
      }

      const total = Math.max(0, parseFloat((subtotal - discount + deliveryFee).toFixed(2)));
      const parsedChangeFor = parseFloat(data.change_for);
      const changeFor = (Number.isFinite(parsedChangeFor) && parsedChangeFor > 0) ? parsedChangeFor : 0;
      const orderNotes = String(data.notes || '').trim().slice(0, 500);

      // Geração do Pagamento Asaas PIX
      let paymentId = null;
      let pixPayload = null;
      let pixQrCodeUrl = null;
      let paymentStatus = 'PENDING_ON_DELIVERY';
      let initialStatus = 'NEW';
      let isLiveAsaas = false;

      const isPix = (data.payment_method || 'PIX') === 'PIX';

      if (isPix) {
        const pixRes = await asaas.createPixCharge({
          tenant,
          order: { id: orderId, order_number: nextNum, total },
          customer: { name: data.customer_name, phone: data.customer_phone }
        });
        paymentId = pixRes.paymentId;
        pixPayload = pixRes.pixPayload;
        pixQrCodeUrl = pixRes.pixQrCodeUrl;
        isLiveAsaas = pixRes.isLiveAsaas;
        paymentStatus = 'WAITING_PAYMENT';
        initialStatus = 'AWAITING_PAYMENT';
      }

      db.exec('BEGIN');
      try {
        if (couponIdToIncrement) {
          db.prepare('UPDATE coupons SET times_used = times_used + 1 WHERE id = ?').run(couponIdToIncrement);
        }
        db.prepare(`
          INSERT INTO orders (
            id, tenant_slug, order_number, customer_name, customer_phone, customer_address, 
            neighborhood, items_json, subtotal, delivery_fee, total, 
            payment_method, payment_status, status, pin_code, lat, lng,
            payment_id, pix_payload, pix_qrcode_url, delivery_mode, discount, coupon_code,
            change_for, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          orderId,
          slug,
          nextNum,
          data.customer_name,
          data.customer_phone,
          data.customer_address,
          data.neighborhood || 'Centro',
          JSON.stringify(data.items),
          subtotal,
          deliveryFee,
          total,
          data.payment_method || 'PIX',
          paymentStatus,
          initialStatus,
          pinCode,
          orderLat,
          orderLng,
          paymentId,
          pixPayload,
          pixQrCodeUrl,
          deliveryMode,
          discount,
          couponCode,
          changeFor,
          orderNotes
        );
        db.exec('COMMIT');
      } catch (txErr) {
        try { db.exec('ROLLBACK'); } catch (e) {}
        throw txErr;
      }

      const createdOrder = {
        id: orderId,
        tenant_slug: slug,
        order_number: nextNum,
        customer_name: data.customer_name,
        customer_phone: data.customer_phone,
        customer_address: data.customer_address,
        neighborhood: data.neighborhood || 'Centro',
        items: data.items,
        subtotal,
        delivery_fee: deliveryFee,
        discount,
        coupon_code: couponCode,
        total,
        delivery_mode: deliveryMode,
        payment_method: data.payment_method || 'PIX',
        payment_status: paymentStatus,
        change_for: changeFor,
        notes: orderNotes,
        status: initialStatus,
        pin_code: pinCode,
        lat: orderLat,
        lng: orderLng,
        payment_id: paymentId,
        pix_payload: pixPayload,
        pix_qrcode_url: pixQrCodeUrl,
        is_live_asaas: isLiveAsaas
      };

      if (initialStatus === 'NEW') {
        broadcastEvent('ORDER_CREATED', createdOrder, slug);
      } else {
        broadcastEvent('ORDER_AWAITING_PAYMENT', createdOrder, slug);
        // Notificar cliente no WhatsApp com chave PIX
        whatsapp.notifyOrderCreated(tenant, createdOrder, getPublicBaseUrl(req)).then(log => {
          broadcastEvent('WHATSAPP_SENT', log, slug);
        }).catch(() => {});
      }

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(createdOrder));
    } catch (err) {
      console.error('Erro ao criar pedido:', err);
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }


  

  // =========================================================================
  // GESTÃO DE EQUIPE & OPERADORES DA LOJA (RBAC)
  // =========================================================================

  // GET /api/:slug/users (Listar operadores da loja — nunca retorna PIN)
  const getUsersMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/users$/);
  if (getUsersMatch && method === 'GET') {
    const slug = getUsersMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    let users = db.prepare('SELECT id, tenant_slug, name, role, is_active, created_at FROM store_users WHERE tenant_slug = ? ORDER BY role, name').all(slug);
    if (!users || users.length === 0) {
      const defaultUsers = [
        { id: 'usr_' + Date.now() + '_1', tenant_slug: slug, name: 'Gerente Geral', pin: '1234', role: 'ADMIN', is_active: 1 },
        { id: 'usr_' + Date.now() + '_2', tenant_slug: slug, name: 'Operador de Caixa', pin: '1111', role: 'CASHIER', is_active: 1 },
        { id: 'usr_' + Date.now() + '_3', tenant_slug: slug, name: 'Pizzaiolo / Cozinha', pin: '0000', role: 'KITCHEN', is_active: 1 }
      ];
      for (const u of defaultUsers) {
        db.prepare('INSERT INTO store_users (id, tenant_slug, name, pin, role, is_active) VALUES (?, ?, ?, ?, ?, ?)').run(
          u.id, u.tenant_slug, u.name, hashPassword(u.pin), u.role, u.is_active
        );
      }
      users = db.prepare('SELECT id, tenant_slug, name, role, is_active, created_at FROM store_users WHERE tenant_slug = ? ORDER BY role, name').all(slug);
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(users));
    return;
  }

  // POST /api/:slug/users (Criar novo operador com PIN protegido por scrypt)
  if (getUsersMatch && method === 'POST') {
    try {
      const slug = getUsersMatch[1];
      if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
      const data = await parseJsonBody(req);
      const rawPin = String(data.pin || '').trim();
      if (!data.name || !rawPin || rawPin.length < 4) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nome e PIN (mínimo 4 dígitos) são obrigatórios.' }));
        return;
      }

      // Verificar se PIN já existe na mesma loja usando verifyPassword
      const existingUsers = db.prepare('SELECT id, pin FROM store_users WHERE tenant_slug = ?').all(slug);
      const pinConflict = existingUsers.some(u => verifyPassword(rawPin, u.pin));
      if (pinConflict) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Este PIN já está sendo usado por outro operador desta loja.' }));
        return;
      }

      const id = 'usr_' + Date.now();
      const role = ['ADMIN', 'CASHIER', 'KITCHEN'].includes(String(data.role || '').toUpperCase())
        ? String(data.role).toUpperCase()
        : 'CASHIER';
      db.prepare(`
        INSERT INTO store_users (id, tenant_slug, name, pin, role, is_active)
        VALUES (?, ?, ?, ?, ?, 1)
      `).run(id, slug, data.name.trim(), hashPassword(rawPin), role);

      const created = db.prepare('SELECT id, tenant_slug, name, role, is_active, created_at FROM store_users WHERE id = ?').get(id);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, user: created }));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // =========================================================================
  // MÓDULO: CONTROLE DE MESAS & COMANDAS (SALÃO / DINE-IN)
  // =========================================================================

  // GET /api/:slug/tables (Listar mesas e comandas com status em tempo real)
  const getTablesMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/tables$/);
  if (getTablesMatch && method === 'GET') {
    const slug = getTablesMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER', 'KITCHEN'])) return;
    try {
      let tables = db.prepare('SELECT * FROM dining_tables WHERE tenant_slug = ? ORDER BY table_number ASC').all(slug);
      
      // Auto-seed mesas se loja nova
      if (!tables || tables.length === 0) {
        const defaultTables = [
          { table_number: 1, name: 'Mesa 01', capacity: 2 },
          { table_number: 2, name: 'Mesa 02', capacity: 4 },
          { table_number: 3, name: 'Mesa 03', capacity: 4 },
          { table_number: 4, name: 'Mesa 04 (Salão Central)', capacity: 6 },
          { table_number: 5, name: 'Mesa 05', capacity: 4 },
          { table_number: 6, name: 'Mesa 06', capacity: 4 },
          { table_number: 7, name: 'Mesa 07 (Varanda)', capacity: 2 },
          { table_number: 8, name: 'Mesa 08 (Varanda)', capacity: 2 },
          { table_number: 9, name: 'Mesa 09 (Família)', capacity: 6 },
          { table_number: 10, name: 'Mesa 10 (Espaço VIP)', capacity: 8 }
        ];
        try {
          for (const t of defaultTables) {
            const tableId = 'tbl_' + slug + '_' + t.table_number;
            db.prepare(`
              INSERT OR IGNORE INTO dining_tables (id, tenant_slug, table_number, name, capacity, status, people_count, total_amount)
              VALUES (?, ?, ?, ?, ?, 'AVAILABLE', 2, 0.00)
            `).run(tableId, slug, t.table_number, t.name, t.capacity);
          }
        } catch (err) {
          console.warn('Aviso ao semear mesas padrão:', err.message);
        }
        tables = db.prepare('SELECT * FROM dining_tables WHERE tenant_slug = ? ORDER BY table_number ASC').all(slug);
      }

      // Buscar todos os pedidos ativos de mesa de uma só vez (elimina N+1)
      const occupiedTables = tables.filter(t => t.status !== 'AVAILABLE');
      const ordersByTable = new Map();
      if (occupiedTables.length > 0) {
        const allActiveTableOrders = db.prepare(`
          SELECT id, order_number, table_number, customer_name, items_json, subtotal, delivery_fee, total, payment_status, status, created_at
          FROM orders
          WHERE tenant_slug = ? AND table_number > 0 AND status != 'CANCELLED' AND payment_status != 'PAID'
          ORDER BY created_at ASC
        `).all(slug);
        for (const o of allActiveTableOrders) {
          let parsedItems = [];
          try { parsedItems = JSON.parse(o.items_json); } catch (e) {}
          const formatted = { ...o, items: parsedItems };
          if (!ordersByTable.has(o.table_number)) ordersByTable.set(o.table_number, []);
          ordersByTable.get(o.table_number).push(formatted);
        }
      }

      for (const t of tables) {
        if (t.status !== 'AVAILABLE') {
          const activeOrders = ordersByTable.get(t.table_number) || [];
          t.orders = activeOrders;
          t.total_amount = activeOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
        } else {
          t.orders = [];
          t.total_amount = 0.00;
        }
      }

      // Estatísticas operacionais do Salão
      const stats = {
        total_tables: tables.length,
        available_tables: tables.filter(t => t.status === 'AVAILABLE').length,
        occupied_tables: tables.filter(t => t.status === 'OCCUPIED').length,
        billing_tables: tables.filter(t => t.status === 'BILLING').length,
        total_revenue_open: tables.reduce((acc, t) => acc + (t.total_amount || 0), 0)
      };

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ tables, stats }));
      return;
    } catch (err) {
      console.error('Erro ao listar mesas:', err);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ tables: [], stats: { total_tables: 0, available_tables: 0, occupied_tables: 0, billing_tables: 0, total_revenue_open: 0 } }));
      return;
    }
  }

  // POST /api/:slug/tables (Criar nova mesa ou comanda avulsa)
  if (getTablesMatch && method === 'POST') {
    const slug = getTablesMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req);
      const tableNumber = parseInt(data.table_number, 10);
      if (!tableNumber) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Número da mesa é obrigatório.' }));
        return;
      }

      const existing = db.prepare('SELECT id FROM dining_tables WHERE tenant_slug = ? AND table_number = ?').get(slug, tableNumber);
      if (existing) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `A Mesa ${tableNumber} já está cadastrada.` }));
        return;
      }

      const id = 'tbl_' + Date.now();
      const name = data.name ? data.name.trim() : `Mesa ${tableNumber}`;
      const capacity = parseInt(data.capacity, 10) || 4;

      db.prepare(`
        INSERT INTO dining_tables (id, tenant_slug, table_number, name, capacity, status, people_count, total_amount)
        VALUES (?, ?, ?, ?, ?, 'AVAILABLE', 2, 0.00)
      `).run(id, slug, tableNumber, name, capacity);

      broadcastEvent('tables_updated', { action: 'table_created', table_number: tableNumber }, slug);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Mesa cadastrada com sucesso!' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/tables/:id/open (Abrir mesa / Iniciar comanda)
  const openTableMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/tables\/([a-zA-Z0-9_-]+)\/open$/);
  if (openTableMatch && method === 'POST') {
    const slug = openTableMatch[1];
    const tableId = openTableMatch[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER', 'KITCHEN'])) return;
    try {
      const data = await parseJsonBody(req);

      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }

      const customerName = data.customer_name ? data.customer_name.trim() : `Mesa ${table.table_number}`;
      const peopleCount = parseInt(data.people_count, 10) || 2;
      const waiterName = data.waiter_name ? data.waiter_name.trim() : 'Atendimento Salão';
      const notes = data.notes ? data.notes.trim() : '';
      const openedAt = new Date().toISOString();

      db.prepare(`
        UPDATE dining_tables 
        SET status = 'OCCUPIED', customer_name = ?, people_count = ?, waiter_name = ?, notes = ?, opened_at = ?, total_amount = 0.00
        WHERE id = ? AND tenant_slug = ?
      `).run(customerName, peopleCount, waiterName, notes, openedAt, tableId, slug);

      broadcastEvent('tables_updated', { action: 'table_opened', table_id: tableId, table_number: table.table_number }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: `Mesa ${table.table_number} aberta com sucesso!` }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/tables/:id/order (Lançar rodada de itens na mesa -> envia para KDS Cozinha)
  const orderTableMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/tables\/([a-zA-Z0-9_-]+)\/order$/);
  if (orderTableMatch && method === 'POST') {
    const slug = orderTableMatch[1];
    const tableId = orderTableMatch[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER', 'KITCHEN'])) return;
    try {
      const data = await parseJsonBody(req);

      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }

      if (!data.items || !Array.isArray(data.items) || data.items.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe pelo menos um item para enviar à cozinha.' }));
        return;
      }

      const orderId = 'ord_' + Date.now();
      const pinCode = Math.floor(1000 + Math.random() * 9000).toString();

      const lastOrder = db.prepare('SELECT MAX(order_number) as max_num FROM orders WHERE tenant_slug = ?').get(slug);
      const nextNum = (lastOrder && lastOrder.max_num) ? lastOrder.max_num + 1 : 1001;

      const subtotal = data.items.reduce((acc, item) => {
        const itemPrice = Number(item.price) || 0;
        const addonsPrice = Array.isArray(item.addons) ? item.addons.reduce((sum, a) => sum + (Number(a.price) || 0), 0) : 0;
        return acc + ((itemPrice + addonsPrice) * (Number(item.qty) || 1));
      }, 0);

      const total = parseFloat(subtotal.toFixed(2));
      const customerName = table.customer_name || `Mesa ${table.table_number}`;

      db.prepare(`
        INSERT INTO orders (
          id, tenant_slug, order_number, customer_name, customer_phone,
          customer_address, neighborhood, items_json, subtotal, delivery_fee,
          total, payment_method, payment_status, status, pin_code, table_number, order_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        orderId, slug, nextNum,
        `${customerName} [MESA ${table.table_number}]`,
        '(Salão)',
        `Salão • Mesa ${table.table_number}`,
        'Salão',
        JSON.stringify(data.items),
        subtotal,
        0.00,
        total,
        'A_COMBINAR',
        'PENDING',
        'PREPARING',
        pinCode,
        table.table_number,
        'DINE_IN'
      );

      // Atualizar total da mesa
      const newTotal = (Number(table.total_amount) || 0) + total;
      db.prepare('UPDATE dining_tables SET total_amount = ? WHERE id = ? AND tenant_slug = ?').run(newTotal, tableId, slug);

      const newOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);

      // Notificar Cozinha (KDS) e Painel de Mesas em tempo real
      broadcastEvent('order_created', newOrder, slug);
      broadcastEvent('tables_updated', { action: 'order_added', table_id: tableId, order_id: orderId }, slug);

      // Disparar Webhook para PDVs externos integrados
      dispatchWebhook(slug, 'order.created', newOrder).catch(() => {});

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, order: newOrder, message: 'Pedido lançado e enviado para a cozinha!' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/tables/:id/bill (Pedir a conta / Imprimir prévia da comanda)
  const billTableMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/tables\/([a-zA-Z0-9_-]+)\/bill$/);
  if (billTableMatch && method === 'POST') {
    const slug = billTableMatch[1];
    const tableId = billTableMatch[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER', 'KITCHEN'])) return;
    try {
      db.prepare("UPDATE dining_tables SET status = 'BILLING' WHERE id = ? AND tenant_slug = ?").run(tableId, slug);
      broadcastEvent('tables_updated', { action: 'bill_requested', table_id: tableId }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Conta solicitada. Mesa aguardando fechamento!' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/tables/:id/close (Fechar mesa, receber pagamento e liberar)
  const closeTableMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/tables\/([a-zA-Z0-9_-]+)\/close$/);
  if (closeTableMatch && method === 'POST') {
    const slug = closeTableMatch[1];
    const tableId = closeTableMatch[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req);

      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }

      const paymentMethod = data.payment_method || 'DINHEIRO';

      // Marcar todos os pedidos desta mesa como pagos e finalizados
      db.prepare(`
        UPDATE orders 
        SET payment_status = 'PAID', status = 'DELIVERED', payment_method = ?
        WHERE tenant_slug = ? AND table_number = ? AND payment_status != 'PAID'
      `).run(paymentMethod, slug, table.table_number);

      // Liberar mesa
      db.prepare(`
        UPDATE dining_tables 
        SET status = 'AVAILABLE', customer_name = NULL, people_count = 2, waiter_name = NULL, opened_at = NULL, total_amount = 0.00, notes = NULL
        WHERE id = ? AND tenant_slug = ?
      `).run(tableId, slug);

      broadcastEvent('order_updated', { table_closed: true, table_number: table.table_number }, slug);
      broadcastEvent('tables_updated', { action: 'table_closed', table_id: tableId, table_number: table.table_number }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: `Mesa ${table.table_number} recebida e liberada com sucesso!` }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // PATCH /api/:slug/tables/:id (Editar número, nome ou capacidade da mesa)
  const editTableMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/tables\/([a-zA-Z0-9_-]+)$/);
  if (editTableMatch && (method === 'PATCH' || method === 'PUT')) {
    const slug = editTableMatch[1];
    const tableId = editTableMatch[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }

      const data = await parseJsonBody(req);
      const tableNumber = data.table_number !== undefined ? parseInt(data.table_number, 10) : table.table_number;
      if (!tableNumber || tableNumber < 1) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Número da mesa inválido.' }));
        return;
      }

      if (tableNumber !== table.table_number) {
        const conflict = db.prepare('SELECT id FROM dining_tables WHERE tenant_slug = ? AND table_number = ? AND id != ?').get(slug, tableNumber, tableId);
        if (conflict) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Já existe outra mesa com o número ${tableNumber}.` }));
          return;
        }
      }

      const name = data.name !== undefined ? String(data.name).trim() : table.name;
      const capacity = data.capacity !== undefined ? (parseInt(data.capacity, 10) || 4) : table.capacity;

      db.prepare(`
        UPDATE dining_tables
        SET table_number = ?, name = ?, capacity = ?
        WHERE id = ? AND tenant_slug = ?
      `).run(tableNumber, name || `Mesa ${String(tableNumber).padStart(2, '0')}`, capacity, tableId, slug);

      const updated = db.prepare('SELECT * FROM dining_tables WHERE id = ?').get(tableId);
      broadcastEvent('tables_updated', { action: 'table_updated', table: updated }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, table: updated }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // DELETE /api/:slug/tables/:id (Excluir mesa)
  const deleteTableMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/tables\/([a-zA-Z0-9_-]+)$/);
  if (deleteTableMatch && method === 'DELETE') {
    const slug = deleteTableMatch[1];
    const tableId = deleteTableMatch[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const table = db.prepare('SELECT * FROM dining_tables WHERE id = ? AND tenant_slug = ?').get(tableId, slug);
      if (!table) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Mesa não encontrada.' }));
        return;
      }
      if (table.status !== 'AVAILABLE') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Não é possível excluir uma mesa ocupada ou em conferência de conta.' }));
        return;
      }

      db.prepare('DELETE FROM dining_tables WHERE id = ? AND tenant_slug = ?').run(tableId, slug);
      broadcastEvent('tables_updated', { action: 'table_deleted', table_id: tableId }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Mesa excluída com sucesso.' }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // =========================================================================
  // MÓDULO: FECHAMENTO DE TURNO / SANGRIA, SUPRIMENTO E CAIXA PDV
  // =========================================================================

  // GET /api/:slug/cash-shift/current (Consultar turno de caixa ativo)
  const currentCashShiftMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/cash-shift\/current$/);
  if (currentCashShiftMatch && method === 'GET') {
    const slug = currentCashShiftMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    const shift = db.prepare('SELECT * FROM cash_shifts WHERE tenant_slug = ? AND status = \'OPEN\' ORDER BY opened_at DESC LIMIT 1').get(slug);

    if (!shift) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ shift: null, isOpen: false, message: 'Nenhum turno de caixa aberto.' }));
      return;
    }

    // Movimentações do turno
    const movements = db.prepare('SELECT * FROM cash_movements WHERE shift_id = ? ORDER BY created_at ASC').all(shift.id);

    const totalSupplements = movements.filter(m => m.type === 'SUPPLEMENT').reduce((sum, m) => sum + Number(m.amount), 0);
    const totalBleeds = movements.filter(m => m.type === 'BLEED').reduce((sum, m) => sum + Number(m.amount), 0);

    // Vendas pagas desde a abertura deste turno
    const orders = db.prepare(`
      SELECT id, order_number, total, payment_method, payment_status, created_at 
      FROM orders 
      WHERE tenant_slug = ? AND payment_status = 'PAID' AND created_at >= ?
      ORDER BY created_at ASC
    `).all(slug, shift.opened_at);

    const cashSales = orders.filter(o => o.payment_method === 'DINHEIRO').reduce((sum, o) => sum + Number(o.total), 0);
    const creditSales = orders.filter(o => o.payment_method === 'CARTAO_CREDITO').reduce((sum, o) => sum + Number(o.total), 0);
    const debitSales = orders.filter(o => o.payment_method === 'CARTAO_DEBITO').reduce((sum, o) => sum + Number(o.total), 0);
    const pixSales = orders.filter(o => o.payment_method === 'PIX' || o.payment_method === 'PIX_ONLINE').reduce((sum, o) => sum + Number(o.total), 0);
    const otherSales = orders.filter(o => !['DINHEIRO', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'PIX', 'PIX_ONLINE'].includes(o.payment_method)).reduce((sum, o) => sum + Number(o.total), 0);
    const totalSales = cashSales + creditSales + debitSales + pixSales + otherSales;

    // Dinheiro que DEVE estar fisicamente na gaveta
    const expectedCashInDrawer = Number(shift.initial_balance) + totalSupplements - totalBleeds + cashSales;

    const summary = {
      initial_balance: Number(shift.initial_balance),
      total_supplements: totalSupplements,
      total_bleeds: totalBleeds,
      cash_sales: cashSales,
      credit_sales: creditSales,
      debit_sales: debitSales,
      pix_sales: pixSales,
      other_sales: otherSales,
      total_sales: totalSales,
      orders_count: orders.length,
      expected_cash: expectedCashInDrawer
    };

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ shift, isOpen: true, movements, orders, summary }));
    return;
  }

  // POST /api/:slug/cash-shift/open (Abrir novo turno de caixa com fundo de troco)
  const openCashShiftMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/cash-shift\/open$/);
  if (openCashShiftMatch && method === 'POST') {
    const slug = openCashShiftMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req);

      const activeShift = db.prepare('SELECT id, shift_number FROM cash_shifts WHERE tenant_slug = ? AND status = \'OPEN\'').get(slug);
      if (activeShift) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Já existe o Turno #${activeShift.shift_number} aberto. Feche-o antes de abrir um novo.` }));
        return;
      }

      const lastShift = db.prepare('SELECT MAX(shift_number) as max_num FROM cash_shifts WHERE tenant_slug = ?').get(slug);
      const nextShiftNum = (lastShift && lastShift.max_num) ? lastShift.max_num + 1 : 1;

      const shiftId = 'shift_' + Date.now();
      const initialBalance = parseFloat(data.initial_balance) || 0.00;
      const openedBy = data.opened_by ? data.opened_by.trim() : 'Operador';
      const notes = data.notes ? data.notes.trim() : '';
      const openedAt = new Date().toISOString();

      db.prepare(`
        INSERT INTO cash_shifts (id, tenant_slug, shift_number, opened_by, initial_balance, status, opened_at, notes)
        VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?)
      `).run(shiftId, slug, nextShiftNum, openedBy, initialBalance, openedAt, notes);

      broadcastEvent('cash_shift_updated', { action: 'shift_opened', shift_number: nextShiftNum }, slug);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: `Turno #${nextShiftNum} aberto com sucesso! Fundo inicial: R$ ${initialBalance.toFixed(2)}` }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/cash-shift/movement (Registrar Sangria ou Suprimento)
  const movementCashShiftMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/cash-shift\/movement$/);
  if (movementCashShiftMatch && method === 'POST') {
    const slug = movementCashShiftMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req);

      const activeShift = db.prepare('SELECT * FROM cash_shifts WHERE tenant_slug = ? AND status = \'OPEN\'').get(slug);
      if (!activeShift) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nenhum turno de caixa aberto para registrar movimentação.' }));
        return;
      }

      const type = (data.type || '').toUpperCase(); // 'SUPPLEMENT' ou 'BLEED'
      if (!['SUPPLEMENT', 'BLEED'].includes(type)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Tipo de movimentação inválido. Use SUPPLEMENT (Suprimento) ou BLEED (Sangria).' }));
        return;
      }

      const amount = parseFloat(data.amount);
      if (!amount || amount <= 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Informe um valor maior que zero.' }));
        return;
      }

      const reason = data.reason ? data.reason.trim() : (type === 'BLEED' ? 'Sangria de Caixa' : 'Suprimento de Troco');
      const operatorName = data.operator_name ? data.operator_name.trim() : 'Operador';
      const movementId = 'mov_' + Date.now();

      db.prepare(`
        INSERT INTO cash_movements (id, tenant_slug, shift_id, type, amount, reason, operator_name)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(movementId, slug, activeShift.id, type, amount, reason, operatorName);

      broadcastEvent('cash_shift_updated', { action: 'movement_added', type, amount }, slug);

      const typeLabel = type === 'BLEED' ? 'Sangria realizada' : 'Suprimento adicionado';
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: `${typeLabel} com sucesso! Valor: R$ ${amount.toFixed(2)}` }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/cash-shift/close (Fechamento de Caixa com conferência cega/informada)
  const closeCashShiftMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/cash-shift\/close$/);
  if (closeCashShiftMatch && method === 'POST') {
    const slug = closeCashShiftMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const data = await parseJsonBody(req);

      const activeShift = db.prepare('SELECT * FROM cash_shifts WHERE tenant_slug = ? AND status = \'OPEN\'').get(slug);
      if (!activeShift) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Nenhum turno de caixa aberto para fechar.' }));
        return;
      }

      // Calcular valores esperados no momento do fechamento
      const movements = db.prepare('SELECT * FROM cash_movements WHERE shift_id = ?').all(activeShift.id);
      const totalSupplements = movements.filter(m => m.type === 'SUPPLEMENT').reduce((sum, m) => sum + Number(m.amount), 0);
      const totalBleeds = movements.filter(m => m.type === 'BLEED').reduce((sum, m) => sum + Number(m.amount), 0);

      const orders = db.prepare(`
        SELECT total, payment_method 
        FROM orders 
        WHERE tenant_slug = ? AND payment_status = 'PAID' AND created_at >= ?
      `).all(slug, activeShift.opened_at);

      const cashSales = orders.filter(o => o.payment_method === 'DINHEIRO').reduce((sum, o) => sum + Number(o.total), 0);
      const expectedCashInDrawer = Number(activeShift.initial_balance) + totalSupplements - totalBleeds + cashSales;

      // Valores contados informados pelo operador
      const finalCashCounted = parseFloat(data.final_cash_counted) || 0.00;
      const finalCreditCounted = parseFloat(data.final_credit_counted) || 0.00;
      const finalDebitCounted = parseFloat(data.final_debit_counted) || 0.00;
      const finalPixCounted = parseFloat(data.final_pix_counted) || 0.00;

      // Diferença em dinheiro (sobra positiva, falta negativa)
      const differenceCash = parseFloat((finalCashCounted - expectedCashInDrawer).toFixed(2));
      const closedAt = new Date().toISOString();
      const closedBy = data.closed_by ? data.closed_by.trim() : 'Operador';
      const notes = data.notes ? data.notes.trim() : '';

      db.prepare(`
        UPDATE cash_shifts 
        SET status = 'CLOSED', closed_at = ?, closed_by = ?, expected_cash = ?,
            final_cash_counted = ?, final_credit_counted = ?, final_debit_counted = ?,
            final_pix_counted = ?, difference_cash = ?, notes = ?
        WHERE id = ?
      `).run(closedAt, closedBy, expectedCashInDrawer, finalCashCounted, finalCreditCounted, finalDebitCounted, finalPixCounted, differenceCash, notes, activeShift.id);

      broadcastEvent('cash_shift_updated', { action: 'shift_closed', shift_number: activeShift.shift_number, difference_cash: differenceCash }, slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        message: `Turno #${activeShift.shift_number} fechado com sucesso!`,
        shift_number: activeShift.shift_number,
        expected_cash: expectedCashInDrawer,
        final_cash_counted: finalCashCounted,
        difference_cash: differenceCash
      }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // GET /api/:slug/cash-shift/history (Histórico de turnos fechados)
  const historyCashShiftMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/cash-shift\/history$/);
  if (historyCashShiftMatch && method === 'GET') {
    const slug = historyCashShiftMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    const history = db.prepare(`
      SELECT * FROM cash_shifts 
      WHERE tenant_slug = ? AND status = 'CLOSED' 
      ORDER BY closed_at DESC 
      LIMIT 30
    `).all(slug);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(history));
    return;
  }



  // PATCH /api/:slug/users/:id (Editar operador — nunca retorna PIN)
  const userSingleMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/users\/([^/]+)$/);
  if (userSingleMatch && method === 'PATCH') {
    const slug = userSingleMatch[1];
    const userId = userSingleMatch[2];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    try {
      const data = await parseJsonBody(req);

      const currentUser = db.prepare('SELECT * FROM store_users WHERE id = ? AND tenant_slug = ?').get(userId, slug);
      if (!currentUser) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Operador não encontrado.' }));
        return;
      }

      const name = data.name !== undefined ? data.name.trim() : currentUser.name;
      let nextPinHash = currentUser.pin;
      if (data.pin !== undefined && String(data.pin).trim() !== '') {
        const rawPin = String(data.pin).trim();
        if (rawPin.length < 4) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'O PIN deve ter pelo menos 4 dígitos.' }));
          return;
        }
        const otherUsers = db.prepare('SELECT id, pin FROM store_users WHERE tenant_slug = ? AND id != ?').all(slug, userId);
        if (otherUsers.some(u => verifyPassword(rawPin, u.pin))) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Este PIN já está sendo usado por outro operador desta loja.' }));
          return;
        }
        nextPinHash = hashPassword(rawPin);
      }
      const role = data.role !== undefined
        ? (['ADMIN', 'CASHIER', 'KITCHEN'].includes(String(data.role).toUpperCase()) ? String(data.role).toUpperCase() : currentUser.role)
        : currentUser.role;
      const isActive = data.is_active !== undefined ? (data.is_active ? 1 : 0) : currentUser.is_active;

      db.prepare(`
        UPDATE store_users SET name = ?, pin = ?, role = ?, is_active = ?
        WHERE id = ? AND tenant_slug = ?
      `).run(name, nextPinHash, role, isActive, userId, slug);

      const updated = db.prepare('SELECT id, tenant_slug, name, role, is_active, created_at FROM store_users WHERE id = ?').get(userId);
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
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;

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

  // POST /api/:slug/users/switch-pin (Validação de PIN com scrypt e emissão de nova sessão RBAC)
  const switchPinMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/users\/switch-pin$/);
  if (switchPinMatch && method === 'POST') {
    const slug = switchPinMatch[1];
    if (!requireTenantAuth(req, res, slug)) return;
    if (!checkRateLimit('switch_pin', `${clientIp}:${slug}`, 10, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const data = await parseJsonBody(req);
      const pin = String(data.pin || '').trim();

      const activeUsers = db.prepare('SELECT id, tenant_slug, name, pin, role, is_active FROM store_users WHERE tenant_slug = ? AND is_active = 1').all(slug);
      const matched = activeUsers.find(u => verifyPassword(pin, u.pin));
      if (matched) {
        const sess = createSession({
          type: 'TENANT',
          slug,
          subject: matched.name,
          role: matched.role,
          storeUserId: matched.id
        });
        const safeUser = {
          id: matched.id,
          tenant_slug: matched.tenant_slug,
          name: matched.name,
          role: matched.role,
          is_active: matched.is_active
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, token: sess.token, user: safeUser }));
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
  // HUB DE INTEGRAÇÕES PDV & OPEN API V1
  // =========================================================================

  // Endpoint Mock Receiver para testes locais de Webhook (desabilitado em produção)
  if (pathname === '/api/mock-webhook' && method === 'POST') {
    if (IS_PROD) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Mock webhook indisponível em produção.' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ received: true, timestamp: Date.now() }));
    return;
  }

  // GET /api/:slug/integrations (Configurações de API & Webhook da Loja)
  const getIntegMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/integrations$/);
  if (getIntegMatch && method === 'GET') {
    const slug = getIntegMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    const tenant = db.prepare('SELECT api_key, webhook_url, webhook_events, webhook_secret FROM tenants WHERE slug = ?').get(slug);
    if (!tenant) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Loja não encontrada' }));
      return;
    }

    const logs = db.prepare('SELECT * FROM webhook_logs WHERE tenant_slug = ? ORDER BY sent_at DESC LIMIT 15').all(slug);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      api_key: tenant.api_key,
      webhook_url: tenant.webhook_url,
      webhook_events: tenant.webhook_events || 'order.created,order.status_updated',
      webhook_secret: tenant.webhook_secret,
      logs: logs.map(l => ({ ...l, payload: JSON.parse(l.payload_json || '{}') }))
    }));
    return;
  }

  // PATCH /api/:slug/integrations/webhook (Salvar URL do Webhook)
  const patchIntegMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/integrations\/webhook$/);
  if (patchIntegMatch && method === 'PATCH') {
    const slug = patchIntegMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    try {
      const data = await parseJsonBody(req);
      let webhookUrl = data.webhook_url ? String(data.webhook_url).trim() : null;
      if (webhookUrl) {
        let parsedWh;
        try {
          parsedWh = new URL(webhookUrl);
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'URL de Webhook inválida.' }));
          return;
        }
        if (!['http:', 'https:'].includes(parsedWh.protocol)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'A URL de Webhook deve usar http:// ou https://.' }));
          return;
        }
        const host = parsedWh.hostname.toLowerCase();
        const isPrivateOrLocal = host === 'localhost' || host === '::1'
          || /^127\./.test(host) || /^10\./.test(host) || /^169\.254\./.test(host)
          || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
        if (IS_PROD && isPrivateOrLocal) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Endereços locais ou privados não são permitidos como Webhook em produção.' }));
          return;
        }
      }

      db.prepare('UPDATE tenants SET webhook_url = ?, webhook_events = ? WHERE slug = ?')
        .run(webhookUrl, data.webhook_events || 'order.created,order.status_updated', slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Configurações de Webhook salvas!' }));
    } catch (e) {
      res.writeHead(e.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // POST /api/:slug/integrations/api-key/regenerate (Regerar chave de API da loja)
  const regenKeyMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/integrations\/api-key\/regenerate$/);
  if (regenKeyMatch && method === 'POST') {
    const slug = regenKeyMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    const newKey = 'sk_live_' + crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE tenants SET api_key = ? WHERE slug = ?').run(newKey, slug);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, api_key: newKey }));
    return;
  }

  // POST /api/:slug/integrations/webhook/test (Disparar Teste de Webhook)
  const testWhMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/integrations\/webhook\/test$/);
  if (testWhMatch && method === 'POST') {
    const slug = testWhMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN'])) return;
    const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
    if (!tenant || !tenant.webhook_url) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Configure uma URL de Webhook válida antes de testar.' }));
      return;
    }

    const mockOrder = {
      id: 'ord_test_' + Date.now(),
      order_number: 9999,
      customer_name: 'Cliente Teste Integração PDV',
      customer_phone: '(11) 99999-0000',
      customer_address: 'Av. Paulista, 1000 - Bela Vista',
      neighborhood: 'Bela Vista',
      total: 89.90,
      payment_method: 'PIX',
      status: 'CONFIRMED',
      items: [
        { id: 'p_1', name: 'Pizza Calabresa Especial (Teste)', price: 49.90, qty: 1 },
        { id: 'p_2', name: 'Refrigerante 2L', price: 14.00, qty: 1 }
      ]
    };

    await dispatchWebhook(slug, 'order.created', mockOrder);
    const lastLog = db.prepare('SELECT * FROM webhook_logs WHERE tenant_slug = ? ORDER BY sent_at DESC LIMIT 1').get(slug);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      success: lastLog ? (lastLog.response_status >= 200 && lastLog.response_status < 300) : false,
      log: lastLog
    }));
    return;
  }

  // ─── ENDPOINTS DA OPEN API V1 (AUTENTICADOS COM BEARER / X-API-KEY) ───
  if (pathname.startsWith('/api/v1/store/')) {
    const authHeader = req.headers['authorization'] || '';
    const apiKey = authHeader.replace(/^Bearer\s+/i, '').trim() || req.headers['x-api-key'];

    if (!apiKey) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Não autorizado. Envie a chave de API via Authorization: Bearer <api_key> ou cabeçalho x-api-key.' }));
      return;
    }

    const tenant = db.prepare('SELECT * FROM tenants WHERE api_key = ?').get(apiKey);
    if (!tenant) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Chave de API inválida.' }));
      return;
    }

    // GET /api/v1/store/info
    if (pathname === '/api/v1/store/info' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: tenant.id,
        slug: tenant.slug,
        name: tenant.name,
        phone: tenant.phone,
        is_open: tenant.is_open === 1,
        address: tenant.address,
        segment: tenant.segment
      }));
      return;
    }

    // GET /api/v1/store/orders (Listagem de pedidos para o PDV)
    if (pathname === '/api/v1/store/orders' && method === 'GET') {
      const statusFilter = parsedUrl.searchParams.get('status');
      const limit = Math.min(parseInt(parsedUrl.searchParams.get('limit') || '50'), 100);

      let query = 'SELECT * FROM orders WHERE tenant_slug = ?';
      const params = [tenant.slug];

      if (statusFilter) {
        query += ' AND status = ?';
        params.push(statusFilter.toUpperCase());
      }

      query += ' ORDER BY created_at DESC LIMIT ?';
      params.push(limit);

      const rows = db.prepare(query).all(...params);
      const orders = rows.map(r => ({
        ...r,
        items: JSON.parse(r.items_json || '[]')
      }));

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, count: orders.length, orders }));
      return;
    }

    // GET /api/v1/store/orders/:id
    const singleOrderMatch = pathname.match(/^\/api\/v1\/store\/orders\/([^/]+)$/);
    if (singleOrderMatch && method === 'GET') {
      const orderId = singleOrderMatch[1];
      const ord = db.prepare('SELECT * FROM orders WHERE (id = ? OR order_number = ?) AND tenant_slug = ?').get(orderId, orderId, tenant.slug);
      if (!ord) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não encontrado.' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, order: { ...ord, items: JSON.parse(ord.items_json || '[]') } }));
      return;
    }

    // PATCH /api/v1/store/orders/:id/status (Atualizar status via PDV externo)
    if (singleOrderMatch && (method === 'PATCH' || method === 'POST')) {
      const orderId = singleOrderMatch[1];
      const data = await parseJsonBody(req);
      const newStatus = (data.status || '').toUpperCase();

      const validStatuses = ['CONFIRMED', 'PREPARING', 'READY', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];
      if (!validStatuses.includes(newStatus)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Status inválido. Use um de: ${validStatuses.join(', ')}` }));
        return;
      }

      db.prepare('UPDATE orders SET status = ? WHERE (id = ? OR order_number = ?) AND tenant_slug = ?')
        .run(newStatus, orderId, orderId, tenant.slug);

      const updated = db.prepare('SELECT * FROM orders WHERE (id = ? OR order_number = ?) AND tenant_slug = ?').get(orderId, orderId, tenant.slug);
      if (!updated) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não encontrado.' }));
        return;
      }
      broadcastEvent('ORDER_STATUS_CHANGED', { orderId: updated.id, status: newStatus }, tenant.slug);
      dispatchWebhook(tenant.slug, 'order.status_updated', { orderId: updated.id, order_number: updated.order_number, status: newStatus });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, order: { ...updated, items: JSON.parse(updated.items_json || '[]') } }));
      return;
    }

    // GET /api/v1/store/menu (Cardápio da loja para o PDV sincronizar)
    if (pathname === '/api/v1/store/menu' && method === 'GET') {
      const products = db.prepare('SELECT * FROM products WHERE tenant_slug = ? ORDER BY category, name').all(tenant.slug);
      const parsedProds = products.map(p => ({
        ...p,
        options: p.options_json ? JSON.parse(p.options_json) : []
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, count: parsedProds.length, menu: parsedProds }));
      return;
    }

    // PATCH /api/v1/store/menu/:id/toggle-pause (Pausar item pelo PDV)
    const prodPauseMatch = pathname.match(/^\/api\/v1\/store\/menu\/([^/]+)\/toggle-pause$/);
    if (prodPauseMatch && (method === 'PATCH' || method === 'POST')) {
      const prodId = prodPauseMatch[1];
      const data = await parseJsonBody(req);
      const isPaused = data.is_paused !== undefined ? (data.is_paused ? 1 : 0) : 1;

      db.prepare('UPDATE products SET is_paused = ? WHERE id = ? AND tenant_slug = ?').run(isPaused, prodId, tenant.slug);
      broadcastEvent('PRODUCT_PAUSED_CHANGED', { id: prodId, is_paused: isPaused }, tenant.slug);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, id: prodId, is_paused: isPaused }));
      return;
    }
  }

  // POST /api/:slug/pos/order (Lançador de Pedidos PDV Frente de Caixa / Balcão e Telefone)
  const posOrderMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/pos\/order$/);
  if (posOrderMatch && method === 'POST') {
    const slug = posOrderMatch[1];
    if (!requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER'])) return;
    try {
      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(slug);
      if (!tenant) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Loja não encontrada' }));
        return;
      }

      const data = await parseJsonBody(req);
      if (!data.items || !Array.isArray(data.items) || data.items.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Adicione pelo menos 1 item ao pedido no PDV.' }));
        return;
      }

      const orderId = 'ord_' + Date.now();
      const pinCode = Math.floor(1000 + Math.random() * 9000).toString();

      const lastOrder = db.prepare('SELECT MAX(order_number) as max_num FROM orders WHERE tenant_slug = ?').get(slug);
      const nextNum = (lastOrder && lastOrder.max_num) ? lastOrder.max_num + 1 : 1001;

      const subtotal = data.items.reduce((acc, item) => {
        const itemPrice = Number(item.price) || 0;
        const addonsPrice = Array.isArray(item.addons) ? item.addons.reduce((sum, a) => sum + (Number(a.price) || 0), 0) : 0;
        return acc + ((itemPrice + addonsPrice) * (Number(item.qty) || 1));
      }, 0);

      const deliveryMode = data.delivery_mode || 'DELIVERY'; // 'DELIVERY', 'PICKUP', 'DINE_IN'
      let deliveryFee = deliveryMode === 'DELIVERY' ? (parseFloat(data.delivery_fee) || 0) : 0.00;
      let discount = parseFloat(data.discount) || 0.00;
      const total = Math.max(0, parseFloat((subtotal - discount + deliveryFee).toFixed(2)));

      // Coordenadas
      const baseLat = tenant.lat || -23.55052;
      const baseLng = tenant.lng || -46.633308;
      const orderLat = deliveryMode === 'DELIVERY' ? (baseLat + (Math.random() - 0.5) * 0.02) : baseLat;
      const orderLng = deliveryMode === 'DELIVERY' ? (baseLng + (Math.random() - 0.5) * 0.02) : baseLng;

      const paymentMethod = data.payment_method || 'DINHEIRO';
      const paymentStatus = data.payment_status || (data.is_paid ? 'PAID' : 'PENDING_ON_DELIVERY');
      const initialStatus = data.initial_status || 'PREPARING'; // No PDV, já nasce em preparo ou confirmado
      const orderSource = data.order_source || (deliveryMode === 'DINE_IN' ? 'POS_TABLE' : (deliveryMode === 'PICKUP' ? 'POS_COUNTER' : 'POS_PHONE'));
      const customerName = data.customer_name ? data.customer_name.trim() : (deliveryMode === 'DINE_IN' ? `Mesa ${data.table_number || 'Balcão'}` : 'Cliente Balcão');
      const customerPhone = data.customer_phone ? data.customer_phone.trim() : 'Balcão';
      const customerAddress = deliveryMode === 'DELIVERY' ? (data.customer_address || 'Endereço não informado') : (deliveryMode === 'DINE_IN' ? `Consumo Local - Mesa ${data.table_number || 'Salão'}` : 'Retirada no Balcão da Loja');
      const neighborhood = deliveryMode === 'DELIVERY' ? (data.neighborhood || 'Centro') : 'Balcão';

      db.prepare(`
        INSERT INTO orders (
          id, tenant_slug, order_number, customer_name, customer_phone, customer_address, 
          neighborhood, items_json, subtotal, delivery_fee, total, 
          payment_method, payment_status, status, pin_code, lat, lng,
          delivery_mode, discount, coupon_code, order_source, table_number, change_for, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        orderId,
        slug,
        nextNum,
        customerName,
        customerPhone,
        customerAddress,
        neighborhood,
        JSON.stringify(data.items),
        subtotal,
        deliveryFee,
        total,
        paymentMethod,
        paymentStatus,
        initialStatus,
        pinCode,
        orderLat,
        orderLng,
        deliveryMode,
        discount,
        data.coupon_code || null,
        orderSource,
        data.table_number || null,
        data.change_for ? parseFloat(data.change_for) : null,
        data.notes || null
      );

      const createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      createdOrder.items = data.items;

      // Notificar KDS em tempo real
      broadcastEvent('NEW_ORDER', createdOrder, slug);
      dispatchWebhook(slug, 'order.created', createdOrder);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, order: createdOrder }));
    } catch (err) {
      console.error('Erro no PDV:', err);
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // WEBHOOK OFICIAL DO ASAAS (Recebe confirmações em tempo real do banco com validação de token)
  if (pathname === '/api/webhooks/asaas' && method === 'POST') {
    const expectedWhToken = process.env.ASAAS_WEBHOOK_TOKEN || '';
    if (IS_PROD && !expectedWhToken) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'ASAAS_WEBHOOK_TOKEN não configurado em produção.' }));
      return;
    }
    if (expectedWhToken) {
      const providedToken = req.headers['asaas-access-token'] || req.headers['x-webhook-token'] || '';
      if (!safeCompareSecret(providedToken, expectedWhToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Token de webhook Asaas inválido.' }));
        return;
      }
    }
    try {
      const data = await parseJsonBody(req);
      const evt = String(data.event || '').toUpperCase();
      const paymentId = data.payment?.id || data.id || null;
      const subscriptionId = data.payment?.subscription || null;
      const extRef = data.payment?.externalReference ? String(data.payment.externalReference).trim() : null;
      console.log('🔔 [WEBHOOK ASAAS RECEBIDO]:', evt, paymentId);

      const order = paymentId ? db.prepare('SELECT * FROM orders WHERE payment_id = ?').get(paymentId) : null;
      let subTenant = null;
      if (paymentId) subTenant = db.prepare('SELECT * FROM tenants WHERE subscription_payment_id = ?').get(paymentId);
      if (!subTenant && subscriptionId) subTenant = db.prepare('SELECT * FROM tenants WHERE subscription_id = ?').get(subscriptionId);
      if (!subTenant && extRef && !order) subTenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(extRef);

      if (evt === 'PAYMENT_RECEIVED' || evt === 'PAYMENT_CONFIRMED') {
        if (order && order.payment_status !== 'PAID') {
          db.prepare("UPDATE orders SET payment_status = 'PAID', status = CASE WHEN status = 'AWAITING_PAYMENT' THEN 'NEW' ELSE status END WHERE id = ?").run(order.id);
          const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
          const formatted = { ...updated, items: JSON.parse(updated.items_json || '[]') };

          broadcastEvent('PAYMENT_CONFIRMED', { orderId: order.id, paymentId }, order.tenant_slug);
          broadcastEvent('ORDER_CREATED', formatted, order.tenant_slug);
          
          const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(order.tenant_slug);
          whatsapp.notifyPaymentApproved(tenant, formatted).then(log => {
            broadcastEvent('WHATSAPP_SENT', log, order.tenant_slug);
          }).catch(() => {});

          console.log(`✅ [ASAAS] Pedido #${order.order_number} PAGO via PIX! Alarme disparado no KDS.`);
        }

        if (subTenant && subTenant.subscription_status !== 'ACTIVE') {
          const paidAt = new Date().toISOString();
          db.prepare(`
            UPDATE tenants
            SET subscription_status = 'ACTIVE',
                subscription_paid_at = ?,
                trial_ends_at = NULL
            WHERE slug = ?
          `).run(paidAt, subTenant.slug);
          broadcastEvent('SUBSCRIPTION_ACTIVATED', {
            slug: subTenant.slug,
            status: 'ACTIVE',
            cycle: subTenant.subscription_cycle || 'MONTHLY',
            paymentId
          }, subTenant.slug);
          console.log(`✅ [ASAAS] Assinatura SaaS da loja ${subTenant.slug} ativada via webhook!`);
        }
      } else if (evt === 'PAYMENT_OVERDUE') {
        if (order && order.payment_status !== 'PAID') {
          db.prepare("UPDATE orders SET payment_status = 'OVERDUE' WHERE id = ?").run(order.id);
          broadcastEvent('PAYMENT_OVERDUE', { orderId: order.id, paymentId }, order.tenant_slug);
        }
        if (subTenant) {
          db.prepare("UPDATE tenants SET subscription_status = 'PAST_DUE' WHERE slug = ?").run(subTenant.slug);
          broadcastEvent('TENANT_STATUS_CHANGED', { slug: subTenant.slug, subscription_status: 'PAST_DUE' }, subTenant.slug);
        }
      } else if (evt === 'PAYMENT_REFUNDED' || evt === 'PAYMENT_CHARGEBACK_REQUESTED' || evt === 'PAYMENT_DELETED') {
        if (order) {
          db.prepare("UPDATE orders SET payment_status = 'REFUNDED', status = 'CANCELLED' WHERE id = ?").run(order.id);
          broadcastEvent('ORDER_STATUS_CHANGED', { orderId: order.id, status: 'CANCELLED', payment_status: 'REFUNDED' }, order.tenant_slug);
        }
        if (subTenant) {
          db.prepare("UPDATE tenants SET subscription_status = 'SUSPENDED' WHERE slug = ?").run(subTenant.slug);
          broadcastEvent('TENANT_STATUS_CHANGED', { slug: subTenant.slug, subscription_status: 'SUSPENDED' }, subTenant.slug);
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // SIMULADOR DE WEBHOOK DO ASAAS (Bloqueado em produção quando Asaas está live)
  if (pathname === '/api/asaas/simulate-webhook' && method === 'POST') {
    if (IS_PROD && asaas.IS_ASAAS_PROD) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Simulador de pagamento desabilitado em ambiente de produção Asaas.' }));
      return;
    }
    try {
      const { paymentId, orderId } = await parseJsonBody(req);
      let order = null;
      if (orderId) {
        order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      } else if (paymentId) {
        order = db.prepare('SELECT * FROM orders WHERE payment_id = ?').get(paymentId);
      }

      if (!order) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido ou cobrança PIX não encontrada' }));
        return;
      }

      if (order.payment_status !== 'PAID') {
        db.prepare("UPDATE orders SET payment_status = 'PAID', status = CASE WHEN status = 'AWAITING_PAYMENT' THEN 'NEW' ELSE status END WHERE id = ?").run(order.id);
      }
      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
      const formatted = { ...updated, items: JSON.parse(updated.items_json || '[]') };

      broadcastEvent('PAYMENT_CONFIRMED', { orderId: order.id, paymentId: order.payment_id }, order.tenant_slug);
      broadcastEvent('ORDER_CREATED', formatted, order.tenant_slug);

      // Disparar WhatsApp de confirmação de pagamento
      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(order.tenant_slug);
      whatsapp.notifyPaymentApproved(tenant, formatted).then(log => {
        broadcastEvent('WHATSAPP_SENT', log, order.tenant_slug);
      }).catch(() => {});

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        message: 'Pagamento aprovado com sucesso via Asaas Sandbox!',
        order: formatted
      }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // GET /api/asaas/config (Status da Conexão Asaas — apenas SuperAdmin)
  if (pathname === '/api/asaas/config' && method === 'GET') {
    if (!requireSuperAdmin(req, res)) return;
    const hasKey = !!process.env.ASAAS_API_KEY;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      configured: hasKey,
      environment: asaas.ASAAS_ENV,
      baseUrl: asaas.ASAAS_BASE_URL,
      webhookEndpoint: `${getPublicBaseUrl(req)}/api/webhooks/asaas`
    }));
    return;
  }

  

  // PATCH /api/orders/:id/status  OU  PATCH /api/:slug/orders/:id/status  (B-02)
  if (pathname.includes('/orders/') && (pathname.endsWith('/status') || pathname.match(/\/orders\/[^/]+$/)) && method === 'PATCH') {
    const parts = pathname.split('/');
    const ordersIdx = parts.indexOf('orders');
    const orderId = ordersIdx !== -1 ? parts[ordersIdx + 1] : null;
    const urlSlug = (parts[1] === 'api' && parts[3] === 'orders') ? parts[2] : null;
    if (!requireTenantAuth(req, res, urlSlug, ['ADMIN', 'CASHIER', 'KITCHEN'])) return;
    if (!orderId) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'ID do pedido não informado.' }));
      return;
    }
    try {
      const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      if (!existing) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não encontrado.' }));
        return;
      }
      if (urlSlug && urlSlug !== existing.tenant_slug) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não pertence a esta loja.' }));
        return;
      }
      if (!requireTenantAuth(req, res, existing.tenant_slug, ['ADMIN', 'CASHIER', 'KITCHEN'])) return;

      const body = await parseJsonBody(req);
      const status = body.status;
      if (!status) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Campo status é obrigatório.' }));
        return;
      }
      let normalizedStatus = status;
      if (status === 'IN_PREP') normalizedStatus = 'PREPARING';
      if (status === 'READY') normalizedStatus = 'READY_FOR_PICKUP';

      db.prepare('UPDATE orders SET status = ? WHERE id = ? AND tenant_slug = ?').run(normalizedStatus, orderId, existing.tenant_slug);
      broadcastEvent('ORDER_STATUS_CHANGED', { orderId, status: normalizedStatus }, existing.tenant_slug);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, orderId, status: normalizedStatus }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // POST /api/:slug/orders/dispatch-route ou /api/routes/dispatch
  if ((pathname.endsWith('/dispatch-route') || pathname === '/api/routes/dispatch') && method === 'POST') {
    const urlDispatchMatch = pathname.match(/^\/api\/([a-z0-9-]+)\/orders\/dispatch-route$/);
    const urlSlug = urlDispatchMatch ? urlDispatchMatch[1] : null;
    if (!requireTenantAuth(req, res, urlSlug, ['ADMIN', 'CASHIER'])) return;
    try {
      const body = await parseJsonBody(req);
      const driver_id = body.driver_id || body.driverId;
      const order_ids = body.order_ids || body.orderIds;

      if (!driver_id || !Array.isArray(order_ids) || order_ids.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Motoboy e pedidos são obrigatórios' }));
        return;
      }

      const driver = db.prepare('SELECT id, tenant_slug, name, phone, vehicle, fee_per_delivery, status, lat, lng FROM drivers WHERE id = ?').get(driver_id);
      if (!driver) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Motoboy não encontrado' }));
        return;
      }
      if (urlSlug && urlSlug !== driver.tenant_slug) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Motoboy não pertence a esta loja.' }));
        return;
      }
      if (!requireTenantAuth(req, res, driver.tenant_slug, ['ADMIN', 'CASHIER'])) return;

      db.prepare("UPDATE drivers SET status = 'BUSY' WHERE id = ? AND tenant_slug = ?").run(driver_id, driver.tenant_slug);

      order_ids.forEach((ordId, index) => {
        db.prepare(`
          UPDATE orders 
          SET driver_id = ?, status = 'IN_TRANSIT', route_stop = ?
          WHERE id = ? AND tenant_slug = ?
        `).run(driver_id, index + 1, ordId, driver.tenant_slug);
      });

      const placeholders = order_ids.map(() => '?').join(',');
      const fetchedOrders = db.prepare(`SELECT * FROM orders WHERE tenant_slug = ? AND id IN (${placeholders})`).all(driver.tenant_slug, ...order_ids);
      const dispatchedOrders = fetchedOrders.map(o => ({
        ...o,
        items: JSON.parse(o.items_json || '[]')
      }));

      broadcastEvent('ROUTE_DISPATCHED', {
        driver,
        orders: dispatchedOrders,
        stopCount: dispatchedOrders.length
      }, driver.tenant_slug);

      // Disparar WhatsApp com PIN e dados do motoboy para cada cliente (1 única consulta de tenant)
      const tenant = db.prepare('SELECT id, slug, name, phone, address FROM tenants WHERE slug = ?').get(driver.tenant_slug);
      dispatchedOrders.forEach(ord => {
        whatsapp.notifyOrderDispatched(tenant, ord, driver, getPublicBaseUrl(req)).then(log => {
          broadcastEvent('WHATSAPP_SENT', log, ord.tenant_slug);
        }).catch(() => {});
      });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, driver, orders: dispatchedOrders }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // POST /api/orders/:id/verify-pin (Exige sessão autenticada do entregador atribuído ou da loja)
  if (pathname.includes('/orders/') && pathname.endsWith('/verify-pin') && method === 'POST') {
    const parts = pathname.split('/');
    const orderId = parts[parts.indexOf('orders') + 1];
    if (!checkRateLimit('verify_pin', `${clientIp}:${orderId}`, 10, 15 * 60 * 1000)) {
      return sendRateLimited(res);
    }
    try {
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      if (!order) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Pedido não encontrado' }));
        return;
      }

      const sess = requireDriverOrTenantAuth(req, res, order.tenant_slug);
      if (!sess) return;
      if (sess.type === 'DRIVER' && order.driver_id !== sess.subject) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Este pedido não está atribuído a você.' }));
        return;
      }

      const { pin } = await parseJsonBody(req);
      if (!safeCompareSecret(order.pin_code, String(pin || '').trim())) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Código PIN incorreto' }));
        return;
      }

      db.prepare("UPDATE orders SET status = 'DELIVERED' WHERE id = ?").run(orderId);
      
      const remaining = db.prepare("SELECT COUNT(*) as count FROM orders WHERE driver_id = ? AND status = 'IN_TRANSIT'").get(order.driver_id).count;
      if (remaining === 0 && order.driver_id) {
        db.prepare("UPDATE drivers SET status = 'AVAILABLE' WHERE id = ?").run(order.driver_id);
      }

      broadcastEvent('ORDER_DELIVERED', { orderId, driverId: order.driver_id, remainingStops: remaining }, order.tenant_slug);

      // Disparar WhatsApp de agradecimento e confirmação de entrega
      const tenant = db.prepare('SELECT * FROM tenants WHERE slug = ?').get(order.tenant_slug);
      whatsapp.notifyOrderDelivered(tenant, order).then(log => {
        broadcastEvent('WHATSAPP_SENT', log, order.tenant_slug);
      }).catch(() => {});

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Entrega finalizada com sucesso!' }));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }



  

  // GET /api/:slug/whatsapp-logs
  if (pathname.match(/^\/api\/([a-z0-9-]+)\/whatsapp-logs$/) && method === 'GET') {
    const slug = pathname.split('/')[2];
    const sess = requireTenantAuth(req, res, slug, ['ADMIN', 'CASHIER']);
    if (!sess) return;
    const logs = whatsapp.getLogs().filter(l => l.tenantSlug === slug || (sess.type === 'SUPERADMIN' && l.tenantSlug === 'global'));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(logs));
    return;
  }

  

  // ==========================================
  // SERVIR AS APLICAÇÕES WEB COM ROTEAMENTO
  // ==========================================
  const ROOT_DIR = path.resolve(__dirname, '..');

  // Manifesto PWA do App do Motoboy
  if (pathname.endsWith('/manifest.json')) {
    fs.readFile(path.join(ROOT_DIR, 'driver-app', 'manifest.json'), (err, content) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Manifest não encontrado');
      } else {
        res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
        res.end(content);
      }
    });
    return;
  }

  

  // Servir imagens enviadas (logos, banners e fotos de produtos) de UPLOADS_DIR
  if (pathname.startsWith('/uploads/') && method === 'GET') {
    const safeName = path.basename(pathname);
    if (pathname !== `/uploads/${safeName}` || !/^[a-z0-9_.-]+\.(png|jpg|jpeg|webp|gif)$/i.test(safeName)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Imagem não encontrada');
      return;
    }
    const filePath = path.join(UPLOADS_DIR, safeName);
    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Imagem não encontrada');
        return;
      }
      const ext = path.extname(safeName).toLowerCase();
      const ct = ext === '.png' ? 'image/png'
               : (ext === '.jpg' || ext === '.jpeg') ? 'image/jpeg'
               : ext === '.webp' ? 'image/webp'
               : ext === '.gif' ? 'image/gif'
               : 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': ct,
        'Cache-Control': 'public, max-age=2592000'
      });
      res.end(content);
    });
    return;
  }

  // Servir assets pré-compilados com hash (Cache-Control imutável de 1 ano)
  if (pathname.startsWith('/assets/') && method === 'GET') {
    const safeName = path.basename(pathname);
    const assetPath = path.join(ROOT_DIR, 'dist', 'assets', safeName);
    fs.readFile(assetPath, (err, content) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Asset não encontrado');
        return;
      }
      const ext = path.extname(safeName).toLowerCase();
      const ct = ext === '.js' ? 'application/javascript; charset=utf-8'
               : ext === '.css' ? 'text/css; charset=utf-8'
               : 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': ct,
        'Cache-Control': 'public, max-age=31536000, immutable'
      });
      res.end(content);
    });
    return;
  }

  const serveHtml = (filePath) => {
    // Preferir versão pré-compilada em dist/ quando existir (zero @babel/standalone no cliente)
    const distMap = {
      [path.join(ROOT_DIR, 'customer-pwa', 'index.html')]: path.join(ROOT_DIR, 'dist', 'customer-pwa.html'),
      [path.join(ROOT_DIR, 'restaurant-kds', 'index.html')]: path.join(ROOT_DIR, 'dist', 'restaurant-kds.html'),
      [path.join(ROOT_DIR, 'restaurant-admin', 'cardapio.html')]: path.join(ROOT_DIR, 'dist', 'restaurant-cardapio.html'),
      [path.join(ROOT_DIR, 'superadmin', 'index.html')]: path.join(ROOT_DIR, 'dist', 'superadmin.html'),
      [path.join(ROOT_DIR, 'driver-app', 'index.html')]: path.join(ROOT_DIR, 'dist', 'driver-app.html')
    };
    const candidate = distMap[filePath];
    const targetPath = (candidate && fs.existsSync(candidate)) ? candidate : filePath;

    fs.stat(targetPath, (statErr, stats) => {
      if (statErr) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Arquivo não encontrado: ' + targetPath);
        return;
      }
      const etag = `"${Math.floor(stats.mtimeMs).toString(36)}-${stats.size.toString(36)}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { 'Cache-Control': 'no-cache', 'ETag': etag });
        res.end();
        return;
      }
      fs.readFile(targetPath, (err, content) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Arquivo não encontrado: ' + targetPath);
        } else {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
            'ETag': etag
          });
          res.end(content);
        }
      });
    });
  };

  if (pathname === '/login' || pathname === '/entrar') {
    serveHtml(path.join(ROOT_DIR, 'public', 'login.html'));
    return;
  }

  if (pathname === '/cadastrar' || pathname === '/onboarding' || pathname === '/criar-conta') {
    serveHtml(path.join(ROOT_DIR, 'public', 'cadastrar.html'));
    return;
  }

  

  if (pathname === '/superadmin' || pathname === '/admin') {
    serveHtml(path.join(ROOT_DIR, 'superadmin', 'index.html'));
    return;
  }

  

  const lojaMatch = pathname.match(/^\/loja\/([a-z0-9-]+)(\/.*)?$/);
  if (lojaMatch) {
    const subRoute = lojaMatch[2] || '';
    if (subRoute === '' || subRoute === '/') {
      serveHtml(path.join(ROOT_DIR, 'customer-pwa', 'index.html'));
    } else if (subRoute === '/kds') {
      serveHtml(path.join(ROOT_DIR, 'restaurant-kds', 'index.html'));
    } else if (subRoute === '/cardapio') {
      serveHtml(path.join(ROOT_DIR, 'restaurant-admin', 'cardapio.html'));
    } else if (subRoute === '/driver') {
      serveHtml(path.join(ROOT_DIR, 'driver-app', 'index.html'));
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Sub-rota da loja não encontrada');
    }
    return;
  }



  

  if (pathname === '/' || pathname === '/pwa') {
    serveHtml(path.join(ROOT_DIR, 'customer-pwa', 'index.html'));
  } else if (pathname === '/kds') {
    serveHtml(path.join(ROOT_DIR, 'restaurant-kds', 'index.html'));
  } else if (pathname === '/driver') {
    serveHtml(path.join(ROOT_DIR, 'driver-app', 'index.html'));
  } else if (pathname === '/cardapio') {
    serveHtml(path.join(ROOT_DIR, 'restaurant-admin', 'cardapio.html'));
  } else {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Rota não encontrada' }));
  }
});

server.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`  🚀 SERVIDOR MULTI-TENANT DE DELIVERY SAAS ATIVO!`);
  console.log(`======================================================`);
  console.log(`📡 Porta: http://localhost:${PORT}`);
  console.log(`💳 Motor Asaas: ${asaas.ASAAS_ENV.toUpperCase()} (${asaas.ASAAS_BASE_URL})`);
  console.log(`👑 Painel SuperAdmin (Você):   http://localhost:${PORT}/superadmin`);
  console.log(`🏪 Loja 1 (Pizzaria Bella):     http://localhost:${PORT}/loja/bella-italia`);
  console.log(`🍔 Loja 2 (Top Burger):         http://localhost:${PORT}/loja/top-burger`);
  console.log(`======================================================\n`);
});
