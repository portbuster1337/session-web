// Themes and primary colors of Session Desktop (ts/themes/constants/colors.tsx, switchTheme.tsx,
// util/theme.ts). The colors themselves are CSS variables in styles.css, per [data-theme].
import type { PrimaryColor, ThemeId } from '../client/types';

/** session-desktop COLORS.PRIMARY */
export const PRIMARY_COLORS: Array<{ id: PrimaryColor; ariaLabel: string; color: string }> = [
  { id: 'green', ariaLabel: 'Primary color green', color: '#31F196' },
  { id: 'blue', ariaLabel: 'Primary color blue', color: '#57C9FA' },
  { id: 'yellow', ariaLabel: 'Primary color yellow', color: '#FAD657' },
  { id: 'pink', ariaLabel: 'Primary color pink', color: '#FF95EF' },
  { id: 'purple', ariaLabel: 'Primary color purple', color: '#C993FF' },
  { id: 'orange', ariaLabel: 'Primary color orange', color: '#FCB159' },
  { id: 'red', ariaLabel: 'Primary color red', color: '#FF9C8E' },
];

/** session-desktop getThemeColors(): the colors of the little preview next to each theme */
export const THEMES: Array<{
  id: ThemeId;
  title: 'appearanceThemesClassicDark' | 'appearanceThemesClassicLight' | 'appearanceThemesOceanDark' | 'appearanceThemesOceanLight';
  style: { background: string; border: string; receivedBackground: string; sentBackground: string };
}> = [
  { id: 'classic-dark', title: 'appearanceThemesClassicDark', style: { background: '#000000', border: '#414141', receivedBackground: '#2D2D2D', sentBackground: '#31F196' } },
  { id: 'classic-light', title: 'appearanceThemesClassicLight', style: { background: '#FFFFFF', border: '#DFDFDF', receivedBackground: '#F0F0F0', sentBackground: '#31F196' } },
  { id: 'ocean-dark', title: 'appearanceThemesOceanDark', style: { background: '#252735', border: '#3D4A5D', receivedBackground: '#3D4A5D', sentBackground: '#57C9FA' } },
  { id: 'ocean-light', title: 'appearanceThemesOceanLight', style: { background: '#FCFFFF', border: '#5CAACC', receivedBackground: '#19345D', sentBackground: '#57C9FA' } },
];

/** session-desktop: picking a theme resets the primary color to the theme's own */
export const THEME_PRIMARY: Record<ThemeId, PrimaryColor> = {
  'classic-dark': 'green',
  'classic-light': 'green',
  'ocean-dark': 'blue',
  'ocean-light': 'blue',
};

export const isDarkTheme = (t: ThemeId) => t.endsWith('-dark');

/** session-desktop getOppositeTheme */
export const oppositeTheme = (t: ThemeId): ThemeId => (isDarkTheme(t) ? (t.replace('-dark', '-light') as ThemeId) : (t.replace('-light', '-dark') as ThemeId));

const darkQuery = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);

export function systemPrefersDark(): boolean {
  return darkQuery()?.matches ?? true;
}

/** "Auto Dark Mode": the theme of the same family that matches the system (session-desktop ensureThemeConsistency) */
export function themeForSystem(t: ThemeId, prefersDark = systemPrefersDark()): ThemeId {
  return isDarkTheme(t) === prefersDark ? t : oppositeTheme(t);
}

export function onSystemThemeChange(fn: () => void): () => void {
  const q = darkQuery();
  if (!q) return () => undefined;
  q.addEventListener('change', fn);
  return () => q.removeEventListener('change', fn);
}

export function applyTheme(theme: ThemeId, primary: PrimaryColor) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.setProperty('--accent', (PRIMARY_COLORS.find(c => c.id === primary) ?? PRIMARY_COLORS[0]).color);
  root.style.colorScheme = isDarkTheme(theme) ? 'dark' : 'light';
}

/**
 * Before an account is unlocked its settings are unknown (they are encrypted), so the lock and
 * sign-in screens follow the system: Classic Dark or Classic Light.
 */
export function applySystemTheme() {
  applyTheme(systemPrefersDark() ? 'classic-dark' : 'classic-light', 'green');
}
