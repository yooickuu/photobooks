export type Layout = 'single' | 'two-vertical' | 'two-horizontal' | 'three-collage' | 'four-collage';
export interface Rect { x: number; y: number; w: number; h: number }
export interface Photo { id: string; name: string; url: string; thumb: string; width: number; height: number; hue: number; light: number; blob: Blob }
export interface Crop { x: number; y: number; zoom: number }
export interface BookPage { layout: Layout; photos: string[]; boxes?: Rect[]; crops?: Crop[] }
export interface Format { id: string; name: string; label: string; width: number; height: number; counts: number[] }
export const FORMATS: Format[] = [
  { id: 'a4', name: 'A4', label: '21 × 30 см', width: 2480, height: 3508, counts: [14, 22, 30, 40, 60, 80] },
  { id: 'square', name: 'Квадрат', label: '24 × 24 см', width: 2835, height: 2835, counts: [22, 30, 40, 60, 80] },
];
export const COUNTS = [14, 22, 30, 40, 60, 80];
export const LAYOUTS: { id: Layout; label: string; count: number }[] = [
  { id: 'single', label: '1 фото', count: 1 },
  { id: 'two-vertical', label: '2 фото рядом', count: 2 },
  { id: 'two-horizontal', label: '2 фото друг над другом', count: 2 },
  { id: 'three-collage', label: 'Коллаж из 3 фото', count: 3 },
  { id: 'four-collage', label: 'Коллаж из 4 фото', count: 4 },
];
type Dimensions = Pick<Photo, 'width' | 'height'>;

