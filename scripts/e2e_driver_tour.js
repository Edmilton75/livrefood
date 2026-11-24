const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function getTab() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  return tabs.find(t => t.url.includes('localhost:3000/driver')) || tabs.find(t => t.url.includes('localhost:3000')) || tabs[0];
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
  console.log('🚀 Iniciando Tour Visual do App do Entregador via CDP...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  console.log('1. Navegando para http://localhost:3000/driver...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/driver' });
  await sleep(2500);

  // 1. Screenshot da tela principal com Rota Ativa
  console.log('2. Capturando tela principal do Driver App...');
  await screenshot(ws, 'driver1_app_rota_ativa.png');

  // 2. Clicar em "Confirmar Entrega (Pedir PIN)" na primeira parada (Pedido #1028)
  console.log('3. Clicando em Confirmar Entrega (Pedir PIN)...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const pinBtn = btns.find(b => b.textContent.includes('Pedir PIN') || b.textContent.includes('Confirmar Entrega'));
      if (pinBtn) pinBtn.click();
    })()
  `);
  await sleep(1500);
  console.log('4. Capturando modal de validação de PIN...');
  await screenshot(ws, 'driver2_app_modal_pin.png');

  // 3. Digitar o PIN correto (1252) no teclado numérico virtual
  console.log('5. Digitando o PIN 1252 no teclado virtual...');
  await evaluate(ws, `
    (() => {
      const keys = ['1', '2', '5', '2'];
      const btns = Array.from(document.querySelectorAll('button'));
      keys.forEach(k => {
        const btn = btns.find(b => b.textContent.trim() === k);
        if (btn) btn.click();
      });
    })()
  `);
  await sleep(1000);

  // 4. Clicar no botão "Confirmar Entrega"
  console.log('6. Confirmando PIN...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const confirmBtn = btns.find(b => b.textContent.includes('Confirmar Entrega'));
      if (confirmBtn) confirmBtn.click();
    })()
  `);
  await sleep(2000);
  console.log('7. Capturando tela após confirmação...');
  await screenshot(ws, 'driver3_app_entrega_concluida.png');

  ws.close();
  console.log('✅ Tour do Driver App concluído com sucesso!');
}

main().catch(err => {
  console.error('❌ Erro no tour do motorista:', err);
  process.exit(1);
});
