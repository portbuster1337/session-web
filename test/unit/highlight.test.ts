// Code highlighting: the right kinds of pieces per language, the pieces always add up to exactly
// the code (it is only ever shown as text), unknown languages get no colors, and hostile code is
// fast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_HIGHLIGHT, highlight, languageName, type TokenKind } from '../../src/core/highlight';

/** the colored pieces, as "kind:text" */
function colored(code: string, tag: string): Array<string> {
  const tokens = highlight(code, tag);
  assert.ok(tokens, `${tag} has colors`);
  assert.equal(tokens.map(t => t.v).join(''), code, `${tag}: the pieces are the code`);
  return tokens.filter(t => t.k).map(t => `${t.k}:${t.v}`);
}
function has(code: string, tag: string, expected: Array<`${TokenKind}:${string}`>) {
  const got = colored(code, tag);
  for (const e of expected) assert.ok(got.includes(e), `${tag}: ${e} in ${JSON.stringify(got)}`);
  return got;
}

const TAGS = ['js', 'ts', 'py', 'json', 'sh', 'ps1', 'c', 'cpp', 'objc', 'cs', 'java', 'kt', 'go', 'rs', 'swift', 'dart', 'php', 'rb', 'lua', 'sql', 'proto', 'yaml', 'toml', 'docker', 'make', 'css', 'html', 'diff'];

