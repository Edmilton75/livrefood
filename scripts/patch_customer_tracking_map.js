const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\customer-pwa\\index.html';
let src = fs.readFileSync(filePath, 'utf8');

// 1. Adicionar Leaflet CSS e JS no <head> se ainda não existirem
const leafletAssets = `  <!-- Leaflet CSS & JS para Rastreamento em Tempo Real do Motoboy no Mapa -->
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>`;

if (!src.includes('leaflet@1.9.4/dist/leaflet.css')) {
  src = src.replace('<!-- React 18, ReactDOM', `${leafletAssets}\n\n  <!-- React 18, ReactDOM`);
}

// 2. Passar store para OrderStatusModal no JSX do App
src = src.replace(
  '<OrderStatusModal \n                order={activeOrder}',
  '<OrderStatusModal \n                store={store}\n                order={activeOrder}'
);
src = src.replace(
  '<OrderStatusModal \r\n                order={activeOrder}',
  '<OrderStatusModal \r\n                store={store}\r\n                order={activeOrder}'
);

// 3. Atualizar assinatura de OrderStatusModal para receber store
src = src.replace(
  'function OrderStatusModal({ order, onClose }) {',
  'function OrderStatusModal({ order, store, onClose }) {'
);

// 4. Inserir o componente CustomerTrackingMap antes de OrderStatusModal
const mapComponent = `    // Componente: Mapa ao Vivo do Trajeto do Motoboy (Estilo iFood / Uber Eats)
    function CustomerTrackingMap({ order, store, driver }) {
      const mapContainerRef = React.useRef(null);
      const mapInstanceRef = React.useRef(null);

      React.useEffect(() => {
        if (!mapContainerRef.current || !window.L) return;

        const storeLat = Number(store?.lat) || -23.55052;
        const storeLng = Number(store?.lng) || -46.633308;

        const orderLat = Number(order?.lat) || (storeLat - 0.0078);
        const orderLng = Number(order?.lng) || (storeLng + 0.0021);

        // Posição do motoboy: usa coordenadas reais ou interpola 65% do caminho até a casa
        const driverLat = Number(driver?.lat) || (storeLat + (orderLat - storeLat) * 0.65);
        const driverLng = Number(driver?.lng) || (storeLng + (orderLng - storeLng) * 0.65);

        // Inicializar mapa se ainda não existir
        if (!mapInstanceRef.current) {
          const map = L.map(mapContainerRef.current, {
            zoomControl: false,
            attributionControl: false
          }).setView([driverLat, driverLng], 14);

          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19
          }).addTo(map);

          mapInstanceRef.current = map;
        }

        const map = mapInstanceRef.current;

        // Limpar marcadores e rotas anteriores
        map.eachLayer(layer => {
          if (layer instanceof L.Marker || layer instanceof L.Polyline) {
            map.removeLayer(layer);
          }
        });

        // 1. Marcador do Restaurante (🏪 Origem)
        const storeIcon = L.divIcon({
          className: 'store-marker-pin',
          html: \`
            <div style="background:#dc2626; color:white; border-radius:50%; width:34px; height:34px; display:flex; align-items:center; justify-content:center; font-size:16px; box-shadow:0 3px 10px rgba(220,38,38,0.5); border:3px solid white;">
              🏪
            </div>
          \`,
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        });
        L.marker([storeLat, storeLng], { icon: storeIcon })
          .addTo(map)
          .bindPopup(\`<b>\${store?.name || 'Pizzaria Bella Itália'}</b><br>Pedido saindo daqui\`);

        // 2. Marcador da Casa do Cliente (🏠 Destino)
        const homeIcon = L.divIcon({
          className: 'home-marker-pin',
          html: \`
            <div style="background:#16a34a; color:white; border-radius:50%; width:34px; height:34px; display:flex; align-items:center; justify-content:center; font-size:16px; box-shadow:0 3px 10px rgba(22,163,74,0.5); border:3px solid white;">
              🏠
            </div>
          \`,
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        });
        L.marker([orderLat, orderLng], { icon: homeIcon })
          .addTo(map)
          .bindPopup(\`<b>Seu Endereço</b><br>\${order?.customer_address || ''}\`);

        // 3. Marcador do Motoboy com pulso dinâmico (🛵)
        const isTransit = order?.status === 'IN_TRANSIT';
        const driverIcon = L.divIcon({
          className: 'driver-live-pin',
          html: \`
            <div style="position:relative; width:44px; height:44px; display:flex; align-items:center; justify-content:center;">
              <div style="position:absolute; inset:0; border-radius:50%; background:rgba(37,99,235,0.4); animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></div>
              <div style="background:#2563eb; color:white; border-radius:50%; width:36px; height:36px; display:flex; align-items:center; justify-content:center; font-size:18px; box-shadow:0 4px 14px rgba(37,99,235,0.7); border:3px solid white; position:relative; z-index:2;">
                🛵
              </div>
            </div>
          \`,
          iconSize: [44, 44],
          iconAnchor: [22, 22]
        });

        if (isTransit) {
          L.marker([driverLat, driverLng], { icon: driverIcon, zIndexOffset: 1000 })
            .addTo(map)
            .bindPopup(\`<b>🛵 \${driver?.name || 'Carlos Eduardo'}</b><br>Em trânsito até você!\`);
        }

        // 4. Linha da Rota com pontos intermediários
        const midPoint1 = [storeLat + (driverLat - storeLat) * 0.5 + 0.001, storeLng + (driverLng - storeLng) * 0.5 - 0.0006];
        const midPoint2 = [driverLat + (orderLat - driverLat) * 0.5 - 0.0008, driverLng + (orderLng - driverLng) * 0.5 + 0.0007];

        const routeCoords = isTransit
          ? [
              [storeLat, storeLng],
              midPoint1,
              [driverLat, driverLng],
              midPoint2,
              [orderLat, orderLng]
            ]
          : [
              [storeLat, storeLng],
              [orderLat, orderLng]
            ];

        // Rota pontilhada em destaque vermelho iFood
        L.polyline(routeCoords, {
          color: '#dc2626',
          weight: 5,
          opacity: 0.85,
          dashArray: '8, 8',
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(map);

        // Enquadrar perfeitamente a visão do trajeto
        const bounds = L.latLngBounds([
          [storeLat, storeLng],
          [orderLat, orderLng],
          [driverLat, driverLng]
        ]);
        map.fitBounds(bounds, { padding: [35, 35], maxZoom: 16 });

        setTimeout(() => {
          map.invalidateSize();
        }, 300);

      }, [order, store, driver]);

      return (
        <div className="relative rounded-3xl overflow-hidden border border-gray-200 shadow-md bg-slate-100 my-2">
          <div ref={mapContainerRef} style={{ height: '220px', width: '100%', zIndex: 10 }}></div>

          {/* Card Flutuante com Status do Trajeto */}
          <div className="absolute top-2.5 left-2.5 right-2.5 z-20 bg-white/95 backdrop-blur-md px-3 py-2 rounded-2xl shadow-lg border border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-black">
                🛵
              </div>
              <div>
                <div className="text-[11px] font-black text-gray-900 leading-tight">
                  {order?.status === 'IN_TRANSIT' ? \`\${driver?.name || 'Motoboy'} a caminho\` : 'Rota de Entrega do Restaurante'}
                </div>
                <div className="text-[10px] text-gray-500 font-semibold">
                  {order?.status === 'IN_TRANSIT' ? 'Chegando em aprox. 8 a 12 min' : 'Distância estimada: ~2,5 km'}
                </div>
              </div>
            </div>

            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-ping"></span>
              <span>Ao Vivo</span>
            </span>
          </div>

          {/* Legenda inferior do mapa */}
          <div className="absolute bottom-2 left-2.5 right-2.5 z-20 flex justify-between items-center text-[10px] text-slate-700 font-bold bg-white/90 backdrop-blur px-3 py-1.5 rounded-xl border border-gray-200 shadow-sm">
            <span className="flex items-center gap-1">🏪 Origem</span>
            <span className="text-gray-400">┈┈┈ 🛵 ┈┈┈</span>
            <span className="flex items-center gap-1">🏠 Destino (Você)</span>
          </div>
        </div>
      );
    }`;

