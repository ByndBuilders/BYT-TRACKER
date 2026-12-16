// Runs the realtime server and the Vite dev server together, forwarding Ctrl-C to both.
import { spawn } from 'node:child_process';

const procs = [
  spawn('node', ['server/index.mjs'], { stdio: 'inherit' }),
  spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'inherit' }),
];

const stop = () => { for (const p of procs) try { p.kill('SIGTERM'); } catch {} };
process.on('SIGINT', () => { stop(); process.exit(0); });
process.on('SIGTERM', () => { stop(); process.exit(0); });
for (const p of procs) p.on('exit', code => { stop(); process.exit(code ?? 0); });
