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
  console.log('🚀 Iniciando Tour do SuperAdmin (Empresas Ativas & Relatórios)...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  await sendCommand(ws, 'Runtime.enable');
  await sendCommand(ws, 'Page.enable');

  console.log('1. Navegando para http://localhost:3000/superadmin...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/superadmin' });
  await sleep(3500);

  // 1. Verificar conteúdo da Aba Empresas & Lojas
  console.log('2. Verificando Aba 1: Empresas & Lojas...');
  const storesCheck = await evaluate(ws, `
    (() => {
      const text = document.body.innerText;
      return {
        hasTitle: text.includes('DeliverySaaS Master'),
        hasActiveStores: text.includes('Planos PRO Ativos'),
        hasTrialStores: text.includes('Em Trial'),
        hasBellaItalia: text.includes('Pizzaria Bella Itália'),
        totalStoresCount: text.includes('48')
      };
    })()
  `);
  console.log('  - Verificação Aba Empresas:', storesCheck);

  // Filtrar apenas lojas ativas para demonstração limpa
  console.log('3. Clicando no filtro "Ativas"...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const activeBtn = btns.find(b => b.textContent.includes('Ativas ('));
      if (activeBtn) activeBtn.click();
    })()
  `);
  await sleep(1000);

  console.log('4. Capturando tela da Aba 1 (Empresas Ativas)...');
  await screenshot(ws, 'admin1_superadmin_empresas_ativas.png');

  // 2. Mudar para a Aba 2: Relatórios & Faturamento
  console.log('5. Mudando para a Aba 2: Relatórios & Faturamento...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const repBtn = btns.find(b => b.textContent.includes('Relatórios & Faturamento'));
      if (repBtn) repBtn.click();
    })()
  `);
  await sleep(2000);

  // Verificar métricas da Aba 2
  const reportCheck = await evaluate(ws, `
    (() => {
      const text = document.body.innerText;
      return {
        hasGmv: text.includes('Volume Transacionado'),
        hasIfoodSavings: text.includes('Economia Gerada vs iFood'),
        hasTop10: text.includes('Top 10 Restaurantes'),
        hasNichos: text.includes('Faturamento por Nicho')
      };
    })()
  `);
  console.log('  - Verificação Aba Relatórios:', reportCheck);

  console.log('6. Capturando tela da Aba 2 (Relatórios Executivos Globais)...');
  await screenshot(ws, 'admin2_superadmin_relatorios_executivos.png');

  ws.close();
  console.log('\n✅ Tour do SuperAdmin concluído com sucesso!');
}

main().catch(err => {
  console.error('❌ Erro no tour do superadmin:', err);
  process.exit(1);
});
