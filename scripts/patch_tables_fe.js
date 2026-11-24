const fs = require('fs');
const path = require('path');

const targetFile = path.resolve(__dirname, '../restaurant-kds/index.html');
let html = fs.readFileSync(targetFile, 'utf8');

console.log('Original index.html size:', html.length);

// =========================================================================
// 1. CÓDIGO DO COMPONENTE TablesView
// =========================================================================
const tablesViewCode = `
    // =========================================================================
    // COMPONENTE: CONTROLE DE MESAS & COMANDAS (SALÃO / CONSUMO LOCAL)
    // =========================================================================
    function TablesView({ tenantSlug, currentUser, products, showToast, onPrintOrder }) {
      const [tables, setTables] = useState([]);
      const [stats, setStats] = useState({ total_tables: 0, available_tables: 0, occupied_tables: 0, billing_tables: 0, total_revenue_open: 0 });
      const [isLoading, setIsLoading] = useState(true);
      const [activeFilter, setActiveFilter] = useState('ALL'); // 'ALL', 'AVAILABLE', 'OCCUPIED', 'BILLING'

      // Modais
      const [activeTable, setActiveTable] = useState(null);
      const [isOpenModalOpen, setIsOpenModalOpen] = useState(false);
      const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
      const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
      const [isAddTableModalOpen, setIsAddTableModalOpen] = useState(false);

      // Estados de Abertura
      const [openCustomerName, setOpenCustomerName] = useState('');
      const [openPeopleCount, setOpenPeopleCount] = useState(2);
      const [openWaiterName, setOpenWaiterName] = useState(currentUser?.name || 'Garçom');
      const [openNotes, setOpenNotes] = useState('');

      // Estados de Lançamento de Itens (Pedido na Mesa)
      const [orderCart, setOrderCart] = useState([]);
      const [orderSearch, setOrderSearch] = useState('');
      const [orderCategory, setOrderCategory] = useState('ALL');
      const [orderNotes, setOrderNotes] = useState('');
      const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);

      // Estados de Fechamento de Conta
      const [includeServiceFee, setIncludeServiceFee] = useState(true);
      const [billDiscount, setBillDiscount] = useState(0);
      const [closePaymentMethod, setClosePaymentMethod] = useState('CARTAO_CREDITO');
      const [cashChangeFor, setCashChangeFor] = useState('');
      const [isClosingTable, setIsClosingTable] = useState(false);

      // Estados de Nova Mesa
      const [newTableNum, setNewTableNum] = useState('');
      const [newTableName, setNewTableName] = useState('');
      const [newTableCap, setNewTableCap] = useState(4);

      const loadTables = async () => {
        try {
          setIsLoading(true);
          const res = await fetch(\`/api/\${tenantSlug}/tables\`);
          const data = await res.json();
          if (data && data.tables) {
            setTables(data.tables);
            setStats(data.stats || {});
            if (activeTable) {
              const updated = data.tables.find(t => t.id === activeTable.id);
              if (updated) setActiveTable(updated);
            }
          }
        } catch (e) {
          showToast('Erro ao carregar mesas.', 'error');
        } finally {
          setIsLoading(false);
        }
      };

      useEffect(() => {
        loadTables();
        const interval = setInterval(loadTables, 10000);
        return () => clearInterval(interval);
      }, [tenantSlug]);

      // --- AÇÕES ---
      const handleOpenTable = async (e) => {
        e.preventDefault();
        if (!activeTable) return;
        try {
          const res = await fetch(\`/api/\${tenantSlug}/tables/\${activeTable.id}/open\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              customer_name: openCustomerName.trim() || \`Mesa \${activeTable.table_number}\`,
              people_count: parseInt(openPeopleCount, 10) || 2,
              waiter_name: openWaiterName.trim() || currentUser?.name || 'Garçom',
              notes: openNotes.trim()
            })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast(\`✅ Mesa \${activeTable.table_number} aberta com sucesso!\`, 'success');
            setIsOpenModalOpen(false);
            setOpenCustomerName('');
            setOpenNotes('');
            loadTables();
          } else {
            showToast(data.error || 'Erro ao abrir mesa.', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao abrir mesa.', 'error');
        }
      };

      const handleAddItemToOrderCart = (product) => {
        setOrderCart(prev => {
          const existing = prev.find(item => item.id === product.id);
          if (existing) {
            return prev.map(item => item.id === product.id ? { ...item, qty: item.qty + 1 } : item);
          }
          return [...prev, { id: product.id, name: product.name, price: Number(product.price), qty: 1 }];
        });
      };

      const handleRemoveItemFromOrderCart = (productId) => {
        setOrderCart(prev => {
          const existing = prev.find(item => item.id === productId);
          if (existing && existing.qty > 1) {
            return prev.map(item => item.id === productId ? { ...item, qty: item.qty - 1 } : item);
          }
          return prev.filter(item => item.id !== productId);
        });
      };

      const handleSendOrderToKitchen = async () => {
        if (!activeTable || orderCart.length === 0) {
          showToast('Adicione pelo menos um item ao pedido.', 'error');
          return;
        }
        try {
          setIsSubmittingOrder(true);
          const res = await fetch(\`/api/\${tenantSlug}/tables/\${activeTable.id}/order\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              items: orderCart,
              notes: orderNotes.trim()
            })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast(\`🍽️ Pedido da Mesa \${activeTable.table_number} enviado para a Cozinha!\`, 'success');
            setIsOrderModalOpen(false);
            setOrderCart([]);
            setOrderNotes('');
            loadTables();
          } else {
            showToast(data.error || 'Erro ao lançar pedido na mesa.', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao lançar pedido.', 'error');
        } finally {
          setIsSubmittingOrder(false);
        }
      };

      const handleRequestBill = async (table) => {
        try {
          const res = await fetch(\`/api/\${tenantSlug}/tables/\${table.id}/bill\`, {
            method: 'POST'
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast(\`🧾 Mesa \${table.table_number} aguardando conferência e pagamento!\`, 'info');
            loadTables();
          }
        } catch (e) {
          showToast('Erro ao solicitar conta.', 'error');
        }
      };

      const handleCloseTable = async () => {
        if (!activeTable) return;
        try {
          setIsClosingTable(true);
          const rawSubtotal = Number(activeTable.total_amount) || 0;
          const serviceFee = includeServiceFee ? (rawSubtotal * 0.10) : 0;
          const discount = parseFloat(billDiscount) || 0;
          const finalTotal = Math.max(0, rawSubtotal + serviceFee - discount);

          const res = await fetch(\`/api/\${tenantSlug}/tables/\${activeTable.id}/close\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              payment_method: closePaymentMethod,
              service_fee: serviceFee,
              discount: discount,
              final_total: finalTotal
            })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast(\`🎉 Mesa \${activeTable.table_number} recebida e liberada!\`, 'success');
            setIsDetailsModalOpen(false);
            setActiveTable(null);
            setBillDiscount(0);
            setCashChangeFor('');
            loadTables();
          } else {
            showToast(data.error || 'Erro ao fechar mesa.', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao fechar mesa.', 'error');
        } finally {
          setIsClosingTable(false);
        }
      };

      const handleCreateNewTable = async (e) => {
        e.preventDefault();
        const num = parseInt(newTableNum, 10);
        if (!num) {
          showToast('Informe o número da mesa.', 'error');
          return;
        }
        try {
          const res = await fetch(\`/api/\${tenantSlug}/tables\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              table_number: num,
              name: newTableName.trim() || \`Mesa \${num}\`,
              capacity: parseInt(newTableCap, 10) || 4
            })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast('✅ Nova mesa cadastrada no salão!', 'success');
            setIsAddTableModalOpen(false);
            setNewTableNum('');
            setNewTableName('');
            loadTables();
          } else {
            showToast(data.error || 'Erro ao cadastrar mesa.', 'error');
          }
        } catch (e) {
          showToast('Erro ao salvar mesa.', 'error');
        }
      };

      // Filtragem
      const filteredTables = tables.filter(t => {
        if (activeFilter === 'AVAILABLE') return t.status === 'AVAILABLE';
        if (activeFilter === 'OCCUPIED') return t.status === 'OCCUPIED';
        if (activeFilter === 'BILLING') return t.status === 'BILLING';
        return true;
      });

      // Categorias de produtos
      const categories = ['ALL', ...new Set((products || []).map(p => p.category).filter(Boolean))];
      const filteredProducts = (products || []).filter(p => {
        const matchesCat = orderCategory === 'ALL' || p.category === orderCategory;
        const matchesSearch = !orderSearch || (p.name && p.name.toLowerCase().includes(orderSearch.toLowerCase()));
        return matchesCat && matchesSearch;
      });

      const orderCartSubtotal = orderCart.reduce((sum, item) => sum + (item.price * item.qty), 0);

      const activeRawSubtotal = activeTable ? (Number(activeTable.total_amount) || 0) : 0;
      const activeServiceFee = includeServiceFee ? (activeRawSubtotal * 0.10) : 0;
      const activeDiscount = parseFloat(billDiscount) || 0;
      const activeFinalTotal = Math.max(0, activeRawSubtotal + activeServiceFee - activeDiscount);

      return (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6"
        >
          {/* Top Banner & Ações */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-purple-600/20 text-purple-400 border border-purple-500/30 flex items-center justify-center text-2xl shadow-inner">
                <i className="fa-solid fa-utensils"></i>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-black text-white tracking-tight">Mesas & Salão (Dine-In)</h2>
                  <span className="bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase">
                    Comandas em Tempo Real
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Gerenciamento de consumo local, abertura de mesas, lançamento de rodadas para a cozinha e fechamento de contas.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsAddTableModalOpen(true)}
                className="bg-purple-600 hover:bg-purple-500 active:scale-95 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-lg shadow-purple-600/30 transition"
              >
                <i className="fa-solid fa-plus"></i>
                <span>+ Nova Mesa / Comanda</span>
              </button>
              <button
                onClick={loadTables}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold px-3 py-2.5 rounded-xl flex items-center gap-1.5 transition"
                title="Atualizar salão"
              >
                <i className={\`fa-solid fa-arrows-rotate \${isLoading ? 'fa-spin' : ''}\`}></i>
              </button>
            </div>
          </div>

          {/* Cards de Métricas do Salão */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
            
            {/* Livres */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-md">
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-1">
                <span>Mesas Livres</span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-2xl font-black text-emerald-400">
                {stats.available_tables} <span className="text-xs text-slate-500 font-normal">/ {stats.total_tables}</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Prontas para receber clientes</p>
            </div>

            {/* Ocupadas */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-md">
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-1">
                <span>Ocupadas</span>
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse"></span>
              </div>
              <div className="text-2xl font-black text-red-400">
                {stats.occupied_tables}
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Consumindo no salão</p>
            </div>

            {/* Aguardando Conta */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-md">
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-1">
                <span>Fechando Conta</span>
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
              </div>
              <div className="text-2xl font-black text-amber-400">
                {stats.billing_tables}
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Conta solicitada</p>
            </div>

            {/* Faturamento Aberto no Salão */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-md">
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-1">
                <span>Em Aberto</span>
                <i className="fa-solid fa-coins text-emerald-400 text-xs"></i>
              </div>
              <div className="text-2xl font-black text-white">
                R$ {(stats.total_revenue_open || 0).toFixed(2).replace('.', ',')}
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Total acumulado nas mesas</p>
            </div>

            {/* Taxa de Ocupação */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-md col-span-2 md:col-span-1">
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-1">
                <span>Ocupação</span>
                <i className="fa-solid fa-chart-pie text-purple-400 text-xs"></i>
              </div>
              <div className="text-2xl font-black text-purple-400">
                {stats.total_tables > 0 ? Math.round(((stats.occupied_tables + stats.billing_tables) / stats.total_tables) * 100) : 0}%
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Capacidade utilizada</p>
            </div>

          </div>

          {/* Filtros de Mesas */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL', label: 'Todas as Mesas', count: tables.length },
              { id: 'AVAILABLE', label: '🟢 Livres', count: stats.available_tables },
              { id: 'OCCUPIED', label: '🔴 Ocupadas', count: stats.occupied_tables },
              { id: 'BILLING', label: '🟡 Fechando Conta', count: stats.billing_tables }
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setActiveFilter(f.id)}
                className={\`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 \${
                  activeFilter === f.id
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-900/50'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }\`}
              >
                <span>{f.label}</span>
                <span className="text-[10px] bg-slate-950/60 px-1.5 py-0.2 rounded-full font-mono">
                  {f.count}
                </span>
              </button>
            ))}
          </div>

          {/* GRID DE MESAS DO SALÃO */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredTables.map((table) => {
              const isAvailable = table.status === 'AVAILABLE';
              const isOccupied = table.status === 'OCCUPIED';
              const isBilling = table.status === 'BILLING';

              return (
                <div
                  key={table.id}
                  className={\`rounded-3xl border p-5 flex flex-col justify-between transition-all duration-200 relative overflow-hidden shadow-lg \${
                    isAvailable
                      ? 'bg-slate-900/90 border-slate-800 hover:border-emerald-500/40 hover:shadow-emerald-950/20'
                      : isOccupied
                      ? 'bg-slate-900 border-red-500/40 shadow-red-950/30 ring-1 ring-red-500/20'
                      : 'bg-slate-900 border-amber-500/50 shadow-amber-950/30 ring-1 ring-amber-500/30'
                  }\`}
                >
                  {/* Topo do Card da Mesa */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className={\`w-10 h-10 rounded-2xl flex items-center justify-center text-lg font-black shadow-md \${
                          isAvailable
                            ? 'bg-slate-800 text-slate-400'
                            : isOccupied
                            ? 'bg-red-600 text-white shadow-red-900/50'
                            : 'bg-amber-500 text-slate-950 shadow-amber-900/50'
                        }\`}>
                          <i className="fa-solid fa-chair"></i>
                        </div>
                        <div>
                          <h4 className="font-black text-base text-white leading-tight">
                            {table.name || \`Mesa \${table.table_number}\`}
                          </h4>
                          <span className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <i className="fa-solid fa-users text-[10px]"></i>
                            <span>Até {table.capacity} lugares</span>
                          </span>
                        </div>
                      </div>

                      {/* Status Badge */}
                      <span className={\`text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-sm \${
                        isAvailable
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : isOccupied
                          ? 'bg-red-500/20 text-red-300 border border-red-500/40 animate-pulse'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }\`}>
                        <span className={\`w-1.5 h-1.5 rounded-full \${
                          isAvailable ? 'bg-emerald-400' : isOccupied ? 'bg-red-400' : 'bg-amber-400'
                        }\`}></span>
                        <span>{isAvailable ? 'Livre' : isOccupied ? 'Ocupada' : 'Fechando'}</span>
                      </span>
                    </div>

                    {/* Conteúdo Dinâmico por Status */}
                    {isAvailable ? (
                      <div className="py-6 text-center text-slate-500 text-xs">
                        <i className="fa-regular fa-circle-check text-2xl text-emerald-500/40 mb-2 block"></i>
                        <span>Mesa livre e higienizada.</span>
                      </div>
                    ) : (
                      <div className="space-y-3 py-2">
                        {/* Cliente e Atendente */}
                        <div className="bg-slate-950/70 rounded-2xl p-3 border border-slate-800/80">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-white truncate max-w-[150px]">
                              {table.customer_name || 'Cliente'}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono">
                              👥 {table.people_count || 2} p.
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                            <span>Garçom: <strong className="text-slate-400">{table.waiter_name || 'Salão'}</strong></span>
                            {table.opened_at && (
                              <span>⏱️ {new Date(table.opened_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                            )}
                          </div>
                        </div>

                        {/* Valor Acumulado & Rodadas */}
                        <div className="flex items-center justify-between px-1">
                          <span className="text-xs text-slate-400 font-bold">Consumo:</span>
                          <span className="text-lg font-black text-emerald-400">
                            R$ {(table.total_amount || 0).toFixed(2).replace('.', ',')}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 px-1 flex items-center justify-between">
                          <span>{(table.orders || []).length} rodadas lançadas</span>
                          <span className="text-purple-400 font-bold">Cozinha informada ✓</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Botões de Ação na Base do Card */}
                  <div className="pt-4 border-t border-slate-800/80 mt-2">
                    {isAvailable ? (
                      <button
                        onClick={() => {
                          setActiveTable(table);
                          setOpenCustomerName('');
                          setOpenPeopleCount(table.capacity || 2);
                          setOpenWaiterName(currentUser?.name || 'Garçom');
                          setIsOpenModalOpen(true);
                        }}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-950/40 transition"
                      >
                        <i className="fa-solid fa-door-open"></i>
                        <span>Abrir Mesa</span>
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => {
                              setActiveTable(table);
                              setOrderCart([]);
                              setIsOrderModalOpen(true);
                            }}
                            className="py-2 rounded-xl bg-purple-600 hover:bg-purple-500 active:scale-95 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-md shadow-purple-950/40 transition"
                            title="Lançar itens do cardápio nesta mesa"
                          >
                            <i className="fa-solid fa-plus text-[10px]"></i>
                            <span>+ Lançar</span>
                          </button>

                          <button
                            onClick={() => {
                              setActiveTable(table);
                              setIsDetailsModalOpen(true);
                            }}
                            className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                            title="Ver detalhes dos itens e fechar comanda"
                          >
                            <i className="fa-solid fa-receipt text-[10px] text-amber-400"></i>
                            <span>Comanda</span>
                          </button>
                        </div>

                        {isOccupied && (
                          <button
                            onClick={() => handleRequestBill(table)}
                            className="w-full py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                          >
                            <i className="fa-solid fa-bell-concierge text-[10px]"></i>
                            <span>Pedir a Conta</span>
                          </button>
                        )}
                        {isBilling && (
                          <button
                            onClick={() => {
                              setActiveTable(table);
                              setIsDetailsModalOpen(true);
                            }}
                            className="w-full py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg shadow-orange-950/50 transition animate-pulse"
                          >
                            <i className="fa-solid fa-credit-card"></i>
                            <span>Receber e Liberar Mesa</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                </div>
              );
            })}
          </div>

          {/* ========================================================================= */}
          {/* MODAL 1: ABRIR MESA */}
          {/* ========================================================================= */}
          {isOpenModalOpen && activeTable && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 w-full max-w-md shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center text-lg">
                      <i className="fa-solid fa-door-open"></i>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Abrir {activeTable.name || \`Mesa \${activeTable.table_number}\`}</h3>
                      <p className="text-xs text-slate-400">Inicie o atendimento do salão</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsOpenModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <form onSubmit={handleOpenTable} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Nome do Cliente / Comanda
                    </label>
                    <input
                      type="text"
                      autoFocus
                      placeholder="Ex: Família Silva, Dr. Roberto..."
                      value={openCustomerName}
                      onChange={(e) => setOpenCustomerName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                        Qtd. de Pessoas
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={openPeopleCount}
                        onChange={(e) => setOpenPeopleCount(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                        Garçom / Atendente
                      </label>
                      <input
                        type="text"
                        value={openWaiterName}
                        onChange={(e) => setOpenWaiterName(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Observação da Mesa (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Cadeira de bebê, aniversário..."
                      value={openNotes}
                      onChange={(e) => setOpenNotes(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsOpenModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition"
                    >
                      <i className="fa-solid fa-check"></i>
                      <span>Confirmar Abertura</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* MODAL 2: LANÇAR ITENS DO CARDÁPIO NA MESA (RODADA COZINHA) */}
          {/* ========================================================================= */}
          {isOrderModalOpen && activeTable && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-4xl h-[88vh] flex flex-col shadow-2xl overflow-hidden">
                
                {/* Cabeçalho */}
                <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-600/20 text-purple-400 flex items-center justify-center text-lg">
                      <i className="fa-solid fa-utensils"></i>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <span>Lançar Pedido: {activeTable.name || \`Mesa \${activeTable.table_number}\`}</span>
                        <span className="bg-purple-500/20 text-purple-300 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                          {activeTable.customer_name || 'Salão'}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-400">Itens selecionados serão enviados imediatamente para a Cozinha (KDS)</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsOrderModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                {/* Corpo: 2 Colunas */}
                <div className="flex-1 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
                  
                  {/* Catálogo do Cardápio (7 colunas) */}
                  <div className="md:col-span-7 p-4 border-r border-slate-800 flex flex-col overflow-hidden">
                    <div className="space-y-2.5 mb-3 flex-shrink-0">
                      <div className="relative">
                        <i className="fa-solid fa-magnifying-glass absolute left-3 top-3 text-slate-500 text-xs"></i>
                        <input
                          type="text"
                          placeholder="Buscar item no cardápio..."
                          value={orderSearch}
                          onChange={(e) => setOrderSearch(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                        {categories.map(c => (
                          <button
                            key={c}
                            onClick={() => setOrderCategory(c)}
                            className={\`px-2.5 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap transition \${
                              orderCategory === c
                                ? 'bg-purple-600 text-white'
                                : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                            }\`}
                          >
                            {c === 'ALL' ? 'Todos' : c}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                      {filteredProducts.map(p => (
                        <div
                          key={p.id}
                          onClick={() => handleAddItemToOrderCart(p)}
                          className="p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-800/60 border border-slate-800/80 hover:border-purple-500/40 cursor-pointer flex items-center justify-between gap-3 transition"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-white truncate">{p.name}</div>
                            <div className="text-[11px] text-emerald-400 font-extrabold mt-0.5">
                              R$ {Number(p.price).toFixed(2).replace('.', ',')}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="w-7 h-7 rounded-lg bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center text-xs flex-shrink-0 shadow-sm"
                          >
                            <i className="fa-solid fa-plus"></i>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Carrinho da Mesa (5 colunas) */}
                  <div className="md:col-span-5 p-4 flex flex-col justify-between bg-slate-950/40">
                    <div className="flex flex-col overflow-hidden flex-1">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-800 mb-2 flex-shrink-0">
                        <span className="text-xs font-black uppercase text-slate-400">Itens desta Rodada</span>
                        <span className="text-xs font-mono font-bold text-purple-400">{orderCart.length} itens</span>
                      </div>

                      <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                        {orderCart.length === 0 ? (
                          <div className="h-40 flex flex-col items-center justify-center text-slate-500 text-xs text-center">
                            <i className="fa-solid fa-basket-shopping text-2xl mb-2 opacity-40"></i>
                            <span>Clique nos itens ao lado para adicionar a esta rodada</span>
                          </div>
                        ) : (
                          orderCart.map(item => (
                            <div key={item.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="text-xs font-bold text-white truncate">{item.name}</div>
                                <div className="text-[10px] text-slate-400">R$ {item.price.toFixed(2)} cada</div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => handleRemoveItemFromOrderCart(item.id)}
                                  className="w-6 h-6 rounded-md bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center text-[10px]"
                                >
                                  <i className="fa-solid fa-minus"></i>
                                </button>
                                <span className="text-xs font-bold font-mono text-white w-4 text-center">{item.qty}</span>
                                <button
                                  onClick={() => handleAddItemToOrderCart(item)}
                                  className="w-6 h-6 rounded-md bg-purple-600 text-white flex items-center justify-center text-[10px]"
                                >
                                  <i className="fa-solid fa-plus"></i>
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="mt-3 flex-shrink-0">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                          Observação para a Cozinha
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: Mandar pratos primeiro, sem cebola..."
                          value={orderNotes}
                          onChange={(e) => setOrderNotes(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-purple-500"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-800 mt-3 flex-shrink-0">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-bold text-slate-400">Subtotal Rodada:</span>
                        <span className="text-base font-black text-emerald-400">
                          R$ {orderCartSubtotal.toFixed(2).replace('.', ',')}
                        </span>
                      </div>
                      <button
                        onClick={handleSendOrderToKitchen}
                        disabled={orderCart.length === 0 || isSubmittingOrder}
                        className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 active:scale-95 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-600/40 transition disabled:opacity-40"
                      >
                        {isSubmittingOrder ? (
                          <i className="fa-solid fa-circle-notch fa-spin"></i>
                        ) : (
                          <i className="fa-solid fa-fire-burner"></i>
                        )}
                        <span>Enviar Rodada para Cozinha (KDS)</span>
                      </button>
                    </div>

                  </div>

                </div>

              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* MODAL 3: EXTRATO COMPLETO DA MESA & FECHAMENTO DE CONTA */}
          {/* ========================================================================= */}
          {isDetailsModalOpen && activeTable && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
                
                <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center text-xl">
                      <i className="fa-solid fa-receipt"></i>
                    </div>
                    <div>
                      <h3 className="text-lg font-black text-white flex items-center gap-2">
                        <span>Extrato: {activeTable.name || \`Mesa \${activeTable.table_number}\`}</span>
                        <span className="bg-slate-800 text-slate-300 text-xs font-bold px-2 py-0.5 rounded-full">
                          {activeTable.customer_name || 'Salão'}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-400">
                        Atendente: <strong className="text-white">{activeTable.waiter_name || 'Garçom'}</strong> • {activeTable.people_count || 2} pessoas
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsDetailsModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider text-slate-400">
                    <span>Rodadas e Itens Lançados</span>
                    <span className="text-purple-400">{(activeTable.orders || []).length} rodadas</span>
                  </div>

                  {(activeTable.orders || []).length === 0 ? (
                    <div className="p-6 bg-slate-950 rounded-2xl text-center text-slate-500 text-xs">
                      Nenhum item lançado nesta mesa ainda.
                    </div>
                  ) : (
                    (activeTable.orders || []).map((ord, idx) => (
                      <div key={ord.id} className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-2">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-800/80 text-xs">
                          <span className="font-black text-slate-300 flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded-md bg-purple-600/30 text-purple-300 text-[10px] flex items-center justify-center font-bold">
                              #{idx + 1}
                            </span>
                            <span>Pedido #{ord.order_number}</span>
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(ord.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {(ord.items || []).map((it, itIdx) => (
                            <div key={itIdx} className="flex items-center justify-between text-xs">
                              <span className="text-slate-300 font-medium">
                                <strong className="text-white font-mono">{it.qty}x</strong> {it.name}
                                {it.notes && <span className="text-amber-400 text-[10px] ml-1">({it.notes})</span>}
                              </span>
                              <span className="text-slate-400 font-mono">
                                R$ {((Number(it.price) || 0) * (Number(it.qty) || 1)).toFixed(2).replace('.', ',')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}

                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span>Subtotal Consumido:</span>
                      <span className="font-mono font-bold text-white">
                        R$ {activeRawSubtotal.toFixed(2).replace('.', ',')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800/80">
                      <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                        <input
                          type="checkbox"
                          checked={includeServiceFee}
                          onChange={(e) => setIncludeServiceFee(e.target.checked)}
                          className="w-4 h-4 rounded text-purple-600 focus:ring-0 bg-slate-900 border-slate-700"
                        />
                        <span className="font-medium">Taxa de Serviço 10% (Gorjeta opcional)</span>
                      </label>
                      <span className="font-mono font-bold text-purple-400">
                        + R$ {activeServiceFee.toFixed(2).replace('.', ',')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800/80">
                      <span className="text-slate-300">Desconto Especial (R$):</span>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        placeholder="0,00"
                        value={billDiscount || ''}
                        onChange={(e) => setBillDiscount(e.target.value)}
                        className="w-24 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-right text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-sm font-black">
                      <span className="text-white uppercase tracking-wider">Total a Pagar:</span>
                      <span className="text-xl text-emerald-400 font-mono">
                        R$ {activeFinalTotal.toFixed(2).replace('.', ',')}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                      Forma de Pagamento
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { id: 'CARTAO_CREDITO', label: 'Crédito', icon: 'fa-credit-card' },
                        { id: 'CARTAO_DEBITO', label: 'Débito', icon: 'fa-credit-card' },
                        { id: 'PIX', label: 'PIX', icon: 'fa-qrcode' },
                        { id: 'DINHEIRO', label: 'Dinheiro', icon: 'fa-money-bill-wave' }
                      ].map(method => (
                        <button
                          key={method.id}
                          type="button"
                          onClick={() => setClosePaymentMethod(method.id)}
                          className={\`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1.5 transition \${
                            closePaymentMethod === method.id
                              ? 'bg-purple-600/20 border-purple-500 text-white shadow-sm'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                          }\`}
                        >
                          <i className={\`fa-solid \${method.icon}\`}></i>
                          <span>{method.label}</span>
                        </button>
                      ))}
                    </div>

                    {closePaymentMethod === 'DINHEIRO' && (
                      <div className="pt-2">
                        <label className="block text-[11px] text-slate-400 mb-1">Troco para quanto?</label>
                        <input
                          type="number"
                          placeholder="Ex: 100"
                          value={cashChangeFor}
                          onChange={(e) => setCashChangeFor(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono"
                        />
                      </div>
                    )}
                  </div>

                </div>

                <div className="p-5 border-t border-slate-800 bg-slate-900 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <button
                    onClick={() => {
                      showToast('🖨️ Imprimindo prévia de conferência da comanda (80mm)...', 'info');
                      if (onPrintOrder && activeTable.orders?.[0]) {
                        onPrintOrder(activeTable.orders[0]);
                      }
                    }}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold flex items-center justify-center gap-2 transition"
                  >
                    <i className="fa-solid fa-print"></i>
                    <span>Imprimir Pré-Conta</span>
                  </button>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={() => setIsDetailsModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                    >
                      Voltar
                    </button>
                    <button
                      onClick={handleCloseTable}
                      disabled={isClosingTable}
                      className="flex-1 sm:flex-initial px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/60 transition disabled:opacity-50"
                    >
                      {isClosingTable ? (
                        <i className="fa-solid fa-circle-notch fa-spin"></i>
                      ) : (
                        <i className="fa-solid fa-check"></i>
                      )}
                      <span>Receber & Liberar Mesa</span>
                    </button>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* MODAL 4: CADASTRAR NOVA MESA / COMANDA */}
          {/* ========================================================================= */}
          {isAddTableModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 w-full max-w-md shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-600/20 text-purple-400 flex items-center justify-center text-lg">
                      <i className="fa-solid fa-plus"></i>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Nova Mesa ou Comanda</h3>
                      <p className="text-xs text-slate-400">Adicione um novo ponto de consumo ao salão</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsAddTableModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <form onSubmit={handleCreateNewTable} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Número da Mesa / Comanda
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      placeholder="Ex: 11"
                      value={newTableNum}
                      onChange={(e) => setNewTableNum(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Nome de Exibição (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Mesa 11 (Varanda Superior), Comanda VIP..."
                      value={newTableName}
                      onChange={(e) => setNewTableName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Capacidade de Lugares
                    </label>
                    <select
                      value={newTableCap}
                      onChange={(e) => setNewTableCap(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                    >
                      <option value={2}>2 Lugares (Bistrô / Casal)</option>
                      <option value={4}>4 Lugares (Padrão)</option>
                      <option value={6}>6 Lugares (Família)</option>
                      <option value={8}>8 Lugares (Grupo)</option>
                      <option value={12}>12+ Lugares (Espaço VIP / Evento)</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsAddTableModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-purple-600/30 transition"
                    >
                      <i className="fa-solid fa-check"></i>
                      <span>Cadastrar Mesa</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

        </motion.div>
      );
    }
`;

