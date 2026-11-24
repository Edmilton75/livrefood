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
      await send('Runtime.enable');

      ws.addEventListener('message', (event) => {
        const parsed = JSON.parse(event.data);
        if (parsed.method === 'Runtime.consoleAPICalled') {
          console.log('[Browser Console]', parsed.params.type, parsed.params.args.map(a => a.value || a.description).join(' '));
        } else if (parsed.method === 'Runtime.exceptionThrown') {
          console.error('[Browser Exception]', parsed.params.exceptionDetails);
        }
      });

      // Reload page
      console.log('Navigating to http://localhost:3000/loja/bella-italia/kds...');
      await send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
      await new Promise(r => setTimeout(r, 2500));

      // Click on Gestão dropdown
      console.log('Opening Gestão dropdown...');
      await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Gestão'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 800));

      // Click on "Integrações & API PDV"
      console.log('Navigating to Integrações & API PDV...');
      await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Integrações & API PDV'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 1200));

      // Click "Testar Webhook Agora"
      console.log('Clicking Testar Webhook Agora...');
      await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Testar Webhook'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 1500));

      // Scroll to top and screenshot 1
      await send('Runtime.evaluate', { expression: `window.scrollTo(0, 0); document.querySelectorAll('*').forEach(el => { if (el.scrollTop > 0) el.scrollTop = 0; });` });
      await new Promise(r => setTimeout(r, 600));

      console.log('Capturing integ1_hub_de_integracoes_pdv.png...');
      const shot1 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'integ1_hub_de_integracoes_pdv.png'), Buffer.from(shot1.data, 'base64'));

      // Click on '4. Webhook' doc tab to showcase payload
      await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('4. Webhook'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 600));

      // Scroll down to showcase documentation and compatible softwares
      await send('Runtime.evaluate', { expression: `window.scrollBy({ top: 350, behavior: 'instant' }); document.querySelectorAll('*').forEach(el => { if (el.scrollHeight > el.clientHeight && (window.getComputedStyle(el).overflowY === 'auto' || window.getComputedStyle(el).overflowY === 'scroll')) el.scrollTop = 350; });` });
      await new Promise(r => setTimeout(r, 600));

      console.log('Capturing integ2_documentacao_open_api.png...');
      const shot2 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'integ2_documentacao_open_api.png'), Buffer.from(shot2.data, 'base64'));

      console.log('E2E test finished successfully!');
      ws.close();
    };
  });
});
