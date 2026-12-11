const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { openTokenizer } = require('./tokenizer.cjs');

let tokenizer;
before(async () => { tokenizer = await openTokenizer(); });
after(() => tokenizer?.dispose());

function tokenize(text) {
  return tokenizer.tokenize(text);
}

function expectToken(tokens, text, ...scopes) {
  assert.ok(tokens.some(t => t.text === text && scopes.every(s => t.scopes.includes(s))),
    `Expected ${JSON.stringify(text)} with ${scopes.join(', ')}`);
}

test('registers a standalone XGo grammar for .xgo', () => {
  const { name, scopeName, fileTypes } = require('../syntaxes/xgo.tmLanguage.json');
  assert.equal(name, 'XGo');
  assert.equal(scopeName, 'source.xgo');
  assert.deepEqual(fileTypes, ['xgo']);
});

test('highlights a complete greeting, including Go declarations and the XGo callback', () => {
  const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/greeting.xgo'), 'utf8');
  const tokens = tokenize(fixture);
  expectToken(tokens, 'func', 'keyword.function.xgo');
  expectToken(tokens, 'hello', 'entity.name.function.xgo');
  expectToken(tokens, 'echo', 'support.function.builtin.xgo');
  expectToken(tokens, '=>', 'keyword.operator.arrow.xgo');
  expectToken(tokens, 'name', 'meta.interpolation.xgo', 'variable.other.xgo');
});

test('recognizes echo calls without matching selectors, assignments or longer names', () => {
  for (const line of ['echo item', 'echo("ready")', '  echo -1', 'echo <-ch', 'echo .5']) {
    expectToken(tokenize(line), 'echo', 'support.function.builtin.xgo');
  }
  for (const line of [
    'device.echo("ready")', 'echoed("ready")', 'echo := 1', 'target := echo',
    'echo += 1', 'echo--', 'ok := echo != 0', 'ok := echo && enabled',
  ]) {
    assert.ok(!tokenize(line).some(t => t.scopes.includes('support.function.builtin.xgo')), line);
  }
});

test('tokenizes interpolated expressions, then resumes the surrounding string', () => {
  const tokens = tokenize('echo "Hi ${name}, ${len(names) + 1}!"');
  expectToken(tokens, 'Hi ', 'string.quoted.double.xgo');
  expectToken(tokens, '${', 'punctuation.section.interpolation.begin.xgo');
  expectToken(tokens, 'name', 'meta.interpolation.xgo', 'variable.other.xgo');
  expectToken(tokens, 'len', 'meta.interpolation.xgo', 'support.function.builtin.xgo');
  expectToken(tokens, '+', 'meta.interpolation.xgo', 'keyword.operator.arithmetic.xgo');
  expectToken(tokens, '1', 'meta.interpolation.xgo', 'constant.numeric.decimal.xgo');
  expectToken(tokens, '}', 'punctuation.section.interpolation.end.xgo');
  expectToken(tokens, '!', 'string.quoted.double.xgo');
});

test('consumes each $$ pair before looking for an interpolation', () => {
  const tokens = tokenize('echo "$${literal} $$${actual}"');
  assert.equal(tokens.filter(t => t.text === '$$' && t.scopes.includes('constant.character.escape.xgo')).length, 2);
  assert.equal(tokens.filter(t => t.scopes.includes('punctuation.section.interpolation.begin.xgo')).length, 1);
  expectToken(tokens, 'actual', 'meta.interpolation.xgo', 'variable.other.xgo');
});

test('distinguishes plain raw strings from tagged and foreign literals', () => {
  const raw = tokenize('echo `first line\n${name}`');
  expectToken(raw, 'name', 'meta.interpolation.xgo', 'variable.other.xgo');
  for (const literal of ['c"${name}"', 'C"${name}"', 'py"${name}"', 'tpl`line\n${name}`']) {
    assert.ok(!tokenize(literal).some(t => t.scopes.includes('meta.interpolation.xgo')), literal);
  }
});

