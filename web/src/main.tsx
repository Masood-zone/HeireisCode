import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { takeTokenFromUrl } from './api';
import { applyTheme, watchSystemTheme } from './theme';
import App from './App';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './index.css';

takeTokenFromUrl(); // before anything renders, so the token leaves the address bar at once
applyTheme(); // the .dark class is already on <html> from index.html; this keeps it in sync
watchSystemTheme(); // follow the OS while the choice is "system"

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
