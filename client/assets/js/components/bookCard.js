import { api } from '../core/api.js';
import { bdi, el, svgEl } from '../core/dom.js';
import { catName, errorMessage, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import { showToast } from '../core/ui.js';

const COVER_PALETTES = [
  ['#922f28', '#ffd7ad'],
  ['#245950', '#f8dfae'],
  ['#333752', '#f6c67a'],
  ['#e4b062', '#4f1f06'],
  ['#b54623', '#fff1d2'],
  ['#4b5e3d', '#f7e6bd'],
  ['#7a5a38', '#fff2cc'],
  ['#ead4b0', '#571904'],
];

function coverOrnamentSvg(bookId) {
  const variant = Number(bookId || 1) % 4;
  const svg = svgEl('svg', {
    viewBox: '0 0 180 78',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.3',
    class: 'cover-ornament',
    'aria-hidden': 'true',
  });

  if (variant === 1) {
    svg.appendChild(svgEl('path', { d: 'M14 39Q90 -28 166 39Q90 106 14 39Z' }));
    svg.appendChild(svgEl('circle', { cx: '90', cy: '39', r: '23' }));
    svg.appendChild(svgEl('circle', { cx: '90', cy: '39', r: '12', fill: 'currentColor' }));
  } else if (variant === 2) {
    for (let i = 0; i < 5; i++) {
      const x = 22 + i * 28;
      svg.appendChild(svgEl('path', { d: `M${x} 70V30a13 13 0 0 1 26 0v40Z` }));
    }
    svg.appendChild(svgEl('path', { d: 'M14 73h152' }));
  } else if (variant === 3) {
    for (const r of [14, 24, 33]) {
      svg.appendChild(
        svgEl('ellipse', {
          cx: '90',
          cy: '39',
          rx: String(r * 1.9),
          ry: String(r),
          transform: `rotate(${r * 3} 90 39)`,
        })
      );
    }
    svg.appendChild(svgEl('circle', { cx: '90', cy: '39', r: '7', fill: 'currentColor' }));
  } else {
    svg.appendChild(svgEl('path', { d: 'M14 68 60 18l34 35 20-24 52 39Z' }));
    svg.appendChild(svgEl('circle', { cx: '112', cy: '15', r: '9' }));
    svg.appendChild(svgEl('path', { d: 'M14 74h152' }));
  }
  return svg;
}

export function bookCoverEl(book) {
  const idx = Math.abs(Number(book.id || 1) - 1) % COVER_PALETTES.length;
  const [bg, fg] = COVER_PALETTES[idx];

  const isLongTitle = String(book.title || '').length > 22;
  const fallbackPaper = () =>
    el(
      'div',
      {
        className: 'cover-paper',
        role: 'img',
        'aria-label': `Cover of ${book.title}`,
      },
      el('span', { className: 'cover-edition' }, 'THE READING NOOK'),
      el(
        'strong',
        { className: `cover-title ${isLongTitle ? 'cover-title-long' : ''}` },
        bdi(book.title)
      ),
      coverOrnamentSvg(book.id),
      el('span', { className: 'cover-author' }, bdi(book.author))
    );

  const wrapper = el('div', {
    className: 'book-cover',
    style: { background: bg, color: fg },
  });

  if (book.coverUrl) {
    const img = el('img', {
      src: book.coverUrl,
      alt: `Cover of ${book.title}`,
      loading: 'lazy',
      onError: () => {
        img.remove();
        wrapper.appendChild(fallbackPaper());
      },
    });
    wrapper.appendChild(img);
  } else {
    wrapper.appendChild(fallbackPaper());
  }

  return wrapper;
}

export function availabilityBadgeEl(book) {
  const avail = Number(book.availableCopies ?? 0);
  const total = Number(book.totalCopies ?? 0);
  const cls = avail > 1 ? 'avail-ok' : avail === 1 ? 'avail-low' : 'avail-none';
  const label =
    avail <= 0
      ? t('book.unavailable')
      : avail === 1
        ? t('book.oneLeft')
        : t('book.available', { n: avail, total });

  return el('span', { className: `status-badge ${cls}` }, el('span', { className: 'status-dot' }), label);
}

export function statusBadgeEl(status) {
  return el(
    'span',
    { className: `status-badge ${status}` },
    el('span', { className: 'status-dot' }),
    t(`status.${status}`)
  );
}

export function bookCardEl(book, { user = null, onFavChange = null } = {}) {
  const isMember = user?.role === 'user';
  let favState = Boolean(book.isFavorite);

  const favBtn = isMember
    ? el(
        'button',
        {
          type: 'button',
          className: 'icon-btn fav-float-btn',
          'aria-label': `${t('book.addFav')}: ${book.title}`,
          'aria-pressed': String(favState),
          onClick: async (e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
              if (favState) {
                await api.del(`/favorites/${book.id}`);
                favState = false;
                showToast(t('fav.removed'));
              } else {
                await api.post(`/favorites/${book.id}`);
                favState = true;
                showToast(t('fav.added'));
              }
              favBtn.setAttribute('aria-pressed', String(favState));
              favBtn.replaceChildren(icon('heart', { filled: favState, size: 18 }));
              onFavChange?.(book, favState);
            } catch (err) {
              showToast(errorMessage(err), { type: 'error' });
            }
          },
        },
        icon('heart', { filled: favState, size: 18 })
      )
    : null;

  const detailHref = `/book?id=${book.id}`;

  return el(
    'article',
    { className: 'book-card' },
    el(
      'div',
      { className: 'cover-stage' },
      el('a', { href: detailHref, className: 'cover-link' }, bookCoverEl(book)),
      book.isFeatured ? el('span', { className: 'featured-pill' }, `★ ${t('book.featured')}`) : null,
      favBtn
    ),
    el(
      'div',
      { className: 'book-body' },
      availabilityBadgeEl(book),
      el('h3', {}, el('a', { href: detailHref }, bdi(book.title))),
      el('p', { className: 'book-author' }, bdi(book.author)),
      book.category
        ? el(
            'a',
            { href: `/books?category=${book.category.id}`, className: 'cat-chip' },
            catName(book.category)
          )
        : null
    )
  );
}
