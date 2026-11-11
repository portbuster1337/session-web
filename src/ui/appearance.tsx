// Settings → Appearance, like session-desktop's AppearanceSettingsPage: themes, primary color, a
// preview, and "Auto Dark Mode".
import type { SessionClient } from '../client/client';
import type { Settings } from '../client/types';
import { syncDecoySettings } from '../client/accounts';
import { Toggle } from './components';
import { useClient } from './hooks';
import { tStripped } from './strings';
import { PRIMARY_COLORS, THEMES, THEME_PRIMARY } from './theme';
import { Check } from './icons';

/** session-desktop ThemeIcon */
function ThemeIcon(props: { style: (typeof THEMES)[number]['style'] }) {
  const s = props.style;
  return (
    <svg class="theme-icon" viewBox="0 0 80 72" fill={s.background} aria-hidden="true">
      <path stroke={s.border} d="M7.5.9h64.6c3.6 0 6.5 2.9 6.5 6.5v56.9c0 3.6-2.9 6.5-6.5 6.5H7.5c-3.6 0-6.5-2.9-6.5-6.5V7.4C1 3.9 3.9.9 7.5.9z" />
      <path fill={s.receivedBackground} d="M8.7 27.9c0-3.2 2.6-5.7 5.7-5.7h30.4c3.2 0 5.7 2.6 5.7 5.7 0 3.2-2.6 5.7-5.7 5.7H14.4c-3.1.1-5.7-2.5-5.7-5.7z" />
      <path fill={s.sentBackground} d="M32.6 42.2c0-3.2 2.6-5.7 5.7-5.7h27c3.2 0 5.7 2.6 5.7 5.7 0 3.2-2.6 5.7-5.7 5.7h-27c-3.1 0-5.7-2.5-5.7-5.7z" />
    </svg>
  );
}

export function AppearanceTab(props: { client: SessionClient }) {
  const { client } = props;
  useClient(client);
  const s = client.settings;
  const set = (patch: Partial<Settings>) => {
    client.updateSettings(patch);
    // a decoy account opened instead of this one should look the same
    void syncDecoySettings(client, patch).catch(() => undefined);
  };
  return (
    <div>
      <section class="settings-section">
        <h3>{tStripped('appearanceThemes')}</h3>
        <div class="theme-list" role="radiogroup" aria-label={tStripped('appearanceThemes')}>
          {THEMES.map(th => (
            <label class="theme-row" key={th.id} data-testid={`${th.id}-themes-settings-menu-item`}>
              <ThemeIcon style={th.style} />
              <span class="grow theme-name">{tStripped(th.title)}</span>
              <input type="radio" name="theme" checked={s.theme === th.id} onChange={() => set({ theme: th.id, primaryColor: THEME_PRIMARY[th.id] })} />
            </label>
          ))}
        </div>
      </section>
      <section class="settings-section">
        <h3>{tStripped('appearancePrimaryColor')}</h3>
        <div class="color-dots" role="radiogroup" aria-label={tStripped('appearancePrimaryColor')}>
          {PRIMARY_COLORS.map(c => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={s.primaryColor === c.id}
              aria-label={c.ariaLabel}
              class={`color-dot ${s.primaryColor === c.id ? 'selected' : ''}`}
              style={{ background: c.color }}
              onClick={() => set({ primaryColor: c.id })}
            >
              {s.primaryColor === c.id && <Check size={18} />}
            </button>
          ))}
        </div>
      </section>
      <section class="settings-section">
        <h3>{tStripped('themePreview')}</h3>
        <div class="theme-preview" aria-hidden="true">
          <div class="msg-row in">
            <div class="bubble">{tStripped('appearancePreview1')}</div>
          </div>
          <div class="msg-row out">
            <div class="bubble">{tStripped('appearancePreview2')}</div>
          </div>
          <div class="msg-row in">
            <div class="bubble">{tStripped('appearancePreview3')}</div>
          </div>
        </div>
      </section>
      <section class="settings-section" data-testid="text-formatting">
        <h3>Text formatting</h3>
        <Toggle
          label="Show formatting in messages"
          hint="**bold**, *italic*, ~~strikethrough~~, `code`, ```code blocks```, > quotes and - lists. Messages are sent as typed: the official apps show the characters as they are."
          checked={s.formatting}
          onChange={v => set({ formatting: v })}
        />
      </section>
      <section class="settings-section" data-testid="auto-dark-mode">
        <h3>{tStripped('darkMode')}</h3>
        <Toggle label={tStripped('appearanceAutoDarkMode')} hint={tStripped('followSystemSettings')} checked={s.followSystemTheme} onChange={v => set({ followSystemTheme: v })} />
      </section>
    </div>
  );
}
