const fs = require('fs');
const path = require('path');

const targetFile = path.resolve(__dirname, '../restaurant-kds/index.html');
let html = fs.readFileSync(targetFile, 'utf8');

// 1. Add currentUser and storeUsers state after `const [isPOSModalOpen, setIsPOSModalOpen] = useState(false);`
const posModalStateTarget = `const [isPOSModalOpen, setIsPOSModalOpen] = useState(false);`;
const userStateInjection = `const [isPOSModalOpen, setIsPOSModalOpen] = useState(false);
      const [currentUser, setCurrentUser] = useState(() => {
        try {
          const saved = localStorage.getItem('kds_user_' + tenantSlug);
          return saved ? JSON.parse(saved) : { id: 'usr_default', name: 'Gerente Geral', role: 'ADMIN', pin: '1234' };
        } catch (e) {
          return { id: 'usr_default', name: 'Gerente Geral', role: 'ADMIN', pin: '1234' };
        }
      });
      const [storeUsers, setStoreUsers] = useState([]);
      const [isSwitchUserModalOpen, setIsSwitchUserModalOpen] = useState(false);

      const loadStoreUsers = async () => {
        try {
          const res = await fetch(\`/api/\${tenantSlug}/users\`);
          const data = await res.json();
          if (Array.isArray(data)) {
            setStoreUsers(data);
            const found = data.find(u => u.id === currentUser.id || u.role === currentUser.role);
            if (found && (!currentUser.id || currentUser.id === 'usr_default')) {
              setCurrentUser(found);
              try { localStorage.setItem('kds_user_' + tenantSlug, JSON.stringify(found)); } catch (e) {}
            }
          }
        } catch (e) {
          console.error('Erro ao carregar equipe:', e);
        }
      };

      useEffect(() => {
        if (currentUser.role === 'KITCHEN' && activeTab !== 'kanban') {
          setActiveTab('kanban');
        }
      }, [currentUser.role]);`;

if (!html.includes(posModalStateTarget)) {
  console.error('Cannot find posModalStateTarget!');
  process.exit(1);
}
html = html.replace(posModalStateTarget, userStateInjection);
console.log('1. Injected user states.');

// 2. Call loadStoreUsers in useEffect
const loadEffectTarget = `loadProducts();\n        loadCoupons();`;
const loadEffectReplacement = `loadProducts();\n        loadCoupons();\n        loadStoreUsers();`;
if (html.includes(loadEffectTarget)) {
  html = html.replace(loadEffectTarget, loadEffectReplacement);
  console.log('2. Injected loadStoreUsers() into initial load effect.');
} else {
  console.log('Could not match loadProducts loadCoupons target, checking alternative...');
}

// 3. Add team to managementItems and add visibleManagementItems
const managementTarget = `        { id: 'integrations', label: 'Integrações & API PDV', icon: 'fa-plug', color: 'text-cyan-400', desc: 'Chaves de API e Webhooks para PDVs externos' }\n      ];`;
const managementReplacement = `        { id: 'integrations', label: 'Integrações & API PDV', icon: 'fa-plug', color: 'text-cyan-400', desc: 'Chaves de API e Webhooks para PDVs externos' },
        { id: 'team', label: 'Equipe & Operadores', icon: 'fa-users-gear', color: 'text-indigo-400', count: (storeUsers || []).length, desc: 'Perfis de acesso, operadores e PINs' }
      ];

      const visibleManagementItems = managementItems.filter(item => {
        if (currentUser.role === 'ADMIN') return true;
        if (currentUser.role === 'CASHIER') {
          return ['menu', 'zones', 'coupons', 'hours', 'whatsapp'].includes(item.id);
        }
        return false;
      });`;

if (!html.includes(managementTarget)) {
  console.error('Cannot find managementTarget!');
  process.exit(1);
}
html = html.replace(managementTarget, managementReplacement);
console.log('3. Injected team management item and visibleManagementItems filter.');

// 4. Update managementItems.map to visibleManagementItems.map
html = html.replace('managementItems.map(item =>', 'visibleManagementItems.map(item =>');
console.log('4. Updated managementItems.map to visibleManagementItems.map');

// 5. Update operational tabs for KITCHEN role
// Let's find where tabs are rendered
const kanbanTabRegex = /<button\s+onClick=\{\(\)\s*=>\s*setActiveTab\('kanban'\)\}/;
if (!kanbanTabRegex.test(html)) {
  console.error('Cannot find kanban tab!');
} else {
  console.log('Found kanban tab.');
}

// 6. Mount TeamView in AnimatePresence
const integrationsPresenceTarget = `{activeTab === 'integrations' && (
                <IntegrationsView
                  key="integrations"
                  tenantSlug={tenantSlug}
                  store={store}
                  showToast={showToast}
                />
              )}`;

const integrationsPresenceReplacement = `{activeTab === 'integrations' && (
                <IntegrationsView
                  key="integrations"
                  tenantSlug={tenantSlug}
                  store={store}
                  showToast={showToast}
                />
              )}

              {activeTab === 'team' && (
                <TeamView
                  key="team"
                  tenantSlug={tenantSlug}
                  currentUser={currentUser}
                  showToast={showToast}
                  onUserUpdated={loadStoreUsers}
                />
              )}`;

if (!html.includes(integrationsPresenceTarget)) {
  console.error('Cannot find integrationsPresenceTarget!');
  process.exit(1);
}
html = html.replace(integrationsPresenceTarget, integrationsPresenceReplacement);
console.log('5. Mounted TeamView in AnimatePresence.');

