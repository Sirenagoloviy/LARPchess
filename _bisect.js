// bisects the file: finds the first line after which the IIFE stops being closable
const fs = require('fs');
const lines = fs.readFileSync('app.js', 'utf8').split('\n');
function ok(n) {
  const body = lines.slice(0, n).join('\n') + '\n})();';
  try { new Function(body); return true; } catch (e) { return false; }
}
let lo = 1, hi = lines.length;
// ensure the endpoints behave
console.log('ok(1):', ok(1), ' ok(last):', ok(lines.length));
if (!ok(1)) { console.log('even line 1 is broken'); process.exit(0); }
if (ok(lines.length)) { console.log('whole file is fine??'); process.exit(0); }
while (lo < hi) {
  const mid = Math.floor((lo + hi) / 2);
  if (ok(mid)) lo = mid + 1; else hi = mid;
}
console.log('first broken line:', lo);
for (let l = lo - 3; l < Math.min(lines.length, lo + 2); l++) {
  console.log((l + 1) + ': ' + lines[l]);
}