// Бесшовная журнальная упаковка: заполняет 100% печатного поля без пустых полос и без сильной обрезки кадров
export function packExact(photos: (Dimensions | undefined)[], pageRatio: number): Rect[] {
  const m = 0.015, g = 0.010, full = 1 - 2 * m;
  const n = Math.max(1, photos.length);
  const asp = (i: number) => {
    const p = photos[i];
    return p && p.width > 0 && p.height > 0 ? p.width / p.height : 0.75;
  };
  const clamp = (v: number, min = 0.24, max = 0.76) => Math.max(min, Math.min(max, v));
  // Штрафуем любое искажение пропорций (обрезку), чтобы каждый кадр был виден целиком или с минимальной подрезкой краёв
  const scoreRects = (rects: Rect[]) => rects.reduce((acc, r, i) => {
    const slotA = (r.w * pageRatio) / r.h;
    const imgA = asp(i);
    const ratioDiff = Math.max(slotA / imgA, imgA / slotA);
    const penalty = ratioDiff > 1.32 ? Math.pow(ratioDiff, 2.4) : ratioDiff;
    return acc + (r.w * r.h) / penalty;
  }, 0);

  if (n === 1) return [{ x: m, y: m, w: full, h: full }];

  if (n === 2) {
    const wA = (full - g) * clamp(asp(0) / (asp(0) + asp(1)));
    const sideBySide: Rect[] = [
      { x: m, y: m, w: wA, h: full },
      { x: m + wA + g, y: m, w: full - wA - g, h: full }
    ];
    const inv0 = 1 / asp(0), inv1 = 1 / asp(1);
    const hB = (full - g) * clamp(inv0 / (inv0 + inv1));
    const stacked: Rect[] = [
      { x: m, y: m, w: full, h: hB },
      { x: m, y: m + hB + g, w: full, h: full - hB - g }
    ];
    return scoreRects(sideBySide) >= scoreRects(stacked) ? sideBySide : stacked;
  }

  if (n === 3) {
    const candidates: Rect[][] = [];
    for (const split of [0.34, 0.42, 0.5, 0.58, 0.66]) {
      const wL = (full - g) * split;
      const hR1 = (full - g) * clamp((1 / asp(1)) / (1 / asp(1) + 1 / asp(2)));
      candidates.push([
        { x: m, y: m, w: wL, h: full },
        { x: m + wL + g, y: m, w: full - wL - g, h: hR1 },
        { x: m + wL + g, y: m + hR1 + g, w: full - wL - g, h: full - hR1 - g }
      ]);
      const hL1 = (full - g) * clamp((1 / asp(0)) / (1 / asp(0) + 1 / asp(1)));
      candidates.push([
        { x: m, y: m, w: wL, h: hL1 },
        { x: m, y: m + hL1 + g, w: wL, h: full - hL1 - g },
        { x: m + wL + g, y: m, w: full - wL - g, h: full }
      ]);
      const hT = (full - g) * split;
      const wB1 = (full - g) * clamp(asp(1) / (asp(1) + asp(2)));
      candidates.push([
        { x: m, y: m, w: full, h: hT },
        { x: m, y: m + hT + g, w: wB1, h: full - hT - g },
        { x: m + wB1 + g, y: m + hT + g, w: full - wB1 - g, h: full - hT - g }
      ]);
      const wT1 = (full - g) * clamp(asp(0) / (asp(0) + asp(1)));
      candidates.push([
        { x: m, y: m, w: wT1, h: hT },
        { x: m + wT1 + g, y: m, w: full - wT1 - g, h: hT },
        { x: m, y: m + hT + g, w: full, h: full - hT - g }
      ]);
    }
    return candidates.reduce((best, cur) => scoreRects(cur) > scoreRects(best) ? cur : best);
  }

  const candidates4: Rect[][] = [];
  const topInv = 1 / Math.max(asp(0), asp(1)), botInv = 1 / Math.max(asp(2), asp(3));
  const hMid = (full - g) * clamp(topInv / (topInv + botInv));
  const wTop = (full - g) * clamp(asp(0) / (asp(0) + asp(1)));
  const wBot = (full - g) * clamp(asp(2) / (asp(2) + asp(3)));
  candidates4.push([
    { x: m, y: m, w: wTop, h: hMid },
    { x: m + wTop + g, y: m, w: full - wTop - g, h: hMid },
    { x: m, y: m + hMid + g, w: wBot, h: full - hMid - g },
    { x: m + wBot + g, y: m + hMid + g, w: full - wBot - g, h: full - hMid - g }
  ]);
  for (const heroSplit of [0.42, 0.5, 0.56]) {
    const wHero = (full - g) * heroSplit;
    const invSum = (1 / asp(1)) + (1 / asp(2)) + (1 / asp(3));
    const h1 = (full - 2 * g) * clamp((1 / asp(1)) / invSum, 0.2, 0.5);
    const h2 = (full - 2 * g) * clamp((1 / asp(2)) / invSum, 0.2, 0.5);
    const h3 = Math.max(0.18, full - 2 * g - h1 - h2);
    candidates4.push([
      { x: m, y: m, w: wHero, h: full },
      { x: m + wHero + g, y: m, w: full - wHero - g, h: h1 },
      { x: m + wHero + g, y: m + h1 + g, w: full - wHero - g, h: h2 },
      { x: m + wHero + g, y: m + h1 + h2 + 2 * g, w: full - wHero - g, h: h3 }
    ]);
  }
  return candidates4.reduce((best, cur) => scoreRects(cur) > scoreRects(best) ? cur : best);
}

export function cells(layout: Layout, photos: (Dimensions | undefined)[] = [], ratio = 1, isCover = false, customBoxes?: Rect[]): Rect[] {
  if (isCover) return [{ x: 0, y: 0, w: 1, h: 1 }];
  if (customBoxes && customBoxes.length === photos.length && customBoxes.length > 0) return customBoxes;
  if (photos.length > 0) return packExact(photos, ratio);
  const m = .015, g = .010, full = 1 - 2 * m, half = (full - g) / 2;
  if (layout === 'single') return [{ x: m, y: m, w: full, h: full }];
  if (layout === 'two-vertical') return [{ x: m, y: m, w: half, h: full }, { x: m + half + g, y: m, w: half, h: full }];
  if (layout === 'two-horizontal') return [{ x: m, y: m, w: full, h: half }, { x: m, y: m + half + g, w: full, h: half }];
  if (layout === 'four-collage') return [{ x: m, y: m, w: half, h: half }, { x: m + half + g, y: m, w: half, h: half }, { x: m, y: m + half + g, w: half, h: half }, { x: m + half + g, y: m + half + g, w: half, h: half }];
  return [{ x: m, y: m, w: half, h: full }, { x: m + half + g, y: m, w: half, h: half }, { x: m + half + g, y: m + half + g, w: half, h: half }];
}

