// Syntax-Check aller Module (node --check) – ohne Browser.
const { execFileSync } = require('child_process');
const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } })(path.join(root, 'js'));
files.push(path.join(root, 'sw.js'));
let bad = 0;
for (const f of files) { try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { bad++; console.log('FEHLER', path.relative(root, f), '\n' + String(e.stderr)); } }
console.log(bad ? `${bad} Datei(en) mit Syntaxfehlern` : `OK – ${files.length} Dateien geprüft`);
process.exit(bad ? 1 : 0);
