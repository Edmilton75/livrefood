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
  console.log('🚀 Iniciando Tour Visual do Gestor de Cardápio (MenuView)...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  // 1. Navegar para o KDS da Bella Itália
  console.log('\n1. Navegando para o KDS...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
  await sleep(3500);

  // 2. Clicar na aba Cardápio
  console.log('\n2. Abrindo aba Cardápio...');
  await evaluate(ws, `
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Cardápio'));
      if (btn) btn.click();
      return !!btn;
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'menu1_kds_cardapio_view.png');

  // 3. Clicar no botão "Novo Produto"
  console.log('\n3. Clicando em "Novo Produto"...');
  await evaluate(ws, `
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Novo Produto'));
      if (btn) btn.click();
      return !!btn;
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'menu2_modal_novo_produto.png');

  // 4. Preencher formulário e salvar
  console.log('\n4. Preenchendo formulário do novo produto...');
  await evaluate(ws, `
    (() => {
      const inputs = document.querySelectorAll('input');
      const textarea = document.querySelector('textarea');

      const nameInput = document.querySelector('input[placeholder*="X-Bacon"]');
      if (nameInput) {
        nameInput.value = 'Pizza Vulcão de Nutella & Morango';
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      }

      const catInput = document.querySelector('input[placeholder*="Burgers"]');
      if (catInput) {
        catInput.value = 'Sobremesas Especiais';
        catInput.dispatchEvent(new Event('input', { bubbles: true }));
      }

      const priceInput = document.querySelector('input[placeholder*="34.90"]');
      if (priceInput) {
        priceInput.value = '52.90';
        priceInput.dispatchEvent(new Event('input', { bubbles: true }));
      }

      if (textarea) {
        textarea.value = 'Massa artesanal recheada com legítima Nutella pura e morangos frescos fatiados.';
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      }

      // Clica no botão de foto rápida de doce
      const doceBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Doce');
      if (doceBtn) doceBtn.click();
    })()
  `);
  await sleep(1000);

  // Submeter formulário
  await evaluate(ws, `
    (() => {
      const saveBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Adicionar ao Cardápio'));
      if (saveBtn) saveBtn.click();
    })()
  `);
  await sleep(2000);
  await screenshot(ws, 'menu3_produto_cadastrado.png');

  // 5. Clicar em "Pausar" no novo produto para testar o 1-clique de esgotado
  console.log('\n5. Pausando produto com 1 clique (Esgotado)...');
  await evaluate(ws, `
    (() => {
      const cards = Array.from(document.querySelectorAll('div[class*="rounded-2xl"]'));
      const card = cards.find(c => c.textContent.includes('Pizza Vulcão'));
      if (card) {
        const pauseBtn = Array.from(card.querySelectorAll('button')).find(b => b.textContent.includes('Pausar'));
        if (pauseBtn) pauseBtn.click();
      }
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'menu4_produto_pausado.png');

  ws.close();
  console.log('\n🎉 Tour do Gestor de Cardápio Concluído com Sucesso!');
}

main().catch(console.error);
