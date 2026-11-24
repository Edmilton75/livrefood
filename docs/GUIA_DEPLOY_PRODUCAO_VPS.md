# 🚀 Guia Oficial de Deploy em Produção (VPS + Docker + Domínio .com.br)
## Plataforma Multi-Tenant Delivery SaaS

Este guia contém o passo a passo completo, prático e detalhado para colocar sua plataforma de Delivery SaaS em produção em uma VPS (Virtual Private Server) com domínio próprio `.com.br` e certificado de segurança **SSL HTTPS automático**.

---

## 🏗️ 1. Arquitetura de Produção

```
[ Internet / Clientes / Lojistas / Motoboys ]
                   │
                   ▼ (Portas 80 / 443 - SSL Automático Let's Encrypt)
      ┌──────────────────────────────────────────────┐
      │  Reverse Proxy (Caddy Server com HTTPS Nativo) │
      │  - Emissão e renovação automática de SSL     │
      │  - Compressão Gzip/Zstandard e HTTP/2 & 3    │
      │  - Suporte contínuo a SSE e WebSockets       │
      └──────────────────────┬───────────────────────┘
                             │ Rede interna Docker (Porta 3000)
                             ▼
      ┌──────────────────────────────────────────────┐
      │      Container Docker (Node.js 22 Alpine)     │
      │  - Motor Multi-Tenant Zero Dependências      │
      │  - Healthcheck ativo a cada 30s (/api/health)│
      └──────────────────────┬───────────────────────┘
                             │
                             ▼ Volumes Docker Persistentes
             [ delivery_saas_data ]   -> /app/data/delivery.db (SQLite em WAL mode)
             [ delivery_saas_backups] -> /app/backups/ (Backups automáticos diários)
             [ delivery_caddy_ssl_data] -> Certificados SSL renovados
```

---

## 🌐 2. Passo 1: Domínio Próprio (.com.br)

