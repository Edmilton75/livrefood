const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\restaurant-kds\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Adicionar state products no App
const stateAnchor = "const [zones, setZones] = useState([]);";
const stateNew = `${stateAnchor}
      const [products, setProducts] = useState([]);`;
src = src.replace(stateAnchor, stateNew);

// 2. Adicionar fetch de products no loadInitialData
const fetchAnchor = `fetch(\`/api/\${tenantSlug}/business-hours\`)
          ]);`;
const fetchNew = `fetch(\`/api/\${tenantSlug}/business-hours\`),
            fetch(\`/api/\${tenantSlug}/products\`)
          ]);`;
src = src.replace(fetchAnchor, fetchNew);

// 3. Atualizar destructuring do Promise.all
const destructAnchor = "const [storeRes, ordersRes, driversRes, settleRes, wppRes, zonesRes, couponsRes, hoursRes] = await Promise.all([";
const destructNew = "const [storeRes, ordersRes, driversRes, settleRes, wppRes, zonesRes, couponsRes, hoursRes, productsRes] = await Promise.all([";
src = src.replace(destructAnchor, destructNew);

// 4. Adicionar tratamento de productsRes
const parseAnchor = `if (hoursRes.ok) {
            const hData = await hoursRes.json();
            if (hData.hours) setBusinessHours(hData.hours);
            if (hData.is_open !== undefined) setIsStoreOpen(hData.is_open === 1);
          }`;
const parseNew = `${parseAnchor}
          if (productsRes && productsRes.ok) {
            const pData = await productsRes.json();
            setProducts(Array.isArray(pData) ? pData : []);
          }`;
src = src.replace(parseAnchor, parseNew);

// 5. Adicionar ouvinte SSE para PRODUCT_UPDATED e PRODUCT_PAUSED_CHANGED
const sseAnchor = `if (type === 'ORDER_CREATED') {`;
const sseNew = `if (type === 'PRODUCT_UPDATED' || type === 'PRODUCT_PAUSED_CHANGED') {
              loadInitialData();
            }

            if (type === 'ORDER_CREATED') {`;
src = src.replace(sseAnchor, sseNew);

// 6. Adicionar a aba Cardápio na barra de navegação
const tabAnchor = `              <button
                onClick={() => setActiveTab('hours')}`;
const tabNew = `              <button
                onClick={() => setActiveTab('menu')}
                className={\`relative px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 \${
                  activeTab === 'menu' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }\`}
              >
                {activeTab === 'menu' && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="absolute inset-0 bg-red-600 rounded-xl shadow-md shadow-red-950/50"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <i className="fa-solid fa-utensils text-sm text-orange-400"></i>
                  <span>Cardápio</span>
                  {(products || []).length > 0 && (
                    <span className="bg-slate-800 text-slate-300 px-1.5 py-0.2 rounded-full text-[10px]">
                      {(products || []).length}
                    </span>
                  )}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('hours')}`;
src = src.replace(tabAnchor, tabNew);

// 7. Mudar o botão "Cardápio" do header para navegar direto na aba
const headerCardapioBtnAnchor = `<a
                href={\`/loja/\${tenantSlug}/cardapio\`}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition"
              >
                <i className="fa-solid fa-utensils text-slate-400"></i>
                <span>Cardápio</span>
              </a>`;
const headerCardapioBtnNew = `<button
                onClick={() => setActiveTab('menu')}
                className={\`px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition \${
                  activeTab === 'menu'
                    ? 'bg-orange-500/20 text-orange-300 border-orange-500/40 shadow-sm'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }\`}
              >
                <i className="fa-solid fa-utensils text-orange-400"></i>
                <span>Gerenciar Cardápio</span>
              </button>`;
src = src.replace(headerCardapioBtnAnchor, headerCardapioBtnNew);

// 8. Renderizar o MenuView nas abas
const renderAnchor = `{activeTab === 'hours' && (
                <BusinessHoursView
                  key="hours"
                  hours={businessHours}
                  isOpen={isStoreOpen}
                  tenantSlug={tenantSlug}
                  onRefresh={loadInitialData}
                  showToast={showToast}
                />
              )}`;
