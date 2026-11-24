const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\restaurant-kds\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Atualizar o CSS @media print para suportar 80mm e 58mm
const cssAnchor = `    @media print {
      body * { visibility: hidden !important; }
      #thermalPrintArea, #thermalPrintArea * { visibility: visible !important; }
      #thermalPrintArea {
        position: fixed !important;
        left: 0 !important;
        top: 0 !important;
        width: 80mm !important;
        font-family: 'Courier New', Courier, monospace !important;
        color: #000 !important;
        background: #fff !important;
        padding: 4mm !important;
        font-size: 13px !important;
        line-height: 1.25 !important;
        z-index: 999999 !important;
      }
    }`;

const cssNew = `    @page {
      margin: 0;
      size: auto;
    }
    @media print {
      body * { visibility: hidden !important; }
      #thermalPrintArea, #thermalPrintArea * { visibility: visible !important; }
      #thermalPrintArea {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        font-family: 'Courier New', Courier, monospace !important;
        color: #000 !important;
        background: #fff !important;
        padding: 3mm 4mm !important;
        line-height: 1.2 !important;
        z-index: 999999 !important;
      }
      #thermalPrintArea.width-80mm {
        width: 80mm !important;
        font-size: 13px !important;
      }
      #thermalPrintArea.width-58mm {
        width: 58mm !important;
        font-size: 11px !important;
        padding: 2mm !important;
      }
    }`;
src = src.replace(cssAnchor, cssNew);

// 2. Adicionar states de impressão no App
const stateAnchor = "const [printOrder, setPrintOrder] = useState(null);";
const stateNew = `${stateAnchor}
      const [printWidth, setPrintWidth] = useState(() => {
        try { return localStorage.getItem('kds_print_width') || '80mm'; } catch (e) { return '80mm'; }
      });
      const [autoPrint, setAutoPrint] = useState(() => {
        try { return localStorage.getItem('kds_auto_print') === 'true'; } catch (e) { return false; }
      });
      const [previewOrder, setPreviewOrder] = useState(null);`;
src = src.replace(stateAnchor, stateNew);

// 3. Atualizar triggerThermalPrint e adicionar suporte a auto-print
const printFuncAnchor = `// Impressão Térmica 80mm
      const triggerThermalPrint = (order) => {
        setPrintOrder(order);
        setTimeout(() => {
          window.print();
        }, 150);
      };`;

const printFuncNew = `// Impressão Térmica 80mm / 58mm
      const triggerThermalPrint = (order, directPrint = false) => {
        setPrintOrder(order);
        if (directPrint) {
          setTimeout(() => {
            window.print();
          }, 100);
        } else {
          setPreviewOrder(order);
        }
      };`;
src = src.replace(printFuncAnchor, printFuncNew);

// 4. No SSE: se autoPrint ativo ao receber ORDER_CREATED, disparar impressão
const sseAnchor = `if (type === 'ORDER_CREATED') {
              buzzer.ring();
              loadInitialData();
              showToast(\`🔔 NOVO PEDIDO #\${data.order_number || data.id.slice(-4)} recebido!\`, 'success');
            }`;

const sseNew = `if (type === 'ORDER_CREATED') {
              buzzer.ring();
              loadInitialData();
              showToast(\`🔔 NOVO PEDIDO #\${data.order_number || data.id.slice(-4)} recebido!\`, 'success');
              if (autoPrint) {
                setPrintOrder(data);
                setTimeout(() => window.print(), 200);
              }
            }`;
src = src.replace(sseAnchor, sseNew);

// 5. Adicionar botão "Auto-Print" no header de ações do KDS
const headerAutoPrintAnchor = `{/* Botão de Som / Campainha */}`;
const headerAutoPrintNew = `{/* Botão Auto-Print Térmico */}
              <button
                onClick={() => {
                  const next = !autoPrint;
                  setAutoPrint(next);
                  try { localStorage.setItem('kds_auto_print', String(next)); } catch (e) {}
                  showToast(next ? 'Impressão Automática ATIVADA' : 'Impressão Automática DESATIVADA', next ? 'success' : 'info');
                }}
                className={\`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border shadow-sm \${
                  autoPrint
                    ? 'bg-blue-600/20 text-blue-300 border-blue-500/40 hover:bg-blue-600/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white hover:bg-slate-700'
                }\`}
                title="Imprimir comanda automaticamente ao cair novo pedido"
              >
                <i className={\`fa-solid fa-print \${autoPrint ? 'text-blue-400' : ''}\`}></i>
                <span className="hidden lg:inline">{autoPrint ? 'Auto-Print ON' : 'Auto-Print OFF'}</span>
              </button>

              {/* Botão de Som / Campainha */}`;
