import { api } from '../core/api.js';
import { el } from '../core/dom.js';
import { catName, errorMessage, t } from '../core/i18n.js';
import { closeModal, openModal, showToast } from '../core/ui.js';

export function openBookFormModal({ existing = null, categories = [], onSaved } = {}) {
  const titleInput = el('input', { type: 'text', value: existing?.title || '', required: true });
  const authorInput = el('input', { type: 'text', value: existing?.author || '', required: true });
  const catSelect = el(
    'select',
    { required: true },
    categories.map((c) =>
      el(
        'option',
        { value: String(c.id), selected: existing?.category?.id === c.id },
        catName(c)
      )
    )
  );
  const copiesInput = el('input', {
    type: 'number',
    min: '0',
    max: '1000',
    value: String(existing?.totalCopies ?? 1),
    required: true,
  });
  const yearInput = el('input', {
    type: 'number',
    min: '500',
    max: String(new Date().getFullYear() + 1),
    value: existing?.publishYear ?? '',
  });
  const shelfInput = el('input', { type: 'text', value: existing?.shelfLocation || '' });
  const isbnInput = el('input', { type: 'text', value: existing?.isbn || '' });
  const publisherInput = el('input', { type: 'text', value: existing?.publisher || '' });
  const pagesInput = el('input', { type: 'number', min: '1', value: existing?.pages ?? '' });
  const langSelect = el(
    'select',
    {},
    ['en', 'ar', 'fr', 'other'].map((code) =>
      el(
        'option',
        { value: code, selected: (existing?.language || 'en') === code },
        code.toUpperCase()
      )
    )
  );
  const descArea = el('textarea', { rows: 2, style: { minHeight: '70px' } }, existing?.description || '');
  const featuredCheck = el('input', {
    type: 'checkbox',
    checked: Boolean(existing?.isFeatured),
  });
  const removeCoverCheck = el('input', { type: 'checkbox' });

  const previewImg = el('img', {
    src: existing?.coverUrl || '',
    alt: 'Cover preview',
    style: { display: existing?.coverUrl ? 'block' : 'none' },
  });
  const fileInput = el('input', {
    type: 'file',
    accept: 'image/jpeg,image/png,image/webp',
    onChange: () => {
      const f = fileInput.files?.[0];
      if (f) {
        previewImg.src = URL.createObjectURL(f);
        previewImg.style.display = 'block';
      }
    },
  });

  openModal({
    title: existing ? t('admin.editBook') : t('admin.addBook'),
    maxWidth: 680,
    onSubmit: async (e) => {
      e.preventDefault();
      const payload = {
        title: titleInput.value.trim(),
        author: authorInput.value.trim(),
        categoryId: Number(catSelect.value),
        totalCopies: Number(copiesInput.value),
        publishYear: yearInput.value ? Number(yearInput.value) : null,
        shelfLocation: shelfInput.value.trim() || null,
        isbn: isbnInput.value.trim() || null,
        publisher: publisherInput.value.trim() || null,
        pages: pagesInput.value ? Number(pagesInput.value) : null,
        language: langSelect.value,
        description: descArea.value.trim() || null,
        isFeatured: featuredCheck.checked,
      };

      try {
        const res = existing
          ? await api.put(`/admin/books/${existing.id}`, payload)
          : await api.post('/admin/books', payload);
        const savedBook = res?.data;

        const chosenFile = fileInput.files?.[0];
        if (chosenFile && savedBook?.id) {
          const fd = new FormData();
          fd.append('cover', chosenFile);
          await api.upload(`/admin/books/${savedBook.id}/cover`, fd);
        } else if (existing?.coverUrl && removeCoverCheck.checked) {
          await api.del(`/admin/books/${existing.id}/cover`);
        }

        closeModal();
        showToast(t('admin.bookSaved'));
        await onSaved?.();
      } catch (err) {
        showToast(errorMessage(err), { type: 'error' });
      }
    },
    content: el(
      'div',
      { className: 'stack' },
      el(
        'div',
        { className: 'form-grid-2' },
        el('label', { className: 'field' }, `${t('admin.bookTitle')} *`, titleInput),
        el('label', { className: 'field' }, `${t('admin.bookAuthor')} *`, authorInput),
        el('label', { className: 'field' }, `${t('filter.category')} *`, catSelect),
        el('label', { className: 'field' }, t('book.publisher'), publisherInput)
      ),
      el(
        'div',
        { className: 'form-grid-3' },
        el('label', { className: 'field' }, `${t('admin.totalCopies')} *`, copiesInput),
        el('label', { className: 'field' }, t('book.year'), yearInput),
        el('label', { className: 'field' }, t('book.pages'), pagesInput),
        el('label', { className: 'field' }, t('book.language'), langSelect),
        el('label', { className: 'field' }, t('book.shelf'), shelfInput),
        el('label', { className: 'field' }, t('book.isbn'), isbnInput)
      ),
      el('label', { className: 'field' }, t('book.about'), descArea),
      el(
        'div',
        { className: 'cover-preview-box' },
        previewImg,
        el('label', { className: 'field', style: { flex: 1 } }, t('admin.coverUpload'), fileInput),
        el('label', { className: 'check-row', style: { flexShrink: 0 } }, featuredCheck, t('book.featured'))
      ),
      existing?.coverUrl
        ? el('label', { className: 'check-row' }, removeCoverCheck, t('admin.removeCover'))
        : null
    ),
    footer: [
      el(
        'button',
        { type: 'button', className: 'btn btn-outline', onClick: () => closeModal() },
        t('common.cancel')
      ),
      el(
        'button',
        { type: 'submit', className: 'btn btn-primary' },
        existing ? t('common.save') : t('admin.addBook')
      ),
    ],
  });
}
