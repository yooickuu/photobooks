import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cells, fallback, parseAI, pageLabel, with300Dpi, LAYOUTS } from '../src/model';
import type { Photo } from '../src/model';
const photos=(n:number)=>Array.from({length:n},(_,i)=>({id:String(i),width:i%2?800:1600,height:1200,hue:i*31%360,light:i*4} as Photo));
test('fallback preserves all photos and exactly fills every supported page count',()=>{
  for(const count of [12,16,20,24,30,36])for(const n of [1,count-1,count,count+5,count*3]){
    const result=fallback(photos(n),count);assert.equal(result.length,count);assert.equal(new Set(result.flatMap(p=>p.photos)).size,n);
    for(const p of result)assert.equal(p.photos.length,LAYOUTS.find(l=>l.id===p.layout)!.count);
    if(n>=count)assert.equal(result.flatMap(p=>p.photos).length,n);
  }
});
test('AI response rejects wrong counts, indices, layouts, omissions and duplicates',()=>{
  const p=photos(2);const valid={pages:[{layout:'single',photoIndices:[0]},{layout:'single',photoIndices:[1]}]};
  assert.equal(parseAI(valid,p,2).length,2);
  for(const value of [null,{}, {pages:[]},{pages:[{layout:'wrong',photoIndices:[0]},{layout:'single',photoIndices:[1]}]},{pages:[{layout:'single',photoIndices:[-1]},{layout:'single',photoIndices:[1]}]},{pages:[{layout:'single',photoIndices:[0]},{layout:'single',photoIndices:[0]}]}])assert.throws(()=>parseAI(value,p,2));
});
test('layout cells are bounded and do not overlap',()=>{for(const layout of LAYOUTS){const rects=cells(layout.id);assert.equal(rects.length,layout.count);for(const r of rects){assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=1.00001&&r.y+r.h<=1.00001);}for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const a=rects[i],b=rects[j];assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);}}});
test('page labels include covers and correct spread numbers',()=>{assert.equal(pageLabel(0,20,false),'Передняя обложка');assert.equal(pageLabel(1,20,true),'Страницы 1–2 из 20');assert.equal(pageLabel(2,20,true),'Страницы 1–2 из 20');assert.equal(pageLabel(20,20,false),'Страница 20 из 20');assert.equal(pageLabel(21,20,true),'Задняя обложка');});
test('JPEG metadata is set to 300 DPI without changing pixel data',()=>{const jpeg=new Uint8Array([255,216,255,224,0,16,74,70,73,70,0,1,1,0,0,1,0,1,0,0,255,218,1,2,3]);const out=with300Dpi(jpeg);assert.equal(out.length,jpeg.length);assert.equal(out[13],1);assert.equal((out[14]<<8)|out[15],300);assert.equal((out[16]<<8)|out[17],300);assert.deepEqual(out.slice(20),jpeg.slice(20));assert.equal(jpeg[13],0);const inserted=with300Dpi(new Uint8Array([255,216,255,218,1,2,3]));assert.equal(inserted.length,25);assert.deepEqual(inserted.slice(20),new Uint8Array([255,218,1,2,3]));});