src = src.replace(headerAutoPrintAnchor, headerAutoPrintNew);

// 6. Atualizar a área de impressão térmica #thermalPrintArea para suportar novos campos completos
const oldThermalAreaStart = `{/* ÁREA DE IMPRESSÃO TÉRMICA 80MM (OCULTA NA TELA, VISÍVEL NO PRINT) */}
          {printOrder && (
            <div id="thermalPrintArea">`;
const oldThermalAreaEnd = `{/* NOTIFICAÇÃO TOAST */}`;

const oldThermalPos = src.indexOf(oldThermalAreaStart);
const oldThermalEndPos = src.indexOf(oldThermalAreaEnd);

if (oldThermalPos === -1 || oldThermalEndPos === -1) {
  console.error('Thermal area anchors not found!');
  process.exit(1);
}

const newThermalArea = `{/* ÁREA DE IMPRESSÃO TÉRMICA (OCULTA NA TELA, VISÍVEL NO PRINT) */}
          {printOrder && (
            <div id="thermalPrintArea" className={\`width-\${printWidth}\`}>
              {/* CABEÇALHO DA LOJA */}
              <div style={{ textAlign: 'center', borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '6px' }}>
                <h2 style={{ fontSize: printWidth === '58mm' ? '15px' : '18px', fontWeight: '900', margin: '0', textTransform: 'uppercase' }}>
                  {store?.name || 'DELIVERY SAAS'}
                </h2>
                {store?.phone && (
                  <p style={{ margin: '2px 0 0', fontSize: '10px' }}>Tel/WhatsApp: {store.phone}</p>
                )}
                {store?.address && (
                  <p style={{ margin: '1px 0 0', fontSize: '9px', opacity: 0.8 }}>{store.address}</p>
                )}
                <div style={{ margin: '4px 0 0', fontSize: '10px' }}>
                  {new Date(printOrder.created_at || Date.now()).toLocaleString('pt-BR')}
                </div>
              </div>

              {/* NÚMERO DO PEDIDO & MODALIDADE */}
              <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: '4px', marginBottom: '6px' }}>
                <div style={{ fontSize: printWidth === '58mm' ? '18px' : '22px', fontWeight: '900', letterSpacing: '1px' }}>
                  PEDIDO #{printOrder.order_number || printOrder.id.slice(-4)}
                </div>
                <div style={{ 
                  display: 'inline-block',
                  margin: '3px 0 0', 
                  fontSize: '11px', 
                  fontWeight: '900', 
                  padding: '2px 8px', 
                  border: '1px solid #000',
                  textTransform: 'uppercase' 
                }}>
                  {printOrder.delivery_mode === 'PICKUP' ? '🥡 RETIRADA NO BALCÃO' : '🛵 ENTREGA A DOMICÍLIO'}
                </div>
              </div>

              {/* DADOS DO CLIENTE */}
              <div style={{ borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '6px', fontSize: printWidth === '58mm' ? '10px' : '11px' }}>
                <p style={{ margin: '0' }}><strong>CLIENTE:</strong> {printOrder.customer_name}</p>
                <p style={{ margin: '2px 0 0' }}><strong>CONTATO:</strong> {printOrder.customer_phone}</p>
                {printOrder.delivery_mode !== 'PICKUP' ? (
                  <>
                    <p style={{ margin: '2px 0 0' }}><strong>ENDEREÇO:</strong> {printOrder.customer_address}</p>
                    <p style={{ margin: '2px 0 0' }}><strong>BAIRRO:</strong> {printOrder.neighborhood}</p>
                  </>
                ) : (
                  <p style={{ margin: '2px 0 0', fontWeight: 'bold' }}>*** RETIRAR NA LOJA ***</p>
                )}
              </div>

              {/* ITENS DO PEDIDO COM ADICIONAIS */}
              <div style={{ borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '6px' }}>
                <div style={{ fontSize: '11px', fontWeight: 'bold', marginBottom: '4px' }}>ITENS DO PEDIDO:</div>
                {printOrder.items && printOrder.items.map((it, idx) => (
                  <div key={idx} style={{ marginBottom: '6px', fontSize: printWidth === '58mm' ? '10px' : '11px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                      <span>{it.qty}x {it.name}</span>
                      <span>R$ {(it.price * it.qty).toFixed(2).replace('.', ',')}</span>
                    </div>

                    {/* Opcionais / Adicionais */}
                    {it.selectedOptions && it.selectedOptions.length > 0 && (
                      <div style={{ paddingLeft: '8px', fontSize: '9px', margin: '2px 0' }}>
                        {it.selectedOptions.map((opt, oi) => (
                          <div key={oi}>
                            • {typeof opt === 'string' ? opt : \`\${opt.name || opt.label}\${opt.price > 0 ? \` (+R$ \${opt.price.toFixed(2)})\` : ''}\`}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Observações do Item */}
                    {it.notes && (
                      <div style={{ paddingLeft: '8px', fontSize: '9px', fontStyle: 'italic', fontWeight: 'bold' }}>
                        OBS: {it.notes.toUpperCase()}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* RESUMO FINANCEIRO */}
              <div style={{ borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '6px', fontSize: printWidth === '58mm' ? '10px' : '11px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal:</span>
                  <span>R$ {printOrder.subtotal?.toFixed(2).replace('.', ',')}</span>
                </div>
                {printOrder.delivery_mode !== 'PICKUP' && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Taxa de Entrega:</span>
                    <span>R$ {printOrder.delivery_fee?.toFixed(2).replace('.', ',')}</span>
                  </div>
                )}
                {printOrder.discount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                    <span>Desconto ({printOrder.coupon_code || 'Cupom'}):</span>
                    <span>- R$ {printOrder.discount.toFixed(2).replace('.', ',')}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: printWidth === '58mm' ? '13px' : '15px', fontWeight: '900', marginTop: '4px', borderTop: '1px solid #000', paddingTop: '2px' }}>
                  <span>TOTAL:</span>
                  <span>R$ {printOrder.total?.toFixed(2).replace('.', ',')}</span>
                </div>
                <div style={{ margin: '4px 0 0', fontSize: '10px' }}>
                  <strong>PAGAMENTO:</strong> {printOrder.payment_method} ({printOrder.payment_status === 'PAID' ? 'PAGO ONLINE' : 'RECEBER NA ENTREGA'})
                </div>
              </div>

              {/* PIN DE SEGURANÇA */}
              {printOrder.delivery_mode !== 'PICKUP' && printOrder.pin_code && (
                <div style={{ textAlign: 'center', padding: '4px 0', borderBottom: '1px dashed #000', marginBottom: '6px' }}>
                  <div style={{ fontSize: '10px', fontWeight: 'bold' }}>CÓDIGO DE CONFIRMAÇÃO (PIN):</div>
                  <div style={{ fontSize: '20px', fontWeight: '900', letterSpacing: '4px' }}>
                    {printOrder.pin_code}
                  </div>
                  <div style={{ fontSize: '8px' }}>Exigir do cliente no momento da entrega</div>
                </div>
              )}

              {/* RODAPÉ DO CUPOM */}
              <div style={{ textAlign: 'center', fontSize: '8px', paddingTop: '4px', opacity: 0.7 }}>
                === SISTEMA DELIVERY SAAS ===<br />
                {printWidth === '58mm' ? '--------------------------' : '----------------------------------------'}
                <div style={{ height: '15mm' }}></div>
              </div>
            </div>
          )}

          {/* MODAL DE PRÉ-VISUALIZAÇÃO DA COMANDA TÉRMICA */}
          <AnimatePresence>
            {previewOrder && (
              <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 0 }}
                  className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-5 shadow-2xl relative text-slate-100 flex flex-col max-h-[92vh]"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
                    <div className="flex items-center gap-2">
                      <i className="fa-solid fa-print text-orange-400"></i>
                      <h3 className="font-bold text-sm text-white">Comanda Térmica de Cozinha</h3>
                    </div>
                    <button
                      onClick={() => setPreviewOrder(null)}
                      className="w-7 h-7 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center text-xs transition"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Seletor 80mm vs 58mm */}
                  <div className="flex items-center justify-between bg-slate-950 p-2 rounded-xl border border-slate-800 mb-3 text-xs">
                    <span className="text-slate-400 font-medium">Largura da Bobina:</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPrintWidth('80mm');
                          try { localStorage.setItem('kds_print_width', '80mm'); } catch (e) {}
                        }}
                        className={\`px-3 py-1 rounded-lg font-bold text-xs transition \${
                          printWidth === '80mm'
                            ? 'bg-orange-500 text-slate-950 shadow-sm'
                            : 'bg-slate-800 text-slate-400 hover:text-white'
                        }\`}
                      >
                        80mm (Padrão)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPrintWidth('58mm');
                          try { localStorage.setItem('kds_print_width', '58mm'); } catch (e) {}
                        }}
                        className={\`px-3 py-1 rounded-lg font-bold text-xs transition \${
                          printWidth === '58mm'
                            ? 'bg-orange-500 text-slate-950 shadow-sm'
                            : 'bg-slate-800 text-slate-400 hover:text-white'
                        }\`}
                      >
                        58mm (Mini)
                      </button>
                    </div>
                  </div>

                  {/* Visualizador de Papel Térmico */}
                  <div className="flex-1 overflow-y-auto bg-amber-50 rounded-2xl p-4 text-black font-mono shadow-inner border border-amber-200 text-xs">
                    <div className="text-center border-b border-dashed border-black pb-2 mb-2">
                      <div className="font-black text-sm uppercase">{store?.name || 'DELIVERY'}</div>
                      <div className="text-[10px]">{new Date(previewOrder.created_at || Date.now()).toLocaleString('pt-BR')}</div>
                      <div className="font-black text-base mt-1">PEDIDO #{previewOrder.order_number || previewOrder.id.slice(-4)}</div>
                      <div className="inline-block border border-black px-2 py-0.5 text-[10px] font-bold mt-1">
                        {previewOrder.delivery_mode === 'PICKUP' ? '🥡 BALCÃO' : '🛵 ENTREGA'}
                      </div>
                    </div>

                    <div className="border-b border-dashed border-black pb-2 mb-2 text-[11px]">
                      <div><strong>CLI:</strong> {previewOrder.customer_name}</div>
                      <div><strong>TEL:</strong> {previewOrder.customer_phone}</div>
                      {previewOrder.delivery_mode !== 'PICKUP' && (
                        <div><strong>END:</strong> {previewOrder.customer_address} - {previewOrder.neighborhood}</div>
                      )}
                    </div>

                    <div className="border-b border-dashed border-black pb-2 mb-2 text-[11px]">
                      <div className="font-bold mb-1">ITENS:</div>
                      {previewOrder.items && previewOrder.items.map((it, idx) => (
                        <div key={idx} className="mb-1.5">
                          <div className="flex justify-between font-bold">
                            <span>{it.qty}x {it.name}</span>
                            <span>R$ {(it.price * it.qty).toFixed(2).replace('.', ',')}</span>
                          </div>
                          {it.selectedOptions && it.selectedOptions.length > 0 && (
                            <div className="pl-2 text-[10px] text-gray-700">
                              {it.selectedOptions.map((opt, oi) => (
                                <div key={oi}>• {typeof opt === 'string' ? opt : opt.name || opt.label}</div>
                              ))}
                            </div>
                          )}
                          {it.notes && (
                            <div className="pl-2 text-[10px] italic font-bold">OBS: {it.notes}</div>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="text-[11px]">
                      <div className="flex justify-between font-black text-sm border-t border-black pt-1">
                        <span>TOTAL:</span>
                        <span>R$ {previewOrder.total?.toFixed(2).replace('.', ',')}</span>
                      </div>
                      <div className="text-[10px] mt-1">PAGAMENTO: {previewOrder.payment_method}</div>
                    </div>

                    {previewOrder.pin_code && previewOrder.delivery_mode !== 'PICKUP' && (
                      <div className="text-center border-t border-dashed border-black pt-2 mt-2">
                        <div className="text-[10px] font-bold">PIN: {previewOrder.pin_code}</div>
                      </div>
                    )}
                  </div>

                  {/* Botão de Ação */}
                  <div className="mt-3 flex gap-2">
                    <button
                      onClick={() => setPreviewOrder(null)}
                      className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition"
                    >
                      Fechar
                    </button>
                    <button
                      onClick={() => {
                        setPrintOrder(previewOrder);
                        setTimeout(() => window.print(), 100);
                      }}
                      className="flex-1 py-3 bg-gradient-to-r from-emerald-600 to-green-500 hover:from-emerald-500 hover:to-green-400 text-white font-black text-xs rounded-xl shadow-lg shadow-emerald-950/40 transition flex items-center justify-center gap-2"
                    >
                      <i className="fa-solid fa-print"></i>
                      <span>Imprimir Agora ({printWidth})</span>
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          `;

src = src.slice(0, oldThermalPos) + newThermalArea + src.slice(oldThermalEndPos);

fs.writeFileSync(filePath, src, 'utf8');
console.log('KDS patched with Advanced Thermal Printing! Lines:', src.split('\n').length);
