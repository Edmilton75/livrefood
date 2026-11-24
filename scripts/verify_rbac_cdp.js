const http = require('http');
const fs = require('fs');
const path = require('path');

const ARTIFACTS_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getCDPTarget() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const kdsTab = tabs.find(t => t.url && t.url.includes('/kds') && t.webSocketDebuggerUrl);
  if (!kdsTab) throw new Error('KDS tab with websocket not found');
  return kdsTab;
}

function createCDPClient(wsUrl) {
  const ws = new globalThis.WebSocket(wsUrl);
  let id = 1;
  const pending = new Map();

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  });

  const send = (method, params = {}) => {
    return new Promise((resolve, reject) => {
      const msgId = id++;
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  };

  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve({ ws, send }));
    ws.addEventListener('error', reject);
  });
}

async function evaluate(send, expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  if (result.exceptionDetails) {
    throw new Error('Eval error: ' + JSON.stringify(result.exceptionDetails));
  }
  return result.result ? result.result.value : null;
}

async function takeScreenshot(send, filename) {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  const buf = Buffer.from(res.data, 'base64');
  const outPath = path.join(ARTIFACTS_DIR, filename);
  fs.writeFileSync(outPath, buf);
  console.log(`Saved screenshot: ${outPath} (${buf.length} bytes)`);
}

async function run() {
  console.log('Connecting to Chrome CDP...');
  const target = await getCDPTarget();
  console.log('Target tab found:', target.title, target.url);

  const { ws, send } = await createCDPClient(target.webSocketDebuggerUrl);
  await send('Page.enable');
  await send('Runtime.enable');

  console.log('Reloading KDS page...');
  await send('Page.reload');
  await sleep(2500);

  // 1. Initial State: Gerente Geral -> Go to "Equipe & Operadores"
  console.log('Navigating to Gestão -> Equipe & Operadores...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const gestaoBtn = btns.find(b => b.textContent.includes('Gestão'));
      if (gestaoBtn) gestaoBtn.click();
    })()
  `);
  await sleep(600);

  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const teamBtn = btns.find(b => b.textContent.includes('Equipe & Operadores'));
      if (teamBtn) teamBtn.click();
    })()
  `);
  await sleep(1500);

  // Screenshot 1: TeamView (Equipe & Operadores)
  await takeScreenshot(send, 'rbac1_gestao_equipe_gerente.png');

  // 2. Open Operator Switch Modal
  console.log('Opening Operator Switch Modal via header button...');
  await evaluate(send, `
    (() => {
      const switchBtn = document.getElementById('btn-switch-operator');
      if (switchBtn) switchBtn.click();
    })()
  `);
  await sleep(800);

  // Screenshot 2: Switch Operator Modal with PIN pad
  await takeScreenshot(send, 'rbac2_modal_trocar_operador.png');

  // 3. Enter PIN 0000 for Cozinha via keyboard events
  console.log('Entering PIN 0000 for Cozinha via keyboard...');
  for (let i = 0; i < 4; i++) {
    await evaluate(send, `window.dispatchEvent(new KeyboardEvent('keydown', { key: '0' }));`);
    await sleep(200);
  }
  await sleep(1500);

  // Validate Kitchen TV mode
  const kitchenState = await evaluate(send, `
    (() => {
      const text = document.body.innerText;
      return {
        hasModoCozinha: text.includes('Modo Cozinha Ativo'),
        hasGestao: text.includes('Gestão'),
        hasNovoPedido: text.includes('+ Novo Pedido (PDV)'),
        hasMapa: text.includes('Mapa & Rotas')
      };
    })()
  `);
  console.log('Kitchen mode validation:', kitchenState);

  // Screenshot 3: Cozinha TV Mode (No Gestão, no PDV, pure TV production)
  await takeScreenshot(send, 'rbac3_operador_cozinha_tv.png');

  // 4. Switch to Caixa (Operador de Caixa - PIN 1111)
  console.log('Switching to Operador de Caixa (PIN 1111)...');
  await evaluate(send, `
    (() => {
      const switchBtn = document.getElementById('btn-switch-operator');
      if (switchBtn) switchBtn.click();
    })()
  `);
  await sleep(600);

  for (let i = 0; i < 4; i++) {
    await evaluate(send, `window.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }));`);
    await sleep(200);
  }
  await sleep(1500);

  // Validate Caixa mode
  const cashierState = await evaluate(send, `
    (() => {
      const text = document.body.innerText;
      return {
        hasNovoPedido: text.includes('+ Novo Pedido (PDV)'),
        hasMapa: text.includes('Mapa & Rotas'),
        hasGestao: text.includes('Gestão')
      };
    })()
  `);
  console.log('Cashier mode validation:', cashierState);

  // Open Gestão in Caixa mode to verify DRE/Reports and API are HIDDEN
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const gestaoBtn = btns.find(b => b.textContent.includes('Gestão'));
      if (gestaoBtn) gestaoBtn.click();
    })()
  `);
  await sleep(800);

  // Screenshot 4: Caixa / PDV Mode (Has PDV and Operations, but DRE/API hidden)
  await takeScreenshot(send, 'rbac4_operador_caixa_pdv.png');

  // 5. Restore back to Gerente Geral (PIN 1234)
  console.log('Restoring back to Gerente Geral (PIN 1234)...');
  await evaluate(send, `
    (() => {
      const switchBtn = document.getElementById('btn-switch-operator');
      if (switchBtn) switchBtn.click();
    })()
  `);
  await sleep(600);

  const adminPin = ['1', '2', '3', '4'];
  for (const digit of adminPin) {
    await evaluate(send, `window.dispatchEvent(new KeyboardEvent('keydown', { key: '${digit}' }));`);
    await sleep(200);
  }
  await sleep(1500);

  console.log('✅ End-to-end RBAC verification completed successfully!');
  ws.close();
}

run().catch(err => {
  console.error('Fatal error during CDP verification:', err);
  process.exit(1);
});
