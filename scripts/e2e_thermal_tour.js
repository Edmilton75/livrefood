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
  console.log('🚀 Iniciando Tour Visual da Impressão Térmica via CDP...');
  const tab = await getTab();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  console.log('1. Navegando para o KDS da Bella Itália...');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
  await sleep(3000);

  // Verificar se tela de login está presente; se estiver, faz login
  console.log('2. Verificando autenticação...');
  const isLocked = await evaluate(ws, `
    Boolean(document.querySelector('input[type="password"]'))
  `);

  if (isLocked) {
    console.log('  - Tela bloqueada detectada. Inserindo senha 123456...');
    await evaluate(ws, `
      (() => {
        const inp = document.querySelector('input[type="password"]');
        if (inp) {
          inp.value = '123456';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const btn = document.querySelector('form button[type="submit"]');
        if (btn) btn.click();
      })()
    `);
    await sleep(2500);
  }

  // 3. Capturar tela do KDS com os pedidos e cabeçalho
  console.log('3. Capturando KDS aberto com botão de impressão nos cards...');
  await screenshot(ws, 'print0_kds_com_pedidos.png');

  // 4. Testar toggle do Auto-Print no cabeçalho
  console.log('4. Ativando Auto-Print no Header...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const autoPrintBtn = btns.find(b => b.textContent.includes('Auto-Print'));
      if (autoPrintBtn) autoPrintBtn.click();
    })()
  `);
  await sleep(1000);
  await screenshot(ws, 'print3_kds_autoprint_ativo.png');

  // 5. Clicar no botão de impressão do card do pedido #1028 para abrir o modal de pré-visualização térmica
  console.log('5. Clicando no ícone de impressão do card do pedido #1028...');
  const printClicked = await evaluate(ws, `
    (() => {
      const printBtn = document.querySelector('button[title="Imprimir Cupom 80mm"]');
      if (printBtn) {
        printBtn.click();
        return true;
      }
      return false;
    })()
  `);
  console.log('  - Botão de impressão do card clicado:', printClicked);
  await sleep(1500);

  // 6. Garantir bobina 80mm e capturar preview
  console.log('6. Selecionando bobina de 80mm...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const btn80 = btns.find(b => b.textContent.includes('80mm'));
      if (btn80) btn80.click();
    })()
  `);
  await sleep(1000);
  await screenshot(ws, 'print1_kds_preview_80mm.png');

  // 7. Selecionar bobina 58mm e capturar preview
  console.log('7. Selecionando bobina de 58mm...');
  await evaluate(ws, `
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const btn58 = btns.find(b => b.textContent.includes('58mm'));
      if (btn58) btn58.click();
    })()
  `);
  await sleep(1000);
  await screenshot(ws, 'print2_kds_preview_58mm.png');

  // 8. Inspecionar conteúdo do cupom para validação de dados
  const receiptText = await evaluate(ws, `
    (() => {
      const modal = document.querySelector('.bg-slate-900');
      return modal ? modal.innerText : '';
    })()
  `);

  console.log('\n📄 Validação do Conteúdo do Cupom:');
  console.log('  - Tem Número do Pedido:', receiptText.includes('PEDIDO #'));
  console.log('  - Tem Nome do Cliente:', receiptText.includes('Fernando') || receiptText.includes('CLI:'));
  console.log('  - Tem Endereço:', receiptText.includes('Paulista') || receiptText.includes('END:'));
  console.log('  - Tem Adicionais (Borda Catupiry):', receiptText.includes('Borda Recheada') || receiptText.includes('Catupiry'));
  console.log('  - Tem PIN de Segurança:', receiptText.includes('PIN:'));
  console.log('  - Tem Total Financeiro:', receiptText.includes('TOTAL:') || receiptText.includes('R$'));

  ws.close();
  console.log('\n✅ Tour visual de Impressão Térmica concluído com sucesso!');
}

main().catch(err => {
  console.error('❌ Erro no tour:', err);
  process.exit(1);
});