test('keeps comments and ordinary quoted text out of the XGo expression rules', () => {
  const tokens = tokenize('# echo "${n}" =>\n// echo "text" =>\n/* echo\n=> */\n"echo =>"');
  assert.ok(tokens.some(t => t.scopes.includes('comment.line.number-sign.xgo')));
  assert.ok(tokens.some(t => t.scopes.includes('comment.line.double-slash.xgo')));
  assert.ok(tokens.some(t => t.scopes.includes('comment.block.xgo')));
  assert.ok(!tokens.some(t => t.scopes.some(s =>
    ['support.function.builtin.xgo', 'keyword.operator.arrow.xgo', 'meta.interpolation.xgo'].includes(s))));
});

test('keeps the lambda arrow distinct from assignment and comparison operators', () => {
  const tokens = tokenize('onStart => {\n  ok = value >= 2\n  same := value == 3\n}');
  expectToken(tokens, '=>', 'keyword.operator.arrow.xgo');
  expectToken(tokens, '=', 'keyword.operator.assignment.xgo');
  expectToken(tokens, ':=', 'keyword.operator.assignment.xgo');
  expectToken(tokens, '>=', 'keyword.operator.comparison.xgo');
  expectToken(tokens, '==', 'keyword.operator.comparison.xgo');
  assert.ok(!tokens.some(t => t.text === 'onStart' && t.scopes.includes('variable.other.assignment.xgo')));
});

test('recognizes command names and argument labels only in call contexts', () => {
  const command = tokenize('play "1.mp3", loop = true');
  expectToken(command, 'play', 'support.function.command.xgo');
  expectToken(command, 'loop', 'variable.parameter.keyword.xgo');
  expectToken(tokenize('fmt.Println "Hello"'), 'Println', 'support.function.command.xgo');
  expectToken(tokenize('play("1.mp3", loop = true)'), 'loop', 'variable.parameter.keyword.xgo');
  expectToken(tokenize('run 1,\n  timeout = 60'), 'timeout', 'variable.parameter.keyword.xgo');
  expectToken(tokenize('loop = true'), 'loop', 'variable.other.assignment.xgo');
  const unrelated = tokenize('type Options struct {\n  Timeout int\n}\nfunc f(\n  arg int,\n) {}\nx := left + right');
  assert.ok(!unrelated.some(t => t.scopes.includes('support.function.command.xgo')));
});

test('highlights receiver method calls', () => {
  const tokens = tokenize('name.Len()');
  expectToken(tokens, 'Len', 'support.function.xgo');
  expectToken(tokens, '.', 'punctuation.other.period.xgo');
});

test('recognizes block-taking commands and keeps the body in statement context', () => {
  const tokens = tokenize('forEver {\n  step 120\n  total = 1\n}\nafter = 2');
  expectToken(tokens, 'forEver', 'support.function.command.xgo');
  expectToken(tokens, 'step', 'support.function.command.xgo');
  for (const name of ['total', 'after']) expectToken(tokens, name, 'variable.other.assignment.xgo');
  expectToken(tokenize('onStart => { say "Hi" }'), '=>', 'keyword.operator.arrow.xgo');
});

test('marks in only in iteration headers, including comprehensions and key/value loops', () => {
  for (const line of ['for v in values {', 'for i, v in xs if v > 0 {', 'out := [x for x in xs if x > 3]']) {
    expectToken(tokenize(line), 'in', 'keyword.control.xgo');
  }
  for (const line of ['in := 1', 'obj.in()', 'if in {', 'for in < 3 {']) {
    assert.ok(!tokenize(line).some(t => t.text === 'in' && t.scopes.includes('keyword.control.xgo')), line);
  }
});

