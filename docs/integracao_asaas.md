# Integração Asaas (PIX de Pedidos & Assinaturas SaaS)

O LivreFood usa [server/asaas.js](server/asaas.js) integrado ao [server/index.js](server/index.js) para processar dois fluxos financeiros:
1. **Pedidos dos clientes (PIX dinâmico)** no cardápio PWA.
2. **Assinaturas recorrentes dos restaurantes** nos planos **Start** (`R$ 79/mês` ou `R$ 708/ano`), **Pro** (`R$ 149/mês` ou `R$ 1.188/ano`) e **Enterprise VIP** (`R$ 249/mês` ou `R$ 2.148/ano`), via PIX ou Cartão de Crédito.

Quando `ASAAS_API_KEY` não está configurada fora de produção, o motor opera automaticamente em **modo Sandbox simulado**.

---

## Variáveis de Ambiente

```env
# 'sandbox' (padrão) ou 'production' (comparação exata em minúsculo)
ASAAS_ENV=sandbox
ASAAS_API_KEY=$aact_...
ASAAS_SUPERADMIN_KEY=
ASAAS_WALLET_ID=wal_...
ASAAS_WEBHOOK_TOKEN=seu-token-secreto-do-webhook
```

> **Atenção:** `ASAAS_ENV` deve usar `production` (minúsculo) para apontar para `https://api.asaas.com/v3`. Qualquer outro valor usa `https://sandbox.asaas.com/api/v3`.
> Em produção (`NODE_ENV=production`), `ASAAS_WEBHOOK_TOKEN` é obrigatório no header `asaas-access-token` ou `x-webhook-token`.

---

## Endpoints de Pagamento & Assinatura

### 1. Pedidos com PIX (`POST /api/:slug/orders`)
- Recalcula subtotal, adicionais e taxa de entrega no servidor (nunca confia em preços enviados pelo cliente).
- Quando `payment_method === 'PIX'`, gera cobrança no Asaas (usando `tenant.asaas_api_key` se configurada, ou `ASAAS_API_KEY` global) e grava `payment_id`, `pix_payload` e `pix_qrcode_url` na tabela `orders`.
- O pedido inicia com `status = 'AWAITING_PAYMENT'` e `payment_status = 'WAITING_PAYMENT'`.

### 2. Assinatura da Loja (`POST /api/:slug/subscribe`)
- Requer token de loja com papel `ADMIN`.
- Aceita `{ plan_tier: 'START' | 'PRO' | 'ENTERPRISE', cycle: 'MONTHLY' | 'YEARLY', billingType: 'PIX' | 'CREDIT_CARD', creditCard? }`.
- Calcula o valor no servidor a partir do plano/ciclo, cria a assinatura no Asaas com `externalReference: slug` e grava `subscription_id`, `subscription_payment_id`, `plan_tier` e `plan_price`.
- Se `billingType === 'CREDIT_CARD'`, ativa imediatamente (`subscription_status = 'ACTIVE'`); em `PIX`, aguarda confirmação via webhook.

### 3. Troca Rápida de Plano (`POST /api/:slug/plan`)
- Requer token de loja com papel `ADMIN` (ou SuperAdmin em `PATCH /api/tenants/:slug`).
- Altera `plan_tier` e `plan_price` e emite eventos SSE `PLAN_UPDATED` e `TENANT_UPDATED`.

### 4. Webhook Oficial do Asaas (`POST /api/webhooks/asaas`)
Valida `ASAAS_WEBHOOK_TOKEN` (com comparação em tempo constante) e processa tanto **pedidos** (`orders.payment_id`) quanto **assinaturas SaaS** (`tenants.subscription_payment_id`, `subscription_id` ou `externalReference`):

| Evento Asaas | Efeito em Pedidos (`orders`) | Efeito em Assinaturas (`tenants`) |
| :--- | :--- | :--- |
| `PAYMENT_RECEIVED` / `PAYMENT_CONFIRMED` | Marca `payment_status = 'PAID'`, move `AWAITING_PAYMENT` -> `NEW`, dispara SSE e WhatsApp | Ativa loja (`subscription_status = 'ACTIVE'`), limpa `trial_ends_at`, dispara SSE `SUBSCRIPTION_ACTIVATED` |
| `PAYMENT_OVERDUE` | Marca `payment_status = 'OVERDUE'` e dispara SSE | Marca `subscription_status = 'PAST_DUE'` |
| `PAYMENT_REFUNDED` / `PAYMENT_CHARGEBACK_REQUESTED` / `PAYMENT_DELETED` | Marca `payment_status = 'REFUNDED'` e `status = 'CANCELLED'` | Suspende loja (`subscription_status = 'SUSPENDED'`) |

### 5. Simuladores de Teste (Bloqueados em Produção Live)
- `POST /api/asaas/simulate-webhook` — Simula aprovação de PIX de um pedido em sandbox/dev.
- `POST /api/:slug/simulate-subscription-payment` — Simula pagamento instantâneo da assinatura SaaS em sandbox/dev (requer `ADMIN`).
