// node tools/draw-mark.mjs [--icons DIRECTORY]
// rsvg-convert draws the social preview and optional launcher PNGs.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const media=new URL('../docs/media/',import.meta.url);
mkdirSync(media,{recursive:true});
const ink='#0f2130', paper='#f0f6fd', amber='#ffb744';
const svg=(w,h,title,art)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}">
  <title>${title}</title>
${art}
</svg>\n`;

// A 96-unit silhouette with a pixel inscription. All glyphs are paths.
const alphabet={
  'E':'111111/011001/011000/011110/011000/011001/111111',
  'S':'011110/110011/110000/011110/000011/110011/011110',
  'P':'111110/011011/011011/011110/011000/011000/111100',
  'F':'111111/011001/011000/011110/011000/011000/111100',
  'V':'110011/110011/110011/110011/110011/011110/001100',
  '-':'00000/00000/00000/11111/00000/00000/00000',
  '2':'01110/11011/00011/00110/01100/11001/11111',
  '.':'00/00/00/00/00/11/11',
  ' ':'00/00/00/00/00/00/00',
  '4':'00011/00111/01011/10011/11111/00011/00011',
  '5':'11111/11000/11110/00011/00011/11011/01110',
  '8':'01110/11011/11011/01110/11011/11011/01110',
  'G':'01111/11001/11000/11011/11001/11001/01111',
  'H':'11011/11011/11011/11111/11011/11011/11011',
  'z':'00000/00000/11111/00011/00110/01100/11111',
};
function line(words,top,step) {
  let x=24, d='';
  for(const letter of words) {
    const rows=alphabet[letter].split('/');
    rows.forEach((row,i)=>{
      for(const run of row.matchAll(/1+/g)) {
        const width=.75*run[0].length;
        d+=`M${x+.75*run.index} ${top+step*i}h${width}v${step}h-${width}Z`;
      }
    });
    x+=(rows[0].length+1)*.75;
  }
  return '<path d="'+d+'"/>';
}
function inscription(bands) {
  return line('ESP-FPV',28.5,1.5)+bands.map((band,i)=>
    `<g id="band-${i+1}">${band?line(band+' GHz',42+i*7.5,.75):''}</g>`
  ).join('');
}
const circle=(x,y,r)=>`M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
const rotors=[15,81].flatMap(x=>[15,81].map(y=>
  '<path fill-rule="evenodd" d="'+circle(x,y,13.5)+circle(x,y,8)+'"/>'
)).join('');
const pins=[34,45,56].map(x=>`M${x} 14h6v10h-6ZM${x} 72h6v10h-6ZM14 ${x}h10v6H14ZM72 ${x}h10v6H72Z`).join('');
const arms='<path d="M20.4 25.6 25.6 20.4 34.6 29.4 29.4 34.6ZM20.4 70.4 25.6 75.6 34.6 66.6 29.4 61.4ZM70.4 20.4 75.6 25.6 66.6 34.6 61.4 29.4ZM70.4 75.6 75.6 70.4 66.6 61.4 61.4 66.6Z"/>';
const perimeter=arms+rotors+'<path d="'+pins+'"/>';
const small=`<g stroke="none">${perimeter.replace("34.6 29.4 29.4 34.6","30.6 25.4 25.4 30.6")}<path fill-rule="evenodd" d="M29 23h38q6 0 6 6v38q0 6 -6 6H29q-6 0 -6 -6V29q0 -6 6 -6Z${circle(34,34,4)}"/></g>`;
const mark=`<defs>
    <mask id="outside"><rect width="96" height="96" fill="white"/><rect x="21" y="21" width="54" height="54" rx="4" fill="black"/></mask>
    <mask id="die" maskUnits="userSpaceOnUse" x="0" y="0" width="96" height="96">
      <rect width="96" height="96" fill="white"/><circle cx="24.75" cy="23.25" r="1.55" fill="black"/>
      <g fill="black">${inscription(['2.4','5.8','',''])}</g>
    </mask>
  </defs>
  <g mask="url(#outside)">${perimeter}</g><rect x="19" y="19" width="58" height="58" rx="5" mask="url(#die)"/>`;

