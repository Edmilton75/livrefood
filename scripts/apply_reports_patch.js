const fs = require('fs');
const path = require('path');

const kdsPath = path.join(__dirname, '..', 'restaurant-kds', 'index.html');
const templatePath = path.join(__dirname, 'reports_view_template.txt');

let content = fs.readFileSync(kdsPath, 'utf8');
const reportsComponentCode = fs.readFileSync(templatePath, 'utf8');

// 1. Add header tab button if not already present
if (!content.includes("setActiveTab('reports')")) {
  const targetHeader = `              <button
                onClick={() => setActiveTab('hours')}`;
  
  const newHeaderButton = `              <button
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
                  <i className="fa-solid fa-chart-line text-sm text-emerald-400"></i>
                  <span>Relatórios & DRE</span>
                </span>
              </button>

              <button
                onClick={() => setActiveTab('hours')}`;

  content = content.replace(targetHeader, newHeaderButton);
  console.log('Added Relatórios tab button to header navigation.');
} else {
  console.log('Relatórios tab button already present in header.');
}

// 2. Add activeTab === 'reports' view inside AnimatePresence if not present
if (!content.includes("activeTab === 'reports'")) {
  const targetView = `{activeTab === 'menu' && (
                <MenuView
                  key="menu"
                  products={products}
                  tenantSlug={tenantSlug}
                  onRefresh={loadInitialData}
                  showToast={showToast}
                />
              )}`;

  const newViewBlock = `{activeTab === 'menu' && (
                <MenuView
                  key="menu"
                  products={products}
                  tenantSlug={tenantSlug}
                  onRefresh={loadInitialData}
                  showToast={showToast}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsView
                  key="reports"
                  store={store}
                  orders={orders}
                  tenantSlug={tenantSlug}
                  showToast={showToast}
                />
              )}`;

  content = content.replace(targetView, newViewBlock);
  console.log('Added activeTab === "reports" conditional view block.');
} else {
  console.log('activeTab === "reports" conditional view block already present.');
}

// 3. Insert ReportsView component before ReactDOM.createRoot if not present
if (!content.includes("function ReportsView")) {
  const targetRender = "    // Renderizar a aplicação";
  if (content.includes(targetRender)) {
    content = content.replace(targetRender, `${reportsComponentCode}\n\n    // Renderizar a aplicação`);
    console.log('Appended ReportsView component before ReactDOM.createRoot.');
  } else {
    const fallbackRender = "ReactDOM.createRoot(document.getElementById('root')).render(<App />);";
    content = content.replace(fallbackRender, `${reportsComponentCode}\n\n    ${fallbackRender}`);
    console.log('Appended ReportsView component before fallback ReactDOM.createRoot.');
  }
} else {
  console.log('function ReportsView already present in script.');
}

fs.writeFileSync(kdsPath, content, 'utf8');
console.log('Successfully patched restaurant-kds/index.html with ReportsView!');
