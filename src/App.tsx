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
import { MarketsRail, TickerStrip } from './components/MarketsRail';
import { StockDetail } from './components/StockDetail';
import { LayersPanel } from './components/LayersPanel';
import { LayerDetail } from './components/LayerDetail';
import { useWorld } from './state/WorldContext';
import { useLang } from './i18n';

export function App() {
  const { theme, view, panelIso3, mode } = useApp();
  const { byIso3 } = useWorld();
  const { cname } = useLang();
  const { alerts } = useData();

  return (
    <div
      className={`app ${theme === 'navy' ? 'navy' : ''} ${alerts.length ? 'has-alerts' : ''} ${panelIso3 ? 'has-country' : ''}`}
    >
      <div className="bgwash" />

      <TopBar />
      <AlertTicker />
      {/* Left column: filters, live layers and (via a portal from Globe) the zoom controls. */}
      <div className="lstack">
        <FilterBar />
        <LayersPanel />
        <div id="zoom-slot" />
      </div>
      <Globe />
      {mode === 'markets' ? <MarketsRail /> : <RightRail />}
      {mode === 'markets' && <TickerStrip />}
      <CountryPanel />
      <ChatWidget iso3={panelIso3} focusName={panelIso3 ? cname(byIso3[panelIso3], panelIso3) : undefined} />
      <Legend />
      <Toast />

      {view === 'country' && <CountryView />}

      <NewsModal />
      <MyListDrawer />
      <IntelligenceView />
      <LayerDetail />
      <StockDetail />
    </div>
  );
}
