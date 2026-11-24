const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\customer-pwa\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Atualizar handleAddToCart no App para receber selectedOptions
const addAnchor = `const handleAddToCart = (product, qty, borda, notes) => {
        const extraPrice = borda === 'Borda Catupiry' ? 10.00 : 0;
        setCart(prev => [
          ...prev,
          {
            name: product.name,
            price: product.price + extraPrice,
            qty,
            borda,
            notes
          }
        ]);
        setActiveProductModal(null);
      };`;

const addNew = `const handleAddToCart = (product, qty, selectedOptions = [], notes = '', finalUnitPrice = null) => {
        const unitPrice = finalUnitPrice !== null ? finalUnitPrice : product.price;
        setCart(prev => [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            price: unitPrice,
            basePrice: product.price,
            qty,
            selectedOptions,
            notes
          }
        ]);
        setActiveProductModal(null);
      };`;
src = src.replace(addAnchor, addNew);

// 2. Atualizar CartDrawer para exibir selectedOptions e notes na lista de itens
const cartItemAnchor = `<div className="flex-1">
                      <p className="font-extrabold text-xs text-gray-900">{item.name}</p>
                      <p className="text-[10px] text-gray-500">
                        {item.borda && item.borda !== 'Sem borda' ? item.borda + ' • ' : ''}
                        Qtd: {item.qty}
                      </p>
                      {item.notes && <p className="text-[10px] text-gray-400 italic">Obs: {item.notes}</p>}
                    </div>`;

const cartItemNew = `<div className="flex-1">
                      <p className="font-extrabold text-xs text-gray-900">{item.name}</p>
                      {/* Opcionais e Adicionais Selecionados */}
                      {item.selectedOptions && item.selectedOptions.length > 0 ? (
                        <div className="text-[10px] text-amber-700 font-medium space-y-0.5 mt-0.5">
                          {item.selectedOptions.map((opt, oi) => (
                            <div key={oi}>• {opt.name || opt.label} {opt.price > 0 ? \`(+ R$ \${opt.price.toFixed(2).replace('.', ',')})\` : ''}</div>
                          ))}
                        </div>
                      ) : (
                        item.borda && item.borda !== 'Sem borda' && (
                          <p className="text-[10px] text-amber-700 font-medium">• {item.borda}</p>
                        )
                      )}
                      <p className="text-[10px] text-gray-500 mt-0.5">Qtd: {item.qty}</p>
                      {item.notes && <p className="text-[10px] text-gray-400 italic">Obs: {item.notes}</p>}
                    </div>`;
src = src.replace(cartItemAnchor, cartItemNew);

// 3. Atualizar o componente ProductDrawer com seleção dinâmica avançada de complementos
const drawerOldStart = `    // Componente: Gaveta Deslizante do Produto (Drawer)
    function ProductDrawer({ product, onClose, onAdd }) {`;
const drawerOldEnd = `    // Componente: Gaveta da Sacola e Checkout com Taxa Dinâmica e Retirada no Balcão`;

const oldDrawerPos = src.indexOf(drawerOldStart);
const oldDrawerEndPos = src.indexOf(drawerOldEnd);

if (oldDrawerPos === -1 || oldDrawerEndPos === -1) {
  console.error('Drawer anchors not found!');
  process.exit(1);
}

