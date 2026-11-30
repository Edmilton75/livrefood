# LivreFood — Delivery SaaS Multi-Tenant

Plataforma SaaS multi-tenant para restaurantes operarem **cardápio digital próprio, KDS da cozinha, PDV balcão, controle de mesas, app do entregador com PIN e painel SuperAdmin**, sem comissões por pedido.

---

## Stack & Arquitetura

- **Runtime:** Node.js `>=22.5.0` (sem dependências externas em produção; apenas `esbuild` em `devDependencies` para pré-compilar os bundles React em `dist/`).
- **Backend:** [server/index.js](server/index.js) (`node:http`, `node:sqlite` com `DatabaseSync` em modo WAL, `node:crypto` com `scrypt`/`timingSafeEqual`, compressão Brotli/Gzip, Server-Sent Events em `/api/events`, upload de imagens com validação por *magic bytes*).
- **Integrações:** [server/asaas.js](server/asaas.js) (PIX e assinaturas recorrentes via Asaas Sandbox/Produção) e [server/whatsapp.js](server/whatsapp.js) (Evolution API ou modo simulado em dev).
- **Frontends (React 18 + Tailwind + Framer Motion):**
  - `customer-pwa/index.html` — Cardápio Digital PWA + Checkout CEP/PIX/Cupom/OTP + Rastreamento Leaflet
  - `restaurant-kds/index.html` — KDS Kanban, PDV Balcão, Mesas, Motoboys, Caixa, RBAC, Planos e Upload de Logo/Banner
  - `restaurant-admin/cardapio.html` — Gestor rápido de cardápio e pausa de itens
  - `driver-app/index.html` — App do Motoboy com login por PIN, GPS e baixa segura de entregas
  - `superadmin/index.html` — Painel global da plataforma, MRR/GMV, planos e gestão de lojas
  - `public/login.html` e `public/cadastrar.html` — Login e onboarding self-service (trial de 14 dias)

---

## Pré-requisitos & Execução Local

1. **Node.js `>=22.5.0`** instalado.
2. Instale dependências de desenvolvimento e gere os bundles de produção (`dist/`):
   ```bash
   npm ci
   npm run build
   ```
3. Configure as variáveis de ambiente copiando o modelo (opcional em dev; o servidor roda em modo Sandbox/simulado por padrão):
   ```bash
   cp .env.example .env
   ```
4. Inicie o servidor:
   ```bash
   npm start
   ```
   *(Em Windows local também há `iniciar-servidor.bat`.)*

---

## Mapa de Rotas Principais

### Plataforma & Autenticação
| Rota | Descrição |
| :--- | :--- |
| `/superadmin` | Central do dono do SaaS (lojas, planos, upload de fotos, GMV) |
| `/cadastrar` | Cadastro self-service de nova loja (trial de 14 dias) |
| `/login` | Login do restaurante para o painel KDS |
| `/api/health` | Healthcheck do servidor e do SQLite |

### Por Restaurante (`/loja/:slug`)
| Rota | Descrição |
| :--- | :--- |
| `/loja/:slug` | Cardápio Digital PWA do cliente |
| `/loja/:slug/kds` | Painel operacional completo (KDS, PDV, Mesas, Motoboys, Caixa, Perfil) |
| `/loja/:slug/cardapio` | Gestor dedicado de cardápio e estoque rápido |
| `/loja/:slug/driver` | App do entregador (login por PIN + entregas + GPS) |

**Lojas demo criadas automaticamente na primeira execução:**
- `bella-italia` (`/loja/bella-italia`) — Pizzaria Bella Itália
- `top-burger` (`/loja/top-burger`) — Top Burger Artesanal

---

## Documentação Complementar

- **[Manual Técnico de Engenharia & Manutenção (Júnior → Sênior)](docs/MANUAL_TECNICO_ENGENHARIA.md)** — Guia completo de arquitetura, fluxo de desenvolvimento, regras de negócio, troubleshooting e evolução
- [Schema do Banco SQLite](docs/schema_banco_de_dados.md)
- [Integração Asaas (PIX & Assinaturas)](docs/integracao_asaas.md)
- [Arquitetura React UI](docs/arquitetura_react_ui.md)
- [Deploy em Produção (VPS / Docker / Caddy)](docs/GUIA_DEPLOY_PRODUCAO_VPS.md)
- [Túnel Cloudflare Local](docs/GUIA_CLOUDFLARE_TUNNEL_NOTEBOOK.md)
- [Compilação APK do App do Motoboy](docs/compilacao_apk_motoboy.md)