// Injetar TablesView antes de ReactDOM.createRoot
const renderAnchor = 'ReactDOM.createRoot(document.getElementById(\'root\')).render(<App />);';
if (!html.includes(renderAnchor)) {
  console.error('Cannot find renderAnchor!');
  process.exit(1);
}

html = html.replace(renderAnchor, tablesViewCode + '\n\n    ' + renderAnchor);
console.log('1. Injected TablesView component.');

// =========================================================================
// 2. ADICIONAR ESTADOS E FUNÇÃO DE MESAS NO App
// =========================================================================
const posModalStateTarget = `const [storeUsers, setStoreUsers] = useState([]);`;
const tableAppState = `const [storeUsers, setStoreUsers] = useState([]);
      const [diningTables, setDiningTables] = useState([]);
      const [tableStats, setTableStats] = useState(null);

      const loadDiningTables = async () => {
        try {
          const res = await fetch(\`/api/\${tenantSlug}/tables\`);
          const data = await res.json();
          if (data && data.tables) {
            setDiningTables(data.tables);
            setTableStats(data.stats);
          }
        } catch (e) {
          console.error('Erro ao carregar mesas:', e);
        }
      };`;

if (!html.includes(posModalStateTarget)) {
  console.error('Cannot find posModalStateTarget!');
  process.exit(1);
}
html = html.replace(posModalStateTarget, tableAppState);
console.log('2. Injected diningTables state and loadDiningTables into App.');