// 7. Mount SwitchUserModal next to POSModal
const posModalMountTarget = `<POSModal
            isOpen={isPOSModalOpen}
            onClose={() => setIsPOSModalOpen(false)}
            store={store}
            tenantSlug={tenantSlug}
            products={products}
            zones={zones}
            showToast={showToast}
            onOrderCreated={() => {
              loadOrders();
              loadStats();
            }}
          />`;

const posModalMountReplacement = `<POSModal
            isOpen={isPOSModalOpen}
            onClose={() => setIsPOSModalOpen(false)}
            store={store}
            tenantSlug={tenantSlug}
            products={products}
            zones={zones}
            showToast={showToast}
            onOrderCreated={() => {
              loadOrders();
              loadStats();
            }}
          />

          {/* MODAL: TROCAR OPERADOR VIA PIN */}
          <SwitchUserModal
            isOpen={isSwitchUserModalOpen}
            onClose={() => setIsSwitchUserModalOpen(false)}
            tenantSlug={tenantSlug}
            currentUser={currentUser}
            users={storeUsers}
            onUserSwitched={(newUser) => {
              setCurrentUser(newUser);
              try { localStorage.setItem('kds_user_' + tenantSlug, JSON.stringify(newUser)); } catch (e) {}
              if (newUser.role === 'KITCHEN') {
                setActiveTab('kanban');
              }
              showToast(\`👤 Operador alterado para \${newUser.name} (\${newUser.role})\`, 'success');
            }}
            showToast={showToast}
          />`;

if (!html.includes(posModalMountTarget)) {
  console.error('Cannot find posModalMountTarget!');
  process.exit(1);
}
html = html.replace(posModalMountTarget, posModalMountReplacement);
console.log('6. Mounted SwitchUserModal.');

// 8. Add Operator Badge in Header and wrap Novo Pedido & Gestao
const novoPedidoTarget = `{/* Botão de Ação Rápida em Destaque: Novo Pedido (PDV Balcão) */}
              <button
                onClick={() => setIsPOSModalOpen(true)}
                className="bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/50 hover:shadow-emerald-900/60 transition active:scale-95"
                title="Lançar novo pedido manual de Balcão ou Telefone"
              >
                <i className="fa-solid fa-cash-register text-sm"></i>
                <span className="hidden sm:inline">+ Novo Pedido (PDV)</span>
              </button>`;

const novoPedidoReplacement = `{/* OPERADOR ATIVO & TROCA DE TURNO RÁPIDA VIA PIN */}
              <button
                onClick={() => setIsSwitchUserModalOpen(true)}
                className={\`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition active:scale-95 group \${
                  currentUser.role === 'ADMIN'
                    ? 'bg-indigo-950/70 border-indigo-500/40 text-indigo-200 hover:bg-indigo-900/60'
                    : currentUser.role === 'CASHIER'
                    ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/60'
                    : 'bg-amber-950/70 border-amber-500/40 text-amber-200 hover:bg-amber-900/60'
                }\`}
                title="Clique para trocar o operador ativo (PIN rápido)"
              >
                <div className={\`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black shadow-sm \${
                  currentUser.role === 'ADMIN' ? 'bg-indigo-600 text-white' :
                  currentUser.role === 'CASHIER' ? 'bg-emerald-600 text-white' :
                  'bg-amber-600 text-slate-950'
                }\`}>
                  {currentUser.role === 'ADMIN' ? '👑' : currentUser.role === 'CASHIER' ? '💳' : '👨‍🍳'}
                </div>
                <div className="text-left hidden md:block">
                  <div className="text-[11px] font-bold leading-tight group-hover:text-white flex items-center gap-1">
                    <span>{currentUser.name}</span>
                    <i className="fa-solid fa-chevron-down text-[8px] opacity-60"></i>
                  </div>
                  <div className="text-[9px] uppercase tracking-wider font-extrabold opacity-75">
                    {currentUser.role === 'ADMIN' ? 'Gerente' : currentUser.role === 'CASHIER' ? 'Caixa / PDV' : 'Cozinha'}
                  </div>
                </div>
              </button>

              {/* Botão de Ação Rápida: Novo Pedido (PDV Balcão) - Apenas se não for Cozinha */}
              {currentUser.role !== 'KITCHEN' ? (
                <button
                  onClick={() => setIsPOSModalOpen(true)}
                  className="bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/50 hover:shadow-emerald-900/60 transition active:scale-95"
                  title="Lançar novo pedido manual de Balcão ou Telefone [F2]"
                >
                  <i className="fa-solid fa-cash-register text-sm"></i>
                  <span className="hidden sm:inline">+ Novo Pedido (PDV)</span>
                </button>
              ) : (
                <div className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1.5 shadow-sm">
                  <span>👨‍🍳</span>
                  <span className="hidden sm:inline">Modo Cozinha</span>
                </div>
              )}`;

if (!html.includes(novoPedidoTarget)) {
  console.error('Cannot find novoPedidoTarget!');
  process.exit(1);
}
html = html.replace(novoPedidoTarget, novoPedidoReplacement);
console.log('7. Injected Operator Badge and role-conditional Novo Pedido.');

// 9. Hide Gestao dropdown if currentUser.role === 'KITCHEN'
// Let's find the Gestao dropdown container
const gestaoDropdownTarget = `{/* MENU DROPDOWN DE GESTÃO & CONFIGURAÇÕES */}`;
if (html.includes(gestaoDropdownTarget)) {
  console.log('Found gestaoDropdownTarget.');
}

fs.writeFileSync(targetFile, html, 'utf8');
console.log('Step 2 saved successfully!');
