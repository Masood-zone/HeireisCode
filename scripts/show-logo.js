// Prints the welcome header with the pixel-art logo, to check how it looks in a terminal.
// Usage: node scripts/show-logo.js [theme]
import { welcome, setTheme } from '../src/ui.js';

if (process.argv[2]) setTheme(process.argv[2]);
welcome({ version: '2.0.0', modelSpec: 'nvidia:qwen/qwen4-35b-a3b', provider: { name: 'NVIDIA NIM' }, cwd: process.cwd(), contextWindow: 262144, thinking: true });
