const fs = require('fs');
const path = require('path');

const kdsPath = path.join(__dirname, '..', 'restaurant-kds', 'index.html');
let content = fs.readFileSync(kdsPath, 'utf8');

// 1. Add states and helpers inside App()
const targetState = "const [previewOrder, setPreviewOrder] = useState(null);";
const newStateCode = `const [previewOrder, setPreviewOrder] = useState(null);
      const [isManagementOpen, setIsManagementOpen] = useState(false);
      const [isFullscreen, setIsFullscreen] = useState(false);

      const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
        } else {
          document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
        }
      };

      useEffect(() => {
        const handler = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', handler);
        return () => document.removeEventListener('fullscreenchange', handler);
      }, []);

      const managementItems = [
        { id: 'reports', label: 'Relatórios & DRE', icon: 'fa-chart-line', color: 'text-emerald-400', desc: 'Faturamento, economia iFood e caixa' },
        { id: 'menu', label: 'Gestor de Cardápio', icon: 'fa-utensils', color: 'text-orange-400', count: (products || []).length, desc: 'Pausar itens, editar preços e fotos' },
        { id: 'zones', label: 'Taxas & Bairros', icon: 'fa-map-pin', color: 'text-amber-400', count: (zones || []).length, desc: 'Bairros atendidos e taxa motoboy' },
        { id: 'coupons', label: 'Cupons de Desconto', icon: 'fa-ticket', color: 'text-emerald-400', count: (coupons || []).length, desc: 'Criar códigos promocionais' },
        { id: 'hours', label: 'Horários de Atendimento', icon: 'fa-clock', color: 'text-blue-400', desc: 'Abertura, fechamento e dias' },
        { id: 'whatsapp', label: 'Histórico WhatsApp', icon: 'fa-whatsapp', color: 'text-emerald-500', isBrand: true, count: (whatsappLogs || []).length, desc: 'Disparos de mensagens automáticas' }
      ];

      const isManagementActive = managementItems.some(item => item.id === activeTab);
      const activeManagementItem = managementItems.find(item => item.id === activeTab);`;

if (!content.includes("const [isManagementOpen, setIsManagementOpen]")) {
  content = content.replace(targetState, newStateCode);
  console.log('Added isManagementOpen, isFullscreen, and managementItems to App()');
}

// 2. Replace the entire <header>...</header>
const headerStartIndex = content.indexOf('{/* HEADER PRINCIPAL ESTILO SHADCN / DASHBOARD ESCURO */}');
const headerEndMarker = '</header>';
const headerEndIndex = content.indexOf(headerEndMarker, headerStartIndex) + headerEndMarker.length;

