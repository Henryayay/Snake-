import './styles.css';
import { OvergrowthApp } from './ui/app';

const root = document.getElementById('app');
if (root) {
  new OvergrowthApp(root);
}
