import { render } from 'preact';
import { App } from './app';
import { init } from './state/store';
import { startVersionCheck } from './core/version-check';
import './styles.css';

startVersionCheck();
void init();
render(<App />, document.getElementById('app')!);
