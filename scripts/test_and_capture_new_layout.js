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
      console.log('Reloading http://localhost:3000/loja/bella-italia/kds...');
      await send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
      await new Promise(r => setTimeout(r, 2500));

      // Check if locked
      const checkLock = await send('Runtime.evaluate', {
        expression: `Boolean(document.querySelector('input[type="password"]'))`,
        returnByValue: true
      });
      if (checkLock.result && checkLock.result.value) {
        console.log('Unlocking KDS...');
        await send('Runtime.evaluate', {
          expression: `(() => {
            const input = document.querySelector('input[type="password"]');
            if (input) {
              const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
              setter.call(input, "123456");
              input.dispatchEvent(new Event('input', { bubbles: true }));
            }
            const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Acessar Painel') || b.textContent.includes('Entrar'));
            if (btn) btn.click();
          })()`
        });
        await new Promise(r => setTimeout(r, 1500));
      }

      // Screenshot 1: New Clean Header on Kanban
      console.log('Capturing layout1_kds_novo_cabecalho.png...');
      const shot1 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'layout1_kds_novo_cabecalho.png'), Buffer.from(shot1.data, 'base64'));

      // Click on "Gestão" button to open dropdown
      console.log('Opening Gestão dropdown...');
      await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Gestão'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 800));

      // Screenshot 2: Gestão dropdown open
      console.log('Capturing layout2_kds_menu_gestao_aberto.png...');
      const shot2 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'layout2_kds_menu_gestao_aberto.png'), Buffer.from(shot2.data, 'base64'));

      // Click on "Relatórios & DRE" in dropdown
      console.log('Navigating to Relatórios & DRE from dropdown...');
      await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Relatórios & DRE'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 1000));

      // Screenshot 3: Active Gestão button showing Relatórios & DRE
      console.log('Capturing layout3_kds_gestao_relatorios_ativo.png...');
      const shot3 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'layout3_kds_gestao_relatorios_ativo.png'), Buffer.from(shot3.data, 'base64'));

      console.log('All tests and captures completed!');
      ws.close();
    };
  });
});
