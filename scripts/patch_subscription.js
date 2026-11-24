const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\restaurant-kds\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Adicionar state isSubModalOpen no App
const stateAnchor = "const [isStoreOpen, setIsStoreOpen] = useState(true);";
const stateNew = `${stateAnchor}
      const [isSubModalOpen, setIsSubModalOpen] = useState(false);`;
src = src.replace(stateAnchor, stateNew);

// 2. Ouvir evento SUBSCRIPTION_ACTIVATED no SSE
const sseAnchor = `if (payload.type === 'ZONE_UPDATED' || payload.type === 'ZONE_DELETED') {
              loadInitialData();
            }`;
const sseNew = `${sseAnchor}

            if (payload.type === 'SUBSCRIPTION_ACTIVATED') {
              loadInitialData();
              if (window.confetti) {
                window.confetti({ particleCount: 150, spread: 90, origin: { y: 0.5 } });
              }
              showToast('🎉 Parabéns! Sua loja agora é PLANO PRO!', 'success');
            }`;
src = src.replace(sseAnchor, sseNew);

// 3. Atualizar a chamada do TrialBanner para passar onOpenSubscription e remover a restrição de dias
const trialBannerCallAnchor = `<TrialBanner trialEndsAt={store.trial_ends_at} storeName={store.name} slug={tenantSlug} />`;
const trialBannerCallNew = `<TrialBanner 
              trialEndsAt={store.trial_ends_at} 
              storeName={store.name} 
              slug={tenantSlug} 
              onOpenSubscription={() => setIsSubModalOpen(true)}
            />`;
src = src.replace(trialBannerCallAnchor, trialBannerCallNew);

// 4. Adicionar botão de Plano PRO no header (ao lado de Loja Aberta/Fechada)
const headerPlanBtnAnchor = `{/* Toggle Loja Aberta/Fechada */}`;
const headerPlanBtn = `{/* Botão Status da Assinatura / Upgrade */}
              {store && store.subscription_status === 'ACTIVE' ? (
                <div className="px-3 py-1.5 rounded-lg text-xs font-black bg-gradient-to-r from-amber-500/20 to-yellow-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5 shadow-sm">
                  <i className="fa-solid fa-crown text-amber-400"></i>
                  <span>PLANO PRO</span>
                </div>
              ) : (
                <button
                  onClick={() => setIsSubModalOpen(true)}
                  className="px-3 py-1.5 rounded-lg text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 flex items-center gap-1.5 shadow-md shadow-orange-950/40 transition animate-pulse"
                >
                  <i className="fa-solid fa-crown"></i>
                  <span>Assinar PRO</span>
                </button>
              )}

              {/* Toggle Loja Aberta/Fechada */}`;
src = src.replace(headerPlanBtnAnchor, headerPlanBtn);

// 5. Renderizar o SubscriptionModal antes de fechar a div principal do App
const modalAnchor = `{/* MODAL: CADASTRAR MOTOBOY */}`;
const modalNew = `{/* MODAL: ASSINATURA SAAS RECORRENTE (ASAAS) */}
          <AnimatePresence>
            {isSubModalOpen && (
              <SubscriptionModal
                store={store}
                slug={tenantSlug}
                onClose={() => setIsSubModalOpen(false)}
                onSuccess={() => {
                  loadInitialData();
                  if (window.confetti) {
                    window.confetti({ particleCount: 150, spread: 90, origin: { y: 0.5 } });
                  }
                  showToast('Assinatura ativada com sucesso!', 'success');
                }}
              />
            )}
          </AnimatePresence>

          {/* MODAL: CADASTRAR MOTOBOY */}`;
src = src.replace(modalAnchor, modalNew);

