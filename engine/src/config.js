import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {pinnedWorkspace} from './app/workspace.js';
import crypto from 'node:crypto';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ZPPT_HOME holds projects/ and .zppt/server.json. Defaults to the repo checkout.
export const defaultHome = () => path.resolve(process.env.ZPPT_HOME || pinnedWorkspace() || REPO);
export const serverInfoPath = (home = defaultHome()) => path.join(home, '.zppt', 'server.json');

export function readServerInfo(home = defaultHome()) {
  const file = serverInfoPath(home);
  if (!fs.existsSync(file)) throw new Error(`zuoyi-ppt server not running (no ${file}). Start it with: npm start`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// A short, stable id for a home directory, so the launcher can tell this install's server
// from another checkout's without putting the path itself on the wire.
export function homeId(home = defaultHome()) {
  let p = path.resolve(home);
  if (process.platform === 'win32') p = p.toLowerCase();
  return crypto.createHash('sha256').update(p).digest('hex').slice(0, 16);
}
