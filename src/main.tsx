import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import PrivacyPolicyView from './views/PrivacyPolicyView.tsx';
import '@fontsource/unica-one/latin.css';
import '@fontsource/unica-one/latin-ext.css';
import '@fontsource/truculenta/latin-400.css';
import '@fontsource/truculenta/latin-ext-400.css';
import '@fontsource/truculenta/latin-700.css';
import '@fontsource/truculenta/latin-ext-700.css';
import '@fontsource/tuffy/latin-400.css';
import '@fontsource/tuffy/latin-ext-400.css';
import '@fontsource/tuffy/latin-700.css';
import '@fontsource/tuffy/latin-ext-700.css';
import './index.css';

const root = createRoot(document.getElementById('root')!);

if (window.location.pathname === '/privacy') {
  root.render(<PrivacyPolicyView />);
} else {
  root.render(
  <StrictMode>
    <App />
  </StrictMode>
  );
}
