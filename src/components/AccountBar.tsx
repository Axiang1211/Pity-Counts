import type { Account } from '../core/types';
import { t } from '../i18n';
import { selectAccount } from '../state/store';

export function AccountBar({ accounts, current }: { accounts: Account[]; current: Account }) {
  return (
    <div class="account-bar">
      <label>
        <span class="muted small">{t('account.label')}</span>
        <select
          value={current.key}
          onChange={(e) => selectAccount(current.game, (e.target as HTMLSelectElement).value)}
          disabled={accounts.length < 2}
        >
          {accounts.map((a) => (
            <option key={a.key} value={a.key}>
              {a.nickname ? `${a.nickname} (${a.uid})` : a.uid}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
