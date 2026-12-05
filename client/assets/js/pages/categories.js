import { bootstrapShell } from '../components/layout.js';
import { api } from '../core/api.js';
import { el } from '../core/dom.js';
import { catDesc, catName, errorMessage, formatCount, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import { emptyStateEl, renderInto } from '../core/ui.js';

bootstrapShell({
  activePath: '/categories',
  renderPage: async () => {
    setPageTitle('nav.categories');
    const main = document.getElementById('main');

    try {
      const res = await api.get('/categories');
      const categories = res?.data || [];

      renderInto(
        main,
        el(
          'div',
          { className: 'wrap page-shell' },
          el('div', { className: 'page-head' }, el('h1', {}, t('home.browseCategories'))),
          categories.length
            ? el(
                'div',
                { className: 'category-grid' },
                categories.map((c) =>
                  el(
                    'a',
                    {
                      href: `/books?category=${c.id}`,
                      className: 'category-tile',
                      style: { alignItems: 'flex-start', padding: '18px' },
                    },
                    el('span', { className: 'tile-icon' }, icon(c.icon || 'book', { size: 22 })),
                    el(
                      'div',
                      { className: 'tile-body' },
                      el('strong', { style: { fontSize: '1.06rem' } }, catName(c)),
                      el(
                        'small',
                        { style: { fontWeight: '600', color: 'var(--color-primary)', marginTop: '4px' } },
                        formatCount('books', c.booksCount)
                      ),
                      catDesc(c)
                        ? el('small', { style: { marginTop: '6px', lineHeight: '1.45' } }, catDesc(c))
                        : null
                    ),
                    el('span', { className: 'tile-arrow' }, icon('arrow', { size: 18 }))
                  )
                )
              )
            : emptyStateEl(t('search.noMatchFilters'))
        )
      );
    } catch (err) {
      renderInto(
        main,
        el('div', { className: 'wrap page-shell' }, emptyStateEl(errorMessage(err)))
      );
    }
  },
});
