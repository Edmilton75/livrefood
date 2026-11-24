const fs = require('fs');
const path = require('path');

const targetPath = path.join(__dirname, '..', 'restaurant-kds', 'index.html');
let html = fs.readFileSync(targetPath, 'utf8');

console.log('Original length:', html.length);

// 1. In App state: add plan states
const stateTarget = `const [tableStats, setTableStats] = useState(null);`;
const stateReplacement = `const [tableStats, setTableStats] = useState(null);
      const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
      const [gatedFeatureInfo, setGatedFeatureInfo] = useState(null);
      const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
      const [mobileKanbanTab, setMobileKanbanTab] = useState('ALL');

      const currentPlanTier = (store && store.plan_tier) ? store.plan_tier.toUpperCase() : 'PRO';

      const isTabAllowed = (tabId) => {
        if (currentPlanTier === 'ENTERPRISE') return true;
        if (currentPlanTier === 'PRO') {
          return !['team', 'reports', 'integrations'].includes(tabId);
        }
        // Plano START: somente KDS, Cardápio, Bairros, Cupons, Horários e WhatsApp
        return ['kanban', 'menu', 'zones', 'coupons', 'hours', 'whatsapp'].includes(tabId);
      };

      const getRequiredPlan = (tabId) => {
        if (['team', 'reports', 'integrations'].includes(tabId)) return 'ENTERPRISE';
        if (['tables', 'map', 'drivers', 'settlement', 'cash-shift'].includes(tabId)) return 'PRO';
        return 'START';
      };

      const handleTabNavigation = (tabId) => {
        if (!isTabAllowed(tabId)) {
          const names = {
            tables: 'Controle de Mesas & Comandas (Salão)',
            map: 'Mapa de Rotas & Despacho em Tempo Real',
            drivers: 'App do Entregador & Gestão de Motoboys',
            settlement: 'Acerto da Noite de Motoboys',
            'cash-shift': 'Controle de Caixa & Sangrias (Turnos)',
            team: 'Perfis de Acesso & Operadores (RBAC)',
            reports: 'Relatórios Avançados & DRE Financeiro',
            integrations: 'Hub de Integrações & Open API REST v1'
          };
          setGatedFeatureInfo({
            feature: names[tabId] || tabId,
            requiredPlan: getRequiredPlan(tabId)
          });
          setIsUpgradeModalOpen(true);
          return;
        }
        setActiveTab(tabId);
        setIsManagementOpen(false);
        setIsMobileMenuOpen(false);
      };

      const handleNewOrderClick = () => {
        if (currentPlanTier === 'START') {
          setGatedFeatureInfo({
            feature: 'Frente de Caixa (PDV Balcão & Telefone [F2])',
            requiredPlan: 'PRO'
          });
          setIsUpgradeModalOpen(true);
          return;
        }
        setIsPOSModalOpen(true);
      };`;

if (!html.includes(stateTarget)) {
  console.error('stateTarget not found!');
  process.exit(1);
}
html = html.replace(stateTarget, stateReplacement);
console.log('1. States and helpers injected successfully');

// 2. In visibleManagementItems: add plan info
const mgmtTarget = `const managementItems = [
        { id: 'reports', label: 'Relatórios & DRE', icon: 'fa-chart-line', color: 'text-emerald-400', desc: 'Faturamento, economia iFood e caixa' },
        { id: 'menu', label: 'Gestor de Cardápio', icon: 'fa-utensils', color: 'text-orange-400', count: (products || []).length, desc: 'Pausar itens, editar preços e fotos' },
        { id: 'zones', label: 'Taxas & Bairros', icon: 'fa-map-pin', color: 'text-amber-400', count: (zones || []).length, desc: 'Bairros atendidos e taxa motoboy' },
        { id: 'coupons', label: 'Cupons de Desconto', icon: 'fa-ticket', color: 'text-emerald-400', count: (coupons || []).length, desc: 'Criar códigos promocionais' },
        { id: 'hours', label: 'Horários de Atendimento', icon: 'fa-clock', color: 'text-blue-400', desc: 'Abertura, fechamento e dias' },
        { id: 'whatsapp', label: 'Histórico WhatsApp', icon: 'fa-whatsapp', color: 'text-emerald-500', isBrand: true, count: (whatsappLogs || []).length, desc: 'Disparos de mensagens automáticas' },
        { id: 'integrations', label: 'Integrações & API PDV', icon: 'fa-plug', color: 'text-cyan-400', desc: 'Chaves de API e Webhooks para PDVs externos' },
        { id: 'team', label: 'Equipe & Operadores', icon: 'fa-users-gear', color: 'text-indigo-400', count: (storeUsers || []).length, desc: 'Perfis de acesso, operadores e PINs' },
        { id: 'cash-shift', label: 'Caixa & Turno', icon: 'fa-cash-register', color: 'text-emerald-400', desc: 'Abertura, sangrias, suprimentos e fechamento' }
      ];`;

