import { borrowingRowEl } from '../components/borrowingRow.js';
import { bootstrapShell } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { el } from '../core/dom.js';
import { errorMessage, setPageTitle, t } from '../core/i18n.js';
import { emptyStateEl, paginationEl, renderInto } from '../core/ui.js';

let currentGroup = 'requests';
let currentPage = 1;

bootstrapShell({
  activePath: '/my-borrowings',
  renderPage: async ({ user }) => {
    setPageTitle('nav.myBorrowings');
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

    const host = el('div', { className: 'wrap page-shell' });
    renderInto(main, host);

    async function loadGroup() {
      try {
        const res = await api.get(`/borrowings/me?group=${currentGroup}&page=${currentPage}&limit=12`);
        const items = res?.data || [];
        const meta = res?.meta || {};
        const counts = meta.counts || { requests: 0, current: 0, history: 0 };
        const maxActive = Number(meta.maxActive || 3);
        const activeCount = Number(meta.activeCount || 0);

        const tabs = [
          ['requests', t('borrow.requestsTab'), counts.requests],
          ['current', t('borrow.currentTab'), counts.current],
          ['history', t('borrow.historyTab'), counts.history],
        ];

        renderInto(
          host,
          el(
            'div',
            {},
            el(
              'div',
              { className: 'page-head' },
              el(
                'div',
                {},
                el('h1', {}, t('nav.myBorrowings')),
                el('p', {}, t('borrow.slotsUsed', { used: activeCount, max: maxActive }))
              )
            ),
            el(
              'div',
              { className: 'slots-bar', 'aria-hidden': 'true' },
              Array.from({ length: maxActive }, (_, i) =>
                el('span', { className: `slot-pill ${i < activeCount ? 'used' : ''}` })
              )
            ),
            meta.hasOverdue
              ? el('div', { className: 'inline-alert', style: { marginBottom: '18px' } }, t('errors.HAS_OVERDUE'))
              : null,
            el(
              'div',
              { className: 'tabs-bar' },
              tabs.map(([id, label, count]) =>
                el(
                  'button',
                  {
                    type: 'button',
                    className: `tab-btn ${currentGroup === id ? 'active' : ''}`,
                    onClick: () => {
                      currentGroup = id;
                      currentPage = 1;
                      loadGroup();
                    },
                  },
                  label,
                  el('span', { className: 'tab-count' }, String(count ?? 0))
                )
              )
            ),
            items.length
              ? el(
                  'div',
                  { className: 'stack' },
                  items.map((loan) =>
                    borrowingRowEl(loan, { isAdmin: false, onChanged: loadGroup })
                  )
                )
              : emptyStateEl(
                  t('borrow.emptyGroup'),
                  el('a', { href: '/books', className: 'btn btn-outline' }, t('fav.browseBooks'))
                ),
            paginationEl(meta, (p) => {
              currentPage = p;
              loadGroup();
            })
          )
        );
      } catch (err) {
        renderInto(host, emptyStateEl(errorMessage(err)));
      }
    }

    await loadGroup();
  },
});