test('distinguishes numeric units, rationals, imaginary numbers and malformed literals', () => {
  for (const [literal, unit] of [
    ['1s', 's'], ['250ms', 'ms'], ['1.5s', 's'], ['.5秒', '秒'], ['2_000µs', 'µs'],
    ['2e-3ms', 'ms'], ['0xffms', 'ms'], ['0x1fp+2ms', 'ms'], ['0b10ms', 'ms'],
  ]) {
    const tokens = tokenize('duration := ' + literal);
    expectToken(tokens, unit, 'keyword.other.unit.xgo');
    assert.ok(!tokens.some(t => t.scopes.some(s => s.startsWith('invalid.'))), literal);
  }
  const rational = tokenize('q := 2/3r');
  expectToken(rational, '/', 'keyword.operator.arithmetic.xgo');
  expectToken(rational, 'r', 'keyword.other.unit.rational.xgo');
  expectToken(tokenize('z := 2i'), 'i', 'keyword.other.unit.imaginary.xgo');
  for (const literal of ['0xff', '1e3', '0x1.fp3']) {
    assert.ok(!tokenize(literal).some(t => t.scopes.includes('keyword.other.unit.xgo')), literal);
  }
  for (const literal of ['0x', '0b102', '1e+', '0x1ep', '0x1fp+']) {
    assert.ok(tokenize(literal).some(t => t.scopes.some(s => s.startsWith('invalid.'))), literal);
  }
});

test('marks postfix error handling separately from logical operators and optional parameters', () => {
  for (const op of ['?', '!', '?:']) {
    expectToken(tokenize('n := strconv.Atoi(s)' + op + (op === '?:' ? '0' : '')), op, 'keyword.operator.error-wrap.xgo');
  }
  expectToken(tokenize('if !ready {'), '!', 'keyword.operator.logical.xgo');
  expectToken(tokenize('if x != y {'), '!=', 'keyword.operator.comparison.xgo');
  expectToken(tokenize('func run(task int, cfg Config?) {}'), '?', 'keyword.operator.optional-parameter.xgo');
});

test('recognizes DQL filters, attributes and recursive selectors in ordinary XGo source', () => {
  const tokens = tokenize('name := doc.users@($age?:100 < 18).$name!');
  expectToken(tokens, '@', 'keyword.operator.query.xgo');
  for (const name of ['$age', '$name']) expectToken(tokens, name, 'variable.other.dollar.xgo');
  expectToken(tokens, '?:', 'keyword.operator.error-wrap.xgo');
  expectToken(tokens, '!', 'keyword.operator.error-wrap.xgo');
  expectToken(tokenize('files := doc.**.file'), '**', 'keyword.operator.query.xgo');
});

test('recognizes generic declarations, constraints and modern Go built-ins', () => {
  const typed = tokenize('func Map[T any](v T) T { return v }\nfunc Equal[K comparable](a, b K) bool { return a == b }');
  for (const name of ['Map', 'Equal']) expectToken(typed, name, 'entity.name.function.xgo');
  expectToken(typed, 'any', 'entity.name.type.any.xgo');
  expectToken(typed, 'comparable', 'entity.name.type.comparable.xgo');
  const constraint = tokenize('type Number interface { ~int | ~int64 }');
  expectToken(constraint, '~', 'keyword.operator.type-constraint.xgo');
  expectToken(constraint, '|', 'keyword.operator.type-union.xgo');
  expectToken(tokenize('mask := a | b'), '|', 'keyword.operator.arithmetic.bitwise.xgo');
  const calls = tokenize('clear(m); v := max(1, min(2, 3))');
  for (const name of ['clear', 'max', 'min']) expectToken(calls, name, 'support.function.builtin.xgo');
  assert.ok(!tokenize('math.max(1, 2)').some(t => t.scopes.includes('support.function.builtin.xgo')));
});

test('accepts whitespace around empty list literals and channel types', () => {
  for (const line of ['if ready { values = [] }', 'var reader <- chan int', 'var writer chan <- int']) {
    assert.ok(!tokenize(line).some(t => t.scopes.some(s => s.startsWith('invalid.'))), line);
  }
});

test('keeps positional arguments separate from following labels and grouped declarations', () => {
  for (const source of ['run task, timeout = 30', 'run(task, timeout = 30)']) {
    const tokens = tokenize(source);
    expectToken(tokens, 'timeout', 'variable.parameter.keyword.xgo');
    assert.ok(!tokens.some(t => t.text === 'task' && t.scopes.includes('variable.other.assignment.xgo')));
  }
  const group = tokenize('const (\n  Limit = 3\n)');
  assert.ok(!group.some(t => t.scopes.includes('variable.parameter.keyword.xgo')));
});

