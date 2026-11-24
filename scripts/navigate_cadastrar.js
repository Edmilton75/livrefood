const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function navigateAndCapture(url, screenshotName) {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const tab = tabs.find(t => t.url.includes('kds') || t.url.includes('cadastrar') || t.url.includes('loja')) || tabs[0];
  
  await new Promise((resolve) => {
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url } }));
    };
    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === 1) {
        ws.close();
        resolve();
      }
    };
  });

  await new Promise(r => setTimeout(r, 1500));

  await new Promise((resolve) => {
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({ id: 2, method: 'Page.captureScreenshot', params: { format: 'png' } }));
    };
    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === 2) {
        const buf = Buffer.from(msg.result.data, 'base64');
        fs.writeFileSync(path.join(ARTIFACT_DIR, screenshotName), buf);
        ws.close();
        resolve();
      }
    };
  });

  console.log(`NAVIGATED_AND_CAPTURED: ${screenshotName}`);
}

navigateAndCapture('http://localhost:3000/cadastrar', 'cadastrar_view.png');