function bestLayoutForGroup(group: Photo[], pageRatio = 0.71): Layout {
  if (group.length === 1) return 'single';
  if (group.length === 4) return 'four-collage';
  if (group.length === 3) return 'three-collage';
  const rects = packExact(group, pageRatio);
  return rects[0].h > rects[0].w ? 'two-vertical' : 'two-horizontal';
}

function sanitizeBoxes(raw: unknown, group: Photo[], pageRatio: number): Rect[] | undefined {
  if (!Array.isArray(raw) || raw.length !== group.length) return undefined;
  const boxes: Rect[] = [];
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i] as Record<string, unknown>;
    const x = Number(b?.x), y = Number(b?.y), w = Number(b?.w), h = Number(b?.h);
    if (![x, y, w, h].every(Number.isFinite)) return undefined;
    if (x < 0 || y < 0 || w < 0.16 || h < 0.16 || x + w > 1.005 || y + h > 1.005) return undefined;
    // Защита от сильной обрезки: пропорции блока ИИ не должны расходиться с фото больше чем в 1.42 раза
    const slotAspect = (w * pageRatio) / h;
    const imgAspect = group[i].width / group[i].height;
    const cropFactor = Math.max(slotAspect / imgAspect, imgAspect / slotAspect);
    if (cropFactor > 1.42) return undefined;
    boxes.push({ x, y, w, h });
  }
  let area = 0;
  for (let i = 0; i < boxes.length; i++) {
    area += boxes[i].w * boxes[i].h;
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 0.005 && oy > 0.005) return undefined;
    }
  }
  if (area < 0.90) return undefined;
  return boxes;
}

export function fallback(photos: Photo[], count: number, pageRatio = 0.71): BookPage[] {
  if (!photos.length || photos.length > count * 4) throw new Error('Слишком много фото для выбранного числа страниц.');
  const sorted = [...photos].sort((a, b) =>
    Math.floor(a.hue / 45) - Math.floor(b.hue / 45) ||
    Math.floor(a.light / 50) - Math.floor(b.light / 50) ||
    (a.width / a.height) - (b.width / b.height)
  );
  const singles = sorted.length >= 4 ? Math.min(2, Math.max(0, count * 2 - sorted.length)) : 0;
  const sizes: number[] = Array.from({ length: count }, (_, i) =>
    (i === 0 && singles > 0) || (i === Math.floor(count * 0.6) && singles > 1) ? 1 : 2
  );
  let extra = Math.max(0, sorted.length - sizes.reduce((sum, n) => sum + n, 0));
  for (let i = 0; extra > 0; i = (i + 1) % count) if (sizes[i] < 4) { sizes[i]++; extra--; }
  let cursor = 0;
  return sizes.map(n => {
    const group = Array.from({ length: n }, () => sorted[cursor++ % sorted.length]);
    return {
      layout: bestLayoutForGroup(group, pageRatio),
      photos: group.map(p => p.id),
      boxes: packExact(group, pageRatio)
    };
  });
}

