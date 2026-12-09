/* Build script: assembles the standalone Windows exe into ./LARPchess-win32-x64
   Run:  npm install   (once)   then   npm run build */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = __dirname;
// the user's visible Desktop is OneDrive-redirected; build lands there
const out = path.join('C:', 'Users', 'Admin', 'OneDrive', 'Desktop', 'LARPchess Game');
const APP_FILES = ['index.html', 'styles.css', 'app.js', 'chess.js', 'main.js', 'package.json', 'README.md'];

function rm(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copy(src, dest) { fs.cpSync(src, dest, { recursive: true }); }

console.log('1/4  copying Electron runtime…');
rm(out);
copy(path.join(root, 'node_modules', 'electron', 'dist'), out);

console.log('2/4  bundling app code…');
const appDir = path.join(out, 'resources', 'app');
fs.mkdirSync(appDir, { recursive: true });
for (const f of APP_FILES) fs.copyFileSync(path.join(root, f), path.join(appDir, f));
copy(path.join(root, 'assets'), path.join(appDir, 'assets'));

console.log('3/4  renaming exe…');
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, 'LARPchess.exe'));

console.log('4/4  stamping icon & metadata…');
const rcedit = path.join(root, 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe');
const exePath = path.join(out, 'LARPchess.exe');
if (fs.existsSync(rcedit)) {
  const args = [
    exePath,
    '--set-icon', path.join(root, 'assets', 'icon.ico'),
    '--set-version-string', 'ProductName', 'LARPchess',
    '--set-version-string', 'FileDescription', 'LARPchess — chess, but dramatic',
    '--set-version-string', 'CompanyName', 'LARPchess'
  ];
  let done = false;
  for (let attempt = 1; attempt <= 8 && !done; attempt++) {
    try {
      execFileSync(rcedit, args);
      done = true;
    } catch (e) {
      console.log(`     rcedit attempt ${attempt} failed (${e.status}) — exe may be syncing (OneDrive); waiting 4s…`);
      // synchronous sleep without spawning a shell
      const buf = new SharedArrayBuffer(4);
      Atomics.wait(new Int32Array(buf), 0, 0, 4000);
    }
  }
  if (!done) console.log('     rcedit failed after retries — icon stays default this time.');
} else {
  console.log('     (rcedit not found — exe keeps the default icon. npm i rcedit to enable.)');
}

console.log('Done → ' + path.join(out, 'LARPchess.exe'));
