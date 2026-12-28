import {askStudio} from './notice.js';
import { S, api, esc, openSheet, toast, curSlide } from './core.js';
import { stylesFor, removeStyle, stageStyle, browseStyles } from './kit-links.js';
import { insertElement } from './actions.js';
import {
  kinds,
  themes,
  styles,
  order,
  settings,
  example,
  templateList,
  chartFields,
  styleFields,
  chartAdvice,
  oneSeries,
  isPart,
  isXY,
  chartProblem,
} from './chart-model.js';
import { chartSVG, rankColor } from './chart-render.js';
import { parseTable, gridOf, dataFromGrid } from './chart-data.js';
import { FAMILIES } from './fonts.js';

const localKey = 'zuvo.charts.styles.v1';
const saved = () => {
  try {
    const a = JSON.parse(localStorage.getItem(localKey) || '[]');
    return Array.isArray(a)
      ? a
          .filter(
            (x) => x && order.includes(x.chartType) && styles.includes(x.chartTheme) && typeof x.name === 'string',
          )
          .slice(0, 50)
      : [];
  } catch {
    return [];
  }
};
const opt = (v, t) => '<option value="' + esc(v) + '">' + esc(t) + '</option>';
const styleProps = (d) =>
  Object.fromEntries(styleFields.filter((k) => k !== 'highlight' && Object.hasOwn(d, k)).map((k) => [k, d[k]]));
