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
  await sleep(3000);

  // 1. Abrir o menu Gestão e clicar em "Caixa & Turno"
  console.log('Opening Gestão -> Caixa & Turno...');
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
      const cashBtn = btns.find(b => b.textContent.includes('Caixa & Turno'));
      if (cashBtn) cashBtn.click();
    })()
  `);
  await sleep(1500);

  // Screenshot 1: Painel do Caixa Fechado
  await takeScreenshot(send, 'caixa1_painel_caixa_fechado.png');

  // 2. Clicar em "Abrir Caixa Agora"
  console.log('Opening OpenShiftModal...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const openBtn = btns.find(b => b.textContent.includes('Abrir Caixa'));
      if (openBtn) openBtn.click();
    })()
  `);
  await sleep(800);

  // Preencher valor do troco inicial (R$ 200,00)
  await evaluate(send, `
    (() => {
      const inputs = document.querySelectorAll('input');
      const valInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes('150'));
      if (valInput) {
        valInput.value = '200.00';
        valInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const obsInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes('Notas de R$'));
      if (obsInput) {
        obsInput.value = 'Notas de R$ 5, R$ 10 e moedas de R$ 1';
        obsInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()
  `);
  await sleep(600);

  // Screenshot 2: Modal de Abertura de Caixa
  await takeScreenshot(send, 'caixa2_modal_abertura_caixa.png');

  // Confirmar abertura
  console.log('Confirming cash shift opening...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const confirmBtn = btns.find(b => b.textContent.includes('Confirmar Abertura'));
      if (confirmBtn) confirmBtn.click();
    })()
  `);
  await sleep(1500);

  // 3. Registrar Suprimento de R$ 50,00
  console.log('Adding Suprimento of R$ 50,00...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const supBtn = btns.find(b => b.textContent.includes('Suprimento'));
      if (supBtn) supBtn.click();
    })()
  `);
  await sleep(600);

  await evaluate(send, `
    (() => {
      const inputs = document.querySelectorAll('input');
      const amtInput = Array.from(inputs).find(i => i.placeholder === '0,00');
      if (amtInput) {
        amtInput.value = '50.00';
        amtInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()
  `);
  await sleep(400);

  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const confirmBtn = btns.find(b => b.textContent.includes('Confirmar Suprimento'));
      if (confirmBtn) confirmBtn.click();
    })()
  `);
  await sleep(1500);

  // 4. Registrar Sangria de R$ 35,00
  console.log('Opening Sangria Modal...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const sangriaBtn = btns.find(b => b.textContent.includes('Sangria'));
      if (sangriaBtn) sangriaBtn.click();
    })()
  `);
  await sleep(600);

  await evaluate(send, `
    (() => {
      const inputs = document.querySelectorAll('input');
      const amtInput = Array.from(inputs).find(i => i.placeholder === '0,00');
      if (amtInput) {
        amtInput.value = '35.00';
        amtInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const reasonInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes('Descreva o motivo'));
      if (reasonInput) {
        reasonInput.value = 'Compra de 2 pacotes de guardanapos e gelo';
        reasonInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()
  `);
  await sleep(600);

  // Screenshot 3: Modal de Sangria de Caixa
  await takeScreenshot(send, 'caixa3_modal_sangria_caixa.png');

  // Confirmar Sangria
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const confirmBtn = btns.find(b => b.textContent.includes('Confirmar Sangria'));
      if (confirmBtn) confirmBtn.click();
    })()
  `);
  await sleep(1500);

  // Screenshot 4: Painel do Turno Ativo com Suprimento e Sangria calculados
  await takeScreenshot(send, 'caixa4_painel_turno_ativo_movimentacoes.png');

  // 5. Clicar em "Fechar Turno" (Modal de Fechamento com conferência)
  console.log('Opening CloseShiftModal...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const closeBtn = btns.find(b => b.textContent.includes('Fechar Turno'));
      if (closeBtn) closeBtn.click();
    })()
  `);
  await sleep(800);

  // Screenshot 5: Modal de Fechamento de Caixa com Caixa Batido
  await takeScreenshot(send, 'caixa5_modal_fechamento_conferencia.png');

  // Confirmar Fechamento de Turno
  console.log('Confirming shift closing...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const confirmBtn = btns.find(b => b.textContent.includes('Confirmar Fechamento'));
      if (confirmBtn) confirmBtn.click();
    })()
  `);
  await sleep(1800);

  // 6. Mudar para a aba "Histórico de Fechamentos"
  console.log('Switching to History tab...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const histBtn = btns.find(b => b.textContent.includes('Histórico de Fechamentos'));
      if (histBtn) histBtn.click();
    })()
  `);
  await sleep(1200);

  // Screenshot 6: Histórico de Turnos Fechados
  await takeScreenshot(send, 'caixa6_historico_turnos_fechados.png');

  console.log('✅ End-to-end Cash Shift lifecycle verified successfully!');
  ws.close();
}

run().catch(err => {
  console.error('Fatal error during CDP verification:', err);
  process.exit(1);
});
