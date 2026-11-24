async function test() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await res.json();
  const tab = tabs.find(t => t.url.includes('kds')) || tabs[0];
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  ws.onopen = () => {
    ws.send(JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: {
        expression: 'fetch("/api/bella-italia/delivery-zones").then(r => r.json()).then(d => JSON.stringify(d))',
        awaitPromise: true,
        returnByValue: true
      }
    }));
  };
  ws.onmessage = (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id === 1) {
      console.log('CHROME_ZONES_ARRAY:', msg.result?.result?.value);
      ws.close();
    }
  };
}
test();
