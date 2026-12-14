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

test('skillProblems reports a missing SKILL.md, a missing frontmatter and a name mismatch', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-'));
  try {
    fs.mkdirSync(path.join(tmp, 'good'));
    fs.writeFileSync(path.join(tmp, 'good', 'SKILL.md'), '---\nname: good\ndescription: x\n---\n');
    fs.mkdirSync(path.join(tmp, 'swapped'));
    fs.writeFileSync(path.join(tmp, 'swapped', 'SKILL.md'), '---\nname: other\ndescription: x\n---\n');
    fs.mkdirSync(path.join(tmp, 'bare'));
    fs.writeFileSync(path.join(tmp, 'bare', 'SKILL.md'), '# bare\n\nno frontmatter here\n');
    fs.mkdirSync(path.join(tmp, 'empty'));
    fs.writeFileSync(path.join(tmp, 'stray.md'), 'not a skill');
    assert.deepEqual(skillProblems(tmp).sort(),
      ['bare: no frontmatter', 'empty: no SKILL.md', 'swapped: name is "other"']);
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

test('smoke-test stays short: at most ~150 lines', () => {
  const lines = read('smoke-test').replace(/\r\n/g, '\n').trimEnd().split('\n').length;
  assert.ok(lines <= 150, `${lines} lines`);
});

test('smoke-test covers the fallbacks: no origin/HEAD, no origin, port override, missing cwd', () => {
  const text = read('smoke-test').toLowerCase();
  for (const s of ['git remote show origin', 'no `origin`', 'port=', '--port', '`cwd`']) {
    assert.ok(text.includes(s), `missing ${s}`);
  }
});

// The text between a `## <title>` / `### <title>` heading and the next heading of any level.
const section = (text, title) => {
  const m = text.replace(/\r\n/g, '\n').match(new RegExp(`^#{2,3} ${title}[^\\n]*\\n([\\s\\S]*?)(?=^#{2,3} |$(?![\\s\\S]))`, 'm'));
  assert.ok(m, `no section ${title}`);
  return m[1];
};

test('smoke-test reads only the launch.json keys it needs, never the whole file', () => {
  const start = section(read('smoke-test'), '2\\. Start');
  for (const s of ['launch.json', 'node -e', 'never']) assert.ok(start.includes(s), `missing ${s}`);
});

// A server that does not come up is found by the agent, not reported by the human: it is part
// of the automatic check (status stays `ok`), and only an unfixable start goes to the questionnaire.
test('smoke-test handles a failed start inside the automatic check', () => {
  const start = section(read('smoke-test'), '2\\. Start');
  for (const s of ['`ok`', 'questionnaire', 'Pular']) assert.ok(start.includes(s), `missing ${s}`);
});

test('smoke-test Contract names the default-branch outcome callers must handle', () => {
  assert.match(section(read('smoke-test'), 'Contract'), /default branch[^\n]*\*\*no status\*\*/);
});

test('smoke-test kills only the PID it recorded at start, never whoever holds the port now', () => {
  const text = read('smoke-test');
  assert.match(section(text, '2\\. Start'), /record the PID/);
  const stop = section(text, '5\\. Stop');
  for (const s of ['recorded', 'PID']) assert.ok(stop.includes(s), `missing ${s}`);
});

test('smoke-test keeps the status set closed: no status variants like `ok (sem painel)`', () => {
  assert.doesNotMatch(read('smoke-test'), /`(ok|pulado|n\/a|corrigido) \(/);
});

// True when `marker` occurs after the first `before` and before the first `after` that follows it.
export function appearsBetween(text, marker, before, after) {
  const b = text.indexOf(before);
  if (b < 0) return false;
  const m = text.indexOf(marker, b + before.length);
  if (m < 0) return false;
  return text.indexOf(after, b + before.length) > m;
}

const SMOKE_STEP = '### Step 1.5: Smoke Test';

test('appearsBetween rejects a smoke heading that comes after Present Options', () => {
  const ordered = `### Step 1: Verify Tests\n${SMOKE_STEP}\n### Step 2: Detect Environment\n### Step 4: Present Options\n`;
  const late = '### Step 1: Verify Tests\n### Step 2: Detect Environment\n### Step 4: Present Options\n' +
    `${SMOKE_STEP}\n`;
  assert.equal(appearsBetween(ordered, SMOKE_STEP, 'Step 1: Verify Tests', 'Step 2: Detect Environment'), true);
  assert.equal(appearsBetween(late, SMOKE_STEP, 'Step 1: Verify Tests', 'Step 2: Detect Environment'), false);
});

test('finishing calls smoke-test in mode `final` inside Step 1.5', () => {
  const step = section(read('finishing-a-development-branch'), 'Step 1\\.5: Smoke Test');
  for (const s of ['`smoke-test`', 'mode `final`']) assert.ok(step.includes(s), `missing ${s}`);
});

test('finishing puts the Smoke: line under "Como foi verificado" in the PR body', () => {
  const text = read('finishing-a-development-branch').replace(/\r\n/g, '\n');
  assert.ok(appearsBetween(text, 'Smoke: <status>', '## Como foi verificado\n', '```'));
});

test('finishing runs the smoke step after Verify Tests and before Detect Environment', () => {
  assert.ok(appearsBetween(read('finishing-a-development-branch'), SMOKE_STEP,
    '### Step 1: Verify Tests', '### Step 2: Detect Environment'));
});

const readme = () => fs.readFileSync(path.join(SKILLS, '..', 'README.md'), 'utf8');

test('README lists smoke-test', () => {
  assert.ok(readme().includes('`smoke-test`'), 'missing `smoke-test`');
});

// finishing-a-development-branch is vendored but patched: re-vendoring must not drop Step 1.5 silently.
test('README warns that the vendored finishing skill carries a local smoke-test patch', () => {
  const vendored = section(readme(), 'Skills vendorizadas de terceiros');
  for (const s of ['`finishing-a-development-branch` carrega um patch local', 'Step 1.5', 'reaplique']) {
    assert.ok(vendored.includes(s), `missing ${s}`);
  }
});

const SDD = 'subagent-driven-development';

test('SDD names the smoke checkpoint contract: smoke-test, checkpoint, pular_proximos, Smoke:', () => {
  const text = read(SDD);
  for (const s of ['`smoke-test`', '`checkpoint`', 'pular_proximos', '`Smoke:`']) {
    assert.ok(text.includes(s), `missing ${s}`);
  }
});

// The paragraph that opens with `**Continuous execution:**`, up to the next blank line.
const continuous = () => {
  const m = read(SDD).replace(/\r\n/g, '\n').match(/^\*\*Continuous execution:\*\*[^\n]*(?:\n(?!\n)[^\n]*)*/m);
  assert.ok(m, 'no Continuous execution paragraph');
  return m[0];
};

test('SDD Continuous execution names the smoke checkpoint as its one planned pause', () => {
  const p = continuous();
  for (const s of ['`smoke-test`', '`Smoke:`']) assert.ok(p.includes(s), `missing ${s}`);
});

test('SDD Continuous execution still forbids "Should I continue?" prompts', () => {
  assert.ok(continuous().includes('"Should I continue?" prompts'));
});

// The ```dot block of `digraph <name>`.
const dot = (text, name) => {
  const m = text.replace(/\r\n/g, '\n').match(new RegExp(`\`\`\`dot\\ndigraph ${name} \\{[\\s\\S]*?\\n\`\`\``));
  assert.ok(m, `no digraph ${name}`);
  return m[0];
};

test('SDD process graph routes an approved task through the smoke checkpoint', () => {
  const g = dot(read(SDD), 'process');
  for (const s of ['smoke-test', 'checkpoint', 'pular_proximos', 'Smoke:']) assert.ok(g.includes(s), `missing ${s}`);
  // Quality approval no longer jumps straight to "Mark task complete": the checkpoint sits between.
  assert.doesNotMatch(g, /"Code quality reviewer subagent approves\?" -> "Mark task complete in TodoWrite"/);
});

test('SDD Red Flags and Integration cover smoke-test', () => {
  const text = read(SDD);
  const flags = section(text, 'Red Flags');
  for (const s of ['`smoke-test` inside a subagent', 'pular_proximos']) assert.ok(flags.includes(s), `missing ${s}`);
  assert.ok(section(text, 'Integration').includes('**smoke-test**'), 'Integration does not list smoke-test');
});

// smoke-test owns the Achei problema loop and only returns ok/pulado/n/a/corrigido: SDD plugs its
// fix subagent + both reviews into that loop, and the re-run is a re-run (Funcionou → corrigido).
test('SDD Smoke Checkpoint routes Achei problema through a fix subagent, both reviews and a re-run', () => {
  const s = section(read(SDD), 'Smoke Checkpoint');
  for (const t of ['inside `smoke-test`', 'fix subagent', 'both reviews', 'automatic check', 're-run', '`corrigido`']) {
    assert.ok(s.includes(t), `missing ${t}`);
  }
  // A fresh invocation would forget it is a re-run and return `ok` instead of `corrigido`.
  assert.doesNotMatch(s, /invoke `smoke-test` in mode `checkpoint` again/);
});

test('SDD Smoke Checkpoint keeps the final smoke and records skipped checkpoints after pular_proximos', () => {
  const s = section(read(SDD), 'Smoke Checkpoint');
  for (const t of ['The `final` smoke', 'still happens', '`Smoke: pulado — pular_proximos`']) assert.ok(s.includes(t), `missing ${t}`);
  // The status stays in the closed set; the reason goes after the dash, not into the status.
  assert.ok(!s.includes('pulado (pular_proximos)'), 'status variant outside the closed set');
});

test('SDD process graph shows Achei problema inside smoke-test', () => {
  assert.ok(dot(read(SDD), 'process').includes('(inside smoke-test)'));
});

const planFile = (name) => fs.readFileSync(path.join(SKILLS, 'create-plan', name), 'utf8').replace(/\r\n/g, '\n');

// The ```md block of the task format in Parte VII: the one that opens with `### T<N>`.
const taskBlock = () => {
  const m = planFile('template.md').match(/```md\n### T<N>[\s\S]*?\n```/);
  assert.ok(m, 'no task format block');
  return m[0];
};

test('create-plan task format carries a Smoke: line after Pronto quando', () => {
  assert.ok(appearsBetween(taskBlock(), 'Smoke:', 'Pronto quando:', '```'));
});

// The checklist requires Smoke: on user-visible tasks, so the template and SKILL.md must not call it optional.
test('create-plan template and SKILL.md say Smoke: is present only on user-visible tasks, never optional', () => {
  const block = taskBlock();
  const smokeLine = block.split('\n').find((l) => l.startsWith('Smoke:'));
  assert.doesNotMatch(smokeLine, /opcional/i, 'template placeholder calls Smoke: optional');
  const flat = (s) => s.replace(/\s+/g, ' ');
  const tpl = flat(planFile('template.md'));
  const skill = flat(planFile('SKILL.md'));
  for (const [name, text] of [['template.md', tpl], ['SKILL.md', skill]]) {
    assert.doesNotMatch(text, /optional\s+`Smoke:`|`Smoke:` is optional/, `${name} calls Smoke: optional`);
    for (const s of ['user-visible', 'test-only']) assert.ok(text.includes(s), `${name} missing ${s}`);
  }
  assert.match(tpl, /does not count toward the 4–6 lines/);
});

test('create-plan checklist asks for Smoke: on user-visible tasks and not on internal or test-only ones', () => {
  const tasks = section(planFile('review-checklist.md'), 'Tarefas');
  for (const s of ['`Smoke:`', 'user-visible', 'test-only', 'internal', 'does not']) {
    assert.ok(tasks.includes(s), `missing ${s}`);
  }
});

// Bug and Small change tracks call smoke-test right after /code-review, usually before a commit:
// a committed-only diff would be empty there and pass as docs-only.
test('smoke-test Detect sees uncommitted and untracked changes, and an empty list is never `n/a`', () => {
  const detect = section(read('smoke-test'), '1\\. Detect');
  for (const s of ['git merge-base', 'git ls-files --others --exclude-standard']) {
    assert.ok(detect.includes(s), `missing ${s}`);
  }
  assert.doesNotMatch(detect, /\.\.\.HEAD/);
  assert.match(detect, /empty list is never `n\/a`/);
});

test('smoke-test Contract lets a track step call `final` before its PR, not only finishing', () => {
  const contract = section(read('smoke-test'), 'Contract');
  for (const s of ['`finishing-a-development-branch`', 'track step']) assert.ok(contract.includes(s), `missing ${s}`);
});

// No PR leaves without a Smoke: line, whoever opens it and even when the smoke never ran.
test('smoke-test Return makes whoever opens the PR write the Smoke: line, n/a when it never ran', () => {
  const ret = section(read('smoke-test'), '6\\. Return');
  for (const s of ['whoever opens', 'Smoke: n/a — <motivo>']) assert.ok(ret.includes(s), `missing ${s}`);
});

// A track step may already have run the final smoke: finishing must not start a second server
// and ask the same question again for the same code.
test('finishing Step 1.5 reuses a `final` status already returned for the same HEAD', () => {
  const step = section(read('finishing-a-development-branch'), 'Step 1\\.5: Smoke Test');
  for (const s of ['already returned', 'same HEAD', 'reuse']) assert.ok(step.includes(s), `missing ${s}`);
});

test('finishing Option 3 (Keep as-is) reports the Smoke: line for the later PR', () => {
  const text = read('finishing-a-development-branch').replace(/\r\n/g, '\n');
  assert.ok(appearsBetween(text, '`Smoke:`', '#### Option 3: Keep As-Is', '#### Option 4'));
});
