import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const nodeMajor = Number(process.versions.node.split('.')[0]);

console.log('Lifeline Grid — Environment Check');
console.log(`Node.js: v${process.versions.node}`);

if (Number.isNaN(nodeMajor) || nodeMajor < 22) {
  console.error('ERROR: Node.js >= 22.0.0 is required.');
  process.exit(1);
}

const envExamplePath = path.join(rootDir, '.env.example');
const rootEnvPath = path.join(rootDir, '.env');
const backendEnvPath = path.join(rootDir, 'backend', '.env');

console.log(`.env.example present: ${fs.existsSync(envExamplePath) ? 'yes' : 'no'}`);
console.log(`root .env present: ${fs.existsSync(rootEnvPath) ? 'yes' : 'no (optional in Phase 1)'}`);
console.log(`backend/.env present: ${fs.existsSync(backendEnvPath) ? 'yes' : 'no (optional in Phase 1)'}`);

if (!fs.existsSync(envExamplePath)) {
  console.error('ERROR: .env.example is missing.');
  process.exit(1);
}

console.log('OK: Base runtime environment satisfies Phase 1 requirements.');
