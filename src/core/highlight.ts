// Syntax highlighting for code blocks in messages. A small tokenizer per language splits the code
// into pieces with a kind (keyword, string, comment, …); the UI shows each piece as text in a
// span, so code is only ever text, and the pieces always add up to exactly the code. Patterns
// only match at the current position and are bounded, so even hostile code is fast; long code is
// shown without colors.

export type TokenKind =
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'literal'
  | 'builtin'
  | 'function'
  | 'type'
  | 'tag'
  | 'attribute'
  | 'property'
  | 'variable'
  | 'meta'
  | 'inserted'
  | 'deleted';

export type CodeToken = { k: TokenKind | null; v: string };

/** code longer than this is shown without colors */
export const MAX_HIGHLIGHT = 12_000;

/** a pattern, and optionally where it may start */
type Rule = [TokenKind | 'ident', RegExp, ((code: string, i: number) => boolean)?];
type Lang = {
  name: string;
  rules: Array<Rule>;
  keywords?: Set<string>;
  literals?: Set<string>;
  builtins?: Set<string>;
  types?: Set<string>;
  /** keywords in any case (SQL, PHP) */
  anyCase?: boolean;
  /** Capitalized names are types or classes, and ALL_CAPS ones constants */
  capitalTypes?: boolean;
  /** a whole different tokenizer (markup, diff) */
  custom?: (code: string) => Array<CodeToken>;
};

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
/** sticky: matches only at lastIndex */
const re = (src: string, flags = '') => new RegExp(src, `y${flags}`);

const IDENT = re('[\\p{L}_$][\\p{L}\\p{N}_$]*', 'u');
const IDENT_NO_DOLLAR = re('[\\p{L}_][\\p{L}\\p{N}_]*', 'u');
const NUMBER = re('(?:0[xX][\\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\\d[\\d_]*\\.?[\\d_]*|\\.\\d[\\d_]*)(?:[eE][+-]?\\d[\\d_]*)?)[a-zA-Z]*');
const SIGNED_NUMBER = re(`-?${NUMBER.source}`);
const LINE_SLASH = re('//[^\\n]*');
const BLOCK_SLASH = re('/\\*[\\s\\S]*?(?:\\*/|$)');
const LINE_HASH = re('#[^\\n]*');
const LINE_DASH = re('--[^\\n]*');
// strings end at the end of the line when they are not closed (so a stray quote colors one line)
const DQ = re('"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?');
const SQ = re("'(?:[^'\\\\\\n]|\\\\[\\s\\S])*'?");
const CHAR = re("'(?:[^'\\\\\\n]|\\\\[^\\n]{1,10}?)'");
const BACKTICK = re('`(?:[^`\\\\]|\\\\[\\s\\S])*`?');
const TRIPLE_DQ = re('"""[\\s\\S]*?(?:"""|$)');
const TRIPLE_SQ = re("'''[\\s\\S]*?(?:'''|$)");
const ANNOTATION = re('@[\\p{L}_][\\p{L}\\p{N}_.]*', 'u');
const C_LIKE_COMMENTS: Array<Rule> = [
  ['comment', LINE_SLASH],
  ['comment', BLOCK_SLASH],
];

const afterSpace = (code: string, i: number) => i === 0 || /\s/.test(code[i - 1]);

const LANGS = new Map<string, Lang>();
const ALIASES = new Map<string, string>();
function define(id: string, aliases: string, lang: Lang) {
  LANGS.set(id, lang);
  ALIASES.set(id, id);
  for (const a of words(aliases)) ALIASES.set(a, id);
}

// ------------------------------------------------------------------------------------- languages

const JS_KEYWORDS =
  'async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield as';
const JS_LITERALS = 'true false null undefined NaN Infinity';
const JS_BUILTINS =
  'console window document globalThis Math JSON Object Array String Number Boolean BigInt Promise Map Set WeakMap WeakSet Symbol Date RegExp Error TypeError fetch require module exports process setTimeout setInterval clearTimeout clearInterval parseInt parseFloat structuredClone';
