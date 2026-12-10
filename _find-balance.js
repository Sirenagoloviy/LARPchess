// finds the line where paren/brace balance goes negative (unbalanced closure)
const fs = require('fs');
const src = fs.readFileSync('app.js', 'utf8');
let depth = 0, line = 1;
let inStr = null, prev = '';
const min = { d: 0, line: 1 };
let i = 0;
while (i < src.length) {
  const ch = src[i];
  if (ch === '\n') {
    line++;
    if (inStr === '/' && prev === '/') { /* handled below */ }
  }
  if (inStr) {
    if (ch === '\\') { i += 2; continue; }
    if (inStr !== '//' && inStr !== '/*' && ch === inStr) { inStr = null; }
    else if (inStr === '//' && ch === '\n') { inStr = null; line++; }
    else if (inStr === '/*' && ch === '*' && src[i + 1] === '/') { inStr = null; i += 2; continue; }
    prev = ch; i++; continue;
  }
  if (ch === '"' || ch === "'") { inStr = ch; i++; prev = ch; continue; }
  if (ch === '`') { inStr = '`'; i++; prev = ch; continue; }
  if (ch === '/' && src[i + 1] === '/') { inStr = '//'; i += 2; continue; }
  if (ch === '/' && src[i + 1] === '*') { inStr = '/*'; i += 2; continue; }
  if (ch === '(' || ch === '[' || ch === '{') depth++;
  if (ch === ')' || ch === ']' || ch === '}') {
    depth--;
    if (depth < min.d) { min.d = depth; min.line = line; }
  }
  i++;
  prev = ch;
}
console.log('final depth:', depth);
console.log('deepest negative:', min.d, 'at line', min.line);
// find the LAST line where depth was 0 — the imbalance starts right after it
let lastZero = 1;
depth = 0; line = 1; inStr = null; prev = '';
i = 0;
while (i < src.length) {
  const ch = src[i];
  if (ch === '\n') line++;
  if (inStr) {
    if (ch === '\\') { i += 2; continue; }
    if (inStr !== '//' && inStr !== '/*' && ch === inStr) { inStr = null; }
    else if (inStr === '//' && ch === '\n') { inStr = null; line++; }
    else if (inStr === '/*' && ch === '*' && src[i + 1] === '/') { inStr = null; i += 2; continue; }
    prev = ch; i++; continue;
  }
  if (ch === '"' || ch === "'") { inStr = ch; i++; prev = ch; continue; }
  if (ch === '`') { inStr = '`'; i++; prev = ch; continue; }
  if (ch === '/' && src[i + 1] === '/') { inStr = '//'; i += 2; continue; }
  if (ch === '/' && src[i + 1] === '*') { inStr = '/*'; i += 2; continue; }
  if (ch === '(' || ch === '[' || ch === '{') depth++;
  if (ch === ')' || ch === ']' || ch === '}') { depth--; if (depth === 0) lastZero = line; }
  i++;
  prev = ch;
}
console.log('last line where depth returned to 0:', lastZero);
const lines = src.split('\n');
for (let l = lastZero - 1; l < Math.min(lines.length, lastZero + 8); l++) {
  console.log((l + 1) + ': ' + lines[l]);
}
