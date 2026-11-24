const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function getTab() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  return tabs.find(t => t.url.includes('localhost:3000')) || tabs[0];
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
  console.log('🚀 Iniciando Tour da Tela do Cliente (Login com Telefone & iFood Tracking)...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  // Monitorar erros no console
  ws.addEventListener('message', (evt) => {
    try {
      const msg = JSON.parse(evt.data);
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        console.error('❌ Console Error:', msg.params.args.map(a => a.value || a.description).join(' '));
      }
    } catch (e) {}
  });

  await sendCommand(ws, 'Runtime.enable');
  await sendCommand(ws, 'Page.enable');

  console.log('1. Navegando para o PWA do Cliente: http://localhost:3000/loja/bella-italia...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/bella-italia' });
  await sleep(3000);

  // Limpar sessão de autenticação do cliente para testar fluxo completo do zero
  console.log('2. Limpando sessão do cliente para teste limpo...');
  await evaluate(ws, `
    (() => {
      localStorage.removeItem('customer_auth');
      window.location.reload();
    })()
  `);
  await sleep(3000);

  // 1. Screenshot da tela inicial deslogada
  console.log('3. Capturando tela inicial com botão Entrar no Header...');
  await screenshot(ws, 'client1_pwa_header_deslogado.png');

  // 2. Clicar no botão "Entrar" no topo
  console.log('4. Clicando no botão Entrar...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const loginBtn = btns.find(b => b.textContent.includes('Entrar') || b.title?.includes('Entrar'));
      if (loginBtn) loginBtn.click();
    })()
  `);
  await sleep(1500);
  console.log('5. Capturando modal de login com telefone (Passo 1)...');
  await screenshot(ws, 'client2_pwa_modal_login_telefone.png');

  // 3. Preencher telefone de teste em 1 clique e enviar código
  console.log('6. Clicando em Usar Telefone de Teste e enviando código fake...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const testBtn = btns.find(b => b.textContent.includes('Usar Telefone de Teste'));
      if (testBtn) testBtn.click();
      setTimeout(() => {
        const sendBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Enviar Código'));
        if (sendBtn) sendBtn.click();
      }, 300);
    })()
  `);
  await sleep(2500);

  // 4. Capturar tela do Passo 2 (Código fake 1234)
  console.log('7. Capturando tela do código fake 1234 (Passo 2)...');
  await screenshot(ws, 'client3_pwa_modal_codigo_fake_1234.png');

  // 5. Preencher código 1234 e confirmar login
  console.log('8. Preenchendo código 1234 e confirmando...');
  await evaluate(ws, `
    (() => {
      const fillCodeBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('preencher 1234'));
      if (fillCodeBtn) fillCodeBtn.click();
      setTimeout(() => {
        const confirmBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Confirmar e Entrar'));
        if (confirmBtn) confirmBtn.click();
      }, 400);
    })()
  `);
  await sleep(3000);

  // 6. Verificar se o cliente logou e o pedido ativo #1028 foi carregado
  console.log('9. Abrindo tela de rastreamento estilo iFood...');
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
  await sleep(1500);

  // Se abriu a gaveta de pedidos, clicar no primeiro pedido
  await evaluate(ws, `
    (() => {
      const orderCard = document.querySelector('[class*="rounded-2xl border border-gray-200 hover:border-red-400"]');
      if (orderCard) orderCard.click();
    })()
  `);
  await sleep(2000);

  console.log('10. Capturando tela de rastreamento iFood (Status Confirmado/Em Preparo com Previsão e PIN)...');
  await screenshot(ws, 'client4_pwa_rastreamento_ifood.png');

  // 7. Simular atualização de status para IN_TRANSIT (Saiu para entrega com Motoboy)
  console.log('11. Simulando atualização para IN_TRANSIT no servidor para ver o motoboy a caminho...');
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
      console.log('  - Status alterado para IN_TRANSIT com driver drv_1!');
    }
  } catch (e) {
    console.error('Erro ao atualizar status:', e);
  }
  await sleep(2500);

  // Recarregar os dados do rastreamento no modal
  await evaluate(ws, `
    (() => {
      window.location.reload();
    })()
  `);
  await sleep(3000);

  // Abrir o modal de rastreamento novamente
  await evaluate(ws, `
    (() => {
      const activeBar = document.querySelector('[class*="from-red-600 via-red-600 to-rose-700"]');
      if (activeBar) activeBar.click();
    })()
  `);
  await sleep(2000);

  console.log('12. Capturando tela com entregador a caminho (IN_TRANSIT) na barra iFood...');
  await screenshot(ws, 'client5_pwa_ifood_a_caminho.png');

  ws.close();
  console.log('\n✅ Tour da Tela do Cliente concluído com sucesso!');
}

main().catch(err => {
  console.error('❌ Erro no tour:', err);
  process.exit(1);
});
