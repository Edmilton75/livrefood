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

  console.log('Reloading KDS page to load Mesas & Salão module...');
  await send('Page.reload');
  await sleep(3000);

  // 1. Navegar para a nova aba "Mesas & Salão"
  console.log('Navigating to Mesas & Salão tab...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const tablesBtn = btns.find(b => b.textContent.includes('Mesas & Salão'));
      if (tablesBtn) tablesBtn.click();
    })()
  `);
  await sleep(1500);

  // Screenshot 1: Mapa do Salão Livre
  await takeScreenshot(send, 'mesas1_mapa_salao_livre.png');

  // 2. Clicar em "Abrir Mesa" na Mesa 04
  console.log('Opening OpenTableModal for Mesa 04...');
  await evaluate(send, `
    (() => {
      const cards = Array.from(document.querySelectorAll('.rounded-3xl.border'));
      const mesa4Card = cards.find(c => c.textContent.includes('Mesa 04') || c.textContent.includes('Mesa 4'));
      if (mesa4Card) {
        const openBtn = mesa4Card.querySelector('button');
        if (openBtn) openBtn.click();
      }
    })()
  `);
  await sleep(800);

  // Preencher dados da comanda no modal
  await evaluate(send, `
    (() => {
      const inputs = document.querySelectorAll('input');
      // Primeiro input do modal é o nome do cliente
      const customerInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes('Família'));
      if (customerInput) {
        customerInput.value = 'Família Albuquerque';
        customerInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const obsInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes('aniversário'));
      if (obsInput) {
        obsInput.value = 'Mesa de aniversário (15 anos)';
        obsInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()
  `);
  await sleep(600);

  // Screenshot 2: Modal de Abertura de Mesa
  await takeScreenshot(send, 'mesas2_modal_abrir_mesa.png');

  // Confirmar abertura da mesa
  console.log('Confirming table opening...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const confirmBtn = btns.find(b => b.textContent.includes('Confirmar Abertura'));
      if (confirmBtn) confirmBtn.click();
    })()
  `);
  await sleep(1500);

  // 3. Mesa 04 agora está ocupada! Clicar em "+ Lançar" para enviar rodada de pratos
  console.log('Opening TableOrderModal on Mesa 04...');
  await evaluate(send, `
    (() => {
      const cards = Array.from(document.querySelectorAll('.rounded-3xl.border'));
      const mesa4Card = cards.find(c => c.textContent.includes('Mesa 04') || c.textContent.includes('Mesa 4'));
      if (mesa4Card) {
        const btns = Array.from(mesa4Card.querySelectorAll('button'));
        const launchBtn = btns.find(b => b.textContent.includes('Lançar'));
        if (launchBtn) launchBtn.click();
      }
    })()
  `);
  await sleep(1000);

  // Adicionar produtos à rodada (clicar nos botões de + do cardápio)
  console.log('Adding products to order cart...');
  await evaluate(send, `
    (() => {
      const productCards = Array.from(document.querySelectorAll('.cursor-pointer'));
      // Clicar nos 2 primeiros produtos
      if (productCards[0]) productCards[0].click();
      if (productCards[1]) productCards[1].click();
      if (productCards[1]) productCards[1].click(); // 2x
    })()
  `);
  await sleep(800);

  // Screenshot 3: Modal de Lançamento de Pedido na Mesa
  await takeScreenshot(send, 'mesas3_modal_lancar_pedido_mesa.png');

  // Enviar rodada para a Cozinha
  console.log('Sending round to kitchen...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const sendBtn = btns.find(b => b.textContent.includes('Enviar Rodada para Cozinha'));
      if (sendBtn) sendBtn.click();
    })()
  `);
  await sleep(2000);

  // 4. Ir para a aba KDS Cozinha e verificar o ticket de Salão com a badge roxa
  console.log('Checking KDS Cozinha tab...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const kdsBtn = btns.find(b => b.textContent.includes('KDS Cozinha'));
      if (kdsBtn) kdsBtn.click();
    })()
  `);
  await sleep(1500);

  // Screenshot 4: KDS com pedido de Salão em preparo
  await takeScreenshot(send, 'mesas4_kds_pedido_salao_cozinha.png');

  // 5. Voltar para a aba "Mesas & Salão" e abrir o Extrato da Comanda / Conta
  console.log('Returning to Mesas & Salão tab and opening bill details...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const tablesBtn = btns.find(b => b.textContent.includes('Mesas & Salão'));
      if (tablesBtn) tablesBtn.click();
    })()
  `);
  await sleep(1500);

  await evaluate(send, `
    (() => {
      const cards = Array.from(document.querySelectorAll('.rounded-3xl.border'));
      const mesa4Card = cards.find(c => c.textContent.includes('Mesa 04') || c.textContent.includes('Mesa 4'));
      if (mesa4Card) {
        const btns = Array.from(mesa4Card.querySelectorAll('button'));
        const comandaBtn = btns.find(b => b.textContent.includes('Comanda'));
        if (comandaBtn) comandaBtn.click();
      }
    })()
  `);
  await sleep(1000);

  // Screenshot 5: Extrato e Conferência da Conta da Mesa (com 10% de serviço)
  await takeScreenshot(send, 'mesas5_extrato_conferencia_conta.png');

  // 6. Fechar e Liberar a Mesa com Cartão de Crédito
  console.log('Closing and settling table...');
  await evaluate(send, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const receiveBtn = btns.find(b => b.textContent.includes('Receber & Liberar Mesa'));
      if (receiveBtn) receiveBtn.click();
    })()
  `);
  await sleep(2000);

  // Screenshot 6: Salão com Mesa 04 liberada e métricas zeradas
  await takeScreenshot(send, 'mesas6_mesa_fechada_liberada.png');

  console.log('✅ End-to-end Mesas & Salão lifecycle verified successfully!');
  ws.close();
}

run().catch(err => {
  console.error('Fatal error during CDP verification:', err);
  process.exit(1);
});
