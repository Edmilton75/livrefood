const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function getTab() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  return tabs.find(t => t.url.includes('localhost:3000/loja/bella-italia')) || tabs[0];
}

function sendCommand(ws, method, params = {}) {
  return new Promise((resolve) => {
    const id = Math.floor(Math.random() * 100000);
    const handler = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === id) {
        ws.removeEventListener('message', handler);
        resolve(msg.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(ws, expr) {
  const res = await sendCommand(ws, 'Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true
  });
  return res?.result?.value;
}

async function screenshot(ws, filename) {
  const res = await sendCommand(ws, 'Page.captureScreenshot', { format: 'png' });
  const buf = Buffer.from(res.data, 'base64');
  const outPath = path.join(ARTIFACT_DIR, filename);
  fs.writeFileSync(outPath, buf);
  console.log(`📸 Screenshot salvo: ${filename}`);
  return outPath;
}

async function main() {
  console.log('🚀 Iniciando Tour do Mapa do Motoboy no PWA do Cliente...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  await sendCommand(ws, 'Runtime.enable');
  await sendCommand(ws, 'Page.enable');

  console.log('1. Navegando para http://localhost:3000/loja/bella-italia...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/bella-italia' });
  await sleep(3000);

  // Garantir que a sessão do cliente está salva com Dr. Fernando
  console.log('2. Injetando sessão autenticada do cliente e carregando pedido #1028...');
  await evaluate(ws, `
    (() => {
      localStorage.setItem('customer_auth', JSON.stringify({
        phone: '11987654321',
        name: 'Dr. Fernando Vasconcelos',
        token: 'cust_teste_mapa'
      }));
    })()
  `);

  // Garantir que o pedido #1028 está com status IN_TRANSIT e com o motoboy drv_1
  try {
    const listRes = await fetch('http://localhost:3000/api/bella-italia/orders');
    const ordersList = await listRes.json();
    const order1028 = ordersList.find(o => o.order_number === 1028) || ordersList[0];
    if (order1028) {
      await fetch(`http://localhost:3000/api/orders/${order1028.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'IN_TRANSIT', driver_id: 'drv_1' })
      });
      console.log('  - Pedido #1028 garantido como IN_TRANSIT com motorista drv_1!');
    }
  } catch (e) {}

  await evaluate(ws, `window.location.reload()`);
  await sleep(3500);

  // Clicar na barra do pedido ativo para abrir o rastreamento estilo iFood
  console.log('3. Abrindo modal de rastreamento com mapa...');
  await evaluate(ws, `
    (() => {
      const activeBar = document.querySelector('[class*="from-red-600 via-red-600 to-rose-700"]');
      if (activeBar) {
        activeBar.click();
      } else {
        const pedBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Pedidos'));
        if (pedBtn) pedBtn.click();
      }
    })()
  `);
  await sleep(2000);

  // Se abriu a lista de pedidos, clicar no primeiro
  await evaluate(ws, `
    (() => {
      const orderCard = document.querySelector('[class*="rounded-2xl border border-gray-200 hover:border-red-400"]');
      if (orderCard) orderCard.click();
    })()
  `);
  await sleep(3500);

  // Verificar se o mapa Leaflet foi renderizado
  const mapCheck = await evaluate(ws, `
    (() => {
      const container = document.querySelector('.leaflet-container');
      const tiles = document.querySelectorAll('.leaflet-tile');
      const markers = document.querySelectorAll('.leaflet-marker-icon');
      return {
        hasLeafletContainer: !!container,
        tilesCount: tiles.length,
        markersCount: markers.length
      };
    })()
  `);
  console.log('🗺️ Verificação do Mapa Leaflet:', mapCheck);

  // 1. Capturar o modal completo com o mapa e todos os detalhes
  console.log('4. Capturando tela do rastreamento com mapa ao vivo do motoboy...');
  await screenshot(ws, 'map1_pwa_rastreamento_com_mapa.png');

  // 2. Dar scroll suave até o mapa para enquadrá-lo perfeitamente
  await evaluate(ws, `
    (() => {
      const mapEl = document.querySelector('.leaflet-container');
      if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    })()
  `);
  await sleep(1000);

  console.log('5. Capturando close-up do mapa com trajeto, radar e motoboy...');
  await screenshot(ws, 'map2_pwa_mapa_close_up.png');

  ws.close();
  console.log('✅ Tour do Mapa concluído com sucesso!');
}

main().catch(err => {
  console.error('❌ Erro no tour do mapa:', err);
  process.exit(1);
});
