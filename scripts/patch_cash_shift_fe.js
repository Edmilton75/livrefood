const fs = require('fs');
const path = require('path');

const targetFile = path.resolve(__dirname, '../restaurant-kds/index.html');
let html = fs.readFileSync(targetFile, 'utf8');

console.log('Original index.html size:', html.length);

// =========================================================================
// 1. CÓDIGO DO COMPONENTE CashShiftView
// =========================================================================
const cashShiftViewCode = `
    // =========================================================================
    // COMPONENTE: CONTROLE DE CAIXA, SANGRIA, SUPRIMENTO & FECHAMENTO DE TURNO
    // =========================================================================
    function CashShiftView({ tenantSlug, currentUser, showToast }) {
      const [data, setData] = useState({ shift: null, isOpen: false, movements: [], orders: [], summary: {} });
      const [history, setHistory] = useState([]);
      const [activeSubTab, setActiveSubTab] = useState('CURRENT'); // 'CURRENT' | 'HISTORY'
      const [isLoading, setIsLoading] = useState(true);

      // Modais
      const [isOpenModalOpen, setIsOpenModalOpen] = useState(false);
      const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
      const [movementType, setMovementType] = useState('BLEED'); // 'BLEED' | 'SUPPLEMENT'
      const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);

      // Estados de Abertura
      const [initialBalanceInput, setInitialBalanceInput] = useState('150.00');
      const [openNotesInput, setOpenNotesInput] = useState('');

      // Estados de Movimentação (Sangria / Suprimento)
      const [movementAmountInput, setMovementAmountInput] = useState('');
      const [movementReasonInput, setMovementReasonInput] = useState('');
      const [isSavingMovement, setIsSavingMovement] = useState(false);

      // Estados de Fechamento de Turno
      const [countedCashInput, setCountedCashInput] = useState('');
      const [countedCreditInput, setCountedCreditInput] = useState('');
      const [countedDebitInput, setCountedDebitInput] = useState('');
      const [countedPixInput, setCountedPixInput] = useState('');
      const [closeNotesInput, setCloseNotesInput] = useState('');
      const [isClosingShift, setIsClosingShift] = useState(false);

      const loadShiftData = async () => {
        try {
          setIsLoading(true);
          const [currentRes, historyRes] = await Promise.all([
            fetch(\`/api/\${tenantSlug}/cash-shift/current\`),
            fetch(\`/api/\${tenantSlug}/cash-shift/history\`)
          ]);

          if (currentRes.ok) {
            const cData = await currentRes.json();
            setData(cData);
            if (cData.summary?.expected_cash !== undefined && !countedCashInput) {
              setCountedCashInput(cData.summary.expected_cash.toFixed(2));
            }
          }
          if (historyRes.ok) {
            const hData = await historyRes.json();
            setHistory(Array.isArray(hData) ? hData : []);
          }
        } catch (e) {
          showToast('Erro ao carregar dados do caixa.', 'error');
        } finally {
          setIsLoading(false);
        }
      };

      useEffect(() => {
        loadShiftData();
        const interval = setInterval(loadShiftData, 10000);
        return () => clearInterval(interval);
      }, [tenantSlug]);

      // --- AÇÕES ---
      const handleOpenShift = async (e) => {
        e.preventDefault();
        const bal = parseFloat(initialBalanceInput);
        if (isNaN(bal) || bal < 0) {
          showToast('Informe um saldo inicial válido.', 'error');
          return;
        }

        try {
          const res = await fetch(\`/api/\${tenantSlug}/cash-shift/open\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              initial_balance: bal,
              opened_by: currentUser?.name || 'Operador',
              notes: openNotesInput.trim()
            })
          });
          const resData = await res.json();
          if (res.ok && resData.success) {
            showToast(resData.message, 'success');
            setIsOpenModalOpen(false);
            setOpenNotesInput('');
            loadShiftData();
          } else {
            showToast(resData.error || 'Erro ao abrir caixa.', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao abrir caixa.', 'error');
        }
      };

      const handleSaveMovement = async (e) => {
        e.preventDefault();
        const amt = parseFloat(movementAmountInput);
        if (isNaN(amt) || amt <= 0) {
          showToast('Informe um valor maior que zero.', 'error');
          return;
        }
        if (!movementReasonInput.trim()) {
          showToast('Informe a justificativa / motivo da movimentação.', 'error');
          return;
        }

        try {
          setIsSavingMovement(true);
          const res = await fetch(\`/api/\${tenantSlug}/cash-shift/movement\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: movementType,
              amount: amt,
              reason: movementReasonInput.trim(),
              operator_name: currentUser?.name || 'Operador'
            })
          });
          const resData = await res.json();
          if (res.ok && resData.success) {
            showToast(resData.message, 'success');
            setIsMovementModalOpen(false);
            setMovementAmountInput('');
            setMovementReasonInput('');
            loadShiftData();
          } else {
            showToast(resData.error || 'Erro ao lançar movimentação.', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao salvar movimentação.', 'error');
        } finally {
          setIsSavingMovement(false);
        }
      };

      const handleCloseShift = async (e) => {
        e.preventDefault();
        try {
          setIsClosingShift(true);
          const res = await fetch(\`/api/\${tenantSlug}/cash-shift/close\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              final_cash_counted: parseFloat(countedCashInput) || 0.00,
              final_credit_counted: parseFloat(countedCreditInput) || 0.00,
              final_debit_counted: parseFloat(countedDebitInput) || 0.00,
              final_pix_counted: parseFloat(countedPixInput) || 0.00,
              closed_by: currentUser?.name || 'Operador',
              notes: closeNotesInput.trim()
            })
          });
          const resData = await res.json();
          if (res.ok && resData.success) {
            showToast(resData.message, 'success');
            setIsCloseModalOpen(false);
            setCloseNotesInput('');
            loadShiftData();
          } else {
            showToast(resData.error || 'Erro ao fechar caixa.', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao fechar turno.', 'error');
        } finally {
          setIsClosingShift(false);
        }
      };

      const printShiftReport = (shift, isFinal = false) => {
        showToast(\`🖨️ Imprimindo \${isFinal ? 'Redução Z (Fechamento)' : 'Leitura X (Posição Atual)'} de Caixa (80mm)...\`, 'info');
      };

      const summary = data.summary || {};
      const expectedCash = summary.expected_cash || 0;
      const countedCashVal = parseFloat(countedCashInput) || 0;
      const diffCash = parseFloat((countedCashVal - expectedCash).toFixed(2));

      return (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6"
        >
          {/* Top Banner & Status do Caixa */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className={\`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl shadow-inner border \${
                data.isOpen
                  ? 'bg-emerald-600/20 text-emerald-400 border-emerald-500/30'
                  : 'bg-red-600/20 text-red-400 border-red-500/30'
              }\`}>
                <i className="fa-solid fa-cash-register"></i>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-black text-white tracking-tight">Controle de Caixa & Turno</h2>
                  <span className={\`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase border \${
                    data.isOpen
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      : 'bg-red-500/20 text-red-300 border-red-500/30'
                  }\`}>
                    {data.isOpen ? \`Turno #\${data.shift.shift_number} Ativo\` : 'Caixa Fechado'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {data.isOpen ? (
                    <span>
                      Aberto por <strong className="text-white">{data.shift.opened_by}</strong> às{' '}
                      {new Date(data.shift.opened_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} • Fundo inicial:{' '}
                      <strong className="text-emerald-400">R$ {Number(data.shift.initial_balance).toFixed(2).replace('.', ',')}</strong>
                    </span>
                  ) : (
                    'Nenhum turno em andamento. Abra o caixa para iniciar os lançamentos do dia.'
                  )}
                </p>
              </div>
            </div>

            {/* Ações Rápidas do Cabeçalho */}
            <div className="flex flex-wrap items-center gap-2.5">
              {data.isOpen ? (
                <>
                  <button
                    onClick={() => {
                      setMovementType('SUPPLEMENT');
                      setMovementAmountInput('');
                      setMovementReasonInput('Troco extra em notas e moedas');
                      setIsMovementModalOpen(true);
                    }}
                    className="bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 active:scale-95 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition"
                    title="Adicionar dinheiro de troco na gaveta"
                  >
                    <i className="fa-solid fa-arrow-down text-emerald-400"></i>
                    <span>+ Suprimento</span>
                  </button>

                  <button
                    onClick={() => {
                      setMovementType('BLEED');
                      setMovementAmountInput('');
                      setMovementReasonInput('Retirada de segurança para o cofre');
                      setIsMovementModalOpen(true);
                    }}
                    className="bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/30 active:scale-95 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition"
                    title="Retirar dinheiro da gaveta (sangria de segurança ou despesa)"
                  >
                    <i className="fa-solid fa-arrow-up text-red-400"></i>
                    <span>- Sangria</span>
                  </button>

                  <button
                    onClick={() => printShiftReport(data.shift, false)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition"
                    title="Imprimir posição atual do caixa (Leitura X 80mm)"
                  >
                    <i className="fa-solid fa-print"></i>
                    <span className="hidden sm:inline">Leitura X</span>
                  </button>

                  <button
                    onClick={() => {
                      setCountedCashInput(expectedCash.toFixed(2));
                      setCountedCreditInput((summary.credit_sales || 0).toFixed(2));
                      setCountedDebitInput((summary.debit_sales || 0).toFixed(2));
                      setCountedPixInput((summary.pix_sales || 0).toFixed(2));
                      setIsCloseModalOpen(true);
                    }}
                    className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 active:scale-95 text-xs font-black px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-lg shadow-orange-950/40 transition"
                  >
                    <i className="fa-solid fa-lock"></i>
                    <span>Fechar Turno</span>
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setIsOpenModalOpen(true)}
                  className="bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-bold px-5 py-2.5 rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition"
                >
                  <i className="fa-solid fa-key"></i>
                  <span>Abrir Caixa do Dia</span>
                </button>
              )}
            </div>
          </div>

          {/* Abas: Turno Atual vs Histórico */}
          <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
            <button
              onClick={() => setActiveSubTab('CURRENT')}
              className={\`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                activeSubTab === 'CURRENT'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }\`}
            >
              <i className="fa-solid fa-receipt"></i>
              <span>Turno em Andamento</span>
            </button>
            <button
              onClick={() => setActiveSubTab('HISTORY')}
              className={\`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                activeSubTab === 'HISTORY'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }\`}
            >
              <i className="fa-solid fa-clock-rotate-left"></i>
              <span>Histórico de Fechamentos ({history.length})</span>
            </button>
          </div>

          {activeSubTab === 'CURRENT' ? (
            data.isOpen ? (
              <div className="space-y-6">
                
                {/* 4 Cards de Métricas em Destaque */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  
                  {/* Dinheiro na Gaveta (Esperado) */}
                  <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl p-5 shadow-lg relative overflow-hidden">
                    <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-2">
                      <span>Dinheiro em Gaveta</span>
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-sm font-black">
                        💵
                      </div>
                    </div>
                    <div className="text-2xl font-black text-emerald-400">
                      R$ {expectedCash.toFixed(2).replace('.', ',')}
                    </div>
                    <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
                      <div className="flex justify-between">
                        <span>Fundo inicial:</span>
                        <strong className="text-slate-300">R$ {Number(summary.initial_balance || 0).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="flex justify-between text-emerald-400">
                        <span>+ Suprimentos:</span>
                        <strong>+ R$ {Number(summary.total_supplements || 0).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="flex justify-between text-red-400">
                        <span>- Sangrias:</span>
                        <strong>- R$ {Number(summary.total_bleeds || 0).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>+ Vendas em dinheiro:</span>
                        <strong className="text-white">+ R$ {Number(summary.cash_sales || 0).toFixed(2).replace('.', ',')}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Cartões (Crédito + Débito) */}
                  <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-lg">
                    <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-2">
                      <span>Cartões (POS / TEF)</span>
                      <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center text-sm font-black">
                        💳
                      </div>
                    </div>
                    <div className="text-2xl font-black text-white">
                      R$ {(Number(summary.credit_sales || 0) + Number(summary.debit_sales || 0)).toFixed(2).replace('.', ',')}
                    </div>
                    <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
                      <div className="flex justify-between">
                        <span>Crédito:</span>
                        <strong className="text-slate-300">R$ {Number(summary.credit_sales || 0).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Débito:</span>
                        <strong className="text-slate-300">R$ {Number(summary.debit_sales || 0).toFixed(2).replace('.', ',')}</strong>
                      </div>
                    </div>
                  </div>

                  {/* PIX */}
                  <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-lg">
                    <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-2">
                      <span>PIX Recebido</span>
                      <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center text-sm font-black">
                        💠
                      </div>
                    </div>
                    <div className="text-2xl font-black text-teal-400">
                      R$ {Number(summary.pix_sales || 0).toFixed(2).replace('.', ',')}
                    </div>
                    <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
                      <div className="flex justify-between">
                        <span>Recebimento instantâneo:</span>
                        <strong className="text-teal-300">Direto na conta</strong>
                      </div>
                    </div>
                  </div>

                  {/* Faturamento Total do Turno */}
                  <div className="bg-slate-900 border border-purple-500/30 rounded-3xl p-5 shadow-lg">
                    <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-2">
                      <span>Total de Vendas</span>
                      <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center text-sm font-black">
                        📊
                      </div>
                    </div>
                    <div className="text-2xl font-black text-purple-400">
                      R$ {Number(summary.total_sales || 0).toFixed(2).replace('.', ',')}
                    </div>
                    <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
                      <div className="flex justify-between">
                        <span>Pedidos finalizados:</span>
                        <strong className="text-white">{summary.orders_count || 0} pedidos</strong>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Movimentações de Caixa (Sangrias e Suprimentos) */}
                <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
                  <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <i className="fa-solid fa-money-bill-transfer text-emerald-400"></i>
                      <span>Movimentações de Sangria & Suprimento ({data.movements.length})</span>
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800/80 bg-slate-950/40 text-[11px] uppercase tracking-wider text-slate-400 font-extrabold">
                          <th className="py-3 px-6">Tipo</th>
                          <th className="py-3 px-6">Motivo / Justificativa</th>
                          <th className="py-3 px-6">Operador</th>
                          <th className="py-3 px-6">Horário</th>
                          <th className="py-3 px-6 text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {data.movements.length === 0 ? (
                          <tr>
                            <td colSpan="5" className="py-8 text-center text-slate-500">
                              Nenhuma sangria ou suprimento registrado neste turno.
                            </td>
                          </tr>
                        ) : (
                          data.movements.map((m) => (
                            <tr key={m.id} className="hover:bg-slate-800/30 transition">
                              <td className="py-3 px-6">
                                <span className={\`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold \${
                                  m.type === 'SUPPLEMENT'
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-red-500/20 text-red-300 border border-red-500/30'
                                }\`}>
                                  <i className={\`fa-solid \${m.type === 'SUPPLEMENT' ? 'fa-arrow-down' : 'fa-arrow-up'}\`}></i>
                                  <span>{m.type === 'SUPPLEMENT' ? 'Suprimento (Entrada)' : 'Sangria (Retirada)'}</span>
                                </span>
                              </td>
                              <td className="py-3 px-6 font-medium text-white">{m.reason}</td>
                              <td className="py-3 px-6 text-slate-400">{m.operator_name || 'Operador'}</td>
                              <td className="py-3 px-6 text-slate-500">
                                {new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                              </td>
                              <td className={\`py-3 px-6 text-right font-mono font-bold text-sm \${
                                m.type === 'SUPPLEMENT' ? 'text-emerald-400' : 'text-red-400'
                              }\`}>
                                {m.type === 'SUPPLEMENT' ? '+' : '-'} R$ {Number(m.amount).toFixed(2).replace('.', ',')}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>
            ) : (
              /* ESTADO: CAIXA FECHADO */
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-10 text-center shadow-xl max-w-xl mx-auto space-y-4">
                <div className="w-16 h-16 rounded-3xl bg-red-600/20 text-red-400 border border-red-500/30 flex items-center justify-center text-3xl mx-auto shadow-inner">
                  <i className="fa-solid fa-lock"></i>
                </div>
                <div>
                  <h3 className="text-xl font-black text-white">Nenhum Turno de Caixa Aberto</h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                    Inicie o expediente abrindo o caixa com o fundo de troco para liberar os lançamentos no PDV e balcão.
                  </p>
                </div>
                <button
                  onClick={() => setIsOpenModalOpen(true)}
                  className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm shadow-lg shadow-emerald-600/30 transition active:scale-95 inline-flex items-center gap-2"
                >
                  <i className="fa-solid fa-key"></i>
                  <span>Abrir Caixa Agora</span>
                </button>
              </div>
            )
          ) : (
            /* ABA HISTÓRICO DE FECHAMENTOS */
            <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
              <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <i className="fa-solid fa-file-invoice-dollar text-purple-400"></i>
                  <span>Turnos Fechados Recentemente</span>
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800/80 bg-slate-950/40 text-[11px] uppercase tracking-wider text-slate-400 font-extrabold">
                      <th className="py-3 px-6">Turno</th>
                      <th className="py-3 px-6">Abertura / Fechamento</th>
                      <th className="py-3 px-6">Operadores</th>
                      <th className="py-3 px-6">Dinheiro Esperado</th>
                      <th className="py-3 px-6">Dinheiro Contado</th>
                      <th className="py-3 px-6">Diferença (Sobra/Falta)</th>
                      <th className="py-3 px-6 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {history.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="py-8 text-center text-slate-500">
                          Nenhum histórico de turno registrado ainda.
                        </td>
                      </tr>
                    ) : (
                      history.map((h) => {
                        const diff = Number(h.difference_cash || 0);
                        return (
                          <tr key={h.id} className="hover:bg-slate-800/30 transition">
                            <td className="py-4 px-6 font-bold text-white">
                              Turno #{h.shift_number}
                            </td>
                            <td className="py-4 px-6 text-slate-400 space-y-0.5">
                              <div>Aberto: {new Date(h.opened_at).toLocaleDateString('pt-BR')} {new Date(h.opened_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                              {h.closed_at && (
                                <div className="text-[11px] text-slate-500">Fechado: {new Date(h.closed_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                              )}
                            </td>
                            <td className="py-4 px-6 text-slate-300">
                              <div>Aberto: <strong>{h.opened_by}</strong></div>
                              {h.closed_by && <div className="text-slate-500 text-[11px]">Fechou: {h.closed_by}</div>}
                            </td>
                            <td className="py-4 px-6 font-mono text-slate-300">
                              R$ {Number(h.expected_cash || 0).toFixed(2).replace('.', ',')}
                            </td>
                            <td className="py-4 px-6 font-mono font-bold text-white">
                              R$ {Number(h.final_cash_counted || 0).toFixed(2).replace('.', ',')}
                            </td>
                            <td className="py-4 px-6">
                              <span className={\`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold \${
                                diff === 0
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : diff > 0
                                  ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                  : 'bg-red-500/20 text-red-300 border border-red-500/30'
                              }\`}>
                                <span>{diff === 0 ? '✓ Batido' : (diff > 0 ? \`+ R$ \${diff.toFixed(2)} (Sobra)\` : \`- R$ \${Math.abs(diff).toFixed(2)} (Falta)\`)}</span>
                              </span>
                            </td>
                            <td className="py-4 px-6 text-right">
                              <button
                                onClick={() => printShiftReport(h, true)}
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition flex items-center gap-1.5 ml-auto"
                                title="Reimprimir Comprovante de Fechamento"
                              >
                                <i className="fa-solid fa-print text-xs"></i>
                                <span>Reimprimir</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* MODAL 1: ABRIR CAIXA DO DIA */}
          {/* ========================================================================= */}
          {isOpenModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 w-full max-w-md shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center text-lg">
                      <i className="fa-solid fa-key"></i>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Abertura de Caixa</h3>
                      <p className="text-xs text-slate-400">Informe o fundo de troco da gaveta</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsOpenModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <form onSubmit={handleOpenShift} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Fundo de Troco Inicial (R$)
                    </label>
                    <input
                      type="number"
                      step="0.50"
                      min="0"
                      autoFocus
                      placeholder="Ex: 150.00"
                      value={initialBalanceInput}
                      onChange={(e) => setInitialBalanceInput(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-3 text-lg font-black text-emerald-400 font-mono text-center focus:outline-none focus:border-emerald-500"
                      required
                    />
                    <div className="flex justify-center gap-2 mt-2">
                      {[50, 100, 150, 200].map(val => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setInitialBalanceInput(val.toFixed(2))}
                          className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-white text-xs border border-slate-800"
                        >
                          R$ {val}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Operador Responsável
                    </label>
                    <input
                      type="text"
                      disabled
                      value={currentUser?.name || 'Operador de Caixa'}
                      className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-400 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Observação de Abertura (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Notas de R$ 5 e moedas de R$ 1..."
                      value={openNotesInput}
                      onChange={(e) => setOpenNotesInput(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsOpenModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition"
                    >
                      <i className="fa-solid fa-check"></i>
                      <span>Confirmar Abertura</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* MODAL 2: SANGRIA & SUPRIMENTO DE CAIXA */}
          {/* ========================================================================= */}
          {isMovementModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 w-full max-w-md shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                  <div className="flex items-center gap-3">
                    <div className={\`w-10 h-10 rounded-xl flex items-center justify-center text-lg \${
                      movementType === 'SUPPLEMENT'
                        ? 'bg-emerald-600/20 text-emerald-400'
                        : 'bg-red-600/20 text-red-400'
                    }\`}>
                      <i className={\`fa-solid \${movementType === 'SUPPLEMENT' ? 'fa-arrow-down' : 'fa-arrow-up'}\`}></i>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">
                        {movementType === 'SUPPLEMENT' ? 'Suprimento de Caixa' : 'Sangria de Caixa'}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {movementType === 'SUPPLEMENT' ? 'Entrada de troco na gaveta' : 'Retirada de dinheiro da gaveta'}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsMovementModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <form onSubmit={handleSaveMovement} className="space-y-4">
                  {/* Seletor do Tipo */}
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setMovementType('BLEED');
                        setMovementReasonInput('Retirada de segurança para o cofre');
                      }}
                      className={\`py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 \${
                        movementType === 'BLEED'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }\`}
                    >
                      <i className="fa-solid fa-arrow-up"></i>
                      <span>Sangria (Retirada)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMovementType('SUPPLEMENT');
                        setMovementReasonInput('Troco extra em notas e moedas');
                      }}
                      className={\`py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 \${
                        movementType === 'SUPPLEMENT'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }\`}
                    >
                      <i className="fa-solid fa-arrow-down"></i>
                      <span>Suprimento (Entrada)</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Valor da Movimentação (R$)
                    </label>
                    <input
                      type="number"
                      step="0.50"
                      min="0.50"
                      autoFocus
                      placeholder="0,00"
                      value={movementAmountInput}
                      onChange={(e) => setMovementAmountInput(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-3 text-lg font-black font-mono text-center text-white focus:outline-none focus:border-indigo-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Motivo / Justificativa
                    </label>
                    <input
                      type="text"
                      placeholder="Descreva o motivo..."
                      value={movementReasonInput}
                      onChange={(e) => setMovementReasonInput(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                      required
                    />
                    {/* Sugestões Rápidas */}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {[
                        'Retirada para o cofre',
                        'Troco extra em moedas',
                        'Pagamento de fornecedor',
                        'Compra urgente de gelo'
                      ].map(sug => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setMovementReasonInput(sug)}
                          className="text-[10px] bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-white px-2 py-0.5 rounded-md border border-slate-800 transition"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsMovementModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingMovement}
                      className={\`px-5 py-2.5 rounded-xl text-white text-xs font-bold flex items-center gap-2 shadow-lg transition \${
                        movementType === 'SUPPLEMENT'
                          ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/30'
                          : 'bg-red-600 hover:bg-red-500 shadow-red-600/30'
                      }\`}
                    >
                      {isSavingMovement ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-check"></i>}
                      <span>Confirmar {movementType === 'SUPPLEMENT' ? 'Suprimento' : 'Sangria'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* MODAL 3: FECHAMENTO DE TURNO / CAIXA (REDUÇÃO Z & CONFERÊNCIA CEGA) */}
          {/* ========================================================================= */}
          {isCloseModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
                
                {/* Cabeçalho */}
                <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center text-xl">
                      <i className="fa-solid fa-lock"></i>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Fechamento de Turno #{data.shift?.shift_number}</h3>
                      <p className="text-xs text-slate-400">Conferência dos valores em dinheiro e comprovantes</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsCloseModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <form onSubmit={handleCloseShift} className="flex-1 overflow-y-auto p-5 space-y-4">
                  
                  {/* Contagem de Dinheiro Físico */}
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
                    <label className="block text-xs font-bold text-white uppercase tracking-wider">
                      1. Dinheiro Contado na Gaveta (R$)
                    </label>
                    <input
                      type="number"
                      step="0.10"
                      min="0"
                      autoFocus
                      placeholder="0,00"
                      value={countedCashInput}
                      onChange={(e) => setCountedCashInput(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-lg font-black font-mono text-center text-white focus:outline-none focus:border-amber-500"
                      required
                    />

                    {/* Comparador de Diferença em Tempo Real */}
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                      <div>
                        <span className="text-slate-400">Esperado pelo sistema: </span>
                        <strong className="text-white font-mono">R$ {expectedCash.toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className={\`font-extrabold px-2.5 py-0.5 rounded-full text-xs font-mono \${
                        diffCash === 0
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : diffCash > 0
                          ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                          : 'bg-red-500/20 text-red-300 border border-red-500/30 animate-pulse'
                      }\`}>
                        {diffCash === 0 ? '✓ Caixa Batido' : (diffCash > 0 ? \`+ Sobra: R$ \${diffCash.toFixed(2)}\` : \`- Falta: R$ \${Math.abs(diffCash).toFixed(2)}\`)}
                      </div>
                    </div>
                  </div>

                  {/* Comprovantes de Cartões e PIX */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                        Cartão Crédito (R$)
                      </label>
                      <input
                        type="number"
                        step="0.10"
                        value={countedCreditInput}
                        onChange={(e) => setCountedCreditInput(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                        Cartão Débito (R$)
                      </label>
                      <input
                        type="number"
                        step="0.10"
                        value={countedDebitInput}
                        onChange={(e) => setCountedDebitInput(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                        PIX Conferido (R$)
                      </label>
                      <input
                        type="number"
                        step="0.10"
                        value={countedPixInput}
                        onChange={(e) => setCountedPixInput(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Observação / Justificativa de Fechamento (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Tudo conferido sem sobras..."
                      value={closeNotesInput}
                      onChange={(e) => setCloseNotesInput(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="p-4 border-t border-slate-800 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => printShiftReport(data.shift, true)}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1.5"
                    >
                      <i className="fa-solid fa-print"></i>
                      <span>Imprimir Redução Z</span>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsCloseModalOpen(false)}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={isClosingShift}
                        className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-black flex items-center gap-2 shadow-lg shadow-orange-950/40 disabled:opacity-50"
                      >
                        {isClosingShift ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-lock"></i>}
                        <span>Confirmar Fechamento</span>
                      </button>
                    </div>
                  </div>

                </form>

              </div>
            </div>
          )}

        </motion.div>
      );
    }
`;

