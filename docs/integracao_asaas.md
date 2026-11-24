# Guia Completo da Integração Asaas (PIX Dinâmico & Mensalidades do SaaS)

A plataforma Delivery SaaS utiliza o **Asaas** como gateway bancário e emissor de cobranças financeiras. A integração suporta tanto **modo Sandbox de testes** (com simulação instantânea de aprovação via Webhook) quanto **produção ao vivo** via Subcontas White-Label.

---

## 📌 Status Atual da Implementação

| Recurso | Status | Descrição |
| :--- | :--- | :--- |
| **Geração de Cobrança PIX** | ✅ 100% Funcional | Cria cobrança com QR Code dinâmico e chave Copia-e-Cola padrão EMV/Banco Central. |
| **Modal / Drawer do PIX no PWA** | ✅ 100% Funcional | Exibe o QR Code, botão de cópia com 1 clique e contador regressivo de 15 minutos. |
| **Webhook em Tempo Real** | ✅ 100% Funcional | Endpoint `POST /api/webhooks/asaas` recebe `PAYMENT_RECEIVED` e notifica KDS e PWA via SSE. |
| **Simulador de Aprovação Bancária** | ✅ 100% Funcional | Botão *"🧪 Simular Aprovação no Banco"* no app do cliente para testar sem gastar R$ 0,01. |
| **Alarme Sonoro no Balcão** | ✅ 100% Funcional | Assim que o PIX é aprovado, a campainha toca no balcão e o pedido entra na coluna *1. Novos Pedidos*. |
| **Subcontas por Restaurante** | ✅ Suportado | Campo `asaas_api_key` na tabela de cada loja, garantindo isolamento fiscal entre o SaaS e a comida. |

---

## 🛠️ Endpoints Disponíveis no Servidor

### 1. Criar Pedido com Cobrança PIX
* **Rota:** `POST /api/:slug/orders`
* **Payload:**
  ```json
  {
    "customer_name": "Ana Beatriz Souza",
    "customer_phone": "(11) 98111-2233",
    "customer_address": "Rua das Flores, 140",
    "neighborhood": "Centro",
    "items": [{ "name": "Pizza Calabresa", "price": 49.90, "qty": 1 }],
    "payment_method": "PIX"
  }
  ```
* **Retorno:**
  ```json
  {
    "id": "ord_1763750000000",
    "order_number": 1004,
    "payment_id": "pay_sbx_1763750000000",
    "payment_status": "WAITING_PAYMENT",
    "status": "AWAITING_PAYMENT",
    "pix_payload": "00020126580014br.gov.bcb.pix...",
    "pix_qrcode_url": "https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=...",
    "is_live_asaas": false
  }
  ```

### 2. Webhook Oficial do Asaas
* **Rota:** `POST /api/webhooks/asaas`
* **Descrição:** Cadastre esta URL no painel do Asaas (*Configurações > Integrações > Webhooks*).
* **Eventos Suportados:** `PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED`, `PAYMENT_OVERDUE`.
* **Ação:** Altera o pedido para `PAID` e `status = 'NEW'`, dispara SSE e toca a campainha da cozinha.

### 3. Simulador de Webhook (Sandbox)
* **Rota:** `POST /api/asaas/simulate-webhook`
* **Payload:** `{ "orderId": "ord_...", "paymentId": "pay_..." }`
* **Uso:** Disparado pelo botão de teste no app do cliente ou pelo simulador de pedidos autônomo.

---

## 🔑 Como Ativar uma Chave Real da Sandbox do Asaas

1. Crie uma conta gratuita em [https://sandbox.asaas.com](https://sandbox.asaas.com).
2. Vá em **Minha Conta > Integrações > Gerar Chave de API**.
3. No arquivo `.env` (ou nas variáveis de ambiente do servidor), adicione:
   ```env
   ASAAS_API_KEY=$aact_Y2...sua_chave_sandbox_aqui
   ASAAS_ENV=sandbox
   ```
4. Pronto! O servidor passará a chamar a API oficial do Asaas automaticamente, gerando QR Codes bancários reais.
