# Delivery SaaS Multi-Tenant (Plataforma Completa)

Plataforma de delivery sob demanda multi-tenant para múltiplos restaurantes parceiros, com controle total de cardápios, pedidos, clientes e frota de entregadores próprios com rastreamento em tempo real.

---

## 🗺️ Mapa de URLs do Sistema

### 👑 1. Painel SuperAdmin (Você - Dono do SaaS)
* **URL:** `http://localhost:3000/superadmin`
* **Funções:** Acompanhar Faturamento Mensal (MRR), cadastrar novos restaurantes, gerar links exclusivos e bloquear lojas inadimplentes no Asaas.

---

### 🏪 2. Lojas Demonstração Cadastradas

#### Loja 1: Pizzaria Bella Itália (`bella-italia`)
* 📱 **Cardápio do Cliente:** `http://localhost:3000/loja/bella-italia`
* 🔔 **Cozinha / Balcão (KDS):** `http://localhost:3000/loja/bella-italia/kds`
* 📋 **Gestor de Cardápio:** `http://localhost:3000/loja/bella-italia/cardapio`
* 🛵 **App do Motoboy (Carlos):** `http://localhost:3000/loja/bella-italia/driver`

#### Loja 2: Top Burger Artesanal (`top-burger`)
* 📱 **Cardápio do Cliente:** `http://localhost:3000/loja/top-burger`
* 🔔 **Cozinha / Balcão (KDS):** `http://localhost:3000/loja/top-burger/kds`
* 📋 **Gestor de Cardápio:** `http://localhost:3000/loja/top-burger/cardapio`
* 🛵 **App do Motoboy (Lucas):** `http://localhost:3000/loja/top-burger/driver`

---

## 🚀 Como Iniciar o Sistema
1. Dê dois cliques em **`iniciar-servidor.bat`** (ou rode `node server/index.js`).
2. Abra `http://localhost:3000/superadmin` no seu navegador!