// Injetar CashShiftView antes de ReactDOM.createRoot
const renderAnchor = 'ReactDOM.createRoot(document.getElementById(\'root\')).render(<App />);';
if (!html.includes(renderAnchor)) {
  console.error('Cannot find renderAnchor!');
  process.exit(1);
}

html = html.replace(renderAnchor, cashShiftViewCode + '\n\n    ' + renderAnchor);
console.log('1. Injected CashShiftView component.');

// =========================================================================
// 2. ADICIONAR "Caixa & Turno" EM managementItems E visibleManagementItems
// =========================================================================
const teamManagementAnchor = `{ id: 'team', label: 'Equipe & Operadores', icon: 'fa-users-gear', color: 'text-indigo-400', count: (storeUsers || []).length, desc: 'Perfis de acesso, operadores e PINs' }`;
const newCashManagement = `{ id: 'team', label: 'Equipe & Operadores', icon: 'fa-users-gear', color: 'text-indigo-400', count: (storeUsers || []).length, desc: 'Perfis de acesso, operadores e PINs' },
        { id: 'cash-shift', label: 'Caixa & Turno', icon: 'fa-cash-register', color: 'text-emerald-400', desc: 'Abertura, sangrias, suprimentos e fechamento' }`;

if (!html.includes(teamManagementAnchor)) {
  console.error('Cannot find teamManagementAnchor!');
  process.exit(1);
}
html = html.replace(teamManagementAnchor, newCashManagement);
console.log('2. Injected cash-shift into managementItems.');

