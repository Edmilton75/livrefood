const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\driver-app\\index.html';
let content = fs.readFileSync(filePath, 'utf8');

// Bloco original de currentDriver, activeRouteOrders, completedToday, totalEarnings, handleSelectDriver
const targetOriginalBlock = `      // Salvar motoboy selecionado
      const handleSelectDriver = (id) => {
        setSelectedDriverId(id);
        localStorage.setItem('last_driver_id', id);
      };

      const currentDriver = useMemo(() => {
        return (drivers || []).find(d => d.id === selectedDriverId) || (drivers || [])[0] || null;
      }, [drivers, selectedDriverId]);

      // Pedidos atribuídos a este motoboy em trânsito
      const activeRouteOrders = useMemo(() => {
        if (!currentDriver) return [];
        return (orders || []).filter(o => o && o.driver_id === currentDriver.id && o.status === 'IN_TRANSIT')
                     .sort((a, b) => (a.route_stop || 0) - (b.route_stop || 0));
      }, [orders, currentDriver]);

      // Entregas já concluídas por este motoboy hoje
      const completedToday = useMemo(() => {
        if (!currentDriver) return [];
        return (orders || []).filter(o => o && o.driver_id === currentDriver.id && o.status === 'DELIVERED');
      }, [orders, currentDriver]);

      const totalEarnings = (completedToday.length * (currentDriver?.fee_per_delivery || 6.00));`;

if (!content.includes(targetOriginalBlock)) {
  console.error("Target original block not found!");
  process.exit(1);
}

// Remover o bloco da posição antiga
content = content.replace(targetOriginalBlock + '\n\n', '');

// Inserir logo após showToast
const insertAfter = `      const showToast = (message, type = 'info') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 3500);
      };`;

const newPositionBlock = `${insertAfter}

      // Salvar motoboy selecionado
      const handleSelectDriver = (id) => {
        setSelectedDriverId(id);
        try { localStorage.setItem('last_driver_id', id); } catch (e) {}
      };

      const currentDriver = useMemo(() => {
        return (drivers || []).find(d => d.id === selectedDriverId) || (drivers || [])[0] || null;
      }, [drivers, selectedDriverId]);

      // Pedidos atribuídos a este motoboy em trânsito
      const activeRouteOrders = useMemo(() => {
        if (!currentDriver) return [];
        return (orders || []).filter(o => o && o.driver_id === currentDriver.id && o.status === 'IN_TRANSIT')
                     .sort((a, b) => (a.route_stop || 0) - (b.route_stop || 0));
      }, [orders, currentDriver]);

      // Entregas já concluídas por este motoboy hoje
      const completedToday = useMemo(() => {
        if (!currentDriver) return [];
        return (orders || []).filter(o => o && o.driver_id === currentDriver.id && o.status === 'DELIVERED');
      }, [orders, currentDriver]);

      const totalEarnings = ((completedToday || []).length * (currentDriver?.fee_per_delivery || 6.00));`;

content = content.replace(insertAfter, newPositionBlock);

// Também atualizar referências diretas de activeRouteOrders.length no wakeLock para segurança extra
content = content.replace(
  'if (activeRouteOrders.length > 0)',
  'if ((activeRouteOrders || []).length > 0)'
);
content = content.replace(
  '}, [activeRouteOrders.length, isOnline]);',
  '}, [(activeRouteOrders || []).length, isOnline]);'
);
content = content.replace(
  'if (!currentDriver || activeRouteOrders.length === 0) return;',
  'if (!currentDriver || (activeRouteOrders || []).length === 0) return;'
);

fs.writeFileSync(filePath, content, 'utf8');
console.log("driver-app/index.html corrigido com sucesso!");
