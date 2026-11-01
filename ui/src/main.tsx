import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './fonts.css';
import './styles.css';
import { applySkin } from './lib/theme/skins';
import { vibeById, DEFAULT_VIBE } from './lib/visualization/vibes';

// Dress the interface before the first paint; App re-applies whenever the vibe changes.
applySkin(vibeById(DEFAULT_VIBE));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
