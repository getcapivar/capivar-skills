import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills');

// The YAML frontmatter of a SKILL.md as a flat { key: value } map (top-level scalars only).
function frontmatter(text) {
  const m = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

// Problems with the skills under `root`: a dir without SKILL.md, without frontmatter,
// or whose frontmatter `name` differs from the dir name. Non-directories are skipped.
export function skillProblems(root) {
  const problems = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(root, entry.name, 'SKILL.md');
    if (!fs.existsSync(file)) { problems.push(`${entry.name}: no SKILL.md`); continue; }
    const fm = frontmatter(fs.readFileSync(file, 'utf8'));
    if (!fm) problems.push(`${entry.name}: no frontmatter`);
    else if (fm.name !== entry.name) problems.push(`${entry.name}: name is "${fm.name}"`);
  }
  return problems;
}

const read = (skill) => fs.readFileSync(path.join(SKILLS, skill, 'SKILL.md'), 'utf8');

test('every skill dir has a SKILL.md whose name matches the dir', () => {
  assert.deepEqual(skillProblems(SKILLS), []);
});

test('skillProblems reports a fixture whose name differs from its dir', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-'));
  try {
    fs.mkdirSync(path.join(tmp, 'good'));
    fs.writeFileSync(path.join(tmp, 'good', 'SKILL.md'), '---\nname: good\ndescription: x\n---\n');
    fs.mkdirSync(path.join(tmp, 'swapped'));
    fs.writeFileSync(path.join(tmp, 'swapped', 'SKILL.md'), '---\nname: other\ndescription: x\n---\n');
    fs.mkdirSync(path.join(tmp, 'empty'));
    fs.writeFileSync(path.join(tmp, 'stray.md'), 'not a skill');
    assert.deepEqual(skillProblems(tmp).sort(), ['empty: no SKILL.md', 'swapped: name is "other"']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('smoke-test exists and its description starts with "Use when"', () => {
  const fm = frontmatter(read('smoke-test'));
  assert.equal(fm.name, 'smoke-test');
  assert.match(fm.description, /^Use when/);
});

test('smoke-test description names its trigger moments: PR, merge and a `Smoke:` task', () => {
  const { description } = frontmatter(read('smoke-test'));
  for (const s of ['PR', 'merge', '`Smoke:`']) assert.ok(description.includes(s), `missing ${s}`);
});

// The contract terms are checked against the whole body on purpose: the description stays a
// short trigger, and the body is where the contract lives.
test('smoke-test carries the contract: modes, statuses, answers and the PR line', () => {
  const text = read('smoke-test');
  for (const s of ['checkpoint', 'final', '`ok`', '`pulado`', '`n/a`', '`corrigido`', 'pular_proximos',
    'Funcionou', 'Achei problema', 'Pular', 'Pular os próximos', 'Smoke: <status>']) {
    assert.ok(text.includes(s), `missing ${s}`);
  }
});

test('smoke-test covers the fallbacks: no origin/HEAD, no origin, port override, missing cwd', () => {
  const text = read('smoke-test');
  for (const s of ['git remote show origin', 'no `origin`', 'PORT=', '--port', 'No `cwd`']) {
    assert.ok(text.includes(s), `missing ${s}`);
  }
});

test('smoke-test reads only the launch.json keys it needs, never the whole file', () => {
  const text = read('smoke-test');
  assert.match(text, /node -e/);
  assert.match(text, /never Read\/cat the whole file/);
});

// The text between a `## <title>` / `### <title>` heading and the next heading of any level.
const section = (text, title) => {
  const m = text.replace(/\r\n/g, '\n').match(new RegExp(`^#{2,3} ${title}[^\\n]*\\n([\\s\\S]*?)(?=^#{2,3} |$(?![\\s\\S]))`, 'm'));
  assert.ok(m, `no section ${title}`);
  return m[1];
};

test('smoke-test Contract names the default-branch outcome callers must handle', () => {
  assert.match(section(read('smoke-test'), 'Contract'), /default branch[^\n]*\*\*no status\*\*/);
});

test('smoke-test kills only the PID it recorded at start, never whoever holds the port now', () => {
  const text = read('smoke-test');
  assert.match(section(text, '2\\. Start'), /record the PID/);
  const stop = section(text, '5\\. Stop');
  assert.match(stop, /PID you recorded in step 2/);
  assert.doesNotMatch(stop, /PID now on\s+the port/);
});

test('smoke-test keeps the status set closed: no status variants like `ok (sem painel)`', () => {
  assert.doesNotMatch(read('smoke-test'), /`(ok|pulado|n\/a|corrigido) \(/);
});
