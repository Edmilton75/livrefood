async function printModalText() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const tab = tabs.find(t => t.url.includes('localhost:3000/loja/bella-italia')) || tabs[0];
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

  const evalRes = await sendCommand(ws, 'Runtime.evaluate', {
    expression: 'document.querySelector(".bg-slate-50") ? document.querySelector(".bg-slate-50").innerText : document.body.innerText',
    returnByValue: true
  });
  console.log('Modal text:');
  console.log(evalRes?.result?.value);
  ws.close();
}
printModalText();