// Lettering is made of paths so each viewer has the same shapes.
const p=`<path fill-rule="evenodd" d="M0 18h8v4Q12 17 20 17C41 17 41 53 20 53Q13 53 9 49V65H0Z M9 35C9 48 27 48 27 35S9 22 9 35Z"/>`;
const lettering=color=>`
  <g fill="${color}">
    <path fill-rule="evenodd" d="M34 38H9Q11 50 26 42L32 47C22 58 0 54 0 35C0 11 37 10 34 38ZM9 32H25C24 22 11 22 9 32Z"/>
    <path transform="translate(38)" d="M30 22L25 28C20 24 10 23 10 27C10 32 31 28 31 42Q31 53 16 53Q6 53 0 47L5 41C11 46 22 48 22 43C22 37 1 41 1 28Q1 17 16 17Q24 17 30 22Z"/>
    <g transform="translate(74)">${p}</g>
    <rect x="117" y="31" width="21" height="8" rx="3" fill="${amber}"/>
    <path transform="translate(141)" d="M6 52V26H0V18H6V16Q6 2 20 2H26V10H21Q15 10 15 16V18H25V26H15V52Z"/>
    <g transform="translate(170)">${p}</g>
    <path transform="translate(207)" d="M0 18H10L19 42L28 18H38L24 52H14Z"/>
  </g>`;
const wordmark=color=>`<g fill="${color}">${mark}</g>
  <g transform="translate(116 18)">${lettering(color)}</g>`;
function write(name,content){writeFileSync(new URL(name,media),content);}
write('mark.svg',svg(96,96,'esp-fpv',`<g fill="${amber}">${mark}</g>`));
write('mark-small.svg',svg(96,96,'esp-fpv',`<g fill="${amber}">${small}</g>`));
for(const [name,color] of [['wordmark',ink],['wordmark-dark',paper]])
  write(name+'.svg',svg(364,96,'esp-fpv',wordmark(color)));

const card=svg(1280,640,'esp-fpv',`
  <rect width="1280" height="640" fill="#101419"/>
  <g transform="translate(148 119) scale(4.15)" fill="${amber}">${mark}</g>
  <g transform="translate(625 165) scale(2.01)">${lettering(paper)}</g>
  <text x="633" y="374" font-family="sans-serif" font-size="36" fill="${paper}">Analog video over USB</text>
  <text x="633" y="432" font-family="sans-serif" font-size="32" fill="#b8c4d1">ESP32-C5  /  5.8 GHz</text>`);
function render(name,content) {
  const result=spawnSync('rsvg-convert',['-o',fileURLToPath(new URL(name,media))],{input:content});
  if(result.status!==0) throw result.error||Error(result.stderr.toString());
}
render('preview.png',card);

// One self-contained symbol in both viewers and in the offline copies.
const favicon='data:image/svg+xml,'+encodeURIComponent(svg(96,96,'esp-fpv',`<g fill="${amber}">${small}</g>`));
for(const name of ['index.html','capturadora.html']) {
  const path=new URL('../web/'+name,import.meta.url);
  const html=readFileSync(path,'utf8')
    .replace(/<link rel="icon" href="[^"]*">/,`<link rel="icon" href="${favicon}">`)
    .replace(/<symbol id="fpv-mark"[^\n]*\n +/,'')
    .replace('<symbol id="radio"',`<symbol id="fpv-mark" viewBox="0 0 96 96" fill="currentColor">${small}</symbol>\n      <symbol id="radio"`)
    .replace('<use href="#radio"/></svg>esp-fpv','<use href="#fpv-mark"/></svg>esp-fpv');
  writeFileSync(path,html);
}