// 6. Atualizar a definição do TrialBanner e adicionar o SubscriptionModal
const trialBannerDefAnchor = `    // ==========================================
    // COMPONENTE: Trial Banner (Countdown 14 dias)
    // ==========================================
    function TrialBanner({ trialEndsAt, storeName, slug }) {
      const [daysLeft, setDaysLeft] = useState(0);
      const [hoursLeft, setHoursLeft] = useState(0);

      useEffect(() => {
        const calc = () => {
          const now = new Date();
          const end = new Date(trialEndsAt);
          const diff = end - now;
          if (diff <= 0) { setDaysLeft(0); setHoursLeft(0); return; }
          setDaysLeft(Math.floor(diff / (1000 * 60 * 60 * 24)));
          setHoursLeft(Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)));
        };
        calc();
        const interval = setInterval(calc, 60000);
        return () => clearInterval(interval);
      }, [trialEndsAt]);

      if (daysLeft > 7) return null; // Só mostra nos últimos 7 dias

      const isUrgent = daysLeft <= 3;
      const isExpired = daysLeft === 0 && hoursLeft === 0;

      return (
        <div className={\`px-4 py-2.5 flex items-center justify-between text-sm font-medium \${
          isExpired ? 'bg-red-700 text-white' :
          isUrgent ? 'bg-gradient-to-r from-amber-600 to-red-600 text-white' :
          'bg-gradient-to-r from-blue-600 to-indigo-600 text-white'
        }\`}>
          <div className="flex items-center gap-2">
            <i className={\`fa-solid \${isExpired ? 'fa-exclamation-triangle' : 'fa-clock'} text-lg\`}></i>
            <span>
              {isExpired 
                ? '⚠️ Seu período de teste expirou! Assine para continuar recebendo pedidos.'
                : \`Período de teste: \${daysLeft}d \${hoursLeft}h restantes\`
              }
            </span>
          </div>
          <a 
            href={\`/loja/\${slug}/kds#assinar\`}
            onClick={(e) => { e.preventDefault(); alert('💳 Integração de pagamento Asaas em breve! Planos a partir de R$ 149/mês.'); }}
            className={\`px-4 py-1.5 rounded-lg font-bold text-xs transition \${
              isExpired 
                ? 'bg-white text-red-700 hover:bg-red-50 shadow-md' 
                : 'bg-white/20 hover:bg-white/30 backdrop-blur-sm'
            }\`}
          >
            <i className="fa-solid fa-crown mr-1"></i>
            {isExpired ? 'Assinar Agora' : 'Ver Planos'}
          </a>
        </div>
      );
    }`;

