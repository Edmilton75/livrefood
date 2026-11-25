# 🛡️ Guia Oficial: Cloudflare Tunnels no seu Notebook
## Transforme seu Notebook (Core i7 + 16GB RAM) em um Servidor de Produção Gratuito

O **Cloudflare Tunnels** permite que você exponha a sua aplicação rodando no seu notebook diretamente para a internet, com **domínio próprio `.com.br`**, **certificado SSL HTTPS gratuito**, **proteção Anti-DDoS** e **sem precisar abrir portas no seu roteador (bypassa CGNAT)**.

---

## ⚡ 1. Teste Rápido Imediato (Quick Tunnel)

Se você quiser testar agora pelo seu celular na rede 4G/5G sem nem ter comprado o domínio ainda:

1. Na primeira vez, rode `npm ci` e `npm run build` para gerar os arquivos otimizados em `dist/`.
2. Certifique-se de que o servidor está rodando (`npm start` ou dê dois cliques em `iniciar-servidor.bat`).
3. Dê dois cliques em **`iniciar-cloudflare-tunnel.bat`**.
4. A Cloudflare irá gerar uma URL pública temporária com SSL automático, parecida com:
   ```
   https://sua-url-aleatoria.trycloudflare.com
   ```
5. Abra esse link no navegador de qualquer celular do mundo e você verá sua plataforma funcionando perfeitamente!

---

## 🌐 2. Como Configurar com seu Domínio Próprio (.com.br) Definitivo

Quando você tiver seu domínio (ex: `livrefood.com.br`) configurado na Cloudflare, siga estes passos simples:

### Passo 1: Preparar o `.env` de Produção
1. Copie `.env.example` para `.env`:
   ```cmd
   copy .env.example .env
   ```
2. Preencha no `.env`:
   - `NODE_ENV=production`
   - `TZ=America/Sao_Paulo`
   - `DB_PATH=./server/delivery.db` e `UPLOADS_DIR=./server/uploads`
   - `SUPERADMIN_EMAIL` e `SUPERADMIN_PASSWORD` (senha forte)
   - `ASAAS_ENV=production`, `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`
   - `WHATSAPP_API_URL`, `WHATSAPP_API_KEY`, `WHATSAPP_INSTANCE`
   - `ALLOWED_ORIGINS=https://livrefood.com.br,https://www.livrefood.com.br`
   - `ALLOW_TEST_OTP=false`

*(O servidor carrega o arquivo `.env` automaticamente na inicialização e reconhece o IP real do cliente pelo cabeçalho `cf-connecting-ip` da Cloudflare.)*

### Passo 2: Criar o Túnel no Painel da Cloudflare
1. Acesse o [Painel da Cloudflare](https://dash.cloudflare.com) com sua conta.
2. No menu lateral esquerdo, clique em **Zero Trust** (é 100% gratuito).
3. Vá em **Networks** > **Tunnels**.
4. Clique em **Create a Tunnel** (ou "Add a tunnel").
5. Escolha a opção **Cloudflared** e clique em **Next**.
6. Dê um nome para o túnel (ex: `livrefood-notebook`) e clique em **Save tunnel**.

### Passo 3: Conectar no seu Notebook (Serviço ou `.env`)
Você tem duas formas de rodar o túnel definitivo:
- **Opção A (Serviço automático do Windows — recomendado para 24/7):** execute o comando exibido na Cloudflare no PowerShell como Administrador:
  ```cmd
  tools\cloudflared.exe service install SEU_TOKEN_AQUI
  ```
- **Opção B (Manual com 1 clique):** cole o token em `CLOUDFLARE_TUNNEL_TOKEN=SEU_TOKEN_AQUI` no `.env` e dê dois cliques em **`iniciar-cloudflare-tunnel.bat`**.

### Passo 4: Apontar o Domínio para a Aplicação
Na aba **Public Hostnames** do túnel na Cloudflare, configure:
- **Subdomain:** Vazio (ou `app` se preferir `app.livrefood.com.br`).
- **Domain:** Selecione seu domínio registrado (ex: `livrefood.com.br`).
- **Path:** Deixe vazio.
- **Type:** `HTTP`
- **URL:** `http://127.0.0.1:3000` (ou `localhost:3000`).

Clique em **Save Hostname**.

**Pronto!** Em menos de 10 segundos, qualquer pessoa que acessar `https://livrefood.com.br` estará acessando seu notebook, com SSL verde, HTTP/2, SSE em tempo real e proteção de ponta da Cloudflare.

---

## 💻 3. Configurações de Energia Recomendadas para o Notebook

Para que o notebook funcione 24 horas por dia como servidor sem interrupções:

1. **Ação ao fechar a tampa:**
   - Pressione as teclas `Windows + R`, digite `control powercfg.cpl` e aperte Enter.
   - No menu lateral esquerdo, clique em **"Escolher a função do fechamento da tampa"**.
   - Em **"Quando eu fechar a tampa"**:
     - *Conectado à tomada:* Selecione **"Nada a fazer"**.
   - Assim você pode deixar o notebook fechado, ocupando pouco espaço.

2. **Desativar Suspensão Automática:**
   - No mesmo painel de energia, em **"Suspender atividade do computador"**:
     - *Conectado à tomada:* Selecione **"Nunca"**.

3. **Início Automático do Servidor com o Windows:**
   - Para que o `node server/index.js` inicie sozinho quando o computador ligar:
     - Pressione `Windows + R`, digite `shell:startup` e aperte Enter.
     - Crie um atalho do arquivo `iniciar-servidor.bat` dentro dessa pasta de inicialização.

---

## 📊 4. Vantagens Desta Configuração

| Recurso | VPS Barata ($5/mês) | Seu Notebook com Cloudflare Tunnel |
| :--- | :---: | :---: |
| **Custo Mensal** | R$ 30 a R$ 40/mês | **R$ 0,00 (Totalmente Grátis)** |
| **Memória RAM** | 1 GB de RAM | **16 GB de RAM (16x mais potente!)** |
| **Processador** | 1 vCPU compartilhada | **Core i7 (4 núcleos / 8 threads)** |
| **Nobreak / Bateria** | Não tem | **A bateria do notebook protege contra quedas de luz** |
| **Armazenamento** | 20 a 25 GB | **SSD local de 240 a 500 GB** |
| **Segurança** | IP público exposto | **IP de casa 100% oculto atrás da Cloudflare** |
