const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\customer-pwa\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Adicionar storeStatus state
const stateAnchor = "const [selectedZone, setSelectedZone] = useState(null);";
const stateNew = `${stateAnchor}
      const [storeStatus, setStoreStatus] = useState({ is_open: true });`;
src = src.replace(stateAnchor, stateNew);

// 2. Adicionar loadStoreStatus
const loadStoreStatusAnchor = `const loadDeliveryZones = () => {`;
const loadStoreStatus = `const loadStoreStatus = () => {
        fetch(\`/api/\${tenantSlug}/store-status\`)
          .then(res => res.json())
          .then(data => { if (data) setStoreStatus(data); })
          .catch(() => {});
      };

      const loadDeliveryZones = () => {`;
src = src.replace(loadStoreStatusAnchor, loadStoreStatus);

// 3. Chamar loadStoreStatus no useEffect inicial
const initCallAnchor = `loadProducts();
        loadDeliveryZones();`;
const initCallNew = `loadProducts();
        loadDeliveryZones();
        loadStoreStatus();`;
src = src.replace(initCallAnchor, initCallNew);

// 4. Ouvir eventos STORE_TOGGLE e HOURS_UPDATED no SSE
const sseAnchor = `if (payload.type === 'ZONE_UPDATED' || payload.type === 'ZONE_DELETED') {
              loadDeliveryZones();
            }`;
const sseNew = `${sseAnchor}

            if (payload.type === 'STORE_TOGGLE' || payload.type === 'HOURS_UPDATED') {
              loadStoreStatus();
            }`;
src = src.replace(sseAnchor, sseNew);

// 5. Adicionar banner de Loja Fechada logo após <div className="max-w-md mx-auto min-h-screen relative pb-28">
const bannerAnchor = `<div className="max-w-md mx-auto min-h-screen relative pb-28">`;
const bannerNew = `${bannerAnchor}

        {/* BANNER LOJA FECHADA */}
        {storeStatus && storeStatus.is_open === false && (
          <div className="bg-amber-500 text-slate-950 px-4 py-2.5 text-xs font-bold flex items-center justify-between sticky top-0 z-40 shadow-md">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse"></span>
              <span>Loja fechada no momento</span>
            </div>
            {storeStatus.schedule && (
              <span className="text-[11px] font-medium opacity-90">
                Abre às {storeStatus.schedule.open}
              </span>
            )}
          </div>
        )}`;
src = src.replace(bannerAnchor, bannerNew);

// 6. Passar tenantSlug e storeStatus para CartDrawer
const cartDrawerAnchor = `<CartDrawer 
                cart={cart}
                subtotal={subtotal}`;
const cartDrawerNew = `<CartDrawer 
                tenantSlug={tenantSlug}
                storeStatus={storeStatus}
                cart={cart}
                subtotal={subtotal}`;
src = src.replace(cartDrawerAnchor, cartDrawerNew);

// 7. Atualizar handleFinishOrder para enviar coupon_code
const orderBodyAnchor = `items: cart,
              payment_method: custData.paymentMethod || 'PIX',
              delivery_mode: deliveryMode,
              delivery_fee: deliveryFee`;
const orderBodyNew = `items: cart,
              payment_method: custData.paymentMethod || 'PIX',
              delivery_mode: deliveryMode,
              delivery_fee: deliveryFee,
              coupon_code: custData.coupon_code || null`;
src = src.replace(orderBodyAnchor, orderBodyNew);

// 8. Atualizar CartDrawer component
const cartDrawerSignatureAnchor = `function CartDrawer({ 
      cart, 
      subtotal, 
      deliveryFee, 
      total, 
      deliveryMode, 
      onSetDeliveryMode, 
      deliveryZones = [], 
      selectedZone, 
      onSelectZone, 
      isMinOrderMet, 
      minOrderRequired, 
      storeAddress, 
      onClose, 
      onRemoveItem, 
      onConfirm 
    }) {
      const [name, setName] = useState('');
      const [phone, setPhone] = useState('');
      const [address, setAddress] = useState('');
      const [paymentMethod, setPaymentMethod] = useState('PIX');`;

