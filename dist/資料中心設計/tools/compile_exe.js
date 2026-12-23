const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const nodeExePath = process.execPath;
const targetExePath = path.join(root, 'DataCenterDesigner.exe');

console.log(`Current Node.exe path: ${nodeExePath}`);
console.log(`Copying to target: ${targetExePath}`);

try {
  fs.copyFileSync(nodeExePath, targetExePath);
  console.log('Copy node.exe successful!');
  
  console.log('Injecting blob using postject...');
  // Use the correct sentinel fuse for Node.js 20+: NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
  const cmd = `npx postject "${targetExePath}" NODE_SEA_BLOB "${path.join(root, 'sea-prep.blob')}" --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`;
  console.log(`Running: ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
  console.log('Injection successful! DataCenterDesigner.exe is now ready!');
} catch (err) {
  console.error('Error during compile:', err);
}
