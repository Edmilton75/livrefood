const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function clickVerSacola() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const tab = tabs[0];
  
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  ws.onopen = () => {
    ws.send(JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: {
        expression: `
          (() => {
            const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Ver Sacola'));
            if (btn) {
              btn.click();
              return 'CLICKED_VER_SACOLA_BUTTON';
            }
            return 'BTN_NOT_FOUND';
          })()
        `
      }
    }));
  };

  ws.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id === 1) {
      console.log('RESULT:', msg.result?.result?.value);
      ws.close();

      await new Promise(r => setTimeout(r, 800));

      // Capture screenshot
      const ws2 = new WebSocket(tab.webSocketDebuggerUrl);
      ws2.onopen = () => {
        ws2.send(JSON.stringify({ id: 2, method: 'Page.captureScreenshot', params: { format: 'png' } }));
      };
      ws2.onmessage = (evt2) => {
        const msg2 = JSON.parse(evt2.data);
        if (msg2.id === 2) {
          const buf = Buffer.from(msg2.result.data, 'base64');
          fs.writeFileSync(path.join(ARTIFACT_DIR, 'cart_drawer_opened.png'), buf);
          ws2.close();
          console.log('CART_DRAWER_OPENED_CAPTURED');
        }
      };
    }
  };
}

clickVerSacola();