const mgmtReplacement = `const managementItems = [
        { id: 'reports', label: 'Relatórios & DRE', icon: 'fa-chart-line', color: 'text-emerald-400', desc: 'Faturamento, economia iFood e caixa', minPlan: 'ENTERPRISE' },
        { id: 'menu', label: 'Gestor de Cardápio', icon: 'fa-utensils', color: 'text-orange-400', count: (products || []).length, desc: 'Pausar itens, editar preços e fotos', minPlan: 'START' },
        { id: 'zones', label: 'Taxas & Bairros', icon: 'fa-map-pin', color: 'text-amber-400', count: (zones || []).length, desc: 'Bairros atendidos e taxa motoboy', minPlan: 'START' },
        { id: 'coupons', label: 'Cupons de Desconto', icon: 'fa-ticket', color: 'text-emerald-400', count: (coupons || []).length, desc: 'Criar códigos promocionais', minPlan: 'START' },
        { id: 'hours', label: 'Horários de Atendimento', icon: 'fa-clock', color: 'text-blue-400', desc: 'Abertura, fechamento e dias', minPlan: 'START' },
        { id: 'whatsapp', label: 'Histórico WhatsApp', icon: 'fa-whatsapp', color: 'text-emerald-500', isBrand: true, count: (whatsappLogs || []).length, desc: 'Disparos de mensagens automáticas', minPlan: 'START' },
        { id: 'integrations', label: 'Integrações & API PDV', icon: 'fa-plug', color: 'text-cyan-400', desc: 'Chaves de API e Webhooks para PDVs externos', minPlan: 'ENTERPRISE' },
        { id: 'team', label: 'Equipe & Operadores', icon: 'fa-users-gear', color: 'text-indigo-400', count: (storeUsers || []).length, desc: 'Perfis de acesso, operadores e PINs', minPlan: 'ENTERPRISE' },
        { id: 'cash-shift', label: 'Caixa & Turno', icon: 'fa-cash-register', color: 'text-emerald-400', desc: 'Abertura, sangrias, suprimentos e fechamento', minPlan: 'PRO' }
      ];`;

if (!html.includes(mgmtTarget)) {
  console.error('mgmtTarget not found!');
  process.exit(1);
}
html = html.replace(mgmtTarget, mgmtReplacement);
console.log('2. managementItems updated with minPlan successfully');

// 3. Make desktop central navigation hidden on mobile: `hidden md:flex`
const navCenterTarget = `{/* CENTRO: NAVEGAÇÃO OPERACIONAL ENXUTA + MENU GESTÃO */}
            <div className="flex items-center gap-1.5 bg-slate-950/90 p-1 rounded-2xl border border-slate-800/90 shadow-inner relative">`;

const navCenterReplacement = `{/* CENTRO: NAVEGAÇÃO OPERACIONAL ENXUTA + MENU GESTÃO (OCULTO EM DISPOSITIVOS MÓVEIS / BOTTOM BAR ATIVA) */}
            <div className="hidden md:flex items-center gap-1.5 bg-slate-950/90 p-1 rounded-2xl border border-slate-800/90 shadow-inner relative">`;

if (!html.includes(navCenterTarget)) {
  console.error('navCenterTarget not found!');
  process.exit(1);
}
html = html.replace(navCenterTarget, navCenterReplacement);
console.log('3. navCenter updated to hidden md:flex successfully');

// 4. Update Header Buttons to use handleTabNavigation
const tablesBtnTarget = `<button
                onClick={() => { setActiveTab('tables'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'tables' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >`;

const tablesBtnReplacement = `<button
                id="btn-tab-tables"
                onClick={() => handleTabNavigation('tables')}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'tables' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >`;

html = html.replace(tablesBtnTarget, tablesBtnReplacement);

const mapBtnTarget = `<button
                onClick={() => { setActiveTab('map'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'map' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >`;

const mapBtnReplacement = `<button
                id="btn-tab-map"
                onClick={() => handleTabNavigation('map')}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'map' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >`;

html = html.replace(mapBtnTarget, mapBtnReplacement);

const driversBtnTarget = `<button
                onClick={() => { setActiveTab('drivers'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'drivers' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >`;

const driversBtnReplacement = `<button
                id="btn-tab-drivers"
                onClick={() => handleTabNavigation('drivers')}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'drivers' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >`;

html = html.replace(driversBtnTarget, driversBtnReplacement);

const settleBtnTarget = `<button
                onClick={() => { setActiveTab('settlement'); setIsManagementOpen(false); }}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'settlement' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >`;

const settleBtnReplacement = `<button
                id="btn-tab-settlement"
                onClick={() => handleTabNavigation('settlement')}
                className={\`relative px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'settlement' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >`;

html = html.replace(settleBtnTarget, settleBtnReplacement);
console.log('4. Header tabs updated to use handleTabNavigation successfully');

// 5. Update dropdown items to use handleTabNavigation and show lock badges
const dropdownItemTarget = `onClick={() => {
                                setActiveTab(item.id);
                                setIsManagementOpen(false);
                              }}`;

const dropdownItemReplacement = `onClick={() => handleTabNavigation(item.id)}`;

html = html.replace(dropdownItemTarget, dropdownItemReplacement);

// In dropdown item label: show lock badge if not allowed
const dropdownLabelTarget = `<span className="text-xs font-bold truncate">{item.label}</span>`;
const dropdownLabelReplacement = `<div className="flex items-center gap-1.5">
                                    <span className="text-xs font-bold truncate">{item.label}</span>
                                    {!isTabAllowed(item.id) && (
                                      <span className="text-[9px] font-mono px-1 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                        🔒 {item.minPlan}
                                      </span>
                                    )}
                                  </div>`;

html = html.replace(dropdownLabelTarget, dropdownLabelReplacement);
console.log('5. Dropdown items updated with lock badges successfully');

// 6. Update PDV button to handleNewOrderClick and show lock if Start
const posBtnTarget = `<button
                  onClick={() => setIsPOSModalOpen(true)}
                  className="bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/50 hover:shadow-emerald-900/60 transition active:scale-95"
                  title="Lançar novo pedido manual de Balcão ou Telefone [F2]"
                >
                  <i className="fa-solid fa-cash-register text-sm"></i>
                  <span className="hidden sm:inline">+ Novo Pedido (PDV)</span>
                </button>`;

