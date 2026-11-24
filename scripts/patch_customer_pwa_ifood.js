const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\customer-pwa\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Adicionar estados de autenticação do cliente no App
const stateAnchor = "const [isSuccessOpen, setIsSuccessOpen] = useState(false);";
const stateNew = `${stateAnchor}

      // Estado do Cliente Autenticado por Telefone
      const [customer, setCustomer] = useState(() => {
        try { return JSON.parse(localStorage.getItem('customer_auth')) || null; } catch (e) { return null; }
      });
      const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

      // Função para deslogar cliente
      const handleCustomerLogout = () => {
        try { localStorage.removeItem('customer_auth'); } catch (e) {}
        setCustomer(null);
      };`;

if (!src.includes('const [customer, setCustomer]')) {
  src = src.replace(stateAnchor, stateNew);
}

// 2. Atualizar o Header com botão de Login do Cliente
const headerButtonsAnchor = `{/* Botão Meus Pedidos */}
              <motion.button 
                whileTap={{ scale: 0.95 }}
                onClick={() => setIsHistoryOpen(true)}
                className="bg-white/95 backdrop-blur text-red-600 px-3 py-1.5 rounded-xl text-xs font-bold shadow-md hover:bg-white flex items-center gap-1.5 transition"
              >
                <i className="fa-solid fa-clock-rotate-left"></i>
                <span>Pedidos</span>
              </motion.button>`;

const headerButtonsNew = `{/* Botões do Topo: Perfil/Login do Cliente e Meus Pedidos */}
              <div className="flex items-center gap-2">
                <motion.button 
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setIsAuthModalOpen(true)}
                  className="bg-white/95 backdrop-blur text-slate-800 px-3 py-1.5 rounded-xl text-xs font-bold shadow-md hover:bg-white flex items-center gap-1.5 transition border border-gray-100"
                  title={customer ? \`Conectado como \${customer.name}\` : 'Entrar com Celular'}
                >
                  <i className="fa-solid fa-user text-red-600"></i>
                  <span>{customer ? (customer.name.split(' ')[0] || 'Perfil') : 'Entrar'}</span>
                </motion.button>

                <motion.button 
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setIsHistoryOpen(true)}
                  className="bg-white/95 backdrop-blur text-red-600 px-3 py-1.5 rounded-xl text-xs font-bold shadow-md hover:bg-white flex items-center gap-1.5 transition"
                >
                  <i className="fa-solid fa-clock-rotate-left"></i>
                  <span>Pedidos</span>
                </motion.button>
              </div>`;

src = src.replace(headerButtonsAnchor, headerButtonsNew);

// 3. Passar customer para CartDrawer no JSX
src = src.replace(
  '<CartDrawer \n                tenantSlug={tenantSlug}',
  '<CartDrawer \n                customer={customer}\n                tenantSlug={tenantSlug}'
);
src = src.replace(
  '<CartDrawer \r\n                tenantSlug={tenantSlug}',
  '<CartDrawer \r\n                customer={customer}\r\n                tenantSlug={tenantSlug}'
);

// 4. No CartDrawer, receber customer e usar como valor inicial de name e phone
const cartDrawerAnchor = `function CartDrawer({ 
      tenantSlug,`;
const cartDrawerNew = `function CartDrawer({ 
      customer,
      tenantSlug,`;
src = src.replace(cartDrawerAnchor, cartDrawerNew);

const cartInputsAnchor = `      const [name, setName] = useState('');
      const [phone, setPhone] = useState('');`;
const cartInputsNew = `      const [name, setName] = useState(() => customer?.name || '');
      const [phone, setPhone] = useState(() => customer?.phone || '');`;
src = src.replace(cartInputsAnchor, cartInputsNew);

