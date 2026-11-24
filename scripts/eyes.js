/**
 * SISTEMA DE VISÃO AO VIVO DO AGENTE (CHROME DEVTOOLS PROTOCOL)
 * Permite ao agente enxergar a tela do usuário em tempo real,
 * inspecionar console, navegar entre abas e interagir.
 */

const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';
const SCREENSHOT_PATH = path.join(ARTIFACT_DIR, 'live_view.png');

async function getKDSTab() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  return tabs.find(t => t.url.includes('kds')) || tabs[0];
}

async function captureScreenshot(kdsTab, filename = 'live_view.png') {
  const targetPath = path.join(ARTIFACT_DIR, filename);
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(kdsTab.webSocketDebuggerUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }));
    };
    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === 1) {
        const buf = Buffer.from(msg.result.data, 'base64');
        fs.writeFileSync(targetPath, buf);
        ws.close();
        resolve(targetPath);
      }
    };
    ws.onerror = reject;
  });
}

async function clickText(kdsTab, buttonText) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(kdsTab.webSocketDebuggerUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: {
          expression: `
            (() => {
              const el = Array.from(document.querySelectorAll('button, a, span'))
                .find(e => e.textContent.includes('${buttonText}'));
              if (el) {
                el.click();
                return 'Clicked: ' + el.textContent.trim();
              }
              return 'Not found';
            })()
          `
        }
      }));
    };
    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === 1) {
        ws.close();
        resolve(msg.result?.value);
      }
    };
    ws.onerror = reject;
  });
}

async function main() {
  const cmd = process.argv[2] || 'screenshot';
  const arg = process.argv[3];

  try {
    const tab = await getKDSTab();
    if (!tab) {
      console.error('Nenhuma aba encontrada no Chrome na porta 9222');
      process.exit(1);
    }

    if (cmd === 'screenshot') {
      const p = await captureScreenshot(tab);
      console.log('SCREENSHOT_READY:', p);
    } else if (cmd === 'click') {
      const result = await clickText(tab, arg || 'Mapa de Despacho');
      console.log('CLICK_RESULT:', result);
      await new Promise(r => setTimeout(r, 600));
      const p = await captureScreenshot(tab, 'live_view.png');
      console.log('SCREENSHOT_READY:', p);
    } else if (cmd === 'tabs') {
      const res = await fetch('http://127.0.0.1:9222/json/list');
      const tabs = await res.json();
      console.table(tabs.map(t => ({ id: t.id, title: t.title, url: t.url })));
    }
  } catch (err) {
    console.error('Erro na visão:', err.message);
  }
}

main();
