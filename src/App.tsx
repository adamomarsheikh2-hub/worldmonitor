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
import { ChangesDrawer } from './components/ChangesDigest';
import { AlertTicker } from './components/AlertTicker';
import { IntelligenceView } from './components/IntelligenceView';
import { CountryPanel } from './components/CountryPanel';
import { ChatWidget } from './components/ChatWidget';
import { MarketsRail, TickerStrip } from './components/MarketsRail';
import { MarketSearch } from './components/MarketSearch';
import { StockDetail } from './components/StockDetail';
import { LayersPanel } from './components/LayersPanel';
import { LayerDetail } from './components/LayerDetail';
import { Reader } from './components/Reader';
import { useWorld } from './state/WorldContext';
import { useLang } from './i18n';
import { useEffect, useState } from 'react';
import { useIdleFade } from './lib/useIdleFade';

export function App() {
  const { theme, view, panelIso3, mode } = useApp();
  const { byIso3 } = useWorld();
  const { cname, t } = useLang();
  const { breaking } = useData();
  // Below 1180 px the rail doesn't fit beside the globe; it opens as a drawer.
  const [railOpen, setRailOpen] = useState(false);
  // A country panel replaces the drawer; it doesn't come back on close.
  useEffect(() => {
    if (panelIso3) setRailOpen(false);
  }, [panelIso3]);
  // Idle for a while: everything but the globe and the Breaking strip fades
  // out; the strip moves to the top and the globe to the middle.
  useIdleFade(!!panelIso3 || railOpen || view === 'country');

  return (
    <div
      className={`app ${theme === 'navy' ? 'navy' : ''} ${breaking.length ? 'has-alerts' : ''} ${mode === 'markets' ? 'mode-markets' : ''} ${panelIso3 ? 'has-country' : ''} ${railOpen ? 'rail-open' : ''}`}
    >
      <div className="bgwash" />

      <TopBar />
      <AlertTicker />
      {/* Left column: filters, live layers and (via a portal from Globe) the zoom controls. */}
      <div className="lstack">
        {/* Panels scroll; the zoom controls below them always stay in view. */}
        <div className="lstack-scroll">
          <FilterBar />
          <LayersPanel />
        </div>
        <div id="zoom-slot" />
      </div>
      <Globe />
      <button
        type="button"
        className="railtoggle glass"
        aria-expanded={railOpen}
        onClick={() => setRailOpen((o) => !o)}
      >
        {railOpen ? t('rail.hide') : mode === 'markets' ? t('rail.showMarkets') : t('rail.show')}
      </button>
      {/* Where the rail is a drawer (under 1180 px) the search stays on the globe. */}
      {mode === 'markets' && !railOpen && <MarketSearch className="mks-float" />}
      {mode === 'markets' ? <MarketsRail /> : <RightRail drawerOpen={railOpen} />}
      {mode === 'markets' && <TickerStrip />}
      <CountryPanel />
      <ChatWidget iso3={panelIso3} focusName={panelIso3 ? cname(byIso3[panelIso3], panelIso3) : undefined} />
      <Legend />
      <Toast />

      {view === 'country' && <CountryView />}

      <NewsModal />
      <MyListDrawer />
      <ChangesDrawer />
      <IntelligenceView />
      <LayerDetail />
      <StockDetail />
      <Reader />
    </div>
  );
}
