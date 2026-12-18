import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/search.css';
import './styles/home.css';
import './styles/results.css';
import './styles/checkout.css';
import './styles/pages.css';
import './styles/dash.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { I18nProvider } from './lib/i18n';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './components/ui';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <I18nProvider><AuthProvider><ToastProvider><App /></ToastProvider></AuthProvider></I18nProvider>
    </BrowserRouter>
  </StrictMode>,
);
