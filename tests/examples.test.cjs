const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { openTokenizer } = require('./tokenizer.cjs');

let tokenizer;
let demoDirectory;
before(async () => {
  const root = execFileSync('xgo', ['env', 'XGOROOT'], { encoding: 'utf8' }).trim();
  demoDirectory = path.join(root, 'demo');
  tokenizer = await openTokenizer();
});
after(() => tokenizer?.dispose());

function* exampleFiles(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* exampleFiles(file);
    else if (entry.isFile() && entry.name.endsWith('.xgo')) yield file;
  }
}

test('tokenizes the installed XGo demos without illegal scopes', t => {
  const files = [...exampleFiles(demoDirectory)];
  assert.ok(files.length > 0, `No .xgo demos found under ${demoDirectory}`);
  const failures = [];
  for (const file of files) {
    for (const token of tokenizer.tokenize(fs.readFileSync(file, 'utf8'))) {
      const illegal = token.scopes.find(scope => scope.startsWith('invalid.'));
      if (illegal) failures.push(`${path.relative(demoDirectory, file)}:${token.line} ${JSON.stringify(token.text)} (${illegal})`);
    }
  }
  t.diagnostic(`Checked ${files.length} .xgo demos`);
  assert.deepEqual(failures, []);
});

test('highlights query filters, overload names and operators in the XGo reference demos', () => {
  const cases = [
    ['dql-json/jq.xgo', 'for animal in doc.animals.*@(', '@', 'keyword.operator.query.xgo'],
    ['fullspec/overloadfunc1/add.xgo', 'func add =', 'add', 'entity.name.function.xgo'],
    ['fullspec/overloadmethod/method.xgo', 'func (foo).mul =', 'mul', 'entity.name.function.xgo'],
    ['fullspec/overloadop2/overloadop.xgo', 'func (foo).* =', '*', 'entity.name.function.xgo'],
    ['fullspec/overloadop1/overloadop.xgo', 'a -> b', '->', 'keyword.operator.overload.xgo'],
    ['fullspec/overloadop1/overloadop.xgo', 'a <> b', '<>', 'keyword.operator.overload.xgo'],
  ];
  for (const [file, lineStart, text, scope] of cases) {
    const source = fs.readFileSync(path.join(demoDirectory, file), 'utf8');
    const lines = source.split(/\r?\n/);
    const index = lines.findIndex(line => line.trimStart().startsWith(lineStart));
    assert.notEqual(index, -1, `${file}: reference line missing: ${lineStart}`);
    const tokens = tokenizer.tokenize(source);
    assert.ok(tokens.some(t => t.line === index + 1 && t.text === text && t.scopes.includes(scope)),
      `${file}:${index + 1}: expected ${JSON.stringify(text)} with ${scope}`);
  }
});
