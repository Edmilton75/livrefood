const http = require('http');
const fs = require('fs');
const path = require('path');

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

      // Get bounding box of Relatórios button
      const evalRes = await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Relatórios & DRE'));
          if (!btn) return null;
          const rect = btn.getBoundingClientRect();
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, visible: rect.width > 0 };
        })()`,
        returnByValue: true
      });

      console.log('Button location:', evalRes.result.value);

      if (evalRes.result.value) {
        const { x, y } = evalRes.result.value;
        console.log(`Dispatching native mouse click at (${x}, ${y})...`);
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        
        await new Promise(r => setTimeout(r, 1500));

        const bodyCheck = await send('Runtime.evaluate', {
          expression: `({
            hasReports: document.body.innerText.includes('Relatório Executivo & DRE da Loja'),
            textSnippet: document.body.innerText.slice(0, 500)
          })`,
          returnByValue: true
        });
        console.log('After native click check:', bodyCheck.result.value);
      }

      ws.close();
    };
  });
});