if (headerStartIndex !== -1 && headerEndIndex !== -1) {
  const newHeaderJSX = `{/* HEADER PRINCIPAL REORGANIZADO & ERGONÔMICO (MODO OPERACIONAL + GESTÃO) */}
          <header className="bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-5 py-2.5 flex items-center justify-between sticky top-0 z-30 shadow-xl">
            
            {/* LADO ESQUERDO: Identidade da Loja + Status Operacional 1-Clique */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-600 via-orange-600 to-amber-500 flex items-center justify-center font-black text-xl text-white shadow-md shadow-red-950/50 flex-shrink-0">
                {store?.name ? store.name.slice(0, 1) : '🍕'}
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <h1 className="font-extrabold text-sm tracking-tight text-white leading-none truncate max-w-[180px] xl:max-w-xs">
                    {store?.name || 'Carregando Loja...'}
                  </h1>
                  
                  {/* Status Aberta/Fechada em 1 clique */}
                  <button
                    onClick={async () => {
                      await fetch(\`/api/\${tenantSlug}/toggle-open\`, { method: 'PATCH' });
                      setIsStoreOpen(!isStoreOpen);
                      showToast(isStoreOpen ? 'Loja FECHADA' : 'Loja ABERTA', isStoreOpen ? 'error' : 'success');
                    }}
                    className={\`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition flex items-center gap-1.5 shadow-sm \${
                      isStoreOpen 
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25' 
                        : 'bg-red-500/15 text-red-300 border-red-500/40 hover:bg-red-500/25'
                    }\`}
                    title="Clique para alternar entre Aberta e Fechada"
                  >
                    <span className={\`w-2 h-2 rounded-full \${isStoreOpen ? 'bg-emerald-400 animate-pulse' : 'bg-red-500'}\`}></span>
                    <span>{isStoreOpen ? 'Aberta' : 'Fechada'}</span>
                  </button>
                </div>
                <span className="text-[11px] text-slate-400 mt-1 font-medium flex items-center gap-1.5">
                  <span className="text-slate-500 font-mono text-[10px]">/{tenantSlug}</span>
                  <span>•</span>
                  <span>KDS & Expedição</span>
                </span>
              </div>
            </div>

            {/* CENTRO: NAVEGAÇÃO OPERACIONAL ENXUTA + MENU GESTÃO */}
            <div className="flex items-center gap-1.5 bg-slate-950/90 p-1 rounded-2xl border border-slate-800/90 shadow-inner relative">
              
              {/* 1. KDS Cozinha */}
              <button
                onClick={() => { setActiveTab('kanban'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'kanban' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'kanban' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-table-columns text-sm"></i>
                  <span>KDS Cozinha</span>
                  {newOrdersCount > 0 && (
                    <span className="bg-white text-red-600 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold animate-pulse">
                      {newOrdersCount}
                    </span>
                  )}
                </span>
              </button>

              {/* 2. Mapa de Despacho */}
              <button
                onClick={() => { setActiveTab('map'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'map' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'map' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-map-location-dot text-sm text-blue-400"></i>
                  <span>Mapa & Rotas</span>
                </span>
              </button>

              {/* 3. Nossos Motoboys */}
              <button
                onClick={() => { setActiveTab('drivers'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'drivers' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'drivers' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-motorcycle text-sm text-orange-400"></i>
                  <span>Motoboys</span>
                  <span className="bg-slate-800 text-slate-300 px-1.5 py-0.2 rounded-full text-[10px]">
                    {(drivers || []).length}
                  </span>
                </span>
              </button>

              {/* 4. Acerto da Noite */}
              <button
                onClick={() => { setActiveTab('settlement'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'settlement' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'settlement' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-receipt text-sm text-emerald-400"></i>
                  <span>Acerto</span>
                </span>
              </button>

              {/* DIVISOR SUTIL */}
              <div className="w-[1px] h-5 bg-slate-800 mx-1"></div>

              {/* 5. MENU DROPDOWN DE GESTÃO DA LOJA */}
              <div className="relative">
                <button
                  onClick={() => setIsManagementOpen(!isManagementOpen)}
                  className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                    isManagementActive 
                      ? 'bg-red-600/20 text-red-300 border border-red-500/30' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }\`}
                >
                  <i className={\`fa-solid \${isManagementActive ? activeManagementItem?.icon : 'fa-gear'} text-sm \${isManagementActive ? activeManagementItem?.color : 'text-slate-400'}\`}></i>
                  <span>{isManagementActive ? activeManagementItem?.label : 'Gestão'}</span>
                  <i className={\`fa-solid fa-chevron-down text-[10px] transition-transform \${isManagementOpen ? 'rotate-180' : ''}\`}></i>
                </button>

                {/* PAINEL DROPDOWN SUSPENSO */}
                <AnimatePresence>
                  {isManagementOpen && (
                    <>
                      {/* Backdrop transparente para fechar ao clicar fora */}
                      <div className="fixed inset-0 z-40" onClick={() => setIsManagementOpen(false)}></div>
                      
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-0 mt-2 w-72 bg-slate-900/98 backdrop-blur-xl border border-slate-700/80 rounded-2xl p-2 shadow-2xl shadow-black/80 z-50 divide-y divide-slate-800"
                      >
                        <div className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
                          Módulos de Gestão da Loja
                        </div>
                        <div className="py-1 space-y-1">
                          {managementItems.map(item => (
                            <button
                              key={item.id}
                              onClick={() => {
                                setActiveTab(item.id);
                                setIsManagementOpen(false);
                              }}
                              className={\`w-full px-3 py-2.5 rounded-xl text-left flex items-start gap-3 transition \${
                                activeTab === item.id 
                                  ? 'bg-red-600/15 border border-red-500/30 text-white' 
                                  : 'hover:bg-slate-800/70 text-slate-300'
                              }\`}
                            >
                              <div className={\`mt-0.5 w-7 h-7 rounded-lg bg-slate-800/80 flex items-center justify-center flex-shrink-0 text-sm \${item.color}\`}>
                                <i className={\`\${item.isBrand ? 'fa-brands' : 'fa-solid'} \${item.icon}\`}></i>
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-bold truncate">{item.label}</span>
                                  {item.count !== undefined && (
                                    <span className="bg-slate-800 text-slate-400 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full">
                                      {item.count}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-400 truncate mt-0.5">{item.desc}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>

            </div>

            {/* LADO DIREITO: BOTÃO DE NOVO PEDIDO (PDV) + BARRA DE FERRAMENTAS */}
            <div className="flex items-center gap-2.5">
              
              {/* Botão de Destaque: Novo Pedido (PDV Balcão) */}
              <button
                onClick={() => {
                  showToast('🚀 Módulo Frente de Caixa PDV Rápido em ativação...', 'info');
                }}
                className="bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/50 hover:shadow-emerald-900/60 transition active:scale-95"
                title="Lançar novo pedido manual de Balcão ou Telefone"
              >
                <i className="fa-solid fa-cash-register text-sm"></i>
                <span className="hidden sm:inline">+ Novo Pedido (PDV)</span>
              </button>

              {/* Status Assinatura PRO */}
              {store && store.subscription_status === 'ACTIVE' ? (
                <div className="px-2.5 py-1.5 rounded-xl text-xs font-black bg-gradient-to-r from-amber-500/20 to-yellow-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5 shadow-sm">
                  <i className="fa-solid fa-crown text-amber-400 text-xs"></i>
                  <span className="hidden xl:inline">PLANO PRO</span>
                </div>
              ) : (
                <button
                  onClick={() => setIsSubModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 flex items-center gap-1.5 shadow-md shadow-orange-950/40 transition animate-pulse"
                >
                  <i className="fa-solid fa-crown text-xs"></i>
                  <span className="hidden xl:inline">Assinar PRO</span>
                </button>
              )}

              {/* GRUPO DE FERRAMENTAS / TOOLBAR */}
              <div className="flex items-center bg-slate-950/80 p-1 rounded-xl border border-slate-800">
                
                {/* Auto-Print Toggle */}
                <button
                  onClick={() => {
                    const next = !autoPrint;
                    setAutoPrint(next);
                    try { localStorage.setItem('kds_auto_print', String(next)); } catch (e) {}
                    showToast(next ? 'Impressão Automática ATIVADA' : 'Impressão Automática DESATIVADA', next ? 'success' : 'info');
                  }}
                  className={\`w-8 h-8 rounded-lg flex items-center justify-center text-xs transition \${
                    autoPrint
                      ? 'bg-blue-600/25 text-blue-400 shadow-sm border border-blue-500/40'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }\`}
                  title={autoPrint ? "Impressão Térmica Automática: ATIVADA" : "Impressão Térmica Automática: DESLIGADA (Clique para ligar)"}
                >
                  <i className="fa-solid fa-print"></i>
                </button>

                {/* Alarme Sonoro Toggle */}
                <button
                  onClick={toggleAudio}
                  className={\`w-8 h-8 rounded-lg flex items-center justify-center text-xs transition \${
                    audioEnabled
                      ? 'bg-amber-500/25 text-amber-300 shadow-sm border border-amber-500/40'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }\`}
                  title={audioEnabled ? "Alarme de Pedidos: ATIVO" : "Alarme de Pedidos: MUTADO (Clique para ativar som)"}
                >
                  <i className={\`fa-solid \${audioEnabled ? 'fa-bell text-amber-400 animate-bounce' : 'fa-bell-slash'}\`}></i>
                </button>

                {/* Modo Tela Cheia / Cozinha TV */}
                <button
                  onClick={toggleFullscreen}
                  className={\`w-8 h-8 rounded-lg flex items-center justify-center text-xs transition \${
                    isFullscreen
                      ? 'bg-purple-600/25 text-purple-300 border border-purple-500/40'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }\`}
                  title={isFullscreen ? "Sair da Tela Cheia" : "Modo Tela Cheia (TV da Cozinha)"}
                >
                  <i className={\`fa-solid \${isFullscreen ? 'fa-compress' : 'fa-expand'}\`}></i>
                </button>

                {/* Ver Loja do Cliente (Link externo) */}
                <a
                  href={\`/loja/\${tenantSlug}\`}
                  target="_blank"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-xs text-slate-400 hover:text-white hover:bg-slate-800 transition"
                  title="Abrir Cardápio Digital do Cliente"
                >
                  <i className="fa-solid fa-arrow-up-right-from-square"></i>
                </a>

                {/* Sair / Logout */}
                <button
                  onClick={handleLogout}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-xs text-slate-400 hover:text-red-400 hover:bg-red-950/30 transition"
                  title="Sair do Painel"
                >
                  <i className="fa-solid fa-right-from-bracket"></i>
                </button>

              </div>

            </div>

          </header>`;

  content = content.slice(0, headerStartIndex) + newHeaderJSX + content.slice(headerEndIndex);
  console.log('Replaced <header> with the new ergonomic header layout!');
} else {
  console.error('Could not find header start or end indices:', { headerStartIndex, headerEndIndex });
}

fs.writeFileSync(kdsPath, content, 'utf8');
console.log('Successfully updated restaurant-kds/index.html!');
