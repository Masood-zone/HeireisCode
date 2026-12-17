import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { takeTokenFromUrl } from './api';
import App from './App';
import './index.css';

takeTokenFromUrl(); // before anything renders, so the token leaves the address bar at once

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
