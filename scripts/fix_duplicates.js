// Script para mover o bloco de Cupons + Horários para depois de DELETE delivery-zones
const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\server\\index.js';
let src = fs.readFileSync(filePath, 'utf8');

const blockStart = '  // ==========================================\n  // CUPONS DE DESCONTO';
const blockEnd = "res.end(JSON.stringify({ is_open: isOpen, manual: tenant.is_open, auto: autoOpen, schedule, name: tenant.name }));\n    return;\n  }";

const startIdx = src.indexOf(blockStart);
const endIdx = src.indexOf(blockEnd, startIdx) + blockEnd.length;

if (startIdx === -1 || endIdx === -1) {
  console.log('Block not found!');
  process.exit(1);
}

// Extract the block
const block = src.slice(startIdx, endIdx);
console.log('Block extracted:', block.length, 'chars');

// Remove the block from current position
src = src.slice(0, startIdx) + src.slice(endIdx);

// Find the insertion point: after "DELETE /api/delivery-zones/:id" section
const deleteZoneMarker = "res.end(JSON.stringify({ success: true, id: zoneId }));\n    return;\n  }\n";
const insertAfter = src.indexOf(deleteZoneMarker);
if (insertAfter === -1) {
  console.log('Insert point not found!');
  process.exit(1);
}

const insertPos = insertAfter + deleteZoneMarker.length;
src = src.slice(0, insertPos) + '\n  ' + block + '\n' + src.slice(insertPos);

fs.writeFileSync(filePath, src, 'utf8');
console.log('Block moved successfully!');
console.log('File now has', src.split('\n').length, 'lines');
