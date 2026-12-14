// Top-level safety net: a render error anywhere would otherwise unmount the
// whole tree and leave a blank white page. Sits outside LangProvider (which
// may itself be what failed), so it reads the language straight from storage.
import { Component, type ErrorInfo, type ReactNode } from 'react';

const TEXT = {
  en: {
    title: 'Something went wrong',
    body: 'This view hit an unexpected error. Reloading usually fixes it; if not, resetting clears saved display settings.',
    reload: 'Reload',
    reset: 'Reset settings and reload',
  },
  de: {
    title: 'Etwas ist schiefgelaufen',
    body: 'Diese Ansicht hatte einen unerwarteten Fehler. Neu laden hilft meist; sonst setzt „Zurücksetzen“ die gespeicherten Anzeige-Einstellungen zurück.',
    reload: 'Neu laden',
    reset: 'Zurücksetzen und neu laden',
  },
};

function lang(): 'en' | 'de' {
  try {
    const v = localStorage.getItem('wmLang');
    if (v === 'de' || v === 'en') return v;
    return navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ui] render error', error, info.componentStack);
  }

  private reset = () => {
    // Display settings only (layers, mode, theme); My List lives on the server too.
    try {
      for (const k of ['wmLayers', 'wmMode']) localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
    location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    const t = TEXT[lang()];
    return (
      <div className="errb" role="alert">
        <div className="errb-card">
          <h1>{t.title}</h1>
          <p>{t.body}</p>
          <div className="errb-actions">
            <button onClick={() => location.reload()}>{t.reload}</button>
            <button className="errb-secondary" onClick={this.reset}>
              {t.reset}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
