const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\restaurant-kds\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Adicionar state isAuthenticated no App
const stateAnchor = "const [isSubModalOpen, setIsSubModalOpen] = useState(false);";
const stateNew = `${stateAnchor}
      const [isAuthenticated, setIsAuthenticated] = useState(() => {
        try {
          return !!localStorage.getItem('kds_auth_' + tenantSlug);
        } catch (e) {
          return true;
        }
      });`;
src = src.replace(stateAnchor, stateNew);

// 2. Adicionar função handleLogout no App
const logoutAnchor = `const toggleAudio = () => {`;
const logoutNew = `const handleLogout = () => {
        try {
          localStorage.removeItem('kds_auth_' + tenantSlug);
        } catch (e) {}
        setIsAuthenticated(false);
        showToast('Sessão encerrada com sucesso', 'info');
      };

      const toggleAudio = () => {`;
src = src.replace(logoutAnchor, logoutNew);

// 3. Adicionar botão "Sair" no header de ações
const headerExitAnchor = `{/* Link para Abrir Loja do Cliente */}`;
const headerExitNew = `{/* Botão Sair / Logout */}
              <button
                onClick={handleLogout}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-red-950/40 text-slate-400 hover:text-red-400 border border-slate-700/80 hover:border-red-500/30 flex items-center gap-1.5 transition"
                title="Sair do Painel"
              >
                <i className="fa-solid fa-right-from-bracket"></i>
                <span className="hidden md:inline">Sair</span>
              </button>

              {/* Link para Abrir Loja do Cliente */}`;
src = src.replace(headerExitAnchor, headerExitNew);

// 4. Bloquear visualização se !isAuthenticated e renderizar a tela de login protegida
const renderKdsAnchor = `return (
        <div className="flex flex-col min-h-screen">`;

const renderKdsNew = `if (!isAuthenticated) {
        return (
          <KdsLoginScreen
            store={store}
            slug={tenantSlug}
            onSuccess={() => {
              setIsAuthenticated(true);
              loadInitialData();
              showToast('Acesso liberado com sucesso!', 'success');
            }}
          />
        );
      }

      return (
        <div className="flex flex-col min-h-screen">`;
src = src.replace(renderKdsAnchor, renderKdsNew);

// 5. Adicionar o componente KdsLoginScreen no final do script
const componentAnchor = `    // ==========================================
    // COMPONENTE: MenuView (Gestor de Cardápio Completo)
    // ==========================================`;

const kdsLoginComponent = `    // ==========================================
    // COMPONENTE: KdsLoginScreen (Tela de Bloqueio & Senha do KDS)
    // ==========================================
    function KdsLoginScreen({ store, slug, onSuccess }) {
      const [password, setPassword] = useState('');
      const [loading, setLoading] = useState(false);
      const [error, setError] = useState(null);
      const [showPass, setShowPass] = useState(false);

      const handleSubmit = async (e) => {
        e.preventDefault();
        if (!password) return;
        setLoading(true);
        setError(null);
        try {
          const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ emailOrSlug: slug, password })
          });
          const data = await res.json();
          if (res.ok && data.success) {
            localStorage.setItem('kds_auth_' + slug, JSON.stringify({
              token: data.token,
              tenant: data.tenant,
              savedAt: Date.now()
            }));
            onSuccess();
          } else {
            setError(data.error || 'Senha incorreta');
          }
        } catch (err) {
          setError('Erro de conexão ao validar senha');
        }
        setLoading(false);
      };

      return (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden text-slate-100">
          <div className="absolute -top-40 -left-40 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-orange-600/10 rounded-full blur-3xl pointer-events-none"></div>

          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 shadow-2xl relative z-10"
          >
            <div className="text-center mb-6">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-red-600 to-orange-500 flex items-center justify-center shadow-lg shadow-red-950/50 mx-auto mb-3">
                <i className="fa-solid fa-lock text-2xl text-white"></i>
              </div>
              <h2 className="text-xl font-black text-white">{store?.name || 'Painel KDS Cozinha'}</h2>
              <p className="text-xs text-slate-400 mt-1">Digite sua senha para desbloquear a operação</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-bold text-slate-300">Senha do Restaurante</label>
                  <span className="text-[10px] text-slate-500">Padrão demo: 123456</span>
                </div>
                <div className="relative">
                  <i className="fa-solid fa-key absolute left-3.5 top-3.5 text-slate-500 text-xs"></i>
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Sua senha de acesso"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-10 py-3 text-xs text-white placeholder-slate-500 outline-none focus:border-red-500 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3.5 top-3.5 text-slate-500 hover:text-slate-300 text-xs"
                  >
                    <i className={\`fa-regular \${showPass ? 'fa-eye-slash' : 'fa-eye'}\`}></i>
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-300 text-xs flex items-center gap-2">
                  <i className="fa-solid fa-circle-exclamation text-red-400"></i>
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-gradient-to-r from-red-600 to-orange-500 hover:from-red-500 hover:to-orange-400 text-white font-black text-xs rounded-xl shadow-lg shadow-red-950/50 transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? (
                  <span>Verificando...</span>
                ) : (
                  <>
                    <i className="fa-solid fa-right-to-bracket"></i>
                    <span>Entrar no Painel</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setPassword('123456')}
                className="w-full py-2 bg-slate-800/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-[11px] font-bold rounded-xl border border-slate-700/60 transition"
              >
                ⚡ Preencher Senha Padrão (123456)
              </button>
            </form>
          </motion.div>
        </div>
      );
    }

${componentAnchor}`;

src = src.replace(componentAnchor, kdsLoginComponent);

fs.writeFileSync(filePath, src, 'utf8');
console.log('KDS patched with Login Screen! Lines:', src.split('\n').length);
