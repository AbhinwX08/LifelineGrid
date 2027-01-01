/**
 * Zero-dependency static hygiene lint script for Lifeline Grid (DEF-10 / M3 baseline).
 * Scans backend/src, frontend/src, and scripts/ deterministically, tracks multi-line block
 * comments, and fails nonzero on any violation or unreadable file.
 * Note: Full ESLint rules require installing `eslint` explicitly (`npm install -D eslint`).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN_DIRS = ['backend/src', 'frontend/src', 'scripts'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs']);
const SELF_FILE = path.normalize('scripts/lint.mjs');

const BACKEND_CONSOLE_ALLOWLIST = new Set([
  path.normalize('backend/src/db/cli.ts'),
  path.normalize('backend/src/db/apply-scale10x.ts'),
]);

const CHECKS = [
  {
    id: 'no-debugger',
    regex: /\bdebugger\b/,
    message: 'Remove stray debugger statement.',
  },
  {
    id: 'no-eval',
    regex: /\beval\s*\(|new\s+Function\s*\(/,
    message: 'Avoid dynamic code execution (eval / new Function).',
  },
  {
    id: 'no-dangerous-html',
    regex: /dangerouslySetInnerHTML\s*[:=]/,
    message: 'Avoid dangerouslySetInnerHTML; render safe React nodes instead.',
  },
  {
    id: 'no-hardcoded-secret',
    regex:
      /(api_key|jwt_secret|private_key|client_secret|refresh_token|access_token|auth_token|password)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/i,
    message: 'Potential hardcoded secret literal detected.',
  },
];

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (EXTENSIONS.has(path.extname(entry.name))) files.push(full);
  }
  return files;
}

/**
 * Strips single-line (//) and multi-line (/* *\/) comments while preserving line count
 * and leaving URL literals (https://) intact.
 */
function stripLineComment(line, state) {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (state.inBlockComment) {
      const end = line.indexOf('*/', i);
      if (end === -1) return '';
      state.inBlockComment = false;
      i = end + 2;
      continue;
    }
    const ch = line[i];
    const next = line[i + 1];
    if (ch === '/' && next === '*') {
      state.inBlockComment = true;
      i += 2;
      continue;
    }
    if (ch === '/' && next === '/' && (i === 0 || line[i - 1] !== ':')) {
      break;
    }
    out += ch;
    i += 1;
  }
  return out;
}

const findings = [];
let filesChecked = 0;

for (const relDir of SCAN_DIRS) {
  for (const absFile of walk(path.join(ROOT, relDir))) {
    const relPath = path.normalize(path.relative(ROOT, absFile));
    if (relPath === SELF_FILE) continue;
    filesChecked += 1;

    let content;
    try {
      content = fs.readFileSync(absFile, 'utf8');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      findings.push(`${relPath}:0 [read-error] Unable to read file: ${msg}`);
      continue;
    }

    const lines = content.split(/\r?\n/);
    const commentState = { inBlockComment: false };

    lines.forEach((rawLine, idx) => {
      const code = stripLineComment(rawLine, commentState);
      if (!code.trim()) return;

      for (const check of CHECKS) {
        if (check.regex.test(code)) {
          findings.push(`${relPath}:${idx + 1} [${check.id}] ${check.message}`);
        }
      }

      if (
        relPath.startsWith(path.normalize('backend/src')) &&
        !BACKEND_CONSOLE_ALLOWLIST.has(relPath) &&
        /\bconsole\.log\s*\(/.test(code)
      ) {
        findings.push(
          `${relPath}:${idx + 1} [no-backend-console-log] Use structured pino logger instead of console.log.`
        );
      }
    });
  }
}

if (findings.length > 0) {
  console.error(`LINT FAILED (${findings.length} finding(s) across ${filesChecked} files):`);
  for (const f of findings) console.error(`  - ${f}`);
  process.exit(1);
}

console.log(`LINT OK: ${filesChecked} source files passed zero-dependency static hygiene checks.`);
