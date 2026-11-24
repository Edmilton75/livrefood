const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function run() {
  const tabsRes = await fetch('http://127.0.0.1:9222/json');
  const tabs = await tabsRes.json();
  const kdsTab = tabs.find(t => t.url.includes('/kds') && t.webSocketDebuggerUrl);

  if (!kdsTab) {
    console.error('KDS tab not found!');
    process.exit(1);
  }

  console.log('Connecting to tab:', kdsTab.id, kdsTab.url);
  const ws = new globalThis.WebSocket(kdsTab.webSocketDebuggerUrl);

  let idCounter = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const msgId = idCounter++;
      pending.set(msgId, { resolve, reject, method });
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  }

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, method } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) {
        console.error(`[CDP Error ${method}]:`, msg.error);
        reject(msg.error);
      } else {
        resolve(msg.result);
      }
    }
  });

  await new Promise(r => ws.addEventListener('open', r));
  console.log('Connected to CDP!');

  // Enable Page & Runtime
  await send('Page.enable');
  await send('Runtime.enable');

  // Reset Plan to PRO first via API
  await fetch('http://localhost:3000/api/bella-italia/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan_tier: 'PRO' })
  });

  // Navigate & reload
  await send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
  await new Promise(r => setTimeout(r, 2000));

  // Check console errors
  const errorsEval = await send('Runtime.evaluate', {
    expression: `window.__lastErrors || []`
  });
  console.log('Console errors check:', errorsEval.result.value);

  // Set desktop viewport 1280x800
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false
  });
  await new Promise(r => setTimeout(r, 500));

  // Check plan badge text
  const badgeEval = await send('Runtime.evaluate', {
    expression: `document.getElementById('btn-plan-tier')?.innerText`
  });
  console.log('Plan badge text:', badgeEval.result.value);

  // 1. Open Upgrade Modal by clicking plan badge
  await send('Runtime.evaluate', {
    expression: `document.getElementById('btn-plan-tier')?.click()`
  });
  await new Promise(r => setTimeout(r, 600));

  // Screenshot 1: Desktop Upgrade Modal
  const ss1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'plano1_modal_upgrade_desktop.png'), Buffer.from(ss1.data, 'base64'));
  console.log('Saved plano1_modal_upgrade_desktop.png');

  // 2. Change plan to START via modal button
  await send('Runtime.evaluate', {
    expression: `
      // Encontrar botão de mudar para START
      const btns = Array.from(document.querySelectorAll('button'));
      const startBtn = btns.find(b => b.innerText.includes('Mudar para Plano Start'));
      if (startBtn) startBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 1000));

  // Verify plan is now START
  const badgeStart = await send('Runtime.evaluate', {
    expression: `document.getElementById('btn-plan-tier')?.innerText`
  });
  console.log('Plan badge after switch to START:', badgeStart.result.value);

  // 3. Try clicking Mesas & Salão (tab restricted on START)
  await send('Runtime.evaluate', {
    expression: `document.getElementById('btn-tab-tables')?.click()`
  });
  await new Promise(r => setTimeout(r, 600));

  // Screenshot 2: Feature Gate blocked modal
  const ss2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'plano2_recurso_bloqueado_start.png'), Buffer.from(ss2.data, 'base64'));
  console.log('Saved plano2_recurso_bloqueado_start.png');

  // 4. Click Upgrade to Pro
  await send('Runtime.evaluate', {
    expression: `
      const btns = Array.from(document.querySelectorAll('button'));
      const proBtn = btns.find(b => b.innerText.includes('Fazer Upgrade para Pro'));
      if (proBtn) proBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 1200));

  // Screenshot 3: Upgraded to PRO
  const ss3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'plano3_upgrade_concluido_pro.png'), Buffer.from(ss3.data, 'base64'));
  console.log('Saved plano3_upgrade_concluido_pro.png');

  // ========================================================
  // MOBILE VIEWPORT TESTS (390 x 844 iPhone 14 / Modern Smartphone)
  // ========================================================
  console.log('Testing Mobile Viewport (390x844)...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
  await new Promise(r => setTimeout(r, 800));

  // Screenshot Mobile 1: KDS on Smartphone (with clean header, mobile pills and bottom bar)
  const ssMob1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile1_kds_celular.png'), Buffer.from(ssMob1.data, 'base64'));
  console.log('Saved mobile1_kds_celular.png');

  // Click on "Mesas" in Mobile Bottom Bar
  await send('Runtime.evaluate', {
    expression: `
      const navBtns = Array.from(document.querySelectorAll('nav button'));
      const mesasBtn = navBtns.find(b => b.innerText.includes('Mesas'));
      if (mesasBtn) mesasBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 600));

  // Screenshot Mobile 2: Mesas & Salão on Mobile
  const ssMob2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile2_mesas_celular.png'), Buffer.from(ssMob2.data, 'base64'));
  console.log('Saved mobile2_mesas_celular.png');

  // Click on "Caixa" in Mobile Bottom Bar
  await send('Runtime.evaluate', {
    expression: `
      const navBtns = Array.from(document.querySelectorAll('nav button'));
      const caixaBtn = navBtns.find(b => b.innerText.includes('Caixa'));
      if (caixaBtn) caixaBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 600));

  // Screenshot Mobile 3: Caixa on Mobile
  const ssMob3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile3_caixa_celular.png'), Buffer.from(ssMob3.data, 'base64'));
  console.log('Saved mobile3_caixa_celular.png');

  // Click on "Mais" in Mobile Bottom Bar to open MobileMenuSheet
  await send('Runtime.evaluate', {
    expression: `
      const navBtns = Array.from(document.querySelectorAll('nav button'));
      const maisBtn = navBtns.find(b => b.innerText.includes('Mais'));
      if (maisBtn) maisBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 600));

  // Screenshot Mobile 4: MobileMenuSheet drawer
  const ssMob4 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile4_menu_sheet_celular.png'), Buffer.from(ssMob4.data, 'base64'));
  console.log('Saved mobile4_menu_sheet_celular.png');

  // Reset Emulation
  await send('Emulation.clearDeviceMetricsOverride');
  console.log('All tests completed successfully!');
  ws.close();
}

run().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
