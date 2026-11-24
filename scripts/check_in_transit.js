const db = require('node:sqlite');
const path = require('path');
const dbPath = path.join(__dirname, '..', 'server', 'delivery.db');
const database = new db.DatabaseSync(dbPath);

const orders = database.prepare("SELECT id, order_number, customer_name, status, pin_code, driver_id, created_at FROM orders WHERE status = 'IN_TRANSIT' ORDER BY order_number DESC").all();
console.log('Total in IN_TRANSIT:', orders.length);
console.log(orders);
