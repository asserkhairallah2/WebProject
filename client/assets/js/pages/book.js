import {
  availabilityBadgeEl,
  bookCardEl,
  bookCoverEl,
} from '../components/bookCard.js';
import { borrowingRowEl } from '../components/borrowingRow.js';
import { bootstrapShell } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { bdi, el } from '../core/dom.js';
import { catName, errorMessage, formatCount, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import {
  closeModal,
  emptyStateEl,
  openModal,
  renderInto,
  showToast,
  skeletonGridEl,
} from '../core/ui.js';

bootstrapShell({
  activePath: '/books',
  renderPage: async ({ user }) => {
    const main = document.getElementById('main');
    const bookId = Number(new URLSearchParams(window.location.search).get('id'));
    if (!Number.isInteger(bookId) || bookId <= 0) {
      setPageTitle('common.notFound');
      renderInto(
        main,
        el(
          'div',
          { className: 'wrap page-shell' },
          emptyStateEl(t('common.notFound'), el('a', { href: '/books', className: 'btn btn-primary' }, t('book.allBooks')))
        )
      );
      return;
    }

    async function loadAndRender() {
      try {
        const res = await api.get(`/books/${bookId}`);
        const b = res?.data;
        setPageTitle(b.title, true);

        let isFav = Boolean(b.isFavorite);
        const favBtn =
          user?.role === 'user'
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-outline',
                  style: { width: '100%', marginTop: '14px' },
                  'aria-pressed': String(isFav),
                  onClick: async () => {
                    try {
                      if (isFav) {
                        await api.del(`/favorites/${b.id}`);
                        isFav = false;
                        showToast(t('fav.removed'));
                      } else {
                        await api.post(`/favorites/${b.id}`);
                        isFav = true;
                        showToast(t('fav.added'));
                      }
                      favBtn.setAttribute('aria-pressed', String(isFav));
                      favBtn.replaceChildren(
                        icon('heart', { filled: isFav, size: 18 }),
                        isFav ? t('book.savedFav') : t('book.addFav')
                      );
                    } catch (err) {
                      showToast(errorMessage(err), { type: 'error' });
                    }
                  },
                },
                icon('heart', { filled: isFav, size: 18 }),
                isFav ? t('book.savedFav') : t('book.addFav')
              )
            : null;

        // Primary action area (all 7 states)
        let actionArea;
        if (!user) {
          actionArea = el(
            'div',
            { className: 'actions-row' },
            el(
              'button',
              { type: 'button', className: 'btn btn-primary btn-lg', onClick: () => redirectToLogin() },
              t('book.loginToBorrow')
            )
          );
        } else if (user.role !== 'user') {
          actionArea = el(
            'div',
            { className: 'inline-alert info' },
            el('span', {}, t('book.staffNote')),
            el('a', { href: '/admin/books', className: 'btn btn-outline btn-sm' }, t('book.editBook'))
          );
        } else if (b.activeRequest) {
          actionArea = borrowingRowEl(
            {
              ...b.activeRequest,
              book: { id: b.id, title: b.title, author: b.author, coverUrl: b.coverUrl },
            },
            { isAdmin: false, onChanged: loadAndRender }
          );
        } else if (b.canBorrow) {
          actionArea = el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary btn-lg',
              onClick: () => openBorrowModal(b, loadAndRender),
            },
            t('book.borrow')
          );
        } else {
          const alertText =
            b.reason === 'HAS_OVERDUE'
              ? t('errors.HAS_OVERDUE')
              : b.reason === 'BORROW_LIMIT_REACHED'
                ? t('errors.BORROW_LIMIT_REACHED', { max: b.maxActiveBorrowings || 3 })
                : t('errors.BOOK_UNAVAILABLE');

          actionArea = el(
            'div',
            { className: 'stack' },
            el(
              'button',
              { type: 'button', className: 'btn btn-primary btn-lg', disabled: true },
              b.availableCopies < 1 ? t('book.currentlyUnavailable') : t('book.borrow')
            ),
            el(
              'div',
              { className: `inline-alert ${b.reason === 'BOOK_UNAVAILABLE' ? 'warning' : ''}` },
              el('span', {}, alertText),
              b.reason !== 'BOOK_UNAVAILABLE'
                ? el('a', { href: '/my-borrowings', className: 'text-link' }, t('book.viewMyBorrowings'))
                : null
            )
          );
        }

        const specs = [
          [t('filter.category'), catName(b.category)],
          [t('book.year'), b.publishYear || '—'],
          [t('book.publisher'), b.publisher || '—'],
          [t('book.pages'), b.pages || '—'],
          [t('book.isbn'), b.isbn || '—'],
          [t('book.language'), (b.language || 'en').toUpperCase()],
          [t('book.shelf'), b.shelfLocation || '—'],
        ];

        const visualCount = Math.min(8, Math.max(1, b.totalCopies));

        renderInto(
          main,
          el(
            'div',
            { className: 'wrap page-shell' },
            el(
              'nav',
              { className: 'breadcrumb', 'aria-label': 'Breadcrumb' },
              el('a', { href: '/' }, t('nav.home')),
              icon('right', { size: 15 }),
              el('a', { href: '/books' }, t('nav.books')),
              icon('right', { size: 15 }),
              el('a', { href: `/books?category=${b.category.id}` }, catName(b.category))
            ),
            el(
              'div',
              { className: 'detail-grid' },
              el('div', { className: 'detail-cover-col' }, bookCoverEl(b), favBtn),
              el(
                'div',
                {},
                el(
                  'div',
                  { className: 'actions-row', style: { marginBottom: '10px' } },
                  el(
                    'a',
                    { href: `/books?category=${b.category.id}`, className: 'cat-chip' },
                    catName(b.category)
                  ),
                  b.isFeatured ? el('span', { className: 'cat-chip' }, `★ ${t('book.featured')}`) : null
                ),
                el('h1', {}, bdi(b.title)),
                el('p', { className: 'detail-author' }, bdi(b.author)),
                el(
                  'div',
                  { className: 'availability-card' },
                  el(
                    'div',
                    { className: 'stack', style: { gap: '6px' } },
                    availabilityBadgeEl(b),
                    el(
                      'small',
                      { style: { color: 'var(--color-text-muted)' } },
                      `${t('book.shelf')}: ${b.shelfLocation || '—'}`
                    )
                  ),
                  el(
                    'div',
                    { className: 'copies-visual', 'aria-hidden': 'true' },
                    Array.from({ length: visualCount }, (_, i) =>
                      icon('book', {
                        filled: i < b.availableCopies,
                        size: 20,
                        className: i < b.availableCopies ? '' : 'copy-empty',
                      })
                    )
                  )
                ),
                actionArea,
                el('h2', { style: { marginTop: '28px', marginBottom: '10px' } }, t('book.about')),
                el('p', { style: { lineHeight: '1.7', maxWidth: '66ch' } }, bdi(b.description || '—')),
                el(
                  'dl',
                  { className: 'specs-grid' },
                  specs.map(([label, val]) =>
                    el('div', { className: 'spec-item' }, el('dt', {}, label), el('dd', {}, bdi(String(val))))
                  )
                )
              )
            ),
            b.relatedBooks?.length
              ? el(
                  'section',
                  { className: 'block-section', style: { paddingBottom: '0' } },
                  el(
                    'div',
                    { className: 'section-head' },
                    el(
                      'div',
                      {},
                      el('div', { className: 'eyebrow' }, icon('leaf', { size: 15 }), t('book.keepExploring')),
                      el('h2', {}, t('book.moreInCategory'))
                    )
                  ),
                  el(
                    'div',
                    { className: 'book-grid' },
                    b.relatedBooks.map((rb) => bookCardEl(rb, { user }))
                  )
                )
              : null
          )
        );
      } catch (err) {
        setPageTitle('common.notFound');
        renderInto(
          main,
          el(
            'div',
            { className: 'wrap page-shell' },
            emptyStateEl(
              errorMessage(err),
              el('a', { href: '/books', className: 'btn btn-primary' }, t('book.allBooks'))
            )
          )
        );
      }
    }

    renderInto(main, el('div', { className: 'wrap page-shell' }, skeletonGridEl(4)));
    await loadAndRender();
  },
});

