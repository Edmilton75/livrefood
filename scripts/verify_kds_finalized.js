const http = require('http');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\brain\\fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const targets = JSON.parse(d);
    const target = targets.find(t => t.url.includes('/kds'));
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
      await send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
      await new Promise(r => setTimeout(r, 2500));

      // Click on KDS Cozinha tab
      await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('KDS Cozinha'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 1200));

      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'kds_pedidos_todos_finalizados.png'), Buffer.from(shot.data, 'base64'));
      console.log('Saved kds_pedidos_todos_finalizados.png');

      ws.close();
    };
  });
});