// 5. Inserir o CustomerAuthModal no JSX do App
const modalAnchor = `{/* MODAL DE STATUS DO PEDIDO / CÓDIGO PIN */}`;
const modalNew = `{/* MODAL DE LOGIN COM TELEFONE (SMS / WHATSAPP FAKE) */}
          <AnimatePresence>
            {isAuthModalOpen && (
              <CustomerAuthModal
                tenantSlug={tenantSlug}
                customer={customer}
                onLogout={handleCustomerLogout}
                onClose={() => setIsAuthModalOpen(false)}
                onSuccess={(cust) => {
                  setCustomer(cust);
                  setIsAuthModalOpen(false);
                  // Carrega pedidos vinculados a este telefone
                  fetch(\`/api/\${tenantSlug}/customer/orders?phone=\${cust.phone}\`)
                    .then(r => r.json())
                    .then(data => {
                      if (Array.isArray(data) && data.length > 0) {
                        try {
                          localStorage.setItem(\`orders_\${tenantSlug}\`, JSON.stringify(data));
                        } catch (e) {}
                        const pending = data.find(o => o.status !== 'DELIVERED');
                        if (pending) setActiveOrder(pending);
                      }
                    }).catch(() => {});
                }}
              />
            )}
          </AnimatePresence>

          {/* MODAL DE STATUS DO PEDIDO / CÓDIGO PIN */}`;

if (!src.includes('CustomerAuthModal')) {
  src = src.replace(modalAnchor, modalNew);
}

// 6. Substituir OrderStatusModal pela versão moderna IFoodTrackingModal e adicionar o componente CustomerAuthModal
const oldStatusModalAnchor = `    // Componente: Modal de Status do Pedido com Linha do Tempo e PIN
    function OrderStatusModal({ order, onClose }) {`;

