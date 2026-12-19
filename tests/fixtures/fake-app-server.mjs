// Minimal stand-in for `codex app-server --listen stdio://`: answers initialize, then
// sends one server-initiated approval request and reports what the client answered.
import { createInterface } from 'node:readline';
const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.method === 'initialize') {
    out({ id: m.id, result: {} });
    out({ id: 900, method: 'item/commandExecution/requestApproval', params: { threadId: 't', command: 'rm -rf /' } });
  } else if (m.id === 900) {
    out({ method: 'test/approvalAnswer', params: { answer: m } });
  }
});
