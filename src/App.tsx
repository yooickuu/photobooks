import { useEffect, useMemo, useRef, useState } from 'react';
import { Aperture, Plus, Images, Sparkles, BookOpen, Check, ArrowLeft, ArrowRight, Download, Link2, Grid2X2, X, LoaderCircle, AlertTriangle, Copy, Share2, Eye, CheckCheck, ImagePlus, Trash2, ChevronDown, SlidersHorizontal, RotateCcw, ArrowLeftRight } from 'lucide-react';
import Book from './Book';
import type { BookAPI, Slot } from './Book';
import Sheet from './Sheet';
import { FORMATS, LAYOUTS, fallback, pageLabel } from './model';
import type { Photo, BookPage, Layout, Crop } from './model';
import { arrangeAI, clearDraft, copyLink, getKeys, loadDraft, readPhoto, readShare, renderPage, saveDraft, shareURL, uploadPage } from './services';
import type { SharedBook } from './services';

export default function App(){
  const [hash,setHash]=useState(location.hash);
  useEffect(()=>{const change=()=>setHash(location.hash);window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change);},[]);
  let shared:SharedBook|null=null;
  try{shared=readShare(hash);}catch(e){return <main className="link-error"><BookOpen size={48}/><h1>Не удалось открыть книгу</h1><p>{(e as Error).message}</p><a className="button primary" href={location.pathname}>Открыть студию</a></main>;}
  return shared?<Client book={shared}/>:<Editor/>;
}
function Client({book}:{book:SharedBook}){
  const api=useRef<BookAPI|null>(null),[position,setPosition]=useState({index:0,landscape:false});
  return <main className="client-view"><div className="client-book"><Book urls={book.urls} ratio={book.aspectRatio} api={api} onChange={(index,landscape)=>setPosition({index,landscape})}/></div><footer className="client-footer" aria-live="polite">{pageLabel(position.index,book.urls.length-2,position.landscape)}</footer></main>;
}
function Editor(){
  const [tab,setTab]=useState<'photos'|'book'>('photos');
  const [photos,setPhotos]=useState<Photo[]>([]),[inner,setInner]=useState<string[]>([]),[front,setFront]=useState(''),[back,setBack]=useState('');
  const [formatId,setFormatId]=useState('a4'),[count,setCount]=useState(14),[pages,setPages]=useState<BookPage[]>([]);
  const [selected,setSelected]=useState<Slot|null>(null),[editMode,setEditMode]=useState(false),[position,setPosition]=useState({index:0,landscape:false}),[revision,setRevision]=useState(0);
  const [sheet,setSheet]=useState<'layout'|'share'|null>(null),[editPage,setEditPage]=useState(0);
  const [copied,setCopied]=useState(false),[busy,setBusy]=useState(''),[progress,setProgress]=useState(0),[notice,setNotice]=useState('');
  const [link,setLink]=useState(''),[ready,setReady]=useState(false),[saveState,setSaveState]=useState('Сохранение в браузере');
  const api=useRef<BookAPI|null>(null),lock=useRef(false),objects=useRef<Photo[]>([]),uploads=useRef(new Map<string,string>());
  objects.current=photos;
  const format=FORMATS.find(f=>f.id===formatId)??FORMATS[0];
  const internal=useMemo(()=>inner.map(id=>photos.find(p=>p.id===id)).filter((p):p is Photo=>!!p),[inner,photos]);
  const low=internal.filter(p=>Math.min(p.width,p.height)<1200).length;
  useEffect(()=>{let active=true;loadDraft().then(d=>{if(!active){d?.photos.forEach(p=>URL.revokeObjectURL(p.url));return;}if(d){setPhotos(d.photos);setInner(d.inner);setFront(d.front);setBack(d.back);setPages(d.pages);const restored=FORMATS.find(f=>f.id===d.formatId)??FORMATS[0];setFormatId(restored.id);setCount(restored.counts.includes(d.count)?d.count:restored.counts[0]);setSaveState('Проект восстановлен');}setReady(true);}).catch(()=>{setReady(true);setSaveState('Автосохранение недоступно');});return()=>{active=false;objects.current.forEach(p=>URL.revokeObjectURL(p.url));};},[]);
  useEffect(()=>{if(!ready)return;setSaveState('Сохранение…');const timer=setTimeout(()=>{saveDraft({photos,inner,front,back,pages,formatId,count}).then(()=>setSaveState('Все изменения сохранены')).catch(()=>setSaveState('Не хватает места для сохранения'));},650);return()=>clearTimeout(timer);},[photos,inner,front,back,pages,formatId,count,ready]);
  useEffect(()=>{setLink('');setCopied(false);},[pages,formatId]);
  useEffect(()=>{if(sheet!=='share'||!link)return;const frame=requestAnimationFrame(()=>{void copy(link);});return()=>cancelAnimationFrame(frame);},[sheet,link]);
  useEffect(()=>{if(!busy)return;const prevent=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',prevent);return()=>window.removeEventListener('beforeunload',prevent);},[busy]);
  const begin=(message:string)=>{if(lock.current)return false;lock.current=true;setBusy(message);setProgress(0);return true;};
  const end=()=>{lock.current=false;setBusy('');setProgress(0);};
  async function upload(files:FileList|null,kind:'front'|'back'|'inner'){
    if(!files?.length||!begin('Чтение фотографий…'))return;
    const incoming=Array.from(files).slice(0,kind==='inner'?320:1);const added:Photo[]=[];let rejected=0,lastErr='';
    try{for(let i=0;i<incoming.length;i++){setBusy(`Чтение фото ${i+1} из ${incoming.length}…`);setProgress((i+1)/incoming.length);try{if(incoming[i].size>50*1024*1024)throw new Error();added.push(await readPhoto(incoming[i],incoming[i].name));}catch(err){rejected++;lastErr=(err as Error)?.message||String(err);}}
      setPhotos(old=>[...old,...added]);
      if(kind==='inner')setInner(old=>[...old,...added.map(p=>p.id)]);
      else if(added[0]){const id=added[0].id;if(kind==='front')setFront(id);else setBack(id);setPages(old=>old.length?old.map((p,i)=>i===(kind==='front'?0:old.length-1)?{layout:'single',photos:[id]}:p):old);}
      if(rejected)setNotice(`Не удалось прочитать ${rejected} фото (${lastErr || 'неизвестная ошибка'}).`);
    }finally{end();}
  }
  async function build(){
    if(!front||!back||!internal.length){setNotice('Добавьте обе обложки и фотографии для внутренних страниц.');return;}
    if(internal.length>count*4){setNotice(`На ${count} страницах помещается до ${count*4} фото. Увеличьте число страниц или уберите лишние фото.`);return;}
    if(!begin('ИИ собирает вашу историю…'))return;
    let result:BookPage[];let message='';
    try{result=await arrangeAI(internal,count,getKeys().gemini,format.width/format.height);}catch(e){result=fallback(internal,count,format.width/format.height);message='Собрано локально: ИИ недоступен.';}
    setPages([{layout:'single',photos:[front]},...result,{layout:'single',photos:[back]}]);setSelected(null);setPosition({index:0,landscape:false});setRevision(r=>r+1);setTab('book');setNotice(message);end();
  }
  function updateCrop(slot:Slot,crop:Crop){
    setPages(old=>old.map((p,i)=>{
      if(i!==slot.page)return p;
      const crops=Array.from({length:p.photos.length},(_,idx)=>p.crops?.[idx]??{x:0.5,y:0.5,zoom:1});
      crops[slot.slot]=crop;
      return {...p,crops};
    }));
  }
  function select(slot:Slot){
    if(lock.current)return;
    if(!selected){setSelected(slot);setEditPage(slot.page);return;}
    if(selected.page===slot.page&&selected.slot===slot.slot){setSelected(null);return;}
    setPages(old=>{const next=old.map(p=>({...p,photos:[...p.photos],crops:p.crops?[...p.crops]:undefined}));[next[selected.page].photos[selected.slot],next[slot.page].photos[slot.slot]]=[next[slot.page].photos[slot.slot],next[selected.page].photos[selected.slot]];if(next[selected.page].crops&&next[slot.page].crops){[next[selected.page].crops![selected.slot],next[slot.page].crops![slot.slot]]=[next[slot.page].crops![slot.slot],next[selected.page].crops![selected.slot]];}return next;});setSelected(slot);setEditPage(slot.page);
  }
  function layoutChange(layout:Layout){
    const n=LAYOUTS.find(l=>l.id===layout)!.count;
    setPages(old=>old.map((p,i)=>i!==editPage?p:{layout,boxes:undefined,crops:undefined,photos:Array.from({length:n},(_,slot)=>p.photos[slot]??internal[(editPage+slot)%internal.length]?.id??p.photos[0])}));setSelected(null);
  }
  function replace(id:string){
    const slot=selected?.page===editPage?selected.slot:0;
    setPages(old=>old.map((p,i)=>i!==editPage?p:{...p,crops:p.crops?.map((c,j)=>j===slot?{x:0.5,y:0.5,zoom:1}:c),photos:p.photos.map((oldId,j)=>j===slot?id:oldId)}));setSheet(null);
  }
  async function copy(url:string){
    const success=await copyLink(url);setCopied(success);
    if(!success)setNotice('Копирование недоступно. Выделите ссылку вручную.');
  }
  async function publish(){
    if(link){setSheet('share');return;}
    const key=getKeys().imgbb;if(!key){setNotice('Ключ ImgBB отсутствует в .env.');return;}
    if(!begin('Подготовка страниц…'))return;
    try{
      const urls=new Array<string>(pages.length),pending=new Map<string,Promise<string>>();let completed=0;
      for(let start=0;start<pages.length;start+=6){
        let failure:unknown;
        await Promise.all(pages.slice(start,start+6).map(async(page,offset)=>{
          try{
            const cacheKey=JSON.stringify([format.id,page]);let url=uploads.current.get(cacheKey);
            if(!url){
              let task=pending.get(cacheKey);
              if(!task){task=(async()=>{const uploaded=await uploadPage(await renderPage(page,photos,format,false),key);uploads.current.set(cacheKey,uploaded);return uploaded;})();pending.set(cacheKey,task);}
              url=await task;
            }
            urls[start+offset]=url;completed++;setBusy(`Загрузка ${completed} из ${pages.length}…`);setProgress(completed/pages.length);
          }catch(e){failure??=e;}
        }));
        if(failure)throw failure;
      }
      setLink(shareURL({aspectRatio:format.width/format.height,urls}));setCopied(false);setSheet('share');
    }catch(e){setNotice((e as Error).message);}finally{end();}
  }
  async function download(){
    if(!begin('Подготовка к печати…'))return;
    try{const {default:JSZip}=await import('jszip');const zip=new JSZip();
      for(let i=0;i<pages.length;i++){setBusy(`Рендеринг ${i+1} из ${pages.length}…`);setProgress((i+1)/(pages.length+1));const blob=await renderPage(pages[i],photos,format,true,i===0||i===pages.length-1);zip.file(i===0?'00_cover_front.jpg':i===pages.length-1?'99_cover_back.jpg':`${String(i).padStart(2,'0')}_page.jpg`,blob);}
      setBusy('Упаковка ZIP…');const blob=await zip.generateAsync({type:'blob',compression:'STORE'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='photobook-300dpi.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);setNotice('ZIP готов.');
    }catch(e){setNotice(`Не удалось скачать ZIP. ${(e as Error).message}`);}finally{end();}
  }
  function remove(id:string){
    if(pages.some(p=>p.photos.includes(id))){setNotice('Это фото используется в книге. Сначала замените его в макете.');return;}
    setInner(old=>old.filter(p=>p!==id));setPhotos(old=>{const photo=old.find(p=>p.id===id);if(photo)URL.revokeObjectURL(photo.url);return old.filter(p=>p.id!==id);});
  }
  const navigation=<div className="book-navigation"><button onClick={()=>api.current?.prev()} disabled={position.index===0||!!busy}><ArrowLeft size={18}/><span>Назад</span></button><div aria-live="polite">{pageLabel(position.index,pages.length-2,position.landscape)}</div><button onClick={()=>api.current?.next()} disabled={position.index>=pages.length-1||!!busy}><span>Вперёд</span><ArrowRight size={18}/></button></div>;
  return <div className="studio">
    <header className="topbar"><a className="brand" href={location.pathname}><span className="brand-mark"><Aperture size={26}/></span><span>Photobook <b>Studio</b></span></a><span className="save-status"><CheckCheck size={15}/>{saveState}</span><button className="icon-button" title="Очистить проект" aria-label="Очистить проект" onClick={async()=>{await clearDraft();photos.forEach(p=>URL.revokeObjectURL(p.url));setPhotos([]);setInner([]);setFront('');setBack('');setPages([]);setSelected(null);setLink('');setTab('photos');uploads.current.clear();setCopied(false);setNotice('');}} disabled={!!busy}><Trash2 size={20}/></button></header>
    <main className="studio-body">
      <section className={`photo-panel ${tab==='photos'?'active':''}`} aria-label="Фото и ИИ">
        <div className="panel-scroll"><h1>Фото и ИИ</h1>
          <div className="section-heading"><h2><span>01</span>Формат книги</h2><span className="mini-tag">300 DPI</span></div>
          <div className="format-options">{FORMATS.map(f=><button key={f.id} className={`format-card ${formatId===f.id?'chosen':''}`} onClick={()=>{setFormatId(f.id);setCount(n=>f.counts.includes(n)?n:f.counts[0]);}} disabled={!!busy||!ready} aria-pressed={formatId===f.id}><span className="format-shape" style={{aspectRatio:f.width/f.height}}/>{formatId===f.id&&<Check className="format-check" size={15}/>}<strong>{f.label}</strong><span>{f.name}</span><small>{f.width} × {f.height} px</small></button>)}</div>
          <div className="count-row"><label htmlFor="page-count">Внутренних страниц</label><div className="select-wrap"><select id="page-count" value={count} onChange={e=>setCount(Number(e.target.value))} disabled={!!busy||!ready}>{format.counts.map(n=><option key={n} value={n}>{n} страниц</option>)}</select><ChevronDown size={16}/></div></div>
          <div className="section-heading"><h2><span>02</span>Обложки</h2></div>
          <div className="cover-grid">{(['front','back'] as const).map(kind=>{const p=photos.find(p=>p.id===(kind==='front'?front:back));return <label key={kind} className={`cover-upload ${p?'has-photo':''}`}><input type="file" accept="image/*" disabled={!!busy||!ready} aria-label={kind==='front'?'Передняя обложка':'Задняя обложка'} onChange={e=>{void upload(e.target.files,kind);e.target.value='';}}/>{p?<><img src={p.thumb} alt={p.name}/><span className="replace-overlay"><ImagePlus size={18}/>Заменить</span></>:<span className="upload-icon"><Plus size={24}/></span>}<strong>{kind==='front'?'Передняя обложка':'Задняя обложка'}</strong><small>{p?`${p.width} × ${p.height} px`:'Выберите 1 фото'}</small>{p&&Math.min(p.width,p.height)<1200&&<span className="low-cover">Низкое разрешение</span>}</label>;})}</div>
          <div className="section-heading"><h2><span>03</span>Фотографии</h2><span className="photo-count">{internal.length} фото</span></div>
          <label className="dropzone"><input type="file" multiple accept="image/*" disabled={!!busy||!ready} aria-label="Внутренние страницы" onChange={e=>{void upload(e.target.files,'inner');e.target.value='';}}/><span className="upload-icon"><Images size={24}/></span><strong>{internal.length?'Добавить ещё фотографии':'Выбрать фотографии'}</strong></label>
          {low>0&&<p className="warning-badge"><AlertTriangle size={15}/>{low} фото ниже 1200 px</p>}
          {internal.length>0&&internal.length<count*2-2&&<p className="warning-badge">Часть кадров повторится</p>}
          {internal.length>count*4&&<p className="warning-badge">Максимум {count*4} фото</p>}
          <div className="photo-grid">{internal.map((p,i)=><div className="gallery-photo" key={p.id}><img src={p.thumb} alt={p.name} loading="lazy"/><span>{String(i+1).padStart(2,'0')}</span>{Math.min(p.width,p.height)<1200&&<AlertTriangle className="low-icon" size={14}/>}<button aria-label={`Удалить ${p.name}`} title="Удалить фото" onClick={()=>remove(p.id)} disabled={!!busy}><Trash2 size={16}/></button></div>)}</div>
          <div className="build-bar"><button className="primary build-button" onClick={build} disabled={!!busy||!ready||!front||!back||!internal.length}><Sparkles size={19}/>{pages.length?'Пересобрать фотокнигу с ИИ':'Собрать фотокнигу с ИИ'}</button></div>
        </div>
      </section>
      <section className={`workspace ${tab==='book'?'active':''}`} aria-label="Макет книги">
        <div className="workspace-heading"><div><h2>Макет книги</h2></div><span className="workspace-format">{format.label}<span> / </span>{pages.length?pages.length-2:count} стр.</span></div>
        {pages.length?<><div className="book-area"><Book key={revision} pages={pages} photos={photos} ratio={format.width/format.height} editMode={editMode} selected={selected} onSelect={select} onCrop={updateCrop} api={api} onChange={(index,landscape)=>setPosition({index,landscape})}/></div>{navigation}{editMode&&<div className="manual-bar">
      <div className="manual-tip"><ArrowLeftRight size={14}/><span>Тяните фото пальцем для сдвига · тап по 2 фото меняет их местами</span></div>
      {selected&&pages[selected.page]&&<div className="manual-controls">
        <label className="zoom-control"><span>Масштаб</span><input type="range" min="1" max="2.2" step="0.05" value={pages[selected.page].crops?.[selected.slot]?.zoom??1} onChange={e=>{const cur=pages[selected.page].crops?.[selected.slot]??{x:0.5,y:0.5,zoom:1};updateCrop(selected,{...cur,zoom:Number(e.target.value)});}}/></label>
        <button className="secondary small-btn" onClick={()=>{setEditPage(selected.page);setSheet('layout');}}><ImagePlus size={15}/>Заменить</button>
        <button className="icon-button" title="Сбросить сдвиг и масштаб" onClick={()=>updateCrop(selected,{x:0.5,y:0.5,zoom:1})}><RotateCcw size={16}/></button>
      </div>}
    </div>}
    <div className="edit-toolbar">
      <button className={`secondary ${editMode?'active-edit':''}`} disabled={!!busy} onClick={()=>{const next=!editMode;setEditMode(next);if(next&&!selected&&pages[position.index])setSelected({page:position.index,slot:0});if(!next)setSelected(null);}}><SlidersHorizontal size={18}/>{editMode?'Готово':'Правка вручную'}</button>
      <button className="secondary" disabled={!!busy} onClick={()=>{setEditPage(selected?.page??position.index);setSheet('layout');}}><Grid2X2 size={18}/>Сетка страницы</button>
    </div></>:<div className="empty-workspace"><div className="mock-book"><div className="mock-book-title">Моменты,<br/>которые<br/><em>остаются.</em></div><div className="cover-landscape"><i/><i/><i/><b/></div><div className="mock-book-footer">ВАША ИСТОРИЯ В ФОТОГРАФИЯХ</div></div><button className="secondary mobile-start" onClick={()=>setTab('photos')}><Plus size={18}/>Добавить фотографии</button></div>}
        <div className="export-bar"><div className="export-actions"><button className="secondary" onClick={publish} disabled={!pages.length||!!busy}><Link2 size={18}/>Ссылка клиенту</button><button className="primary" onClick={download} disabled={!pages.length||!!busy}><Download size={18}/><span>Скачать ZIP <small>(300 DPI)</small></span></button></div></div>
      </section>
    </main>
    <nav className="mobile-tabs" aria-label="Шаги редактора"><button className={tab==='photos'?'active':''} onClick={()=>setTab('photos')} aria-current={tab==='photos'?'step':undefined}><Images size={21}/>1. Фото и ИИ</button><button className={tab==='book'?'active':''} onClick={()=>setTab('book')} aria-current={tab==='book'?'step':undefined}><BookOpen size={21}/>2. Макет книги</button></nav>
    {notice&&<div className="toast" role="status"><span>{notice}</span><button className="icon-button" onClick={()=>setNotice('')} aria-label="Закрыть уведомление"><X size={19}/></button></div>}
    {busy&&<div className="busy-overlay" role="status" aria-live="polite"><div><LoaderCircle className="spin" size={30}/><strong>{busy}</strong><progress max={1} value={progress||undefined}/></div></div>}
    {sheet==='layout'&&pages[editPage]&&<Sheet title="Настройки страницы" onClose={()=>setSheet(null)}><div className="sheet-page-switch"><label htmlFor="edit-page">Редактировать</label><div className="select-wrap"><select id="edit-page" value={editPage} onChange={e=>{setEditPage(Number(e.target.value));setSelected(null);api.current?.go(Number(e.target.value));}}>{pages.map((_,i)=><option key={i} value={i}>{pageLabel(i,pages.length-2,false)}</option>)}</select><ChevronDown size={16}/></div></div><div className="layout-options">{(editPage===0||editPage===pages.length-1?LAYOUTS.slice(0,1):LAYOUTS).map(l=><button className={pages[editPage].layout===l.id?'chosen':''} key={l.id} onClick={()=>layoutChange(l.id)} aria-pressed={pages[editPage].layout===l.id}><span className={`layout-icon ${l.id}`}>{Array.from({length:l.count},(_,i)=><i key={i}/>)}</span>{l.label}{pages[editPage].layout===l.id&&<Check size={18}/>}</button>)}</div><h3>Заменить фотографию</h3><div className="replacement-grid">{photos.map(p=><button key={p.id} onClick={()=>replace(p.id)} aria-label={`Заменить на ${p.name}`}><img src={p.thumb} alt={p.name} loading="lazy"/></button>)}</div></Sheet>}
    {sheet==='share'&&<Sheet title="Книга готова к просмотру" onClose={()=>setSheet(null)}><div className="share-success"><CheckCheck size={32}/></div><label className="field">Ссылка клиенту<textarea readOnly value={link} onFocus={e=>e.target.select()} rows={3}/></label><button className="primary wide" onClick={()=>copy(link)}><Copy size={19}/>{copied?'Скопировано ✓':'Скопировать ссылку'}</button>{typeof navigator.share==='function'&&<button className="secondary wide" onClick={async()=>{try{await navigator.share({title:'Ваша фотокнига',url:link});}catch(e){if((e as Error).name!=='AbortError')setNotice('Не удалось поделиться. Скопируйте ссылку.');}}}><Share2 size={19}/>Поделиться</button>}<a className="text-button wide" href={link} target="_blank" rel="noreferrer"><Eye size={18}/>Открыть как клиент</a>{['localhost','127.0.0.1'].includes(location.hostname)&&<p className="warning-badge">Локальная ссылка</p>}</Sheet>}
  </div>;
}
