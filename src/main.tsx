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
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Intro />} />
          <Route
            path="/app"
            element={
              <DataProvider>
                <WorldProvider>
                  <AppProvider>
                    <App />
                  </AppProvider>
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
    </LangProvider>
  </StrictMode>,
);
