import {juryLayout} from './jury-layout.js';

const rows=[
  ['cover','题名',1,{
    title:'水稻倒伏巡检与收割派工',
    lead:'一场风雨过后，哪块田先收？',images:['@air'],
    items:[{label:'服务对象',text:'农机合作社'},{label:'项目方向',text:'智慧农业'}]
  }],
  ['process','工单',3,{
    title:'从巡检到回单，',highlight:'四次交接用同一田号',
    lead:'以 07 号田为例，巡检员标出疑点，田管员再去核对入口。',
    images:['@map','@check','@unit','@drive'],
    items:[
      {label:'标出地块',text:'圈定 18 亩作业范围',note:'保留田号与坐标'},
      {label:'到田复核',text:'拍清倒伏方向',note:'标注东侧机耕道'},
      {label:'调配机具',text:'核对机型与通行条件',note:'通知机手试收'},
      {label:'机手回单',text:'回传实际收割面积',note:'记录暂停原因'}
    ],key:'调度员打开 07 号工单，就能查到入口、机手和作业进度。'
  }],
  ['focus','拆解',4,{
    title:'一套田间设备，',highlight:'从采集到地面校核',
    lead:'现场设备与地块记录按田号配对',
    images:['@unit','@camera','@battery','@panel','@meter'],
    anchors:[[.26,.625],[.76,.412],[.52,.77],[.885,.785]],
    items:[
      {label:'云台相机',text:'从影像圈出疑点',note:'保留原片与拍摄时间'},
      {label:'备用电池',text:'按架次登记电量',note:'换电后接续上次航线'},
      {label:'地图定位',text:'将入口落到地图上',note:'机手按点位进田'},
      {label:'现场量测',text:'核对地块与收割范围',note:'登记作业结果'}
    ],key:'发现积水或入口不明时，先退回核实，再安排机具。'
  }],
  ['ledger','测算',7,{
    title:'按每亩 6 元测算，',highlight:'一季服务 3,000 亩保本',
    lead:'航拍巡田、现场核验和派工跟踪',
    images:['@unit'],rows:[['测算项目','金额'],['每亩收费','6 元'],['每亩变动成本','3 元'],['每亩贡献','3 元'],['每季固定成本','9,000 元']],
    metrics:[{label:'每亩收费',value:'6',formula:'按当季作业面积计费'},
      {label:'每亩贡献',value:'3',formula:'6 元 − 3 元'},
      {label:'保本服务面积',value:'3,000',formula:'9,000 元 ÷ 3 元/亩'}],
    series:[{name:'面积（亩）',values:[1500,3000,4500,6000]},{name:'结余（元）',values:[-4500,0,4500,9000]}],
    key:'单价若降至每亩 5 元，保本规模将升至 4,500 亩。'
  }]
];

export function competitionStudy(){
  const theme={fontFace:'Microsoft YaHei',colors:{primary:'114CA5',text:'142E4E',background:'FFFFFF'},
    type:{heading:{face:'STZhongsong',weight:700},body:{face:'Microsoft YaHei',weight:400},
      caption:{face:'Microsoft YaHei',weight:700},numeral:{face:'Impact',weight:400}}};
  const pages=rows.map(([kind,tab,page,data])=>{
    const elements=juryLayout('jury-'+kind,'sample'+page,{...data,page,total:8,brand:'稻尺'});
    for(const e of elements)if(e.type==='text'){
      const style=theme.type[e.textRole];
      e.fontFace=style.face;
      if(e.bold===undefined)e.bold=style.weight>=600;
    }
    return {title:'稻尺 · '+tab,tab,background:'FFFFFF',elements};
  });
  return {id:'competition',name:'国赛路演 Competition Pitch',f:{},theme,pages,
    zh:'用田块工单讲清派工，用设备特写解释核验，用成本表和曲线核对保本量。开启后按本项目材料编排，保留自选字体、风格和动画。',
    c:{bg:'F2F9FF',accent:'EDAE38',ink:'103E90'}};
}