test('languages by their names and the usual short tags', () => {
  const names: Record<string, string> = {
    py: 'Python',
    python: 'Python',
    py3: 'Python',
    js: 'JavaScript',
    JS: 'JavaScript',
    jsx: 'JSX',
    ts: 'TypeScript',
    tsx: 'TSX',
    sh: 'Shell',
    bash: 'Bash',
    zsh: 'Zsh',
    'c++': 'C++',
    cpp: 'C++',
    'c#': 'C#',
    cs: 'C#',
    'objective-c': 'Objective-C',
    rs: 'Rust',
    golang: 'Go',
    yml: 'YAML',
    html: 'HTML',
    xml: 'XML',
    svg: 'SVG',
    json: 'JSON',
    diff: 'Diff',
    sql: 'SQL',
    postgres: 'PostgreSQL',
    Dockerfile: 'Dockerfile',
    md: 'Markdown',
    text: 'Text',
    hs: 'Haskell',
  };
  for (const [tag, name] of Object.entries(names)) assert.equal(languageName(tag), name, tag);
  for (const tag of ['nosuchlanguage', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', '']) {
    assert.equal(languageName(tag), null, tag);
    assert.equal(highlight('x = 1', tag), null, tag);
  }
  // named, but shown without colors
  assert.equal(highlight('# Title', 'md'), null);
  assert.equal(highlight('x', undefined), null);
});

test('the pieces of each language', () => {
  has('def greet(name: str) -> None:\n    """Doc."""\n    print(f"hi {name}")  # say hi\n    return True', 'py', [
    'keyword:def',
    'function:greet',
    'builtin:str',
    'literal:None',
    'string:"""Doc."""',
    'builtin:print',
    'string:f"hi {name}"',
    'comment:# say hi',
    'keyword:return',
    'literal:True',
  ]);
  has('@app.route("/")\nclass Foo(Base):\n    x = 0x1F + 1_000', 'py', ['meta:@app.route', 'keyword:class', 'type:Foo', 'number:0x1F', 'number:1_000']);
  has('const re = /ab+c/gi; let n = a / b / 2; // done\nclass A extends B { async run() { await fetch(`/x/${n}`) } }', 'js', [
    'keyword:const',
    'string:/ab+c/gi',
    'keyword:let',
    'number:2',
    'comment:// done',
    'keyword:class',
    'type:A',
    'keyword:extends',
    'function:run',
    'keyword:await',
    'builtin:fetch',
    'string:`/x/${n}`',
  ]);
  const division = colored('let n = a / b / 2;', 'js');
  assert.ok(!division.some(t => t.startsWith('string:')), 'a division is not a regular expression');
  has('interface User { id: number; name?: string }\ntype Id = User["id"];\n/* block\ncomment */', 'ts', ['keyword:interface', 'type:User', 'type:number', 'type:string', 'keyword:type', 'string:"id"', 'comment:/* block\ncomment */']);
  has('#!/bin/sh\nif [ -f "$HOME/.rc" ]; then echo ${USER} --verbose -n 3; fi # ok\nexport X=$(date)', 'sh', [
    'comment:#!/bin/sh',
    'keyword:if',
    'attribute:-f',
    'string:"$HOME/.rc"',
    'keyword:then',
    'builtin:echo',
    'variable:${USER}',
    'attribute:--verbose',
    'number:3',
    'keyword:fi',
    'comment:# ok',
    'variable:$(date)',
  ]);
  const notComment = colored('echo a#b', 'sh');
  assert.ok(!notComment.some(t => t.startsWith('comment:')), '# inside a word is not a comment');
  has('{"name": "x", "n": -1.5e3, "ok": [true, null]}', 'json', ['property:"name"', 'string:"x"', 'property:"n"', 'number:-1.5e3', 'literal:true', 'literal:null']);
  has('<!DOCTYPE html>\n<a href="/x" data-id=3 hidden>t &amp; u</a><!-- c -->\n<script>let x = 1;</script><style>.a { color: red }</style>', 'html', [
    'meta:<!DOCTYPE html>',
    'tag:a',
    'attribute:href',
    'string:"/x"',
    'attribute:data-id',
    'attribute:hidden',
    'literal:&amp;',
    'comment:<!-- c -->',
    'tag:script',
    'keyword:let',
    'tag:style',
    'type:.a',
    'property:color',
  ]);
  has('@media (max-width: 600px) { .a:hover, #b { color: #fff; margin: -2px 0 !important; background: url(http://x/y.png) } }', 'css', [
    'keyword:@media',
    'number:600px',
    'type:.a',
    'property:color',
    'number:#fff',
    'number:-2px',
    'keyword:!important',
    'string:url(http://x/y.png)',
  ]);
  has('#include <stdio.h>\nint main(void) { printf("%d\\n", sizeof(int)); return 0; }', 'c', ['meta:#include <stdio.h>', 'keyword:int', 'function:main', 'function:printf', 'string:"%d\\n"', 'keyword:sizeof', 'keyword:return', 'number:0']);
  has('std::vector<int> v{1, 2}; auto s = R"(raw "x")"; template <typename T> class A {};', 'c++', ['builtin:std', 'keyword:int', 'keyword:auto', 'string:R"(raw "x")"', 'keyword:template', 'keyword:typename', 'keyword:class']);
  has('[Serializable]\npublic class A { string s = $"x{y}"; var v = @"C:\\x"; }', 'c#', ['meta:[Serializable', 'keyword:public', 'keyword:class', 'type:string', 'string:$"x{y}"', 'string:@"C:\\x"']);
  has('@Override\npublic String toString() { return "x"; }', 'java', ['meta:@Override', 'keyword:public', 'type:String', 'function:toString', 'string:"x"']);
  has('package main\nfunc main() { fmt.Println(`raw`, len(x), nil) }', 'go', ['keyword:package', 'keyword:func', 'function:main', 'function:Println', 'string:`raw`', 'builtin:len', 'literal:nil']);
  has('#[derive(Debug)]\nfn main<\'a>(x: &\'a str) -> Option<u8> { println!("{}", x); let c = \'c\'; None }', 'rust', [
    'meta:#[derive(Debug)]',
    'keyword:fn',
    "type:'a",
    'type:str',
    'type:Option',
    'type:u8',
    'function:println!',
    'string:"{}"',
    'keyword:let',
    "string:'c'",
    'literal:None',
  ]);
  has('func f() -> Int { guard let x = y else { return 0 }; return x }', 'swift', ['keyword:func', 'type:Int', 'keyword:guard', 'keyword:let']);
  has('struct point { int x; };\ntype celsius float64', 'c', ['keyword:struct', 'type:point']);
  has('type celsius float64\nfunc (c celsius) String() string', 'go', ['type:celsius', 'type:float64', 'function:String']);
  has('fn parse<T>(s: &str) {}\nimpl Display for Point {}', 'rust', ['function:parse', 'type:Display', 'type:Point']);
  has('fun main() { val x: Int = 1; println("$x") }', 'kotlin', ['keyword:fun', 'keyword:val', 'type:Int', 'function:println']);
  has('<?php\n$x = "a"; echo strlen($x); // c', 'php', ['meta:<?php', 'variable:$x', 'string:"a"', 'keyword:echo', 'function:strlen', 'comment:// c']);
  has('def hi(name)\n  puts "hi #{name}" if name # c\nend\n:sym', 'ruby', ['keyword:def', 'keyword:puts', 'keyword:if', 'comment:# c', 'keyword:end', 'literal::sym']);
  has('local t = {} -- c\nfor i, v in ipairs(t) do print(v) end', 'lua', ['keyword:local', 'comment:-- c', 'keyword:for', 'builtin:ipairs', 'builtin:print', 'keyword:end']);
  has("SELECT id, COUNT(*) FROM users u WHERE u.name LIKE 'a%' -- c\norder by id desc limit 10;", 'sql', [
    'keyword:SELECT',
    'builtin:COUNT',
    'keyword:FROM',
    'keyword:WHERE',
    "string:'a%'",
    'comment:-- c',
    'keyword:order',
    'keyword:by',
    'number:10',
  ]);
  has('version: "3"\nservices:\n  web:\n    image: nginx # c\n    ports:\n      - "80:80"\n      - name: x\n        enabled: true', 'yaml', [
    'property:version',
    'string:"3"',
    'property:services',
    'property:web',
    'comment:# c',
    'string:"80:80"',
    'property:name',
    'literal:true',
  ]);
  has('[package]\nname = "x"\nversion = 1\n# c', 'toml', ['type:[package]', 'property:name', 'string:"x"', 'number:1', 'comment:# c']);
  has('FROM node:20 AS build\nRUN npm ci --omit=dev && echo $HOME\n  # comment', 'dockerfile', ['keyword:FROM', 'keyword:AS', 'keyword:RUN', 'attribute:--omit', 'variable:$HOME', 'comment:# comment']);
  has('CC := gcc\nall: main.o\n\t$(CC) -o $@ $^', 'make', ['variable:CC', 'function:all', 'variable:$(CC)', 'variable:$@']);
  has('$x = Get-Item -Path "C:\\\\" # c', 'ps1', ['variable:$x', 'attribute:-Path', 'string:"C:\\\\"', 'comment:# c']);
  has('message A { repeated string b = 1; }', 'proto', ['keyword:message', 'type:A', 'keyword:repeated', 'type:string', 'number:1']);
  assert.deepEqual(colored('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-old\n+new\n same', 'diff'), [
    'meta:diff --git a/x b/x',
    'meta:--- a/x',
    'meta:+++ b/x',
    'meta:@@ -1,2 +1,2 @@',
    'deleted:-old',
    'inserted:+new',
  ]);
});

test('code is only ever text: the pieces always add up to exactly the code', () => {
  const corpus = [
    '<script>alert(1)</script><img src=x onerror=alert(1)>',
    '"unterminated string\nnext line',
    "'also unterminated",
    '/* unterminated comment',
    '`unterminated template ${x}',
    '<!-- unterminated',
    '<a href="x',
    'r#"raw',
    '"""triple',
    '--[[ long comment',
    '\t\ttabs\r\nand CRLF\r\n',
    'emoji 😀👍🏽 and 日本語 and עברית',
    '\u202eRTL override\u202c and \u200b zero width',
    '',
  ];
  for (const code of corpus) for (const tag of TAGS) if (code) colored(code, tag);
  // random code from awkward characters, for every language
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const chars = [...' \t\n\n"\'`/\\*#<>!-$@{}()[]:;=.,?&|%^~+_aZ09xRbrf日😀'];
  for (let k = 0; k < 150; k++) {
    let code = '';
    for (let j = 1 + rnd(200); j > 0; j--) code += chars[rnd(chars.length)];
    for (const tag of TAGS) {
      const tokens = highlight(code, tag)!;
      assert.equal(tokens.map(t => t.v).join(''), code, `${tag}: ${JSON.stringify(code)}`);
      assert.ok(tokens.every(t => t.v.length > 0), 'no empty pieces');
    }
  }
  assert.equal(highlight('x'.repeat(MAX_HIGHLIGHT + 1), 'js'), null, 'long code has no colors');
});

test('hostile code is highlighted quickly in every language', () => {
  const N = MAX_HIGHLIGHT - 100;
  const fill = (s: string) => s.repeat(Math.ceil(N / s.length)).slice(0, N);
  const cases = [
    'abcdefghij',
    '0x',
    'a:hover b:focus ',
    ' ',
    '- ',
    '$(',
    '${',
    '<script>',
    '"',
    "'",
    '`',
    '/*',
    '<!--',
    '<a ',
    '#',
    '--[',
    '"""',
    'r#"',
    '/',
    '= /[',
    '@',
    '\\',
    'x: ',
    '- a: ',
    'url(',
    'R"(',
    '((((',
    '\n',
  ].map(fill);
  cases.push(`key${' '.repeat(N - 5)}x`, `${' '.repeat(N - 5)}RUN x`);
  for (const code of cases) {
    for (const tag of TAGS) {
      const t0 = performance.now();
      highlight(code, tag);
      const ms = performance.now() - t0;
      assert.ok(ms < 250, `${tag} ${JSON.stringify(code.slice(0, 12))}…: ${ms.toFixed(0)} ms`);
    }
  }
});
