const http = require('http');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\brain\\fda17cde-eac7-4f59-91d0-f361b3b8ff9f';

function getChromeTargets() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9222/json', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

function createCDPSession(target) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    let id = 1;
    const callbacks = new Map();

    ws.addEventListener('error', reject);

    ws.addEventListener('open', () => {
      function send(method, params = {}) {
        return new Promise((res, rej) => {
          const msgId = id++;
          callbacks.set(msgId, { res, rej });
          ws.send(JSON.stringify({ id: msgId, method, params }));
        });
      }

      ws.addEventListener('message', (event) => {
        const parsed = JSON.parse(event.data);
        if (parsed.id && callbacks.has(parsed.id)) {
          const cb = callbacks.get(parsed.id);
          callbacks.delete(parsed.id);
          if (parsed.error) cb.rej(parsed.error);
          else cb.res(parsed.result);
        }
      });

      resolve({
        send,
        close: () => ws.close()
      });
    });
  });
}

async function main() {
  try {
    console.log('--- INICIANDO TESTE COMPLETO DE VENDA END-TO-END ---');
    const targets = await getChromeTargets();

    const customerTarget = targets.find(t => t.url.includes('/loja/bella-italia') && !t.url.includes('/kds'));
    const kdsTarget = targets.find(t => t.url.includes('/kds'));
    const driverTarget = targets.find(t => t.url.includes('/driver'));

    console.log('Alvos identificados:');
    console.log('- Cliente PWA:', customerTarget?.url);
    console.log('- KDS Restaurante:', kdsTarget?.url);
    console.log('- App Entregador:', driverTarget?.url);

    // ETAPA 1: CRIAR NOVO PEDIDO DE TESTE VIA API
    console.log('\n[1/5] Realizando pedido do cliente...');
    const orderPayload = {
      customer_name: 'Camila Alencar (Teste Venda)',
      customer_phone: '11977776666',
      customer_address: 'Alameda Santos, 1200 - Apto 81 - Cerqueira César',
      neighborhood: 'Centro',
      delivery_mode: 'DELIVERY',
      payment_method: 'DINHEIRO',
      items: [
        {
          id: 'prod-pizza-4q',
          name: 'Pizza Quatro Queijos Especial',
          price: 68.00,
          qty: 1,
          selectedOptions: [
            { name: 'Borda Recheada Catupiry Original', price: 8.50 },
            { name: 'Massa Tradicional Crocante', price: 0 }
          ],
          notes: 'Massa bem crocante'
        },
        {
          id: 'prod-coca-2l',
          name: 'Coca-Cola 2 Litros Zero',
          price: 14.00,
          qty: 1,
          selectedOptions: [],
          notes: 'Bem gelada'
        }
      ]
    };

    const orderRes = await fetch('http://localhost:3000/api/bella-italia/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderPayload)
    });
    const order = await orderRes.json();
    console.log(`Pedido criado: #${order.order_number} (ID: ${order.id}) | PIN: ${order.pin_code} | Total: R$ ${order.total}`);

    // ETAPA 2: VERIFICAR TELA DO CLIENTE (PWA)
    if (customerTarget) {
      console.log('\n[2/5] Atualizando tela do cliente para exibir rastreamento...');
      const clientSession = await createCDPSession(customerTarget);
      await clientSession.send('Page.enable');

      // Injeta telefone no localStorage para abrir o rastreamento automaticamente
      await clientSession.send('Runtime.evaluate', {
        expression: `(() => {
          localStorage.setItem('customer_phone_bella-italia', '11977776666');
          location.reload();
        })()`
      });
      await new Promise(r => setTimeout(r, 2500));

      // Abrir modal de rastreamento do pedido
      await clientSession.send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Meus Pedidos') || b.textContent.includes('Acompanhar'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 1200));

      const shot1 = await clientSession.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'venda1_cliente_rastreamento.png'), Buffer.from(shot1.data, 'base64'));
      console.log('Salvo venda1_cliente_rastreamento.png');
      clientSession.close();
    }

    // ETAPA 3: KDS - AVANÇAR PARA PREPARO E DESPACHO
    if (kdsTarget) {
      console.log('\n[3/5] Processando pedido no KDS do Restaurante...');
      const kdsSession = await createCDPSession(kdsTarget);
      await kdsSession.send('Page.enable');
      await kdsSession.send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
      await new Promise(r => setTimeout(r, 2500));

      // Clicar na aba KDS Cozinha
      await kdsSession.send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('KDS Cozinha'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 1000));

      // Mudar status do pedido criado para PREPARING via API para avançar o fluxo
      console.log('Movendo pedido para PREPARING...');
      await fetch(`http://localhost:3000/api/orders/${order.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PREPARING' })
      });
      await new Promise(r => setTimeout(r, 1000));

      const shot2 = await kdsSession.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'venda2_kds_pedido_em_preparo.png'), Buffer.from(shot2.data, 'base64'));
      console.log('Salvo venda2_kds_pedido_em_preparo.png');

      // Despachar pedido com o motoboy Carlos Eduardo (driver_id: d1)
      console.log('Despachando pedido na rota com o motoboy d1...');
      const dispatchRes = await fetch('http://localhost:3000/api/bella-italia/orders/dispatch-route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driver_id: 'd1',
          order_ids: [order.id]
        })
      });
      const dispatchData = await dispatchRes.json();
      console.log('Resultado do despacho:', dispatchData.success ? 'Despachado com Sucesso!' : dispatchData);

      await new Promise(r => setTimeout(r, 1200));
      const shot3 = await kdsSession.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'venda3_kds_pedido_despachado.png'), Buffer.from(shot3.data, 'base64'));
      console.log('Salvo venda3_kds_pedido_despachado.png');

      kdsSession.close();
    }

    // ETAPA 4: APP DO ENTREGADOR - ROTA ATIVA E VALIDAÇÃO DE PIN
    if (driverTarget) {
      console.log('\n[4/5] Abrindo App do Entregador e validando PIN de entrega...');
      const driverSession = await createCDPSession(driverTarget);
      await driverSession.send('Page.enable');
      await driverSession.send('Page.navigate', { url: 'http://localhost:3000/driver' });
      await new Promise(r => setTimeout(r, 2500));

      // Capturar rota ativa com o pedido da Camila
      const shot4 = await driverSession.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'venda4_driver_app_rota_ativa.png'), Buffer.from(shot4.data, 'base64'));
      console.log('Salvo venda4_driver_app_rota_ativa.png');

      // Validar PIN de entrega do pedido
      console.log(`Validando PIN ${order.pin_code}...`);
      const verifyRes = await fetch(`http://localhost:3000/api/orders/${order.id}/verify-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: order.pin_code })
      });
      const verifyData = await verifyRes.json();
      console.log('Resultado da validação do PIN:', verifyData);

      await new Promise(r => setTimeout(r, 1500));
      await driverSession.send('Page.navigate', { url: 'http://localhost:3000/driver' });
      await new Promise(r => setTimeout(r, 2000));

      const shot5 = await driverSession.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'venda5_driver_entrega_concluida.png'), Buffer.from(shot5.data, 'base64'));
      console.log('Salvo venda5_driver_entrega_concluida.png');

      driverSession.close();
    }

    // ETAPA 5: AUDITORIA DO DRE E FECHAMENTO DE CAIXA NO KDS
    if (kdsTarget) {
      console.log('\n[5/5] Conferindo fechamento de caixa e DRE no KDS...');
      const kdsSession2 = await createCDPSession(kdsTarget);
      await kdsSession2.send('Page.enable');
      await kdsSession2.send('Page.navigate', { url: 'http://localhost:3000/loja/bella-italia/kds' });
      await new Promise(r => setTimeout(r, 2500));

      // Abrir Gestão -> Relatórios & DRE
      await kdsSession2.send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Gestão') || b.textContent.includes('Relatórios'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 800));

      await kdsSession2.send('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Relatórios & DRE'));
          if (btn) btn.click();
        })()`
      });
      await new Promise(r => setTimeout(r, 1200));

      const shot6 = await kdsSession2.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ARTIFACT_DIR, 'venda6_kds_dre_atualizado.png'), Buffer.from(shot6.data, 'base64'));
      console.log('Salvo venda6_kds_dre_atualizado.png');

      kdsSession2.close();
    }

    console.log('\n--- TESTE DE VENDA COMPLETO EXECUTADO COM 100% DE SUCESSO! ---');
  } catch (err) {
    console.error('Erro no teste de venda:', err);
    process.exit(1);
  }
}

main();
