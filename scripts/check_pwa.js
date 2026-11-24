const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function checkPWA() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const tab = tabs[0];
  
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  ws.onopen = () => {
    ws.send(JSON.stringify({ 
      id: 1, 
      method: 'Page.navigate', 
      params: { url: 'http://localhost:3000/loja/sushi-prime-express' } 
    }));
  };

  ws.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id === 1) {
      ws.close();
      await new Promise(r => setTimeout(r, 1600));

      const ws2 = new WebSocket(tab.webSocketDebuggerUrl);
      ws2.onopen = () => {
        ws2.send(JSON.stringify({ id: 2, method: 'Page.captureScreenshot', params: { format: 'png' } }));
      };
      ws2.onmessage = (evt2) => {
        const msg2 = JSON.parse(evt2.data);
        if (msg2.id === 2) {
          const buf = Buffer.from(msg2.result.data, 'base64');
          fs.writeFileSync(path.join(ARTIFACT_DIR, 'sushi_pwa_view.png'), buf);
          ws2.close();
          console.log('SUSHI_PWA_CAPTURED');
        }
      };
    }
  };
}

checkPWA();
