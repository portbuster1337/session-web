// Markdown in messages: what is formatted, that ordinary text stays as it is, and that nothing can
// turn into HTML, a hidden link or something loaded from elsewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLinks, isSafeLink, markdownToPlain, parseMarkdown, type Block, type Inline } from '../../src/core/markdown';

/** a compact form of the tree: **b** *i* ~~d~~ `c` [link](href) */
function inl(nodes: Array<Inline>): string {
  return nodes
    .map(n => {
      switch (n.t) {
        case 'text':
          return n.v;
        case 'code':
          return `<code>${n.v}</code>`;
        case 'link':
          return `<a ${n.href}>${n.v}</a>`;
        case 'strong':
          return `<b>${inl(n.c)}</b>`;
        case 'em':
          return `<i>${inl(n.c)}</i>`;
        case 'del':
          return `<s>${inl(n.c)}</s>`;
      }
    })
    .join('');
}
function blk(blocks: Array<Block>): string {
  return blocks
    .map(b => {
      switch (b.t) {
        case 'para':
          return b.lines.map(inl).join('\n');
        case 'pre':
          return `<pre${b.lang ? ` ${b.lang}` : ''}>${b.v}</pre>`;
        case 'quote':
          return `<q>${blk(b.c)}</q>`;
        case 'list':
          return `<${b.ordered ? 'ol' : 'ul'}>${b.items.map(i => `<li${b.ordered ? ` ${i.n}` : ''}>${blk(i.c)}</li>`).join('')}</${b.ordered ? 'ol' : 'ul'}>`;
      }
    })
    .join('|');
}
const md = (s: string) => blk(parseMarkdown(s));
const nodesOf = (s: string) => parseMarkdown(s).flatMap(b => (b.t === 'para' ? b.lines.flat() : []));
const hasFormatting = (s: string) => /<(b|i|s|code|a|pre|q|ul|ol)\b/.test(md(s));

test('the formatting', () => {
  assert.equal(md('**bold** *italic* _italic_ ~~gone~~ `code`'), '<b>bold</b> <i>italic</i> <i>italic</i> <s>gone</s> <code>code</code>');
  assert.equal(md('***both***'), '<b><i>both</i></b>');
  assert.equal(md('**bold with *italic* inside**'), '<b>bold with <i>italic</i> inside</b>');
  assert.equal(md('*shrug*, _really_?'), '<i>shrug</i>, <i>really</i>?');
  assert.equal(md('**(important)** and *"quoted"*'), '<b>(important)</b> and <i>"quoted"</i>');
  assert.equal(md('**😀 hi**'), '<b>😀 hi</b>');
  assert.equal(md('**$100 off** and *100%* and ~~5€~~'), '<b>$100 off</b> and <i>100%</i> and <s>5€</s>');
  assert.equal(md('`**not bold**` and ``a ` b``'), '<code>**not bold**</code> and <code>a ` b</code>');
  assert.equal(md('> quoted\n> **line**\nafter'), '<q>quoted\n<b>line</b></q>|after');
  assert.equal(md('- one\n- two\n  - nested\n\n1. first\n2. second'), '<ul><li>one</li><li>two|<ul><li>nested</li></ul></li></ul>|<ol><li 1>first</li><li 2>second</li></ol>');
  assert.equal(md('text\n```\ncode **not bold**\n<b>x</b>\n```\nmore'), 'text|<pre>code **not bold**\n<b>x</b></pre>|more', 'session-desktop code blocks');
  assert.equal(md('```js\nlet a = 1;```'), '<pre js>let a = 1;</pre>');
  assert.equal(md('```const a = 1```'), '<pre>const a = 1</pre>', 'a word right after the backticks is code, not a language');
  assert.equal(md('line one\nline two\n\nafter a blank line'), 'line one\nline two\n\nafter a blank line', 'line breaks stay');
});