const REGEX_AFTER = words('return typeof case do else in of void yield await delete throw new');
/** a regular expression can start after an operator, a bracket or one of those keywords, not after a value (a / b) */
function regexCanStart(code: string, i: number) {
  let j = i - 1;
  while (j >= 0 && i - j < 64 && (code[j] === ' ' || code[j] === '\t')) j--;
  if (j < 0 || code[j] === '\n') return true;
  if ('(,=:[!&|?{};~+-*%<>^'.includes(code[j])) return true;
  const word = /[A-Za-z]{1,10}$/.exec(code.slice(Math.max(0, j - 9), j + 1));
  return !!word && REGEX_AFTER.has(word[0]);
}
const JS_REGEX = re('/(?![*/])(?:[^/\\\\\\n[]|\\\\[^\\n]|\\[(?:[^\\]\\\\\\n]|\\\\[^\\n]){0,256}\\]){1,1000}/[dgimsuyv]*');
const JS_RULES: Array<Rule> = [
  ...C_LIKE_COMMENTS,
  ['string', BACKTICK],
  ['string', DQ],
  ['string', SQ],
  ['string', JS_REGEX, regexCanStart],
  ['meta', ANNOTATION],
  ['number', NUMBER],
  ['ident', IDENT],
];

define('javascript', 'js mjs cjs jsx node', {
  name: 'JavaScript',
  rules: JS_RULES,
  keywords: words(JS_KEYWORDS),
  literals: words(JS_LITERALS),
  builtins: words(JS_BUILTINS),
  capitalTypes: true,
});

define('typescript', 'ts mts cts tsx', {
  name: 'TypeScript',
  rules: JS_RULES,
  keywords: words(`${JS_KEYWORDS} type interface enum implements private public protected readonly declare namespace abstract keyof infer is satisfies unique asserts override accessor`),
  literals: words(JS_LITERALS),
  builtins: words(JS_BUILTINS),
  types: words('any unknown never string number boolean bigint symbol object void Record Partial Required Readonly Pick Omit'),
  capitalTypes: true,
});

define('python', 'py py3 python3 gyp pyw', {
  name: 'Python',
  rules: [
    ['comment', LINE_HASH],
    ['meta', ANNOTATION],
    ['string', re('[rRbBuUfF]{0,2}(?:"""[\\s\\S]*?(?:"""|$)|\'\'\'[\\s\\S]*?(?:\'\'\'|$)|"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?|\'(?:[^\'\\\\\\n]|\\\\[\\s\\S])*\'?)')],
    ['number', NUMBER],
    ['ident', IDENT_NO_DOLLAR],
  ],
  keywords: words('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case'),
  literals: words('True False None'),
  builtins: words(
    'print len range open str int float list dict set tuple bool bytes object type isinstance issubclass super self cls enumerate zip map filter sorted reversed min max sum abs any all iter next repr hash id input format round divmod pow vars dir getattr setattr hasattr delattr callable staticmethod classmethod property Exception ValueError TypeError KeyError IndexError RuntimeError StopIteration NotImplementedError AttributeError ImportError OSError'
  ),
  capitalTypes: true,
});

define('json', 'jsonc json5 geojson webmanifest', {
  name: 'JSON',
  rules: [...C_LIKE_COMMENTS, ['property', re('"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"(?=\\s*:)')], ['string', DQ], ['number', SIGNED_NUMBER], ['ident', IDENT]],
  literals: words('true false null'),
});

