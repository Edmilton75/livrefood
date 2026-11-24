async function getExactErrorLine() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const tab = tabs.find(t => t.url.includes('localhost:3000')) || tabs[0];
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  function sendCommand(ws, method, params = {}) {
    return new Promise((resolve) => {
      const id = Math.floor(Math.random() * 100000);
      const handler = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.id === id) {
          ws.removeEventListener('message', handler);
          resolve(msg.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  let errorDetails = null;

  ws.addEventListener('message', (evt) => {
    try {
      const msg = JSON.parse(evt.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        errorDetails = msg.params.exceptionDetails;
        console.log('Exception Text:', errorDetails.text);
        console.log('Description:', errorDetails.exception?.description);
      }
    } catch (e) {}
  });

  await sendCommand(ws, 'Runtime.enable');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/loja/bella-italia' });
  await new Promise(r => setTimeout(r, 2500));

  ws.close();
}
getExactErrorLine();
