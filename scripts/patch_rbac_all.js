const fs = require('fs');
const path = require('path');

const targetFile = path.resolve(__dirname, '../restaurant-kds/index.html');
let html = fs.readFileSync(targetFile, 'utf8');

console.log('Starting comprehensive RBAC patch on index.html...');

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

if (!html.includes('const [currentUser, setCurrentUser]')) {
  if (!html.includes(posModalStateTarget)) {
    console.error('ERROR: Cannot find posModalStateTarget!');
    process.exit(1);
  }
  html = html.replace(posModalStateTarget, userStateInjection);
  console.log('✓ 1. User state injected.');
} else {
  console.log('✓ 1. User state already present.');
}

// 2. Call loadStoreUsers in loadInitialData
const productsResTarget = `if (productsRes && productsRes.ok) {\n            const pData = await productsRes.json();\n            setProducts(Array.isArray(pData) ? pData : []);\n          }`;
const productsResReplacement = `if (productsRes && productsRes.ok) {\n            const pData = await productsRes.json();\n            setProducts(Array.isArray(pData) ? pData : []);\n          }\n          loadStoreUsers();`;

if (!html.includes('loadStoreUsers();')) {
  if (!html.includes(productsResTarget)) {
    console.error('ERROR: Cannot find productsResTarget!');
    process.exit(1);
  }
  html = html.replace(productsResTarget, productsResReplacement);
  console.log('✓ 2. loadStoreUsers() added to loadInitialData.');
} else {
  console.log('✓ 2. loadStoreUsers() already in loadInitialData.');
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

if (!html.includes('visibleManagementItems')) {
  if (!html.includes(managementTarget)) {
    console.error('ERROR: Cannot find managementTarget!');
    process.exit(1);
  }
  html = html.replace(managementTarget, managementReplacement);
  console.log('✓ 3. team management item and visibleManagementItems filter added.');
} else {
  console.log('✓ 3. visibleManagementItems already present.');
}

// 4. Update managementItems.map to visibleManagementItems.map
if (html.includes('managementItems.map(item =>')) {
  html = html.replace('managementItems.map(item =>', 'visibleManagementItems.map(item =>');
  console.log('✓ 4. managementItems.map updated to visibleManagementItems.map.');
} else {
  console.log('✓ 4. visibleManagementItems.map already mapped.');
}

// 5. Wrap operational tabs 2, 3, 4 with role condition if not already wrapped
if (!html.includes('currentUser.role !== \'KITCHEN\' && (\n                <>\n                  {/* 2. Mapa de Despacho */}')) {
  const tabsStartTarget = `{/* 2. Mapa de Despacho */}`;
  const tabsEndTarget = `{/* 4. Acerto da Noite */}`;

  const tabsStartIndex = html.indexOf(tabsStartTarget);
  const acertoIndex = html.indexOf(tabsEndTarget);
  const acertoButtonEndIndex = html.indexOf('</button>', acertoIndex) + 9;

  if (tabsStartIndex !== -1 && acertoIndex !== -1) {
    const tabsToWrap = html.slice(tabsStartIndex, acertoButtonEndIndex);
    const wrappedTabs = `{currentUser.role !== 'KITCHEN' && (\n                <>\n                  ` + tabsToWrap + `\n                </>\n              )}`;
    html = html.slice(0, tabsStartIndex) + wrappedTabs + html.slice(acertoButtonEndIndex);
    console.log('✓ 5. Wrapped operational tabs 2, 3, 4 with role condition.');
  }
} else {
  console.log('✓ 5. Operational tabs already wrapped.');
}

// 6. Wrap Gestão dropdown and divisor with role condition if not already wrapped
if (!html.includes('currentUser.role !== \'KITCHEN\' && (\n              <>\n                {/* DIVISOR SUTIL */}')) {
  const divisorTarget = `{/* DIVISOR SUTIL */}`;
  const gestaoEndTarget = `</AnimatePresence>\n              </div>`;
  const divisorIndex = html.indexOf(divisorTarget);
  const gestaoEndIndex = html.indexOf(gestaoEndTarget, divisorIndex) + gestaoEndTarget.length;

  if (divisorIndex !== -1 && gestaoEndIndex !== -1) {
    const gestaoToWrap = html.slice(divisorIndex, gestaoEndIndex);
    const wrappedGestao = `{currentUser.role !== 'KITCHEN' && (\n              <>\n                ` + gestaoToWrap + `\n              </>\n            )}`;
    html = html.slice(0, divisorIndex) + wrappedGestao + html.slice(gestaoEndIndex);
    console.log('✓ 6. Wrapped Gestão dropdown and divisor with role condition.');
  }
} else {
  console.log('✓ 6. Gestão dropdown already wrapped.');
}

// 7. Inject Operator Badge & conditional Novo Pedido in Header
const novoPedidoTarget = `{/* Botão de Destaque: Novo Pedido (PDV Balcão) */}
              <button
                onClick={() => setIsPOSModalOpen(true)}
                className="bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/50 hover:shadow-emerald-900/60 transition active:scale-95"
                title="Lançar novo pedido manual de Balcão ou Telefone"
              >
                <i className="fa-solid fa-cash-register text-sm"></i>
                <span className="hidden sm:inline">+ Novo Pedido (PDV)</span>
              </button>`;

const novoPedidoReplacement = `{/* BADGE OPERADOR ATIVO & TROCA DE TURNO RÁPIDA VIA PIN */}
              <button
                id="btn-switch-operator"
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

              {/* Botão de Ação Rápida: Novo Pedido (PDV Balcão) - Oculto na Cozinha */}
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
                  <span className="hidden sm:inline">Modo Cozinha Ativo</span>
                </div>
              )}`;

if (html.includes(novoPedidoTarget)) {
  html = html.replace(novoPedidoTarget, novoPedidoReplacement);
  console.log('✓ 7. Operator badge and conditional PDV button injected.');
} else {
  console.log('✓ 7. Operator badge already present or target changed.');
}

// 8. Mount TeamView in AnimatePresence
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

if (!html.includes('key="team"')) {
  if (!html.includes(integrationsPresenceTarget)) {
    console.error('ERROR: Cannot find integrationsPresenceTarget!');
    process.exit(1);
  }
  html = html.replace(integrationsPresenceTarget, integrationsPresenceReplacement);
  console.log('✓ 8. TeamView mounted in AnimatePresence.');
} else {
  console.log('✓ 8. TeamView already mounted.');
}

// 9. Mount SwitchUserModal right after POSModal
const posModalEndTarget = `onPrintOrder={(order) => {\n              setPrintOrder(order);\n            }}\n          />`;
const posModalReplacement = `onPrintOrder={(order) => {\n              setPrintOrder(order);\n            }}\n          />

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

if (!html.includes('<SwitchUserModal')) {
  if (!html.includes(posModalEndTarget)) {
    console.error('ERROR: Cannot find posModalEndTarget!');
    process.exit(1);
  }
  html = html.replace(posModalEndTarget, posModalReplacement);
  console.log('✓ 9. SwitchUserModal mounted.');
} else {
  console.log('✓ 9. SwitchUserModal already mounted.');
}

fs.writeFileSync(targetFile, html, 'utf8');
console.log('🎉 ALL RBAC PATCHES APPLIED AND SAVED SUCCESSFULLY!');