const renderNew = `${renderAnchor}

              {activeTab === 'menu' && (
                <MenuView
                  key="menu"
                  products={products}
                  tenantSlug={tenantSlug}
                  onRefresh={loadInitialData}
                  showToast={showToast}
                />
              )}`;
src = src.replace(renderAnchor, renderNew);

// 9. Adicionar o componente MenuView no final do script
const componentAnchor = `    // ==========================================
    // COMPONENTE: Trial Banner (Countdown & Upgrade)
    // ==========================================`;

const menuViewComponent = `    // ==========================================
    // COMPONENTE: MenuView (Gestor de Cardápio Completo)
    // ==========================================
    function MenuView({ products = [], tenantSlug, onRefresh, showToast }) {
      const [searchQuery, setSearchQuery] = useState('');
      const [selectedCat, setSelectedCat] = useState('todas');
      const [isModalOpen, setIsModalOpen] = useState(false);
      const [editingProduct, setEditingProduct] = useState(null);
      const [saving, setSaving] = useState(false);

      // Campos do formulário
      const [formData, setFormData] = useState({
        name: '',
        category: 'Lanches',
        price: '',
        description: '',
        image_url: ''
      });

      const categories = ['todas', ...new Set(products.map(p => (p.category || 'Geral').toLowerCase()))];

      const filtered = products.filter(p => {
        const matchesCat = selectedCat === 'todas' || (p.category || '').toLowerCase() === selectedCat;
        const matchesSearch = !searchQuery || p.name.toLowerCase().includes(searchQuery.toLowerCase()) || (p.description || '').toLowerCase().includes(searchQuery.toLowerCase());
        return matchesCat && matchesSearch;
      });

      const openCreateModal = () => {
        setEditingProduct(null);
        setFormData({
          name: '',
          category: 'Lanches',
          price: '',
          description: '',
          image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80'
        });
        setIsModalOpen(true);
      };

      const openEditModal = (prod) => {
        setEditingProduct(prod);
        setFormData({
          name: prod.name,
          category: prod.category || 'Geral',
          price: prod.price.toString(),
          description: prod.description || '',
          image_url: prod.image_url || 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80'
        });
        setIsModalOpen(true);
      };

      const handleTogglePause = async (prod) => {
        try {
          const res = await fetch(\`/api/products/\${prod.id}/toggle-pause\`, { method: 'PATCH' });
          if (res.ok) {
            const newPaused = prod.is_paused === 1 ? 0 : 1;
            showToast(newPaused ? \`"\${prod.name}" pausado (Esgotado)\` : \`"\${prod.name}" ativado no cardápio\`, newPaused ? 'info' : 'success');
            onRefresh();
          }
        } catch (e) {
          showToast('Erro ao atualizar produto', 'error');
        }
      };

      const handleDelete = async (prod) => {
        if (!confirm(\`Tem certeza que deseja excluir o produto "\${prod.name}"?\`)) return;
        try {
          const res = await fetch(\`/api/products/\${prod.id}\`, { method: 'DELETE' });
          if (res.ok) {
            showToast(\`"\${prod.name}" excluído com sucesso\`, 'info');
            onRefresh();
          }
        } catch (e) {
          showToast('Erro ao excluir', 'error');
        }
      };

      const handleSave = async (e) => {
        e.preventDefault();
        if (!formData.name.trim() || !formData.price) {
          showToast('Preencha o nome e o preço do produto', 'error');
          return;
        }

        setSaving(true);
        try {
          const payload = {
            id: editingProduct ? editingProduct.id : undefined,
            name: formData.name.trim(),
            category: formData.category.trim(),
            price: parseFloat(formData.price),
            description: formData.description.trim(),
            image_url: formData.image_url.trim()
          };

          const res = await fetch(\`/api/\${tenantSlug}/products\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (res.ok) {
            showToast(editingProduct ? 'Produto atualizado com sucesso!' : 'Novo produto adicionado ao cardápio!', 'success');
            setIsModalOpen(false);
            onRefresh();
          } else {
            const err = await res.json();
            showToast(err.error || 'Erro ao salvar produto', 'error');
          }
        } catch (err) {
          showToast('Erro de conexão', 'error');
        }
        setSaving(false);
      };

      // Fotos rápidas pré-definidas
      const samplePhotos = [
        { label: 'Burger', url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80' },
        { label: 'Pizza', url: 'https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=400&q=80' },
        { label: 'Batata', url: 'https://images.unsplash.com/photo-1576107232684-1279f3908594?w=400&q=80' },
        { label: 'Bebida', url: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&q=80' },
        { label: 'Doce', url: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=400&q=80' },
        { label: 'Sushi', url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=400&q=80' }
      ];

      return (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="p-6 space-y-6">
          
          {/* Métricas do Cardápio */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-800 rounded-2xl p-4 border border-slate-700">
              <div className="text-2xl font-black text-white">{products.length}</div>
              <div className="text-xs text-slate-400 mt-1">Total de Produtos</div>
            </div>
            <div className="bg-slate-800 rounded-2xl p-4 border border-slate-700">
              <div className="text-2xl font-black text-emerald-400">{products.filter(p => !p.is_paused).length}</div>
              <div className="text-xs text-slate-400 mt-1">Ativos para Venda</div>
            </div>
            <div className="bg-slate-800 rounded-2xl p-4 border border-slate-700">
              <div className="text-2xl font-black text-amber-400">{products.filter(p => p.is_paused).length}</div>
              <div className="text-xs text-slate-400 mt-1">Pausados (Esgotados)</div>
            </div>
            <div className="bg-slate-800 rounded-2xl p-4 border border-slate-700">
              <div className="text-2xl font-black text-blue-400">{categories.length - 1}</div>
              <div className="text-xs text-slate-400 mt-1">Categorias</div>
            </div>
          </div>

          {/* Barra de Controles & Busca */}
          <div className="bg-slate-800/60 rounded-2xl p-4 border border-slate-700/80 flex flex-col md:flex-row items-center justify-between gap-4">
            
            {/* Busca & Filtro */}
            <div className="flex items-center gap-3 w-full md:w-auto flex-1 max-w-lg">
              <div className="relative flex-1">
                <i className="fa-solid fa-search absolute left-3.5 top-3 text-slate-400 text-xs"></i>
                <input
                  type="text"
                  placeholder="Buscar por produto ou descrição..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-orange-500"
                />
              </div>

              <select
                value={selectedCat}
                onChange={e => setSelectedCat(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 outline-none capitalize"
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat === 'todas' ? 'Todas as Categorias' : cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Botão Novo Produto */}
            <button
              onClick={openCreateModal}
              className="w-full md:w-auto px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-green-500 hover:from-emerald-500 hover:to-green-400 text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-950/40 flex items-center justify-center gap-2 transition"
            >
              <i className="fa-solid fa-plus-circle text-sm"></i>
              <span>Novo Produto</span>
            </button>
          </div>

          {/* Grid de Produtos */}
          {filtered.length === 0 ? (
            <div className="text-center py-16 text-slate-500 bg-slate-800/30 rounded-3xl border border-slate-800">
              <i className="fa-solid fa-utensils text-4xl mb-3 block"></i>
              <p className="font-bold text-sm">Nenhum produto encontrado</p>
              <p className="text-xs mt-1">Tente ajustar a busca ou adicione um novo produto ao cardápio.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map(prod => (
                <div
                  key={prod.id}
                  className={\`bg-slate-800/80 rounded-2xl border transition-all p-4 flex flex-col justify-between \${
                    prod.is_paused ? 'border-amber-500/30 opacity-70 bg-slate-900/40' : 'border-slate-700/80 hover:border-slate-600'
                  }\`}
                >
                  <div className="flex gap-3">
                    <img
                      src={prod.image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&q=80'}
                      alt={prod.name}
                      className="w-20 h-20 rounded-xl object-cover bg-slate-900 border border-slate-700/60 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="bg-slate-700 text-slate-300 text-[9px] font-bold uppercase px-2 py-0.5 rounded-full">
                          {prod.category}
                        </span>
                        {prod.is_paused ? (
                          <span className="bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[9px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span> Pausado
                          </span>
                        ) : (
                          <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[9px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Ativo
                          </span>
                        )}
                      </div>
                      <h4 className="font-black text-sm text-white mt-1.5 truncate">{prod.name}</h4>
                      <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">{prod.description || 'Sem descrição informada.'}</p>
                    </div>
                  </div>

                  {/* Rodapé do Card com Preço e Ações */}
                  <div className="flex items-center justify-between border-t border-slate-700/50 pt-3 mt-3">
                    <div className="text-base font-black text-emerald-400">
                      R$ {prod.price.toFixed(2).replace('.', ',')}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {/* Toggle Pausar / Ativar */}
                      <button
                        onClick={() => handleTogglePause(prod)}
                        className={\`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 \${
                          prod.is_paused
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                            : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                        }\`}
                        title={prod.is_paused ? "Reativar para venda" : "Pausar item esgotado"}
                      >
                        <i className={\`fa-solid \${prod.is_paused ? 'fa-play' : 'fa-pause'}\`}></i>
                        <span>{prod.is_paused ? 'Ativar' : 'Pausar'}</span>
                      </button>

                      {/* Editar */}
                      <button
                        onClick={() => openEditModal(prod)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition"
                        title="Editar produto"
                      >
                        <i className="fa-solid fa-pen-to-square"></i>
                      </button>

                      {/* Excluir */}
                      <button
                        onClick={() => handleDelete(prod)}
                        className="p-1.5 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-950/40 transition"
                        title="Excluir produto"
                      >
                        <i className="fa-solid fa-trash"></i>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* MODAL: CRIAR OU EDITAR PRODUTO */}
          {isModalOpen && (
            <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg p-6 md:p-8 shadow-2xl relative text-slate-100"
              >
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition"
                >
                  ✕
                </button>

                <h3 className="text-xl font-black text-white mb-1 flex items-center gap-2">
                  <i className="fa-solid fa-utensils text-orange-400"></i>
                  <span>{editingProduct ? 'Editar Produto' : 'Cadastrar Novo Produto'}</span>
                </h3>
                <p className="text-xs text-slate-400 mb-6">
                  {editingProduct ? 'Altere as informações do item no cardápio.' : 'Preencha os dados para adicionar ao seu cardápio digital.'}
                </p>

                <form onSubmit={handleSave} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1">Nome do Produto *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: X-Bacon Artesanal Duplo"
                      value={formData.name}
                      onChange={e => setFormData({ ...formData, name: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-orange-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-300 block mb-1">Categoria *</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Burgers, Pizzas..."
                        value={formData.category}
                        onChange={e => setFormData({ ...formData, category: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-orange-500"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-300 block mb-1">Preço (R$) *</label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        placeholder="Ex: 34.90"
                        value={formData.price}
                        onChange={e => setFormData({ ...formData, price: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1">Descrição & Ingredientes</label>
                    <textarea
                      rows="2"
                      placeholder="Ex: Pão brioche, 2x smash burgers 100g, queijo cheddar derretido e maionese verde."
                      value={formData.description}
                      onChange={e => setFormData({ ...formData, description: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-orange-500 resize-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1">Foto do Produto (URL)</label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={formData.image_url}
                      onChange={e => setFormData({ ...formData, image_url: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-orange-500 mb-2"
                    />
                    
                    {/* Atalhos para fotos de exemplo */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-slate-500">Fotos rápidas:</span>
                      {samplePhotos.map(p => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setFormData({ ...formData, image_url: p.url })}
                          className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded border border-slate-700 transition"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3">
                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full py-3.5 rounded-xl font-black text-xs bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-400 hover:to-red-500 text-white shadow-lg shadow-orange-950/40 transition flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {saving ? (
                        <span>Salvando Produto...</span>
                      ) : (
                        <>
                          <i className="fa-solid fa-check"></i>
                          <span>{editingProduct ? 'Salvar Alterações' : 'Adicionar ao Cardápio'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}

        </motion.div>
      );
    }

${componentAnchor}`;

src = src.replace(componentAnchor, menuViewComponent);

fs.writeFileSync(filePath, src, 'utf8');
console.log('KDS patched with Menu Manager (MenuView)! Lines:', src.split('\n').length);
