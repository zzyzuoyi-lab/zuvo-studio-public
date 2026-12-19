import test from 'node:test';
import assert from 'node:assert/strict';
import { typographyIssues, newDeck } from '../src/runtime/deck.js';
import { TYPE_PRESETS } from '../studio/fonts.js';

test('new deck typography checks type, inheritance, hierarchy and palette', () => {
  const d = newDeck({ id: 'type' });
  const title = { id: 'title', text: '标题', textRole: 'heading', fontSize: 24, color: 'ABCDEF' };
  const body = { id: 'body', text: '内容', textRole: 'body', fontSize: 24 };
  d.slides.push({ id: 'one', elements: [title, body] });
  const codes = () => typographyIssues(d).map(i => i.code);
  assert.deepEqual(codes(), ['TYPE_SYSTEM', 'TYPE_HIERARCHY', 'TYPE_COLOR']);
  d.theme.type = TYPE_PRESETS[0].type;
  title.fontSize = 48;
  title.color = d.theme.colors.text;
  assert.deepEqual(codes(), []);
  title.fontFace = body.fontFace = 'Arial';
  assert.deepEqual(codes(), ['TYPE_ROLES']);
});
