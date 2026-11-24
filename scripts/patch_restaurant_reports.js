const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\restaurant-kds\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Inserir botão da aba "Relatórios" no Header de abas do KDS
const hoursTabAnchor = `              <button
                onClick={() => setActiveTab('hours')}
                className={\`relative px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'hours' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'hours' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-clock text-sm text-blue-400"></i>
                  <span>Horários</span>
                </span>
              </button>`;

const newReportsTabButton = `${hoursTabAnchor}

              <button
                onClick={() => setActiveTab('reports')}
                className={\`relative px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'reports' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'reports' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-chart-pie text-sm text-emerald-400"></i>
                  <span>Relatórios</span>
                </span>
              </button>`;

if (!src.includes("setActiveTab('reports')")) {
  src = src.replace(hoursTabAnchor, newReportsTabButton);
}

// 2. Inserir renderização de ReportsView no switch de abas principais
const menuTabRenderAnchor = `              {activeTab === 'menu' && (
                <MenuView
                  key="menu"
                  products={products}
                  tenantSlug={tenantSlug}
                  onRefresh={loadInitialData}
                  showToast={showToast}
                />
              )}`;

const newTabRender = `${menuTabRenderAnchor}

              {activeTab === 'reports' && (
                <ReportsView
                  key="reports"
                  store={store}
                  orders={orders}
                  tenantSlug={tenantSlug}
                  showToast={showToast}
                />
              )}`;

if (!src.includes('<ReportsView')) {
  src = src.replace(menuTabRenderAnchor, newTabRender);
}

// 3. Adicionar o componente ReportsView antes de ReactDOM.createRoot
const componentInsertAnchor = `    // Renderizar a aplicação
    ReactDOM.createRoot(document.getElementById('root')).render(<App />);`;

