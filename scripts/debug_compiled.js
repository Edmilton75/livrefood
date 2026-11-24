async function getErrorDetails() {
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

  await sendCommand(ws, 'Runtime.enable');
  await sendCommand(ws, 'Page.navigate', { url: 'http://localhost:3000/driver' });
  await new Promise(r => setTimeout(r, 2000));

  const evalRes = await sendCommand(ws, 'Runtime.evaluate', {
    expression: `(() => {
      const script = document.querySelector('script[type="text/babel"]');
      if (!script || !window.Babel) return 'No script or Babel';
      const res = window.Babel.transform(script.innerHTML, { presets: ['react'] });
      return res.code;
    })()`,
    returnByValue: true
  });
  
  const compiledCode = evalRes?.result?.value;
  if (compiledCode && compiledCode.length > 100) {
    const compiledLines = compiledCode.split('\n');
    console.log('Compiled lines containing .length:');
    compiledLines.forEach((l, i) => {
      if (l.includes('.length')) {
        console.log(`Line ${i + 1}: ${l.trim()}`);
      }
    });
  }
  ws.close();
}
getErrorDetails();