const variants = () => styles.map((t) => opt(t, themes[t].name)).join('');
const types = () => order.map((k) => opt(k, kinds[k][0])).join('');
// Show different use cases together. A category filter still compares all
// five treatments side by side instead of hiding them behind pagination.
function showcase(){
  const templates=templateList();
  const sequence=['column','line','doughnut','bar','radar','area','waterfall','grouped','bubble','stacked','pie','scatter'];
  const first=[0,3,1,2,4,0,1,4,3,2,0,4];
  return styles.flatMap((_,row)=>sequence.map((k,i)=>
    templates.find(item=>item.chartType===k&&item.chartTheme===styles[(first[i]+row)%styles.length])));
}
export function openCharts(existing) {
  const project = S.projectId,
    slide = curSlide()?.id,
    store = S.store;
  if (!store || !slide) return toast('先新建一页。');
  const { host, close } = openSheet('<div class="charts"></div>');
  host.querySelector('.sheet-card').classList.add('charts-sheet');
  const body = host.querySelector('.charts'),
    q = (s) => body.querySelector(s);
  let data = existing ? { chartTheme: 'consulting', ...structuredClone(existing) } : null,
    kind = '',
    style = '',
    search = '',
    mine = false, collection=false, communityItems=[];
  let rows = [],
    busy = false;
  const valid = () =>
    project === S.projectId &&
    slide === curSlide()?.id &&
    store === S.store &&
    body.isConnected &&
    host.classList.contains('on');
  const header = (t) =>
    '<header><div><h2>' +
    t +
    '</h2><span>Charts</span></div><button type="button" class="chart-close" aria-label="关闭">×</button></header>';
  function gallery() {
    body.innerHTML =
      header('图表库') +
      '<div class="chart-source"><button data-all>全部图表</button><button data-mine>个人模板</button><button data-collected>社区导入</button><span></span><button data-browse>从社区导入　↗</button></div>'+
      '<div class="chart-filters"><input type="search" placeholder="搜索图表或主题" aria-label="搜索图表" autofocus><select aria-label="图表类型">' +
      opt('', '全部类型') +
      types() +
      '</select><select aria-label="视觉风格">' +
      opt('', '全部风格') +
      variants() +
      '</select><span class="dim" role="status"></span></div><div class="chart-palette-row">'+
      styles.map(k=>'<button data-palette="'+k+'"><span>'+themes[k].colors.slice(0,4).map(color=>'<i style="background:#'+color+'"></i>').join('')+'</span>'+themes[k].name+'</button>').join('')+
      '</div><div class="chart-gallery"></div>';
    q('.chart-close').onclick = close;
    const field = q('input'),
      filters = body.querySelectorAll('select'),
      grid = q('.chart-gallery');
    field.value = search;
    filters[0].value = kind;
    filters[1].value = style;
    function redraw() {
      const list = (collection?communityItems.map(v=>({...v.style,id:v.id,name:v.name})):mine ? saved() : kind?templateList():showcase())
        .map((item, i) => ({ ...item, i }))
        .filter(
          (x) =>
            (!kind || x.chartType === kind) &&
            (!style || x.chartTheme === style) &&
            [x.name, x.chartType, kinds[x.chartType][0], themes[x.chartTheme].name, themes[x.chartTheme].en]
              .join(' ')
              .toLowerCase()
              .includes(search.toLowerCase()),
        );
      q('[role=status]').textContent = list.length + ' 款';
      q('[data-mine]').setAttribute('aria-pressed',String(mine));
      q('[data-all]').setAttribute('aria-pressed',String(!mine&&!collection));
      q('[data-collected]').setAttribute('aria-pressed',String(collection));
      for(const b of body.querySelectorAll('[data-palette]'))b.setAttribute('aria-pressed',String(b.dataset.palette===style));
      grid.replaceChildren();
      for (const entry of list) {
        const item = document.createElement('div'),
          b = document.createElement('button');
        b.type = 'button';
        b.dataset.template = entry.id || 'personal-' + entry.i;
        const obj = { ...example(entry.chartType, entry.chartTheme), ...styleProps(entry),
          ...(entry.w&&entry.h?{w:entry.w,h:entry.h}:{}) };
        if (chartProblem(obj)) continue;
        b.innerHTML =
          '<div class="chart-art">'+chartSVG(obj, 'thumb' + entry.i)+'</div>' +
          '<span><strong data-user>' +
          esc(mine||collection ? entry.name : kinds[entry.chartType][0]) +
          '</strong><small>' +
          esc(themes[entry.chartTheme].name) +
          '</small></span>';
        b.title=kinds[entry.chartType][1]+' · '+themes[entry.chartTheme].step;
        b.onclick = () => {
          data = obj;
          editor();
        };
        item.append(b);
        if (mine||collection) {
          const remove = document.createElement('button');
          remove.className = 'chart-delete';
          remove.textContent = '×';
          remove.title = '删除个人模板';
          remove.onclick = async () => {
            if(collection){
              try{await removeStyle('chart',entry.id);communityItems=communityItems.filter(x=>x.id!==entry.id);redraw();}
              catch(e){toast(e.message,{kind:'err'});}
              return;
            }
            const before = saved();
            before.splice(entry.i, 1);
            localStorage.setItem(localKey, JSON.stringify(before));
            redraw();
          };
          item.append(remove);
        }
        grid.append(item);
      }
      if (!list.length) grid.textContent = collection?'暂无匹配的社区图表。可从设计社区的图表详情导入。':mine ? '编辑图表时可保存个人模板，模板只保留样式。' : '没有匹配的图表';
    }
    filters[0].onchange = () => {
      kind = filters[0].value;
      redraw();
    };
    filters[1].onchange = () => {
      style = filters[1].value;
      redraw();
    };
    field.oninput = () => {
      search = field.value.trim();
      redraw();
    };
    const source=(personal,imported)=>{
      mine=personal;collection=imported;kind=style=search='';
      filters[0].value=filters[1].value=field.value='';redraw();
    };
    q('[data-mine]').onclick=()=>source(true,false);
    q('[data-all]').onclick=()=>source(false,false);
    q('[data-collected]').onclick=()=>source(false,true);
    q('[data-browse]').onclick=()=>browseStyles('chart',close);
    for(const b of body.querySelectorAll('[data-palette]'))b.onclick=()=>{
      style=b.dataset.palette===style?'':b.dataset.palette;
      filters[1].value=style;redraw();
    };
    stylesFor('chart').then(items=>{
      if(!valid()||!grid.isConnected)return;
      communityItems=items;
      q('[data-collected]').textContent='社区导入'+(items.length?' · '+items.length:'');
      if(collection)redraw();
    }).catch(e=>{if(valid()&&grid.isConnected)q('[role=status]').textContent=e.message;});
    redraw();
  }
  function editor() {
    rows = gridOf(data);
    body.innerHTML =
      header(existing ? '编辑图表' : '插入图表') +
      '<div class="chart-space"><div class="chart-main"><div class="chart-preview" data-user></div>' +
      '<div class="chart-tools"><b>数据</b><button class="btn sm" data-row>＋ 行</button><button class="btn sm" data-series>＋ 系列</button>' +
      '<select data-sheet aria-label="工作表" hidden></select><button class="btn sm" data-import>导入 Excel / CSV</button><input hidden type="file" accept=".xlsx,.csv,.tsv"><small>可从 Excel 粘贴</small></div>' +
      '<div class="chart-scroll"><table data-user></table></div></div><aside class="chart-form">' +
      '<div class="chart-dimensions"><div><b>图表尺寸</b><small>像素</small></div><div class="chart-dims">'+
      '<label>宽度<input type="number" required data-dim="w" aria-label="图表宽度" min="1" max="1280"></label>'+
      '<label>高度<input type="number" required data-dim="h" aria-label="图表高度" min="1" max="720"></label></div>'+
      '<input type="range" aria-label="拖动改变高度" data-height min="70" max="720" step="1">'+
      '<div class="chart-ratios"><button data-size="wide">宽幅</button><button data-size="regular">常规</button><button data-size="side">半屏</button></div></div>'+
      '<label>类型<select data-p="chartType">' +
      types() +
      '</select></label>' +
      '<label>视觉主题<select data-p="chartTheme">' +
      variants() +
      '</select></label>' +
      '<label>标题<input data-p="title" maxlength="180" data-user></label><label>单位<input data-p="unit" maxlength="28" data-user></label>' +
      '<label>面积含义<input data-p="sizeTitle" maxlength="48" data-user></label>' +
      '<label>字体<select data-p="fontFace">' +
      opt('', '跟随主题') +
      FAMILIES.map((f) => opt(f.face, f.label)).join('') +
      '</select></label>' +
      '<label>字号<input data-p="fontSize" type="number" min="4" max="400" step="any" placeholder="自动"></label>' +
      '<label>强调类别<select data-p="highlight"></select></label>' +
      '<div class="chart-color"></div><label>背景<input type="color" data-bg></label>' +
      '<label data-knob>图形参数<input type="range"></label>' +
      '<div class="chart-flags"><label><input type="checkbox" data-p="showValues">数值</label><label><input type="checkbox" data-p="showLegend">图例</label></div>' +
      '<label>入场动画<select data-p="motion">' +
      (existing ? opt('keep', '保留现有') : '') +
      opt('none', '无') +
      opt('theme', '主题建议') +
      opt('rise', '浮入') +
      opt('fade', '淡入') +
      opt('wipe-right', '向右擦除') +
      opt('wipe-up', '向上擦除') +
      '</select></label>' +
      '<div data-axis><label>下界<input data-p="yMin" type="number" step="any" placeholder="自动"></label><label>上界<input data-p="yMax" type="number" step="any" placeholder="自动"></label></div>' +
      '<p class="chart-guide"></p></aside></div>' +
      '<footer>' +
      (existing ? '' : '<button class="btn" data-back>返回图表库</button>') +
      '<button class="btn" data-share>分享样式</button><button class="btn" data-save>保存为个人模板</button><span role="status" aria-live="polite"></span><button class="btn primary" data-ok>' +
      (existing ? '应用修改' : '插入图表') +
      '</button></footer>';
    q('.chart-close').onclick = close;
    if (!existing)
      q('[data-back]').onclick = () => {
        if (!busy) gallery();
      };
    const field = (k) => q('[data-p="' + k + '"]'),
      status = q('[role=status]'),
      ok = q('[data-ok]');
    const issue = (msg) => {
      q('.chart-preview').classList.add('invalid');
      status.textContent = msg;
      status.classList.add('error');
      ok.disabled = true;
    };
    const info = (msg) => {
      status.classList.remove('error');
      status.textContent = msg;
    };
    const widthInput=q('[data-dim=w]'),heightInput=q('[data-dim=h]'),heightSlider=q('[data-height]');
    function dimensions(){
      widthInput.value=+data.w.toFixed(2);heightInput.value=+data.h.toFixed(2);heightSlider.value=heightInput.value;
    }
    dimensions();
    for(const el of [widthInput,heightInput]){
      el.step='any';
      if(existing)el.max=String(Math.max(Number(el.max),data[el.dataset.dim]));
      el.oninput=()=>{
        if(!el.checkValidity())return issue('请检查图表宽高');
        data[el.dataset.dim]=Number(el.value);
        heightSlider.value=data.h;preview();
      };
    }
    heightSlider.oninput=()=>{data.h=Number(heightSlider.value);heightInput.value=data.h;preview();};
    for(const b of body.querySelectorAll('[data-size]'))b.onclick=()=>{
      [data.w,data.h]=({wide:[1120,345],regular:[900,520],side:[558,422]})[b.dataset.size];
      dimensions();preview();
    };
    function preview() {
      try {
        if(!widthInput.checkValidity()||!heightInput.checkValidity())return issue('请检查图表宽高');
        const previous = data;
        data = dataFromGrid(rows, data);
        if (
          previous.series.length !== data.series.length ||
          previous.categories.length !== data.categories.length ||
          (!data.colors &&
            ['column', 'bar'].includes(data.chartType) &&
            data.series[0].values.some((v, i) => v !== previous.series[0].values[i]))
        )
          appearance();
        const set = settings(data);
        q('.chart-preview').classList.remove('invalid');
        q('.chart-preview').innerHTML = chartSVG(data, 'chartPreview');
        const guide = kinds[data.chartType][1] + '。' + set.step;
        q('.chart-guide').textContent =
          guide +
          (isXY(data.chartType)
            ? ' 首列输入 X，后续列填写 Y' + (data.chartType === 'bubble' ? ' 和气泡面积。' : '。')
            : '');
        info(chartAdvice(data)[0] || (existing ? '应用后可撤销' : '示例数据可替换'));
        ok.disabled = busy;
      } catch (err) {
        issue(err.message);
      }
    }
    function appearance() {
      const k = data.chartType,
        set = settings(data),
        b = q('[data-bg]'),
        knob = q('[data-knob]'),
        slider = knob.querySelector('input');
      const [key, title, min, max, step, current] =
        k === 'doughnut'
          ? ['holeSize', '内径 %', 15, 90, 1, set.hole]
          : ['bar', 'column', 'grouped', 'stacked', 'waterfall'].includes(k)
            ? ['barRatio', '柱宽', 0.1, 0.9, 0.01, set.bar]
            : ['lineWidth', '线宽', 0.5, 14, 0.5, set.stroke];
      field('sizeTitle').parentElement.hidden = k !== 'bubble';
      q('[data-axis]').hidden = isPart(k);
      knob.hidden = k === 'pie' || isXY(k);
      knob.firstChild.nodeValue = title;
      Object.assign(slider, { min, max, step, value: current });
      slider.oninput = () => {
        data[key] = +slider.value;
        preview();
      };
      b.value = '#' + set.paper;
      b.oninput = () => {
        data.chartBackground = b.value.slice(1);
        preview();
      };
      q('.chart-color').innerHTML = '<b>配色</b><div></div><button class="link">还原</button>';
      const a = q('.chart-color div');
      for (
        let i = 0;
        i <
        Math.min(
          12,
          Math.max(
            1,
            k === 'waterfall'
              ? 3
              : oneSeries(k) || (data.series.length === 1 && ['bar', 'column'].includes(k))
                ? data.categories.length
                : data.series.length,
          ),
        );
        i++
      ) {
        const sw = document.createElement('input');
        sw.type = 'color';
        const ranked = data.series.length === 1 && ['bar', 'column'].includes(k);
        sw.value = '#' + (ranked ? rankColor(data, i) : set.colors[i % set.colors.length]);
        sw.ariaLabel =
          '颜色 ' +
          (k === 'waterfall'
            ? ['合计', '增加', '减少'][i]
            : ranked || isPart(k)
              ? data.categories[i]
              : data.series[i].name);
        sw.title = sw.ariaLabel;
        sw.oninput = () => {
          if (ranked) {
            delete data.highlight;
            field('highlight').value = '';
          }
          data.colors = [...a.querySelectorAll('input')].map((t) => t.value.slice(1));
          preview();
        };
        a.append(sw);
      }
      q('.chart-color button').onclick = () => {
        for (const a of ['colors', 'chartBackground', 'barRatio', 'holeSize', 'lineWidth', 'highlight'])
          delete data[a];
        sync();
        preview();
      };
      const index = field('highlight');
      index.innerHTML =
        opt('', '自动') +
        rows
          .slice(1)
          .map((r, i) => opt(String(i), r[0]))
          .join('');
      index.value = data.highlight ?? '';
      index.parentElement.hidden = !['line', 'bar', 'column'].includes(k) || data.series.length > 1;
    }
    function table() {
      const dom = q('table');
      dom.replaceChildren();
      q('[data-series]').disabled = oneSeries(data.chartType);
      for (const [i, row] of rows.entries()) {
        const tr = dom.insertRow();
        row.forEach((value, j) => {
          const cell = tr.insertCell(),
            input = document.createElement('input');
          input.value = value;
          input.ariaLabel = '第 ' + (i + 1) + ' 行第 ' + (j + 1) + ' 列';
          input.dataset.cell = i + '-' + j;
          if (!i && !j) input.readOnly = true;
          input.oninput = () => {
            rows[i][j] = input.value;
            preview();
            if (j === 0 && i) appearance();
          };
          input.onpaste = (ev) => {
            const str = ev.clipboardData.getData('text/plain');
            if (!/[\t\r\n]/.test(str)) return;
            ev.preventDefault();
            try {
              const patch = parseTable(str);
              if (i === 0 && j === 0) return importRows(patch);
              if (i + patch.length > 501 || j + Math.max(...patch.map((r) => r.length)) > 25)
                throw Error('粘贴范围过大');
              const next = structuredClone(rows);
              patch.forEach((line, y) =>
                line.forEach((v, x) => {
                  (next[i + y] ??= [])[j + x] = v;
                }),
              );
              importRows(next);
            } catch (err) {
              info(err.message);
            }
          };
          cell.append(input);
          if (
            i === 0 &&
            j > 0 &&
            (data.chartType !== 'bubble' || j % 2) &&
            row.length > (data.chartType === 'bubble' ? 3 : 2)
          ) {
            const remove = document.createElement('button');
            remove.textContent = '×';
            remove.title = '删除系列';
            remove.onclick = () => {
              for (const r of rows) r.splice(j, data.chartType === 'bubble' ? 2 : 1);
              table();
              preview();
              appearance();
            };
            cell.append(remove);
          }
        });
        if (i && rows.length > 2) {
          const b = document.createElement('button');
          b.title = '删除行';
          b.textContent = '×';
          b.onclick = () => {
            rows.splice(i, 1);
            delete data.highlight;
            table();
            preview();
            appearance();
          };
          tr.insertCell().append(b);
        }
      }
    }
    function sync() {
      for (const k of [
        'chartType',
        'chartTheme',
        'title',
        'unit',
        'sizeTitle',
        'fontFace',
        'fontSize',
        'yMin',
        'yMax',
      ])
        field(k).value = data[k] ?? '';
      field('showLegend').checked =
        data.showLegend ?? (data.series.length > 1 || isPart(data.chartType) || data.chartType === 'bubble');
      field('showValues').checked = data.showValues !== false;
      table();
      appearance();
    }
    for (const key of [
      'title',
      'unit',
      'sizeTitle',
      'fontFace',
      'fontSize',
      'yMin',
      'yMax',
      'highlight',
      'showValues',
      'showLegend',
    ]) {
      const input = field(key);
      input.oninput = () => {
        if (input.type === 'checkbox') data[key] = input.checked;
        else if (input.value === '') delete data[key];
        else
          data[key] = ['fontSize', 'highlight', 'yMin', 'yMax'].includes(key) ? Number(input.value) : input.value;
        if (key === 'highlight') appearance();
        if (key === 'fontSize' && input.value && !input.checkValidity()) return issue('字号范围为 4 到 400');
        preview();
      };
    }
    field('chartTheme').onchange = () => {
      data.chartTheme = field('chartTheme').value;
      for (const k of ['colors', 'chartBackground', 'barRatio', 'holeSize', 'lineWidth']) delete data[k];
      sync();
      preview();
    };
    field('chartType').onchange = async () => {
      const next = field('chartType').value,
        old = data.chartType;
      if (oneSeries(next) && rows[0].length > (old === 'bubble' ? 3 : 2)) {
        field('chartType').value = old;
        info('请先删除多余系列，避免丢失数据');
        return;
      }
      if (next === 'bubble' && old !== 'bubble')
        rows = rows.map((r, i) => [r[0], ...r.slice(1).flatMap((v) => [v, i ? '' : v + ' · 大小'])]);
      if (old === 'bubble' && next !== 'bubble') {
        if (!await askStudio('切换图表类型','转换将移除气泡大小列，继续吗？')) {
          field('chartType').value = old;
          return;
        }
        rows = rows.map((r) => r.filter((_, i) => !i || i % 2));
      }
      data.chartType = next;
      if (next !== 'bubble') delete data.sizeTitle;
      rows[0][0] = isXY(next) ? 'X' : '类别';
      delete data.highlight;
      delete data.yMin;
      delete data.yMax;
      sync();
      preview();
    };
    function importRows(next) {
      const obj = dataFromGrid(next, { ...data, highlight: undefined, yMin: undefined, yMax: undefined });
      data = obj;
      rows = next;
      sync();
      preview();
    }
    const file = q('input[type=file]'),
      choose = q('[data-sheet]');
    let sheets = [];
    choose.onchange = () => {
      try {
        importRows(sheets[+choose.value].rows);
      } catch (err) {
        issue(err.message);
      }
    };
    q('[data-import]').onclick = () => file.click();
    file.onchange = async () => {
      const [f] = file.files;
      if (!f || busy) return;
      file.value = '';
      busy = true;
      ok.disabled = true;
      q('[data-import]').disabled = true;
      try {
        if (f.size > 8 * 1024 * 1024) throw Error('请选择小于 8 MB 的文件');
        if (/\.xlsx$/i.test(f.name)) {
          const result = await api('/chart-workbook', {
            method: 'POST',
            headers: { 'content-type': 'application/octet-stream' },
            body: f,
          });
          sheets = result.sheets;
        } else if (/\.(csv|tsv)$/i.test(f.name)) {
          sheets = [{ name: f.name, rows: parseTable(await f.text()) }];
        } else throw Error('仅支持 .xlsx、.csv、.tsv');
        if (!valid()) return;
        choose.hidden = sheets.length < 2;
        choose.innerHTML = sheets.map(({ name }, i) => opt(i, name)).join('');
        busy = false;
        choose.onchange();
      } catch (err) {
        issue(err.message);
      } finally {
        busy = false;
        if (valid()) q('[data-import]').disabled = false;
      }
    };
    q('[data-row]').onclick = () => {
      if (rows.length > 500) return info('最多 500 行');
      rows.push(rows[0].map(() => ''));
      table();
      preview();
      q('tr:last-child input').focus();
    };
    q('[data-series]').onclick = () => {
      const b = data.chartType === 'bubble';
      if (rows[0].length >= (b ? 25 : 13)) return info('最多 12 个系列');
      for (const [i, r] of rows.entries()) {
        r.push(i ? '' : '系列 ' + (b ? (r.length + 1) / 2 : r.length));
        if (b) r.push(i ? '' : '大小');
      }
      field('showLegend').checked = data.showLegend = true;
      table();
      preview();
      q('tr').querySelector('td:last-child input')?.focus();
    };
    q('[data-share]').onclick=async()=>{
      if(ok.disabled||!valid())return;
      const name=await askStudio('样式名称','分享图表样式到设计社区。只使用示例数据，当前数据表、标题和单位不会上传。请填写样式名。',{value:kinds[data.chartType][0]+' · '+themes[data.chartTheme].name,limit:60});
      if(!name)return;
      stageStyle('chart',{chartType:data.chartType,w:data.w,h:data.h,...styleProps(data)},name,q('[data-share]'),close);
    };
    q('[data-save]').onclick = async () => {
      if (ok.disabled) return;
      const name = await askStudio('模板名称','只保存样式，不保存数据。',{
        value:kinds[data.chartType][0] + ' · ' + themes[data.chartTheme].name,limit:60,
      });
      if (!name) return;
      const savedItems = saved();
      if (savedItems.length >= 50) return info('请先移除不用的模板');
      try {
        localStorage.setItem(
          localKey,
          JSON.stringify([
            { name: name.slice(0, 60), chartType: data.chartType, w:data.w, h:data.h, ...styleProps(data) },
            ...savedItems,
          ]),
        );
        info('已保存到本机个人模板');
      } catch {
        info('本地存储不可用');
      }
    };
    ok.onclick = async () => {
      if (!valid() || busy) return;
      busy = true;
      ok.disabled = true;
      try {
        await store.settle();
      } catch {
        return issue('未能同步文稿，请重新打开');
      } finally {
        busy = false;
      }
      if (!valid() || busy) return;
      if (!field('fontSize').checkValidity()) return issue('请检查字号');
      if (!field('yMin').checkValidity() || !field('yMax').checkValidity()) return issue('请检查坐标轴范围');
      preview();
      if (ok.disabled) return;
      const m = field('motion').value;
      const props = {w:data.w,h:data.h,...Object.fromEntries(chartFields.map((k) => [k, data[k] ?? null]))};
      if (m !== 'keep')
        props.motion =
          m === 'none'
            ? null
            : m === 'theme'
              ? themes[data.chartTheme].motion
              : { effect: m, trigger: 'after', duration: 560 };
      if (existing) {
        const target = curSlide().elements.find((e) => e.id === existing.id);
        if (!target || target.locked || target.rev !== existing.rev)
          return issue('图表已变化或已锁定，请重新打开');
        if(data.w!==existing.w)props.x=Math.max(0,Math.min(target.x,1280-data.w));
        if(data.h!==existing.h)props.y=Math.max(0,Math.min(target.y,720-data.h));
        store.commit([{ op: 'update_element', element_id: existing.id, props }], '编辑图表');
      } else
        insertElement('chart', {
          type: 'chart',
          w: data.w,
          h: data.h,
          ...Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)),
        });
      close();
      document.querySelector('.tabs [data-tab=design]').click();
    };
    field('motion').value = existing ? 'keep' : 'theme';
    sync();
    preview();
  }
  if (existing) editor();
  else gallery();
}
