// A short failure message with a "Try again" button.
import { useLang } from '../i18n';

export function Retry({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { t } = useLang();
  return (
    <div className="retry" role="alert">
      <span>{text}</span>
      <button type="button" onClick={onRetry}>
        {t('ui.retry')}
      </button>
    </div>
  );
}