const newProductDrawer = `    // Componente: Gaveta Deslizante do Produto com Opcionais & Adicionais Avançados
    function ProductDrawer({ product, onClose, onAdd }) {
      const [qty, setQty] = useState(1);
      const [notes, setNotes] = useState('');
      const [selectedOptions, setSelectedOptions] = useState({}); // { [groupId]: [item, ...] }

      // Obter ou gerar grupos de opções dinâmicos
      const optionGroups = useMemo(() => {
        if (product.options_json) {
          try {
            const parsed = typeof product.options_json === 'string' ? JSON.parse(product.options_json) : product.options_json;
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
          } catch (e) {}
        }

        const cat = (product.category || '').toLowerCase();
        if (cat.includes('burger') || cat.includes('hambur') || cat.includes('lanche')) {
          return [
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
                { id: 'ad_3', name: 'Maionese Verde da Casa', price: 3.00 },
                { id: 'ad_4', name: 'Cebola Caramelizada', price: 3.50 }
              ]
            }
          ];
        }

        if (cat.includes('pizza')) {
          return [
            {
              id: 'borda',
              name: 'Borda Recheada',
              required: false,
              min: 0,
              max: 1,
              items: [
                { id: 'b_0', name: 'Sem borda recheada', price: 0 },
                { id: 'b_1', name: 'Borda de Catupiry Original', price: 10.00 },
                { id: 'b_2', name: 'Borda de Cheddar Cremoso', price: 10.00 },
                { id: 'b_3', name: 'Borda de Chocolate ao Leite', price: 12.00 }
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
                { id: 'ap_2', name: 'Alho Frito Dourado', price: 4.00 },
                { id: 'ap_3', name: 'Mussarela Dupla', price: 8.00 }
              ]
            }
          ];
        }

        if (cat.includes('açaí') || cat.includes('acai')) {
          return [
            {
              id: 'frutas',
              name: 'Escolha suas Frutas',
              required: true,
              min: 1,
              max: 2,
              items: [
                { id: 'f_1', name: 'Banana Fatiada', price: 0 },
                { id: 'f_2', name: 'Morango Fresco', price: 3.00 },
                { id: 'f_3', name: 'Kiwi', price: 3.00 }
              ]
            },
            {
              id: 'caldas',
              name: 'Acompanhamentos & Caldas',
              required: false,
              min: 0,
              max: 3,
              items: [
                { id: 'c_1', name: 'Leite Ninho em Pó', price: 0 },
                { id: 'c_2', name: 'Leite Condensado', price: 0 },
                { id: 'c_3', name: 'Nutella Pura Extra', price: 5.00 },
                { id: 'c_4', name: 'Paçoca Rolha', price: 0 }
              ]
            }
          ];
        }

        // Padrão genérico
        return [
          {
            id: 'obs_extras',
            name: 'Acompanhamentos Opcionais',
            required: false,
            min: 0,
            max: 2,
            items: [
              { id: 'ge_1', name: 'Talheres e Guardanapos', price: 0 },
              { id: 'ge_2', name: 'Sachês de Molho Extra', price: 1.50 }
            ]
          }
        ];
      }, [product]);

      // Inicializar escolhas obrigatórias com valores padrão
      useEffect(() => {
        const initial = {};
        optionGroups.forEach(group => {
          if (group.required && group.items && group.items.length > 0) {
            initial[group.id] = [group.items[0]];
          } else {
            initial[group.id] = [];
          }
        });
        setSelectedOptions(initial);
      }, [optionGroups]);

      // Alternar opção em grupo de escolha única ou múltipla
      const toggleOption = (group, item) => {
        setSelectedOptions(prev => {
          const current = prev[group.id] || [];
          if (group.max === 1) {
            return { ...prev, [group.id]: [item] };
          }
          const exists = current.some(i => i.id === item.id);
          if (exists) {
            return { ...prev, [group.id]: current.filter(i => i.id !== item.id) };
          } else {
            if (current.length >= (group.max || 99)) return prev;
            return { ...prev, [group.id]: [...current, item] };
          }
        });
      };

      // Calcular soma dos adicionais
      const addonsTotal = useMemo(() => {
        let total = 0;
        Object.values(selectedOptions).forEach(items => {
          (items || []).forEach(it => {
            total += (it.price || 0);
          });
        });
        return total;
      }, [selectedOptions]);

      const unitPriceWithAddons = product.price + addonsTotal;
      const totalItem = unitPriceWithAddons * qty;

      // Validação de grupos obrigatórios
      const isReadyToAdd = useMemo(() => {
        for (const group of optionGroups) {
          if (group.required) {
            const count = (selectedOptions[group.id] || []).length;
            if (count < (group.min || 1)) return false;
          }
        }
        return true;
      }, [optionGroups, selectedOptions]);

      // Formatar lista de opcionais para enviar
      const handleConfirmAdd = () => {
        if (!isReadyToAdd) return;
        const optionsList = [];
        Object.entries(selectedOptions).forEach(([groupId, items]) => {
          const group = optionGroups.find(g => g.id === groupId);
          (items || []).forEach(it => {
            optionsList.push({
              group: group?.name || 'Opcional',
              name: it.name,
              price: it.price || 0
            });
          });
        });
        onAdd(product, qty, optionsList, notes, unitPriceWithAddons);
      };

      return (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm">
          <motion.div 
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="bg-white w-full max-w-md rounded-t-3xl max-h-[90vh] overflow-y-auto p-5 shadow-2xl relative"
          >
            <div className="w-12 h-1.5 bg-gray-300 rounded-full mx-auto mb-4"></div>

            <div className="flex justify-between items-start mb-2">
              <div className="flex-1 pr-3">
                <h2 className="text-lg font-black text-gray-900 leading-tight">{product.name}</h2>
                <p className="text-xs text-gray-500 mt-1 leading-relaxed">{product.description}</p>
                <div className="text-base font-black text-red-600 mt-2">
                  A partir de R$ {product.price.toFixed(2).replace('.', ',')}
                </div>
              </div>
              <img 
                src={product.image_url || "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&q=80"} 
                className="w-24 h-24 rounded-2xl object-cover border shadow-sm shrink-0" 
                alt={product.name} 
              />
            </div>

            {/* GRUPOS DE OPCIONAIS E ADICIONAIS */}
            <div className="space-y-4 mt-4">
              {optionGroups.map(group => {
                const selectedInGroup = selectedOptions[group.id] || [];
                const isSingle = group.max === 1;

                return (
                  <div key={group.id} className="border-t pt-4">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <h4 className="text-xs font-black text-gray-800 uppercase tracking-wider">{group.name}</h4>
                        <p className="text-[11px] text-gray-400">
                          {isSingle ? 'Escolha 1 opção' : \`Escolha até \${group.max} opções\`}
                        </p>
                      </div>
                      <span className={\`text-[10px] font-black px-2 py-0.5 rounded-full uppercase \${
                        group.required 
                          ? (selectedInGroup.length >= group.min ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800 animate-pulse')
                          : 'bg-gray-100 text-gray-600'
                      }\`}>
                        {group.required ? 'Obrigatório' : 'Opcional'}
                      </span>
                    </div>

                    <div className="space-y-2 mt-2">
                      {group.items.map(item => {
                        const isChecked = selectedInGroup.some(i => i.id === item.id);
                        return (
                          <label
                            key={item.id}
                            onClick={(e) => { e.preventDefault(); toggleOption(group, item); }}
                            className={\`flex items-center justify-between p-3 rounded-2xl border text-xs font-bold cursor-pointer transition select-none \${
                              isChecked 
                                ? 'bg-red-50/70 border-red-500 text-gray-900 shadow-sm' 
                                : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                            }\`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className={\`w-4 h-4 rounded-\${isSingle ? 'full' : 'md'} border flex items-center justify-center transition \${
                                isChecked ? 'bg-red-600 border-red-600 text-white' : 'border-gray-300 bg-white'
                              }\`}>
                                {isChecked && <i className="fa-solid fa-check text-[9px]"></i>}
                              </div>
                              <span>{item.name}</span>
                            </div>
                            <span className={\`text-xs \${item.price > 0 ? 'text-red-600 font-black' : 'text-gray-400 font-medium'}\`}>
                              {item.price > 0 ? \`+ R$ \${item.price.toFixed(2).replace('.', ',')}\` : 'Grátis'}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Observações */}
            <div className="mt-4 border-t pt-4">
              <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Alguma observação?</span>
              <textarea 
                value={notes} 
                onChange={e => setNotes(e.target.value)}
                placeholder="Ex: Sem cebola, molho à parte, bem quente..." 
                className="w-full mt-2 p-3 text-xs border rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500" 
                rows="2"
              ></textarea>
            </div>

            {/* Controles de Quantidade e Botão Adicionar */}
            <div className="mt-5 flex items-center gap-3 sticky bottom-0 bg-white pt-2 border-t">
              <div className="flex items-center border border-gray-200 rounded-2xl p-1 bg-gray-50">
                <button onClick={() => setQty(Math.max(1, qty - 1))} className="w-10 h-10 rounded-xl bg-white shadow-sm font-black text-gray-700 flex items-center justify-center">-</button>
                <span className="w-10 text-center font-extrabold text-sm">{qty}</span>
                <button onClick={() => setQty(qty + 1)} className="w-10 h-10 rounded-xl bg-white shadow-sm font-black text-gray-700 flex items-center justify-center">+</button>
              </div>

              <motion.button 
                whileTap={{ scale: 0.97 }}
                disabled={!isReadyToAdd}
                onClick={handleConfirmAdd}
                className={\`flex-1 py-3.5 px-4 rounded-2xl font-black text-sm shadow-xl flex justify-between items-center transition \${
                  isReadyToAdd
                    ? 'bg-red-600 text-white hover:bg-red-700 shadow-red-600/30'
                    : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                }\`}
              >
                <span>{isReadyToAdd ? 'Adicionar' : 'Selecione as opções'}</span>
                <span>R$ {totalItem.toFixed(2).replace('.', ',')}</span>
              </motion.button>
            </div>
          </motion.div>
        </div>
      );
    }

`;

src = src.slice(0, oldDrawerPos) + newProductDrawer + src.slice(oldDrawerEndPos);

fs.writeFileSync(filePath, src, 'utf8');
console.log('Customer PWA patched with Advanced Options/Complements! Lines:', src.split('\n').length);
