import { bootstrapShell } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin, setCurrentUserCache } from '../core/auth.js';
import { bdi, el } from '../core/dom.js';
import {
  errorMessage,
  formatActiveLoansStat,
  formatDate,
  formatFavoritesStat,
  formatTotalLoansStat,
  setPageTitle,
  t,
} from '../core/i18n.js';
import { passwordFieldWrap } from '../core/icons.js';
import { renderInto, showToast } from '../core/ui.js';

bootstrapShell({
  activePath: '/profile',
  renderPage: async ({ user, refreshShell }) => {
    setPageTitle('nav.profile');
    const main = document.getElementById('main');

    if (!user) {
      redirectToLogin();
      return;
    }

    const res = await api.get('/users/me');
    const profile = res?.data?.user || user;
    const summary = res?.data?.summary || { activeCount: 0, totalBorrowed: 0, favoritesCount: 0 };

    const nameInput = el('input', {
      type: 'text',
      value: profile.fullName,
      required: true,
      minLength: 2,
    });
    const emailInput = el('input', { type: 'email', value: profile.email, required: true });

    const curPwInput = el('input', { type: 'password', required: true });
    const newPwInput = el('input', { type: 'password', required: true, minLength: 8 });
    const confPwInput = el('input', { type: 'password', required: true, minLength: 8 });

    const ruleLen = el('span', {}, `• ${t('auth.pwRuleLen')}`);
    const ruleLetter = el('span', {}, `• ${t('auth.pwRuleLetter')}`);
    const ruleDigit = el('span', {}, `• ${t('auth.pwRuleDigit')}`);

    newPwInput.addEventListener('input', () => {
      const v = newPwInput.value;
      ruleLen.className = v.length >= 8 ? 'ok' : '';
      ruleLetter.className = /\p{L}/u.test(v) ? 'ok' : '';
      ruleDigit.className = /\d/.test(v) ? 'ok' : '';
    });

    renderInto(
      main,
      el(
        'div',
        { className: 'wrap page-shell' },
        el(
          'div',
          { className: 'page-head' },
          el(
            'div',
            {},
            el('h1', {}, bdi(profile.fullName)),
            el(
              'p',
              {},
              bdi(profile.email),
              ' · ',
              t('profile.memberSince', { date: formatDate(profile.createdAt) })
            )
          )
        ),
        profile.role === 'user'
          ? el(
              'div',
              { className: 'actions-row', style: { marginBottom: '22px' } },
              el(
                'span',
                { className: 'status-badge borrowed' },
                formatActiveLoansStat(summary.activeCount)
              ),
              el(
                'span',
                { className: 'status-badge returned' },
                formatTotalLoansStat(summary.totalBorrowed)
              ),
              el(
                'span',
                { className: 'status-badge approved' },
                formatFavoritesStat(summary.favoritesCount)
              )
            )
          : null,
        el(
          'div',
          { className: 'form-grid-2 profile-cards-grid' },
          el(
            'form',
            {
              className: 'panel stack',
              onSubmit: async (e) => {
                e.preventDefault();
                try {
                  const upd = await api.put('/users/me', {
                    fullName: nameInput.value.trim(),
                    email: emailInput.value.trim(),
                  });
                  setCurrentUserCache(upd?.data?.user);
                  showToast(t('profile.savedToast'));
                  await refreshShell?.();
                } catch (err) {
                  showToast(errorMessage(err), { type: 'error' });
                }
              },
            },
            el('h2', { className: 'card-form-heading' }, t('profile.personalInfo')),
            el('label', { className: 'field' }, t('auth.fullName'), nameInput),
            el('label', { className: 'field' }, t('auth.email'), emailInput),
            el(
              'div',
              { style: { marginTop: '4px' } },
              el('button', { type: 'submit', className: 'btn btn-primary' }, t('common.save'))
            )
          ),
          el(
            'form',
            {
              className: 'panel stack',
              onSubmit: async (e) => {
                e.preventDefault();
                if (newPwInput.value !== confPwInput.value) {
                  showToast(t('auth.pwMismatch'), { type: 'error' });
                  return;
                }
                try {
                  await api.put('/users/me/password', {
                    currentPassword: curPwInput.value,
                    newPassword: newPwInput.value,
                  });
                  curPwInput.value = '';
                  newPwInput.value = '';
                  confPwInput.value = '';
                  ruleLen.className = '';
                  ruleLetter.className = '';
                  ruleDigit.className = '';
                  showToast(t('profile.pwSavedToast'));
                } catch (err) {
                  showToast(errorMessage(err), { type: 'error' });
                }
              },
            },
            el('h2', { className: 'card-form-heading' }, t('profile.changePassword')),
            el(
              'label',
              { className: 'field' },
              t('profile.currentPassword'),
              passwordFieldWrap(curPwInput)
            ),
            el(
              'label',
              { className: 'field' },
              t('profile.newPassword'),
              passwordFieldWrap(newPwInput)
            ),
            el('div', { className: 'pw-checklist' }, ruleLen, ruleLetter, ruleDigit),
            el(
              'label',
              { className: 'field' },
              t('auth.confirmPassword'),
              passwordFieldWrap(confPwInput)
            ),
            el(
              'div',
              { style: { marginTop: '4px' } },
              el(
                'button',
                { type: 'submit', className: 'btn btn-primary' },
                t('profile.updatePassword')
              )
            )
          )
        )
      )
    );
  },
});