define('bash', 'sh shell zsh ksh fish console shell-session terminal', {
  name: 'Shell',
  rules: [
    ['comment', LINE_HASH, (code, i) => i === 0 || /[\s;|&(]/.test(code[i - 1])],
    ['variable', re('\\$(?:\\{[^}\\n]*\\}?|\\([^)\\n]*\\)?|[\\p{L}_][\\p{L}\\p{N}_]*|[@#?$!*\\d-])', 'u')],
    ['string', re("'[^']*'?")],
    ['string', re('"(?:[^"\\\\]|\\\\[\\s\\S])*"?')],
    ['attribute', re('--?[\\p{L}\\p{N}][\\p{L}\\p{N}_-]*', 'u'), afterSpace],
    ['number', re('\\d+(?![\\p{L}\\p{N}_])', 'u'), afterSpace],
    ['ident', re('[\\p{L}_][\\p{L}\\p{N}_-]*', 'u')],
  ],
  keywords: words('if then else elif fi for while until do done case esac in function select return exit break continue local export readonly declare unset shift trap time'),
  builtins: words(
    'echo printf cd pwd ls cat grep sed awk cut sort uniq head tail wc find xargs chmod chown mkdir rmdir rm cp mv ln touch tar curl wget git sudo apt apt-get brew npm npx yarn pnpm node python python3 pip pip3 docker kubectl ssh scp kill ps source alias read test set eval exec true false systemctl journalctl make'
  ),
});

define('powershell', 'ps1 pwsh ps', {
  name: 'PowerShell',
  rules: [
    ['comment', re('<#[\\s\\S]*?(?:#>|$)')],
    ['comment', LINE_HASH],
    ['variable', re('\\$[\\p{L}\\p{N}_:]+', 'u')],
    ['string', DQ],
    ['string', SQ],
    ['attribute', re('-[\\p{L}][\\p{L}\\p{N}]*', 'u'), afterSpace],
    ['number', NUMBER],
    ['ident', re('[\\p{L}_][\\p{L}\\p{N}_-]*', 'u')],
  ],
  keywords: words('begin break catch class continue data define do dynamicparam else elseif end exit filter finally for foreach from function if in param process return switch throw trap try until using var while'),
  anyCase: true,
});

const C_KEYWORDS =
  'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while _Bool bool';
const C_RULES: Array<Rule> = [
  ...C_LIKE_COMMENTS,
  ['meta', re('#[ \\t]*[a-z]+[^\\n]*')],
  ['string', re('(?:u8|[uUL])?"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?')],
  ['string', CHAR],
  ['number', NUMBER],
  ['ident', IDENT_NO_DOLLAR],
];
define('c', 'h', {
  name: 'C',
  rules: C_RULES,
  keywords: words(C_KEYWORDS),
  literals: words('NULL true false'),
  types: words('size_t ssize_t uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t uintptr_t FILE'),
});
define('cpp', 'c++ cc cxx hpp hh hxx ino', {
  name: 'C++',
  rules: [...C_LIKE_COMMENTS, ['string', re('R"([^(\\s]{0,16})\\([\\s\\S]*?(?:\\)\\1"|$)')], ...C_RULES.slice(2)],
  keywords: words(
    `${C_KEYWORDS} class namespace template typename public private protected virtual override final new delete this throw try catch using operator friend explicit noexcept constexpr consteval constinit decltype static_cast dynamic_cast reinterpret_cast const_cast mutable co_await co_return co_yield concept requires export import module`
  ),
  literals: words('true false nullptr NULL'),
  builtins: words('std cout cin cerr endl string vector map unordered_map set unique_ptr shared_ptr make_unique make_shared size_t'),
});
define('objectivec', 'objective-c objc obj-c mm', {
  name: 'Objective-C',
  rules: [...C_LIKE_COMMENTS, ['string', re('@"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?')], ['keyword', re('@[A-Za-z]+')], ...C_RULES.slice(2)],
  keywords: words(`${C_KEYWORDS} self super id instancetype nonatomic atomic strong weak copy assign readonly readwrite`),
  literals: words('YES NO nil Nil NULL true false'),
  capitalTypes: true,
});
define('csharp', 'cs c# dotnet', {
  name: 'C#',
  rules: [
    ...C_LIKE_COMMENTS,
    ['meta', re('#[ \\t]*[a-z]+[^\\n]*')],
    ['string', re('\\$?@"(?:[^"]|"")*"?')],
    ['string', re('\\$?"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?')],
    ['string', CHAR],
    ['meta', re('\\[[A-Z][\\w.]*(?=[\\](])')],
    ['number', NUMBER],
    ['ident', IDENT_NO_DOLLAR],
  ],
  keywords: words(
    'abstract as base break case catch checked class const continue default delegate do else enum event explicit extern finally fixed for foreach goto if implicit in interface internal is lock namespace new operator out override params private protected public readonly ref return sealed sizeof stackalloc static struct switch this throw try typeof unchecked unsafe using virtual volatile while var async await dynamic get set value yield record init with when where nameof'
  ),
  literals: words('true false null'),
  types: words('bool byte char decimal double float int long object sbyte short string uint ulong ushort void'),
  capitalTypes: true,
});
define('java', '', {
  name: 'Java',
  rules: [...C_LIKE_COMMENTS, ['string', TRIPLE_DQ], ['string', DQ], ['string', CHAR], ['meta', ANNOTATION], ['number', NUMBER], ['ident', IDENT]],
  keywords: words(
    'abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public return static strictfp super switch synchronized this throw throws transient try volatile while var record sealed permits yield'
  ),
  literals: words('true false null'),
  types: words('boolean byte char double float int long short void'),
  capitalTypes: true,
});
define('kotlin', 'kt kts', {
  name: 'Kotlin',
  rules: [...C_LIKE_COMMENTS, ['string', TRIPLE_DQ], ['string', DQ], ['string', CHAR], ['meta', ANNOTATION], ['number', NUMBER], ['ident', IDENT_NO_DOLLAR]],
  keywords: words(
    'as break class continue do else for fun if in interface is object package return super this throw try typealias typeof val var when while by catch constructor finally get import init set where actual abstract annotation companion const crossinline data enum expect external final infix inline inner internal lateinit noinline open operator out override private protected public reified sealed suspend tailrec vararg'
  ),
  literals: words('true false null'),
  capitalTypes: true,
});
define('go', 'golang', {
  name: 'Go',
  rules: [...C_LIKE_COMMENTS, ['string', re('`[^`]*`?')], ['string', DQ], ['string', CHAR], ['number', NUMBER], ['ident', IDENT_NO_DOLLAR]],
  keywords: words('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var'),
  literals: words('true false nil iota'),
  builtins: words('append cap clear close complex copy delete imag len make max min new panic print println real recover'),
  types: words('any bool byte comparable complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr'),
});
define('rust', 'rs', {
  name: 'Rust',
  rules: [
    ...C_LIKE_COMMENTS,
    ['meta', re('#!?\\[[^\\]\\n]*\\]?')],
    ['string', re('b?r(#{0,16})"[\\s\\S]*?(?:"\\1|$)')],
    ['string', re('b?"(?:[^"\\\\]|\\\\[\\s\\S])*"?')],
    ['string', re("b?'(?:[^'\\\\\\n]|\\\\[^\\n]{1,10}?)'")],
    ['type', re("'[\\p{L}_][\\p{L}\\p{N}_]*", 'u')],
    ['function', re('[\\p{L}_][\\p{L}\\p{N}_]*!', 'u')],
    ['number', NUMBER],
    ['ident', IDENT_NO_DOLLAR],
  ],
  keywords: words('as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while'),
  literals: words('true false None Some Ok Err'),
  types: words('i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str'),
  capitalTypes: true,
});
define('swift', '', {
  name: 'Swift',
  rules: [...C_LIKE_COMMENTS, ['string', TRIPLE_DQ], ['string', DQ], ['meta', ANNOTATION], ['number', NUMBER], ['ident', IDENT_NO_DOLLAR]],
  keywords: words(
    'associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while as catch is super self Self throw throws try async await some any'
  ),
  literals: words('true false nil'),
  capitalTypes: true,
});
define('dart', 'flutter', {
  name: 'Dart',
  rules: [...C_LIKE_COMMENTS, ['string', TRIPLE_DQ], ['string', TRIPLE_SQ], ['string', DQ], ['string', SQ], ['meta', ANNOTATION], ['number', NUMBER], ['ident', IDENT]],
  keywords: words(
    'abstract as assert async await break case catch class const continue covariant default deferred do dynamic else enum export extends extension external factory final finally for Function get hide if implements import in interface is late library mixin new on operator part required rethrow return set show static super switch sync this throw try typedef var void while with yield'
  ),
  literals: words('true false null'),
  capitalTypes: true,
});
define('php', '', {
  name: 'PHP',
  rules: [
    ['meta', re('<\\?(?:php|=)?|\\?>')],
    ...C_LIKE_COMMENTS,
    ['comment', LINE_HASH],
    ['variable', re('\\$[\\p{L}_][\\p{L}\\p{N}_]*', 'u')],
    ['string', re('"(?:[^"\\\\]|\\\\[\\s\\S])*"?')],
    ['string', re("'(?:[^'\\\\]|\\\\[\\s\\S])*'?")],
    ['number', NUMBER],
    ['ident', IDENT_NO_DOLLAR],
  ],
  keywords: words(
    'abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile extends final finally fn for foreach function global goto if implements include include_once instanceof insteadof interface isset list match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while xor yield'
  ),
  literals: words('true false null'),
  anyCase: true,
  capitalTypes: true,
});
define('ruby', 'rb gemfile rake', {
  name: 'Ruby',
  rules: [
    ['comment', LINE_HASH],
    ['variable', re('@@?[\\p{L}_][\\p{L}\\p{N}_]*|\\$[\\p{L}_][\\p{L}\\p{N}_]*', 'u')],
    ['literal', re(':[\\p{L}_][\\p{L}\\p{N}_]*[?!]?', 'u')],
    ['string', re('"(?:[^"\\\\]|\\\\[\\s\\S])*"?')],
    ['string', re("'(?:[^'\\\\]|\\\\[\\s\\S])*'?")],
    ['number', NUMBER],
    ['ident', re('[\\p{L}_][\\p{L}\\p{N}_]*[?!]?', 'u')],
  ],
  keywords: words(
    'BEGIN END alias and begin break case class def defined? do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield require require_relative attr_accessor attr_reader attr_writer puts'
  ),
  literals: words('true false nil'),
  capitalTypes: true,
});
define('lua', '', {
  name: 'Lua',
  rules: [
    ['comment', re('--\\[(={0,16})\\[[\\s\\S]*?(?:\\]\\1\\]|$)')],
    ['comment', LINE_DASH],
    ['string', re('\\[(={0,16})\\[[\\s\\S]*?(?:\\]\\1\\]|$)')],
    ['string', DQ],
    ['string', SQ],
    ['number', NUMBER],
    ['ident', IDENT_NO_DOLLAR],
  ],
  keywords: words('and break do else elseif end for function goto if in local not or repeat return then until while'),
  literals: words('true false nil'),
  builtins: words('print pairs ipairs table string math require type tostring tonumber setmetatable getmetatable error assert pcall select next'),
});
define('sql', 'mysql postgres postgresql psql pgsql sqlite plsql tsql mssql', {
  name: 'SQL',
  rules: [['comment', LINE_DASH], ['comment', BLOCK_SLASH], ['string', re("'(?:[^']|'')*'?")], ['property', re('"(?:[^"]|"")*"?|`[^`\\n]*`?')], ['number', NUMBER], ['ident', IDENT_NO_DOLLAR]],
  keywords: words(
    'select from where and or not insert into values update set delete create table drop alter add column index primary key foreign references join inner left right outer full cross on as group by order having limit offset distinct union all exists in is like ilike between case when then else end begin commit rollback transaction view trigger procedure function returns return declare if while with recursive default unique check constraint cascade grant revoke asc desc over partition using replace explain analyze truncate schema database'
  ),
  literals: words('null true false'),
  builtins: words('count sum avg min max coalesce cast now concat length lower upper substring round abs'),
  types: words('int integer smallint bigint serial varchar char text date time timestamp timestamptz boolean bool float real double decimal numeric json jsonb uuid blob bytea'),
  anyCase: true,
});
define('protobuf', 'proto proto3', {
  name: 'Protocol Buffers',
  rules: [...C_LIKE_COMMENTS, ['string', DQ], ['string', SQ], ['number', NUMBER], ['ident', IDENT_NO_DOLLAR]],
  keywords: words('syntax edition package import public weak option message enum service rpc returns stream repeated optional required oneof map reserved extend extensions to max group'),
  literals: words('true false'),
  types: words('double float int32 int64 uint32 uint64 sint32 sint64 fixed32 fixed64 sfixed32 sfixed64 bool string bytes'),
  capitalTypes: true,
});
define('yaml', 'yml', {
  name: 'YAML',
  rules: [
    ['comment', LINE_HASH, afterSpace],
    ['meta', re('(?:---|\\.\\.\\.)(?=\\s|$)'), (code, i) => i === 0 || code[i - 1] === '\n'],
    // a key: at the start of a line, or after a list's "- "
    ['property', re('(?<=(?:^|\\n)[ \\t]*(?:-[ \\t]+)?)[^\\s#:\'"{}\\[\\],&*!|>%@`-][^\\n#:]{0,127}?(?=[ \\t]{0,32}:(?:[ \\t]|$|\\n))')],
    ['string', DQ],
    ['string', re("'(?:[^']|'')*'?")],
    ['variable', re('[&*][\\p{L}\\p{N}_-]+', 'u')],
    ['meta', re('!!?[\\p{L}\\p{N}_-]*', 'u')],
    ['number', SIGNED_NUMBER],
    ['ident', IDENT_NO_DOLLAR],
  ],
  literals: words('true false null yes no on off True False Null Yes No On Off TRUE FALSE NULL'),
});
define('toml', 'ini cfg conf properties editorconfig gitconfig env dotenv', {
  name: 'TOML',
  rules: [
    ['comment', re('[#;][^\\n]*'), afterSpace],
    ['type', re('(?<=(?:^|\\n)[ \\t]*)\\[\\[?[^\\]\\n]*\\]?\\]?')],
    ['property', re('(?<=(?:^|\\n)[ \\t]*)[\\p{L}\\p{N}_.-]+(?=[ \\t]{0,32}=)', 'u')],
    ['string', re('"""[\\s\\S]*?(?:"""|$)|"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?')],
    ['string', re("'''[\\s\\S]*?(?:'''|$)|'[^'\\n]*'?")],
    ['number', re(`[+-]?${NUMBER.source}`)],
    ['ident', IDENT_NO_DOLLAR],
  ],
  literals: words('true false'),
});
define('dockerfile', 'docker containerfile', {
  name: 'Dockerfile',
  rules: [
    ['comment', re('(?<=(?:^|\\n)[ \\t]*)#[^\\n]*')],
    ['keyword', re('(?<=(?:^|\\n)[ \\t]*)(?:FROM|RUN|CMD|LABEL|MAINTAINER|EXPOSE|ENV|ADD|COPY|ENTRYPOINT|VOLUME|USER|WORKDIR|ARG|ONBUILD|STOPSIGNAL|HEALTHCHECK|SHELL)(?=[ \\t])', 'i')],
    ['variable', re('\\$(?:\\{[^}\\n]*\\}?|[\\p{L}_][\\p{L}\\p{N}_]*)', 'u')],
    ['string', DQ],
    ['string', SQ],
    ['attribute', re('--[\\p{L}][\\p{L}\\p{N}_-]*', 'u'), afterSpace],
    ['number', NUMBER],
    ['ident', re('[\\p{L}_][\\p{L}\\p{N}_-]*', 'u')],
  ],
  keywords: words('as'),
  anyCase: true,
});
define('makefile', 'make mk mak', {
  name: 'Makefile',
  rules: [
    ['comment', LINE_HASH],
    ['variable', re('(?<=(?:^|\\n))[\\p{L}\\p{N}_.-]+(?=[ \\t]{0,32}[:?+!]?=)', 'u')],
    ['function', re('(?<=(?:^|\\n))[\\p{L}\\p{N}_.%/$()-]+(?=[ \\t]{0,32}::?(?!=))', 'u')],
    ['variable', re('\\$(?:\\([^)\\n]*\\)?|\\{[^}\\n]*\\}?|[@<^+?*%$])')],
    ['string', DQ],
    ['string', SQ],
    ['ident', IDENT_NO_DOLLAR],
  ],
  keywords: words('ifeq ifneq ifdef ifndef else endif include define endef export override'),
});
define('css', 'scss less sass postcss', {
  name: 'CSS',
  rules: [
    ['comment', BLOCK_SLASH],
    // (// comments only in SCSS and Less, never inside url(http://…))
    ['comment', LINE_SLASH, afterSpace],
    ['string', re('url\\([^)\\n]*\\)?', 'i')],
    ['string', DQ],
    ['string', SQ],
    ['keyword', re('@[\\w-]+|!important')],
    ['variable', re('--[\\w-]+|\\$[\\w-]+')],
    ['number', re('#[\\da-fA-F]{3,8}(?![\\w-])')],
    ['property', re('[\\w-]{1,64}(?=[ \\t]{0,32}:(?!:)[^;{}\\n]{0,256}(?:[;}\\n]|$))')],
    ['function', re('[\\w-]{1,64}(?=\\()')],
    ['type', re('[.#][\\w-]+')],
    ['number', re('-?(?:\\d*\\.\\d+|\\d+)(?:%|[a-zA-Z][\\w-]*)?')],
    ['ident', re('-?[A-Za-z_][\\w-]*')],
  ],
});
define('markup', 'html htm xml svg xhtml vue svelte xaml plist rss atom', { name: 'HTML', rules: [], custom: markup });
define('diff', 'patch', { name: 'Diff', rules: [], custom: diff });

/** names for other ways to write the languages above, and for languages shown without colors */
const NAMES = new Map<string, string>(
  Object.entries({
    jsx: 'JSX',
    tsx: 'TSX',
    bash: 'Bash',
    zsh: 'Zsh',
    fish: 'Fish',
    console: 'Console',
    'shell-session': 'Console',
    terminal: 'Terminal',
    h: 'C',
    hpp: 'C++',
    xml: 'XML',
    svg: 'SVG',
    xhtml: 'XHTML',
    xaml: 'XAML',
    plist: 'XML',
    rss: 'XML',
    atom: 'XML',
    vue: 'Vue',
    svelte: 'Svelte',
    scss: 'SCSS',
    sass: 'Sass',
    less: 'Less',
    postcss: 'PostCSS',
    ini: 'INI',
    cfg: 'Config',
    conf: 'Config',
    properties: 'Properties',
    editorconfig: 'EditorConfig',
    gitconfig: 'Git config',
    env: '.env',
    dotenv: '.env',
    jsonc: 'JSON with comments',
    json5: 'JSON5',
    geojson: 'GeoJSON',
    mysql: 'MySQL',
    postgres: 'PostgreSQL',
    postgresql: 'PostgreSQL',
    psql: 'PostgreSQL',
    pgsql: 'PostgreSQL',
    sqlite: 'SQLite',
    plsql: 'PL/SQL',
    tsql: 'T-SQL',
    mssql: 'T-SQL',
    // without colors
    text: 'Text',
    txt: 'Text',
    plain: 'Text',
    plaintext: 'Text',
    markdown: 'Markdown',
    md: 'Markdown',
    scala: 'Scala',
    haskell: 'Haskell',
    hs: 'Haskell',
    elixir: 'Elixir',
    ex: 'Elixir',
    exs: 'Elixir',
    erlang: 'Erlang',
    perl: 'Perl',
    pl: 'Perl',
    r: 'R',
    julia: 'Julia',
    zig: 'Zig',
    nim: 'Nim',
    ocaml: 'OCaml',
    clojure: 'Clojure',
    clj: 'Clojure',
    lisp: 'Lisp',
    scheme: 'Scheme',
    fsharp: 'F#',
    'f#': 'F#',
    vb: 'Visual Basic',
    vbnet: 'Visual Basic',
    matlab: 'MATLAB',
    latex: 'LaTeX',
    tex: 'TeX',
    graphql: 'GraphQL',
    gql: 'GraphQL',
    nginx: 'nginx',
    solidity: 'Solidity',
    sol: 'Solidity',
    asm: 'Assembly',
    nasm: 'Assembly',
    x86asm: 'Assembly',
    wasm: 'WebAssembly',
    wat: 'WebAssembly',
    bat: 'Batch',
    cmd: 'Batch',
    batch: 'Batch',
    groovy: 'Groovy',
    gradle: 'Gradle',
    hcl: 'HCL',
    terraform: 'Terraform',
    tf: 'Terraform',
    nix: 'Nix',
    vim: 'Vim script',
    elm: 'Elm',
    regex: 'Regex',
    csv: 'CSV',
    log: 'Log',
  })
);

/** A code block's language as people know it (py → Python), or null when it is not one we know. */
export function languageName(tag: string): string | null {
  const t = tag.toLowerCase();
  const id = ALIASES.get(t);
  return NAMES.get(t) ?? (id ? LANGS.get(id)!.name : null);
}

/** The pieces of `code` in language `tag` (py, js, …), or null when there are no colors for it. */
export function highlight(code: string, tag: string | undefined): Array<CodeToken> | null {
  const id = tag ? ALIASES.get(tag.toLowerCase()) : undefined;
  const lang = id ? LANGS.get(id) : undefined;
  if (!lang || !code || code.length > MAX_HIGHLIGHT) return null;
  return lang.custom ? lang.custom(code) : run(code, lang);
}

class Out {
  tokens: Array<CodeToken> = [];
  push(k: TokenKind | null, v: string) {
    if (!v) return;
    const last = this.tokens[this.tokens.length - 1];
    if (last && last.k === k) last.v += v;
    else this.tokens.push({ k, v });
  }
}

const SPACE = re('\\s+');
const WORD = re('[\\p{L}\\p{N}_]+', 'u');
const at = (rx: RegExp, code: string, i: number) => {
  rx.lastIndex = i;
  return rx.exec(code)?.[0] ?? '';
};

function run(code: string, lang: Lang): Array<CodeToken> {
  const out = new Out();
  let i = 0;
  /** the piece before (without spaces) */
  let prev = '';
  outer: while (i < code.length) {
    // spaces are never colored, and no rule starts with one
    let v = at(SPACE, code, i);
    if (v) {
      out.push(null, v);
      i += v.length;
      continue;
    }
    for (const [kind, rx, when] of lang.rules) {
      if (when && !when(code, i)) continue;
      v = at(rx, code, i);
      if (v) {
        out.push(kind === 'ident' ? classify(v, code, i + v.length, lang, prev) : kind, v);
        i += v.length;
        prev = v;
        continue outer;
      }
    }
    // nothing special: a whole word (so no rule starts in the middle of one), or one character
    v = at(WORD, code, i) || String.fromCodePoint(code.codePointAt(i)!);
    out.push(null, v);
    i += v.length;
    prev = v;
  }
  return out.tokens;
}

/** the name after these keywords is a type's (class Foo) or a function's (def foo) */
const TYPE_AFTER = words('class struct interface enum trait type record union protocol extension object typealias impl');
const FUNCTION_AFTER = words('def function fn func fun');

function classify(word: string, code: string, end: number, lang: Lang, prev: string): TokenKind | null {
  const w = lang.anyCase ? word.toLowerCase() : word;
  if (lang.keywords?.has(w)) return 'keyword';
  if (lang.literals?.has(word) || (lang.anyCase && lang.literals?.has(w))) return 'literal';
  const p = lang.anyCase ? prev.toLowerCase() : prev;
  if (lang.keywords?.has(p)) {
    if (TYPE_AFTER.has(p)) return 'type';
    if (FUNCTION_AFTER.has(p)) return 'function';
  }
  if (lang.types?.has(word) || (lang.anyCase && lang.types?.has(w))) return 'type';
  if (code[end] === '(') return lang.builtins?.has(w) ? 'builtin' : 'function';
  if (lang.builtins?.has(w)) return 'builtin';
  if (lang.capitalTypes && /^\p{Lu}/u.test(word)) return word.length > 1 && /^[\p{Lu}\p{N}_]+$/u.test(word) ? 'literal' : 'type';
  return null;
}

// ------------------------------------------------------------------------------- HTML, XML, diff

const TAG_NAME = re('[A-Za-z][\\w:.-]*');
const ATTR_NAME = re('[^\\s"\'>/=]+');
const ATTR_VALUE = re('"[^"]*"?|\'[^\']*\'?|[^\\s>"\']+');
const ENTITY = /&(?:#\d{1,7}|#x[\da-fA-F]{1,6}|\w{1,32});/g;

function markup(code: string): Array<CodeToken> {
  const out = new Out();
  const lower = code.toLowerCase();
  let i = 0;
  while (i < code.length) {
    const lt = code.indexOf('<', i);
    const textEnd = lt < 0 ? code.length : lt;
    if (textEnd > i) {
      // text, with &entities;
      const text = code.slice(i, textEnd);
      let last = 0;
      for (const m of text.matchAll(ENTITY)) {
        out.push(null, text.slice(last, m.index));
        out.push('literal', m[0]);
        last = m.index! + m[0].length;
      }
      out.push(null, text.slice(last));
      i = textEnd;
      if (i >= code.length) break;
    }
    if (code.startsWith('<!--', i)) {
      const end = code.indexOf('-->', i + 4);
      const stop = end < 0 ? code.length : end + 3;
      out.push('comment', code.slice(i, stop));
      i = stop;
      continue;
    }
    if (code.startsWith('<!', i) || code.startsWith('<?', i)) {
      const close = code.startsWith('<![CDATA[', i) ? ']]>' : code.startsWith('<?', i) ? '?>' : '>';
      const end = code.indexOf(close, i + 2);
      const stop = end < 0 ? code.length : end + close.length;
      out.push('meta', code.slice(i, stop));
      i = stop;
      continue;
    }
    const closing = code[i + 1] === '/';
    const open = closing ? '</' : '<';
    i += open.length;
    out.push(null, open);
    const name = at(TAG_NAME, code, i);
    if (!name) continue;
    out.push('tag', name);
    i += name.length;
    // attributes, up to the end of the tag
    while (i < code.length && code[i] !== '>' && !code.startsWith('/>', i)) {
      const sp = at(SPACE, code, i);
      if (sp) {
        out.push(null, sp);
        i += sp.length;
      } else if (code[i] === '=') {
        out.push(null, '=');
        i++;
        const v = at(ATTR_VALUE, code, i);
        out.push('string', v);
        i += v.length;
      } else {
        const a = at(ATTR_NAME, code, i);
        out.push(a ? 'attribute' : null, a || code[i]);
        i += a.length || 1;
      }
    }
    const end = code.startsWith('/>', i) ? '/>' : code[i] === '>' ? '>' : '';
    out.push(null, end);
    i += end.length;
    // what is inside <script> and <style>, in its own language
    const tag = name.toLowerCase();
    if (end === '>' && !closing && (tag === 'script' || tag === 'style')) {
      const close = lower.indexOf(`</${tag}`, i);
      const stop = close < 0 ? code.length : close;
      for (const t of run(code.slice(i, stop), LANGS.get(tag === 'script' ? 'javascript' : 'css')!)) out.push(t.k, t.v);
      i = stop;
    }
  }
  return out.tokens;
}

function diff(code: string): Array<CodeToken> {
  const out = new Out();
  const lines = code.split('\n');
  lines.forEach((line, n) => {
    let k: TokenKind | null = null;
    if (/^(?:\+\+\+|---|diff |index |@@)/.test(line)) k = 'meta';
    else if (line.startsWith('+') || line.startsWith('>')) k = 'inserted';
    else if (line.startsWith('-') || line.startsWith('<')) k = 'deleted';
    out.push(k, line);
    if (n < lines.length - 1) out.push(null, '\n');
  });
  return out.tokens;
}