test('highlights multiple assignment targets without consuming command arguments', () => {
  const assignment = tokenize('a, b = f()');
  for (const name of ['a', 'b']) expectToken(assignment, name, 'variable.other.assignment.xgo');
  const command = tokenize('run task, timeout = 30');
  expectToken(command, 'timeout', 'variable.parameter.keyword.xgo');
  assert.ok(!command.some(t => t.text === 'task' && t.scopes.includes('variable.other.assignment.xgo')));
});

test('recognizes generic type declarations and instantiated calls alongside ordinary indexing', () => {
  const tokens = tokenize('type Set[T ~int | ~int64] map[T]bool\nv := pkg.Map[[]int](items)');
  expectToken(tokens, 'Set', 'entity.name.type.xgo');
  expectToken(tokens, '|', 'keyword.operator.type-union.xgo');
  expectToken(tokens, 'Map', 'support.function.xgo');
  const array = tokenize('type Flags [a | b]byte\nx := values[i]');
  expectToken(array, '|', 'keyword.operator.arithmetic.bitwise.xgo');
  assert.ok(!array.some(t => t.text === 'values' && t.scopes.includes('support.function.xgo')));
});

test('distinguishes query filters after wildcards from function decorators', () => {
  for (const source of ['doc.**.*@($class == "red")', 'doc.*@users@"users"']) {
    const operators = tokenize(source).filter(t => t.text === '@' && t.scopes.includes('keyword.operator.query.xgo'));
    assert.equal(operators.length, source.match(/@/g).length, source);
  }
  for (const decorator of ['@retry', '@retry(3)']) {
    const tokens = tokenize(decorator + '\nfunc run() {}');
    expectToken(tokens, '@', 'punctuation.definition.annotation.xgo');
    expectToken(tokens, 'retry', 'entity.name.function.decorator.xgo');
    expectToken(tokens, 'run', 'entity.name.function.xgo');
  }
});

test('identifies function, method and operator names in overload lists', () => {
  for (const [declaration, name] of [['add', 'add'], ['(foo).mul', 'mul'], ['(foo).*', '*']]) {
    const tokens = tokenize('func ' + declaration + ' = (\n  impl\n)');
    expectToken(tokens, name, 'entity.name.function.xgo');
    expectToken(tokens, '=', 'keyword.operator.assignment.xgo');
  }
  expectToken(tokenize('add = (value)'), 'add', 'variable.other.assignment.xgo');
});

test('keeps overload operators whole in declarations and expressions', () => {
  for (const operator of ['->', '<>']) {
    for (const line of ['func (a foo) ' + operator + ' (b foo) {}', 'a ' + operator + ' b']) {
      expectToken(tokenize(line), operator, 'keyword.operator.overload.xgo');
    }
  }
});

test('recognizes decimal floats with a leading zero and invalid octal integers', () => {
  const tokens = tokenize('x := 08.5');
  expectToken(tokens, '08', 'constant.numeric.decimal.xgo');
  expectToken(tokens, '.', 'constant.numeric.decimal.point.xgo');
  expectToken(tokens, '5', 'constant.numeric.decimal.xgo');
  expectToken(tokenize('x := 080'), '080', 'invalid.illegal.numeric.xgo');
  expectToken(tokenize('value.5'), '5', 'variable.other.property.tuple.xgo');
});

