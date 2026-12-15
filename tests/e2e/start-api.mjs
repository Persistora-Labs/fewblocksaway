#!/usr/bin/env node
/**
 * Starts the local API for the end-to-end tests with an empty, throwaway data directory
 * (.data-e2e/, git-ignored), so test runs never read or change `npm run dev` data.
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const dataDir = resolve('.data-e2e');
rmSync(dataDir, { recursive: true, force: true });

const child = spawn(process.execPath, ['--import', 'tsx', 'apps/api/src/server.ts'], {
  stdio: 'inherit',
  env: { ...process.env, STAGE: 'local', DATA_DIR: dataDir, PORT: process.env.PORT ?? '8790' },
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