test('ordinary text stays exactly as typed', () => {
  for (const s of [
    '2*3*4 = 24',
    'a * b * c',
    'snake_case_name and __init__ and file_name_v2.txt',
    'see you in ~5 minutes, or ~10',
    'def f(*args, **kwargs):',
    '**kwargs and *args',
    'C:\\temp\\new_file.txt',
    '¯\\_(ツ)_/¯',
    '>_< and <3 and :-* and ^_^',
    '1 * 2',
    'price: 5*',
    '** not bold **',
    'a * in the middle *',
    'o_O and -_- and *_* and =_=',
    'Nice!!! ~~~ wave ~~~',
    '_',
    '***',
    '```',
    '`',
    'a ` b',
    'x__y__z',
    'joe@example.com and #hashtag',
  ]) {
    assert.equal(hasFormatting(s), false, s);
    assert.equal(md(s), s, s);
  }
  // a backslash keeps a character from formatting and stays visible (nothing typed is hidden)
  assert.equal(md('\\*not italic\\*'), '\\*not italic\\*');
  assert.equal(md('C:\\_temp\\_dir'), 'C:\\_temp\\_dir');
  // unfinished formatting is text
  assert.equal(md('**unclosed *nested'), '**unclosed *nested');
  assert.equal(md('*a **b* c**'), '<i>a **b</i> c**');
  // formatting does not cross lines
  assert.equal(md('*one\ntwo*'), '*one\ntwo*');
});

