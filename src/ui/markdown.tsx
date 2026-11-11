// Shows a text message with its Markdown formatting (core/markdown.ts). Everything is built as
// elements from the parsed tree: text is only ever text, never HTML.
import { useState } from 'preact/hooks';
import { Fragment, type ComponentChildren } from 'preact';
import { parseMarkdown, plainBlocks, type Block, type Inline } from '../core/markdown';
import { Confirm } from './components';
import { t } from './strings';

function InlineNodes(props: { nodes: Array<Inline>; onLink: (href: string) => void }): ComponentChildren {
  return props.nodes.map((n, i) => {
    switch (n.t) {
      case 'text':
        return n.v;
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
            <InlineNodes nodes={n.c} onLink={props.onLink} />
          </strong>
        );
      case 'em':
        return (
          <em key={i}>
            <InlineNodes nodes={n.c} onLink={props.onLink} />
          </em>
        );
      case 'del':
        return (
          <del key={i}>
            <InlineNodes nodes={n.c} onLink={props.onLink} />
          </del>
        );
    }
  });
}

function Blocks(props: { blocks: Array<Block>; onLink: (href: string) => void }): ComponentChildren {
  return props.blocks.map((b, i) => {
    switch (b.t) {
      case 'para':
        return (
          <p key={i} class="md-p">
            {b.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <InlineNodes nodes={line} onLink={props.onLink} />
              </Fragment>
            ))}
          </p>
        );
      case 'pre':
        return (
          <pre key={i} class="md-pre">
            <code>{b.v}</code>
          </pre>
        );
      case 'quote':
        return (
          <blockquote key={i} class="md-quote">
            <Blocks blocks={b.c} onLink={props.onLink} />
          </blockquote>
        );
      case 'list': {
        const items = b.items.map((it, j) => (
          <li key={j}>
            <Blocks blocks={it.c} onLink={props.onLink} />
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
export function MessageText(props: { text: string; formatting?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const blocks = props.formatting === false ? plainBlocks(props.text) : parseMarkdown(props.text);
  return (
    <>
      <div class="body-text md" data-testid="message-text">
        <Blocks blocks={blocks} onLink={setUrl} />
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