const posBtnReplacement = `<button
                  id="btn-pos-order"
                  onClick={handleNewOrderClick}
                  className="bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-black px-3 py-2 rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/50 hover:shadow-emerald-900/60 transition active:scale-95"
                  title="Lançar novo pedido manual de Balcão ou Telefone [F2]"
                >
                  <i className="fa-solid fa-cash-register text-sm"></i>
                  <span className="hidden sm:inline">+ Novo Pedido (PDV)</span>
                  {currentPlanTier === 'START' && (
                    <span className="text-[9px] bg-black/40 text-amber-300 px-1 py-0.2 rounded font-mono">🔒 PRO</span>
                  )}
                </button>`;

html = html.replace(posBtnTarget, posBtnReplacement);
console.log('6. POS button updated with gating successfully');

// 7. Update Plan Badge in Header to be dynamic and clickable
const planBadgeTarget = `{/* Status Assinatura PRO */}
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
              )}`;

const planBadgeReplacement = `{/* BADGE INTERATIVO DO PLANO ATUAL (CLICÁVEL PARA VER OU FAZER UPGRADE) */}
              <button
                id="btn-plan-tier"
                onClick={() => { setGatedFeatureInfo(null); setIsUpgradeModalOpen(true); }}
                className={\`px-2.5 py-1.5 rounded-xl text-xs font-black border transition flex items-center gap-1.5 shadow-sm active:scale-95 \${
                  currentPlanTier === 'ENTERPRISE'
                    ? 'bg-gradient-to-r from-purple-500/20 to-indigo-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30 shadow-purple-950/40'
                    : currentPlanTier === 'PRO'
                    ? 'bg-gradient-to-r from-amber-500/20 to-yellow-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30 shadow-amber-950/40'
                    : 'bg-gradient-to-r from-blue-500/20 to-cyan-500/20 text-blue-300 border-blue-500/40 hover:bg-blue-500/30 shadow-blue-950/40'
                }\`}
                title="Gerenciar e comparar planos SaaS (Clique para abrir)"
              >
                <i className={\`fa-solid \${
                  currentPlanTier === 'ENTERPRISE' ? 'fa-gem text-purple-400' :
                  currentPlanTier === 'PRO' ? 'fa-crown text-amber-400' :
                  'fa-bolt text-blue-400'
                } text-xs\`}></i>
                <span className="hidden sm:inline font-mono">
                  {currentPlanTier === 'ENTERPRISE' ? 'PLANO ENTERPRISE' : currentPlanTier === 'PRO' ? 'PLANO PRO' : 'PLANO START'}
                </span>
                <span className="sm:hidden font-mono font-black text-[10px]">
                  {currentPlanTier}
                </span>
                <i className="fa-solid fa-chevron-down text-[8px] opacity-60"></i>
              </button>`;

if (!html.includes(planBadgeTarget)) {
  console.error('planBadgeTarget not found!');
  process.exit(1);
}
html = html.replace(planBadgeTarget, planBadgeReplacement);
console.log('7. Plan badge replaced with dynamic interactive button successfully');

// 8. Update main container padding for mobile bottom bar
const mainTarget = `<main className="flex-1 p-5 overflow-x-auto">`;
const mainReplacement = `<main className="flex-1 p-3 md:p-5 overflow-x-auto pb-24 md:pb-6">`;
if (!html.includes(mainTarget)) {
  console.error('mainTarget not found!');
  process.exit(1);
}
html = html.replace(mainTarget, mainReplacement);
console.log('8. main container padding adjusted successfully');

// 9. Update KanbanView to include mobile pill selector
const kanbanViewTarget = `function KanbanView({ orders = [], drivers = [], onUpdateStatus, onDispatchSingle, onPrint, onGoToMap }) {
      const orderList = Array.isArray(orders) ? orders : [];
      const driverList = Array.isArray(drivers) ? drivers : [];
      const columns = [
        { id: 'NEW', title: '1. Novos Pedidos', color: 'border-amber-500/40 text-amber-400 bg-amber-500/10', count: orderList.filter(o => o.status === 'NEW').length },
        { id: 'PREPARING', title: '2. Em Preparo', color: 'border-blue-500/40 text-blue-400 bg-blue-500/10', count: orderList.filter(o => o.status === 'PREPARING').length },
        { id: 'READY_FOR_PICKUP', title: '3. Pronto / Despacho', color: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10', count: orderList.filter(o => o.status === 'READY_FOR_PICKUP').length },
        { id: 'IN_TRANSIT', title: '4. A Caminho', color: 'border-purple-500/40 text-purple-400 bg-purple-500/10', count: orderList.filter(o => o.status === 'IN_TRANSIT').length },
        { id: 'DELIVERED', title: '5. Entregues', color: 'border-slate-600/40 text-slate-400 bg-slate-800/30', count: orderList.filter(o => o.status === 'DELIVERED').length },
      ];

      return (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4 min-w-[1100px] h-full"
        >`;

