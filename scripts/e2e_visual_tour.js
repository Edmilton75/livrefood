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
  console.log('🚀 Iniciando Tour Visual E2E das Novas Funcionalidades...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);

  await new Promise(r => ws.onopen = r);

  // 1. Navegar para KDS
  console.log('\n1. Navegando para o KDS da Bella Itália...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
  await sleep(3500);
  await screenshot(ws, 'live_kds_novas_abas.png');

  // 2. Clicar na aba Cupons
  console.log('\n2. Abrindo aba Cupons no KDS...');
  await evaluate(ws, `
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Cupons'));
      if (btn) btn.click();
      return !!btn;
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'live_kds_cupons.png');

  // 3. Clicar na aba Horários
  console.log('\n3. Abrindo aba Horários no KDS...');
  await evaluate(ws, `
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Horários'));
      if (btn) btn.click();
      return !!btn;
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'live_kds_horarios.png');

  // 4. Navegar para a PWA do Cliente
  console.log('\n4. Navegando para o App do Cliente (PWA)...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/bella-italia' });
  await sleep(3000);
  await screenshot(ws, 'live_pwa_cardapio.png');

  // 5. Adicionar primeiro item e abrir carrinho
  console.log('\n5. Adicionando item ao carrinho...');
  await evaluate(ws, `
    (() => {
      // Clica no primeiro produto do cardápio
      const card = document.querySelector('div[class*="cursor-pointer"]');
      if (card) card.click();
    })()
  `);
  await sleep(1000);

  // Clicar em "Adicionar à Sacola" no modal
  await evaluate(ws, `
    (() => {
      const addBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Adicionar'));
      if (addBtn) addBtn.click();
    })()
  `);
  await sleep(1000);

  // Clicar na barra flutuante da sacola para abrir o CartDrawer
  await evaluate(ws, `
    (() => {
      const bar = Array.from(document.querySelectorAll('button, div')).find(e => e.textContent.includes('Ver Sacola') || e.textContent.includes('Sacola'));
      if (bar) bar.click();
    })()
  `);
  await sleep(1500);

  // Inserir cupom PROMO15 e clicar em Aplicar
  console.log('\n6. Aplicando cupom PROMO15 no checkout da PWA...');
  await evaluate(ws, `
    (() => {
      const input = document.querySelector('input[placeholder*="PROMO"]');
      if (input) {
        input.value = 'PROMO15';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        
        setTimeout(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Aplicar');
          if (btn) btn.click();
        }, 300);
      }
    })()
  `);
  await sleep(2000);
  await screenshot(ws, 'live_pwa_cupom_aplicado.png');

  ws.close();
  console.log('\n🎉 Tour Visual Concluído com Sucesso!');
}

main().catch(console.error);
