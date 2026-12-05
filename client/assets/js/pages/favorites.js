import { bookCardEl } from '../components/bookCard.js';
import { bootstrapShell } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { el } from '../core/dom.js';
import { errorMessage, setPageTitle, t } from '../core/i18n.js';
import { emptyStateEl, paginationEl, renderInto, skeletonGridEl } from '../core/ui.js';

let currentPage = 1;

bootstrapShell({
  activePath: '/favorites',
  renderPage: async ({ user }) => {
    setPageTitle('nav.favorites');
    const main = document.getElementById('main');

    if (!user) {
      redirectToLogin();
      return;
    }
    if (user.role !== 'user') {
      renderInto(
        main,
        el(
          'div',
          { className: 'wrap page-shell' },
          emptyStateEl(t('common.forbidden'), el('a', { href: '/admin', className: 'btn btn-primary' }, t('nav.dashboard')))
        )
      );
      return;
    }

    const listHost = el('div', {}, skeletonGridEl(4));
    renderInto(
      main,
      el(
        'div',
        { className: 'wrap page-shell' },
        el('div', { className: 'page-head' }, el('h1', {}, t('nav.favorites'))),
        listHost
      )
    );

    async function loadFavorites() {
      try {
        const res = await api.get(`/favorites?page=${currentPage}&limit=12`);
        const items = res?.data || [];
        const meta = res?.meta;

        if (!items.length) {
          renderInto(
            listHost,
            emptyStateEl(
              t('fav.empty'),
              el('a', { href: '/books', className: 'btn btn-primary' }, t('fav.browseBooks'))
            )
          );
          return;
        }

        renderInto(
          listHost,
          el(
            'div',
            {},
            el(
              'div',
              { className: 'book-grid' },
              items.map((b) =>
                bookCardEl(b, {
                  user,
                  onFavChange: (_book, nowFav) => {
                    if (!nowFav) loadFavorites();
                  },
                })
              )
            ),
            paginationEl(meta, (p) => {
              currentPage = p;
              loadFavorites();
            })
          )
        );
      } catch (err) {
        renderInto(listHost, emptyStateEl(errorMessage(err)));
      }
    }

    await loadFavorites();
  },
});