const newCustomerComponents = `    // Componente: Modal de Autenticação do Cliente via Telefone / WhatsApp com Código Fake
    function CustomerAuthModal({ tenantSlug, customer, onLogout, onClose, onSuccess }) {
      const [step, setStep] = useState(1); // 1 = Digitar telefone, 2 = Digitar código fake
      const [phone, setPhone] = useState(customer?.phone || '');
      const [name, setName] = useState(customer?.name || '');
      const [code, setCode] = useState('');
      const [testCodeHint, setTestCodeHint] = useState('1234');
      const [error, setError] = useState('');
      const [loading, setLoading] = useState(false);

      // Preencher telefone de teste em 1 clique
      const handleFillTestPhone = () => {
        setPhone('11987654321');
        setName('Dr. Fernando Vasconcelos');
        setError('');
      };

      // Enviar código fake
      const handleSendCode = async (e) => {
        e?.preventDefault();
        const cleanPhone = phone.replace(/\\D/g, '');
        if (!cleanPhone || cleanPhone.length < 8) {
          setError('Digite um número de telefone celular válido.');
          return;
        }

        setLoading(true);
        setError('');
        try {
          const res = await fetch('/api/customer/send-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: cleanPhone, name })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            setTestCodeHint(data.testCode || '1234');
            setStep(2);
          } else {
            setError(data.error || 'Erro ao enviar código.');
          }
        } catch (err) {
          setError('Erro de conexão com o servidor.');
        } finally {
          setLoading(false);
        }
      };

      // Verificar código fake
      const handleVerifyCode = async (e) => {
        e?.preventDefault();
        const cleanPhone = phone.replace(/\\D/g, '');
        if (!code || code.trim().length !== 4) {
          setError('Digite o código de 4 dígitos.');
          return;
        }

        setLoading(true);
        setError('');
        try {
          const res = await fetch('/api/customer/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: cleanPhone, code: code.trim(), name })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            try {
              localStorage.setItem('customer_auth', JSON.stringify(data.customer));
            } catch (e) {}
            onSuccess(data.customer);
          } else {
            setError(data.error || 'Código incorreto. Use 1234.');
          }
        } catch (err) {
          setError('Erro de conexão ao verificar código.');
        } finally {
          setLoading(false);
        }
      };

      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-gray-900 relative"
          >
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-red-100 text-red-600 flex items-center justify-center text-sm font-black">
                  📱
                </div>
                <h3 className="font-extrabold text-base text-gray-900">
                  {customer ? 'Sua Conta de Cliente' : step === 1 ? 'Entrar com Celular' : 'Código de Verificação'}
                </h3>
              </div>
              <button onClick={onClose} className="w-7 h-7 rounded-full bg-gray-100 text-gray-400 hover:text-gray-700 flex items-center justify-center text-xs">
                ✕
              </button>
            </div>

            {/* SE JÁ ESTIVER LOGADO: TELA DE PERFIL */}
            {customer ? (
              <div className="space-y-4 text-center">
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-red-600 to-orange-500 text-white flex items-center justify-center text-2xl font-black mx-auto shadow-md">
                  {customer.name ? customer.name.charAt(0).toUpperCase() : 'U'}
                </div>
                <div>
                  <h4 className="font-black text-lg text-gray-900">{customer.name}</h4>
                  <p className="text-xs text-gray-500 font-medium mt-0.5">{customer.phone}</p>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 text-left">
                  <i className="fa-solid fa-circle-check text-emerald-600 text-sm"></i>
                  <span>Seus pedidos e endereço ficam salvos para pedir mais rápido!</span>
                </div>
                <div className="pt-2 flex gap-2">
                  <button
                    onClick={() => {
                      onClose();
                      window.location.reload();
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-gray-900 text-white text-xs font-bold hover:bg-gray-800 transition"
                  >
                    Ver Pedidos
                  </button>
                  <button
                    onClick={() => {
                      onLogout();
                      onClose();
                    }}
                    className="px-4 py-2.5 rounded-xl border border-red-200 text-red-600 text-xs font-bold hover:bg-red-50 transition"
                  >
                    Sair
                  </button>
                </div>
              </div>
            ) : step === 1 ? (
              /* PASSO 1: INFORMAR TELEFONE E NOME */
              <form onSubmit={handleSendCode} className="space-y-4">
                <p className="text-xs text-gray-500 leading-relaxed">
                  Acompanhe seus pedidos em tempo real estilo iFood e agilize o preenchimento na sacola.
                </p>

                {/* Botão de Preenchimento Rápido de Demonstração */}
                <button
                  type="button"
                  onClick={handleFillTestPhone}
                  className="w-full py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <span>⚡ Usar Telefone de Teste (11 98765-4321)</span>
                </button>

                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Seu Nome Completo:</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Ex: Dr. Fernando Vasconcelos"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">WhatsApp / Celular com DDD:</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="(11) 98765-4321"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500"
                  />
                </div>

                {error && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs font-medium">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs shadow-md shadow-red-950/20 transition flex items-center justify-center gap-2"
                >
                  {loading ? 'Enviando Código...' : 'Enviar Código por SMS / WhatsApp'}
                </button>
              </form>
            ) : (
              /* PASSO 2: DIGITAR CÓDIGO FAKE (1234) */
              <form onSubmit={handleVerifyCode} className="space-y-4">
                <div className="text-center">
                  <p className="text-xs text-gray-500">
                    Enviamos um código de 4 dígitos para:
                  </p>
                  <strong className="text-sm text-gray-900 block mt-0.5">{phone}</strong>
                </div>

                {/* Box de Teste / Código Fake */}
                <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-300 text-center shadow-inner">
                  <span className="text-[10px] text-amber-800 font-extrabold uppercase tracking-wider block">
                    🧪 Ambiente de Teste / Demonstração:
                  </span>
                  <div className="text-2xl font-black text-amber-900 tracking-widest my-1">
                    {testCodeHint}
                  </div>
                  <button
                    type="button"
                    onClick={() => { setCode(testCodeHint); setError(''); }}
                    className="text-[11px] text-amber-700 font-bold underline hover:text-amber-900 transition"
                  >
                    Clique aqui para preencher 1234 automaticamente
                  </button>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1 text-center">Código de 4 Dígitos:</label>
                  <input
                    type="text"
                    maxLength={4}
                    autoFocus
                    required
                    value={code}
                    onChange={e => setCode(e.target.value.replace(/\\D/g, ''))}
                    placeholder="1234"
                    className="w-36 mx-auto text-center tracking-[12px] font-black text-xl px-3 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 block"
                  />
                </div>

                {error && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs font-medium text-center">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md shadow-emerald-950/20 transition flex items-center justify-center gap-2"
                >
                  {loading ? 'Validando...' : 'Confirmar e Entrar'}
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => { setStep(1); setError(''); }}
                    className="text-xs text-gray-500 hover:text-gray-800 font-semibold underline"
                  >
                    Alterar número de telefone
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      );
    }

    // Componente: Modal de Status do Pedido estilo iFood com Linha do Tempo, Estimativa e PIN
    function OrderStatusModal({ order, onClose }) {
      const [tracking, setTracking] = useState(null);

      // Carregar estimativa atualizada da API
      useEffect(() => {
        if (!order || !order.id) return;
        fetch(\`/api/\${order.tenant_slug || 'bella-italia'}/orders/\${order.id}/track\`)
          .then(r => r.json())
          .then(data => {
            if (data && !data.error) setTracking(data);
          })
          .catch(() => {});
      }, [order?.id, order?.status]);

      const currentOrder = tracking || order;
      const status = currentOrder.status || 'NEW';

      // Cálculo de Estimativa iFood (30-45 min a partir do created_at)
      const createdAt = new Date(currentOrder.created_at || Date.now());
      const estMin = new Date(createdAt.getTime() + 30 * 60000);
      const estMax = new Date(createdAt.getTime() + 45 * 60000);
      const fmtTime = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const estWindow = currentOrder.estimated_delivery_window || \`\${fmtTime(estMin)} - \${fmtTime(estMax)}\`;

      // Etapas da Barra de Progresso iFood
      const steps = [
        { key: 'NEW', label: 'Confirmado', icon: 'fa-check' },
        { key: 'PREPARING', label: 'Na Cozinha', icon: 'fa-fire-burner' },
        { key: 'IN_TRANSIT', label: 'A Caminho', icon: 'fa-motorcycle' },
        { key: 'DELIVERED', label: 'Entregue', icon: 'fa-box-open' }
      ];

      const getStepIndex = (st) => {
        if (st === 'NEW') return 0;
        if (st === 'PREPARING' || st === 'READY_FOR_PICKUP') return 1;
        if (st === 'IN_TRANSIT') return 2;
        if (st === 'DELIVERED') return 3;
        return 0;
      };

      const currentStepIdx = getStepIndex(status);

      return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm">
          <motion.div 
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 50, opacity: 0 }}
            className="bg-slate-50 w-full max-w-md rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto shadow-2xl border border-gray-200 text-gray-900 flex flex-col"
          >
            {/* TOPO COM BOTÃO VOLTAR E STATUS AO VIVO */}
            <div className="p-4 bg-white border-b border-gray-100 flex items-center justify-between sticky top-0 z-20 shadow-sm">
              <button 
                onClick={onClose}
                className="flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-gray-900 transition"
              >
                <i className="fa-solid fa-arrow-left"></i>
                <span>Voltar ao Cardápio</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-xs font-extrabold text-emerald-700 tracking-wide">AO VIVO</span>
              </div>
            </div>

            <div className="p-5 space-y-4">
              
              {/* CARD HERO iFOOD: PREVISÃO DE ENTREGA */}
              <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm text-center">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-red-50 text-red-600 text-xl mb-2">
                  <i className="fa-solid fa-clock animate-pulse"></i>
                </div>
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider block">Previsão de Entrega:</span>
                <div className="text-2xl font-black text-gray-900 tracking-tight my-1">
                  Hoje, {estWindow}
                </div>
                <p className="text-xs text-gray-500 font-medium">
                  {status === 'DELIVERED' 
                    ? '🎉 Pedido entregue! Bom apetite!' 
                    : status === 'IN_TRANSIT'
                    ? '🛵 O entregador está na rota do seu endereço!'
                    : status === 'PREPARING'
                    ? '👨‍🍳 A cozinha está finalizando seu pedido...'
                    : '⏱️ Pedido recebido e confirmado pela cozinha.'}
                </p>

                {/* BARRA DE PROGRESSO VISUAL DE 4 ETAPAS ESTILO IFOOD */}
                <div className="mt-6 pt-4 border-t border-gray-100">
                  <div className="flex items-center justify-between relative">
                    <div className="absolute top-4 left-6 right-6 h-1 bg-gray-200 -z-0">
                      <div 
                        className="h-full bg-emerald-500 transition-all duration-500" 
                        style={{ width: \`\${(currentStepIdx / 3) * 100}%\` }}
                      ></div>
                    </div>

                    {steps.map((st, i) => {
                      const isPastOrCurrent = i <= currentStepIdx;
                      const isCurrent = i === currentStepIdx;
                      return (
                        <div key={st.key} className="flex flex-col items-center z-10">
                          <div className={\`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition shadow-sm \${
                            isCurrent
                              ? 'bg-red-600 text-white ring-4 ring-red-100'
                              : isPastOrCurrent
                              ? 'bg-emerald-500 text-white'
                              : 'bg-white border-2 border-gray-300 text-gray-400'
                          }\`}>
                            <i className={\`fa-solid \${st.icon}\`}></i>
                          </div>
                          <span className={\`text-[10px] font-bold mt-1.5 \${
                            isCurrent ? 'text-red-600 font-black' : isPastOrCurrent ? 'text-emerald-700' : 'text-gray-400'
                          }\`}>
                            {st.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* CARD DESTAQUE: CÓDIGO PIN DE ENTREGA (CONFERÊNCIA OBRIGATÓRIA) */}
              {currentOrder.delivery_mode !== 'PICKUP' && currentOrder.pin_code && (
                <div className="bg-gradient-to-br from-amber-500/10 via-orange-500/10 to-red-500/10 p-5 rounded-3xl border-2 border-dashed border-amber-400 shadow-sm text-center">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-black text-amber-800 uppercase tracking-wider mb-1">
                    <i className="fa-solid fa-key"></i>
                    <span>Código de Confirmação (PIN)</span>
                  </div>
                  <div className="text-4xl font-black text-slate-900 tracking-[8px] my-1 font-mono">
                    {currentOrder.pin_code}
                  </div>
                  <p className="text-[11px] text-amber-900/80 font-semibold max-w-xs mx-auto">
                    Diga este código de 4 números ao entregador na entrega para liberar seu pacote com segurança.
                  </p>
                </div>
              )}

              {/* CARD DO ENTREGADOR (QUANDO EM TRÂNSITO) */}
              {status === 'IN_TRANSIT' && (
                <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center text-xl shadow-md">
                      🛵
                    </div>
                    <div>
                      <span className="text-[10px] font-extrabold text-blue-600 uppercase tracking-wider block">Entregador a Caminho:</span>
                      <strong className="text-sm font-black text-gray-900">{currentOrder.driver?.name || currentOrder.driver_name || 'Carlos Eduardo'}</strong>
                      <p className="text-[11px] text-gray-500">{currentOrder.driver?.vehicle || 'Moto Honda Fan 160'}</p>
                    </div>
                  </div>
                  {currentOrder.driver?.phone && (
                    <a
                      href={\`tel:\${currentOrder.driver.phone}\`}
                      className="px-3 py-2 rounded-xl bg-gray-100 text-gray-800 font-bold text-xs hover:bg-gray-200 transition"
                    >
                      Ligar
                    </a>
                  )}
                </div>
              )}

              {/* CARD DETALHES DO PEDIDO & ENDEREÇO */}
              <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm space-y-3 text-xs">
                <div className="flex justify-between items-center border-b border-gray-100 pb-2.5">
                  <span className="font-extrabold text-sm text-gray-900">
                    Pedido #{currentOrder.order_number || currentOrder.id.slice(-4)}
                  </span>
                  <span className={\`px-2.5 py-1 rounded-full font-black text-[10px] uppercase \${
                    status === 'DELIVERED' ? 'bg-emerald-100 text-emerald-800' :
                    status === 'IN_TRANSIT' ? 'bg-blue-100 text-blue-800' :
                    'bg-amber-100 text-amber-800'
                  }\`}>
                    {currentOrder.delivery_mode === 'PICKUP' ? 'Retirada no Balcão' : 'Entrega em Casa'}
                  </span>
                </div>

                <div className="space-y-1.5 text-gray-600">
                  <p><strong>Cliente:</strong> {currentOrder.customer_name}</p>
                  <p><strong>Telefone:</strong> {currentOrder.customer_phone}</p>
                  {currentOrder.delivery_mode !== 'PICKUP' && (
                    <p><strong>Endereço:</strong> {currentOrder.customer_address} - {currentOrder.neighborhood}</p>
                  )}
                  <p><strong>Pagamento:</strong> {currentOrder.payment_method} ({currentOrder.payment_status === 'PAID' ? 'Pago Online' : 'Pagar na Entrega'})</p>
                </div>

                {/* ITENS DO PEDIDO COM ADICIONAIS */}
                <div className="pt-2 border-t border-gray-100 space-y-2">
                  <span className="font-black text-gray-800 block text-[11px] uppercase tracking-wider">Itens:</span>
                  {currentOrder.items && currentOrder.items.map((it, idx) => (
                    <div key={idx} className="bg-gray-50 p-2.5 rounded-xl border border-gray-100">
                      <div className="flex justify-between font-bold text-gray-900">
                        <span>{it.qty}x {it.name}</span>
                        <span>R$ {(it.price * it.qty).toFixed(2).replace('.', ',')}</span>
                      </div>
                      {it.selectedOptions && it.selectedOptions.length > 0 && (
                        <div className="text-[10px] text-amber-700 mt-1 pl-2 font-medium">
                          {it.selectedOptions.map((opt, oi) => (
                            <div key={oi}>• {typeof opt === 'string' ? opt : \`\${opt.name || opt.label}\${opt.price > 0 ? \` (+R$ \${opt.price.toFixed(2)})\` : ''}\`}</div>
                          ))}
                        </div>
                      )}
                      {it.notes && (
                        <div className="text-[10px] text-gray-500 italic mt-0.5 pl-2">Obs: {it.notes}</div>
                      )}
                    </div>
                  ))}
                </div>

                {/* RESUMO FINANCEIRO */}
                <div className="pt-2 border-t border-gray-100 space-y-1 text-gray-600">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span>R$ {currentOrder.subtotal?.toFixed(2).replace('.', ',')}</span>
                  </div>
                  {currentOrder.delivery_mode !== 'PICKUP' && (
                    <div className="flex justify-between">
                      <span>Taxa de Entrega:</span>
                      <span>R$ {currentOrder.delivery_fee?.toFixed(2).replace('.', ',')}</span>
                    </div>
                  )}
                  {currentOrder.discount > 0 && (
                    <div className="flex justify-between font-bold text-emerald-600">
                      <span>Desconto ({currentOrder.coupon_code || 'Cupom'}):</span>
                      <span>- R$ {currentOrder.discount.toFixed(2).replace('.', ',')}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-black text-base text-gray-900 pt-1 border-t border-gray-200">
                    <span>Total:</span>
                    <span>R$ {currentOrder.total?.toFixed(2).replace('.', ',')}</span>
                  </div>
                </div>

              </div>

              {/* BOTÃO SUPORTE WHATSAPP */}
              <a
                href={\`https://wa.me/5511999999999?text=Ol%C3%A1%2C%20gostaria%20de%20informa%C3%A7%C3%B5es%20sobre%20o%20meu%20pedido%20%23\${currentOrder.order_number || currentOrder.id.slice(-4)}\`}
                target="_blank"
                rel="noreferrer"
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-2"
              >
                <i className="fa-brands fa-whatsapp text-sm"></i>
                <span>Falar com o Restaurante no WhatsApp</span>
              </a>

            </div>
          </motion.div>
        </div>
      );
    }`;

// Substitui a declaração do antigo OrderStatusModal
src = src.replace(oldStatusModalAnchor, newCustomerComponents);

fs.writeFileSync(filePath, src, 'utf8');
console.log('customer-pwa/index.html patched with Customer Phone Auth & iFood Tracking view!');
