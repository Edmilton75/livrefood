async function inspectCompiled286() {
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

  const evalRes = await sendCommand(ws, 'Runtime.evaluate', {
    expression: `(() => {
      const s = document.querySelector('script[type="text/babel"]');
      return window.Babel.transform(s.innerHTML, { presets: ['react'] }).code;
    })()`,
    returnByValue: true
  });
  
  const compiledCode = evalRes?.result?.value;
  const lines = compiledCode.split('\n');
  console.log('Lines 280 to 295:');
  lines.slice(279, 295).forEach((l, i) => console.log((i+280) + ': ' + l));
  ws.close();
}
inspectCompiled286();
