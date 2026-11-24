const fs = require('fs');
const path = require('path');

const targetFile = path.resolve(__dirname, '../restaurant-kds/index.html');
let html = fs.readFileSync(targetFile, 'utf8');

console.log('Original file size:', html.length);

// 1. Injetar componentes SwitchUserModal e TeamView antes de ReactDOM.createRoot
const modalAndTeamViewCode = `
    // =========================================================================
    // COMPONENTE: MODAL DE TROCA RÁPIDA DE OPERADOR VIA PIN
    // =========================================================================
    function SwitchUserModal({ isOpen, onClose, tenantSlug, currentUser, users, onUserSwitched, showToast }) {
      const [pin, setPin] = useState('');
      const [errorMsg, setErrorMsg] = useState('');
      const [isLoading, setIsLoading] = useState(false);

      useEffect(() => {
        if (isOpen) {
          setPin('');
          setErrorMsg('');
          setIsLoading(false);
        }
      }, [isOpen]);

      useEffect(() => {
        const handleKeyDown = (e) => {
          if (!isOpen) return;
          if (e.key >= '0' && e.key <= '9') {
            handleDigit(e.key);
          } else if (e.key === 'Backspace') {
            handleBackspace();
          } else if (e.key === 'Escape') {
            onClose();
          }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
      }, [isOpen, pin, isLoading]);

      const handleDigit = (digit) => {
        if (pin.length >= 4 || isLoading) return;
        const nextPin = pin + digit;
        setPin(nextPin);
        setErrorMsg('');
        if (nextPin.length === 4) {
          submitPin(nextPin);
        }
      };

      const handleBackspace = () => {
        if (isLoading) return;
        setPin(prev => prev.slice(0, -1));
        setErrorMsg('');
      };

      const handleClear = () => {
        if (isLoading) return;
        setPin('');
        setErrorMsg('');
      };

      const submitPin = async (enteredPin) => {
        try {
          setIsLoading(true);
          setErrorMsg('');
          const res = await fetch(\`/api/\${tenantSlug}/users/switch-pin\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pin: enteredPin })
          });
          const data = await res.json();
          if (res.ok && data.success && data.user) {
            onUserSwitched(data.user);
            onClose();
          } else {
            setErrorMsg(data.error || 'PIN incorreto. Tente novamente.');
            setPin('');
          }
        } catch (e) {
          setErrorMsg('Erro de conexão ao validar PIN.');
          setPin('');
        } finally {
          setIsLoading(false);
        }
      };

      if (!isOpen) return null;

      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 w-full max-w-md shadow-2xl shadow-black/80 flex flex-col items-center relative overflow-hidden">
            
            {/* Botão Fechar */}
            <button
              onClick={onClose}
              className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>

            {/* Ícone e Título */}
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-2xl text-white shadow-lg shadow-indigo-600/30 mb-3">
              <i className="fa-solid fa-id-badge"></i>
            </div>
            <h2 className="text-xl font-black text-white tracking-tight">Trocar Operador de Turno</h2>
            <p className="text-xs text-slate-400 mt-1 text-center">
              Digite seu <strong className="text-white">PIN de 4 dígitos</strong> para assumir o controle do painel
            </p>

            {/* Operador Atual */}
            <div className="mt-4 px-3.5 py-1.5 rounded-full bg-slate-950/60 border border-slate-800 flex items-center gap-2 text-xs">
              <span className="text-slate-400">Operador atual:</span>
              <span className="font-bold text-white flex items-center gap-1.5">
                <span>{currentUser.role === 'ADMIN' ? '👑' : currentUser.role === 'CASHIER' ? '💳' : '👨‍🍳'}</span>
                <span>{currentUser.name}</span>
              </span>
              <span className={\`text-[10px] font-extrabold px-2 py-0.5 rounded-full \${
                currentUser.role === 'ADMIN' ? 'bg-indigo-500/20 text-indigo-300' :
                currentUser.role === 'CASHIER' ? 'bg-emerald-500/20 text-emerald-300' :
                'bg-amber-500/20 text-amber-300'
              }\`}>
                {currentUser.role}
              </span>
            </div>

            {/* Indicador de Bolinhas do PIN */}
            <div className="flex items-center gap-4 my-6">
              {[0, 1, 2, 3].map(i => (
                <div
                  key={i}
                  className={\`w-4 h-4 rounded-full transition-all duration-200 \${
                    i < pin.length
                      ? 'bg-indigo-500 scale-125 shadow-md shadow-indigo-500/50'
                      : 'bg-slate-800 border border-slate-700'
                  }\`}
                />
              ))}
            </div>

            {/* Mensagem de Erro ou Validação */}
            <div className="h-6 flex items-center justify-center mb-2">
              {errorMsg && (
                <p className="text-xs font-bold text-red-400 flex items-center gap-1.5 animate-pulse">
                  <i className="fa-solid fa-triangle-exclamation"></i>
                  <span>{errorMsg}</span>
                </p>
              )}
              {isLoading && (
                <p className="text-xs font-bold text-indigo-400 flex items-center gap-1.5">
                  <i className="fa-solid fa-circle-notch fa-spin"></i>
                  <span>Validando PIN...</span>
                </p>
              )}
            </div>

            {/* Teclado Numérico Touch-Friendly */}
            <div className="grid grid-cols-3 gap-3 w-full max-w-[280px]">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(num => (
                <button
                  key={num}
                  onClick={() => handleDigit(num)}
                  disabled={isLoading}
                  className="h-14 rounded-2xl bg-slate-800/80 hover:bg-slate-700 active:scale-95 text-xl font-black text-white border border-slate-700/60 shadow-sm transition flex items-center justify-center disabled:opacity-50"
                >
                  {num}
                </button>
              ))}
              <button
                onClick={handleClear}
                disabled={isLoading || pin.length === 0}
                className="h-14 rounded-2xl bg-slate-950/60 hover:bg-slate-800 active:scale-95 text-xs font-bold text-slate-400 hover:text-white border border-slate-800 transition flex items-center justify-center disabled:opacity-30"
              >
                LIMPAR
              </button>
              <button
                onClick={() => handleDigit('0')}
                disabled={isLoading}
                className="h-14 rounded-2xl bg-slate-800/80 hover:bg-slate-700 active:scale-95 text-xl font-black text-white border border-slate-700/60 shadow-sm transition flex items-center justify-center disabled:opacity-50"
              >
                0
              </button>
              <button
                onClick={handleBackspace}
                disabled={isLoading || pin.length === 0}
                className="h-14 rounded-2xl bg-slate-950/60 hover:bg-slate-800 active:scale-95 text-base font-bold text-slate-400 hover:text-white border border-slate-800 transition flex items-center justify-center disabled:opacity-30"
              >
                <i className="fa-solid fa-delete-left"></i>
              </button>
            </div>

            {/* Atalhos rápidos para troca de perfil em demonstração */}
            <div className="mt-6 pt-4 border-t border-slate-800/80 w-full text-center">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider font-extrabold mb-2.5">
                Atalhos Rápidos de Teste
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {(users || []).map(u => (
                  <button
                    key={u.id}
                    onClick={() => {
                      setPin(u.pin);
                      submitPin(u.pin);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-xs text-slate-300 flex items-center gap-1.5 transition active:scale-95"
                    title={\`PIN: \${u.pin}\`}
                  >
                    <span>{u.role === 'ADMIN' ? '👑' : u.role === 'CASHIER' ? '💳' : '👨‍🍳'}</span>
                    <span className="font-semibold">{u.name}</span>
                    <span className="text-[9px] font-mono text-slate-500">[{u.pin}]</span>
                  </button>
                ))}
              </div>
            </div>

          </div>
        </div>
      );
    }

    // =========================================================================
    // COMPONENTE: GESTÃO DE EQUIPE & PERFIS DE ACESSO (TEAM VIEW)
    // =========================================================================
    function TeamView({ tenantSlug, currentUser, showToast, onUserUpdated }) {
      const [team, setTeam] = useState([]);
      const [isLoading, setIsLoading] = useState(true);
      const [isAddModalOpen, setIsAddModalOpen] = useState(false);
      const [isEditPinModalOpen, setIsEditPinModalOpen] = useState(false);
      const [activeEditingUser, setActiveEditingUser] = useState(null);
      
      const [newName, setNewName] = useState('');
      const [newRole, setNewRole] = useState('CASHIER');
      const [newPin, setNewPin] = useState('');
      const [isSaving, setIsSaving] = useState(false);
      const [editPinValue, setEditPinValue] = useState('');
      const [showPins, setShowPins] = useState({});

      const loadTeam = async () => {
        try {
          setIsLoading(true);
          const res = await fetch(\`/api/\${tenantSlug}/users\`);
          const data = await res.json();
          if (Array.isArray(data)) {
            setTeam(data);
          }
        } catch (e) {
          showToast('Erro ao carregar equipe.', 'error');
        } finally {
          setIsLoading(false);
        }
      };

      useEffect(() => {
        loadTeam();
      }, [tenantSlug]);

      const handleTogglePinVisibility = (userId) => {
        setShowPins(prev => ({ ...prev, [userId]: !prev[userId] }));
      };

      const handleCreateUser = async (e) => {
        e.preventDefault();
        if (!newName.trim() || !newPin.trim()) {
          showToast('Nome e PIN são obrigatórios.', 'error');
          return;
        }
        if (newPin.trim().length !== 4 || !/^\\d+$/.test(newPin.trim())) {
          showToast('O PIN deve conter exatamente 4 números.', 'error');
          return;
        }

        try {
          setIsSaving(true);
          const res = await fetch(\`/api/\${tenantSlug}/users\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: newName.trim(),
              role: newRole,
              pin: newPin.trim()
            })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast('✅ Operador cadastrado com sucesso!', 'success');
            setIsAddModalOpen(false);
            setNewName('');
            setNewPin('');
            setNewRole('CASHIER');
            loadTeam();
            if (onUserUpdated) onUserUpdated();
          } else {
            showToast(data.error || 'Erro ao criar operador.', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao salvar operador.', 'error');
        } finally {
          setIsSaving(false);
        }
      };

      const handleUpdatePin = async (e) => {
        e.preventDefault();
        if (!editPinValue.trim() || editPinValue.trim().length !== 4 || !/^\\d+$/.test(editPinValue.trim())) {
          showToast('O novo PIN deve ter exatamente 4 dígitos numéricos.', 'error');
          return;
        }

        try {
          setIsSaving(true);
          const res = await fetch(\`/api/\${tenantSlug}/users/\${activeEditingUser.id}\`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pin: editPinValue.trim() })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast('✅ PIN alterado com sucesso!', 'success');
            setIsEditPinModalOpen(false);
            setActiveEditingUser(null);
            setEditPinValue('');
            loadTeam();
            if (onUserUpdated) onUserUpdated();
          } else {
            showToast(data.error || 'Erro ao atualizar PIN.', 'error');
          }
        } catch (e) {
          showToast('Erro de conexão ao atualizar PIN.', 'error');
        } finally {
          setIsSaving(false);
        }
      };

      const handleToggleStatus = async (user) => {
        try {
          const res = await fetch(\`/api/\${tenantSlug}/users/\${user.id}\`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_active: user.is_active ? 0 : 1 })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast(user.is_active ? 'Operador desativado.' : 'Operador ativado.', 'info');
            loadTeam();
            if (onUserUpdated) onUserUpdated();
          }
        } catch (e) {
          showToast('Erro ao alterar status do operador.', 'error');
        }
      };

      const handleDeleteUser = async (user) => {
        if (user.id === currentUser.id) {
          showToast('Você não pode excluir o operador atualmente em uso.', 'error');
          return;
        }
        if (!confirm(\`Tem certeza que deseja remover o operador "\${user.name}"?\`)) return;

        try {
          const res = await fetch(\`/api/\${tenantSlug}/users/\${user.id}\`, {
            method: 'DELETE'
          });
          const data = await res.json();
          if (res.ok && data.success) {
            showToast('✅ Operador excluído com sucesso.', 'success');
            loadTeam();
            if (onUserUpdated) onUserUpdated();
          } else {
            showToast(data.error || 'Erro ao excluir operador.', 'error');
          }
        } catch (e) {
          showToast('Erro de rede ao excluir operador.', 'error');
        }
      };

      const adminCount = team.filter(u => u.role === 'ADMIN').length;
      const cashierCount = team.filter(u => u.role === 'CASHIER').length;
      const kitchenCount = team.filter(u => u.role === 'KITCHEN').length;

      return (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6"
        >
          {/* Top Banner */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center text-2xl shadow-inner">
                <i className="fa-solid fa-users-gear"></i>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-black text-white tracking-tight">Equipe & Perfis de Acesso</h2>
                  <span className="bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase">
                    RBAC & Turnos
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Controle de permissões para Caixas, Cozinheiros e Gerentes com login rápido via PIN.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsAddModalOpen(true)}
                className="bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition"
              >
                <i className="fa-solid fa-user-plus"></i>
                <span>+ Novo Operador</span>
              </button>
            </div>
          </div>

          {/* Cards Explicativos */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            
            {/* ADMIN */}
            <div className="bg-slate-900 border border-indigo-500/20 rounded-2xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-lg font-black">
                  👑
                </div>
                <span className="text-xs font-mono font-bold text-indigo-400 bg-indigo-950/60 border border-indigo-500/30 px-2.5 py-1 rounded-full">
                  {adminCount} {adminCount === 1 ? 'operador' : 'operadores'}
                </span>
              </div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>Gerente Geral</span>
                <span className="text-[10px] font-extrabold bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded">ADMIN</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Acesso irrestrito a todas as áreas: Relatórios & DRE financeiro, faturamento, gestão de equipe, cupons, taxas e chaves de API.
              </p>
              <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] text-slate-500 flex items-center gap-1.5">
                <i className="fa-solid fa-shield-check text-indigo-400"></i>
                <span>Controle total do restaurante</span>
              </div>
            </div>

            {/* CASHIER */}
            <div className="bg-slate-900 border border-emerald-500/20 rounded-2xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-lg font-black">
                  💳
                </div>
                <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-2.5 py-1 rounded-full">
                  {cashierCount} {cashierCount === 1 ? 'operador' : 'operadores'}
                </span>
              </div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>Caixa & Atendimento</span>
                <span className="text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded">CASHIER</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Lança pedidos no PDV (F2), gerencia KDS, despacha para motoboys e faz acerto do caixa da noite. Sem acesso a relatórios e configurações financeiras.
              </p>
              <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] text-slate-500 flex items-center gap-1.5">
                <i className="fa-solid fa-cash-register text-emerald-400"></i>
                <span>Operação de balcão e telefone</span>
              </div>
            </div>

            {/* KITCHEN */}
            <div className="bg-slate-900 border border-amber-500/20 rounded-2xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-lg font-black">
                  👨‍🍳
                </div>
                <span className="text-xs font-mono font-bold text-amber-400 bg-amber-950/60 border border-amber-500/30 px-2.5 py-1 rounded-full">
                  {kitchenCount} {kitchenCount === 1 ? 'operador' : 'operadores'}
                </span>
              </div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>Pizzaiolo / Cozinha</span>
                <span className="text-[10px] font-extrabold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded">KITCHEN</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Visão 100% limpa para a TV da cozinha. Somente pedidos em produção, alarme sonoro e impressão de comandas. Esconde faturamento e configurações.
              </p>
              <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] text-slate-500 flex items-center gap-1.5">
                <i className="fa-solid fa-fire-burner text-amber-400"></i>
                <span>Foco total em produzir rápido</span>
              </div>
            </div>

          </div>

          {/* Tabela de Operadores */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <i className="fa-solid fa-list-check text-indigo-400"></i>
                <span>Operadores Cadastrados ({team.length})</span>
              </h3>
              <button
                onClick={loadTeam}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 transition"
              >
                <i className={\`fa-solid fa-arrows-rotate \${isLoading ? 'fa-spin' : ''}\`}></i>
                <span>Atualizar</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800/80 bg-slate-950/40 text-[11px] uppercase tracking-wider text-slate-400 font-extrabold">
                    <th className="py-3 px-6">Operador</th>
                    <th className="py-3 px-6">Perfil / Cargo</th>
                    <th className="py-3 px-6">PIN de Acesso</th>
                    <th className="py-3 px-6">Status</th>
                    <th className="py-3 px-6 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {team.map((user) => {
                    const isCurrent = currentUser && currentUser.id === user.id;
                    const isPinVisible = showPins[user.id];

                    return (
                      <tr key={user.id} className="hover:bg-slate-800/30 transition">
                        
                        {/* Operador (Nome + Avatar) */}
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <div className={\`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-black shadow-sm \${
                              user.role === 'ADMIN' ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40' :
                              user.role === 'CASHIER' ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40' :
                              'bg-amber-600/30 text-amber-300 border border-amber-500/40'
                            }\`}>
                              {user.role === 'ADMIN' ? '👑' : user.role === 'CASHIER' ? '💳' : '👨‍🍳'}
                            </div>
                            <div>
                              <div className="font-bold text-white flex items-center gap-2">
                                <span>{user.name}</span>
                                {isCurrent && (
                                  <span className="bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[9px] font-extrabold px-2 py-0.2 rounded-full">
                                    Você
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-slate-500 font-mono">ID: {user.id}</span>
                            </div>
                          </div>
                        </td>

                        {/* Perfil / Cargo */}
                        <td className="py-4 px-6">
                          <span className={\`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold \${
                            user.role === 'ADMIN' ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30' :
                            user.role === 'CASHIER' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                            'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          }\`}>
                            <span>{user.role === 'ADMIN' ? 'Gerente (Admin)' : user.role === 'CASHIER' ? 'Caixa / PDV' : 'Cozinha / KDS'}</span>
                          </span>
                        </td>

                        {/* PIN de Acesso */}
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold tracking-widest text-slate-300 bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800">
                              {isPinVisible ? user.pin : '••••'}
                            </span>
                            <button
                              onClick={() => handleTogglePinVisibility(user.id)}
                              className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition"
                              title={isPinVisible ? "Ocultar PIN" : "Ver PIN"}
                            >
                              <i className={\`fa-solid \${isPinVisible ? 'fa-eye-slash' : 'fa-eye'} text-[11px]\`}></i>
                            </button>
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-4 px-6">
                          <button
                            onClick={() => handleToggleStatus(user)}
                            className={\`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold transition \${
                              user.is_active
                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25'
                                : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-700'
                            }\`}
                          >
                            <span className={\`w-1.5 h-1.5 rounded-full \${user.is_active ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}\`}></span>
                            <span>{user.is_active ? 'Ativo' : 'Inativo'}</span>
                          </button>
                        </td>

                        {/* Ações */}
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => {
                                setActiveEditingUser(user);
                                setEditPinValue('');
                                setIsEditPinModalOpen(true);
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-medium flex items-center gap-1.5 transition text-xs"
                              title="Alterar senha PIN deste operador"
                            >
                              <i className="fa-solid fa-key text-[11px] text-amber-400"></i>
                              <span>Trocar PIN</span>
                            </button>
                            
                            <button
                              onClick={() => handleDeleteUser(user)}
                              disabled={user.role === 'ADMIN' && adminCount <= 1}
                              className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-red-950/60 hover:text-red-400 text-slate-400 flex items-center justify-center transition disabled:opacity-30 disabled:cursor-not-allowed"
                              title={user.role === 'ADMIN' && adminCount <= 1 ? "Não é possível excluir o único administrador" : "Excluir operador"}
                            >
                              <i className="fa-solid fa-trash-can text-xs"></i>
                            </button>
                          </div>
                        </td>

                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* MODAL: NOVO OPERADOR */}
          {isAddModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 w-full max-w-md shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center text-lg">
                      <i className="fa-solid fa-user-plus"></i>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Novo Operador</h3>
                      <p className="text-xs text-slate-400">Cadastre um funcionário da sua loja</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsAddModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <form onSubmit={handleCreateUser} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Nome do Operador
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Matheus Balcão, Maria Pizzaiola..."
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Cargo / Perfil de Acesso
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="CASHIER">💳 Caixa & Atendimento (PDV, KDS e Despacho)</option>
                      <option value="KITCHEN">👨‍🍳 Cozinha & Pizzaria (Apenas KDS de Produção)</option>
                      <option value="ADMIN">👑 Gerente Geral (Acesso Total irrestrito)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      PIN de Acesso Rápido (4 dígitos)
                    </label>
                    <input
                      type="password"
                      maxLength={4}
                      placeholder="Ex: 5544"
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\\D/g, '').slice(0, 4))}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono tracking-widest focus:outline-none focus:border-indigo-500"
                      required
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      O operador digitará esse PIN no painel para assumir o turno.
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsAddModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition disabled:opacity-50"
                    >
                      {isSaving ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-check"></i>}
                      <span>Cadastrar Operador</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* MODAL: EDITAR PIN */}
          {isEditPinModalOpen && activeEditingUser && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 w-full max-w-sm shadow-2xl relative">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
                  <div>
                    <h3 className="text-base font-bold text-white">Alterar PIN</h3>
                    <p className="text-xs text-slate-400">{activeEditingUser.name}</p>
                  </div>
                  <button
                    onClick={() => setIsEditPinModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <form onSubmit={handleUpdatePin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Novo PIN (4 dígitos numéricos)
                    </label>
                    <input
                      type="password"
                      maxLength={4}
                      autoFocus
                      placeholder="Novo PIN..."
                      value={editPinValue}
                      onChange={(e) => setEditPinValue(e.target.value.replace(/\\D/g, '').slice(0, 4))}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono tracking-widest text-center focus:outline-none focus:border-amber-500"
                      required
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsEditPinModalOpen(false)}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-slate-950 text-xs font-black flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      {isSaving ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-key"></i>}
                      <span>Salvar Novo PIN</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

        </motion.div>
      );
    }
`;

const renderTarget = 'ReactDOM.createRoot(document.getElementById(\'root\')).render(<App />);';
if (!html.includes(renderTarget)) {
  console.error('Cannot find ReactDOM.createRoot target!');
  process.exit(1);
}

html = html.replace(renderTarget, modalAndTeamViewCode + '\n\n    ' + renderTarget);
console.log('Appended SwitchUserModal and TeamView components.');

fs.writeFileSync(targetFile, html, 'utf8');
console.log('Successfully saved step 1!');
