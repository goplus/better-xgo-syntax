const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { contributes } = require('../package.json');

test('the .xgo extension and the published export use the same XGo grammar', () => {
  const language = contributes.languages.find(entry => entry.extensions?.includes('.xgo'));
  assert.ok(language, 'No language registered for .xgo');
  const entry = contributes.grammars.find(grammar => grammar.language === language.id);
  assert.ok(entry, 'No grammar registered for .xgo');
  const root = path.resolve(__dirname, '..');
  const registered = fs.readFileSync(path.join(root, entry.path));
  const canonical = fs.readFileSync(path.join(root, 'syntaxes/xgo.tmLanguage.json'));
  const exported = fs.readFileSync(path.join(root, 'export/generated.tmLanguage.json'));
  assert.equal(entry.scopeName, 'source.xgo');
  assert.equal(JSON.parse(registered).scopeName, entry.scopeName);
  assert.ok(registered.equals(canonical), 'The VS Code manifest must load the canonical XGo grammar');
  assert.ok(exported.equals(canonical), 'Run npm run build to refresh the export');
});
