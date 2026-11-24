const fs = require('fs');
const html = fs.readFileSync('C:/Users/Edmilton/.gemini/antigravity/scratch/delivery-saas/driver-app/index.html', 'utf8');
const scriptMatch = html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/);
if (!scriptMatch) {
  console.log('No babel script found');
  process.exit(1);
}
const babelSource = scriptMatch[1];
const lines = babelSource.split('\n');
console.log('Total babel lines:', lines.length);
console.log('Lines 265 to 310 of Babel source:');
lines.slice(264, 310).forEach((l, i) => console.log((i+265) + ': ' + l));
