// Windows shortcut entry. Run the workspace from the installed Node
// runtime when it is identical to our bundled build. Keep the console
// separate from the visible WebView2 window, which owns the app lifetime.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';

const folder = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(folder,'../..');
const included = path.join(root,'node.exe');
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const env = {...process.env};
for(const key of ['NODE_OPTIONS','NODE_PATH','NODE_COMPILE_CACHE','ELECTRON_RUN_AS_NODE'])delete env[key];
const start = (file,args) => spawn(file,args,{
  cwd:root,env,windowsHide:true,detached:true,stdio:'ignore'
}).unref();
const runtime = digest(process.execPath)===digest(included) ? process.execPath : included;
start(runtime,[path.join(folder,'host.mjs'),'--desktop']);
