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
  return new Promise((resolve, reject) => {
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
  console.log('🚀 Iniciando Tour Visual E2E de Opcionais & Adicionais...');

  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  // 1. Navegar para a loja Top Burger (PWA)
  console.log('\n1. Navegando para o cardápio do cliente (Top Burger)...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/top-burger' });
  await sleep(3500);

  // 2. Clicar no primeiro hambúrguer para abrir o Drawer de Opcionais
  console.log('\n2. Abrindo produto para escolher adicionais...');
  await evaluate(ws, `
    (() => {
      const cards = Array.from(document.querySelectorAll('div[class*="cursor-pointer"]'));
      const burgerCard = cards.find(c => c.textContent.includes('Smash') || c.textContent.includes('Burger')) || cards[0];
      if (burgerCard) burgerCard.click();
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'opt1_pwa_drawer_opcionais.png');

  // 3. Selecionar o Ponto da Carne e marcar "+ Bacon Crocante Extra"
  console.log('\n3. Selecionando "Ao Ponto" e adicionando "Bacon Crocante Extra"...');
  await evaluate(ws, `
    (() => {
      const labels = Array.from(document.querySelectorAll('label'));
      const baconLabel = labels.find(l => l.textContent.includes('Bacon Crocante'));
      if (baconLabel) baconLabel.click();

      const cheddarLabel = labels.find(l => l.textContent.includes('Cheddar Extra'));
      if (cheddarLabel) cheddarLabel.click();
    })()
  `);
  await sleep(1200);
  await screenshot(ws, 'opt2_pwa_adicionais_selecionados.png');

  // 4. Clicar no botão "Adicionar" para colocar na sacola
  console.log('\n4. Adicionando item turbinado à sacola...');
  await evaluate(ws, `
    (() => {
      const addBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Adicionar'));
      if (addBtn) addBtn.click();
    })()
  `);
  await sleep(1000);

  // 5. Abrir a sacola para ver os adicionais detalhados
  console.log('\n5. Abrindo a sacola...');
  await evaluate(ws, `
    (() => {
      const bar = Array.from(document.querySelectorAll('button, div')).find(e => e.textContent.includes('Ver Sacola') || e.textContent.includes('Sacola'));
      if (bar) bar.click();
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'opt3_pwa_sacola_com_opcionais.png');

  // 6. Preencher dados de entrega e enviar pedido
  console.log('\n6. Enviando pedido com adicionais...');
  await evaluate(ws, `
    (() => {
      const nameInput = document.querySelector('input[placeholder*="nome" i]');
      if (nameInput) {
        nameInput.value = 'Carlos Eduardo Teste';
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const phoneInput = document.querySelector('input[placeholder*="whats" i], input[type="tel"]');
      if (phoneInput) {
        phoneInput.value = '11988887777';
        phoneInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const addrInput = document.querySelector('input[placeholder*="rua" i], input[placeholder*="endereço" i]');
      if (addrInput) {
        addrInput.value = 'Av. Paulista, 1000 - Apto 42';
        addrInput.dispatchEvent(new Event('input', { bubbles: true }));
      }

      // Escolher pagamento em dinheiro para envio direto
      const cashLabel = Array.from(document.querySelectorAll('label')).find(l => l.textContent.includes('Dinheiro'));
      if (cashLabel) cashLabel.click();
    })()
  `);
  await sleep(800);

  // Clicar em "Confirmar e Enviar Pedido"
  await evaluate(ws, `
    (() => {
      const confirmBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Confirmar') || b.textContent.includes('Enviar'));
      if (confirmBtn) confirmBtn.click();
    })()
  `);
  await sleep(2500);

  // 7. Navegar para o KDS da Top Burger para ver o card com os adicionais na cozinha
  console.log('\n7. Navegando para o KDS para ver o card na cozinha...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/top-burger/kds' });
  await sleep(3500);
  await screenshot(ws, 'opt4_kds_pedido_com_adicionais.png');

  ws.close();
  console.log('\n🎉 Tour de Opcionais & Adicionais Concluído com Sucesso!');
}

main().catch(console.error);
