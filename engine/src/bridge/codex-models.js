// Keep CLI wire identifiers distinct from display labels. Model availability and
// effort names are account-specific and can change between connections.
export const followDefault = Object.freeze({ mode: 'default', model: null, effort: null });
export const identifier = value => typeof value === 'string' && value.trim() && value.length <= 256 ? value : null;

export function supports(models, selection) {
  if (selection?.mode !== 'manual') return false;
  const entry = models.find(item => item.model === selection.model);
  return !!entry && (entry.efforts.length ? entry.efforts.includes(selection.effort) : selection.effort === null);
}

export async function discoverModels(rpc) {
  const models = new Map();
  const seen = new Set();
  let cursor;
  const deadline = Date.now() + 8000;
  do {
    const timeoutMs = deadline - Date.now();
    if (timeoutMs <= 0) throw Error('model/list timed out');
    const page = await rpc.request('model/list', { includeHidden: false, limit: 100, ...(cursor && { cursor }) },
      { optional: true, timeoutMs });
    if (!Array.isArray(page?.data)) throw Error('unsupported model/list');
    for (const entry of page.data) {
      if (entry?.hidden) continue;
      const model = identifier(entry?.model);
      if (!model || !Array.isArray(entry.supportedReasoningEfforts)) throw Error('unsupported model data');
      const efforts = [...new Set(entry.supportedReasoningEfforts.map(e => identifier(e?.reasoningEffort)))];
      if (efforts.includes(null)) throw Error('unsupported effort');
      if (!models.has(model)) models.set(model, {
        model, name: identifier(entry.displayName) || model, isDefault: entry.isDefault === true, efforts,
        defaultEffort: efforts.includes(entry.defaultReasoningEffort) ? entry.defaultReasoningEffort : null,
      });
    }
    cursor = page.nextCursor;
    if (cursor != null && (typeof cursor !== 'string' || !cursor || seen.has(cursor) || seen.size >= 100)) {
      throw Error('unsupported model cursor');
    }
    seen.add(cursor);
  } while (cursor);
  return [...models.values()];
}

export function discoveryError(error) {
  if (error.code === -32601 || error.code === -32602 || /unknown (method|field)|unsupported|invalid params|method not found/i.test(error.message)) return 'version';
  if (/unauthorized|login|not logged in|authenticat|401/i.test(error.message)) return 'login';
  if (/permission|forbidden|denied|403/i.test(error.message)) return 'permission';
  if (/timed out|timeout/i.test(error.message)) return 'timeout';
  return 'unavailable';
}
