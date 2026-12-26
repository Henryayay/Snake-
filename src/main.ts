import '@fontsource/silkscreen/latin-400.css';
import '@fontsource/silkscreen/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-700.css';
import './styles.css';
import { OvergrowthApp } from './ui/app';

const root = document.getElementById('app');
if (root) {
  new OvergrowthApp(root);
}
