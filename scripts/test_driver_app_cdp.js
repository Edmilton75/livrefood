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
  console.log('🚀 Testando Driver App corrigido via CDP...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  // Monitorar erros no console
  const consoleErrors = [];
  ws.addEventListener('message', (evt) => {
    try {
      const msg = JSON.parse(evt.data);
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(msg.params.args.map(a => a.value || a.description).join(' '));
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || ''));
      }
    } catch (e) {}
  });

  await sendCommand(ws, 'Runtime.enable');
  await sendCommand(ws, 'Page.enable');

  console.log('1. Navegando para http://localhost:3000/driver...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/driver' });
  await sleep(3500);

  const bodyText = await evaluate(ws, 'document.body.innerText');
  console.log('📄 Conteúdo renderizado no body (tamanho):', bodyText?.length);
  console.log('  - Tem "ONLINE":', bodyText.includes('ONLINE'));
  console.log('  - Tem "Entregas Hoje":', bodyText.includes('Entregas Hoje'));
  console.log('  - Tem "Ganhos Acumulados":', bodyText.includes('Ganhos Acumulados'));
  console.log('  - Tem "Aguardando novos despachos":', bodyText.includes('Aguardando') || bodyText.includes('despacho'));
  console.log('  - Erros capturados no console:', consoleErrors.length);
  if (consoleErrors.length > 0) {
    console.log('    Erros:', consoleErrors);
  }

  await screenshot(ws, 'driver1_app_corrigido.png');
  ws.close();
  console.log('✅ Verificação do Driver App concluída!');
}

main().catch(err => {
  console.error('❌ Erro no teste:', err);
  process.exit(1);
});
