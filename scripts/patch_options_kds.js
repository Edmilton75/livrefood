const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\restaurant-kds\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Atualizar state formData em MenuView para incluir options
const formStateAnchor = `const [formData, setFormData] = useState({
        name: '',
        category: 'Lanches',
        price: '',
        description: '',
        image_url: ''
      });`;

const formStateNew = `const [formData, setFormData] = useState({
        name: '',
        category: 'Lanches',
        price: '',
        description: '',
        image_url: '',
        options: []
      });`;
src = src.replace(formStateAnchor, formStateNew);

// 2. Atualizar openCreateModal
const openCreateAnchor = `const openCreateModal = () => {
        setEditingProduct(null);
        setFormData({
          name: '',
          category: 'Lanches',
          price: '',
          description: '',
          image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80'
        });
        setIsModalOpen(true);
      };`;

const openCreateNew = `const openCreateModal = () => {
        setEditingProduct(null);
        setFormData({
          name: '',
          category: 'Lanches',
          price: '',
          description: '',
          image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80',
          options: []
        });
        setIsModalOpen(true);
      };`;
src = src.replace(openCreateAnchor, openCreateNew);

// 3. Atualizar openEditModal
const openEditAnchor = `const openEditModal = (prod) => {
        setEditingProduct(prod);
        setFormData({
          name: prod.name,
          category: prod.category || 'Geral',
          price: prod.price.toString(),
          description: prod.description || '',
          image_url: prod.image_url || 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80'
        });
        setIsModalOpen(true);
      };`;

const openEditNew = `const openEditModal = (prod) => {
        setEditingProduct(prod);
        let parsedOptions = [];
        if (prod.options_json) {
          try {
            parsedOptions = typeof prod.options_json === 'string' ? JSON.parse(prod.options_json) : prod.options_json;
          } catch (e) {}
        }
        setFormData({
          name: prod.name,
          category: prod.category || 'Geral',
          price: prod.price.toString(),
          description: prod.description || '',
          image_url: prod.image_url || 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&q=80',
          options: Array.isArray(parsedOptions) ? parsedOptions : []
        });
        setIsModalOpen(true);
      };`;
src = src.replace(openEditAnchor, openEditNew);

// 4. Atualizar payload do handleSave
const handleSavePayloadAnchor = `const payload = {
            id: editingProduct ? editingProduct.id : undefined,
            name: formData.name.trim(),
            category: formData.category.trim(),
            price: parseFloat(formData.price),
            description: formData.description.trim(),
            image_url: formData.image_url.trim()
          };`;

const handleSavePayloadNew = `const payload = {
            id: editingProduct ? editingProduct.id : undefined,
            name: formData.name.trim(),
            category: formData.category.trim(),
            price: parseFloat(formData.price),
            description: formData.description.trim(),
            image_url: formData.image_url.trim(),
            options: formData.options
          };`;
src = src.replace(handleSavePayloadAnchor, handleSavePayloadNew);

// 5. Inserir a seção de Presets de Opcionais no formulário do modal
const optionsFormAnchor = `<div className="pt-3">
                    <button
                      type="submit"`;

const optionsFormSection = `<div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5 flex items-center justify-between">
                      <span>Complementos & Opcionais do Produto</span>
                      <span className="text-[10px] text-amber-400 font-normal">
                        {formData.options.length > 0 ? \`\${formData.options.length} grupos ativos\` : 'Nenhum opcional'}
                      </span>
                    </label>

                    {/* Presets Rápidos */}
                    <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 space-y-2">
                      <div className="text-[11px] text-slate-400 font-medium">Modelos prontos em 1 clique:</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              options: [
                                {
                                  id: 'meat_point',
                                  name: 'Ponto da Carne',
                                  required: true,
                                  min: 1,
                                  max: 1,
                                  items: [
                                    { id: 'mp_1', name: 'Ao Ponto (Suculento)', price: 0 },
                                    { id: 'mp_2', name: 'Bem Passado', price: 0 },
                                    { id: 'mp_3', name: 'Mal Passado', price: 0 }
                                  ]
                                },
                                {
                                  id: 'addons',
                                  name: 'Turbine seu Lanche (Adicionais)',
                                  required: false,
                                  min: 0,
                                  max: 4,
                                  items: [
                                    { id: 'ad_1', name: 'Bacon Crocante Extra', price: 5.00 },
                                    { id: 'ad_2', name: 'Queijo Cheddar Extra', price: 4.50 },
                                    { id: 'ad_3', name: 'Maionese Verde da Casa', price: 3.00 }
                                  ]
                                }
                              ]
                            });
                          }}
                          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold rounded-lg border border-slate-700 text-left flex items-center gap-1.5 transition"
                        >
                          <span>🍔</span>
                          <span>Burger (Ponto + Adicionais)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              options: [
                                {
                                  id: 'borda',
                                  name: 'Borda Recheada',
                                  required: false,
                                  min: 0,
                                  max: 1,
                                  items: [
                                    { id: 'b_0', name: 'Sem borda recheada', price: 0 },
                                    { id: 'b_1', name: 'Borda de Catupiry Original', price: 10.00 },
                                    { id: 'b_2', name: 'Borda de Cheddar Cremoso', price: 10.00 }
                                  ]
                                },
                                {
                                  id: 'adicionais_pizza',
                                  name: 'Adicionais Especiais',
                                  required: false,
                                  min: 0,
                                  max: 3,
                                  items: [
                                    { id: 'ap_1', name: 'Bacon Fatiado Extra', price: 6.00 },
                                    { id: 'ap_2', name: 'Alho Frito Dourado', price: 4.00 }
                                  ]
                                }
                              ]
                            });
                          }}
                          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold rounded-lg border border-slate-700 text-left flex items-center gap-1.5 transition"
                        >
                          <span>🍕</span>
                          <span>Pizza (Bordas + Extras)</span>
                        </button>
                      </div>

                      {/* Lista de Grupos Selecionados */}
                      {formData.options.length > 0 && (
                        <div className="pt-2 border-t border-slate-800 space-y-1.5">
                          {formData.options.map((grp, gi) => (
                            <div key={gi} className="bg-slate-900 p-2 rounded-lg flex items-center justify-between text-xs">
                              <div>
                                <span className="font-bold text-white">{grp.name}</span>
                                <span className="text-[10px] text-slate-400 ml-2">
                                  ({grp.required ? 'Obrigatório' : 'Opcional'} • {grp.items?.length || 0} opções)
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setFormData({
                                    ...formData,
                                    options: formData.options.filter((_, i) => i !== gi)
                                  });
                                }}
                                className="text-red-400 hover:text-red-300 text-xs p-1"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-3">
                    <button
                      type="submit"`;

src = src.replace(optionsFormAnchor, optionsFormSection);

fs.writeFileSync(filePath, src, 'utf8');
console.log('KDS patched with Options/Complements Manager! Lines:', src.split('\n').length);
