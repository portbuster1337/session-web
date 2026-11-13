// Shows a text message with its Markdown formatting (core/markdown.ts). Everything is built as
// elements from the parsed tree: text is only ever text, never HTML.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Fragment, type ComponentChildren } from 'preact';
import { parseMarkdown, plainBlocks, type Block, type Inline } from '../core/markdown';
import { highlight, languageName } from '../core/highlight';
import { Confirm, toast } from './components';
import { Check, Copy } from './icons';
import { t } from './strings';
import { copyText } from './util';

/** A code block: the language (when one is written after the backticks), a button that copies the code, and the code with colors. */
function CodeBlock(props: { code: string; lang?: string }) {
  const tokens = useMemo(() => highlight(props.code, props.lang), [props.code, props.lang]);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (e: MouseEvent) => {
    e.stopPropagation();
    void copyText(props.code).then(ok => {
      if (!ok) return toast('Could not copy the code', 'error');
      setCopied(true);
      toast('Copied');
    });
  };
  return (
    <div class="md-codeblock" data-testid="code-block">
      <div class="md-code-head">
        <span class="md-code-lang" data-testid="code-language">
          {props.lang ? (languageName(props.lang) ?? props.lang) : ''}
        </span>
        <button type="button" class={`md-copy ${copied ? 'done' : ''}`} title="Copy code" aria-label="Copy code" onClick={copy} data-testid="copy-code">
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre class="md-pre" dir="ltr">
        <code>{tokens ? tokens.map((tok, i) => (tok.k ? <span key={i} class={`tok-${tok.k}`}>{tok.v}</span> : tok.v)) : props.code}</code>
      </pre>
    </div>
  );
}

/** how a mention (@ and an Account or blinded ID) is shown: a name, and whether it is us */
export type MentionFn = (id: string) => { name: string; me: boolean; suffix?: string };

const MENTIONS = /@((?:[01]5)?[0-9a-fA-F]{64})(?![0-9a-fA-F])/g;

/** session-desktop AddMentions / Mention: "@Name", and "@You" highlighted */
function TextWithMentions(props: { text: string; mention?: MentionFn }): ComponentChildren {
  const { text, mention } = props;
  if (!mention || !text.includes('@')) return text;
  const out: Array<ComponentChildren> = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(MENTIONS)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const r = mention(m[1]);
    out.push(
      <span key={k++} class={`mention ${r.me ? 'me' : ''}`} title={m[1]} data-testid="mention">
        @{r.name}
        {r.suffix ? ` ${r.suffix}` : ''}
      </span>
    );
    last = m.index! + m[0].length;
  }
  if (!k) return text;
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function InlineNodes(props: { nodes: Array<Inline>; onLink: (href: string) => void; mention?: MentionFn }): ComponentChildren {
  return props.nodes.map((n, i) => {
    switch (n.t) {
      case 'text':
        return props.mention ? <TextWithMentions key={i} text={n.v} mention={props.mention} /> : n.v;
      case 'link':
        return (
          <a
            key={i}
            href={n.href}
            rel="noopener noreferrer nofollow"
            onClick={e => {
              e.preventDefault();
              e.stopPropagation();
              props.onLink(n.href);
            }}
          >
            {n.v}
          </a>
        );
      case 'code':
        return (
          <code key={i} class="md-code">
            {n.v}
          </code>
        );
      case 'strong':
        return (
          <strong key={i}>
            <InlineNodes nodes={n.c} onLink={props.onLink} mention={props.mention} />
          </strong>
        );
      case 'em':
        return (
          <em key={i}>
            <InlineNodes nodes={n.c} onLink={props.onLink} mention={props.mention} />
          </em>
        );
      case 'del':
        return (
          <del key={i}>
            <InlineNodes nodes={n.c} onLink={props.onLink} mention={props.mention} />
          </del>
        );
    }
  });
}

function Blocks(props: { blocks: Array<Block>; onLink: (href: string) => void; mention?: MentionFn }): ComponentChildren {
  return props.blocks.map((b, i) => {
    switch (b.t) {
      case 'para':
        return (
          <p key={i} class="md-p">
            {b.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <InlineNodes nodes={line} onLink={props.onLink} mention={props.mention} />
              </Fragment>
            ))}
          </p>
        );
      case 'pre':
        return <CodeBlock key={i} code={b.v} lang={b.lang} />;
      case 'quote':
        return (
          <blockquote key={i} class="md-quote">
            <Blocks blocks={b.c} onLink={props.onLink} mention={props.mention} />
          </blockquote>
        );
      case 'list': {
        const items = b.items.map((it, j) => (
          <li key={j}>
            <Blocks blocks={it.c} onLink={props.onLink} mention={props.mention} />
          </li>
        ));
        return b.ordered ? (
          <ol key={i} class="md-list" start={b.items[0]?.n ?? 1}>
            {items}
          </ol>
        ) : (
          <ul key={i} class="md-list">
            {items}
          </ul>
        );
      }
    }
  });
}

/** A message's text: formatted (unless turned off), with links that open only after confirming. */
export function MessageText(props: { text: string; formatting?: boolean; mention?: MentionFn }) {
  const [url, setUrl] = useState<string | null>(null);
  const blocks = useMemo(() => (props.formatting === false ? plainBlocks(props.text) : parseMarkdown(props.text)), [props.text, props.formatting]);
  return (
    <>
      <div class="body-text md" data-testid="message-text">
        <Blocks blocks={blocks} onLink={setUrl} mention={props.mention} />
      </div>
      {url && (
        <Confirm
          title="Open URL"
          text={
            <>
              {t('urlOpenDescription', { url })}
              <br />
              <br />
              <small>Websites are not reached through the Session network: the site will see your IP address.</small>
            </>
          }
          confirm="Open"
          onClose={() => setUrl(null)}
          onConfirm={() => window.open(url, '_blank', 'noopener,noreferrer')}
        />
      )}
    </>
  );
}
