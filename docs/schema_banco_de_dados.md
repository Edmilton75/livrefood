# Especificação do Banco de Dados Multi-Tenant (PostgreSQL)

Esta modelagem garante o isolamento seguro dos dados de cada restaurante através do identificador `tenant_id` em todas as tabelas transacionais, permitindo consultas ultra-rápidas e escalabilidade sem necessidade de múltiplos bancos de dados.

---

## 1. Diagrama Entidade-Relacionamento (ERD)

```mermaid
erDiagram
    TENANTS ||--o{ CATEGORIES : possui
    TENANTS ||--o{ PRODUCTS : possui
    TENANTS ||--o{ DRIVERS : cadastra
    TENANTS ||--o{ ORDERS : recebe
    
    CATEGORIES ||--o{ PRODUCTS : organiza
    PRODUCTS ||--o{ PRODUCT_OPTION_GROUPS : contem
    PRODUCT_OPTION_GROUPS ||--o{ PRODUCT_OPTIONS : contem
    
    CUSTOMERS ||--o{ ORDERS : realiza
    DRIVERS ||--o{ ORDERS : entrega
    
    ORDERS ||--o{ ORDER_ITEMS : contem
    ORDER_ITEMS ||--o{ ORDER_ITEM_OPTIONS : inclui
```

---

## 2. Estrutura das Tabelas Principais (DDL SQL)

### Tabela: `tenants` (Restaurantes)
```sql
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(100) UNIQUE NOT NULL,            -- ex: "pizzaria-do-joao" (usado no link PWA)
    name VARCHAR(255) NOT NULL,
    document VARCHAR(20) NOT NULL,                -- CNPJ ou CPF
    phone VARCHAR(20) NOT NULL,                   -- WhatsApp de contato
    logo_url TEXT,
    banner_url TEXT,
    
    -- Localização da Loja
    address_street VARCHAR(255) NOT NULL,
    address_number VARCHAR(50) NOT NULL,
    address_neighborhood VARCHAR(100) NOT NULL,
    address_city VARCHAR(100) NOT NULL,
    address_state VARCHAR(2) NOT NULL,
    address_zipcode VARCHAR(10) NOT NULL,
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    
    -- Regras de Operação e Frete
    delivery_radius_km DECIMAL(5, 2) DEFAULT 7.00,
    base_delivery_fee DECIMAL(10, 2) DEFAULT 5.00,
    fee_per_km DECIMAL(10, 2) DEFAULT 1.50,
    avg_prep_time_minutes INT DEFAULT 40,
    is_open BOOLEAN DEFAULT FALSE,
    
    -- Integração Asaas (Cobrança do Lojista e PIX do Pedido)
    asaas_wallet_id VARCHAR(100),                 -- Subconta Asaas do Lojista
    subscription_status VARCHAR(50) DEFAULT 'ACTIVE', -- ACTIVE, OVERDUE, SUSPENDED
    
    -- Configurações de Impressão
    printer_paper_width VARCHAR(10) DEFAULT '80mm', -- '80mm' ou '58mm'
    auto_print_kitchen BOOLEAN DEFAULT TRUE,
    auto_print_delivery BOOLEAN DEFAULT TRUE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

### Tabela: `drivers` (Entregadores da Loja)
```sql
CREATE TABLE drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    vehicle_plate VARCHAR(10),                    -- Placa da moto
    
    -- Status e Localização em Tempo Real
    status VARCHAR(30) DEFAULT 'OFFLINE',         -- OFFLINE, AVAILABLE, IN_DELIVERY
    current_lat DECIMAL(10, 8),
    current_lng DECIMAL(11, 8),
    last_ping_at TIMESTAMP WITH TIME ZONE,
    
    -- Acerto Financeiro da Noite
    delivery_commission_rate DECIMAL(10, 2) DEFAULT 5.00, -- Valor pago por corrida (ex: R$ 5,00)
    
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

### Tabelas do Cardápio: `categories`, `products` e `product_options`
```sql
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    name VARCHAR(200) NOT NULL,
    description TEXT,
    price DECIMAL(10, 2) NOT NULL,
    image_url TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    is_paused_today BOOLEAN DEFAULT FALSE,        -- Botão rápido "Pausar item hoje"
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Grupos de Adicionais (ex: "Escolha até 2 sabores", "Adicionar Borda?")
CREATE TABLE product_option_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    min_selection INT DEFAULT 0,                  -- 0 = Opcional; 1 = Obrigatório
    max_selection INT DEFAULT 1,
    display_order INT DEFAULT 0
);

-- Opções do Grupo (ex: "Borda Catupiry (+R$ 10,00)")
CREATE TABLE product_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES product_option_groups(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    additional_price DECIMAL(10, 2) DEFAULT 0.00,
    is_available BOOLEAN DEFAULT TRUE
);
```

### Tabela: `orders` (Pedidos)
```sql
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
    order_number SERIAL,                          -- Número sequencial diário (#1001, #1002)
    
    -- Dados do Cliente
    customer_name VARCHAR(150) NOT NULL,
    customer_phone VARCHAR(20) NOT NULL,
    delivery_street VARCHAR(255) NOT NULL,
    delivery_number VARCHAR(50) NOT NULL,
    delivery_neighborhood VARCHAR(100) NOT NULL,
    delivery_complement VARCHAR(150),
    delivery_reference TEXT,
    delivery_lat DECIMAL(10, 8),
    delivery_lng DECIMAL(11, 8),
    
    -- Valores Financeiros
    subtotal DECIMAL(10, 2) NOT NULL,
    delivery_fee DECIMAL(10, 2) NOT NULL,
    discount DECIMAL(10, 2) DEFAULT 0.00,
    total DECIMAL(10, 2) NOT NULL,
    
    -- Pagamento
    payment_method VARCHAR(50) NOT NULL,          -- PIX, CASH, CREDIT_CARD, DEBIT_CARD
    payment_status VARCHAR(50) DEFAULT 'PENDING', -- PENDING, PAID, REFUNDED, FAILED
    asaas_payment_id VARCHAR(100),
    cash_change_for DECIMAL(10, 2),               -- Troco para quanto?
    
    -- Ciclo de Vida e Segurança
    status VARCHAR(50) DEFAULT 'WAITING_PAYMENT',
    pin_code VARCHAR(4) NOT NULL,                 -- Código de confirmação da entrega
    
    kitchen_notes TEXT,                           -- Observação geral do cliente
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    accepted_at TIMESTAMP WITH TIME ZONE,
    dispatched_at TIMESTAMP WITH TIME ZONE,
    delivered_at TIMESTAMP WITH TIME ZONE
);
```
