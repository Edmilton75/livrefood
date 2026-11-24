const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function refreshAndCapture() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const tab = tabs.find(t => t.url.includes('kds')) || tabs[0];
  
  // 1. Reload
  await new Promise((resolve) => {
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Page.reload' }));
    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === 1) {
        ws.close();
        resolve();
      }
    };
  });

  await new Promise(r => setTimeout(r, 1400));

  // 2. Click "Taxas & Bairros"
  await new Promise((resolve) => {
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({
        id: 2,
        method: 'Runtime.evaluate',
        params: {
          expression: `
            (() => {
              const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Taxas & Bairros'));
              if (btn) btn.click();
            })()
          `
        }
      }));
    };
    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === 2) {
        ws.close();
        resolve();
      }
    };
  });

  await new Promise(r => setTimeout(r, 800));

  // 3. Capture screenshot
  await new Promise((resolve) => {
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({ id: 3, method: 'Page.captureScreenshot', params: { format: 'png' } }));
    };
    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === 3) {
        const buf = Buffer.from(msg.result.data, 'base64');
        fs.writeFileSync(path.join(ARTIFACT_DIR, 'live_view.png'), buf);
        ws.close();
        resolve();
      }
    };
  });

  console.log('SUCCESS: Captured live_view.png');
}

refreshAndCapture();