const kanbanViewReplacement = `function KanbanView({ orders = [], drivers = [], onUpdateStatus, onDispatchSingle, onPrint, onGoToMap }) {
      const orderList = Array.isArray(orders) ? orders : [];
      const driverList = Array.isArray(drivers) ? drivers : [];
      const [mobileCol, setMobileCol] = useState('ALL');

      const columns = [
        { id: 'NEW', shortTitle: 'Novos', title: '1. Novos Pedidos', color: 'border-amber-500/40 text-amber-400 bg-amber-500/10', count: orderList.filter(o => o.status === 'NEW').length },
        { id: 'PREPARING', shortTitle: 'Preparo', title: '2. Em Preparo', color: 'border-blue-500/40 text-blue-400 bg-blue-500/10', count: orderList.filter(o => o.status === 'PREPARING').length },
        { id: 'READY_FOR_PICKUP', shortTitle: 'Prontos', title: '3. Pronto / Despacho', color: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10', count: orderList.filter(o => o.status === 'READY_FOR_PICKUP').length },
        { id: 'IN_TRANSIT', shortTitle: 'A Caminho', title: '4. A Caminho', color: 'border-purple-500/40 text-purple-400 bg-purple-500/10', count: orderList.filter(o => o.status === 'IN_TRANSIT').length },
        { id: 'DELIVERED', shortTitle: 'Entregues', title: '5. Entregues', color: 'border-slate-600/40 text-slate-400 bg-slate-800/30', count: orderList.filter(o => o.status === 'DELIVERED').length },
      ];

      return (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="flex flex-col h-full"
        >
          {/* BARRA DE FILTROS POR COLUNA NO MOBILE (< 768px) */}
          <div className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 no-scrollbar">
            <button
              onClick={() => setMobileCol('ALL')}
              className={\`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition \${
                mobileCol === 'ALL'
                  ? 'bg-red-600 text-white shadow-md shadow-red-950/50'
                  : 'bg-slate-900 text-slate-400 border border-slate-800'
              }\`}
            >
              Todas ({orderList.length})
            </button>
            {columns.map(col => (
              <button
                key={col.id}
                onClick={() => setMobileCol(col.id)}
                className={\`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 \${
                  mobileCol === col.id
                    ? 'bg-slate-100 text-slate-900 shadow-md'
                    : 'bg-slate-900 text-slate-400 border border-slate-800'
                }\`}
              >
                <span>{col.shortTitle}</span>
                <span className={\`px-1.5 py-0.2 rounded-full text-[10px] font-black \${
                  mobileCol === col.id ? 'bg-slate-900 text-white' : 'bg-slate-800 text-slate-300'
                }\`}>
                  {col.count}
                </span>
              </button>
            ))}
          </div>

          {/* GRID KANBAN: 100% RESPONSIVO NO MOBILE E 5 COLUNAS NO DESKTOP */}
          <div className={\`\${mobileCol === 'ALL' ? 'flex flex-col md:grid md:grid-cols-3 lg:grid-cols-5 md:min-w-[1100px]' : 'w-full'} gap-4 h-full\`}>`;

if (!html.includes(kanbanViewTarget)) {
  console.error('kanbanViewTarget not found!');
  process.exit(1);
}
html = html.replace(kanbanViewTarget, kanbanViewReplacement);

// In Kanban column mapping, adjust visibility on mobile:
const kanbanColMapTarget = `{columns.map(col => {
            const colOrders = orderList.filter(o => o.status === col.id);
            return (
              <div key={col.id} className="bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col h-[calc(100vh-140px)] overflow-hidden shadow-sm">`;

const kanbanColMapReplacement = `{columns.map(col => {
            const colOrders = orderList.filter(o => o.status === col.id);
            if (mobileCol !== 'ALL' && mobileCol !== col.id) return null;
            return (
              <div key={col.id} className="bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col h-[calc(100vh-170px)] md:h-[calc(100vh-140px)] overflow-hidden shadow-sm">`;

if (!html.includes(kanbanColMapTarget)) {
  console.error('kanbanColMapTarget not found!');
  process.exit(1);
}
html = html.replace(kanbanColMapTarget, kanbanColMapReplacement);

// Close extra div added in KanbanView
const kanbanEndTarget = `              </div>
            );
          })}
        </motion.div>
      );
    }`;

const kanbanEndReplacement = `              </div>
            );
          })}
          </div>
        </motion.div>
      );
    }`;

if (!html.includes(kanbanEndTarget)) {
  console.error('kanbanEndTarget not found!');
  process.exit(1);
}
html = html.replace(kanbanEndTarget, kanbanEndReplacement);
console.log('9. KanbanView updated with mobile column selector successfully');

// 10. Inject MobileNavBottomBar, MobileMenuSheet, and UpgradePlanModal inside App
const appEndTarget = `          {/* NOTIFICAÇÃO TOAST */}
          <AnimatePresence>
            {toast && (
              <motion.div
                initial={{ opacity: 0, y: 30, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 20, scale: 0.9 }}
                className={\`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border text-sm font-bold \${
                  toast.type === 'success' ? 'bg-emerald-600 text-white border-emerald-500' :
                  toast.type === 'error' ? 'bg-rose-600 text-white border-rose-500' :
                  toast.type === 'warning' ? 'bg-amber-500 text-slate-950 border-amber-400' :
                  'bg-slate-800 text-white border-slate-700'
                }\`}
              >
                <span>{toast.message}</span>
              </motion.div>
            )}
          </AnimatePresence>

        </div>`;