const cartDrawerSignatureNew = `function CartDrawer({ 
      tenantSlug,
      storeStatus,
      cart, 
      subtotal, 
      deliveryFee, 
      total, 
      deliveryMode, 
      onSetDeliveryMode, 
      deliveryZones = [], 
      selectedZone, 
      onSelectZone, 
      isMinOrderMet, 
      minOrderRequired, 
      storeAddress, 
      onClose, 
      onRemoveItem, 
      onConfirm 
    }) {
      const [name, setName] = useState('');
      const [phone, setPhone] = useState('');
      const [address, setAddress] = useState('');
      const [paymentMethod, setPaymentMethod] = useState('PIX');

      // Cupom de Desconto
      const [couponInput, setCouponInput] = useState('');
      const [appliedCoupon, setAppliedCoupon] = useState(null);
      const [couponDiscount, setCouponDiscount] = useState(0);
      const [couponMsg, setCouponMsg] = useState(null);
      const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);

      const handleApplyCoupon = async () => {
        if (!couponInput.trim()) return;
        setIsValidatingCoupon(true);
        setCouponMsg(null);
        try {
          const res = await fetch(\`/api/\${tenantSlug}/coupons/validate\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: couponInput.trim(), subtotal })
          });
          const data = await res.json();
          if (res.ok && data.valid) {
            setAppliedCoupon(data.coupon);
            setCouponDiscount(data.discount);
            setCouponMsg({ type: 'success', text: \`Cupom aplicado: - R$ \${data.discount.toFixed(2).replace('.', ',')}\` });
          } else {
            setCouponMsg({ type: 'error', text: data.error || 'Cupom inválido' });
          }
        } catch (e) {
          setCouponMsg({ type: 'error', text: 'Erro ao validar cupom' });
        }
        setIsValidatingCoupon(false);
      };

      const handleRemoveCoupon = () => {
        setAppliedCoupon(null);
        setCouponDiscount(0);
        setCouponInput('');
        setCouponMsg(null);
      };

      const finalTotal = Math.max(0, total - couponDiscount);`;

src = src.replace(cartDrawerSignatureAnchor, cartDrawerSignatureNew);

// 9. Atualizar handleValidateAndConfirm para validar loja fechada e enviar coupon_code
const confirmCheckAnchor = `if (!name.trim()) {
          alert('Por favor, informe seu nome.');
          return;
        }`;

const confirmCheckNew = `if (storeStatus && storeStatus.is_open === false) {
          alert('Esta loja está fechada no momento e não está aceitando novos pedidos.');
          return;
        }
        if (!name.trim()) {
          alert('Por favor, informe seu nome.');
          return;
        }`;
src = src.replace(confirmCheckAnchor, confirmCheckNew);

const confirmCallAnchor = `onConfirm({ 
          name, 
          phone, 
          address: deliveryMode === 'PICKUP' ? 'Retirada no Balcão' : address, 
          neighborhood: selectedZone ? selectedZone.name : 'Centro', 
          paymentMethod 
        });`;

const confirmCallNew = `onConfirm({ 
          name, 
          phone, 
          address: deliveryMode === 'PICKUP' ? 'Retirada no Balcão' : address, 
          neighborhood: selectedZone ? selectedZone.name : 'Centro', 
          paymentMethod,
          coupon_code: appliedCoupon ? appliedCoupon.code : null
        });`;
src = src.replace(confirmCallAnchor, confirmCallNew);

// 10. Inserir a seção de Cupom antes do Resumo Financeiro
const resumeAnchor = `{/* Resumo Financeiro */}`;
const couponSection = `{/* CAMPO DE CUPOM DE DESCONTO */}
            <div className="mt-4 pt-3 border-t">
              <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5 mb-2">
                <i className="fa-solid fa-ticket text-emerald-600"></i> Cupom de Desconto
              </label>
              {!appliedCoupon ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Ex: PROMO10"
                    className="flex-1 px-3 py-2 border rounded-xl text-xs uppercase font-bold focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    disabled={isValidatingCoupon || !couponInput.trim()}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition disabled:opacity-50"
                  >
                    {isValidatingCoupon ? '...' : 'Aplicar'}
                  </button>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span className="font-extrabold text-xs text-emerald-900 tracking-wide">{appliedCoupon.code}</span>
                    <span className="text-[11px] text-emerald-700">(- R$ {couponDiscount.toFixed(2).replace('.', ',')})</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveCoupon}
                    className="text-xs text-red-500 font-bold hover:underline"
                  >
                    Remover
                  </button>
                </div>
              )}
              {couponMsg && (
                <p className={\`text-[11px] mt-1.5 \${couponMsg.type === 'success' ? 'text-emerald-600 font-bold' : 'text-red-500'}\`}>
                  {couponMsg.text}
                </p>
              )}
            </div>

            {/* Resumo Financeiro */}`;
src = src.replace(resumeAnchor, couponSection);

// 11. Atualizar o Resumo Financeiro para exibir o Desconto do Cupom e o finalTotal
const subtotalLineAnchor = `<div className="flex justify-between"><span>Subtotal:</span><span>R$ {subtotal.toFixed(2).replace('.', ',')}</span></div>`;
const subtotalLineNew = `<div className="flex justify-between"><span>Subtotal:</span><span>R$ {subtotal.toFixed(2).replace('.', ',')}</span></div>
              {appliedCoupon && (
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>Desconto ({appliedCoupon.code}):</span>
                  <span>- R$ {couponDiscount.toFixed(2).replace('.', ',')}</span>
                </div>
              )}`;
src = src.replace(subtotalLineAnchor, subtotalLineNew);

// Substituir total por finalTotal
const totalDisplayAnchor = `<span className="text-red-600">R$ {total.toFixed(2).replace('.', ',')}</span>`;
const totalDisplayNew = `<span className="text-red-600">R$ {finalTotal.toFixed(2).replace('.', ',')}</span>`;
src = src.replace(totalDisplayAnchor, totalDisplayNew);

fs.writeFileSync(filePath, src, 'utf8');
console.log('Customer PWA patched! File now has', src.split('\n').length, 'lines.');
