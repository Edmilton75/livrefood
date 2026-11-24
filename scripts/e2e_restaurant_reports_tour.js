const http = require('http');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\brain\\fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

function getChromeTargets() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9222/json', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

function runCDPSession(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 1;
    const callbacks = new Map();

    ws.addEventListener('error', reject);

    ws.addEventListener('open', async () => {
      function send(method, params = {}) {
        return new Promise((res, rej) => {
          const msgId = id++;
          callbacks.set(msgId, { res, rej });
          ws.send(JSON.stringify({ id: msgId, method, params }));
        });
      }

      ws.addEventListener('message', (event) => {
        const parsed = JSON.parse(event.data);
        if (parsed.id && callbacks.has(parsed.id)) {
          const cb = callbacks.get(parsed.id);
          callbacks.delete(parsed.id);
          if (parsed.error) cb.rej(parsed.error);
          else cb.res(parsed.result);
        } else if (parsed.method === 'Runtime.consoleAPICalled') {
          console.log('[Browser Console]', parsed.params.type, parsed.params.args.map(a => a.value || a.description).join(' '));
        } else if (parsed.method === 'Runtime.exceptionThrown') {
          console.error('[Browser Exception]', parsed.params.exceptionDetails);
        }
      });

      try {
        console.log('Connected to Chrome tab via CDP');
        await send('Page.enable');
        await send('Runtime.enable');

        // Navigate to KDS
        console.log('Navigating to http://localhost:3000/loja/bella-italia/kds...');
        await send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
        await new Promise(r => setTimeout(r, 2500));

        // Check if locked
        const checkLock = await send('Runtime.evaluate', {
          expression: `Boolean(document.querySelector('input[type="password"]'))`,
          returnByValue: true
        });

        if (checkLock.result && checkLock.result.value) {
          console.log('KDS is locked with password. Submitting password 123456...');
          await send('Runtime.evaluate', {
            expression: `(() => {
              const input = document.querySelector('input[type="password"]');
              if (input) {
                const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
                nativeInputValueSetter.call(input, "123456");
                input.dispatchEvent(new Event('input', { bubbles: true }));
              }
              const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Acessar Painel') || b.textContent.includes('Entrar'));
              if (btn) btn.click();
            })()`
          });
          await new Promise(r => setTimeout(r, 1500));
        }

        // Click on "Relatórios & DRE" tab
        console.log('Clicking on Relatórios & DRE tab...');
        await send('Runtime.evaluate', {
          expression: `(() => {
            const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Relatórios') || b.textContent.includes('DRE'));
            if (btn) {
              btn.click();
              return true;
            }
            return false;
          })()`,
          returnByValue: true
        });

        await new Promise(r => setTimeout(r, 1500));

        // Verify content rendered
        const reportTitle = await send('Runtime.evaluate', {
          expression: `document.body.innerText.includes('Relatório Executivo & DRE da Loja')`,
          returnByValue: true
        });
        console.log('Report Title detected:', reportTitle.result.value);

        // Screenshot 1: Overview
        const shot1 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(ARTIFACT_DIR, 'kds_reports1_painel_lojista.png'), Buffer.from(shot1.data, 'base64'));
        console.log('Saved kds_reports1_painel_lojista.png');

        // Scroll down to best sellers and extrato
        await send('Runtime.evaluate', {
          expression: `window.scrollBy({ top: 500, behavior: 'smooth' })`
        });
        await new Promise(r => setTimeout(r, 1000));

        // Screenshot 2: Extrato e Curva ABC
        const shot2 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(ARTIFACT_DIR, 'kds_reports2_extrato_fechamento.png'), Buffer.from(shot2.data, 'base64'));
        console.log('Saved kds_reports2_extrato_fechamento.png');

        ws.close();
        resolve();
      } catch (err) {
        ws.close();
        reject(err);
      }
    });

    ws.addEventListener('error', reject);
  });
}

async function main() {
  try {
    const targets = await getChromeTargets();
    const pageTarget = targets.find(t => t.type === 'page' && !t.url.startsWith('chrome-devtools://'));
    if (!pageTarget) {
      console.error('No suitable page target found in Chrome');
      process.exit(1);
    }
    console.log('Using target:', pageTarget.url);
    await runCDPSession(pageTarget.webSocketDebuggerUrl);
    console.log('Finished successfully!');
  } catch (e) {
    console.error('Error:', e);
    process.exit(1);
  }
}

main();