test('distinguishes keyword groups from parenthesized calls', () => {
  expectToken(tokenize('if(true) {}'), 'if', 'keyword.control.xgo');
  const declaration = tokenize('const(A = 1)');
  expectToken(declaration, 'const', 'keyword.const.xgo');
  expectToken(declaration, 'A', 'variable.other.assignment.xgo');
  expectToken(tokenize('(f)(x = 3)'), 'x', 'variable.parameter.keyword.xgo');
  const mapCall = tokenize('m := map(xs, f = transform)');
  expectToken(mapCall, 'map', 'support.function.xgo');
  expectToken(mapCall, 'f', 'variable.parameter.keyword.xgo');
  expectToken(tokenize('var m map[string]int'), 'map', 'keyword.map.xgo');
  const imports = tokenize('import("fmt")');
  expectToken(imports, 'fmt', 'entity.name.import.xgo');
  expectToken(imports, '(', 'punctuation.definition.imports.begin.bracket.round.xgo');
  const group = tokenize('type(A = int)');
  expectToken(group, 'type', 'keyword.type.xgo');
  expectToken(group, '(', 'punctuation.definition.begin.bracket.round.xgo');
});

test('keeps labels, conditional initializers and domain text in their own contexts', () => {
  const labeled = tokenize('label: echo "a"');
  expectToken(labeled, 'echo', 'support.function.builtin.xgo');
  expectToken(labeled, ':', 'punctuation.other.colon.xgo');

  const conditional = tokenize('if a, b = f(); a < b {}');
  for (const name of ['a', 'b']) expectToken(conditional, name, 'variable.other.assignment.xgo');
  expectToken(conditional, 'if', 'keyword.control.xgo');

  const qualified = tokenize('pkg.tpl`text`');
  assert.ok(!qualified.some(t => t.text === 'tpl' && t.scopes.includes('entity.name.tag.xgo')));
  expectToken(tokenize('tpl`text`'), 'tpl', 'entity.name.tag.xgo');
});

test('allows block comments before command arguments and loop variables', () => {
  for (const separator of [' /* flags */\n  ', ' /* flags */ ']) {
    const tokens = tokenize('run 1,' + separator + 'timeout = 2\nafter = 3');
    expectToken(tokens, ' flags ', 'comment.block.xgo');
    expectToken(tokens, 'timeout', 'variable.parameter.keyword.xgo');
    expectToken(tokens, 'after', 'variable.other.assignment.xgo');
  }
  for (const header of ['/* values */ n', 'n /* values */', 'k, /* values */ n']) {
    const loop = tokenize('for ' + header + ' in xs {}');
    expectToken(loop, ' values ', 'comment.block.xgo');
    expectToken(loop, 'n', 'variable.other.iteration.xgo');
    expectToken(loop, 'in', 'keyword.control.xgo');
  }
});

test('distinguishes array length arithmetic from generic type constraints', () => {
  for (const length of ['N * M | K', 'N * max(a, b) | K']) {
    expectToken(tokenize('type Mask [' + length + ']byte'), '|', 'keyword.operator.arithmetic.bitwise.xgo');
  }
  for (const constraint of ['~int | ~int64', '*A | B,']) {
    expectToken(tokenize('type Set[T ' + constraint + '] struct{}'), '|', 'keyword.operator.type-union.xgo');
  }
});

function parameters(source) {
  return tokenize(source)
    .filter(token => token.scopes.includes('variable.parameter.xgo'))
    .map(token => token.text);
}

test('scopes generic, grouped, optional and variadic function parameters and named results', () => {
  const source = 'func F[T any](a, b T, cfg Config?, rest ...T) (n int, err error) {}';
  assert.deepEqual(parameters(source), ['T', 'a', 'b', 'cfg', 'rest', 'n', 'err']);
  assert.deepEqual(parameters('type Pair[A, B any] struct { Left A; Right B }'), ['A', 'B']);
  assert.deepEqual(parameters('type Mask [a | b]byte'), []);
  assert.deepEqual(parameters('func F(x /* type */ int, cb func(/* in */ y U), data [dims[i]]byte) {}'),
    ['x', 'cb', 'y', 'data']);
});

test('scopes named method receivers and nested function signatures', () => {
  const source = 'func (r *Box[T]) F(\n  cb func(x int) (n int),\n  输入 []T,\n) {}';
  assert.deepEqual(parameters(source), ['r', 'cb', 'x', 'n', '输入']);
  assert.deepEqual(parameters('func (*Box[T]) F(value T) {}'), ['value']);
  assert.deepEqual(parameters('func F(cb func()) (result T) {}'), ['cb', 'result']);
});