function openBorrowModal(book, onSuccess) {
  const options = book.borrowDurationOptions?.length ? book.borrowDurationOptions : [7, 14, 21];
  const defaultDays = options.includes(14) ? 14 : options[0];

  openModal({
    title: t('borrow.choosePeriod'),
    maxWidth: 480,
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const durationDays = Number(fd.get('durationDays'));
      try {
        await api.post('/borrowings', { bookId: book.id, durationDays });
        closeModal();
        showToast(t('borrow.sentToast'));
        await onSuccess?.();
      } catch (err) {
        showToast(errorMessage(err), { type: 'error' });
      }
    },
    content: [
      el('h3', {}, bdi(book.title)),
      el(
        'div',
        { className: 'duration-grid' },
        options.map((n) =>
          el(
            'label',
            { className: 'duration-option' },
            el('input', {
              type: 'radio',
              name: 'durationDays',
              value: String(n),
              checked: n === defaultDays,
            }),
            el('span', {}, formatCount('days', n))
          )
        )
      ),
      el(
        'ul',
        { className: 'info-bullets' },
        el('li', {}, t('borrow.ruleReview')),
        el('li', {}, t('borrow.rulePickup', { n: book.pickupDeadlineDays || 3 })),
        el('li', {}, t('borrow.ruleStart')),
        el('li', {}, t('borrow.ruleFree'))
      ),
    ],
    footer: [
      el(
        'button',
        { type: 'button', className: 'btn btn-outline', onClick: () => closeModal() },
        t('common.cancel')
      ),
      el('button', { type: 'submit', className: 'btn btn-primary' }, t('borrow.send')),
    ],
  });
}
