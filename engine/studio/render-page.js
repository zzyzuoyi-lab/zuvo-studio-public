import { renderSlide } from './render.js';

const q = new URLSearchParams(location.search);
const token = q.get('token');
const project = q.get('project');
const res = await fetch(`/api/projects/${encodeURIComponent(project)}`, { headers: { 'x-zppt-token': token } });
const { deck } = await res.json();
const slide = deck.slides.find((s) => s.id === q.get('slide')) || deck.slides[0];
if (slide) renderSlide(slide, deck.theme, { container: document.getElementById('stage'), assetUrl: (src) => `/api/projects/${project}/${src}?token=${token}` });
await document.fonts.ready;
document.body.dataset.ready = '1';
