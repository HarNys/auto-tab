import { isEnabled, setEnabled } from './settings.js';

const autoGroupCheckbox = document.getElementById('autoGroupCheckbox');

autoGroupCheckbox.addEventListener('change', () => setEnabled(autoGroupCheckbox.checked));

autoGroupCheckbox.checked = await isEnabled();
