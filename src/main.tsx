import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import AppErrorBoundary from './components/AppErrorBoundary';
import ResetPasswordView from './views/ResetPasswordView.tsx';
import StartupExperience from './components/StartupExperience';
import PrivacyPolicyView from './views/PrivacyPolicyView.tsx';
import LegalStaticPage from './views/LegalStaticPage.tsx';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-ext-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-ext-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-ext-600.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/dm-sans/latin-ext-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-ext-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-ext-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-ext-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-ext-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/inter/latin-ext-800.css';
import '@fontsource/montserrat/latin-400.css';
import '@fontsource/montserrat/latin-ext-400.css';
import '@fontsource/montserrat/latin-500.css';
import '@fontsource/montserrat/latin-ext-500.css';
import '@fontsource/montserrat/latin-600.css';
import '@fontsource/montserrat/latin-ext-600.css';
import '@fontsource/montserrat/latin-700.css';
import '@fontsource/montserrat/latin-ext-700.css';
import '@fontsource/montserrat/latin-800.css';
import '@fontsource/montserrat/latin-ext-800.css';
import './index.css';

const root = createRoot(document.getElementById('root')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}

if (window.location.pathname === '/reset-password') {
  root.render(<ResetPasswordView />);
} else if (window.location.pathname.replace(/\/$/, '') === '/privacy') {
  root.render(<PrivacyPolicyView />);
} else if (window.location.pathname.replace(/\/$/, '') === '/terms') {
  root.render(<LegalStaticPage path="/terms/index.html" title="Términos del servicio de CHKDor" />);
} else if (window.location.pathname.replace(/\/$/, '') === '/data-processing') {
  root.render(<LegalStaticPage path="/data-processing/index.html" title="Acuerdo de tratamiento de datos CHKDor" />);
} else if (window.location.pathname.replace(/\/$/, '') === '/employee-notice-template') {
  root.render(<LegalStaticPage path="/employee-notice-template/index.html" title="Plantilla de aviso de privacidad para trabajadores" />);
} else {
  root.render(
  <StrictMode>
    <AppErrorBoundary><StartupExperience><App /></StartupExperience></AppErrorBoundary>
  </StrictMode>
  );
}
