const http = require('http');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\brain\\fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const targets = JSON.parse(d);
    const target = targets.find(t => t.type === 'page' && !t.url.startsWith('chrome-devtools://'));
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    ws.onopen = async () => {
      let id = 1;
      const send = (method, params = {}) => new Promise(r => {
        const i = id++;
        const l = e => {
          const m = JSON.parse(e.data);
          if (m.id === i) { ws.removeEventListener('message', l); r(m.result); }
        };
        ws.addEventListener('message', l);
        ws.send(JSON.stringify({ id: i, method, params }));
      });

      // Reload page to get latest restaurant-kds/index.html
      console.log('Navigating/reloading page...');
      await send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
      await new Promise(r => setTimeout(r, 2500));

      // Click on Relatórios & DRE tab
      const clickRes = await send('Runtime.evaluate', { 
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Relatórios & DRE'));
          if (btn) {
            btn.click();
            return { clicked: true, text: btn.textContent.trim() };
          }
          return { clicked: false, buttons: Array.from(document.querySelectorAll('button')).map(b => b.textContent.trim()) };
        })()`, 
        returnByValue: true 
      });
      console.log('Click result:', clickRes.result.value);

      await new Promise(r => setTimeout(r, 1200));

      const res = await send('Runtime.evaluate', { 
        expression: `document.body.innerText`, 
        returnByValue: true 
      });
      console.log('Has Relatório title:', res.result.value.includes('Relatório Executivo & DRE da Loja'));
      console.log('Snippet of body:', res.result.value.slice(0, 1200));

      // Capture screenshot 1
      const shot1 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'kds_reports1_painel_lojista.png'), Buffer.from(shot1.data, 'base64'));
      console.log('Saved kds_reports1_painel_lojista.png');

      // Scroll to bottom and capture screenshot 2
      await send('Runtime.evaluate', { expression: `window.scrollBy({ top: 600, behavior: 'smooth' })` });
      await new Promise(r => setTimeout(r, 800));

      const shot2 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'kds_reports2_extrato_fechamento.png'), Buffer.from(shot2.data, 'base64'));
      console.log('Saved kds_reports2_extrato_fechamento.png');

      ws.close();
    };
  });
});
