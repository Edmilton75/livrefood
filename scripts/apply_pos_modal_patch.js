const fs = require('fs');
const path = require('path');

const kdsPath = path.join(__dirname, '..', 'restaurant-kds', 'index.html');
const templatePath = path.join(__dirname, 'pos_modal_template.txt');

let content = fs.readFileSync(kdsPath, 'utf8');
const posComponentCode = fs.readFileSync(templatePath, 'utf8');

// 1. Add state and F2 shortcut in App()
const targetState = "const [isManagementOpen, setIsManagementOpen] = useState(false);";
const newState = `const [isManagementOpen, setIsManagementOpen] = useState(false);
      const [isPOSModalOpen, setIsPOSModalOpen] = useState(false);

      useEffect(() => {
        const handleKeyDown = (e) => {
          if (e.key === 'F2') {
            e.preventDefault();
            setIsPOSModalOpen(prev => !prev);
          }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
      }, []);`;

if (!content.includes("const [isPOSModalOpen, setIsPOSModalOpen] = useState(false);")) {
  content = content.replace(targetState, newState);
  console.log('Added isPOSModalOpen state and F2 shortcut listener.');
}

// 2. Wire up the header button to open POSModal
const targetBtn = `              {/* Botão de Destaque: Novo Pedido (PDV Balcão) */}
              <button
                onClick={() => {
                  showToast('🚀 Módulo Frente de Caixa PDV Rápido em ativação...', 'info');
                }}`;

const newBtn = `              {/* Botão de Destaque: Novo Pedido (PDV Balcão) */}
              <button
                onClick={() => setIsPOSModalOpen(true)}`;

if (content.includes("showToast('🚀 Módulo Frente de Caixa PDV Rápido em ativação...', 'info');")) {
  content = content.replace(
    /onClick=\{\(\) => \{\s*showToast\('[^']+', 'info'\);\s*\}\}/,
    "onClick={() => setIsPOSModalOpen(true)}"
  );
  console.log('Updated header button to open POSModal.');
}

// 3. Render <POSModal /> inside modals area
const targetModalMount = `{/* MODAL: ASSINATURA SAAS RECORRENTE (ASAAS) */}`;
const newModalJSX = `{/* MODAL: FRENTE DE CAIXA PDV (BALCÃO, TELEFONE E MESAS) */}
          <POSModal
            isOpen={isPOSModalOpen}
            onClose={() => setIsPOSModalOpen(false)}
            store={store}
            tenantSlug={tenantSlug}
            products={products}
            zones={zones}
            showToast={showToast}
            onOrderCreated={(newOrder) => {
              loadInitialData();
            }}
            onPrintOrder={(order) => {
              setPrintOrder(order);
            }}
          />

          {/* MODAL: ASSINATURA SAAS RECORRENTE (ASAAS) */}`;

if (!content.includes("<POSModal")) {
  content = content.replace(targetModalMount, newModalJSX);
  console.log('Mounted <POSModal /> in modals section.');
}

// 4. Append POSModal component before ReactDOM.createRoot
if (!content.includes("function POSModal")) {
  const targetRender = "    // Renderizar a aplicação";
  if (content.includes(targetRender)) {
    content = content.replace(targetRender, `${posComponentCode}\n\n    // Renderizar a aplicação`);
    console.log('Appended POSModal component before ReactDOM.createRoot.');
  } else {
    const fallbackRender = "ReactDOM.createRoot(document.getElementById('root')).render(<App />);";
    content = content.replace(fallbackRender, `${posComponentCode}\n\n    ${fallbackRender}`);
    console.log('Appended POSModal component before fallback ReactDOM.createRoot.');
  }
}

fs.writeFileSync(kdsPath, content, 'utf8');
console.log('Successfully patched restaurant-kds/index.html with POS Frente de Caixa!');
