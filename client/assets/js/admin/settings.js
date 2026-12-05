import { bootstrapShell, renderAdminWorkspace } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { clear, el } from '../core/dom.js';
import { errorMessage, formatCount, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import { emptyStateEl, renderInto, showToast } from '../core/ui.js';

function inputWithUnit(inputNode, unitText) {
  return el(
    'div',
    { className: 'input-unit-wrap' },
    inputNode,
    el('span', { className: 'input-unit' }, unitText)
  );
}

bootstrapShell({
  activePath: '/admin/settings',
  isAdminPage: true,
  renderPage: async ({ user }) => {
    setPageTitle('admin.settings');
    const main = document.getElementById('main');
    if (!user) return redirectToLogin();
    if (user.role !== 'super_admin') {
      renderInto(
        main,
        el('div', { className: 'wrap page-shell' }, emptyStateEl(t('common.forbidden')))
      );
      return;
    }

    const res = await api.get('/admin/settings');
    const s = res?.data || {
      maxActiveBorrowings: 3,
      borrowDurationOptions: [7, 14, 21],
      pickupDeadlineDays: 3,
      dueReminderDays: 2,
    };

    let durations = [...(s.borrowDurationOptions || [7, 14, 21])].sort((a, b) => a - b);

    const maxInput = el('input', {
      type: 'number',
      min: '1',
      max: '10',
      value: String(s.maxActiveBorrowings),
      required: true,
    });
    const pickupInput = el('input', {
      type: 'number',
      min: '1',
      max: '14',
      value: String(s.pickupDeadlineDays),
      required: true,
    });
    const reminderInput = el('input', {
      type: 'number',
      min: '0',
      max: '7',
      value: String(s.dueReminderDays),
      required: true,
    });

    const chipsHost = el('div', { className: 'day-chips-wrap' });
    const addPeriodInput = el('input', {
      type: 'number',
      min: '1',
      max: '60',
      className: 'period-num-input',
      placeholder: t('admin.addPeriodPlaceholder'),
    });

    const previewList = el('ul', { className: 'info-bullets', style: { marginTop: '12px' } });

    function refreshPreview() {
      clear(previewList);
      const maxVal = Number(maxInput.value) || 3;
      const pickupVal = Number(pickupInput.value) || 3;
      const remVal = Number(reminderInput.value || 0);
      const periodsStr = durations.map((d) => formatCount('days', d)).join(' · ');

      previewList.append(
        el('li', {}, t('admin.policyLineMax', { n: maxVal })),
        el('li', {}, t('admin.policyLinePeriods', { periods: periodsStr || '—' })),
        el('li', {}, t('admin.policyLinePickup', { n: pickupVal })),
        el(
          'li',
          {},
          remVal > 0 ? t('admin.policyLineReminder', { n: remVal }) : t('admin.policyLineReminderOff')
        )
      );
    }

    function renderChips() {
      clear(chipsHost);
      durations.forEach((d) => {
        chipsHost.appendChild(
          el(
            'span',
            { className: 'day-chip' },
            formatCount('days', d),
            durations.length > 1
              ? el(
                  'button',
                  {
                    type: 'button',
                    'aria-label': `${t('common.delete')} ${d}`,
                    onClick: () => {
                      durations = durations.filter((x) => x !== d);
                      renderChips();
                      refreshPreview();
                    },
                  },
                  '×'
                )
              : null
          )
        );
      });
    }

    function handleAddPeriod() {
      const val = Number(addPeriodInput.value);
      if (!Number.isInteger(val) || val < 1 || val > 60) return;
      if (!durations.includes(val) && durations.length < 6) {
        durations = [...durations, val].sort((a, b) => a - b);
        renderChips();
        refreshPreview();
      }
      addPeriodInput.value = '';
    }

    addPeriodInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddPeriod();
      }
    });

    [maxInput, pickupInput, reminderInput].forEach((inp) =>
      inp.addEventListener('input', refreshPreview)
    );

    renderChips();
    refreshPreview();

    const form = el(
      'form',
      {
        className: 'panel stack',
        onSubmit: async (e) => {
          e.preventDefault();
          try {
            const upd = await api.put('/admin/settings', {
              maxActiveBorrowings: Number(maxInput.value),
              borrowDurationOptions: durations,
              pickupDeadlineDays: Number(pickupInput.value),
              dueReminderDays: Number(reminderInput.value),
            });
            durations = [...(upd?.data?.borrowDurationOptions || durations)].sort((a, b) => a - b);
            renderChips();
            refreshPreview();
            showToast(t('admin.settingsSaved'));
          } catch (err) {
            showToast(errorMessage(err), { type: 'error' });
          }
        },
      },
      el('h2', { style: { fontSize: '1.25rem' } }, t('admin.borrowingRules')),
      el(
        'div',
        { className: 'form-grid-2' },
        el(
          'label',
          { className: 'field' },
          t('admin.maxActiveLabel'),
          inputWithUnit(maxInput, t('admin.unitBooks')),
          el('span', { className: 'field-hint' }, t('admin.maxActiveHint'))
        ),
        el(
          'label',
          { className: 'field' },
          t('admin.pickupDeadlineLabel'),
          inputWithUnit(pickupInput, t('admin.unitDays')),
          el('span', { className: 'field-hint' }, t('admin.pickupDeadlineHint'))
        )
      ),
      el(
        'div',
        { className: 'field' },
        el('span', {}, t('admin.durationsLabel')),
        chipsHost,
        el(
          'div',
          { className: 'actions-row', style: { marginTop: '4px' } },
          addPeriodInput,
          el(
            'button',
            { type: 'button', className: 'btn btn-outline', onClick: handleAddPeriod },
            icon('plus', { size: 16 }),
            t('admin.addPeriodBtn')
          )
        ),
        el('span', { className: 'field-hint' }, t('admin.durationsHint'))
      ),
      el(
        'div',
        { className: 'form-grid-2' },
        el(
          'label',
          { className: 'field' },
          t('admin.dueReminderLabel'),
          inputWithUnit(reminderInput, t('admin.unitDays')),
          el('span', { className: 'field-hint' }, t('admin.dueReminderHint'))
        )
      ),
      el(
        'div',
        { style: { marginTop: '6px' } },
        el('button', { type: 'submit', className: 'btn btn-primary' }, t('common.save'))
      )
    );

    const previewCard = el(
      'aside',
      { className: 'policy-preview-card stack', style: { gap: '8px' } },
      el(
        'div',
        { className: 'eyebrow' },
        icon('shield', { size: 15 }),
        t('admin.policyPreviewTitle')
      ),
      el('p', { style: { fontSize: '0.92rem' } }, t('admin.policyPreviewIntro')),
      previewList
    );

    const body = el(
      'div',
      {},
      el('div', { className: 'page-head' }, el('h1', {}, t('admin.settings'))),
      el('div', { className: 'settings-layout' }, form, previewCard)
    );

    renderInto(
      main,
      renderAdminWorkspace({ activePath: '/admin/settings', user, bodyContent: body })
    );
  },
});
