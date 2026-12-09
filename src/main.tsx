import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { App } from './App';
import { Intro } from './pages/Intro';
import { AppProvider } from './state/AppContext';
import { DataProvider } from './state/DataContext';
import { WorldProvider } from './state/WorldContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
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
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
