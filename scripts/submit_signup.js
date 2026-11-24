const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function submitSignup() {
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
            document.getElementById('phone').value = '11988887766';
            document.getElementById('address').value = 'Av. Moema, 350 - Moema, São Paulo';
            document.getElementById('email').value = 'contato@sushiprime.com';
            document.getElementById('password').value = 'sushi1234';

            // Select Japonesa
            const allSegments = Array.from(document.querySelectorAll('[data-segment]'));
            const jap = allSegments.find(el => el.getAttribute('data-segment') === 'Japonesa') || allSegments[2];
            if (jap) jap.click();

            // Submit form
            const form = document.getElementById('signupForm');
            if (form) {
              const btn = document.getElementById('submitBtn');
              if (btn) btn.click();
              return 'CLICKED_SUBMIT';
            }
            return 'FORM_NOT_FOUND';
          })()
        `
      }
    }));
  };

  ws.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id === 1) {
      console.log('SUBMIT_STATUS:', msg.result?.result?.value);
      ws.close();

      // Wait 3 seconds for registration, menu seeding, and redirect into KDS
      await new Promise(r => setTimeout(r, 3200));

      const resAfter = await fetch('http://127.0.0.1:9222/json/list');
      const tabsAfter = await resAfter.json();
      const currentTab = tabsAfter[0];

      const ws2 = new WebSocket(currentTab.webSocketDebuggerUrl);
      ws2.onopen = () => {
        ws2.send(JSON.stringify({ id: 2, method: 'Page.captureScreenshot', params: { format: 'png' } }));
      };
      ws2.onmessage = (evt2) => {
        const msg2 = JSON.parse(evt2.data);
        if (msg2.id === 2) {
          const buf = Buffer.from(msg2.result.data, 'base64');
          fs.writeFileSync(path.join(ARTIFACT_DIR, 'cadastrar_success_kds.png'), buf);
          ws2.close();
          console.log('REDIRECTED_AND_CAPTURED: current url is', currentTab.url);
        }
      };
    }
  };
}

submitSignup();
