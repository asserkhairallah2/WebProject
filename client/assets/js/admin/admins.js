import { bootstrapShell, getInitials, renderAdminWorkspace } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { bdi, el } from '../core/dom.js';
import { errorMessage, formatCount, formatDate, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import { closeModal, emptyStateEl, openModal, renderInto, showToast } from '../core/ui.js';

bootstrapShell({
  activePath: '/admin/admins',
  isAdminPage: true,
  renderPage: async ({ user }) => {
    setPageTitle('admin.admins');
    const main = document.getElementById('main');
    if (!user) return redirectToLogin();
    if (user.role !== 'super_admin') {
      renderInto(main, el('div', { className: 'wrap page-shell' }, emptyStateEl(t('common.forbidden'))));
      return;
    }

    const countSub = el('p', {}, '');
    const listHost = el('div', {});
    const body = el(
      'div',
      {},
      el(
        'div',
        { className: 'page-head' },
        el('div', {}, el('h1', {}, t('admin.admins')), countSub),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => openAddAdminModal(loadAdmins),
          },
          icon('plus', { size: 18 }),
          t('admin.addAdmin')
        )
      ),
      listHost
    );

    renderInto(
      main,
      renderAdminWorkspace({ activePath: '/admin/admins', user, bodyContent: body })
    );

    async function loadAdmins() {
      try {
        const res = await api.get('/admin/admins');
        const items = res?.data || [];
        countSub.textContent = formatCount('admins', items.length);

        renderInto(
          listHost,
          el(
            'div',
            { className: 'stack' },
            items.map((a) =>
              el(
                'div',
                { className: 'list-row' },
                el('div', { className: 'row-avatar', 'aria-hidden': 'true' }, getInitials(a.fullName)),
                el(
                  'div',
                  { className: 'row-main' },
                  el('h3', {}, bdi(a.fullName)),
                  el('p', { style: { fontSize: '0.88rem' } }, bdi(a.email)),
                  el(
                    'div',
                    { className: 'row-meta' },
                    el('span', {}, t('profile.memberSince', { date: formatDate(a.createdAt) })),
                    a.createdByName
                      ? [
                          el('span', { className: 'meta-dot', 'aria-hidden': 'true' }, '·'),
                          el('span', {}, t('admin.createdBy', { name: a.createdByName })),
                        ]
                      : null
                  )
                ),
                el(
                  'span',
                  { className: 'cat-chip', style: { display: 'inline-flex', alignItems: 'center', gap: '5px' } },
                  a.role === 'super_admin' ? icon('shield', { size: 14 }) : null,
                  a.role === 'super_admin' ? t('admin.superAdminRole') : t('admin.adminRole')
                ),
                el(
                  'span',
                  { className: `status-badge ${a.isActive ? 'returned' : 'cancelled'}` },
                  el('span', { className: 'status-dot' }),
                  a.isActive ? t('admin.active') : t('admin.disabled')
                ),
                el(
                  'div',
                  { className: 'row-action-slot' },
                  a.role !== 'super_admin' && a.id !== user.id
                    ? el(
                        'button',
                        {
                          type: 'button',
                          className: `btn ${a.isActive ? 'btn-danger' : 'btn-outline'} btn-sm`,
                          onClick: async () => {
                            try {
                              await api.patch(`/admin/admins/${a.id}/status`, {
                                isActive: !a.isActive,
                              });
                              showToast(t('admin.accountUpdated'));
                              loadAdmins();
                            } catch (err) {
                              showToast(errorMessage(err), { type: 'error' });
                            }
                          },
                        },
                        a.isActive ? t('admin.disable') : t('admin.enable')
                      )
                    : el(
                        'span',
                        { className: 'status-badge cancelled' },
                        a.id === user.id ? t('admin.youBadge') : t('admin.protectedAccount')
                      )
                )
              )
            )
          )
        );
      } catch (err) {
        renderInto(listHost, emptyStateEl(errorMessage(err)));
      }
    }

    await loadAdmins();
  },
});

function openAddAdminModal(onSaved) {
  const nameIn = el('input', { type: 'text', required: true, minLength: 2 });
  const emailIn = el('input', { type: 'email', required: true });
  const pwIn = el('input', { type: 'text', required: true, minLength: 8 });

  openModal({
    title: t('admin.addAdmin'),
    maxWidth: 460,
    onSubmit: async (e) => {
      e.preventDefault();
      try {
        await api.post('/admin/admins', {
          fullName: nameIn.value.trim(),
          email: emailIn.value.trim(),
          password: pwIn.value,
        });
        closeModal();
        showToast(t('admin.adminAdded'));
        await onSaved?.();
      } catch (err) {
        showToast(errorMessage(err), { type: 'error' });
      }
    },
    content: el(
      'div',
      { className: 'stack' },
      el('label', { className: 'field' }, t('auth.fullName'), nameIn),
      el('label', { className: 'field' }, t('auth.email'), emailIn),
      el('label', { className: 'field' }, t('admin.tempPassword'), pwIn),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-outline btn-sm',
          onClick: () => {
            pwIn.value = `NookAdmin1_${Math.random().toString(36).slice(2, 8)}`;
          },
        },
        t('admin.generatePassword')
      )
    ),
    footer: [
      el(
        'button',
        { type: 'button', className: 'btn btn-outline', onClick: () => closeModal() },
        t('common.cancel')
      ),
      el('button', { type: 'submit', className: 'btn btn-primary' }, t('admin.addAdmin')),
    ],
  });
}
