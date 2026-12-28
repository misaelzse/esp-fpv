import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectBox,label,labelPosition} from '../objects.mjs';
import {Picture,Stream} from '../stream.mjs';

test('C5 image boxes use the visible 4:3 frame and stay inside it', () => {
  const view = {width:1280,height:720};
  assert.deepEqual(projectBox([0,0,300,300],view,4/3,false),{left:160,top:0,width:960,height:720});
  assert.deepEqual(projectBox([-3,-1,400,360],view,4/3,false),{left:160,top:0,width:960,height:720});
  assert.deepEqual(projectBox([75,75,150,150],view,4/3,false),{left:400,top:180,width:480,height:360});
  assert.deepEqual(projectBox([0,0,300,300],view,4/3,true),{left:0,top:0,width:1280,height:720});
  for (const box of [[0,0,0,20],[0,-5,20,-3],[300,20,10,30],[NaN,20,3,6]]) {
    assert.equal(projectBox(box,view,4/3,false),undefined);
  }
});
test('portrait UVC crops, off-screen boxes and native aspect ratio', () => {
  const view={width:320,height:640};
  assert.deepEqual(projectBox([0,0,300,300],view,16/9,false),{left:0,top:230,width:320,height:180});
  assert.deepEqual(projectBox([0,0,300,300],view,16/9,true),{left:0,top:0,width:320,height:640});
  assert.equal(projectBox([0,0,22,22],view,16/9,true),undefined);
});
test('display names and label collision handling', () => {
  assert.equal(label('dog','es'),'Perro');
  assert.equal(label('cat','en'),'Cat');
  assert.equal(label('cell phone','es'),'Celular');
  assert.equal(label('unknown','es'),'Unknown');
  const box={top:0,left:0,right:290,bottom:240}, size={width:85,height:20};
  const view={width:320,height:320}, busy=[{top:0,left:0,right:320,bottom:40}];
  const first=labelPosition(box,size,view,busy);
  assert(first.top >= 45 && first.bottom<=view.height);
  const second=labelPosition(box,size,view,[...busy,first]);
  assert(second.left>=first.right || second.top>=first.bottom || second.bottom<=first.top);
});
test('the CC0 example decodes as a complete 4-bit PAL field', async () => {
  const data=await readFile(new URL('../objects.stream',import.meta.url));
  const p = new Picture(), decoder = new Stream(row=>p.put(row));
  decoder.push(data);
  assert.deepEqual([p.width,p.height,p.pal,p.four,p.frames,decoder.bad],[320,288,true,true,1,0]);
});