// Injetar loadDiningTables em loadInitialData
const initialDataAnchor = `loadStoreUsers();`;
html = html.replace(initialDataAnchor, `loadStoreUsers();\n          loadDiningTables();`);
console.log('3. Injected loadDiningTables into loadInitialData.');

// =========================================================================
// 3. ADICIONAR ABA "MESAS & SALÃO" NO CABEÇALHO OPERACIONAL
// =========================================================================
const mapTabAnchor = `{/* 2. Mapa de Despacho */}`;
if (!html.includes(mapTabAnchor)) {
  console.error('Cannot find mapTabAnchor!');
  process.exit(1);
}

const tableTabButtonCode = `{/* 1.5 Mesas & Salão (Dine-In) */}
              <button
                onClick={() => { setActiveTab('tables'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'tables' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'tables' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-utensils text-sm text-purple-400"></i>
                  <span>Mesas & Salão</span>
                  {(diningTables || []).filter(t => t.status !== 'AVAILABLE').length > 0 && (
                    <span className="bg-purple-500 text-white px-1.5 py-0.2 rounded-full text-[10px] font-extrabold animate-pulse">
                      {(diningTables || []).filter(t => t.status !== 'AVAILABLE').length}
                    </span>
                  )}
                </span>
              </button>

              `;

