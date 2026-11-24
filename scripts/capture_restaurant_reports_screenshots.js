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

      await send('Page.enable');

      // Find all scrollable containers and scroll to top
      await send('Runtime.evaluate', { 
        expression: `(() => {
          window.scrollTo(0, 0);
          document.querySelectorAll('*').forEach(el => {
            if (el.scrollTop > 0) el.scrollTop = 0;
          });
        })()` 
      });
      await new Promise(r => setTimeout(r, 800));

      // Screenshot 1: Overview (Hero metrics & charts)
      const shot1 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'kds_reports1_painel_lojista.png'), Buffer.from(shot1.data, 'base64'));
      console.log('Saved kds_reports1_painel_lojista.png');

      // Scroll to bottom (Curva ABC and Extrato)
      await send('Runtime.evaluate', { 
        expression: `(() => {
          window.scrollBy({ top: 600, behavior: 'instant' });
          document.querySelectorAll('*').forEach(el => {
            if (el.scrollHeight > el.clientHeight && (window.getComputedStyle(el).overflowY === 'auto' || window.getComputedStyle(el).overflowY === 'scroll')) {
              el.scrollTop = 600;
            }
          });
        })()` 
      });
      await new Promise(r => setTimeout(r, 800));

      // Screenshot 2: Extrato e Curva ABC
      const shot2 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'kds_reports2_extrato_fechamento.png'), Buffer.from(shot2.data, 'base64'));
      console.log('Saved kds_reports2_extrato_fechamento.png');

      ws.close();
    };
  });
});