// Permitir CASHIER acessar cash-shift
const cashierFilterAnchor = `return ['menu', 'zones', 'coupons', 'hours', 'whatsapp'].includes(item.id);`;
const cashierFilterReplacement = `return ['cash-shift', 'menu', 'zones', 'coupons', 'hours', 'whatsapp'].includes(item.id);`;
if (html.includes(cashierFilterAnchor)) {
  html = html.replace(cashierFilterAnchor, cashierFilterReplacement);
  console.log('3. Allowed CASHIER role to access cash-shift.');
}

// =========================================================================
// 3. MONTAR CashShiftView DENTRO DO AnimatePresence
// =========================================================================
const tablesPresenceAnchor = `{activeTab === 'tables' && (
                <TablesView
                  key="tables"
                  tenantSlug={tenantSlug}
                  currentUser={currentUser}
                  products={products}
                  showToast={showToast}
                  onPrintOrder={(order) => setPrintOrder(order)}
                />
              )}`;

const cashShiftPresenceCode = `

              {activeTab === 'cash-shift' && (
                <CashShiftView
                  key="cash-shift"
                  tenantSlug={tenantSlug}
                  currentUser={currentUser}
                  showToast={showToast}
                />
              )}`;

if (!html.includes(tablesPresenceAnchor)) {
  console.error('Cannot find tablesPresenceAnchor!');
  process.exit(1);
}
html = html.replace(tablesPresenceAnchor, tablesPresenceAnchor + cashShiftPresenceCode);
console.log('4. Mounted CashShiftView in AnimatePresence.');

fs.writeFileSync(targetFile, html, 'utf8');
console.log('🎉 index.html successfully patched with Cash Shift Management!');