html = html.replace(mapTabAnchor, tableTabButtonCode + mapTabAnchor);
console.log('4. Injected Mesas & Salão tab button into header.');

// =========================================================================
// 4. MONTAR TablesView DENTRO DO AnimatePresence
// =========================================================================
const teamPresenceAnchor = `{activeTab === 'team' && (
                <TeamView
                  key="team"
                  tenantSlug={tenantSlug}
                  currentUser={currentUser}
                  showToast={showToast}
                  onUserUpdated={loadStoreUsers}
                />
              )}`;

const tablesPresenceCode = `

              {activeTab === 'tables' && (
                <TablesView
                  key="tables"
                  tenantSlug={tenantSlug}
                  currentUser={currentUser}
                  products={products}
                  showToast={showToast}
                  onPrintOrder={(order) => setPrintOrder(order)}
                />
              )}`;

if (!html.includes(teamPresenceAnchor)) {
  console.error('Cannot find teamPresenceAnchor!');
  process.exit(1);
}
html = html.replace(teamPresenceAnchor, teamPresenceAnchor + tablesPresenceCode);
console.log('5. Mounted TablesView in AnimatePresence.');

// =========================================================================
// 5. DESTACAR PEDIDOS DE SALÃO NO OrderCard
// =========================================================================
const orderCardCustomerAnchor = `<div className="font-bold text-xs text-slate-200 truncate">{order.customer_name}</div>`;
const orderCardCustomerReplacement = `<div className="font-bold text-xs text-slate-200 truncate flex items-center justify-between">
                <span className="truncate">{order.customer_name}</span>
                {order.order_type === 'DINE_IN' && (
                  <span className="bg-purple-500/20 text-purple-300 border border-purple-500/40 text-[9px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 flex-shrink-0">
                    <i className="fa-solid fa-chair text-[8px]"></i>
                    <span>SALÃO</span>
                  </span>
                )}
              </div>`;

if (html.includes(orderCardCustomerAnchor)) {
  html = html.replace(orderCardCustomerAnchor, orderCardCustomerReplacement);
  console.log('6. Enhanced OrderCard with DINE_IN badge.');
} else {
  console.log('Could not find orderCardCustomerAnchor, skipping OrderCard tweak.');
}

fs.writeFileSync(targetFile, html, 'utf8');
console.log('🎉 index.html successfully patched with Mesas & Salão!');
