import { bootstrapShell, notificationItemEl } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { el } from '../core/dom.js';
import { errorMessage, setPageTitle, t } from '../core/i18n.js';
import { emptyStateEl, paginationEl, renderInto } from '../core/ui.js';

let unreadOnly = false;
let currentPage = 1;

bootstrapShell({
  activePath: '/notifications',
  renderPage: async ({ user, refreshShell }) => {
    setPageTitle('nav.notifications');
    const main = document.getElementById('main');

    if (!user) {
      redirectToLogin();
      return;
    }
    if (user.role !== 'user') {
      renderInto(
        main,
        el('div', { className: 'wrap page-shell' }, emptyStateEl(t('common.forbidden')))
      );
      return;
    }

    const host = el('div', { className: 'wrap page-shell' });
    renderInto(main, host);

    async function loadList() {
      try {
        const res = await api.get(
          `/notifications?page=${currentPage}&limit=20&unreadOnly=${unreadOnly ? 'true' : 'false'}`
        );
        const items = res?.data || [];
        const meta = res?.meta;

        const todayStr = new Date().toDateString();
        const todayItems = items.filter((n) => new Date(n.createdAt).toDateString() === todayStr);
        const earlierItems = items.filter((n) => new Date(n.createdAt).toDateString() !== todayStr);

        renderInto(
          host,
          el(
            'div',
            {},
            el(
              'div',
              { className: 'page-head' },
              el('h1', {}, t('nav.notifications')),
              el(
                'div',
                { className: 'actions-row' },
                el(
                  'label',
                  { className: 'check-row' },
                  el('input', {
                    type: 'checkbox',
                    checked: unreadOnly,
                    onChange: (e) => {
                      unreadOnly = e.target.checked;
                      currentPage = 1;
                      loadList();
                    },
                  }),
                  t('notif.unreadOnly')
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-outline btn-sm',
                    onClick: async () => {
                      await api.patch('/notifications/read-all');
                      await refreshShell?.();
                    },
                  },
                  t('notif.markAll')
                )
              )
            ),
            !items.length
              ? emptyStateEl(t('notif.empty'))
              : el(
                  'div',
                  { className: 'panel', style: { padding: '8px 0' } },
                  todayItems.length
                    ? el(
                        'section',
                        {},
                        el('h3', { style: { padding: '10px 16px 6px' } }, t('notif.today')),
                        todayItems.map((n) => notificationItemEl(n, () => loadList()))
                      )
                    : null,
                  earlierItems.length
                    ? el(
                        'section',
                        {},
                        el('h3', { style: { padding: '14px 16px 6px' } }, t('notif.earlier')),
                        earlierItems.map((n) => notificationItemEl(n, () => loadList()))
                      )
                    : null
                ),
            paginationEl(meta, (p) => {
              currentPage = p;
              loadList();
            })
          )
        );
      } catch (err) {
        renderInto(host, emptyStateEl(errorMessage(err)));
      }
    }

    await loadList();
  },
});
