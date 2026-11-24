const fs = require('fs');
const path = require('path');

const kdsPath = path.join(__dirname, '..', 'restaurant-kds', 'index.html');
const templatePath = path.join(__dirname, 'integrations_view_template.txt');

let content = fs.readFileSync(kdsPath, 'utf8');
const integrationsComponentCode = fs.readFileSync(templatePath, 'utf8');

// 1. Add integrations item to managementItems
const targetItem = `{ id: 'whatsapp', label: 'Histórico WhatsApp', icon: 'fa-whatsapp', color: 'text-emerald-500', isBrand: true, count: (whatsappLogs || []).length, desc: 'Disparos de mensagens automáticas' }`;
const newItem = `{ id: 'whatsapp', label: 'Histórico WhatsApp', icon: 'fa-whatsapp', color: 'text-emerald-500', isBrand: true, count: (whatsappLogs || []).length, desc: 'Disparos de mensagens automáticas' },
        { id: 'integrations', label: 'Integrações & API PDV', icon: 'fa-plug', color: 'text-cyan-400', desc: 'Chaves de API e Webhooks para PDVs externos' }`;

if (!content.includes("'integrations'")) {
  content = content.replace(targetItem, newItem);
  console.log('Added integrations item to managementItems.');
}

// 2. Add IntegrationsView inside AnimatePresence
const targetView = `{activeTab === 'reports' && (
                <ReportsView
                  key="reports"
                  store={store}
                  orders={orders}
                  tenantSlug={tenantSlug}
                  showToast={showToast}
                />
              )}`;

const newViewBlock = `{activeTab === 'reports' && (
                <ReportsView
                  key="reports"
                  store={store}
                  orders={orders}
                  tenantSlug={tenantSlug}
                  showToast={showToast}
                />
              )}

              {activeTab === 'integrations' && (
                <IntegrationsView
                  key="integrations"
                  tenantSlug={tenantSlug}
                  store={store}
                  showToast={showToast}
                />
              )}`;

if (!content.includes("activeTab === 'integrations'")) {
  content = content.replace(targetView, newViewBlock);
  console.log('Mounted IntegrationsView in AnimatePresence.');
}

// 3. Append IntegrationsView component before ReactDOM.createRoot
if (!content.includes('function IntegrationsView')) {
  const targetRender = '    // Renderizar a aplicação';
  if (content.includes(targetRender)) {
    content = content.replace(targetRender, `${integrationsComponentCode}\n\n    // Renderizar a aplicação`);
    console.log('Appended IntegrationsView before ReactDOM.createRoot.');
  } else {
    const fallbackRender = "ReactDOM.createRoot(document.getElementById('root')).render(<App />);";
    content = content.replace(fallbackRender, `${integrationsComponentCode}\n\n    ${fallbackRender}`);
    console.log('Appended IntegrationsView before fallback ReactDOM.createRoot.');
  }
}

fs.writeFileSync(kdsPath, content, 'utf8');
console.log('Successfully patched restaurant-kds/index.html with IntegrationsView!');
