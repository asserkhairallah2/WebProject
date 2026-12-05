import { bootstrapShell, renderAdminWorkspace } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { el } from '../core/dom.js';
import { catDesc, catName, errorMessage, formatCount, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import {
  closeModal,
  confirmDialog,
  emptyStateEl,
  openModal,
  renderInto,
  showToast,
} from '../core/ui.js';

const ICON_CHOICES = ['book', 'clock', 'spark', 'code', 'leaf', 'sun', 'heart', 'globe'];

bootstrapShell({
  activePath: '/admin/categories',
  isAdminPage: true,
  renderPage: async ({ user }) => {
    setPageTitle('admin.categories');
    const main = document.getElementById('main');
    if (!user) return redirectToLogin();
    if (user.role === 'user') {
      renderInto(main, el('div', { className: 'wrap page-shell' }, emptyStateEl(t('common.forbidden'))));
      return;
    }

    const listHost = el('div', {});

    const body = el(
      'div',
      {},
      el(
        'div',
        { className: 'page-head' },
        el('h1', {}, t('admin.categories')),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => openCategoryModal(null, loadCategories),
          },
          icon('plus', { size: 18 }),
          t('admin.addCategory')
        )
      ),
      listHost
    );

    renderInto(
      main,
      renderAdminWorkspace({ activePath: '/admin/categories', user, bodyContent: body })
    );

    async function loadCategories() {
      try {
        const res = await api.get('/categories');
        const items = res?.data || [];

        if (!items.length) {
          renderInto(listHost, emptyStateEl(t('borrow.emptyGroup')));
          return;
        }

        renderInto(
          listHost,
          el(
            'div',
            { className: 'stack' },
            items.map((c) =>
              el(
                'div',
                { className: 'list-row' },
                el('span', { className: 'tile-icon' }, icon(c.icon || 'book', { size: 20 })),
                el(
                  'div',
                  { className: 'row-main' },
                  el('h3', {}, catName(c)),
                  catDesc(c) ? el('p', { style: { fontSize: '0.88rem' } }, catDesc(c)) : null
                ),
                el('span', { className: 'cat-chip' }, formatCount('books', c.booksCount)),
                el(
                  'div',
                  { className: 'actions-row' },
                  el(
                    'button',
                    {
                      type: 'button',
                      className: 'btn btn-outline btn-sm',
                      onClick: () => openCategoryModal(c, loadCategories),
                    },
                    icon('edit', { size: 15 }),
                    t('common.edit')
                  ),
                  el(
                    'button',
                    {
                      type: 'button',
                      className: 'btn btn-danger btn-sm',
                      disabled: c.booksCount > 0,
                      title: c.booksCount > 0 ? t('errors.CATEGORY_NOT_EMPTY') : undefined,
                      onClick: () =>
                        confirmDialog({
                          title: t('admin.deleteCategory'),
                          message: t('admin.deleteCategoryConfirm', { name: catName(c) }),
                          danger: true,
                          onConfirm: async () => {
                            try {
                              await api.del(`/admin/categories/${c.id}`);
                              showToast(t('admin.categoryDeleted'));
                              loadCategories();
                            } catch (err) {
                              showToast(errorMessage(err), { type: 'error' });
                            }
                          },
                        }),
                    },
                    icon('trash', { size: 15 }),
                    t('common.delete')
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

    await loadCategories();
  },
});

function openCategoryModal(existing, onSaved) {
  const nameEn = el('input', { type: 'text', value: existing?.name || '', required: true });
  const nameAr = el('input', { type: 'text', value: existing?.nameAr || '' });
  const iconSel = el(
    'select',
    {},
    ICON_CHOICES.map((ic) =>
      el('option', { value: ic, selected: (existing?.icon || 'book') === ic }, ic)
    )
  );
  const descEn = el('textarea', { rows: 2 }, existing?.description || '');
  const descAr = el('textarea', { rows: 2 }, existing?.descriptionAr || '');

  openModal({
    title: existing ? t('admin.editCategory') : t('admin.addCategory'),
    maxWidth: 500,
    onSubmit: async (e) => {
      e.preventDefault();
      const payload = {
        name: nameEn.value.trim(),
        nameAr: nameAr.value.trim() || null,
        icon: iconSel.value,
        description: descEn.value.trim() || null,
        descriptionAr: descAr.value.trim() || null,
      };
      try {
        if (existing) {
          await api.put(`/admin/categories/${existing.id}`, payload);
        } else {
          await api.post('/admin/categories', payload);
        }
        closeModal();
        showToast(t('admin.categorySaved'));
        await onSaved?.();
      } catch (err) {
        showToast(errorMessage(err), { type: 'error' });
      }
    },
    content: el(
      'div',
      { className: 'stack' },
      el('label', { className: 'field' }, `${t('admin.catNameEn')} *`, nameEn),
      el('label', { className: 'field' }, t('admin.catNameAr'), nameAr),
      el('label', { className: 'field' }, t('admin.catIcon'), iconSel),
      el('label', { className: 'field' }, t('admin.catDescEn'), descEn),
      el('label', { className: 'field' }, t('admin.catDescAr'), descAr)
    ),
    footer: [
      el(
        'button',
        { type: 'button', className: 'btn btn-outline', onClick: () => closeModal() },
        t('common.cancel')
      ),
      el('button', { type: 'submit', className: 'btn btn-primary' }, t('common.save')),
    ],
  });
}
