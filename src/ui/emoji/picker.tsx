// The emoji picker (like Session Desktop's, which is emoji-mart): search, categories, recently used
// first, skin tones and a preview of the emoji under the pointer. For reactions and the composer.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Popover, Spinner, type Anchor } from '../components';
import { Apple, Clock, Flag, Heart, Leaf, Lightbulb, Plane, Plus, Search, Smile, Volleyball } from '../icons';
import { CATEGORY_NAMES, SKIN_TONES, loadEmojiData, searchEmojis, supportedEmojiVersion, withSkinTone, type EmojiData, type EmojiEntry } from './emoji';

const CATEGORY_ICONS: Record<string, (props: { size?: number }) => ComponentChildren> = {
  frequent: Clock,
  people: Smile,
  nature: Leaf,
  foods: Apple,
  activity: Volleyball,
  places: Plane,
  objects: Lightbulb,
  symbols: Heart,
  flags: Flag,
};
const COLUMNS = 9;
/** the hand that shows the skin tone choice */
const HAND: EmojiEntry = ['\u270B', 'Raised Hand', '', 1, 1];

type Shown = { emoji: string; name: string };

export function EmojiPicker(props: {
  anchor: Anchor;
  /** recently used emojis, shown first */
  recent: Array<string>;
  skinTone: number;
  onSkinTone: (tone: number) => void;
  onPick: (emoji: string) => void;
  onClose: () => void;
  label?: string;
}) {
  const [data, setData] = useState<EmojiData | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('frequent');
  const [preview, setPreview] = useState<Shown | null>(null);
  const [tones, setTones] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const maxVersion = useMemo(() => supportedEmojiVersion(), []);

  useEffect(() => {
    let alive = true;
    loadEmojiData().then(
      d => alive && setData(d),
      () => alive && setFailed(true)
    );
    return () => {
      alive = false;
    };
  }, []);

  /** every emoji (also in each skin tone) and its name */
  const names = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of data?.emojis ?? []) {
      m.set(e[0], e[1]);
      if (e[4]) for (let t = 1; t <= 5; t++) m.set(withSkinTone(e, t), e[1]);
    }
    return m;
  }, [data]);

  const sections = useMemo(() => {
    if (!data) return [];
    const out: Array<{ id: string; items: Array<Shown> }> = [];
    const recent = props.recent.filter(e => names.has(e)).map(e => ({ emoji: e, name: names.get(e)! }));
    if (recent.length) out.push({ id: 'frequent', items: recent });
    for (const [id, list] of data.categories) {
      const items = list
        .map(i => data.emojis[i])
        .filter(e => e[3] <= maxVersion)
        .map(e => ({ emoji: withSkinTone(e, props.skinTone), name: e[1] }));
      out.push({ id, items });
    }
    return out;
  }, [data, names, props.recent.join(' '), props.skinTone, maxVersion]);

  const results = useMemo(
    () => (data && query.trim() ? searchEmojis(data, query, maxVersion).map(e => ({ emoji: withSkinTone(e, props.skinTone), name: e[1] })) : null),
    [data, query, props.skinTone, maxVersion]
  );

  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [query]);

  const pick = (emoji: string) => {
    props.onPick(emoji);
    props.onClose();
  };

  const onScroll = () => {
    const el = scroller.current;
    if (!el || results) return;
    let current = sections[0]?.id ?? 'frequent';
    for (const s of el.querySelectorAll<HTMLElement>('section[data-cat]')) if (s.offsetTop <= el.scrollTop + 8) current = s.dataset.cat!;
    if (current !== active) setActive(current);
  };

  const jump = (id: string) => {
    setQuery('');
    setActive(id);
    requestAnimationFrame(() => {
      const el = scroller.current;
      const s = el?.querySelector<HTMLElement>(`section[data-cat="${id}"]`);
      if (el && s) el.scrollTop = s.offsetTop;
    });
  };

  /** arrow keys move between emojis (rows of COLUMNS) */
  const onGridKey = (e: KeyboardEvent) => {
    const all = [...(scroller.current?.querySelectorAll<HTMLElement>('button[data-emoji]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = at + step;
    if (next < 0) return search.current?.focus();
    all[Math.min(next, all.length - 1)]?.focus();
  };

  const grid = (items: Array<Shown>) => (
    <div class="ep-grid">
      {items.map(it => (
        <button key={it.emoji} type="button" class="ep-emoji" data-emoji={it.emoji} title={it.name} aria-label={it.name}>
          {it.emoji}
        </button>
      ))}
    </div>
  );

  // one handler for all emoji buttons (there are almost 2000)
  const target = (e: Event) => (e.target as HTMLElement | null)?.closest<HTMLElement>('button[data-emoji]');
  const shown = preview ?? (results?.[0] ? results[0] : null);

  return (
    <Popover anchor={props.anchor} onClose={props.onClose} class="emoji-picker" role="dialog" label={props.label ?? 'Emoji picker'} testId="emoji-picker" focus="input">
      <div class="ep-top">
        <label class="ep-search">
          <Search size={16} />
          <input
            ref={search}
            type="search"
            placeholder="Search"
            aria-label="Search emojis"
            value={query}
            data-testid="emoji-search"
            onInput={e => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && results?.[0]) {
                e.preventDefault();
                pick(results[0].emoji);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                scroller.current?.querySelector<HTMLElement>('button[data-emoji]')?.focus();
              }
            }}
          />
        </label>
        <div class="ep-tones">
          <button type="button" class="ep-tone-btn" title="Choose default skin tone" aria-label="Choose default skin tone" aria-expanded={tones} onClick={() => setTones(!tones)} data-testid="emoji-skin-tone">
            {withSkinTone(HAND, props.skinTone)}
          </button>
          {tones && (
            <div class="ep-tone-list" role="listbox" aria-label="Skin tones">
              {SKIN_TONES.map((name, t) => (
                <button
                  key={t}
                  type="button"
                  role="option"
                  aria-selected={t === props.skinTone}
                  class={t === props.skinTone ? 'selected' : ''}
                  title={name}
                  aria-label={name}
                  onClick={() => {
                    props.onSkinTone(t);
                    setTones(false);
                  }}
                >
                  {withSkinTone(HAND, t)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <nav class="ep-tabs" aria-label="Emoji categories">
        {sections.map(s => {
          const Icon = CATEGORY_ICONS[s.id] ?? Smile;
          return (
            <button key={s.id} type="button" class={!results && active === s.id ? 'active' : ''} title={CATEGORY_NAMES[s.id]} aria-label={CATEGORY_NAMES[s.id]} onClick={() => jump(s.id)}>
              <Icon size={18} />
            </button>
          );
        })}
      </nav>
      <div
        class="ep-scroll"
        ref={scroller}
        onScroll={onScroll}
        onKeyDown={onGridKey}
        onClick={e => {
          const b = target(e);
          if (b) pick(b.dataset.emoji!);
        }}
        onMouseOver={e => {
          const b = target(e);
          if (b) setPreview({ emoji: b.dataset.emoji!, name: b.title });
        }}
        onFocusIn={e => {
          const b = target(e);
          if (b) setPreview({ emoji: b.dataset.emoji!, name: b.title });
        }}
      >
        {!data && !failed && (
          <div class="ep-empty">
            <Spinner small />
          </div>
        )}
        {failed && <div class="ep-empty muted">The emojis could not be loaded</div>}
        {results ? (
          <section>
            <h4>Search Results</h4>
            {results.length ? grid(results) : <div class="ep-empty muted">No emoji found</div>}
          </section>
        ) : (
          sections.map(s => (
            <section key={s.id} data-cat={s.id}>
              <h4>{CATEGORY_NAMES[s.id]}</h4>
              {grid(s.items)}
            </section>
          ))
        )}
      </div>
      <div class="ep-preview" aria-live="polite">
        {shown ? (
          <>
            <span class="ep-preview-emoji">{shown.emoji}</span>
            <span class="ep-preview-name">{shown.name}</span>
          </>
        ) : (
          <span class="muted">Pick an emoji…</span>
        )}
      </div>
    </Popover>
  );
}

/** The recently used reactions and a button for all the others (session-desktop MessageReactBar). */
export function ReactionBar(props: { recent: Array<string>; onPick: (emoji: string) => void; onMore: (anchor: Anchor) => void }) {
  return (
    <div class="quick-reacts" data-testid="reaction-bar">
      {props.recent.map(e => (
        <button key={e} type="button" onClick={() => props.onPick(e)} aria-label={`React with ${e}`}>
          {e}
        </button>
      ))}
      <button
        type="button"
        class="more-reacts"
        aria-label="More reactions"
        title="More reactions"
        data-testid="reaction-emoji-panel-button"
        onClick={e => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          props.onMore({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }}
      >
        <Plus size={18} />
      </button>
    </div>
  );
}
