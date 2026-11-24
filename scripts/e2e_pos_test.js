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

      // Click on + Novo Pedido (PDV)
      console.log('Opening POS Modal via button click...');
      await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Novo Pedido (PDV)'));
          if (btn) {
            btn.click();
            return true;
          }
          return false;
        })()`,
        returnByValue: true
      });
      await new Promise(r => setTimeout(r, 1200));

      // Screenshot 1: POS Screen opened
      console.log('Capturing pos1_frente_de_caixa_aberta.png...');
      const shot1 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'pos1_frente_de_caixa_aberta.png'), Buffer.from(shot1.data, 'base64'));

      // Fill in customer data and add products to cart
      console.log('Filling in POS order details...');
      await send('Runtime.evaluate', {
        expression: `(() => {
          // Fill customer inputs
          const inputs = Array.from(document.querySelectorAll('input'));
          const nameInput = inputs.find(i => i.placeholder && i.placeholder.includes('Nome do Cliente'));
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
            setter.call(nameInput, "Roberta Martins (Telefone)");
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }

          const phoneInput = inputs.find(i => i.placeholder && i.placeholder.includes('Telefone'));
          if (phoneInput) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
            setter.call(phoneInput, "(11) 98888-7777");
            phoneInput.dispatchEvent(new Event('input', { bubbles: true }));
          }

          const addrInput = inputs.find(i => i.placeholder && i.placeholder.includes('Endereço Completo'));
          if (addrInput) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
            setter.call(addrInput, "Rua Oscar Freire, 950 - Apto 42 - Jardins");
            addrInput.dispatchEvent(new Event('input', { bubbles: true }));
          }

          // Click on first product to add to cart
          const productCards = Array.from(document.querySelectorAll('h4')).map(h => h.closest('.cursor-pointer')).filter(Boolean);
          if (productCards[0]) productCards[0].click();
          if (productCards[1]) productCards[1].click();

          return { productCount: productCards.length };
        })()`,
        returnByValue: true
      });

      await new Promise(r => setTimeout(r, 1000));

      // If an options modal popped up, confirm it
      await send('Runtime.evaluate', {
        expression: `(() => {
          const confirmBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Confirmar Item'));
          if (confirmBtn) confirmBtn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 600));

      // Select Dinheiro and fill troco
      await send('Runtime.evaluate', {
        expression: `(() => {
          const moneyBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Dinheiro'));
          if (moneyBtn) moneyBtn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 600));

      await send('Runtime.evaluate', {
        expression: `(() => {
          const trocoInput = Array.from(document.querySelectorAll('input')).find(i => i.placeholder && i.placeholder.includes('100,00'));
          if (trocoInput) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
            setter.call(trocoInput, "120,00");
            trocoInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        })()`
      });
      await new Promise(r => setTimeout(r, 600));

      // Screenshot 2: Assembled POS Order
      console.log('Capturing pos2_pedido_montado_no_pdv.png...');
      const shot2 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'pos2_pedido_montado_no_pdv.png'), Buffer.from(shot2.data, 'base64'));

      // Click "Lançar Pedido na Cozinha"
      console.log('Clicking Lançar Pedido na Cozinha...');
      await send('Runtime.evaluate', {
        expression: `(() => {
          const submitBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Lançar Pedido'));
          if (submitBtn) {
            submitBtn.click();
            return true;
          }
          return false;
        })()`,
        returnByValue: true
      });

      await new Promise(r => setTimeout(r, 2000));

      // Switch to KDS Cozinha tab if not active
      await send('Runtime.evaluate', {
        expression: `(() => {
          const kdsTab = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('KDS Cozinha'));
          if (kdsTab) kdsTab.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 1200));

      // Screenshot 3: KDS with new order
      console.log('Capturing pos3_kds_pedido_lancado_com_sucesso.png...');
      const shot3 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'pos3_kds_pedido_lancado_com_sucesso.png'), Buffer.from(shot3.data, 'base64'));

      console.log('POS E2E test finished successfully!');
      ws.close();
    };
  });
});
