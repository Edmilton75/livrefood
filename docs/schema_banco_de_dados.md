# Especificação do Banco de Dados Multi-Tenant (SQLite WAL)

O sistema utiliza **SQLite nativo do Node.js (`node:sqlite` / `DatabaseSync`)** com `PRAGMA journal_mode = WAL`, `synchronous = NORMAL`, `foreign_keys = ON` e `busy_timeout = 5000`. O arquivo padrão fica em `server/delivery.db` (configurável em produção via `DB_PATH`, ex.: `/app/data/delivery.db`).

O isolamento multi-tenant é garantido pela coluna `tenant_slug` combinada com índices compostos e verificação de autenticação/autorização no servidor (`server/index.js`).

---

## 1. Diagrama Entidade-Relacionamento (ERD)

```mermaid
erDiagram
    TENANTS ||--o{ PRODUCTS : possui
    TENANTS ||--o{ DRIVERS : cadastra
    TENANTS ||--o{ ORDERS : recebe
    TENANTS ||--o{ DELIVERY_ZONES : define
    TENANTS ||--o{ DINING_TABLES : organiza
    TENANTS ||--o{ STORE_USERS : gerencia
    TENANTS ||--o{ CASH_SHIFTS : abre
    TENANTS ||--o{ COUPONS : oferece
    TENANTS ||--o{ BUSINESS_HOURS : configura
    TENANTS ||--o{ WEBHOOK_LOGS : registra
    DRIVERS ||--o{ ORDERS : entrega
    CASH_SHIFTS ||--o{ CASH_MOVEMENTS : movimenta
```

---

## 2. Tabelas Reais (`server/index.js`)

### `tenants` — Restaurantes e Assinatura SaaS
Armazena configurações da loja, plano SaaS (`START` / `PRO` / `ENTERPRISE`), credenciais, subconta Asaas, endereço/coordenadas e chaves de Open API / Webhook.
- **Chave:** `id` (`TEXT PRIMARY KEY`), `slug` (`TEXT UNIQUE NOT NULL`)
- **Identidade & Contato:** `name`, `phone`, `email`, `segment`, `logo_url`, `banner_url`, `cep`, `address`, `lat`, `lng`
- **Plano & Assinatura:** `plan_tier` (`START` | `PRO` | `ENTERPRISE`), `plan_price`, `subscription_status` (`ACTIVE` | `TRIAL` | `PAST_DUE` | `SUSPENDED`), `trial_ends_at`, `subscription_id`, `subscription_cycle`, `subscription_billing_type`, `subscription_payment_id`, `subscription_paid_at`
- **Operação & Segurança:** `password_hash` (`scrypt$...`), `is_open`, `allow_pickup`, `asaas_api_key`, `asaas_wallet_id`, `api_key`, `webhook_url`, `webhook_events`, `webhook_secret`, `created_at`

### `products` — Cardápio e Adicionais
- **Colunas:** `id` (`TEXT PRIMARY KEY`), `tenant_slug`, `name`, `description`, `price`, `category`, `image_url`, `is_paused` (`0 | 1`), `options_json` (JSON com grupos de bordas/adicionais validado no servidor em `POST /api/:slug/orders`).

### `drivers` — Frota de Entregadores
- **Colunas:** `id` (`TEXT PRIMARY KEY`), `tenant_slug`, `name`, `phone`, `vehicle`, `fee_per_delivery`, `status` (`AVAILABLE` | `BUSY` | `OFFLINE`), `lat`, `lng`, `pin_hash` (`scrypt$...`).

