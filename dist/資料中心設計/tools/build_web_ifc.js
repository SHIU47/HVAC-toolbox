const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'node_modules', 'web-ifc');
const outDir = path.join(root, 'vendor');

fs.copyFileSync(path.join(srcDir, 'web-ifc-api-iife.js'), path.join(outDir, 'web-ifc-api-iife.js'));
const b64 = fs.readFileSync(path.join(srcDir, 'web-ifc.wasm')).toString('base64');
fs.writeFileSync(
  path.join(outDir, 'web-ifc-wasm.js'),
  `window.__WEB_IFC_WASM_B64__ = "${b64}";\n`,
  'utf8'
);
console.log('Bundled web-ifc to vendor/:', fs.statSync(path.join(outDir, 'web-ifc-wasm.js')).size, 'bytes');