export function parseAI(value: unknown, photos: Photo[], count: number, pageRatio = 0.71): BookPage[] {
  const data = value as { pages?: { layout?: Layout; photoIndices?: number[]; boxes?: unknown }[] };
  if (!Array.isArray(data?.pages) || !data.pages.length) throw new Error('ИИ вернул пустой ответ.');

  let rawPages = data.pages
    .map(p => {
      const indices = Array.isArray(p?.photoIndices)
        ? p.photoIndices.filter(i => Number.isInteger(i) && i >= 0 && i < photos.length)
        : [];
      const unique = Array.from(new Set(indices)).slice(0, 4);
      if (!unique.length) return null;
      const validBoxes = sanitizeBoxes(p.boxes, unique.map(i => photos[i]), pageRatio);
      return { indices: unique, boxes: validBoxes };
    })
    .filter((p): p is { indices: number[]; boxes: Rect[] | undefined } => !!p);

  if (!rawPages.length) throw new Error('ИИ не выбрал фотографии.');

  let singleCount = 0;
  for (const p of rawPages) {
    if (p.indices.length === 1) {
      singleCount++;
      if (singleCount > 2 && photos.length > 1) {
        const extraIdx = (p.indices[0] + 1) % photos.length;
        if (extraIdx !== p.indices[0]) {
          p.indices.push(extraIdx);
          p.boxes = undefined;
        }
      }
    }
  }

  const used = new Set(rawPages.flatMap(p => p.indices));
  const missing = photos.map((_, i) => i).filter(i => !used.has(i));
  let ptr = 0;
  for (const idx of missing) {
    let placed = false;
    for (let step = 0; step < rawPages.length; step++) {
      const target = rawPages[(ptr + step) % rawPages.length];
      if (target.indices.length < 4 && !target.indices.includes(idx)) {
        target.indices.push(idx);
        target.boxes = undefined;
        ptr = (ptr + step + 1) % rawPages.length;
        placed = true;
        break;
      }
    }
    if (!placed) rawPages.push({ indices: [idx], boxes: undefined });
  }

  while (rawPages.length > count) {
    const last = rawPages.pop()!;
    for (const idx of last.indices) {
      const target = rawPages.find(p => p.indices.length < 4 && !p.indices.includes(idx)) || rawPages[rawPages.length - 1];
      if (target.indices.length < 4 && !target.indices.includes(idx)) {
        target.indices.push(idx);
        target.boxes = undefined;
      }
    }
  }
  while (rawPages.length < count) {
    const donor = rawPages.find(p => p.indices.length >= 3);
    if (donor) {
      const moved = donor.indices.pop()!;
      donor.boxes = undefined;
      rawPages.push({ indices: [moved], boxes: undefined });
    } else {
      const src = rawPages[rawPages.length % rawPages.length];
      rawPages.push({ indices: [...src.indices], boxes: src.boxes });
    }
  }

  return rawPages.map(p => {
    const group = p.indices.map(i => photos[i]);
    return {
      layout: bestLayoutForGroup(group, pageRatio),
      photos: group.map(ph => ph.id),
      boxes: p.boxes ?? packExact(group, pageRatio)
    };
  });
}

export function pageLabel(index: number, count: number, landscape: boolean) {
  if (index === 0) return 'Передняя обложка';
  if (index >= count + 1) return 'Задняя обложка';
  if (!landscape) return `Страница ${index} из ${count}`;
  const start = index % 2 ? index : index - 1;
  return `Страницы ${start}–${Math.min(start + 1, count)} из ${count}`;
}

export function with300Dpi(input: Uint8Array): Uint8Array {
  const bytes = input.slice();
  for (let i = 2; i + 16 < bytes.length && bytes[i] === 0xff;) {
    const marker = bytes[i + 1]; if (marker === 0xda || marker === 0xd9) break;
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker === 0xe0 && String.fromCharCode(...bytes.slice(i + 4, i + 9)) === 'JFIF\0') {
      bytes[i + 11] = 1; bytes[i + 12] = 1; bytes[i + 13] = 44; bytes[i + 14] = 1; bytes[i + 15] = 44; return bytes;
    }
    if (length < 2) break; i += 2 + length;
  }
  const marker = new Uint8Array([255,224,0,16,74,70,73,70,0,1,1,1,1,44,1,44,0,0]);
  const result = new Uint8Array(bytes.length + marker.length); result.set(bytes.slice(0,2)); result.set(marker,2); result.set(bytes.slice(2),20); return result;
}
