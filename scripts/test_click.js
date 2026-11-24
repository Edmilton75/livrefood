async function testClick() {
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
      const card = document.querySelector('.order-card, [class*="rounded-2xl border"]');
      const printBtn = document.querySelector('button[title="Imprimir Cupom 80mm"]');
      if (!printBtn) return { found: false };
      printBtn.click();
      return { found: true, title: printBtn.title };
    })()`,
    returnByValue: true
  });
  console.log('Result:', result?.result?.value);
  await new Promise(r => setTimeout(r, 1000));
  const modalCheck = await sendCommand(ws, 'Runtime.evaluate', {
    expression: "document.body.innerText.includes('Comanda Térmica')",
    returnByValue: true
  });
  console.log('Modal visible after click:', modalCheck?.result?.value);
  ws.close();
}
testClick();