test('recognizes declarations in interface methods and overloaded operator signatures', () => {
  assert.deepEqual(parameters('type I interface { Read(buf []byte) (n int, err error) }'),
    ['buf', 'n', 'err']);
  assert.deepEqual(parameters('func (a foo) -> (b foo) (ret foo) {}'), ['a', 'b', 'ret']);
  assert.deepEqual(parameters('func -(a foo) (ret foo) {}'), ['a', 'ret']);
});

test('keeps named results in the signature across same-line block comments', () => {
  for (const source of [
    'func F(x int) /* note */ (n int) { return x }',
    'type I interface { F(x int)/* ) */ /* note */(n int) }',
  ]) {
    const tokens = tokenize(source);
    assert.deepEqual(tokens.filter(t => t.scopes.includes('variable.parameter.xgo')).map(t => t.text),
      ['x', 'n'], source);
    expectToken(tokens, ' note ', 'comment.block.xgo');
  }
  const separate = 'type F func(x int) /* line\n break */ (value * scale)';
  assert.deepEqual(parameters(separate), ['x']);
});

test('recognizes qualified static method declarations and preserves method calls', () => {
  const source = 'func T.foo(a, b int) string {}\nT.foo(a, b * scale)';
  assert.deepEqual(parameters(source), ['a', 'b']);
  const names = tokenize(source).filter(t => t.text === 'foo');
  assert.deepEqual(names.map(t => t.scopes.at(-1)), ['entity.name.function.xgo', 'support.function.xgo']);
});

test('keeps unnamed types, selectors, type arguments and call operands outside parameter scopes', () => {
  assert.deepEqual(parameters('func f(T, chan<- U, func(x int) error) {}'), ['x']);
  for (const source of [
    'func f(T, pkg.Type, Box [T], chan T, <-chan U, map[string]T, func(U)) {}',
    'type I interface { pkg.Embedded[T]; ~func(T) }',
    'f(a, b * c); f[T](a, b * c)',
    'convert := func(int) (int)(a * b)',
  ]) {
    assert.deepEqual(parameters(source), [], source);
  }
});

test('keeps result types and subsequent statements out of method declarations', () => {
  for (const result of ['Box[T]', '*[N]int', 'func(value T)', 'chan (T)']) {
    const tokens = tokenize('type F func() ' + result + '\necho "done"');
    assert.ok(!tokens.some(t => t.scopes.includes('entity.name.function.xgo')), result);
    assert.ok(tokens.some(t => t.text === 'echo' && t.scopes.includes('support.function.builtin.xgo')), result);
  }
});

function expectFields(source, names) {
  const fields = tokenize(source).filter(token => token.scopes.includes('variable.other.property.xgo'));
  assert.deepEqual(fields.map(token => token.text), names, source);
}

test('marks field names in inline, grouped and nested struct declarations', () => {
  expectFields('type Point struct { X, Y int; Meta struct { 色 string }; Tail *pkg.Item }',
    ['X', 'Y', 'Meta', '色', 'Tail']);
  expectFields('type S struct {\n  X, // coordinates\n  Y float64 `json:"value"`\n  /* label */ Name /* type */ string\n}',
    ['X', 'Y', 'Name']);
});

test('distinguishes named fields from embedded and instantiated types', () => {
  expectFields('type S struct { T; *pkg.Item; pkg.Other; Box [T]; Name pkg.T; Args []Box[T]; Data [size[N]+1]byte }',
    ['Name', 'Args', 'Data']);
  expectFields('type S struct { pkg.Pair[A, B] `json:"pair"`; Tagged int "tag" }', ['Tagged']);
});

test('keeps function parameters, channel elements and array lengths out of the field list', () => {
  expectFields('type S struct {\n  Fn func(\n    arg int,\n  ) (answer string)\n  In <-chan chan Message\n  Buffer [max(width, height)]byte\n}\nvar value = S{Buffer: buf}',
    ['Fn', 'In', 'Buffer']);
  expectFields('type S struct { A int /* line\n */ B chan\n chan int; C [len("]")]byte }', ['A', 'B', 'C']);
});