test('HTML and Markdown links or images stay plain text; only written-out web addresses are links', () => {
  for (const s of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<a href="javascript:alert(1)">x</a>', '&lt;b&gt; &amp;', '<b>hi</b>']) {
    assert.equal(md(s), s, s);
    assert.ok(nodesOf(s).every(n => n.t === 'text'), s);
  }
  for (const s of ['[click me](javascript:alert(1))', '[x](data:text/html,<script>alert(1)</script>)', 'javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'file:///etc/passwd', 'ftp://example.com/x', 'vbscript:msgbox(1)']) {
    assert.ok(nodesOf(s).every(n => n.t === 'text'), s);
  }
  // the address is shown as it is: a link never hides where it goes
  assert.equal(md('[text](https://evil.example/x)'), '[text](<a https://evil.example/x>https://evil.example/x</a>)');
  assert.equal(md('![](https://tracker.example/pixel.png)'), '![](<a https://tracker.example/pixel.png>https://tracker.example/pixel.png</a>)', 'images are not loaded');
  assert.equal(md('go to https://example.com/a_b_c*d* now.'), 'go to <a https://example.com/a_b_c*d>https://example.com/a_b_c*d</a>* now.');
  assert.equal(md('**https://example.com/x**'), '<b><a https://example.com/x>https://example.com/x</a></b>');
  assert.equal(md('(see https://en.wikipedia.org/wiki/Foo_(bar))'), '(see <a https://en.wikipedia.org/wiki/Foo_(bar)>https://en.wikipedia.org/wiki/Foo_(bar)</a>)');
});

test('sneaky links are not links (session-desktop isLinkSneaky)', () => {
  assert.equal(isSafeLink('https://example.com/path?q=1#x'), true);
  assert.equal(isSafeLink('http://sub.example.co.uk:8080/'), true);
  assert.equal(isSafeLink('https://пример.рф/'), true, 'a non-ASCII domain written in one script');
  assert.equal(isSafeLink('https://example.com/a-b_c~d/e.f?g=h&i=j#k'), true);
  for (const u of [
    'https://bücher.de/',
    'https://example.com/aquí',
    'https://example.com/a|b',
    'https://example.com/{x}',
    'https://user:pass@example.com/',
    'https://user@example.com/',
    'https://xn--80ak6aa92e.com/',
    'https://аpple.com/',
    'https://exa\u200bmple.com/',
    'https://example.com/\u202eexe.txt',
    'https://localhost/',
    'https://example..com/',
    'https://ex%61mple.com/',
    `https://example.com/${'a'.repeat(2100)}`,
  ]) {
    assert.equal(isSafeLink(u), false, u);
  }
  assert.deepEqual(
    findLinks('a https://аpple.com/ b').map(l => l.href),
    []
  );
});

test('code blocks: the language after the backticks, longer fences, and code kept exactly', () => {
  // the language: one word on the line of the opening backticks
  assert.equal(md('```py\nprint("hi")\n```'), '<pre py>print("hi")</pre>');
  assert.equal(md('```python\ndef f(*args, **kwargs):\n    return _x_\n```'), '<pre python>def f(*args, **kwargs):\n    return _x_</pre>', 'no formatting in code');
  for (const lang of ['js', 'ts', 'c++', 'c#', 'f#', 'objective-c', 'py3', 'shell-session', 'vb.net', 'JSON']) {
    assert.equal(md(`\`\`\`${lang}\ncode\n\`\`\``), `<pre ${lang}>code</pre>`, lang);
  }
  assert.equal(md('``` py \nx\n```'), '<pre py>x</pre>', 'spaces around the language');
  // anything else on that line is code: nothing is lost
  assert.equal(md('```py print(1)\n```'), '<pre>py print(1)</pre>');
  assert.equal(md('```x = 1\ny = 2\n```'), '<pre>x = 1\ny = 2</pre>');
  assert.equal(md('```1\nx\n```'), '<pre>1\nx</pre>');
  assert.equal(md('```ls -la```'), '<pre>ls -la</pre>');
  // indentation, tabs, blank lines and characters that would be formatting stay as they are
  assert.equal(md('```\n    indented\n\tTab\n\n  **x** <b>y</b> `z` > q\n- l\n```'), '<pre>    indented\n\tTab\n\n  **x** <b>y</b> `z` > q\n- l</pre>');
  assert.equal(md('```js\nconst s = `template ${x}`;\n```'), '<pre js>const s = `template ${x}`;</pre>', 'single backticks inside');
  // a longer fence can show ``` inside
  assert.equal(md('````md\n```py\nx = 1\n```\n````'), '<pre md>```py\nx = 1\n```</pre>');
  assert.equal(md('```a````b```'), '<pre>a````b</pre>');
  // like session-desktop: anywhere in the text, also within a line
  assert.equal(md('run ```npm i``` now'), 'run|<pre>npm i</pre>|now');
  assert.equal(md('Here:\n```sh\nls\n```\nThanks!'), 'Here:|<pre sh>ls</pre>|Thanks!');
  assert.equal(md('```a```b```c```'), '<pre>a</pre>|b|<pre>c</pre>');
  assert.equal(md('a\n\n```\nx\n```\n\n- one\n  - two'), 'a|<pre>x</pre>|<ul><li>one|<ul><li>two</li></ul></li></ul>');
  assert.equal(md('```\nx\n   ```'), '<pre>x</pre>', 'indented closing backticks');
  // not code blocks: unclosed, or nothing inside
  for (const s of ['```py\nprint(1)', '```', '``````', '```\n```', '```py\n```', '```   ```', 'x ``` y', '`` not a block ``']) {
    assert.equal(md(s).includes('<pre'), false, s);
  }
  assert.equal(md('```py\nprint(1)'), '```py\nprint(1)', 'unclosed: the text as typed');
  assert.equal(markdownToPlain('Look:\n```py\nprint(1)\n```'), 'Look:\nprint(1)', 'previews show the code, not the backticks or the language');
});

test('previews and notifications get the text without the formatting characters', () => {
  assert.equal(markdownToPlain('**Hi** _there_, `x` ~~y~~'), 'Hi there, x y');
  assert.equal(markdownToPlain('> quoted\n- a\n- b'), 'quoted\n• a\n• b');
  assert.equal(markdownToPlain('2*3*4 and snake_case'), '2*3*4 and snake_case');
  assert.equal(markdownToPlain('```\ncode\n```'), 'code');
});

test('hostile input is handled quickly and without deep recursion', () => {
  const cases = [
    '*'.repeat(19_000),
    '*a '.repeat(6000),
    '**a '.repeat(5000),
    '`'.repeat(19_000),
    '` a '.repeat(5000),
    '>'.repeat(5000) + ' x',
    '> '.repeat(5000) + 'x',
    Array.from({ length: 2000 }, (_, i) => `${' '.repeat(i % 40)}- item`).join('\n'),
    '```'.repeat(6000),
    '```a'.repeat(5000),
    '```\n'.repeat(4900),
    `${'````'.repeat(2000)}${'```'.repeat(2000)}`,
    `\`\`\`${'\n'.repeat(19_000)}x\`\`\``,
    `a${'\n'.repeat(19_000)}b\`\`\`x\`\`\``,
    `https://example.com/${'('.repeat(9000)}`,
    `${'_a'.repeat(8000)}_`,
    'x'.repeat(30_000),
  ];
  for (const s of cases) {
    const t0 = performance.now();
    const tree = parseMarkdown(s);
    markdownToPlain(s);
    const ms = performance.now() - t0;
    assert.ok(ms < 400, `${JSON.stringify(s.slice(0, 20))}…: ${ms.toFixed(0)} ms`);
    let depth = 0;
    const walk = (b: Array<Block>, d: number) => {
      depth = Math.max(depth, d);
      for (const x of b) if (x.t === 'quote') walk(x.c, d + 1);
      else if (x.t === 'list') for (const it of x.items) walk(it.c, d + 1);
    };
    walk(tree, 0);
    assert.ok(depth <= 3, 'quotes and lists nest at most 3 deep');
  }
});