### 2.1 Onde Registrar
- Recomendado: **[Registro.br](https://registro.br)** (R$ 40,00/ano).
- Alternativas: Cloudflare Registrar, Hostinger ou GoDaddy.

### 2.2 Configuração de DNS (Zona de DNS)
Após contratar a VPS e obter o **IP Público da sua VPS** (ex: `159.65.123.45`), adicione os registros na zona de DNS:

| Tipo | Nome / Host | Valor / Destino | TTL | Descrição |
| :--- | :--- | :--- | :--- | :--- |
| **A** | `@` (ou vazio) | `159.65.123.45` | 3600 (ou Automático) | Aponta o domínio raiz (`seusistema.com.br`) para sua VPS |
| **A** | `*` (Wildcard) | `159.65.123.45` | 3600 (ou Automático) | Permite subdomínios automáticos para cada loja |
| **CNAME** | `www` | `seusistema.com.br` | 3600 | Redireciona `www.seusistema.com.br` para o domínio raiz |

> [!TIP]
> **Dica Cloudflare (Opcional):** Se usar o Cloudflare para gerenciar seu DNS, você ganha proteção anti-DDoS e CDN gratuita. Ao apontar para o Caddy Server, você pode usar o proxy ativo (nuvem laranja) com modo SSL configurado em **Full (Strict)**.

---

## 🖥️ 3. Passo 2: Escolha e Criação da VPS

A plataforma foi otimizada para consumir pouquíssima memória (menos de 150 MB de RAM), o que permite rodar com máxima velocidade mesmo nos planos mais econômicos do mercado:

### Opções Recomendadas de Provedores:
1. **[Hetzner Cloud](https://www.hetzner.com/cloud)** *(Melhor Custo-Benefício do Mundo)*:
   - Plano: **CX22** (2 vCPU, 4 GB RAM, 40 GB NVMe SSD).
   - Preço: ~€ 3,79 a € 4,50/mês (~**R$ 25 a R$ 30/mês**).
   - Localização: Falkenstein ou Nuremberg (ping excelente para o Brasil).
2. **[DigitalOcean](https://www.digitalocean.com)**:
   - Plano: **Basic Droplet** (1 vCPU, 1 GB ou 2 GB RAM, 25-50 GB SSD).
   - Preço: **$4.00 a $6.00/mês** (~**R$ 24 a R$ 35/mês**).
   - Localização: Nova York (NYC1/NYC3).
3. **[AWS Lightsail](https://aws.amazon.com/lightsail/)**:
   - Plano: **1 vCPU, 1 GB ou 2 GB RAM**.
   - Preço: **$3.50 a $5.00/mês**.
   - Localização: São Paulo (`sa-east-1`) para latência ultra-baixa de 15ms.

### Sistema Operacional da VPS:
Selecione **Ubuntu 24.04 LTS** ou **Ubuntu 22.04 LTS**.

---

## ⚡ 4. Passo 3: Conectar via SSH e Configuração Automática

Abra o terminal do seu computador (PowerShell no Windows, Terminal no Mac/Linux) e conecte-se à sua VPS:

```bash
ssh root@SEU_IP_DA_VPS
```

Uma vez dentro da VPS, baixe e execute o script de automação que preparamos no projeto. Ele instala o Docker, configura firewall e memória swap em menos de 2 minutos:

```bash
# 1. Clonar ou copiar os arquivos da plataforma para a VPS:
git clone https://github.com/SEU_USUARIO/delivery-saas.git /var/www/delivery-saas
cd /var/www/delivery-saas

# 2. Dar permissão de execução aos scripts:
chmod +x scripts/setup-vps.sh scripts/backup-sqlite.sh deploy.sh

# 3. Executar o setup automatizado da VPS:
sudo ./scripts/setup-vps.sh
```

### O que o `setup-vps.sh` faz automaticamente:
- ✅ Atualiza todos os pacotes de segurança do Ubuntu.
- ✅ Ativa o Firewall UFW bloqueando invasões e liberando apenas as portas **22 (SSH)**, **80 (HTTP)** e **443 (HTTPS)**.
- ✅ Cria **2 GB de Memória SWAP** em disco para garantir que a VPS nunca sofra pane por falta de memória (OOM).
- ✅ Instala a versão oficial mais recente do **Docker Engine** e do **Docker Compose**.
- ✅ Configura **rotação de logs** dos containers para impedir que o disco encha com o passar dos meses.
- ✅ Agenda o **backup automático diário às 03:00** da madrugada no Crontab.

---

## ⚙️ 5. Passo 4: Configurar as Variáveis de Ambiente

Crie seu arquivo de ambiente a partir do modelo `.env.example`:

```bash
cp .env.example .env
nano .env
```

Preencha os dados do seu sistema:

```env
# 1. Configurações Gerais
NODE_ENV=production
PORT=3000
DB_PATH=/app/data/delivery.db

# 2. Seu Domínio e E-mail para Emissão do SSL Let's Encrypt
DOMAIN=suaplataforma.com.br
LETSENCRYPT_EMAIL=seu-email@gmail.com

# 3. Acesso do SuperAdmin (/superadmin)
SUPERADMIN_EMAIL=admin@suaplataforma.com.br
SUPERADMIN_PASSWORD=SuaSenhaUltraSegura2026!

# 4. Gateway Asaas (Assinaturas e Pagamentos PIX)
# Em produção, mude para PRODUCTION e insira a chave da conta real:
ASAAS_ENV=PRODUCTION
ASAAS_API_KEY=$aact_prod_SUA_CHAVE_ASAAS_AQUI...
ASAAS_WALLET_ID=
```

Salve o arquivo pressionando `Ctrl + O`, depois `Enter`, e saia com `Ctrl + X`.

---

## 🚀 6. Passo 5: Deploy em 1-Clique

Agora basta rodar o script de deploy automatizado:

```bash
./deploy.sh
```

O script irá:
1. Construir a imagem Docker otimizada em Node 22 Alpine.
2. Iniciar os containers `delivery-saas-app` e `delivery-saas-proxy` em segundo plano (`restart: unless-stopped`).
3. Aguardar a validação do **Healthcheck** (`/api/health`).
4. O Caddy Server irá emitir automaticamente o certificado **SSL HTTPS (Let's Encrypt)** para o seu domínio `.com.br` sem você precisar fazer nada!

Ao finalizar, você verá a confirmação:
```
======================================================
  🎉 DEPLOY CONCLUÍDO COM SUCESSO!
======================================================
🌐 Acesse sua plataforma em:
 👉 Painel SuperAdmin:   https://suaplataforma.com.br/superadmin
 👉 Loja Exemplo:        https://suaplataforma.com.br/loja/bella-italia
 👉 KDS da Cozinha:      https://suaplataforma.com.br/loja/bella-italia/kds
 👉 App do Entregador:   https://suaplataforma.com.br/driver
======================================================
```

---

## 🛡️ 7. Operação, Monitoramento e Manutenção

### 7.1 Como ver os Logs em Tempo Real
```bash
# Ver logs de todos os serviços:
docker compose logs -f

# Ver logs apenas da aplicação Node.js:
docker compose logs -f app

# Ver logs de requisições e SSL do Caddy:
docker compose logs -f caddy
```

### 7.2 Como Fazer um Backup Manual Imediato
```bash
docker compose exec app node scripts/backup.js
```
Os backups ficam salvos na pasta `/var/www/delivery-saas/backups` com retenção automática dos últimos 14 dias.

### 7.3 Como Atualizar o Sistema após Novas Implementações
Quando você fizer alterações no código ou subir novos recursos, atualizar a VPS leva apenas 10 segundos e **não perde nenhum dado cadastrado**:

```bash
cd /var/www/delivery-saas
git pull
./deploy.sh
```

### 7.4 Como Reiniciar os Serviços
```bash
docker compose restart
```

---

## 📋 8. Checklist de Validação Pós-Deploy

- [ ] Acesse `https://suaplataforma.com.br/superadmin` e verifique o cadeado verde **HTTPS** no navegador.
- [ ] Faça login com o usuário e senha definidos no `.env`.
- [ ] Crie uma loja de teste e abra o cardápio digital no celular para validar o PWA.
- [ ] Faça um pedido de teste e verifique a entrada do pedido no KDS em tempo real via SSE.
- [ ] Acesse `https://suaplataforma.com.br/api/health` e confirme a resposta `{"status":"ok","database":"connected"}`.
