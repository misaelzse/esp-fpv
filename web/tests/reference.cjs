// Convert the CC0 reference image to one synthetic PAL field for the decoder.
// The input hash pins scikit-image v0.22.0 / skimage/data/chelsea.png.
const {createHash} = require('node:crypto');
const {readFile, writeFile} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const {crc16} = await import('../stream.mjs');
  const input = await readFile(process.argv[2]);
  if (createHash('sha256').update(input).digest('hex') !== '596aa1e7cb875eb79f437e310381d26b338a81c2da23439704a73c4651e8c4bb') {
    throw Error('Expected the CC0 Chelsea image from scikit-image v0.22.0');
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const width = 320, height = 288;
    const gray = await page.evaluate(async ({src, width, height}) => {
      const image = new Image();
      image.src = 'data:image/png;base64,'+src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      context.drawImage(image,0,0,width,height);
      const pixels = context.getImageData(0,0,width,height).data, values = [];
      for (let i=0; i<pixels.length; i+=4) {
        values.push(Math.round((77*pixels[i]+150*pixels[i+1]+29*pixels[i+2])/256));
      }
      return values;
    },{src:input.toString('base64'), width, height});
    const rows = [];
    for (let y=0; y<height; y++) {
      const row = Buffer.alloc(12+width/2);
      row.set([0xc5,0x56,3,1,y,y>>8,width,width>>8,height,height>>8]);
      for (let i=0; i<width; i+=2) {
        row[10+i/2] = (gray[y*width+i] & 0xf0) | (gray[y*width+i+1] >> 4);
      }
      row.writeUInt16LE(crc16(row,2,row.length-2),row.length-2);
      rows.push(row);
    }
    await writeFile(path.resolve(__dirname,'../objects.stream'), Buffer.concat(rows));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
