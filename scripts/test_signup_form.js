const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function fillAndSubmit() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const tab = tabs.find(t => t.url.includes('cadastrar')) || tabs[0];
  
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  ws.onopen = () => {
    ws.send(JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: {
        expression: `
          (() => {
            const inputs = document.querySelectorAll('input');
            const nameInput = document.getElementById('storeName');
            const phoneInput = document.getElementById('phone');
            const addressInput = document.getElementById('address');
            const slugInput = document.getElementById('slug');
            const emailInput = document.getElementById('email');
            const passwordInput = document.getElementById('password');

            // Fill store name
            nameInput.value = 'Sushi Prime Express';
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));

            // Select Japonesa segment
            const sushiBtn = Array.from(document.querySelectorAll('.segment-card')).find(b => b.textContent.includes('Japonesa'));
            if (sushiBtn) sushiBtn.click();

            // Fill phone & address
            phoneInput.value = '(11) 98888-7766';
            phoneInput.dispatchEvent(new Event('input', { bubbles: true }));

            addressInput.value = 'Av. Moema, 350 - Moema, São Paulo';
            addressInput.dispatchEvent(new Event('input', { bubbles: true }));

            // Fill email & password
            emailInput.value = 'contato@sushiprime.com';
            emailInput.dispatchEvent(new Event('input', { bubbles: true }));

            passwordInput.value = 'sushi1234';
            passwordInput.dispatchEvent(new Event('input', { bubbles: true }));

            return 'FILLED_FORM_SUCCESSFULLY';
          })()
        `
      }
    }));
  };

  ws.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id === 1) {
      console.log('EVAL_RESULT:', msg.result?.result?.value);
      ws.close();
      
      await new Promise(r => setTimeout(r, 600));

      // Take screenshot of filled form
      const ws2 = new WebSocket(tab.webSocketDebuggerUrl);
      ws2.onopen = () => {
        ws2.send(JSON.stringify({ id: 2, method: 'Page.captureScreenshot', params: { format: 'png' } }));
      };
      ws2.onmessage = (evt2) => {
        const msg2 = JSON.parse(evt2.data);
        if (msg2.id === 2) {
          const buf = Buffer.from(msg2.result.data, 'base64');
          fs.writeFileSync(path.join(ARTIFACT_DIR, 'cadastrar_filled_view.png'), buf);
          ws2.close();
          console.log('SCREENSHOT_FILLED_CAPTURED');
        }
      };
    }
  };
}

fillAndSubmit();
