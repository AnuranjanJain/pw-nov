import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './style.css';

const container = document.getElementById('root');
if (!container) throw new Error('Saans root element is missing');
createRoot(container).render(<App />);
