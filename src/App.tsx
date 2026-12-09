import { useApp } from './state/AppContext';
import { useData } from './state/DataContext';
import { TopBar } from './components/TopBar';
import { FilterBar } from './components/FilterBar';
import { Globe } from './components/Globe';
import { RightRail } from './components/RightRail';
import { Legend } from './components/Legend';
import { Toast } from './components/Toast';
import { CountryView } from './components/CountryView';
import { NewsModal } from './components/NewsModal';
import { MyListDrawer } from './components/MyListDrawer';
import { AlertTicker } from './components/AlertTicker';
import { IntelligenceView } from './components/IntelligenceView';
import { CountryPanel } from './components/CountryPanel';
import { ChatWidget } from './components/ChatWidget';
import { useWorld } from './state/WorldContext';
import { useLang } from './i18n';

export function App() {
  const { theme, view, panelIso3 } = useApp();
  const { byIso3 } = useWorld();
  const { cname } = useLang();
  const { alerts } = useData();

  return (
    <div
      className={`app ${theme === 'navy' ? 'navy' : ''} ${alerts.length ? 'has-alerts' : ''}`}
    >
      <div className="bgwash" />

      <TopBar />
      <AlertTicker />
      <FilterBar />
      <Globe />
      <RightRail />
      <CountryPanel />
      <ChatWidget iso3={panelIso3} focusName={panelIso3 ? cname(byIso3[panelIso3], panelIso3) : undefined} />
      <Legend />
      <Toast />

      {view === 'country' && <CountryView />}

      <NewsModal />
      <MyListDrawer />
      <IntelligenceView />
    </div>
  );
}
