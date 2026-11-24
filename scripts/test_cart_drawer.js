const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Edmilton/.gemini/antigravity/brain/fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

async function testCartDrawer() {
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
            // Click on the first item
            const item = Array.from(document.querySelectorAll('div')).find(d => d.textContent.includes('Combo Salmão VIP'));
            if (item) item.click();
            return 'ITEM_CLICKED';
          })()
        `
      }
    }));
  };

  ws.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id === 1) {
      ws.close();
      await new Promise(r => setTimeout(r, 600));

      // Click "Adicionar" in product modal
      const ws2 = new WebSocket(tab.webSocketDebuggerUrl);
      ws2.onopen = () => {
        ws2.send(JSON.stringify({
          id: 2,
          method: 'Runtime.evaluate',
          params: {
            expression: `
              (() => {
                const addBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Adicionar'));
                if (addBtn) addBtn.click();
                return 'ADDED_TO_CART';
              })()
            `
          }
        }));
      };
      ws2.onmessage = async (evt2) => {
        const msg2 = JSON.parse(evt2.data);
        if (msg2.id === 2) {
          ws2.close();
          await new Promise(r => setTimeout(r, 600));

          // Click on the bottom floating cart button "Ver Sacola"
          const ws3 = new WebSocket(tab.webSocketDebuggerUrl);
          ws3.onopen = () => {
            ws3.send(JSON.stringify({
              id: 3,
              method: 'Runtime.evaluate',
              params: {
                expression: `
                  (() => {
                    const cartBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Ver Sacola') || b.textContent.includes('Sacola'));
                    if (cartBtn) cartBtn.click();
                    return 'OPENED_CART';
                  })()
                `
              }
            }));
          };
          ws3.onmessage = async (evt3) => {
            const msg3 = JSON.parse(evt3.data);
            if (msg3.id === 3) {
              ws3.close();
              await new Promise(r => setTimeout(r, 600));

              // Capture screenshot of cart drawer
              const ws4 = new WebSocket(tab.webSocketDebuggerUrl);
              ws4.onopen = () => {
                ws4.send(JSON.stringify({ id: 4, method: 'Page.captureScreenshot', params: { format: 'png' } }));
              };
              ws4.onmessage = (evt4) => {
                const msg4 = JSON.parse(evt4.data);
                if (msg4.id === 4) {
                  const buf = Buffer.from(msg4.result.data, 'base64');
                  fs.writeFileSync(path.join(ARTIFACT_DIR, 'cart_drawer_view.png'), buf);
                  ws4.close();
                  console.log('CART_DRAWER_CAPTURED');
                }
              };
            }
          };
        }
      };
    }
  };
}

testCartDrawer();
