// APP-023c: stamp the project's identity and edit memory into an exported PPTX.
// See src/runtime/lineage.js for what is written and why.
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { parsePptx,parsePackageParts } from '../import/pptx.js';
import { MEMORY_NS, MEMORY_FORMAT, MEMORY_MAX_BYTES, slideFingerprint, slimHistory } from '../runtime/lineage.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const REL_CUSTOM_PROPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties';
const REL_CUSTOM_XML = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml';
const REL_CUSTOM_XML_PROPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps';
const CT_CUSTOM_PROPS = 'application/vnd.openxmlformats-officedocument.custom-properties+xml';
const CT_CUSTOM_XML_PROPS = 'application/vnd.openxmlformats-officedocument.customXmlProperties+xml';

function addRel(relsXml, id, type, target) {
  if (relsXml.includes(`Type="${type}"`) && relsXml.includes(`Target="${target}"`)) return relsXml;
  return relsXml.replace('</Relationships>', `<Relationship Id="${id}" Type="${type}" Target="${target}"/></Relationships>`);
}
function addOverride(ct, part, type) {
  if (ct.includes(`PartName="${part}"`)) return ct;
  return ct.replace('</Types>', `<Override PartName="${part}" ContentType="${type}"/></Types>`);
}

/**
 * @param {Buffer} buffer exported PPTX
 * @param {object} deck the deck it was exported from (slide N of the file = deck.slides[N-1])
 * @param {{project?: string, history?: object[]}} opts
 * @returns {Promise<{buffer: Buffer, memory: object}>}
 */
export async function stampMemory(buffer, deck, { project = deck.id, history = [] } = {}) {
  // Fingerprints come from parsing what we wrote, the same way a re-import will see it.
  let fps = [];
  const prepared=buffer instanceof JSZip;
  try { fps = (await (prepared?parsePackageParts:parsePptx)(buffer,{filename:'self.pptx'})).slides.map(slideFingerprint); } catch { fps = []; }
  const zip = prepared?buffer:await JSZip.loadAsync(buffer);
  for (let i = 0; i < deck.slides.length; i++) {
    const name = `ppt/slides/slide${i + 1}.xml`;
    const f = zip.file(name);
    if (!f) continue;
    const xml = await f.async('string');
    zip.file(name, xml.replace(/<p:cSld(?=[\s>])(\s+name="[^"]*")?/, `<p:cSld name="zppt:${esc(deck.slides[i].id)}"`));
  }
  const memory = {
    format: MEMORY_FORMAT, project, title: deck.title || '', revision: deck.revision,
    export_id: crypto.randomBytes(6).toString('hex'), exported_at: new Date().toISOString(),
    slides: deck.slides.map((s, i) => ({ id: s.id, fp: fps.length === deck.slides.length ? fps[i] : null })),
    history: slimHistory(history),
  };
  let json = JSON.stringify(memory);
  while (Buffer.byteLength(json) > MEMORY_MAX_BYTES && memory.history.length) { // keep the newest that fit
    memory.history = memory.history.slice(Math.ceil(memory.history.length / 4));
    json = JSON.stringify(memory);
  }
  // '>' escaped so the JSON can never close the CDATA section.
  zip.file('customXml/item1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<zppt:memory xmlns:zppt="${MEMORY_NS}"><![CDATA[${json.replace(/>/g, '\\u003e')}]]></zppt:memory>`);
  zip.file('customXml/itemProps1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<ds:datastoreItem ds:itemID="{${crypto.randomUUID().toUpperCase()}}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"><ds:schemaRefs><ds:schemaRef ds:uri="${MEMORY_NS}"/></ds:schemaRefs></ds:datastoreItem>`);
  zip.file('customXml/_rels/item1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_CUSTOM_XML_PROPS}" Target="itemProps1.xml"/></Relationships>`);
  const presRels = 'ppt/_rels/presentation.xml.rels';
  zip.file(presRels, addRel(await zip.file(presRels).async('string'), 'rIdZpptMemory', REL_CUSTOM_XML, '../customXml/item1.xml'));

  // Short identity as document custom properties (Office shows these under File > Properties).
  const props = [['zppt.project', project], ['zppt.revision', String(deck.revision)], ['zppt.export', memory.export_id], ['zppt.format', String(MEMORY_FORMAT)]];
  zip.file('docProps/custom.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">${props.map(([k, v], i) => `<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="${i + 2}" name="${k}"><vt:lpwstr>${esc(v)}</vt:lpwstr></property>`).join('')}</Properties>`);
  zip.file('_rels/.rels', addRel(await zip.file('_rels/.rels').async('string'), 'rIdZpptProps', REL_CUSTOM_PROPS, 'docProps/custom.xml'));

  let ct = await zip.file('[Content_Types].xml').async('string');
  ct = addOverride(ct, '/docProps/custom.xml', CT_CUSTOM_PROPS);
  ct = addOverride(ct, '/customXml/itemProps1.xml', CT_CUSTOM_XML_PROPS);
  if (!/Default Extension="xml"/.test(ct)) ct = addOverride(ct, '/customXml/item1.xml', 'application/xml');
  zip.file('[Content_Types].xml', ct);
  return { buffer: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }), memory };
}
