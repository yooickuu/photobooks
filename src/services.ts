import LZString from 'lz-string';
import { cells, parseAI, with300Dpi } from './model';
import type { Photo, BookPage, Format } from './model';
export const image = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Браузер не смог декодировать картинку'));
  img.src = url;
});

const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error('Ошибка FileReader'));
  r.readAsDataURL(blob);
});

async function normalizeBlob(blob: Blob, name: string): Promise<Blob> {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const box = String.fromCharCode(...head.slice(4, 12));
  const isHeic = /heic|heif/i.test(blob.type) || /\.(heic|heif)$/i.test(name) || /^ftyp(heic|heix|hevc|hevx|mif1|msf1)/i.test(box);
  if (!isHeic) return blob;
  const mod = await import('heic2any');
  const heic2any = mod.default || mod;
  const converted = await heic2any({ blob, toType: 'image/jpeg', quality: 0.92 });
  return Array.isArray(converted) ? converted[0] : converted;
}

export async function readPhoto(rawBlob: Blob, name: string): Promise<Photo> {
  const blob = await normalizeBlob(rawBlob, name);
  const url = URL.createObjectURL(blob);
  try {
    let source: CanvasImageSource, w = 0, h = 0;
    try {
      const img = await image(url);
      source = img; w = img.naturalWidth; h = img.naturalHeight;
    } catch {
      try {
        const bmp = await createImageBitmap(blob);
        source = bmp; w = bmp.width; h = bmp.height;
      } catch {
        const dataUrl = await blobToDataUrl(blob);
        const img2 = await image(dataUrl);
        source = img2; w = img2.naturalWidth; h = img2.naturalHeight;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f7f5f0';
    ctx.fillRect(0, 0, 256, 256);
    const scale = Math.min(256 / w, 256 / h);
    ctx.drawImage(source, (256 - w * scale) / 2, (256 - h * scale) / 2, w * scale, h * scale);
    const pixels = ctx.getImageData(96, 96, 64, 64).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < pixels.length; i += 4) { r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; }
    const n = pixels.length / 4; r /= n; g /= n; b /= n;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const hue = d === 0 ? 0 : ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
    return { id: ((typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") ? crypto.randomUUID() : (Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10))), name, blob, url, thumb: canvas.toDataURL('image/jpeg', .6), width: w, height: h, hue, light: (max + min) / 2 };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}
export function getKeys() {
  return { gemini: import.meta.env.VITE_GEMINI_API_KEY || '', imgbb: import.meta.env.VITE_IMGBB_API_KEY || '' };
}
export async function copyLink(url:string):Promise<boolean> {
  if(document.hasFocus() && navigator.clipboard?.writeText){
    try { await navigator.clipboard.writeText(url); return true; } catch { /* Safari fallback below */ }
  }
  const parent=document.querySelector('dialog[open] .sheet-content') ?? document.querySelector('dialog[open]') ?? document.body;
  const previous=document.activeElement as HTMLElement|null;
  const area=document.createElement('textarea');
  area.value=url;area.tabIndex=-1;area.setAttribute('aria-label','Копирование ссылки');
  Object.assign(area.style,{position:'fixed',top:'0',left:'0',width:'1px',height:'1px',opacity:'0.01',fontSize:'16px',pointerEvents:'none'});
  parent.append(area);
  try { area.focus({preventScroll:true});area.select();area.setSelectionRange(0,99999);return document.execCommand('copy'); }
  catch { return false; }
  finally { area.remove();previous?.focus({preventScroll:true}); }
}
export async function arrangeAI(photos:Photo[], count:number, key:string, pageRatio = 0.71) {
  if(!key) throw new Error('Ключ Gemini не указан');
  const text = [
    'Ты думающий арт-директор премиальных фотокниг. Сначала ПРОДУМАЙ всю архитектуру книги пошагово, а затем верни готовый JSON.',
    'ГЛАВНЫЕ ТРЕБОВАНИЯ:',
    '1. СЮЖЕТ И СОРТИРОВКА: Не оставляй фото в порядке загрузки! Сгруппируй кадры по смыслу, событиям, местам, людям и цветовой атмосфере в красивую историю.',
    '2. НИКАКОЙ СИЛЬНОЙ ОБРЕЗКИ И НИКАКИХ ПУСТЫХ ПОЛОС:',
    `   - Соотношение сторон страницы (ширина / высота) = ${pageRatio.toFixed(3)}.`,
    `   - Для КАЖДОГО фото в блоке {x, y, w, h} проверь пропорции блока: slotRatio = (w * ${pageRatio.toFixed(3)}) / h. Это значение slotRatio должно быть максимально близко к реальному соотношению сторон фото (width / height) — расхождение НЕ БОЛЬШЕ 1.35x! Тогда фото заполнит блок без пустых полей и при этом НЕ будет обрезано наполовину.`,
    '   - Блоки boxes на каждой странице должны стыковаться с тонким зазором 0.010 и отступами от края 0.015, заполняя всю страницу от 0.015 до 0.985 без пустых дыр и наложений.',
    '   - Делай разнообразные журнальные композиции (асимметричные 3-коллажи с главным крупным кадром, 2-коллажи, 4-коллажи), а не однотипные шаблоны.',
    '3. Одиночное фото (1 шт. на страницу) используй максимум 1–2 раза за всю книгу только для кадра, чьи пропорции совпадают со страницей.',
    `4. Используй ВСЕ ${photos.length} фото (индексы 0–${photos.length - 1}).`,
    'Верни строго JSON без пояснений:',
    '{"pages":[{"photoIndices":[0,1,2],"boxes":[{"x":0.015,"y":0.015,"w":0.48,"h":0.97},{"x":0.505,"y":0.015,"w":0.48,"h":0.48},{"x":0.505,"y":0.505,"w":0.48,"h":0.48}]}]}',
    `Ровно ${count} страниц. Список фото с точными размерами:`
  ].join('\n');
  const parts: object[]=[{text}];
  photos.forEach((p,i)=>parts.push({text:`Фото ${i}: ${p.width}x${p.height} (ratio=${(p.width/p.height).toFixed(2)}, ${p.width>=p.height?'горизонтальное':'вертикальное'})`},{inline_data:{mime_type:'image/jpeg',data:p.thumb.split(',')[1]}}));
  const models=['gemini-3-flash-preview','gemini-2.5-flash'];
  let lastError='Gemini недоступен';
  for(const model of models){
    const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:'application/json',temperature:.45,thinkingConfig:{thinkingBudget:4096}}}),signal:AbortSignal.timeout(120000)});
    if(!response.ok){const errTxt=await response.text().catch(()=>'');lastError=`Gemini ${response.status}: ${errTxt.slice(0,110)}`;continue;}
    const data=await response.json();
    const output=data.candidates?.[0]?.content?.parts?.filter((p:{text?:string;thought?:boolean})=>p.text&&!p.thought).map((p:{text:string})=>p.text).join('');
    return parseAI(JSON.parse(output || '{}'),photos,count,pageRatio);
  }
  throw new Error(lastError);
}

export async function renderPage(page:BookPage, photos:Photo[], format:Format, print:boolean, isCover = false):Promise<Blob> {
  const scale=print?1:600/Math.max(format.width,format.height);
  const canvas=document.createElement('canvas'); canvas.width=Math.round(format.width*scale);canvas.height=Math.round(format.height*scale);
  const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.fillStyle='#f7f5f0';ctx.fillRect(0,0,canvas.width,canvas.height);
  const pagePhotos = page.photos.map(id=>photos.find(p=>p.id===id));
  const rects=cells(page.layout, pagePhotos, format.width/format.height, isCover, page.boxes);
  for(let i=0;i<rects.length;i++) {
    const photo=pagePhotos[i];if(!photo) throw new Error('Фотография страницы не найдена.');
    const img=await image(photo.url),r=rects[i]; const x=r.x*canvas.width,y=r.y*canvas.height,w=r.w*canvas.width,h=r.h*canvas.height;
    const photoAspect = img.naturalWidth / img.naturalHeight;
    const crop = page.crops?.[i];
    const zoom = Math.max(1, Math.min(2.5, crop?.zoom ?? 1));
    const focusX = crop ? Math.max(0, Math.min(1, crop.x)) : 0.5;
    const focusY = crop ? Math.max(0, Math.min(1, crop.y)) : (isCover ? 0.5 : (photoAspect < 1 ? 0.25 : 0.45));
    const baseScale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
    const sw = Math.min(img.naturalWidth, w / baseScale);
    const sh = Math.min(img.naturalHeight, h / baseScale);
    const sx = Math.max(0, Math.min(img.naturalWidth - sw, (img.naturalWidth - sw) * focusX));
    const sy = Math.max(0, Math.min(img.naturalHeight - sh, (img.naturalHeight - sh) * focusY));
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Не удалось создать JPEG.')),'image/jpeg',print?.95:.75));
  canvas.width=canvas.height=1;
  return print?new Blob([with300Dpi(new Uint8Array(await blob.arrayBuffer())).buffer as ArrayBuffer],{type:'image/jpeg'}):blob;
}

export async function uploadPage(blob:Blob,key:string):Promise<string> {
  const form=new FormData();form.append('image',blob,'page.jpg');
  const res=await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(key)}`,{method:'POST',body:form,signal:AbortSignal.timeout(60000)});
  if(!res.ok) throw new Error(`ImgBB: ошибка ${res.status}. Попробуйте ещё раз.`);
  const data=await res.json();if(!data.success||!data.data?.url)throw new Error('ImgBB не вернул ссылку. Проверьте ключ.');return data.data.url;
}

export interface SharedBook { aspectRatio:number; urls:string[] }
const IMGBB_PREFIX='https://i.ibb.co/';
export function readShare(hash:string):SharedBook|null {
  if(!hash.startsWith('#b=')) return null;
  if(hash.length>100000)throw new Error('Ссылка слишком длинная.');
  try {
    const raw = LZString.decompressFromEncodedURIComponent(hash.slice(3)) || '';
    if (raw.includes('|') && !raw.startsWith('{')) {
      const [ratioStr, listStr] = raw.split('|');
      const aspectRatio = Number(ratioStr);
      const parts = (listStr || '').split(',').filter(Boolean);
      if (!Number.isFinite(aspectRatio) || aspectRatio < .4 || aspectRatio > 2 || parts.length < 4 || parts.length % 2 !== 0) throw new Error();
      const urls = parts.map(u => u.startsWith('https://') ? u : IMGBB_PREFIX + u);
      return { aspectRatio, urls };
    }
    const data=JSON.parse(raw || 'null');
    if(!data||!Number.isFinite(data.aspectRatio)||data.aspectRatio<.4||data.aspectRatio>2||!Array.isArray(data.urls)||data.urls.length<4||data.urls.length>110||data.urls.length%2!==0)throw new Error();
    const urls=data.urls.map((u:unknown)=>{
      if(typeof u!=='string')throw new Error();
      if(u.startsWith('https://'))return new URL(u).href;
      return IMGBB_PREFIX+u;
    });
    return {aspectRatio:data.aspectRatio,urls};
  }catch{throw new Error('Ссылка повреждена.');}
}

export function shareURL(book:SharedBook){
  const shortUrls = book.urls.map(url => url.startsWith(IMGBB_PREFIX) ? url.slice(IMGBB_PREFIX.length) : url);
  const packed = `${book.aspectRatio.toFixed(4)}|${shortUrls.join(',')}`;
  return `${location.origin}${location.pathname}#b=${LZString.compressToEncodedURIComponent(packed)}`;
}
export interface Draft { photos:Photo[]; inner:string[]; front:string; back:string; pages:BookPage[]; formatId:string; count:number }
function db():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const req=indexedDB.open('photobook-studio',1);req.onupgradeneeded=()=>req.result.createObjectStore('draft');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
export async function clearDraft(){await new Promise<void>(r=>{const req=indexedDB.deleteDatabase('photobook-studio');req.onsuccess=req.onerror=req.onblocked=()=>r();});}
export async function saveDraft(draft:Draft){
  const serialized=await Promise.all(draft.photos.map(async({url,blob,...p})=>({...p,buf:await blob.arrayBuffer(),mime:blob.type||'image/jpeg'})));
  const database=await db();
  try{await new Promise<void>((resolve,reject)=>{const tx=database.transaction('draft','readwrite');tx.objectStore('draft').put({...draft,photos:serialized},'current');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{database.close();}
}
export async function loadDraft():Promise<Draft|null>{
  const database=await db();
  try{return await new Promise((resolve,reject)=>{const req=database.transaction('draft').objectStore('draft').get('current');req.onsuccess=()=>{const d=req.result;if(!d){resolve(null);return;}resolve({...d,photos:d.photos.map((p:any)=>{const blob=p.buf?new Blob([p.buf],{type:p.mime||'image/jpeg'}):p.blob;return{...p,blob,url:URL.createObjectURL(blob)};})});};req.onerror=()=>reject(req.error);});}finally{database.close();}
}
