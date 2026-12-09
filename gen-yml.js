/* Generates release/latest.yml — the update-info file electron-updater reads
   from GitHub releases (the portable target doesn't create one itself).
   Run after building the portable exe:  node gen-yml.js  */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
const exePath = path.join(__dirname, 'release', 'LARPchess.exe');
const exe = fs.readFileSync(exePath);
const sha512 = crypto.createHash('sha512').update(exe).digest('base64');

const yml = [
  `version: ${pkg.version}`,
  `files:`,
  `  - url: LARPchess.exe`,
  `    sha512: ${sha512}`,
  `    size: ${exe.length}`,
  `path: LARPchess.exe`,
  `sha512: ${sha512}`,
  `releaseDate: '${new Date().toISOString()}'`
].join('\n') + '\n';

fs.writeFileSync(path.join(__dirname, 'release', 'latest.yml'), yml);
console.log('latest.yml written (v' + pkg.version + ', sha512 ' + sha512.slice(0, 12) + '…)');
