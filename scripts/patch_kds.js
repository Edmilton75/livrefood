// Patch KDS: Adicionar estados, tabs e componentes para Cupons, Horários e Trial Banner
const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\restaurant-kds\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Adicionar novos states após "const [zones, setZones] = useState([]);"
const stateAnchor = "const [zones, setZones] = useState([]);";
const newStates = `${stateAnchor}
      const [coupons, setCoupons] = useState([]);
      const [businessHours, setBusinessHours] = useState([]);
      const [isStoreOpen, setIsStoreOpen] = useState(true);`;
src = src.replace(stateAnchor, newStates);

// 2. Adicionar fetches ao loadInitialData - após zonesRes
const fetchAnchor = `fetch(\`/api/\${tenantSlug}/delivery-zones\`)
          ]);`;
const newFetches = `fetch(\`/api/\${tenantSlug}/delivery-zones\`),
            fetch(\`/api/\${tenantSlug}/coupons\`),
            fetch(\`/api/\${tenantSlug}/business-hours\`)
          ]);`;
src = src.replace(fetchAnchor, newFetches);

// 3. Corrigir o destructuring do Promise.all
const destructAnchor = "const [storeRes, ordersRes, driversRes, settleRes, wppRes, zonesRes] = await Promise.all([";
const newDestruct = "const [storeRes, ordersRes, driversRes, settleRes, wppRes, zonesRes, couponsRes, hoursRes] = await Promise.all([";
src = src.replace(destructAnchor, newDestruct);

// 4. Adicionar parsing dos novos dados após zones parsing
const zonesParseAnchor = `if (zonesRes.ok) {
            const zData = await zonesRes.json();
            setZones(Array.isArray(zData) ? zData : []);
          }`;
const newParsing = `if (zonesRes.ok) {
            const zData = await zonesRes.json();
            setZones(Array.isArray(zData) ? zData : []);
          }
          if (couponsRes.ok) {
            const cpData = await couponsRes.json();
            setCoupons(Array.isArray(cpData) ? cpData : []);
          }
          if (hoursRes.ok) {
            const hData = await hoursRes.json();
            if (hData.hours) setBusinessHours(hData.hours);
            if (hData.is_open !== undefined) setIsStoreOpen(hData.is_open === 1);
          }`;
src = src.replace(zonesParseAnchor, newParsing);

// 5. Adicionar novas tabs após o botão "Taxas & Bairros"
const tabAnchor = `              </button>

            </div>

            {/* AÇÕES DA BARRA SUPERIOR */}`;
const newTabs = `              </button>

              <button
                onClick={() => setActiveTab('coupons')}
                className={\`relative px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'coupons' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'coupons' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-ticket text-sm text-emerald-400"></i>
                  <span>Cupons</span>
                </span>
              </button>

              <button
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
              </button>

            </div>

            {/* AÇÕES DA BARRA SUPERIOR */}`;
src = src.replace(tabAnchor, newTabs);

// 6. Adicionar os renders das novas abas antes de </AnimatePresence>
const renderAnchor = `              {activeTab === 'zones' && (
                <ZonesView
                  key="zones"
                  zones={zones}
                  onToggleZone={handleToggleZone}
                  onAddZone={handleAddZone}
                  onDeleteZone={handleDeleteZone}
                  onRainMode={handleRainMode}
                  onRefresh={loadInitialData}
                />
              )}
            </AnimatePresence>`;
const newRenders = `              {activeTab === 'zones' && (
                <ZonesView
                  key="zones"
                  zones={zones}
                  onToggleZone={handleToggleZone}
                  onAddZone={handleAddZone}
                  onDeleteZone={handleDeleteZone}
                  onRainMode={handleRainMode}
                  onRefresh={loadInitialData}
                />
              )}

              {activeTab === 'coupons' && (
                <CouponsView
                  key="coupons"
                  coupons={coupons}
                  tenantSlug={tenantSlug}
                  onRefresh={loadInitialData}
                  showToast={showToast}
                />
              )}

              {activeTab === 'hours' && (
                <BusinessHoursView
                  key="hours"
                  hours={businessHours}
                  isOpen={isStoreOpen}
                  tenantSlug={tenantSlug}
                  onRefresh={loadInitialData}
                  showToast={showToast}
                />
              )}
            </AnimatePresence>`;
src = src.replace(renderAnchor, newRenders);

// 7. Adicionar Trial Banner no topo do App (antes do header)
// Find the first div after the main return
const trialBannerAnchor = `{/* HEADER / NAVEGAÇÃO DO KDS */}`;
const trialBanner = `{/* TRIAL BANNER */}
          {store && store.trial_ends_at && store.subscription_status === 'TRIAL' && (
            <TrialBanner trialEndsAt={store.trial_ends_at} storeName={store.name} slug={tenantSlug} />
          )}

          {/* HEADER / NAVEGAÇÃO DO KDS */}`;
src = src.replace(trialBannerAnchor, trialBanner);

// 8. Adicionar toggle Loja Aberta/Fechada nas ações do header
const actionsAnchor = `{/* Botão de Som / Campainha */}`;
const toggleOpen = `{/* Toggle Loja Aberta/Fechada */}
              <button
                onClick={async () => {
                  await fetch(\`/api/\${tenantSlug}/toggle-open\`, { method: 'PATCH' });
                  setIsStoreOpen(!isStoreOpen);
                  showToast(isStoreOpen ? 'Loja FECHADA' : 'Loja ABERTA', isStoreOpen ? 'error' : 'success');
                }}
                className={\`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition \${
                  isStoreOpen 
                    ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-600/30' 
                    : 'bg-red-600/20 text-red-400 border border-red-500/30 hover:bg-red-600/30'
                }\`}
              >
                <i className={\`fa-solid \${isStoreOpen ? 'fa-store' : 'fa-store-slash'}\`}></i>
                {isStoreOpen ? 'Aberta' : 'Fechada'}
              </button>

              {/* Botão de Som / Campainha */}`;
src = src.replace(actionsAnchor, toggleOpen);

fs.writeFileSync(filePath, src, 'utf8');
console.log('KDS patched! File now has', src.split('\n').length, 'lines');

// Verify
const checks = ['CouponsView', 'BusinessHoursView', 'TrialBanner', 'toggle-open', 'couponsRes', 'hoursRes'];
for (const c of checks) {
  const found = src.includes(c);
  console.log(`  ${found ? '✅' : '❌'} ${c}`);
}
