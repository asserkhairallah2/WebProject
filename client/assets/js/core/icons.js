import { el, svgEl } from './dom.js';
import { isRtl, t } from './i18n.js';

const ICON_PATHS = {
  search: 'M21 21l-4.35-4.35M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  moon: 'M20.35 15.35A8.5 8.5 0 0 1 8.65 3.65a9 9 0 1 0 11.7 11.7Z',
  book: 'M12 6v14M3 5c3.5-1 6.5 0 9 2 2.5-2 5.5-3 9-2v14c-3.5-1-6.5 0-9 2-2.5-2-5.5-3-9-2V5Z',
  users:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm3-3.87a4 4 0 0 1 0 7.75',
  grid: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z',
  arrow: 'M2 12h18m-5-7 7 7-7 7',
  arrowRtl: 'M22 12H4m5-7-7 7 7 7',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  heart:
    'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9m-4.27 13a2 2 0 0 1-3.46 0',
  menu: 'M3 6h18M3 12h18M3 18h18',
  clock: 'M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  spark: 'm12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2Z',
  code: 'm8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18',
  leaf: 'M20 4C7 2 3 10 6.5 16.5S20 19 20 4ZM4 20l10-10',
  globe:
    'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z',
  check: 'm4 12 5 5L20 6',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z',
  trash: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14Z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.5 7.5 0 0 0-.1-1l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1l-.4-2.6h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L4.7 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5-2.1-1.6c.1-.3.1-.7.1-1Z',
  chart: 'M18 20V10M12 20V4M6 20v-6',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Zm11 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeOff:
    'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22',
  alert:
    'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0ZM12 9v4m0 4h.01',
};

const DIRECTIONAL_ICONS = new Set(['arrow', 'left', 'right']);

export function icon(name, { filled = false, size = 20, className = '' } = {}) {
  let resolvedName = name;
  if (isRtl()) {
    if (name === 'arrow') resolvedName = 'arrowRtl';
    else if (name === 'left') resolvedName = 'right';
    else if (name === 'right') resolvedName = 'left';
  }
  const pathNode = svgEl('path', { d: ICON_PATHS[resolvedName] || ICON_PATHS.book });

  return svgEl(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: filled ? 'currentColor' : 'none',
      stroke: 'currentColor',
      'stroke-width': '1.9',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: className || undefined,
    },
    pathNode
  );
}

export function passwordFieldWrap(inputEl) {
  let visible = false;
  const btn = el(
    'button',
    {
      type: 'button',
      className: 'password-toggle',
      'aria-label': t('auth.showPassword'),
      onClick: () => {
        visible = !visible;
        inputEl.type = visible ? 'text' : 'password';
        btn.setAttribute('aria-label', visible ? t('auth.hidePassword') : t('auth.showPassword'));
        btn.replaceChildren(icon(visible ? 'eyeOff' : 'eye', { size: 18 }));
      },
    },
    icon('eye', { size: 18 })
  );
  return el('div', { className: 'password-wrap' }, inputEl, btn);
}

export function brandMarkEl({ forceDark = false, className = 'brand-mark' } = {}) {
  const cls = [className, forceDark ? 'force-dark' : ''].filter(Boolean).join(' ');
  return el(
    'span',
    { className: cls, 'aria-hidden': 'true' },
    el('img', { src: '/assets/img/logo.png', alt: '', className: 'logo-light-img' }),
    el('img', { src: '/assets/img/logo-dark.png', alt: '', className: 'logo-dark-img' })
  );
}

export function brandLogoLink({ href = '/', forceDark = false } = {}) {
  return el(
    'a',
    { href, className: 'brand-logo' },
    brandMarkEl({ forceDark }),
    el('span', { className: 'wordmark' }, t('brand.part1'), ' ', el('em', {}, t('brand.part2')))
  );
}
