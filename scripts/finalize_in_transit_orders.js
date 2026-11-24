const db = require('node:sqlite');
const path = require('path');
const dbPath = path.join(__dirname, '..', 'server', 'delivery.db');
const database = new db.DatabaseSync(dbPath);

// Finalize all orders currently in IN_TRANSIT
const res = database.prepare("UPDATE orders SET status = 'DELIVERED' WHERE status = 'IN_TRANSIT'").run();
console.log('Finalized orders in IN_TRANSIT, changes:', res.changes);

// Set all busy drivers to AVAILABLE
const drvRes = database.prepare("UPDATE drivers SET status = 'AVAILABLE'").run();
console.log('Set drivers to AVAILABLE, changes:', drvRes.changes);

const summary = database.prepare("SELECT status, count(*) as count FROM orders GROUP BY status").all();
console.log('Orders summary by status:', summary);
