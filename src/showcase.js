import fs from 'node:fs';
import path from 'node:path';

const mediaName = /^m-[0-9a-f]{14}\.(jpg|png|webp|mp4)$/;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function available(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  return stat?.isFile() && stat.size > 0;
}

// Resolve each study and its cover together. A partial local copy must not
// shadow a working study or displace other variations of the same technique.
export function createShowcase(root, home) {
  const shipped = path.join(root, 'previews', 'showcase');
  const packs = new Set([path.join(home, '.zppt', 'showcase'), path.join(root, '.zppt', 'showcase'), shipped]);
  let files;
  function catalog() {
    const studies = new Map(), sources = new Map();
    for (const dir of packs) {
      let index;
      try { index = read(path.join(dir, 'index.json')); }
      catch { continue; }
      for (const [key, entries] of Object.entries(index || {})) {
        if (!/^T\d{3}$/.test(key) || !Array.isArray(entries)) continue;
        for (const entry of entries) {
          const id = entry?.id;
          if (typeof id !== 'string' || !/^t\d{3}(-[a-z]+)?$/.test(id) || id.slice(0, 4).toUpperCase() !== key ||
              typeof entry.name !== 'string' || sources.has(id + '.json')) continue;
          try {
            const json = path.join(dir, id + '.json'), cover = path.join(dir, id + '.jpg');
            if (!available(json) || !available(cover)) continue;
            const { slides } = read(json);
            if (!Array.isArray(slides) || !slides.length || slides.length !== entry.count) continue;
            const refs = new Set(slides.flatMap(s => [s.background?.image,
              ...s.elements.flatMap(e => [e.src, e.poster, e.textFill?.type==='picture'?e.textFill.src:null])]).filter(Boolean));
            const assets = new Map();
            for (const name of refs) {
              if (typeof name !== 'string' || !mediaName.test(name)) break;
              const local = path.join(dir, name), file = available(local) ? local : path.join(shipped, name);
              if (!available(file)) break;
              assets.set(name, file);
            }
            if (assets.size !== refs.size) continue;
            for (const [name, file] of assets) if (!sources.has(name)) sources.set(name, file);
            sources.set(id + '.json', json);
            sources.set(id + '.jpg', cover);
            if (!studies.has(key)) studies.set(key, []);
            const interactive = slides.some(s => s.elements.some(e => e.link?.slide));
            studies.get(key).push({ id, name: entry.name, count: slides.length, interactive });
          } catch { /* Isolate a damaged or partially copied study. */ }
        }
      }
    }
    files = sources;
    return studies;
  }
  function file(name) {
    if (!files) catalog();
    // Standalone style pages and the original tutorial posters are shipped separately.
    return files.get(name) || path.join(shipped, name);
  }
  return { catalog, file };
}