// The diagram and chart share the mark's palette. Coordinates use a phone-friendly viewBox.
function diagram(es){
  const words=es?['Video analógico','Visor','Control en banco','Mando','Telemetría','5,8 GHz']:['Analog video','Viewer','Bench control','Controls','Telemetry','5.8 GHz'];
  const [video,viewer,bench,panel,telemetry,carrier]=words;
  const blue='#81ccff';
  const airframe=`
  <g fill="${amber}">
    <rect x="1" y="7" width="25" height="6" rx="3"/>
    <rect x="38" y="7" width="25" height="6" rx="3"/>
    <path d="M10 17h7v8h-7zM47 17h7v8h-7zM18 48h6v10h-6zM29 48h6v10h-6zM40 48h6v10h-6z"/>
    <rect x="7" y="21" width="50" height="31" rx="8"/>
  </g>
  <circle cx="32" cy="36" r="12" fill="${ink}"/>
  <circle cx="32" cy="36" r="5" fill="${amber}"/>`;
  const drone=y=>`<g transform="translate(70 ${y-38}) scale(1.15)">${airframe}</g>`;
  const chip=(y,name,color)=>`<g transform="translate(360 ${y})">
    <path d="M-28 -37v13M-10 -37v13M9 -37v13M27 -37v13M-28 37V24M-10 37V24M9 37V24M27 37V24" stroke="${color}" stroke-width="5"/>
    <rect x="-44" y="-27" width="88" height="54" rx="9" fill="${color}"/>
    <text y="11" font-size="32" fill="${ink}">${name}</text>
  </g>`;
  const display=(y,content)=>`<g transform="translate(614 ${y})">
    <rect x="-43" y="-31" width="86" height="56" stroke="#f2f8ff" rx="8" fill="none" stroke-width="5"/>
    <path d="M-24 36h48" stroke="#f2f8ff" stroke-width="5"/>
    ${content}
  </g>`;
  const arrow=(x,y,dir=1)=>`<g transform="translate(${x} ${y}) scale(${dir} 1)">
    <path d="M-56 0H56m-14-12L56 0 42 12" stroke="${dir===1?amber:blue}" fill="none" stroke-width="6"/>
  </g>`;
  return svg(720,512,es?'Video y radio por USB':'Video and radio over USB',`
  <rect width="720" height="512" fill="${ink}" rx="24"/>
  <g font-family="sans-serif" font-size="24" fill="${paper}" font-weight="bold" text-anchor="middle" stroke-linecap="round" stroke-linejoin="round">
    <text x="32" y="48" font-size="29" fill="${amber}" text-anchor="start">${video}</text>
    ${drone(128)}${chip(128,'C5',amber)}
    ${display(128,'<path fill="#ffb744" d="M-8 -20L18 -3 -8 14Z"/>')}
    ${arrow(231,128)}${arrow(490,128)}
    <text x="231" y="103">${carrier}</text><text x="490" y="103">USB</text>
    <text x="107" y="198">Air65</text><text x="360" y="198">ESP32-C5</text><text x="614" y="198">${viewer}</text>
    <path d="M32 226H688" stroke="#385167" stroke-width="2"/>
    <text x="32" y="273" fill="${blue}" font-size="29" text-anchor="start">${bench}</text>
    ${drone(350)}${chip(350,'C3',blue)}
    ${display(350,'<g stroke="#81ccff" stroke-width="5" fill="none"><circle cx="-19" cy="-4" r="11"/><circle cx="19" cy="-4" r="11"/></g>')}
    ${arrow(231,350,-1)}${arrow(490,350,-1)}
    <text x="231" y="324">ELRS</text><text x="490" y="324">USB</text>
    <text x="107" y="422">Air65</text><text x="360" y="422">ESP32-C3</text><text x="614" y="422">${panel}</text>
    <g stroke="${blue}" fill="none" stroke-width="4">
      <path d="M107 443v26H247M473 469H614V443" stroke-dasharray="6 9"/>
      <path d="M604 454L614 443 624 454"/>
    </g>
    <text x="360" y="476" fill="${blue}">${telemetry}</text>
  </g>`);
}
write('how-it-works.svg',diagram(false));
write('como-funciona.svg',diagram(true));

// Measured values and conditions are in docs/video-measurements.md.
const bars=[[4,8.3],[10,23],[11,24.7],[14,29.3],[21,58.2]].map(([version,rate],i)=>`
  <g transform="translate(0 ${i*54+20})">
    <text x="90" y="28" text-anchor="end">v${version}</text>
    <rect x="119" y="4" width="${Math.round(rate*7)}" height="30" rx="7" fill="${i===4?amber:'#81ccff'}"/>
    <text x="559" y="28">${rate.toFixed(1)} Hz</text>
  </g>`).join('');
write('usb-rates.svg',svg(720,294,'Air65 · NTSC · 160 × 120 · USB',`
  <rect width="720" height="294" rx="22" fill="${ink}"/>
  <g font-size="28" font-weight="bold" font-family="sans-serif" fill="${paper}">${bars}
  </g>`));

// Use a safe inset for launcher masks. Keep the reduced silhouette for small sizes.
if(process.argv[2]==='--icons'){
  if(!process.argv[3])throw Error('Choose an icon output directory');
  const dir=resolve(process.argv[3]);
  mkdirSync(dir,{recursive:true});
  for(const size of [16,24,32,192,512,1024]){
    const chip=size<=32 ? small : mark;
    const art=(size<192 ? '' : '<rect width="96" height="96" fill="'+ink+'"/>')+
      '<g fill="'+amber+'" transform="'+(size<192?'':'translate(15 15) scale(.6875)')+'">'+chip+'</g>';
    const png=spawnSync('rsvg-convert',['-w',String(size),'-h',String(size),'-o',resolve(dir,'icon-'+size+'.png')],{input:svg(96,96,'esp-fpv',art)});
    if(png.status!==0) throw png.error||Error(png.stderr.toString());
  }
}
