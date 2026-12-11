const fs = require('node:fs');
const path = require('node:path');
const textmate = require('vscode-textmate');
const onig = require('vscode-oniguruma');

async function openTokenizer() {
  await onig.loadWASM(fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')));
  const filename = path.join(__dirname, '../syntaxes/xgo.tmLanguage.json');
  const raw = textmate.parseRawGrammar(fs.readFileSync(filename, 'utf8'), filename);
  const registry = new textmate.Registry({
    onigLib: Promise.resolve(onig),
    loadGrammar: async scope => scope === raw.scopeName ? raw : null,
  });
  const grammar = await registry.loadGrammar('source.xgo');
  if (!grammar) throw new Error('The registry could not load source.xgo');
  return {
    tokenize(text) {
      let state = textmate.INITIAL;
      return text.split(/\r?\n/).flatMap((line, index) => {
        const result = grammar.tokenizeLine(line, state);
        state = result.ruleStack;
        return result.tokens.map(({ startIndex, endIndex, scopes }) => ({
          text: line.slice(startIndex, endIndex), line: index + 1, scopes,
        }));
      });
    },
    dispose: () => registry.dispose(),
  };
}

module.exports = { openTokenizer };
