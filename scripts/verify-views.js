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

  const ws = new globalThis.WebSocket(kdsTab.webSocketDebuggerUrl);
  let idCounter = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const msgId = idCounter++;
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  }

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  });

  await new Promise(r => ws.addEventListener('open', r));

  // Reset to START plan to demonstrate the gate
  await fetch('http://localhost:3000/api/bella-italia/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan_tier: 'START' })
  });

  // Reload page at 1280x800 desktop
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false
  });
  await send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
  await new Promise(r => setTimeout(r, 2000));

  // 1. Screen on Desktop in START plan (shows PLANO START badge and lock on restricted tabs)
  const ssDesktopStart = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'plano1_desktop_plano_start.png'), Buffer.from(ssDesktopStart.data, 'base64'));
  console.log('Saved plano1_desktop_plano_start.png');

  // 2. Click on "Mesas & Salão" -> triggers Feature Gate modal
  await send('Runtime.evaluate', { expression: `document.getElementById('btn-tab-tables')?.click()` });
  await new Promise(r => setTimeout(r, 600));
  const ssGateModal = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'plano2_modal_recurso_bloqueado.png'), Buffer.from(ssGateModal.data, 'base64'));
  console.log('Saved plano2_modal_recurso_bloqueado.png');

  // 3. Click "Fazer Upgrade para Pro" inside modal
  await send('Runtime.evaluate', {
    expression: `
      const btns = Array.from(document.querySelectorAll('button'));
      const proBtn = btns.find(b => b.innerText.includes('Fazer Upgrade para Pro'));
      if (proBtn) proBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 1500));

  // 4. Capture Desktop after upgrade to PRO (Mesas unlocked, active PRO badge)
  const ssDesktopPro = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'plano3_desktop_plano_pro_desbloqueado.png'), Buffer.from(ssDesktopPro.data, 'base64'));
  console.log('Saved plano3_desktop_plano_pro_desbloqueado.png');

  // ========================================================
  // MOBILE EMULATION (390 x 844 iPhone 14)
  // ========================================================
  console.log('Switching to mobile viewport (390x844)...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
  // Navigate to KDS tab
  await send('Runtime.evaluate', { expression: `window.location.reload()` });
  await new Promise(r => setTimeout(r, 2000));

  // Mobile 1: KDS on mobile (Top bar compact, mobile filter pills, bottom bar visible)
  const ssMob1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile1_kds_celular.png'), Buffer.from(ssMob1.data, 'base64'));
  console.log('Saved mobile1_kds_celular.png');

  // Mobile 2: Click on "Mesas" in bottom nav
  await send('Runtime.evaluate', {
    expression: `
      const navBtns = Array.from(document.querySelectorAll('nav button'));
      const mesasBtn = navBtns.find(b => b.innerText.includes('Mesas'));
      if (mesasBtn) mesasBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 600));
  const ssMob2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile2_mesas_celular.png'), Buffer.from(ssMob2.data, 'base64'));
  console.log('Saved mobile2_mesas_celular.png');

  // Mobile 3: Click on "Caixa" in bottom nav
  await send('Runtime.evaluate', {
    expression: `
      const navBtns = Array.from(document.querySelectorAll('nav button'));
      const caixaBtn = navBtns.find(b => b.innerText.includes('Caixa'));
      if (caixaBtn) caixaBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 600));
  const ssMob3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile3_caixa_celular.png'), Buffer.from(ssMob3.data, 'base64'));
  console.log('Saved mobile3_caixa_celular.png');

  // Mobile 4: Click on "Mais" in bottom nav -> opens MobileMenuSheet
  await send('Runtime.evaluate', {
    expression: `
      const navBtns = Array.from(document.querySelectorAll('nav button'));
      const maisBtn = navBtns.find(b => b.innerText.includes('Mais'));
      if (maisBtn) maisBtn.click();
    `
  });
  await new Promise(r => setTimeout(r, 600));
  const ssMob4 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile4_menu_sheet_celular.png'), Buffer.from(ssMob4.data, 'base64'));
  console.log('Saved mobile4_menu_sheet_celular.png');

  // Reset Emulation
  await send('Emulation.clearDeviceMetricsOverride');
  console.log('All verification screenshots saved successfully!');
  ws.close();
}

run().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
