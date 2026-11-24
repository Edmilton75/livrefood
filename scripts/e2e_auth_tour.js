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

async function runApiTests() {
  console.log('🧪 1. Testando API de Autenticação...');
  
  // Teste com senha errada
  const failRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emailOrSlug: 'bella-italia', password: 'senha-errada-999' })
  });
  console.log('  - Senha errada -> Status:', failRes.status, '(Esperado: 401)');

  // Teste com senha correta
  const okRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emailOrSlug: 'bella-italia', password: '123456' })
  });
  const data = await okRes.json();
  console.log('  - Senha correta -> Status:', okRes.status, 'Token gerado:', !!data.token, 'Redirect:', data.redirect);
}

async function runCdpTour() {
  console.log('\n🚀 2. Iniciando Tour Visual no Navegador via CDP...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  // 1. Abrir a página de Login Pública
  console.log('  - Navegando para http://localhost:3000/login...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/login' });
  await sleep(3000);
  await screenshot(ws, 'auth1_pagina_login_publica.png');

  // 2. Navegar para o KDS e limpar sessão para testar tela de bloqueio
  console.log('  - Navegando para o KDS e limpando sessão salva...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
  await sleep(2500);

  // Limpa o localStorage e recarrega a página para simular novo usuário sem login
  await evaluate(ws, `
    (() => {
      localStorage.clear();
      window.location.reload();
    })()
  `);
  await sleep(3000);
  await screenshot(ws, 'auth2_kds_tela_bloqueada.png');

  // 3. Clicar no botão "⚡ Preencher Senha Padrão (123456)" e fazer login
  console.log('  - Preenchendo senha e clicando em Entrar no Painel...');
  await evaluate(ws, `
    (() => {
      const demoBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Preencher Senha'));
      if (demoBtn) demoBtn.click();
    })()
  `);
  await sleep(500);

  await evaluate(ws, `
    (() => {
      const submitBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Entrar no Painel'));
      if (submitBtn) submitBtn.click();
    })()
  `);
  await sleep(2500);
  await screenshot(ws, 'auth3_kds_acesso_liberado.png');

  ws.close();
  console.log('\n🎉 Tour de Autenticação Concluído com Sucesso!');
}

async function main() {
  await runApiTests();
  await runCdpTour();
}

main().catch(console.error);
