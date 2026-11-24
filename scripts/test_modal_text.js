async function checkModalText() {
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

  const result = await sendCommand(ws, 'Runtime.evaluate', {
    expression: `(() => {
      const allDivs = Array.from(document.querySelectorAll('div'));
      const modal = allDivs.find(d => d.textContent && d.textContent.includes('Comanda Térmica de Cozinha'));
      return modal ? modal.textContent : 'MODAL_NOT_FOUND';
    })()`,
    returnByValue: true
  });
  console.log('Result length:', result?.result?.value?.length);
  console.log('Sample modal text:', result?.result?.value?.slice(0, 400));
  ws.close();
}
checkModalText();
