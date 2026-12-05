import { bootstrapShell } from '../components/layout.js';
import { el } from '../core/dom.js';
import { setPageTitle, t } from '../core/i18n.js';
import { emptyStateEl, renderInto } from '../core/ui.js';

bootstrapShell({
  activePath: '/404',
  renderPage: async () => {
    setPageTitle('common.notFound');
    const main = document.getElementById('main');
    renderInto(
      main,
      el(
        'div',
        { className: 'wrap page-shell' },
        emptyStateEl(
          t('common.notFound'),
          el(
            'div',
            { className: 'actions-row' },
            el('a', { href: '/', className: 'btn btn-primary' }, t('common.backHome')),
            el('a', { href: '/books', className: 'btn btn-outline' }, t('book.allBooks'))
          )
        )
      )
    );
  },
});