const appEndReplacement = `          {/* NOTIFICAÇÃO TOAST */}
          <AnimatePresence>
            {toast && (
              <motion.div
                initial={{ opacity: 0, y: 30, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 20, scale: 0.9 }}
                className={\`fixed bottom-20 md:bottom-6 right-6 z-50 px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border text-sm font-bold \${
                  toast.type === 'success' ? 'bg-emerald-600 text-white border-emerald-500' :
                  toast.type === 'error' ? 'bg-rose-600 text-white border-rose-500' :
                  toast.type === 'warning' ? 'bg-amber-500 text-slate-950 border-amber-400' :
                  'bg-slate-800 text-white border-slate-700'
                }\`}
              >
                <span>{toast.message}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* BARRA FIXA DE NAVEGAÇÃO MOBILE (ESTILO APP NATIVO NO RODAPÉ) */}
          <MobileNavBottomBar
            activeTab={activeTab}
            onSelectTab={handleTabNavigation}
            newOrdersCount={newOrdersCount}
            occupiedTablesCount={(diningTables || []).filter(t => t.status !== 'AVAILABLE').length}
            onOpenMenu={() => setIsMobileMenuOpen(true)}
            isTabAllowed={isTabAllowed}
          />

          {/* MENU GAVETA / BOTTOM SHEET MOBILE */}
          <AnimatePresence>
            {isMobileMenuOpen && (
              <MobileMenuSheet
                store={store}
                currentUser={currentUser}
                currentPlanTier={currentPlanTier}
                onClose={() => setIsMobileMenuOpen(false)}
                onSelectTab={handleTabNavigation}
                onNewOrder={handleNewOrderClick}
                onSwitchUser={() => { setIsMobileMenuOpen(false); setIsSwitchUserModalOpen(true); }}
                onOpenUpgrade={() => { setIsMobileMenuOpen(false); setGatedFeatureInfo(null); setIsUpgradeModalOpen(true); }}
                isTabAllowed={isTabAllowed}
                tenantSlug={tenantSlug}
                autoPrint={autoPrint}
                setAutoPrint={setAutoPrint}
                audioEnabled={audioEnabled}
                toggleAudio={toggleAudio}
              />
            )}
          </AnimatePresence>

          {/* MODAL DE UPGRADE E GATING DE PLANOS SAAS */}
          <AnimatePresence>
            {isUpgradeModalOpen && (
              <UpgradePlanModal
                currentTier={currentPlanTier}
                slug={tenantSlug}
                gatedFeature={gatedFeatureInfo}
                onClose={() => { setIsUpgradeModalOpen(false); setGatedFeatureInfo(null); }}
                onPlanChanged={(updatedTenant) => {
                  if (updatedTenant) setStore(updatedTenant);
                  loadInitialData();
                }}
                showToast={showToast}
              />
            )}
          </AnimatePresence>

        </div>`;

if (!html.includes(appEndTarget)) {
  console.error('appEndTarget not found!');
  process.exit(1);
}
html = html.replace(appEndTarget, appEndReplacement);
console.log('10. App footer updated with mobile bottom bar and modals successfully');

// 11. Add the component definitions before closing script tag
const scriptEndTarget = `ReactDOM.createRoot(document.getElementById('root')).render(<App />);`;

