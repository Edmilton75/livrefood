const fs = require('fs');
const filePath = 'C:\\Users\\Edmilton\\.gemini\\antigravity\\scratch\\delivery-saas\\customer-pwa\\index.html';
let content = fs.readFileSync(filePath, 'utf8');

const orphanStart = `      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <motion.div 
            initial={{ scale: 0.85, opacity: 0 }}`;

const orphanEnd = `            <button onClick={onClose} className="w-full bg-gray-900 text-white py-3 rounded-xl font-bold text-xs hover:bg-gray-800 transition">
              Voltar ao Cardápio
            </button>
          </motion.div>
        </div>
      );
    }`;

const startIdx = content.indexOf(orphanStart);
const endIdx = content.indexOf(orphanEnd);

if (startIdx !== -1 && endIdx !== -1) {
  content = content.substring(0, startIdx) + content.substring(endIdx + orphanEnd.length);
  fs.writeFileSync(filePath, content, 'utf8');
  console.log('Orphan modal cleaned up successfully!');
} else {
  console.error('Could not find orphan modal bounds:', startIdx, endIdx);
  process.exit(1);
}
