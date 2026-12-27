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

function inspectEnvFile(label, filePath) {
  if (!fs.existsSync(filePath)) {
    console.log(`${label}: not present`);
    return;
  }
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const keys = new Map();
  for (const line of lines) {
    const match = line.match(/^\s*(DATABASE_ENGINE|DATABASE_URL|PGLITE_DATA_DIR|REDIS_URL|DEMO_DATASET_PROFILE|DEMO_CLOCK_MODE)\s*=\s*(.*)/);
    if (!match) continue;
    const key = match[1];
    const value = match[2].trim().replace(/^["']|["']$/g, '');
    if (key === 'DATABASE_URL' || key === 'REDIS_URL') {
      keys.set(key, value ? value.replace(/:\/\/[^@]+@/, '://***@') : '<empty>');
    } else {
      keys.set(key, value || '<empty>');
    }
  }
  const summary =
    keys.size === 0
      ? 'present (no DB/Redis keys set)'
      : Array.from(keys.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join(', ');
  console.log(`${label}: ${summary}`);
}

console.log(`.env.example present: ${fs.existsSync(envExamplePath) ? 'yes' : 'no'}`);
inspectEnvFile('root .env', rootEnvPath);
inspectEnvFile('backend/.env', backendEnvPath);
console.log(
  'Tip: Use "npm run db:status:postgres" for external PostgreSQL 16 + PostGIS, or "npm run db:status:pglite" for embedded PGlite.'
);

if (!fs.existsSync(envExamplePath)) {
  console.error('ERROR: .env.example is missing.');
  process.exit(1);
}

console.log('OK: Base runtime environment satisfies Phase 1 requirements.');
