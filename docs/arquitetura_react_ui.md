# Arquitetura e Modernização Visual: React 18 + Framer Motion + Shadcn UI

Todas as 5 interfaces da plataforma Delivery SaaS foram modernizadas com **React 18**, animações físicas fluidas com **Framer Motion**, componentes com design system **Shadcn UI** e **Tailwind CSS**, com foco absoluto em **simplicidade e usabilidade para operadores com pouco conhecimento de informática** (cozinheiros, atendentes e motoboys).

---

## 🎨 O Que Foi Implementado em Cada Interface

### 1. Cardápio do Cliente (PWA) — `/loja/:slug`
* **Tecnologia:** React 18 + Framer Motion + Canvas Confetti.
* **Experiência iFood:** Gaveta deslizante (*Spring Drawer*) que sobe do rodapé ao clicar em qualquer item, com seleção de bordas, ponto e adicionais.
* **Barra Inferior Flutuante:** Sacola interativa com contagem animada e valor total calculado em tempo real.
* **Banner de Pedido Ativo & PIN:** Persistência no `localStorage`, garantindo que o cliente não perca o código PIN de 4 dígitos mesmo se fechar o navegador ou reiniciar o celular.
* **Finalização com Confetes:** Ao clicar em concluir o pedido, a tela dispara confetes e exibe o comprovante e código PIN com destaque.

### 2. Balcão / Cozinha & Despacho (KDS) — `/loja/:slug/kds`
* **Abas com Pílula Animada (Shadcn Tabs):**
  1. **Colunas (KDS):** Kanban com 5 etapas claras: *1. Novos Pedidos* ➔ *2. Em Preparo* ➔ *3. Pronto / Despacho* ➔ *4. A Caminho* ➔ *5. Entregues*.
  2. **Mapa de Despacho:** Mapa interativo **Leaflet.js** exibindo o alfinete da loja 🏪, alfinetes dos pedidos prontos 📍 e as motos em rota 🛵, permitindo agrupar 2 ou 3 pedidos próximos e despachar na mesma moto com 1 clique.
  3. **Nossos Motoboys:** Painel da frota própria para cadastrar, editar taxas e abrir WhatsApp direto do motoboy.
  4. **Acerto da Noite:** Fechamento financeiro automático calculando exatamente quanto pagar para cada motoboy no fim do expediente.
* **Campainha Alta Contínua:** Web Audio sintetizado com frequência de 587Hz e 880Hz, tocando a cada 5 segundos enquanto houver pedido novo pendente de aceite.
* **Impressão em Bobina Térmica 80mm:** Botão de impressão com formatação ESC/POS direta em cada card de pedido.

### 3. Gestor de Cardápio da Loja — `/loja/:slug/cardapio`
* **Gaveta Lateral Deslizante (*Slide-Over Drawer*):** Cadastro e edição de produtos sem recarregar nem poluir a tela.
* **Botão de 1-Clique "Pausar Hoje (Esgotado)":** O garçom ou cozinheiro clica em pausar e o produto some imediatamente do app do cliente via SSE em tempo real.
* **Filtros por Categoria com Transição Fluida:** Pílulas de categorias animadas com busca instantânea por nome ou ingrediente.

### 4. App do Entregador (Motoboy) — `/loja/:slug/driver`
* **Roteiro de Entregas Múltiplas:** Exibição clara de cada parada (*Parada 1, Parada 2...*).
* **Atalhos de GPS:** Botões de 1 clique para abrir o endereço direto no **Google Maps** ou no **Waze**.
* **Teclado Numérico Tátil para Validação do PIN:** Display de 4 dígitos com teclado virtual grande para digitação fácil no celular, garantindo segurança contra fraudes.
* **Sincronização de GPS em Tempo Real:** Atualiza a localização da moto no mapa da loja a cada movimento.

### 5. Central do Dono do SaaS (SuperAdmin) — `/superadmin`
* **Dashboard de Métricas Financeiras:** Faturamento Recorrente Mensal (MRR), Lojas Ativas, Total de Lojas e Pedidos Processados.
* **Gestão de Lojas:** Onboarding de novos restaurantes com modal e botão de 1 clique para suspender ou reativar lojas em atraso.

---

## 🚀 Como Testar Localmente

1. Execute o arquivo **`iniciar-servidor.bat`** (ou rode `node server/index.js` no terminal).
2. Acesse no navegador:
   * **SuperAdmin (SaaS):** [http://localhost:3000/superadmin](http://localhost:3000/superadmin)
   * **Balcão / KDS Loja 1:** [http://localhost:3000/loja/bella-italia/kds](http://localhost:3000/loja/bella-italia/kds)
   * **Cardápio do Cliente Loja 1:** [http://localhost:3000/loja/bella-italia](http://localhost:3000/loja/bella-italia)
   * **Gestor de Cardápio Loja 1:** [http://localhost:3000/loja/bella-italia/cardapio](http://localhost:3000/loja/bella-italia/cardapio)
   * **App do Motoboy Loja 1:** [http://localhost:3000/loja/bella-italia/driver](http://localhost:3000/loja/bella-italia/driver)
3. Para testar o fluxo completo em piloto automático, execute **`simular-pedidos.bat`**.