### `orders` — Pedidos (Delivery, Balcão/PDV e Mesa)
- **Colunas:** `id` (`TEXT PRIMARY KEY`), `tenant_slug`, `order_number`, `order_source` (`ONLINE` | `POS_PHONE` | `POS_COUNTER` | `POS_TABLE` | `OPEN_API`), `order_type`, `delivery_mode` (`DELIVERY` | `PICKUP` | `DINE_IN`), `table_number`
- **Cliente & Entrega:** `customer_name`, `customer_phone`, `customer_address`, `neighborhood`, `lat`, `lng`, `driver_id` (FK `drivers`), `route_stop`, `pin_code` (4 dígitos para validação na entrega)
- **Itens & Valores:** `items_json`, `subtotal`, `delivery_fee`, `discount`, `coupon_code`, `total`, `change_for`, `notes`
- **Pagamento & Status:** `payment_method`, `payment_status`, `payment_id`, `pix_payload`, `pix_qrcode_url`, `status` (`AWAITING_PAYMENT` | `NEW` | `PREPARING` | `READY_FOR_PICKUP` | `IN_TRANSIT` | `DELIVERED` | `CANCELLED`), `created_at`

### `delivery_zones` — Taxas por Bairro
- **Colunas:** `id`, `tenant_slug` (FK `tenants`), `name`, `fee`, `min_order`, `estimated_time`, `is_active`, `created_at`

### `dining_tables` — Mesas e Comandas do Salão
- **Colunas:** `id`, `tenant_slug`, `table_number`, `name`, `capacity`, `status`, `customer_name`, `people_count`, `waiter_name`, `opened_at`, `total_amount`, `notes`, `created_at`

### `store_users` — Operadores com RBAC por PIN
- **Colunas:** `id`, `tenant_slug`, `name`, `pin` (armazenado como hash `scrypt$...`), `role` (`ADMIN` | `CASHIER` | `KITCHEN`), `is_active`, `created_at`

### `cash_shifts` e `cash_movements` — Controle de Turno de Caixa
- **`cash_shifts`:** `id`, `tenant_slug`, `shift_number`, `opened_by`, `closed_by`, `opened_at`, `closed_at`, `initial_balance`, `expected_cash`, `final_cash_counted`, `final_credit_counted`, `final_debit_counted`, `final_pix_counted`, `difference_cash`, `status` (`OPEN` | `CLOSED`), `notes`, `created_at`
- **`cash_movements`:** `id`, `tenant_slug`, `shift_id` (FK `cash_shifts`), `type`, `amount`, `reason`, `operator_name`, `created_at`

### `coupons` e `business_hours`
- **`coupons`:** `id`, `tenant_slug`, `code`, `discount_type` (`PERCENT` | `FIXED`), `discount_value`, `min_order`, `max_uses`, `times_used`, `is_active`, `expires_at`, `created_at`
- **`business_hours`:** `id`, `tenant_slug`, `day_of_week` (`0..6` no fuso `America/Sao_Paulo`), `open_time`, `close_time`, `is_active`

### `sessions` e `webhook_logs`
- **`sessions`:** `token` (`TEXT PRIMARY KEY`, prefixos `sa_`, `tok_`, `drv_`, `cust_`), `type` (`SUPERADMIN` | `TENANT` | `DRIVER` | `CUSTOMER`), `slug`, `subject`, `role`, `store_user_id`, `expires_at`, `created_at`
- **`webhook_logs`:** `id`, `tenant_slug`, `event`, `payload_json`, `target_url`, `response_status`, `response_body`, `error_message`, `sent_at`

---

## 3. Índices Compostos Criados na Inicialização

- `idx_orders_tenant_created` `(tenant_slug, created_at DESC)`
- `idx_orders_tenant_driver_status` `(tenant_slug, driver_id, status)`
- `idx_orders_tenant_table` `(tenant_slug, table_number, status, payment_status)`
- `idx_orders_payment_id` `(payment_id)`
- `idx_products_tenant_cat` `(tenant_slug, category, name)`
- `idx_delivery_zones_tenant_fee` `(tenant_slug, fee)`
- `idx_dining_tables_tenant_num` `(tenant_slug, table_number)`
- `idx_drivers_tenant` `(tenant_slug, name)`
- `idx_coupons_tenant_code` `(tenant_slug, code)`
- `idx_store_users_tenant_pin` `(tenant_slug, pin)`
- `idx_cash_shifts_tenant_status` `(tenant_slug, status, opened_at DESC)`
- `idx_cash_movements_shift` `(shift_id, created_at)`
