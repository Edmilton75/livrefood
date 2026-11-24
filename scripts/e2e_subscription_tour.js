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
  console.log('🚀 Iniciando Tour Visual E2E do Checkout de Assinatura Asaas...');

  // 1. Criar Loja de Teste em Trial
  const slug = `burger-house-${Date.now() % 1000}`;
  const regRes = await fetch('http://localhost:3000/api/auth/register-tenant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Burger House Prime',
      slug,
      phone: '11988889999',
      segment: 'Hambúrgueria',
      city: 'São Paulo'
    })
  }).then(r => r.json());
  console.log('✅ Loja criada em Trial:', slug);

  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  // 2. Navegar para o KDS da loja em Trial
  console.log('\n2. Abrindo KDS da nova loja em Trial...');
  await sendCommand(ws, 'Page.navigate', { url: `http://localhost:3000/loja/${slug}/kds` });
  await sleep(3500);
  await screenshot(ws, 'sub1_kds_trial_banner.png');

  // 3. Clicar no botão "Assinar Plano PRO" para abrir o Modal de Checkout
  console.log('\n3. Clicando em "Assinar Plano PRO"...');
  await evaluate(ws, `
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Assinar Plano PRO') || b.textContent.includes('Assinar PRO'));
      if (btn) btn.click();
      return !!btn;
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'sub2_modal_checkout_planos.png');

  // 4. Clicar em "Assinar Agora" para gerar cobrança PIX
  console.log('\n4. Gerando Assinatura PIX Asaas...');
  await evaluate(ws, `
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Assinar Agora por'));
      if (btn) btn.click();
      return !!btn;
    })()
  `);
  await sleep(2000);
  await screenshot(ws, 'sub3_qrcode_pix_asaas.png');

  // 5. Clicar no botão de Simulação Instantânea do Pagamento
  console.log('\n5. Simulando pagamento instantâneo...');
  await evaluate(ws, `
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Simular Pagamento Aprovado'));
      if (btn) btn.click();
      return !!btn;
    })()
  `);
  await sleep(1500);
  await screenshot(ws, 'sub4_assinatura_aprovada.png');

  // 6. Aguardar fechar o modal e ver o KDS agora com selo "PLANO PRO"
  await sleep(2000);
  await screenshot(ws, 'sub5_kds_plano_pro_ativo.png');

  ws.close();
  console.log('\n🎉 Tour do Checkout de Assinatura Concluído com Sucesso!');
}

main().catch(console.error);
