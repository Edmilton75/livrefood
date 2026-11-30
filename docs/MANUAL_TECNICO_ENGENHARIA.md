# LivreFood — Manual Técnico de Engenharia & Manutenção (Júnior → Sênior)

> **Público-alvo:** Desenvolvedores Júnior, Pleno e Sênior responsáveis por manter, evoluir, depurar e implantar a plataforma **LivreFood** (Delivery SaaS Multi-Tenant).  
> **Última atualização:** Novembro de 2026 (branch `main`).

---

## Sumário Rápido
1. [Visão Geral da Arquitetura](#1-visão-geral-da-arquitetura)
2. [Trilha Júnior — Primeiros Passos & Fluxo de Trabalho](#2-trilha-júnior--primeiros-passos--fluxo-de-trabalho)
3. [Trilha Pleno — Banco de Dados, Módulos & Regras de Negócio](#3-trilha-pleno--banco-de-dados-módulos--regras-de-negócio)
4. [Trilha Sênior — Segurança, Performance, Troubleshooting & Escala](#4-trilha-sênior--segurança-performance-troubleshooting--escala)
5. [Referência de Variáveis de Ambiente e API](#5-referência-de-variáveis-de-ambiente-e-api)

---

## 1. Visão Geral da Arquitetura

O LivreFood foi projetado como um **monólito enxuto e zero-config** para ter custo mínimo de infraestrutura, build ultrarrápido e alta velocidade de iteração:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         NAVEGADORES / CLIENTES                          │
│  customer-pwa (PWA Cliente) │ restaurant-kds (KDS/PDV/Gestão)           │
│  driver-app (App Motoboy)   │ superadmin (Painel SaaS)                  │
│  public/login.html & cadastrar.html (JS Vanilla)                        │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTP + SSE (/api/events)
┌───────────────────────────────▼─────────────────────────────────────────┐
│                     BACKEND NODE.JS (server/index.js)                   │
│  • node:http nativo (sem Express) + Compressão Brotli/Gzip              │
│  • Auth & RBAC (scrypt + timingSafeEqual + sessões em SQLite)           │
│  • Serve HTML pré-compilado de dist/ (fallback para raiz se não existir)│
│  • Integrações: server/asaas.js (PIX/Assinaturas) & server/whatsapp.js  │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ node:sqlite (DatabaseSync, WAL mode)
┌───────────────────────────────▼─────────────────────────────────────────┐
│                   BANCO SQLITE (server/delivery.db)                     │
│  14+ tabelas multi-tenant isoladas por tenant_slug                      │
└─────────────────────────────────────────────────────────────────────────┘
```

### Por que React + JSX em `.html` (sem TypeScript e sem Vite)?
- **Frontend:** Os módulos principais (`customer-pwa/`, `restaurant-kds/`, `driver-app/`, `superadmin/`, `restaurant-cardapio/`) usam **React 18 + JSX (JavaScript puro)** dentro de arquivos `index.html`, estilizados com **Tailwind CSS (Play CDN)**, **Framer Motion** e **Leaflet 1.9.4**.
- **Build:** O script [`scripts/build.js`](../scripts/build.js) extrai o `<script type="text/babel">` de cada app, compila/minifica com **esbuild** e gera os bundles versionados em `dist/assets/*.js` + `dist/*.html`.
- **Páginas auxiliares:** [`public/cadastrar.html`](../public/cadastrar.html), [`public/login.html`](../public/login.html) e [`restaurant-admin/cardapio.html`](../restaurant-admin/cardapio.html) usam **HTML + JavaScript Vanilla** direto (sem React e sem passo de build).

---

## 2. Trilha Júnior — Primeiros Passos & Fluxo de Trabalho

### 2.1 Pré-requisitos e Setup Local
1. Instale **Node.js `>= 22.5.0`** (obrigatório por causa do módulo nativo `node:sqlite`).
2. Na raiz do projeto:
   ```bash
   npm ci
   cp .env.example .env   # opcional em dev; sem chaves roda em modo simulado/sandbox
   npm run build
   npm start
   ```
3. Acesse no navegador:
   - Cadastro de nova loja (14 dias grátis): `http://localhost:3000/cadastrar`
   - Login: `http://localhost:3000/login`
   - Cardápio da loja: `http://localhost:3000/loja/<slug>`
   - KDS / Gestão da loja: `http://localhost:3000/loja/<slug>/kds`
   - App do Entregador: `http://localhost:3000/loja/<slug>/entregador`
   - SuperAdmin: `http://localhost:3000/superadmin`

### 2.2 Mapa de Pastas e Arquivos
| Caminho | Responsabilidade | Precisa de `npm run build`? |
| :--- | :--- | :--- |
| `server/index.js` | Servidor HTTP, rotas REST, SSE, regras de negócio, SQLite | Não (reiniciar Node) |
| `server/asaas.js` | Cliente HTTP Asaas (PIX QR Code, cobranças, assinaturas) | Não (reiniciar Node) |
| `server/whatsapp.js` | Disparo de mensagens (Evolution API ou log simulado) | Não (reiniciar Node) |
| `customer-pwa/index.html` | Cardápio digital do cliente, carrinho, checkout, rastreamento e avaliação | **Sim** |
| `restaurant-kds/index.html` | KDS Kanban, PDV, Mesas, Motoboys, Taxas & Bairros, Cardápio, Perfil/Temas | **Sim** |
| `driver-app/index.html` | App do entregador (login PIN, rota no mapa, validação de PIN de entrega) | **Sim** |
| `superadmin/index.html` | Painel global SaaS (lojas, planos, MRR, impersonate) | **Sim** |
| `restaurant-cardapio/index.html` | Visualização/gestão auxiliar compilada | **Sim** |
| `public/cadastrar.html` | Formulário de onboarding de novos restaurantes | Não |
| `public/login.html` | Tela de login do lojista | Não |
| `restaurant-admin/cardapio.html` | Editor rápido legado de produtos (JS vanilla) | Não |
| `scripts/build.js` | Compilador JSX → `dist/` via `esbuild` | — |

### 2.3 Regra de Ouro do Júnior (O Erro Mais Comum!)
> **"Editei `restaurant-kds/index.html` ou `customer-pwa/index.html`, dei F5 e nada mudou!"**

A função `serveHtml` em `server/index.js` **prioriza `dist/*.html` quando a pasta `dist/` existe**.  
Sempre que editar qualquer arquivo React:
1. Rode `npm run build`.
2. Se alterou `server/*.js`, reinicie o processo `node server/index.js`.
3. No navegador, faça Hard Reload (**`Ctrl + F5`**) para não pegar bundle antigo em cache.

### 2.4 Checklist Antes de Fazer `git commit`
- Nunca commitar `.env`, `server/delivery.db*`, `server/uploads/` ou `dist/` (já estão no `.gitignore`).
- Rodar `npm run build` para garantir que nenhum JSX quebrou a compilação do `esbuild`.
- Testar o endpoint `/api/health` (`200 OK`) e o fluxo alterado.

---

## 3. Trilha Pleno — Banco de Dados, Módulos & Regras de Negócio

### 3.1 Banco de Dados SQLite (`server/delivery.db`)
O banco roda em **WAL mode** (`PRAGMA journal_mode = WAL`) com isolamento lógico por **`tenant_slug`**:

| Tabela | Papel Principal |
| :--- | :--- |
| `tenants` | Dados da loja (`slug`, `name`, `theme_id`, `lat`, `lng`, `plan`, `trial_ends_at`, `is_open`, `asaas_customer_id`, `api_key`, `webhook_url`, etc.) |
| `products` | Cardápio da loja (`name`, `category`, `price`, `options_json`, `is_paused`, `image_url`) |
| `delivery_zones` | Bairros/raios atendidos (`name`, `fee`, `min_order`, `estimated_time`, `radius_km`, `is_active`) |
| `neighborhood_geo_cache` | Cache persistente (7 dias) de bairros por região geográfica para o mapa interativo |
| `orders` | Pedidos (`items_json`, `status`, `payment_method`, `payment_status`, `delivery_fee`, `delivery_pin`, `rating`, `rating_comment`, `cutlery_needed`, `notes`, `change_for`) |
| `coupons` | Cupons de desconto (`code`, `discount_type`, `discount_value`, `min_order`, `max_uses`, `times_used`) |
| `business_hours` | Horários de funcionamento por dia da semana (`day_of_week`, `open_time`, `close_time`) |
| `dining_tables` | Mesas e comandas de salão (`number`, `status`, `current_order_id`, `capacity`) |
| `cash_shifts` & `cash_movements` | Turnos de caixa (abertura, fundo de troco, sangria/suprimento, fechamento cego) |
| `drivers` | Entregadores da loja (`name`, `phone`, `pin_hash`, `status`, `lat`, `lng`) |
| `store_users` | Operadores/funcionários com RBAC (`role`: `ADMIN`, `CASHIER`, `KITCHEN`, `WAITER`, `pin_hash`) |
| `sessions` | Tokens de sessão ativos (loja, cliente OTP, motoboy, superadmin) |
| `webhook_logs` | Histórico de disparos/retentativas de webhooks externos e WhatsApp |

### 3.2 Fluxo Ponta a Ponta de um Pedido
1. **Cotação de Entrega (`GET /api/:slug/delivery-quote`):**
   - Recebe `cep`, `bairro`, `address`.
   - Prioriza correspondência por bairro cadastrado em `delivery_zones` ou distância Haversine (`haversineKm`) comparada com `radius_km` das zonas ativas.
2. **Criação do Pedido (`POST /api/:slug/orders`):**
   - **Nunca confia no preço enviado pelo cliente:** recalcula subtotal, grupos de opções (`getAuthoritativeOptionGroups`), cupom e taxa de entrega no servidor.
   - Gera `delivery_pin` (4 dígitos) para entrega segura.
   - Se `payment_method === 'PIX'`, cria cobrança no Asaas (`server/asaas.js`) e retorna QR Code + Copia e Cola (ou fallback simulado quando em modo teste/sem chave).
   - Emite evento SSE (`NEW_ORDER`) para o KDS em tempo real.
3. **Ciclo no KDS (`PATCH /api/orders/:id/status`):**
   - Colunas Kanban: `NEW` → `PREPARING` → `READY` → `IN_TRANSIT` → `DELIVERED` (ou `CANCELLED`).
   - Card do pedido exibe observações com quebra automática (`overflow-wrap: anywhere`) e abre modal de detalhes ao clicar; impressão térmica (`#thermalPrintArea`) também inclui `notes`, `change_for` e `cutlery_needed`.
4. **Entrega e Avaliação Pós-Entrega:**
   - Entregador confirma entrega com PIN (`POST /api/orders/:id/verify-pin`).
   - Cliente acompanha em tempo real via `GET /api/:slug/orders/:id/track` e pode avaliar de 1 a 5 estrelas + comentário via `POST /api/:slug/orders/:id/rate`.

### 3.3 Sistema de Temas 60-30-10 (PWA + KDS)
- **Regra 60-30-10:**
  - **60% Fundo (`--bg-app`)** e **30% Superfícies (`--bg-surface`)** permanecem neutros (Modo Claro ou Modo Escuro Gourmet) para preservar a legibilidade das fotos de comida.
  - **10% Acento (`--brand-primary`, `--brand-hover`, `--brand-on`, `--brand-soft`)** aplica a identidade visual do restaurante.
  - **Cores semânticas operacionais** (`Aberta`, `Preparo`, `Pronto`, `Cancelado`) **nunca** são sobrescritas pelo tema da loja.
- **8 Presets Curados (`STORE_THEMES`):** 7 temas claros (`ruby_ifood`, `ember_burger`, `acai_berry`, `sage_fit`, `ocean_pizza`, `espresso_bistro`, `rose_bakery`) e 1 tema escuro (`sushi_gourmet`).
- **Sincronização PWA + KDS:** `tenants.theme_id` é salvo via `PATCH /api/:slug/profile`. O KDS aplica `html[data-kds-mode="light" | "dark"]` automaticamente de acordo com o tema escolhido e oferece botão `☀️/🌙` na barra superior (salvo no `localStorage` como `kds_mode_<slug>`).

### 3.4 Mapa Interativo de Raio + Bairros Selecionáveis (Estilo iFood)
- **Backend (`GET /api/:slug/nearby-neighborhoods?radius_km=...`):**
  1. Consulta o cache persistente `neighborhood_geo_cache` (SQLite, TTL de 7 dias).
  2. Quando necessário, descobre bairros em paralelo via **BigDataCloud** (sem rate-limit HTTP 629/429) e dispara enriquecimento em background via `lz4.overpass-api.de`.
  3. Garante presença de bairros já cadastrados em `delivery_zones`.
  4. Gera polígonos **Voronoi recortados pelo círculo do raio e por limite local por célula** (`buildVoronoiCellsInCircle`), evitando polígonos gigantes que engolem bairros vizinhos.
- **Frontend (`ZonesView` em `restaurant-kds/index.html`):**
  - Exibe o mapa embutido (`h-[420px]`) e um **Modal Tela Cheia** renderizado via `ReactDOM.createPortal(..., document.body)` com instância Leaflet dedicada (para evitar conflito de `transform` com `<motion.div>` do Framer Motion).
  - Polígonos **roxos** = bairros ativos; **amarelos** = disponíveis/pausados. Um clique adiciona ou pausa o bairro; o botão `✏️` na lista permite editar taxa, pedido mínimo e tempo estimado inline (`PATCH /api/delivery-zones/:id`).

### 3.5 Adicionais de Cardápio (MenuView + PDV)
- Grupos de opções (`options_json`) usam a estrutura `{ id, name, min, max, items: [{ id, name, price }] }`.
- O fallback automático de *Talheres e Guardanapos* nos produtos foi removido — a escolha de talheres agora ocorre no **fechamento do pedido** (`cutlery_needed` no checkout do PWA).

---

## 4. Trilha Sênior — Segurança, Performance, Troubleshooting & Escala

### 4.1 Controles de Segurança Implementados
- **Senhas e PINs:** Hash com `crypto.scryptSync` + salt aleatório e comparação constante via `crypto.timingSafeEqual`. PINs nunca são retornados em `GET /users` ou `GET /drivers`.
- **Autorização Multi-Tenant & RBAC:** `requireTenantAuth(req, res, slug, allowedRoles)` valida token de sessão, expiração e vínculo com o `slug` da loja.
- **Integridade de Preços:** Totais do pedido são sempre recalculados no servidor a partir do catálogo e cupons no SQLite.
- **Privacidade no Rastreamento (`/track` & LGPD):** O endpoint `/orders/:id/track` mascara/omite PII sensível quando acessado sem sessão do titular; há suporte a anonimização LGPD (`POST /api/:slug/customer/anonymize`).
- **Uploads Seguros:** Validação de assinatura binária (*magic bytes* PNG/JPEG/WebP) antes de gravar em `server/uploads/`.

### 4.2 Armadilhas Conhecidas & Troubleshooting Rápido
| Sintoma | Causa Raiz | Como Resolver |
| :--- | :--- | :--- |
| Mapa Leaflet abre preto ou só com 1 faixa de tiles | Inicialização dentro de `<motion.div>` animado antes de calcular altura, ou modal `fixed` dentro de elemento com `transform` | Usar `ResizeObserver` + `map.invalidateSize()` + `fitBounds()`, e renderizar modais de mapa via `ReactDOM.createPortal(..., document.body)` |
| Nominatim retornando HTTP `629` ou `429` | Rate limit por rajada no mesmo `User-Agent`/IP | Usar `BigDataCloud` para amostragem paralela + cache persistente no SQLite (`neighborhood_geo_cache`) |
| Overpass `overpass-api.de` retornando `502` ou HTML | Servidor principal sobrecarregado em queries com `relation`/`geom` | Usar `lz4.overpass-api.de` em background apenas para `node["place"...]` com `bbox` |
| Asaas retornando erro ou travando no `/pixQrCode` | Requests sem `User-Agent` (bloqueio Cloudflare/WAF) ou latência de sandbox | Manter `User-Agent: LivreFood-SaaS/1.0` e timeout de 8s com fallback controlado em `server/asaas.js` |
| Mudança no React não aparece no navegador | `serveHtml` serve `dist/*.html` em vez do arquivo fonte | Rodar `npm run build` e dar `Ctrl + F5` |

### 4.3 Backup e Operação em Produção
- **Backup SQLite:** Use `npm run backup` ([`scripts/backup.js`](../scripts/backup.js)) ou [`scripts/backup-sqlite.sh`](../scripts/backup-sqlite.sh) — nunca copie apenas `delivery.db` sem considerar os arquivos `-wal` e `-shm` se o servidor estiver escrevendo.
- **Guias complementares em `docs/`:**
  - [`docs/schema_banco_de_dados.md`](schema_banco_de_dados.md)
  - [`docs/arquitetura_react_ui.md`](arquitetura_react_ui.md)
  - [`docs/integracao_asaas.md`](integracao_asaas.md)
  - [`docs/GUIA_DEPLOY_PRODUCAO_VPS.md`](GUIA_DEPLOY_PRODUCAO_VPS.md)
  - [`docs/GUIA_CLOUDFLARE_TUNNEL_NOTEBOOK.md`](GUIA_CLOUDFLARE_TUNNEL_NOTEBOOK.md)
  - [`docs/compilacao_apk_motoboy.md`](compilacao_apk_motoboy.md)

### 4.4 Caminho de Evolução (Quando Escalar)
1. **Curto prazo (atual):** Manter monólito Node + SQLite + `esbuild` para validar operação comercial e onboarding de restaurantes.
2. **Médio prazo:** Extrair `restaurant-kds/index.html` e `customer-pwa/index.html` para um workspace **Vite + React + TypeScript**, quebrando os componentes em `src/components/` e tipando os payloads da API.
3. **Longo prazo:** Se o volume de escrita concorrente crescer muito, migrar a camada de persistência de `node:sqlite` para PostgreSQL mantendo o mesmo contrato HTTP/SSE.

---

## 5. Referência de Variáveis de Ambiente e API

### 5.1 Variáveis de Ambiente (`.env`)
| Variável | Descrição |
| :--- | :--- |
| `PORT` | Porta HTTP do servidor (padrão `3000`) |
| `NODE_ENV` | `development` ou `production` |
| `DOMAIN` | Domínio público da aplicação (links/webhooks) |
| `ALLOWED_ORIGINS` | Lista de origens CORS permitidas |
| `DB_PATH` | Caminho customizado do arquivo SQLite (opcional) |
| `UPLOADS_DIR` | Diretório de uploads de imagens (opcional) |
| `ASAAS_ENV` | `sandbox` ou `production` |
| `ASAAS_API_KEY` | Chave da API do Asaas |
| `ASAAS_WEBHOOK_TOKEN` | Token de validação dos webhooks do Asaas |
| `ASAAS_SUPERADMIN_KEY` | Chave administrativa para endpoints de config Asaas |
| `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` | Credenciais do painel SuperAdmin |
| `WHATSAPP_API_URL` / `WHATSAPP_API_KEY` / `WHATSAPP_INSTANCE` | Configuração Evolution API (WhatsApp) |
| `ALLOW_TEST_OTP` | Habilita código OTP de teste em desenvolvimento |

### 5.2 Principais Grupos de Endpoints (`server/index.js`)
- **Sistema & Saúde:** `GET /api/health`, `GET /api/public-config`, `GET /api/events` (SSE)
- **Onboarding & Auth:** `GET /api/check-slug/:slug`, `POST /api/auth/register-tenant`, `POST /api/auth/login`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/superadmin/login`
- **Cliente PWA & Pedidos:** `POST /api/customer/send-otp`, `POST /api/customer/verify-otp`, `GET /api/:slug/customer/orders`, `POST /api/:slug/customer/anonymize`, `GET /api/:slug/orders/:id/track`, `POST /api/:slug/orders/:id/rate`, `POST /api/:slug/orders`, `GET /api/orders/:id/status`
- **Entrega, Raio & Bairros:** `GET /api/:slug/delivery-quote`, `GET /api/:slug/nearby-neighborhoods`, `GET/POST /api/:slug/delivery-zones`, `PATCH/DELETE /api/delivery-zones/:id`
- **Cardápio & Loja:** `GET /api/:slug/info`, `PATCH /api/:slug/profile`, `POST /api/:slug/upload`, `GET/POST /api/:slug/products`, `PATCH /api/products/:id/toggle-pause`, `DELETE /api/products/:id`, `GET/POST /api/:slug/business-hours`, `PATCH /api/:slug/toggle-open`, `GET /api/:slug/store-status`
- **Operação KDS, PDV, Mesas & Caixa:** `PATCH /api/orders/:id/status`, `POST /api/:slug/pos/order`, `/api/:slug/tables/*`, `/api/:slug/cash-shift/*`
- **Entregadores & Rotas:** `POST /api/:slug/drivers/login`, `GET/POST /api/:slug/drivers`, `PATCH /api/drivers/:id/status`, `POST /api/drivers/:id/location`, `POST /api/:slug/orders/dispatch-route`, `POST /api/orders/:id/verify-pin`, `GET /api/:slug/settlement`
- **RBAC, Cupons, Assinaturas & API v1:** `/api/:slug/users/*`, `/api/:slug/coupons/*`, `GET /api/:slug/subscription-status`, `POST /api/:slug/subscribe`, `/api/v1/store/*`