const componentsDefinitions = `
    // ========================================================
    // COMPONENTE: BARRA FIXA DE NAVEGAÇÃO NO RODAPÉ MOBILE
    // ========================================================
    function MobileNavBottomBar({ activeTab, onSelectTab, newOrdersCount = 0, occupiedTablesCount = 0, onOpenMenu, isTabAllowed }) {
      return (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 flex items-center justify-around py-1.5 px-2 shadow-2xl shadow-black select-none">
          {/* 1. KDS Cozinha */}
          <button
            onClick={() => onSelectTab('kanban')}
            className={\`flex-1 flex flex-col items-center justify-center py-1 transition relative \${
              activeTab === 'kanban' ? 'text-red-500 font-black' : 'text-slate-400 hover:text-slate-200'
            }\`}
          >
            <div className="relative">
              <i className="fa-solid fa-table-columns text-lg"></i>
              {newOrdersCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 bg-red-600 text-white rounded-full text-[9px] w-4 h-4 flex items-center justify-center font-black animate-pulse">
                  {newOrdersCount}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-0.5 font-bold">KDS</span>
          </button>

          {/* 2. Mesas / Salão */}
          <button
            onClick={() => onSelectTab('tables')}
            className={\`flex-1 flex flex-col items-center justify-center py-1 transition relative \${
              activeTab === 'tables' ? 'text-purple-400 font-black' : 'text-slate-400 hover:text-slate-200'
            }\`}
          >
            <div className="relative">
              <i className="fa-solid fa-utensils text-lg"></i>
              {!isTabAllowed('tables') ? (
                <span className="absolute -top-1 -right-2 text-[8px] bg-amber-500 text-slate-950 font-black px-1 rounded-full">
                  🔒
                </span>
              ) : (
                occupiedTablesCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 bg-purple-600 text-white rounded-full text-[9px] w-4 h-4 flex items-center justify-center font-black">
                    {occupiedTablesCount}
                  </span>
                )
              )}
            </div>
            <span className="text-[10px] mt-0.5 font-bold">Mesas</span>
          </button>

          {/* 3. Caixa & Turno */}
          <button
            onClick={() => onSelectTab('cash-shift')}
            className={\`flex-1 flex flex-col items-center justify-center py-1 transition relative \${
              activeTab === 'cash-shift' ? 'text-emerald-400 font-black' : 'text-slate-400 hover:text-slate-200'
            }\`}
          >
            <div className="relative">
              <i className="fa-solid fa-cash-register text-lg"></i>
              {!isTabAllowed('cash-shift') && (
                <span className="absolute -top-1 -right-2 text-[8px] bg-amber-500 text-slate-950 font-black px-1 rounded-full">
                  🔒
                </span>
              )}
            </div>
            <span className="text-[10px] mt-0.5 font-bold">Caixa</span>
          </button>

          {/* 4. Entregas (Mapa & Rotas) */}
          <button
            onClick={() => onSelectTab('map')}
            className={\`flex-1 flex flex-col items-center justify-center py-1 transition relative \${
              activeTab === 'map' ? 'text-blue-400 font-black' : 'text-slate-400 hover:text-slate-200'
            }\`}
          >
            <div className="relative">
              <i className="fa-solid fa-map-location-dot text-lg"></i>
              {!isTabAllowed('map') && (
                <span className="absolute -top-1 -right-2 text-[8px] bg-amber-500 text-slate-950 font-black px-1 rounded-full">
                  🔒
                </span>
              )}
            </div>
            <span className="text-[10px] mt-0.5 font-bold">Entregas</span>
          </button>

          {/* 5. Mais (Menu Completo de Gestão) */}
          <button
            onClick={onOpenMenu}
            className="flex-1 flex flex-col items-center justify-center py-1 text-slate-400 hover:text-white transition"
          >
            <i className="fa-solid fa-bars text-lg"></i>
            <span className="text-[10px] mt-0.5 font-bold">Mais</span>
          </button>
        </nav>
      );
    }

    // ========================================================
    // COMPONENTE: MENU GAVETA / BOTTOM SHEET MOBILE
    // ========================================================
    function MobileMenuSheet({
      store,
      currentUser,
      currentPlanTier,
      onClose,
      onSelectTab,
      onNewOrder,
      onSwitchUser,
      onOpenUpgrade,
      isTabAllowed,
      tenantSlug,
      autoPrint,
      setAutoPrint,
      audioEnabled,
      toggleAudio
    }) {
      const items = [
        { id: 'menu', label: 'Gestor de Cardápio', icon: 'fa-utensils', color: 'text-orange-400', minPlan: 'START' },
        { id: 'zones', label: 'Taxas & Bairros', icon: 'fa-map-pin', color: 'text-amber-400', minPlan: 'START' },
        { id: 'coupons', label: 'Cupons de Desconto', icon: 'fa-ticket', color: 'text-emerald-400', minPlan: 'START' },
        { id: 'hours', label: 'Horários de Atendimento', icon: 'fa-clock', color: 'text-blue-400', minPlan: 'START' },
        { id: 'drivers', label: 'Nossos Motoboys', icon: 'fa-motorcycle', color: 'text-orange-400', minPlan: 'PRO' },
        { id: 'settlement', label: 'Acerto da Noite', icon: 'fa-receipt', color: 'text-emerald-400', minPlan: 'PRO' },
        { id: 'team', label: 'Equipe & Operadores', icon: 'fa-users-gear', color: 'text-indigo-400', minPlan: 'ENTERPRISE' },
        { id: 'reports', label: 'Relatórios & DRE', icon: 'fa-chart-line', color: 'text-emerald-400', minPlan: 'ENTERPRISE' },
        { id: 'integrations', label: 'Integrações & API PDV', icon: 'fa-plug', color: 'text-cyan-400', minPlan: 'ENTERPRISE' },
        { id: 'whatsapp', label: 'Histórico WhatsApp', icon: 'fa-whatsapp', color: 'text-emerald-500', isBrand: true, minPlan: 'START' }
      ];

      return (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          {/* Backdrop */}
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

          {/* Sheet Container */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="relative bg-slate-900 border-t border-slate-700 rounded-t-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl z-10"
          >
            {/* Header com Handle bar */}
            <div className="p-4 border-b border-slate-800 flex flex-col items-center relative">
              <div className="w-12 h-1.5 rounded-full bg-slate-700 mb-3" />
              <div className="w-full flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-red-600 flex items-center justify-center font-black text-white text-base">
                    {store?.name ? store.name.slice(0, 1) : '🍕'}
                  </div>
                  <div>
                    <h3 className="font-extrabold text-sm text-white truncate max-w-[200px]">{store?.name || 'Restaurante'}</h3>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span>Operador:</span>
                      <strong className="text-white">{currentUser.name}</strong>
                    </div>
                  </div>
                </div>

                {/* Badge de Plano */}
                <button
                  onClick={onOpenUpgrade}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-black border bg-slate-950/80 border-amber-500/40 text-amber-300 flex items-center gap-1"
                >
                  <i className="fa-solid fa-crown text-[10px]"></i>
                  <span>{currentPlanTier}</span>
                </button>
              </div>
            </div>

            {/* Ações Rápidas no Topo do Menu */}
            <div className="p-4 pb-2 grid grid-cols-2 gap-2 border-b border-slate-800/80 bg-slate-950/40">
              <button
                onClick={() => { onClose(); onNewOrder(); }}
                className="bg-emerald-600 hover:bg-emerald-500 text-white p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-950/50"
              >
                <i className="fa-solid fa-cash-register"></i>
                <span>Novo Pedido (PDV)</span>
              </button>
              <button
                onClick={onSwitchUser}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border border-slate-700"
              >
                <i className="fa-solid fa-user-lock"></i>
                <span>Trocar Operador</span>
              </button>
            </div>

            {/* Lista com Rolagem dos Módulos */}
            <div className="flex-1 overflow-y-auto p-4 space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
                Módulos do Sistema
              </div>

              {items.map(item => {
                const allowed = isTabAllowed(item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectTab(item.id);
                      if (allowed) onClose();
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-950/50 hover:bg-slate-800/80 border border-slate-800/80 flex items-center justify-between text-left transition"
                  >
                    <div className="flex items-center gap-3">
                      <div className={\`w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center text-sm \${item.color}\`}>
                        <i className={\`\${item.isBrand ? 'fa-brands' : 'fa-solid'} \${item.icon}\`}></i>
                      </div>
                      <span className="text-xs font-bold text-slate-200">{item.label}</span>
                    </div>

                    {!allowed ? (
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        🔒 {item.minPlan}
                      </span>
                    ) : (
                      <i className="fa-solid fa-chevron-right text-slate-600 text-[10px]"></i>
                    )}
                  </button>
                );
              })}

              {/* Opções de Ferramentas / Preferências */}
              <div className="pt-3 border-t border-slate-800/80 mt-3 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Preferências Rápidas
                </div>

                <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/40 border border-slate-800 text-xs">
                  <span className="text-slate-300 font-medium">Alarme Sonoro de Novos Pedidos</span>
                  <button
                    onClick={toggleAudio}
                    className={\`px-2.5 py-1 rounded-lg text-[11px] font-bold border \${
                      audioEnabled
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }\`}
                  >
                    {audioEnabled ? 'Ativado' : 'Mutado'}
                  </button>
                </div>

                <a
                  href={\`/loja/\${tenantSlug}\`}
                  target="_blank"
                  className="w-full p-2.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 text-xs font-bold flex items-center justify-center gap-2 transition"
                >
                  <i className="fa-solid fa-mobile-screen-button"></i>
                  <span>Abrir Cardápio do Cliente (PWA)</span>
                  <i className="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                </a>
              </div>
            </div>

            {/* Rodapé do Menu */}
            <div className="p-3 border-t border-slate-800 bg-slate-950 text-center">
              <button
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition"
              >
                Fechar Menu
              </button>
            </div>
          </motion.div>
        </div>
      );
    }

    // ========================================================
    // COMPONENTE: MODAL DE UPGRADE E GATING DE PLANOS SAAS
    // ========================================================
    function UpgradePlanModal({ currentTier = 'PRO', slug, gatedFeature, onClose, onPlanChanged, showToast }) {
      const [loadingTier, setLoadingTier] = useState(null);

      const plans = [
        {
          id: 'START',
          name: 'Start',
          tagline: 'Cardápio Digital & KDS',
          price: 79.00,
          color: 'from-blue-600 to-cyan-600',
          border: 'border-blue-500/40',
          badge: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
          icon: 'fa-bolt',
          desc: 'Ideal para iniciar seu delivery próprio e receber pedidos no balcão e WhatsApp.',
          features: [
            { name: 'Cardápio Digital PWA (QR Code & Link)', ok: true },
            { name: 'KDS da Cozinha (Kanban de Preparo)', ok: true },
            { name: 'Notificações Automáticas no WhatsApp', ok: true },
            { name: 'Horários de Atendimento & Bairros', ok: true },
            { name: 'Cupons de Desconto e Promoções', ok: true },
            { name: 'Frente de Caixa (PDV Balcão F2)', ok: false, min: 'PRO' },
            { name: 'Controle de Mesas & Comandas (Salão)', ok: false, min: 'PRO' },
            { name: 'App do Entregador & Gestão de Motoboys', ok: false, min: 'PRO' },
            { name: 'Fechamento de Caixa, Sangria & Turnos', ok: false, min: 'PRO' },
            { name: 'Perfis de Acesso & Operadores (RBAC)', ok: false, min: 'ENTERPRISE' },
            { name: 'DRE & Relatórios Financeiros Avançados', ok: false, min: 'ENTERPRISE' },
            { name: 'Hub de Integrações & Open API REST v1', ok: false, min: 'ENTERPRISE' }
          ]
        },
        {
          id: 'PRO',
          name: 'Pro',
          tagline: 'Operação Completa Salão & Delivery',
          price: 149.00,
          isPopular: true,
          color: 'from-amber-500 to-orange-600',
          border: 'border-amber-500/50',
          badge: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
          icon: 'fa-crown',
          desc: 'Mais escolhido: PDV balcão, controle de salão/mesas, motoboys e fechamento de caixa.',
          features: [
            { name: 'Tudo do Plano Start incluso', ok: true },
            { name: 'Frente de Caixa (PDV Balcão & Telefone [F2])', ok: true },
            { name: 'Controle de Mesas & Comandas (Salão)', ok: true },
            { name: 'App do Entregador & Gestão de Motoboys', ok: true },
            { name: 'Mapa de Rotas & Despacho em Tempo Real', ok: true },
            { name: 'Fechamento de Caixa, Sangria & Suprimento', ok: true },
            { name: 'Acerto da Noite de Taxas dos Motoboys', ok: true },
            { name: 'Perfis de Acesso & Operadores (RBAC)', ok: false, min: 'ENTERPRISE' },
            { name: 'DRE & Relatórios Financeiros Avançados', ok: false, min: 'ENTERPRISE' },
            { name: 'Hub de Integrações & Open API REST v1', ok: false, min: 'ENTERPRISE' }
          ]
        },
        {
          id: 'ENTERPRISE',
          name: 'Enterprise VIP',
          tagline: 'Governança, DRE & Integrações',
          price: 249.00,
          color: 'from-purple-600 to-indigo-600',
          border: 'border-purple-500/50',
          badge: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
          icon: 'fa-gem',
          desc: 'Potência máxima: governança de equipe por PIN, auditoria de caixa e Open API REST v1.',
          features: [
            { name: 'Tudo do Plano Pro incluso', ok: true },
            { name: 'Perfis de Acesso & Operadores (RBAC com PIN)', ok: true },
            { name: 'DRE & Relatórios Gerenciais Avançados', ok: true },
            { name: 'Hub de Integrações PDV & Open API REST v1', ok: true },
            { name: 'Webhooks em Tempo Real & Logs de Auditoria', ok: true },
            { name: 'Conferência Cega de Caixa por Turno', ok: true },
            { name: 'Suporte VIP Prioritário 24/7', ok: true }
          ]
        }
      ];

      const handleSelectPlan = async (tier) => {
        if (tier === currentTier) return;
        setLoadingTier(tier);
        try {
          const res = await fetch(\`/api/\${slug}/plan\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ plan_tier: tier })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            if (window.confetti) {
              window.confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
            }
            showToast(\`🎉 Plano alterado para \${tier}! Recursos atualizados imediatamente.\`, 'success');
            onPlanChanged(data.tenant);
            onClose();
          } else {
            showToast(data.error || 'Erro ao alterar plano', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao alterar plano', 'error');
        } finally {
          setLoadingTier(null);
        }
      };

      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          {/* Backdrop */}
          <div className="fixed inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />

          {/* Modal Container */}
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 20 }}
            className="relative bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-5xl p-5 sm:p-7 shadow-2xl text-slate-100 my-auto z-10 max-h-[95vh] overflow-y-auto"
          >
            {/* Topo do Modal */}
            <div className="flex items-start justify-between pb-4 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 flex items-center justify-center text-slate-950 font-black text-sm">
                    💎
                  </span>
                  <h2 className="text-xl font-black text-white">Planos & Recursos do Sistema</h2>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Escolha o pacote ideal para o tamanho da sua operação. Alterne de plano a qualquer momento sem taxas de cancelamento.
                </p>
              </div>

              <button
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition flex-shrink-0"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            {/* Aviso de Recurso Bloqueado (Se acionado por Feature Gate) */}
            {gatedFeature && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-5 p-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-start gap-3 text-amber-200"
              >
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-lg flex-shrink-0">
                  🔒
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-white">Recurso Bloqueado no seu Plano Atual</h4>
                  <p className="text-xs text-amber-300/90 mt-0.5">
                    O módulo <strong>"{gatedFeature.feature}"</strong> requer o <strong>Plano {gatedFeature.requiredPlan}</strong>. Clique em "Fazer Upgrade" no plano correspondente abaixo para liberar imediatamente!
                  </p>
                </div>
              </motion.div>
            )}

            {/* Grid dos 3 Planos */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-6">
              {plans.map(plan => {
                const isCurrent = plan.id === currentTier;
                const isLoading = loadingTier === plan.id;

                return (
                  <div
                    key={plan.id}
                    className={\`rounded-3xl border flex flex-col justify-between transition-all relative overflow-hidden p-5 \${
                      isCurrent
                        ? 'bg-slate-950/90 border-emerald-500/60 shadow-lg shadow-emerald-950/40 ring-1 ring-emerald-500/30'
                        : plan.isPopular
                        ? 'bg-slate-950/80 border-amber-500/50 shadow-xl shadow-amber-950/30'
                        : 'bg-slate-950/50 border-slate-800 hover:border-slate-700'
                    }\`}
                  >
                    {/* Badge de Destaque */}
                    {isCurrent && (
                      <div className="absolute top-0 right-0 bg-emerald-600 text-white text-[10px] font-black px-3 py-1 rounded-bl-xl uppercase tracking-wider">
                        ✓ Plano Atual
                      </div>
                    )}
                    {!isCurrent && plan.isPopular && (
                      <div className="absolute top-0 right-0 bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-[10px] font-black px-3 py-1 rounded-bl-xl uppercase tracking-wider">
                        ★ Mais Escolhido
                      </div>
                    )}

                    <div>
                      {/* Topo do Card */}
                      <div className="flex items-center gap-2 mb-2">
                        <div className={\`w-8 h-8 rounded-xl bg-gradient-to-br \${plan.color} flex items-center justify-center text-white text-sm shadow-md\`}>
                          <i className={\`fa-solid \${plan.icon}\`}></i>
                        </div>
                        <div>
                          <h3 className="font-extrabold text-base text-white">{plan.name}</h3>
                          <span className="text-[10px] text-slate-400 font-medium">{plan.tagline}</span>
                        </div>
                      </div>

                      {/* Preço */}
                      <div className="my-3 pb-3 border-b border-slate-800">
                        <div className="flex items-baseline gap-1">
                          <span className="text-xs text-slate-400 font-bold">R$</span>
                          <span className="text-3xl font-black text-white">{plan.price.toFixed(0)}</span>
                          <span className="text-xs text-slate-400">,00 / mês</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-snug">{plan.desc}</p>
                      </div>

                      {/* Lista de Recursos */}
                      <div className="space-y-2 my-4">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                          Recursos Inclusos:
                        </span>
                        {plan.features.map((feat, fi) => (
                          <div key={fi} className="flex items-start gap-2 text-xs leading-tight">
                            {feat.ok ? (
                              <i className="fa-solid fa-check text-emerald-400 text-[11px] mt-0.5 flex-shrink-0"></i>
                            ) : (
                              <i className="fa-solid fa-lock text-slate-600 text-[10px] mt-0.5 flex-shrink-0"></i>
                            )}
                            <span className={feat.ok ? 'text-slate-200' : 'text-slate-500 line-through'}>
                              {feat.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Botão de Ação */}
                    <div className="mt-5 pt-3 border-t border-slate-800/80">
                      {isCurrent ? (
                        <button
                          disabled
                          className="w-full py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-default"
                        >
                          <i className="fa-solid fa-circle-check"></i>
                          <span>Seu Plano Atual</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => handleSelectPlan(plan.id)}
                          disabled={isLoading}
                          className={\`w-full py-2.5 rounded-xl font-black text-xs transition flex items-center justify-center gap-2 shadow-md active:scale-95 \${
                            plan.isPopular
                              ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 shadow-orange-950/50'
                              : plan.id === 'ENTERPRISE'
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-purple-950/50'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                          }\`}
                        >
                          {isLoading ? (
                            <>
                              <i className="fa-solid fa-circle-notch animate-spin"></i>
                              <span>Atualizando...</span>
                            </>
                          ) : (
                            <>
                              <i className={\`fa-solid \${plan.id === 'START' ? 'fa-arrow-down' : 'fa-bolt'}\`}></i>
                              <span>
                                {plan.id === 'START' ? 'Mudar para Plano Start' : \`Fazer Upgrade para \${plan.name}\`}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                  </div>
                );
              })}
            </div>

            {/* Rodapé Informativo */}
            <div className="mt-6 pt-4 border-t border-slate-800 text-center text-[11px] text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
              <span>💳 Cobrança automática mensal via PIX ou Cartão pelo Asaas Gateway.</span>
              <span className="font-semibold text-slate-400">Suporte técnico incluso em todos os planos.</span>
            </div>

          </motion.div>
        </div>
      );
    }
` + scriptEndTarget;

if (!html.includes(scriptEndTarget)) {
  console.error('scriptEndTarget not found!');
  process.exit(1);
}
html = html.replace(scriptEndTarget, componentsDefinitions);
console.log('11. Component definitions injected successfully');

fs.writeFileSync(targetPath, html, 'utf8');
console.log('ALL PATCHES APPLIED! New length:', html.length);
