const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function registerTestStore() {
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
            document.getElementById('storeName').value = 'Sushi Prime Moema';
            document.getElementById('storeName').dispatchEvent(new Event('input', { bubbles: true }));

            document.getElementById('storePhone').value = '(11) 98888-7766';
            document.getElementById('storeAddress').value = 'Av. Moema, 350 - Moema, São Paulo';
            document.getElementById('adminEmail').value = 'contato@sushiprime.com';
            document.getElementById('adminPassword').value = 'sushi1234';

            // Select Japonesa radio
            const japRadio = document.querySelector('input[name="segment"][value="Japonesa"]');
            if (japRadio) {
              japRadio.checked = true;
              japRadio.dispatchEvent(new Event('change', { bubbles: true }));
            }

            // Click submit
            document.getElementById('submitBtn').click();
            return 'SUBMITTED_REGISTRATION';
          })()
        `
      }
    }));
  };

  ws.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id === 1) {
      console.log('REGISTRATION_TRIGGER:', msg.result?.result?.value);
      ws.close();

      // Wait 3.5 seconds for onboarding API call, seeding, and redirect
      await new Promise(r => setTimeout(r, 3500));

      const resAfter = await fetch('http://127.0.0.1:9222/json/list');
      const tabsAfter = await resAfter.json();
      const currentTab = tabsAfter[0];

      console.log('CURRENT_URL_AFTER_SIGNUP:', currentTab.url);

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
          console.log('SUCCESS_SCREENSHOT_CAPTURED');
        }
      };
    }
  };
}

registerTestStore();
