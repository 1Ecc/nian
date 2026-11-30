import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_RULE_BYTES = 8000;
const REQUIRED_FM_KEYS = ['id', 'title', 'type', 'status', 'updated'];
const errors = [];

const rel = (p) => path.relative(ROOT, p) || '.';
const fail = (msg) => errors.push(msg);

// 1. Check GEMINI.md -> AGENTS.md symlinks at root and docs/
for (const dir of [ROOT, path.join(ROOT, 'docs')]) {
  const agentsPath = path.join(dir, 'AGENTS.md');
  const geminiPath = path.join(dir, 'GEMINI.md');
  if (!fs.existsSync(agentsPath)) {
    fail(`Missing rule file: ${rel(agentsPath)}`);
    continue;
  }
  const size = fs.statSync(agentsPath).size;
  if (size >= MAX_RULE_BYTES) {
    fail(`${rel(agentsPath)} exceeds ${MAX_RULE_BYTES} bytes (${size} bytes)`);
  }
  if (!fs.existsSync(geminiPath)) {
    fail(`Missing symlink: ${rel(geminiPath)}`);
    continue;
  }
  const lstat = fs.lstatSync(geminiPath);
  if (!lstat.isSymbolicLink()) {
    // Git for Windows may check out a tracked symlink as a file containing its target.
    const indexPath = rel(geminiPath).split(path.sep).join('/');
    const windowsLink = process.platform === 'win32' && lstat.isFile()
      && fs.readFileSync(geminiPath, 'utf8') === 'AGENTS.md'
      && spawnSync('git', ['ls-files', '-s', '--', indexPath], { cwd: ROOT, encoding: 'utf8' }).stdout?.startsWith('120000 ');
    if (windowsLink) continue;
    fail(`${rel(geminiPath)} must be a symlink to AGENTS.md`);
    continue;
  }
  if (fs.realpathSync(geminiPath) !== fs.realpathSync(agentsPath)) {
    fail(`${rel(geminiPath)} does not resolve to ${rel(agentsPath)}`);
  }
}

// 2. Parse frontmatter helper
function extractFrontmatter(content) {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) return null;
  const map = new Map();
  for (const rawLine of m[1].split(/\r?\n/)) {
    const kv = rawLine.match(/^([a-zA-Z_][a-zA-Z0-9_-]*):\s*(.*)$/);
    if (kv) map.set(kv[1], kv[2].trim());
  }
  return map;
}

// 3. Check SDD specs & ADRs frontmatter / todo no-frontmatter / INDEX coverage
const specDir = path.join(ROOT, 'docs/spec');
const indexPath = path.join(specDir, 'INDEX.md');
const indexContent = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : '';
if (!indexContent) fail(`Missing or empty ${rel(indexPath)}`);

for (const entry of fs.readdirSync(specDir, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
  const modDir = path.join(specDir, entry.name);

  if (entry.name === 'ADR') {
    for (const f of fs.readdirSync(modDir).filter((n) => n.endsWith('.md'))) {
      const p = path.join(modDir, f);
      const fm = extractFrontmatter(fs.readFileSync(p, 'utf8'));
      if (!fm) {
        fail(`${rel(p)} is missing YAML frontmatter`);
      } else {
        for (const k of REQUIRED_FM_KEYS) {
          if (!fm.get(k)) fail(`${rel(p)} frontmatter missing non-empty '${k}'`);
        }
      }
      if (!indexContent.includes(f)) {
        fail(`${rel(p)} is not referenced in ${rel(indexPath)}`);
      }
    }
    continue;
  }

  if (!indexContent.includes(`${entry.name}/`)) {
    fail(`Spec module '${entry.name}/' is not referenced in ${rel(indexPath)}`);
  }

  for (const fname of ['prd.md', 'design.md']) {
    const p = path.join(modDir, fname);
    if (!fs.existsSync(p)) continue;
    const fm = extractFrontmatter(fs.readFileSync(p, 'utf8'));
    if (!fm) {
      fail(`${rel(p)} is missing YAML frontmatter`);
    } else {
      for (const k of REQUIRED_FM_KEYS) {
        if (!fm.get(k)) fail(`${rel(p)} frontmatter missing non-empty '${k}'`);
      }
    }
  }

  const todoPath = path.join(modDir, 'todo.md');
  if (fs.existsSync(todoPath) && /^---\r?\n/.test(fs.readFileSync(todoPath, 'utf8'))) {
    fail(`${rel(todoPath)} must NOT have YAML frontmatter`);
  }
}

// 4. Verify local markdown links in key router & navigation docs
const LINK_DOCS = [
  'AGENTS.md',
  'README.md',
  'handoff.md',
  'docs/AGENTS.md',
  'docs/README.md',
  'docs/global/README.md',
  'docs/spec/README.md',
  'docs/spec/INDEX.md',
  'docs/archive/README.md',
];

function stripFencedCode(md) {
  return md.replace(/^```[\s\S]*?^```$/gm, '');
}

for (const docRel of LINK_DOCS) {
  const full = path.join(ROOT, docRel);
  if (!fs.existsSync(full)) {
    fail(`Missing nav doc: ${docRel}`);
    continue;
  }
  const cleanMd = stripFencedCode(fs.readFileSync(full, 'utf8'));
  const re = /\[[^\]]*\]\(([^)]+)\)/g;
  let m;
  while ((m = re.exec(cleanMd)) !== null) {
    const rawTarget = m[1].trim().split(/\s+/)[0];
    if (!rawTarget || /^(https?:|mailto:|#)/i.test(rawTarget)) continue;
    const cleanTarget = rawTarget.split('#')[0];
    if (!cleanTarget) continue;
    const resolved = path.resolve(path.dirname(full), decodeURIComponent(cleanTarget));
    if (!fs.existsSync(resolved)) {
      fail(`Broken link in ${docRel}: '${rawTarget}' -> ${rel(resolved)}`);
    }
  }
}

if (errors.length > 0) {
  console.error(`check:docs FAILED (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('check:docs OK: symlinks, budgets, frontmatter, SDD index, and links verified.');