const reportsViewComponent = `    // =========================================================================
    // COMPONENTE: PAINEL EXECUTIVO & RELATÓRIOS DO DONO DO RESTAURANTE (DRE)
    // =========================================================================
    function ReportsView({ store, orders = [], tenantSlug, showToast }) {
      const [period, setPeriod] = useState('ALL'); // 'TODAY' | '7DAYS' | 'MONTH' | 'ALL'

      // Filtrar pedidos por período
      const filteredOrders = useMemo(() => {
        const now = new Date();
        return (orders || []).filter(o => {
          if (!o.created_at) return true;
          const orderDate = new Date(o.created_at);
          
          if (period === 'TODAY') {
            return orderDate.toDateString() === now.toDateString();
          }
          if (period === '7DAYS') {
            const diffDays = (now - orderDate) / (1000 * 60 * 60 * 24);
            return diffDays <= 7;
          }
          if (period === 'MONTH') {
            return orderDate.getMonth() === now.getMonth() && orderDate.getFullYear() === now.getFullYear();
          }
          return true; // 'ALL'
        });
      }, [orders, period]);

      // Métricas Consolidadas do Lojista
      const stats = useMemo(() => {
        const totalSales = filteredOrders.reduce((acc, o) => acc + (Number(o.total) || 0), 0);
        const totalDeliveryFees = filteredOrders.reduce((acc, o) => acc + (Number(o.delivery_fee) || 0), 0);
        const totalDiscount = filteredOrders.reduce((acc, o) => acc + (Number(o.discount) || 0), 0);
        const orderCount = filteredOrders.length;
        const avgTicket = orderCount > 0 ? (totalSales / orderCount) : 0;
        
        // Economia vs taxa de 20% e 27% do iFood
        const ifoodFee20 = totalSales * 0.20;
        const ifoodFee27 = totalSales * 0.27;

        // Divisão por modalidade
        const deliveryOrders = filteredOrders.filter(o => o.delivery_mode !== 'PICKUP');
        const pickupOrders = filteredOrders.filter(o => o.delivery_mode === 'PICKUP');

        // Divisão por forma de pagamento
        const payments = {};
        filteredOrders.forEach(o => {
          const method = o.payment_method || 'Outro';
          if (!payments[method]) payments[method] = { count: 0, total: 0 };
          payments[method].count += 1;
          payments[method].total += (Number(o.total) || 0);
        });

        // Curva ABC / Top 5 Produtos Mais Vendidos
        const productMap = {};
        filteredOrders.forEach(o => {
          if (Array.isArray(o.items)) {
            o.items.forEach(it => {
              const name = it.name || 'Produto';
              if (!productMap[name]) productMap[name] = { qty: 0, total: 0 };
              productMap[name].qty += (Number(it.qty) || 1);
              productMap[name].total += (Number(it.price) * (Number(it.qty) || 1));
            });
          }
        });

        const topProducts = Object.entries(productMap)
          .map(([name, data]) => ({ name, qty: data.qty, total: data.total }))
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 5);

        return {
          totalSales,
          totalDeliveryFees,
          totalDiscount,
          orderCount,
          avgTicket,
          ifoodFee20,
          ifoodFee27,
          deliveryCount: deliveryOrders.length,
          pickupCount: pickupOrders.length,
          payments,
          topProducts
        };
      }, [filteredOrders]);

      // Exportar Fechamento em CSV
      const handleExportCsv = () => {
        const headers = ['Data/Hora', 'Pedido #', 'Cliente', 'Telefone', 'Modalidade', 'Pagamento', 'Status', 'Taxa Entrega', 'Total (R$)'];
        const rows = filteredOrders.map(o => [
          `"${new Date(o.created_at || Date.now()).toLocaleString('pt-BR')}"`,
          o.order_number || o.id?.slice(-4),
          `"${(o.customer_name || '').replace(/"/g, '""')}"`,
          `"${o.customer_phone || ''}"`,
          o.delivery_mode === 'PICKUP' ? 'Balcão' : 'Delivery',
          `"${o.payment_method || ''}"`,
          o.status,
          (Number(o.delivery_fee) || 0).toFixed(2),
          (Number(o.total) || 0).toFixed(2)
        ]);

        const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\\n');
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', \`fechamento_caixa_\${tenantSlug}_\${period.toLowerCase()}_\${new Date().toISOString().slice(0, 10)}.csv\`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast("📥 Fechamento em CSV exportado com sucesso!", "success");
      };

      return (
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 15 }}
          className="space-y-6 max-w-7xl mx-auto"
        >
          {/* TOPO COM TÍTULO, SELETOR DE PERÍODO E AÇÕES */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-5 rounded-3xl shadow-lg">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center text-lg">
                  <i className="fa-solid fa-chart-pie"></i>
                </div>
                <div>
                  <h2 className="font-black text-lg text-white">Relatórios & DRE da Loja</h2>
                  <p className="text-xs text-slate-400">
                    Faturamento líquido, fechamento de caixa e economia de comissões de {store?.name || 'sua loja'}
                  </p>
                </div>
              </div>
            </div>

            {/* PÍLULAS DE FILTRO DE PERÍODO */}
            <div className="flex items-center bg-slate-950 p-1.5 rounded-2xl border border-slate-800">
              {[
                { id: 'TODAY', label: 'Hoje' },
                { id: '7DAYS', label: '7 Dias' },
                { id: 'MONTH', label: 'Este Mês' },
                { id: 'ALL', label: 'Tudo' }
              ].map(p => (
                <button
                  key={p.id}
                  onClick={() => setPeriod(p.id)}
                  className={\`px-3 py-1.5 rounded-xl text-xs font-bold transition \${
                    period === p.id
                      ? 'bg-red-600 text-white shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }\`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* BOTÕES DE EXPORTAÇÃO */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
                title="Imprimir relatório executivo de fechamento"
              >
                <i className="fa-solid fa-print"></i>
                <span className="hidden sm:inline">Imprimir</span>
              </button>

              <button
                onClick={handleExportCsv}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-md transition flex items-center gap-1.5"
                title="Baixar planilha para Excel / Contabilidade"
              >
                <i className="fa-solid fa-file-csv"></i>
                <span>Baixar CSV</span>
              </button>
            </div>
          </div>

          {/* 4 HERO CARDS EXECUTIVOS DA LOJA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* 1. FATURAMENTO TOTAL EM VENDAS */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Faturamento em Vendas</span>
                <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center text-sm">
                  <i className="fa-solid fa-sack-dollar"></i>
                </span>
              </div>
              <div className="text-2xl font-black text-emerald-400 mt-2">
                R$ {stats.totalSales.toFixed(2).replace('.', ',')}
              </div>
              <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1 font-medium">
                <i className="fa-solid fa-check text-emerald-400 text-[10px]"></i>
                <span>100% recebido direto na sua conta</span>
              </p>
            </div>

            {/* 2. SUA ECONOMIA VS IFOOD */}
            <div className="bg-gradient-to-br from-indigo-950/40 via-purple-950/30 to-slate-900 border border-indigo-500/30 rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold text-indigo-300 uppercase tracking-wider">Sua Economia vs iFood</span>
                <span className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center text-sm font-bold">
                  🛡️
                </span>
              </div>
              <div className="text-2xl font-black text-indigo-300 mt-2">
                R$ {stats.ifoodFee20.toFixed(2).replace('.', ',')}
              </div>
              <p className="text-[11px] text-indigo-200/80 mt-1 font-semibold">
                R$ 0,00 de taxas pagas para aplicativos terceiros!
              </p>
            </div>

            {/* 3. TOTAL DE PEDIDOS & MODALIDADE */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Pedidos Concluídos</span>
                <span className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center text-sm">
                  <i className="fa-solid fa-receipt"></i>
                </span>
              </div>
              <div className="text-2xl font-black text-white mt-2">
                {stats.orderCount} pedidos
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                🛵 {stats.deliveryCount} Entrega • 🥡 {stats.pickupCount} Balcão
              </p>
            </div>

            {/* 4. TICKET MÉDIO */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Ticket Médio por Pedido</span>
                <span className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center text-sm">
                  <i className="fa-solid fa-bullseye"></i>
                </span>
              </div>
              <div className="text-2xl font-black text-blue-400 mt-2">
                R$ {stats.avgTicket.toFixed(2).replace('.', ',')}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Média por compra dos seus clientes
              </p>
            </div>

          </div>

          {/* LINHA DUPLA: TOP PRODUTOS MAIS VENDIDOS & FORMAS DE PAGAMENTO */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* CARD: CURVA ABC / TOP 5 PRODUTOS MAIS VENDIDOS */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-lg">🍕</span>
                  <h3 className="font-black text-sm text-white">Top 5 Produtos Mais Vendidos</h3>
                </div>
                <span className="text-[10px] text-slate-500 font-bold uppercase">Campeões de Vendas</span>
              </div>

              {stats.topProducts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">Nenhum produto vendido no período selecionado.</p>
              ) : (
                <div className="space-y-3">
                  {stats.topProducts.map((p, idx) => (
                    <div key={idx} className="bg-slate-950/60 p-3 rounded-2xl border border-slate-800 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-lg bg-slate-800 text-slate-300 font-black text-xs flex items-center justify-center">
                          {idx + 1}º
                        </span>
                        <div>
                          <strong className="text-xs text-white block">{p.name}</strong>
                          <span className="text-[10px] text-slate-400">{p.qty} unidades vendidas</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-black text-emerald-400">R$ {p.total.toFixed(2).replace('.', ',')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* CARD: DISTRIBUIÇÃO POR FORMA DE PAGAMENTO */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-lg">💳</span>
                  <h3 className="font-black text-sm text-white">Faturamento por Forma de Pagamento</h3>
                </div>
                <span className="text-[10px] text-slate-500 font-bold uppercase">Canais de Recebimento</span>
              </div>

              {Object.keys(stats.payments).length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">Nenhum pagamento registrado no período.</p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(stats.payments).map(([method, data]) => {
                    const pct = stats.totalSales > 0 ? ((data.total / stats.totalSales) * 100).toFixed(1) : 0;
                    return (
                      <div key={method} className="bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800">
                        <div className="flex justify-between items-center text-xs mb-1.5">
                          <div>
                            <strong className="text-white">{method}</strong>
                            <span className="text-[10px] text-slate-500 ml-2">({data.count} pedidos)</span>
                          </div>
                          <div className="text-right">
                            <span className="font-black text-emerald-400">R$ {data.total.toFixed(2).replace('.', ',')}</span>
                            <span className="text-[11px] text-slate-400 ml-2 font-bold">{pct}%</span>
                          </div>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full"
                            style={{ width: \`\${pct}%\` }}
                          ></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>

          {/* TABELA DETALHADA: EXTRATO DE FECHAMENTO DE CAIXA */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-black text-base text-white">📋 Extrato de Fechamento de Caixa do Período</h3>
                <p className="text-xs text-slate-400">Todos os pedidos contabilizados no período de {period}</p>
              </div>
              <span className="px-3 py-1 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold border border-slate-700">
                {filteredOrders.length} pedidos listados
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-3">Data/Hora</th>
                    <th className="py-3 px-3"># Pedido</th>
                    <th className="py-3 px-3">Cliente</th>
                    <th className="py-3 px-3">Modalidade</th>
                    <th className="py-3 px-3">Pagamento</th>
                    <th className="py-3 px-3">Taxa Entrega</th>
                    <th className="py-3 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredOrders.slice(0, 15).map(o => (
                    <tr key={o.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3 text-slate-400 font-medium whitespace-nowrap">
                        {new Date(o.created_at || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        <span className="text-[10px] text-slate-500 ml-1">
                          ({new Date(o.created_at || Date.now()).toLocaleDateString('pt-BR')})
                        </span>
                      </td>
                      <td className="py-3 px-3 font-black text-white">
                        #{o.order_number || o.id?.slice(-4)}
                      </td>
                      <td className="py-3 px-3 text-slate-200 font-semibold truncate max-w-xs">
                        {o.customer_name}
                      </td>
                      <td className="py-3 px-3">
                        <span className={\`px-2 py-0.5 rounded text-[10px] font-bold \${
                          o.delivery_mode === 'PICKUP' ? 'bg-amber-500/20 text-amber-300' : 'bg-blue-500/20 text-blue-300'
                        }\`}>
                          {o.delivery_mode === 'PICKUP' ? '🥡 Balcão' : '🛵 Entrega'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {o.payment_method}
                      </td>
                      <td className="py-3 px-3 text-slate-400 font-mono">
                        R$ {(Number(o.delivery_fee) || 0).toFixed(2).replace('.', ',')}
                      </td>
                      <td className="py-3 px-3 text-right font-black text-sm text-emerald-400 font-mono">
                        R$ {(Number(o.total) || 0).toFixed(2).replace('.', ',')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </motion.div>
      );
    }`;

if (!src.includes('function ReportsView')) {
  src = src.replace(componentInsertAnchor, `${reportsViewComponent}\n\n${componentInsertAnchor}`);
}

fs.writeFileSync(filePath, src, 'utf8');
console.log('restaurant-kds/index.html patched with ReportsView for Restaurant Owners!');
