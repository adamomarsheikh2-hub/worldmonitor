import { useApp } from '../state/AppContext';
import { useLang } from '../i18n';

export function Toast() {
  const { toast } = useApp();
  const { t } = useLang();
  return (
    <div className={`toast glass ${toast ? 'show' : ''}`}>
      <span className="tdot" />
      <div>
        <div className="ttxt">{toast ?? ''}</div>
        <div className="tsub">{t('toast.noProfile')}</div>
      </div>
    </div>
  );
}
