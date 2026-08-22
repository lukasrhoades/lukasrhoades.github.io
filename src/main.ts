import '@fontsource-variable/jost';
import '@fontsource/spectral/300.css';
import '@fontsource/spectral/400.css';
import '@fontsource/spectral/400-italic.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';
import './styles/content.css';
import { boot } from './app';

const app = document.getElementById('app')!;
app.innerHTML = `
  <canvas id="space-canvas"></canvas>
  <div class="fallback" aria-hidden="true"></div>
  <div id="ui"></div>
  <div id="pages"></div>
`;
boot(app);
