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

export function App() {
  const { theme, view } = useApp();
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
      <Legend />
      <Toast />

      {view === 'country' && <CountryView />}

      <NewsModal />
      <MyListDrawer />
      <IntelligenceView />
    </div>
  );
}
