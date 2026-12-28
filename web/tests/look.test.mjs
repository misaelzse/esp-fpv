import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PictureLook} from '../look.mjs';

function picture(...gray) {
  return {width:gray.length,seq:1,rgba:Uint8ClampedArray.from(gray.flatMap(v=>[v,v,v,255]))};
}
function paint(look,pic) {
  const result = new Uint8ClampedArray(pic.rgba.length);
  look.paint(pic,result);
  return [...result];
}

test('display palettes leave the input unchanged and map the darkest and brightest pixels',()=>{
  const look=new PictureLook(), pic=picture(0,255), source=[...pic.rgba];
  assert(!look.active);
  assert.deepEqual(paint(look,pic),source);
  look.palette='color';
  assert.deepEqual(paint(look,pic),[5,5,26,255,252,253,191,255]);
  look.palette='night';
  assert.deepEqual(paint(look,pic),[0,0,0,255,217,255,217,255]);
  assert.deepEqual([...pic.rgba],source);
});

test('auto contrast respects flat fields, smooths the next frame and forgets the previous source',()=>{
  const look=new PictureLook();
  look.auto=true;
  assert.deepEqual(paint(look,picture(50,50)),[50,50,50,255,50,50,50,255]);
  const pic=picture(80,180);
  assert.deepEqual(paint(look,pic),[0,0,0,255,255,255,255,255]);
  pic.rgba.set([90,90,90,255]); pic.seq++;
  const next=paint(look,pic)[0];
  assert(next>0 && next<90);
  assert.equal(paint(look,picture(90,190))[0],0);
});

test('steady blends noise only in the new row, leaves motion sharp, and clears on channel change',()=>{
  const look=new PictureLook(), pic=picture(90,90,90,90);
  pic.width=2;
  look.steady=true;
  look.row(pic,0);
  pic.rgba.set(picture(100,200,100,100).rgba);
  look.row(pic,0);
  const first=paint(look,pic);
  assert(first[0]>90 && first[0]<100);
  assert.equal(first[4],200);
  assert.equal(first[8],90);
  assert.deepEqual(paint(look,pic),first);
  assert.equal(paint(look,picture(100,100))[0],100);
  assert.equal(pic.rgba[0],100);
});