if (!src.includes('CustomerTrackingMap')) {
  src = src.replace(
    '    // Componente: Modal de Status do Pedido estilo iFood com Linha do Tempo, Estimativa e PIN',
    `${mapComponent}\n\n    // Componente: Modal de Status do Pedido estilo iFood com Linha do Tempo, Estimativa e PIN`
  );
}

// 5. Inserir o CustomerTrackingMap dentro de OrderStatusModal logo após a barra de progresso
const mapInsertionAnchor = `{/* CARD DESTAQUE: CÓDIGO PIN DE ENTREGA (CONFERÊNCIA OBRIGATÓRIA) */}`;
const mapInsertionNew = `{/* MAPA DO TRAJETO DO MOTOBOY AO VIVO (ESTILO IFOOD / UBER EATS) */}
              {currentOrder.delivery_mode !== 'PICKUP' && (
                <CustomerTrackingMap
                  order={currentOrder}
                  store={store || currentOrder.store}
                  driver={currentOrder.driver}
                />
              )}

              {/* CARD DESTAQUE: CÓDIGO PIN DE ENTREGA (CONFERÊNCIA OBRIGATÓRIA) */}`;

if (!src.includes('<CustomerTrackingMap')) {
  src = src.replace(mapInsertionAnchor, mapInsertionNew);
}

// 6. Adicionar polling em OrderStatusModal para atualizar coordenadas se em rota
const pollingAnchor = `      // Carregar estimativa atualizada da API
      useEffect(() => {
        if (!order || !order.id) return;
        fetch(\`/api/\${order.tenant_slug || 'bella-italia'}/orders/\${order.id}/track\`)
          .then(r => r.json())
          .then(data => {
            if (data && !data.error) setTracking(data);
          })
          .catch(() => {});
      }, [order?.id, order?.status]);`;

const pollingNew = `      // Carregar estimativa atualizada da API e atualizar coordenadas em rota
      useEffect(() => {
        if (!order || !order.id) return;
        const fetchTrack = () => {
          fetch(\`/api/\${order.tenant_slug || 'bella-italia'}/orders/\${order.id}/track\`)
            .then(r => r.json())
            .then(data => {
              if (data && !data.error) setTracking(data);
            })
            .catch(() => {});
        };

        fetchTrack();
        // Polling suave a cada 5s se estiver em trânsito para atualizar GPS do motoboy
        const interval = setInterval(() => {
          if (order?.status === 'IN_TRANSIT') {
            fetchTrack();
          }
        }, 5000);

        return () => clearInterval(interval);
      }, [order?.id, order?.status]);`;

src = src.replace(pollingAnchor, pollingNew);

fs.writeFileSync(filePath, src, 'utf8');
console.log('customer-pwa/index.html patched with CustomerTrackingMap!');
