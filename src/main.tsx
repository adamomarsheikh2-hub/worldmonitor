import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { App } from './App';
import { Intro } from './pages/Intro';
import { Terminal } from './pages/Terminal';
import { AppProvider } from './state/AppContext';
import { DataProvider } from './state/DataContext';
import { WorldProvider } from './state/WorldContext';
import { LangProvider } from './i18n';
import { MarketsProvider } from './state/MarketsContext';
import { LayersProvider } from './state/LayersContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TouchKeyboard } from './components/TouchKeyboard';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LangProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/" element={<Intro />} />
            <Route
              path="/app"
              element={
                <DataProvider>
                  <WorldProvider>
                    <MarketsProvider>
                      <AppProvider>
                        <LayersProvider>
                          <App />
                        </LayersProvider>
                      </AppProvider>
                    </MarketsProvider>
                  </WorldProvider>
                </DataProvider>
              }
            />
            <Route
              path="/terminal"
              element={
                <WorldProvider>
                  <Terminal />
                </WorldProvider>
              }
            />
          </Routes>
        </BrowserRouter>
        <TouchKeyboard />
      </LangProvider>
    </ErrorBoundary>
  </StrictMode>,
);