test('identifies named types in assertions and resumes the surrounding expression', () => {
  const tokens = tokenize('e := parser.parseExpr("10 + 3.2")!.(*ast.BinaryExpr)\n' +
    'x := e.(节点).Value\ny := e.(\n /* token */ *pkg.\n Token)\nz := e.([width]Element)');
  const names = scope => tokens.filter(token => token.scopes.includes(scope)).map(token => token.text);
  assert.deepEqual(names('entity.name.type.xgo'), ['BinaryExpr', '节点', 'Token', 'Element']);
  assert.deepEqual(names('entity.name.package.xgo'), ['ast', 'pkg']);
  assert.deepEqual(names('keyword.operator.error-wrap.xgo'), ['!']);
});

test('preserves built-in and type-switch scopes inside assertions', () => {
  const tokens = tokenize('n := x.(float64)\nswitch v := x.(type) {}');
  assert.ok(tokens.some(t => t.text === 'float64' && t.scopes.includes('storage.type.numeric.xgo')));
  assert.ok(tokens.some(t => t.text === 'type' && t.scopes.includes('keyword.type.xgo')));
});

test('separates bare identifiers from whitespace without guessing which names are commands', () => {
  const tokens = tokenize('led := machine.LED\n' +
    '  return items[起点 : last] + 偏移\n' +
    '  led.configure {Mode: machine.PinOutput}');
  const names = tokens.filter(t => t.scopes.includes('meta.identifier.xgo')).map(t => t.text);
  assert.deepEqual(names, ['machine', 'LED', 'items', '起点', 'last', '偏移', 'Mode', 'machine', 'PinOutput']);
  expectToken(tokens, 'configure', 'support.function.command.xgo');
});

test('keeps variable names whole before array and tuple types and in static member declarations', () => {
  for (const [source, names] of [
    ['var board [HEIGHT][WIDTH]Color', ['board']],
    ['var pairs [](string, int)', ['pairs']],
    ['var Rect.count, other int', ['count', 'other']],
    ['var (\n  board [WIDTH]Color\n  item Thing\n)', ['board', 'item']],
  ]) {
    const tokens = tokenize(source);
    assert.deepEqual(tokens.filter(t => t.scopes.includes('variable.other.declaration.xgo')).map(t => t.text), names);
    if (source.includes('Rect.')) expectToken(tokens, 'Rect', 'entity.name.type.xgo');
  }
  const grouped = tokenize('var (\n  total = value + offset\n)');
  for (const name of ['value', 'offset']) expectToken(grouped, name, 'meta.identifier.xgo');
});

test('tokenizes continued initializers inside a variable group', () => {
  const tokens = tokenize([
    'var (',
    '  timeout =',
    '',
    '    250ms',
    '  Err = // reason',
    '    errors.New("failed")',
    '  total = base +',
    '    /* extra */ offset',
    '  first, second T = left,',
    '    right',
    '  Retries int = 2; attempts []Count = counts',
    '  next string',
    ')',
    'after = next',
  ].join('\n'));
  expectToken(tokens, '250', 'constant.numeric.decimal.xgo');
  expectToken(tokens, 'ms', 'keyword.other.unit.xgo');
  expectToken(tokens, 'errors', 'meta.identifier.xgo');
  expectToken(tokens, 'New', 'support.function.xgo');
  expectToken(tokens, 'offset', 'meta.identifier.xgo');
  expectToken(tokens, 'right', 'meta.identifier.xgo');
  expectToken(tokens, 'T', 'meta.identifier.xgo');
  expectToken(tokens, 'int', 'storage.type.numeric.xgo');
  expectToken(tokens, 'Count', 'meta.identifier.xgo');
  expectToken(tokens, 'next', 'variable.other.declaration.xgo');
  expectToken(tokens, ')', 'punctuation.definition.variables.end.bracket.round.xgo');
  expectToken(tokens, 'after', 'variable.other.assignment.xgo');
});