const trialBannerDefNew = `    // ==========================================
    // COMPONENTE: Trial Banner (Countdown & Upgrade)
    // ==========================================
    function TrialBanner({ trialEndsAt, storeName, slug, onOpenSubscription }) {
      const [daysLeft, setDaysLeft] = useState(14);
      const [hoursLeft, setHoursLeft] = useState(0);

      useEffect(() => {
        const calc = () => {
          const now = new Date();
          const end = new Date(trialEndsAt || Date.now() + 14 * 24 * 3600 * 1000);
          const diff = end - now;
          if (diff <= 0) { setDaysLeft(0); setHoursLeft(0); return; }
          setDaysLeft(Math.floor(diff / (1000 * 60 * 60 * 24)));
          setHoursLeft(Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)));
        };
        calc();
        const interval = setInterval(calc, 60000);
        return () => clearInterval(interval);
      }, [trialEndsAt]);

      const isUrgent = daysLeft <= 3;
      const isExpired = daysLeft === 0 && hoursLeft === 0;

      return (
        <div className={\`px-4 py-2.5 flex items-center justify-between text-xs md:text-sm font-medium transition-all shadow-md \${
          isExpired ? 'bg-red-700 text-white' :
          isUrgent ? 'bg-gradient-to-r from-amber-600 via-orange-600 to-red-600 text-white' :
          'bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border-b border-indigo-500/30 text-slate-200'
        }\`}>
          <div className="flex items-center gap-2.5">
            <span className={\`w-2 h-2 rounded-full \${isExpired ? 'bg-white animate-ping' : 'bg-amber-400 animate-pulse'}\`}></span>
            <i className={\`fa-solid \${isExpired ? 'fa-exclamation-triangle text-amber-300' : 'fa-hourglass-half text-amber-400'}\`}></i>
            <span>
              {isExpired 
                ? '⚠️ Seu período de teste de 14 dias expirou! Assine agora para continuar recebendo pedidos dos seus clientes.'
                : \`Período de Teste Grátis: \${daysLeft} dias restantes • Aproveite todos os recursos com 0% de comissão!\`
              }
            </span>
          </div>
          <button 
            onClick={onOpenSubscription}
            className={\`px-4 py-1.5 rounded-xl font-black text-xs transition flex items-center gap-1.5 shadow-sm \${
              isExpired 
                ? 'bg-white text-red-700 hover:bg-red-50 shadow-lg' 
                : 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 hover:from-amber-300 hover:to-orange-300 shadow-orange-950/40'
            }\`}
          >
            <i className="fa-solid fa-crown"></i>
            {isExpired ? 'Desbloquear Loja Agora' : 'Assinar Plano PRO'}
          </button>
        </div>
      );
    }

    // ==========================================
    // COMPONENTE: MODAL DE ASSINATURA ASAAS (CHECKOUT SAAS)
    // ==========================================
    function SubscriptionModal({ store, slug, onClose, onSuccess }) {
      const [cycle, setCycle] = useState('MONTHLY'); // 'MONTHLY' ou 'YEARLY'
      const [billingType, setBillingType] = useState('PIX'); // 'PIX' ou 'CREDIT_CARD'
      const [step, setStep] = useState('SELECT'); // 'SELECT', 'PIX_PAYMENT', 'SUCCESS'
      const [loading, setLoading] = useState(false);
      const [subData, setSubData] = useState(null);
      const [copied, setCopied] = useState(false);

      // Dados de cartão de crédito
      const [cardData, setCardData] = useState({
        holderName: '',
        number: '',
        expiryMonth: '',
        expiryYear: '',
        ccv: '',
        cpfCnpj: ''
      });

      const planPrice = cycle === 'YEARLY' ? 1188.00 : 149.00;
      const monthlyEquiv = cycle === 'YEARLY' ? 99.00 : 149.00;

      const handleGenerateSubscription = async () => {
        setLoading(true);
        try {
          const res = await fetch(\`/api/\${slug}/subscribe\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              cycle,
              billingType,
              creditCard: billingType === 'CREDIT_CARD' ? cardData : null
            })
          });

          const data = await res.json();
          if (res.ok && data.success) {
            setSubData(data);
            if (billingType === 'PIX') {
              setStep('PIX_PAYMENT');
            } else {
              setStep('SUCCESS');
              setTimeout(() => {
                onSuccess();
                onClose();
              }, 2000);
            }
          } else {
            alert(data.error || 'Erro ao gerar assinatura');
          }
        } catch (err) {
          alert('Erro de conexão ao processar assinatura');
        }
        setLoading(false);
      };

      const handleSimulatePayment = async () => {
        setLoading(true);
        try {
          const res = await fetch(\`/api/\${slug}/simulate-subscription-payment\`, {
            method: 'POST'
          });
          const data = await res.json();
          if (res.ok && data.success) {
            setStep('SUCCESS');
            setTimeout(() => {
              onSuccess();
              onClose();
            }, 1800);
          } else {
            alert(data.error || 'Erro ao simular');
          }
        } catch (e) {
          alert('Erro ao simular pagamento');
        }
        setLoading(false);
      };

      const copyPix = () => {
        if (subData?.pixPayload) {
          navigator.clipboard.writeText(subData.pixPayload);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        }
      };

      return (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4 overflow-y-auto">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg p-6 md:p-8 shadow-2xl relative text-slate-100"
          >
            {/* Botão Fechar */}
            <button
              onClick={onClose}
              className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition"
            >
              ✕
            </button>

            {step === 'SELECT' && (
              <div>
                <div className="text-center mb-6">
                  <span className="bg-amber-500/20 text-amber-400 border border-amber-500/30 px-3 py-1 rounded-full text-xs font-black tracking-wide uppercase inline-flex items-center gap-1.5 mb-2">
                    <i className="fa-solid fa-crown"></i> Assinatura Oficial Delivery SaaS
                  </span>
                  <h2 className="text-2xl font-black text-white">Escolha o Seu Plano PRO</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Garanta pedidos ilimitados, KDS em tempo real e <strong>0% de comissão sobre suas vendas</strong>.
                  </p>
                </div>

                {/* Seletor Ciclo Mensal vs Anual */}
                <div className="grid grid-cols-2 gap-3 mb-6 bg-slate-800/60 p-1.5 rounded-2xl border border-slate-700/60">
                  <button
                    type="button"
                    onClick={() => setCycle('MONTHLY')}
                    className={\`py-2.5 px-3 rounded-xl text-xs font-bold transition text-center \${
                      cycle === 'MONTHLY' 
                        ? 'bg-red-600 text-white shadow-md' 
                        : 'text-slate-400 hover:text-slate-200'
                    }\`}
                  >
                    <div>Plano Mensal</div>
                    <div className="text-[10px] font-normal opacity-80">R$ 149 / mês</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCycle('YEARLY')}
                    className={\`py-2.5 px-3 rounded-xl text-xs font-bold transition text-center relative \${
                      cycle === 'YEARLY' 
                        ? 'bg-red-600 text-white shadow-md' 
                        : 'text-slate-400 hover:text-slate-200'
                    }\`}
                  >
                    <span className="absolute -top-2.5 right-2 bg-emerald-500 text-slate-950 text-[9px] font-black px-1.5 py-0.2 rounded-full uppercase">
                      33% OFF
                    </span>
                    <div>Plano Anual</div>
                    <div className="text-[10px] font-normal opacity-80">R$ 99 / mês (R$ 1.188/ano)</div>
                  </button>
                </div>

                {/* Vantagens Inclusas */}
                <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 mb-6 space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-300">
                    <i className="fa-solid fa-check text-emerald-400"></i>
                    <span><strong>0% de taxa</strong> sobre seus pedidos (100% do lucro é seu)</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <i className="fa-solid fa-check text-emerald-400"></i>
                    <span>Painel KDS Cozinha em tempo real com alarme sonoro</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <i className="fa-solid fa-check text-emerald-400"></i>
                    <span>Zonas de entrega por bairro + Modo Chuva + Retirada</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <i className="fa-solid fa-check text-emerald-400"></i>
                    <span>Cupons de desconto, Horários de abertura e WhatsApp automático</span>
                  </div>
                </div>

                {/* Forma de Pagamento */}
                <div className="mb-6">
                  <label className="text-xs font-bold text-slate-300 block mb-2">Forma de Pagamento:</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setBillingType('PIX')}
                      className={\`p-3 rounded-xl border text-left flex items-center justify-between transition \${
                        billingType === 'PIX'
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-300'
                          : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-slate-600'
                      }\`}
                    >
                      <div className="flex items-center gap-2">
                        <i className="fa-brands fa-pix text-lg text-emerald-400"></i>
                        <span className="text-xs font-bold">PIX Instantâneo</span>
                      </div>
                      <span className="text-[10px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded font-black">Recomendado</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBillingType('CREDIT_CARD')}
                      className={\`p-3 rounded-xl border text-left flex items-center justify-between transition \${
                        billingType === 'CREDIT_CARD'
                          ? 'border-red-500 bg-red-500/10 text-red-300'
                          : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-slate-600'
                      }\`}
                    >
                      <div className="flex items-center gap-2">
                        <i className="fa-regular fa-credit-card text-lg text-red-400"></i>
                        <span className="text-xs font-bold">Cartão de Crédito</span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Formulário de Cartão se selecionado */}
                {billingType === 'CREDIT_CARD' && (
                  <div className="space-y-3 mb-6 bg-slate-800/50 p-4 rounded-2xl border border-slate-700">
                    <input
                      type="text"
                      placeholder="Nome impresso no cartão"
                      value={cardData.holderName}
                      onChange={e => setCardData({ ...cardData, holderName: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-red-500"
                    />
                    <input
                      type="text"
                      placeholder="Número do Cartão (16 dígitos)"
                      value={cardData.number}
                      onChange={e => setCardData({ ...cardData, number: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-red-500"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Mês (01-12)"
                        value={cardData.expiryMonth}
                        onChange={e => setCardData({ ...cardData, expiryMonth: e.target.value })}
                        className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-red-500"
                      />
                      <input
                        type="text"
                        placeholder="Ano (ex: 2028)"
                        value={cardData.expiryYear}
                        onChange={e => setCardData({ ...cardData, expiryYear: e.target.value })}
                        className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-red-500"
                      />
                      <input
                        type="text"
                        placeholder="CVV"
                        value={cardData.ccv}
                        onChange={e => setCardData({ ...cardData, ccv: e.target.value })}
                        className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-red-500"
                      />
                    </div>
                  </div>
                )}

                {/* Botão de Ação */}
                <button
                  onClick={handleGenerateSubscription}
                  disabled={loading}
                  className="w-full py-4 rounded-2xl font-black text-sm bg-gradient-to-r from-red-600 to-orange-500 hover:from-red-500 hover:to-orange-400 text-white shadow-xl shadow-red-950/50 transition flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {loading ? (
                    <span>Processando Assinatura Asaas...</span>
                  ) : (
                    <>
                      <i className="fa-solid fa-lock"></i>
                      <span>Assinar Agora por R$ {planPrice.toFixed(2).replace('.', ',')} {cycle === 'YEARLY' ? '/ano' : '/mês'}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {step === 'PIX_PAYMENT' && subData && (
              <div className="text-center">
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-3 text-2xl">
                  <i className="fa-brands fa-pix"></i>
                </div>
                <h3 className="text-xl font-black text-white">Pagamento da Assinatura</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Escaneie o QR Code abaixo no app do seu banco ou copie a chave PIX:
                </p>

                <div className="bg-white p-4 rounded-2xl w-48 h-48 mx-auto my-4 flex items-center justify-center shadow-lg">
                  <img src={subData.pixQrCodeUrl} alt="QR Code PIX Asaas" className="w-full h-full object-contain" />
                </div>

                <div className="text-xs font-bold text-amber-400 mb-4">
                  Valor: R$ {subData.value ? subData.value.toFixed(2).replace('.', ',') : '149,00'} • Liberação Imediata
                </div>

                <div className="flex gap-2 mb-4">
                  <button
                    onClick={copyPix}
                    className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition flex items-center justify-center gap-1.5"
                  >
                    <i className="fa-regular fa-copy"></i>
                    <span>{copied ? '✅ Código PIX Copiado!' : 'Copiar Chave Copia e Cola'}</span>
                  </button>
                </div>

                {/* Botão de Simulação Instantânea para Teste/Demo */}
                <button
                  onClick={handleSimulatePayment}
                  disabled={loading}
                  className="w-full py-3.5 rounded-xl font-black text-xs bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/40 transition flex items-center justify-center gap-2"
                >
                  <i className="fa-solid fa-bolt"></i>
                  <span>Simular Pagamento Aprovado Instantaneamente (Modo Sandbox)</span>
                </button>
              </div>
            )}

            {step === 'SUCCESS' && (
              <div className="text-center py-6">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-4 text-3xl">
                  <i className="fa-solid fa-check-circle"></i>
                </div>
                <h3 className="text-2xl font-black text-white">Parabéns! Assinatura Ativada!</h3>
                <p className="text-xs text-slate-300 mt-2 max-w-xs mx-auto">
                  Sua loja agora é <strong>PLANO PRO OFICIAL</strong>. Todos os recursos estão desbloqueados sem limite de tempo!
                </p>
                <div className="mt-6 flex justify-center">
                  <span className="inline-flex items-center gap-2 bg-amber-500/20 text-amber-300 border border-amber-500/40 px-4 py-2 rounded-xl text-xs font-black uppercase">
                    <i className="fa-solid fa-crown text-amber-400"></i> Plano Pro Vitalício / Ativo
                  </span>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      );
    }`;

src = src.replace(trialBannerDefAnchor, trialBannerDefNew);

fs.writeFileSync(filePath, src, 'utf8');
console.log('KDS patched with Subscription Modal! Lines:', src.split('\n').length);
