import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PageFlip } from 'page-flip';
import { cells } from './model';
import type { BookPage, Crop, Photo } from './model';
export interface Slot { page:number; slot:number }
export interface BookAPI { next:()=>void; prev:()=>void; go:(index:number)=>void }
interface Props { pages?:BookPage[]; photos?:Photo[]; urls?:string[]; ratio:number; editMode?:boolean; selected?:Slot|null; onSelect?:(slot:Slot)=>void; onCrop?:(slot:Slot,crop:Crop)=>void; onChange:(index:number,landscape:boolean)=>void; api:{current:BookAPI|null} }

function attachSafeSrc(img: HTMLImageElement, photo: Photo) {
  img.src = photo.url;
  img.onerror = () => {
    img.onerror = null;
    const reader = new FileReader();
    reader.onload = () => { const res = String(reader.result); img.src = res.length > 30 ? res : photo.thumb; };
    reader.onerror = () => { img.src = photo.thumb; };
    reader.readAsDataURL(photo.blob);
  };
}

export default function Book(props:Props) {
  const stage=useRef<HTMLDivElement>(null), flip=useRef<PageFlip|null>(null), nodes=useRef<HTMLElement[]>([]), latest=useRef(props), position=useRef(0);
  latest.current=props;
  const [size,setSize]=useState({w:0,h:0});
  const count=props.urls?.length??props.pages?.length??0;

  useEffect(()=>{
    const el=stage.current!;
    const ro=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      setSize(s=>Math.abs(s.w-width)<2&&Math.abs(s.h-height)<2?s:{w:width,h:height});
    });
    ro.observe(el);
    return()=>ro.disconnect();
  },[]);

  function fill(){
    const p=latest.current;
    nodes.current.forEach((node,index)=>{
      node.replaceChildren();
      const isCover = index === 0 || index === count - 1;
      if(p.urls){
        const img=document.createElement('img');
        img.src=p.urls[index];
        img.alt=index===0?'Передняя обложка':index===count-1?'Задняя обложка':`Страница ${index}`;
        img.className='client-page';
        img.style.objectFit = isCover ? 'cover' : 'contain';
        img.draggable=false;
        img.onerror=()=>{
          img.hidden=true;
          const text=document.createElement('span');
          text.className='image-error';
          text.textContent='Не удалось загрузить страницу.';
          node.append(text);
        };
        node.append(img);
        return;
      }
      const page=p.pages?.[index];if(!page)return;
      const pagePhotos = page.photos.map(id=>p.photos?.find(photo=>photo.id===id));
      const rects = cells(page.layout, pagePhotos, p.ratio, isCover, page.boxes);
      rects.forEach((r,slot)=>{
        const photo=pagePhotos[slot];if(!photo)return;
        const cell=document.createElement('div');
        cell.className='photo-cell';
        cell.dataset.page=String(index);
        cell.dataset.slot=String(slot);
        cell.tabIndex=0;
        cell.setAttribute('role','button');
        cell.setAttribute('aria-label',`Выбрать фото ${photo.name}`);
        Object.assign(cell.style,{left:`${r.x*100}%`,top:`${r.y*100}%`,width:`${r.w*100}%`,height:`${r.h*100}%`});
        const img=document.createElement('img');
        img.alt=photo.name;
        img.draggable=false;
        const photoAspect = photo.width / photo.height;
        const crop = page.crops?.[slot];
        const fx = crop ? crop.x : 0.5;
        const fy = crop ? crop.y : (isCover ? 0.5 : (photoAspect < 1 ? 0.25 : 0.45));
        const zoom = crop?.zoom ?? 1;
        img.style.objectFit = 'cover';
        img.style.objectPosition = `${(fx*100).toFixed(1)}% ${(fy*100).toFixed(1)}%`;
        img.style.transformOrigin = `${(fx*100).toFixed(1)}% ${(fy*100).toFixed(1)}%`;
        img.style.transform = zoom > 1 ? `scale(${zoom.toFixed(2)})` : '';
        attachSafeSrc(img, photo);
        cell.append(img);
        const selected=p.selected?.page===index&&p.selected?.slot===slot;
        cell.classList.toggle('selected',selected);
        cell.setAttribute('aria-pressed',String(selected));
        cell.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();p.onSelect?.({page:index,slot});}};
        node.append(cell);
      });
    });
  }

  useLayoutEffect(()=>{
    if(!size.w||!size.h||!count)return;
    const el=stage.current!;
    const availW=Math.max(260,size.w-16);
    const availH=Math.max(200,size.h-20);
    const w=Math.max(1,Math.floor(Math.min(availW/2,availH*props.ratio,520)));
    const h=Math.floor(w/props.ratio);

    const frame=document.createElement('div');
    frame.className='book-frame';
    frame.dataset.mode='landscape';
    frame.style.width=`${w*2}px`;
    frame.style.height=`${h}px`;

    const host=document.createElement('div');
    host.className='book-host';
    host.style.width=`${w*2}px`;
    host.style.height=`${h}px`;
    frame.append(host);
    el.append(frame);

    nodes.current=Array.from({length:count},(_,i)=>{
      const page=document.createElement('div');
      page.className='book-page';
      if(i===0||i===count-1)page.dataset.density='hard';
      host.append(page);
      return page;
    });
    fill();

    const instance=new PageFlip(host,{
      width:w,
      height:h,
      size:'fixed',
      autoSize:false,
      showCover:true,
      usePortrait:false,
      startPage:Math.min(position.current,count-1),
      maxShadowOpacity:.32,
      flippingTime:600,
      mobileScrollSupport:true,
      clickEventForward:false,
      disableFlipByClick:!!latest.current.onSelect,
      showPageCorners:true,
      swipeDistance:30
    });

    for(const method of ['flipPrev','flipNext'] as const){
      const original=instance[method].bind(instance);
      instance[method]=()=>{
        const settings=instance.getSettings(),disabled=settings.disableFlipByClick;
        settings.disableFlipByClick=false;
        try{original();}finally{settings.disableFlipByClick=disabled;}
      };
    }

    flip.current=instance;
    const updateBookState=(idx:number)=>{
      frame.dataset.state = idx===0 ? 'closed-front' : idx>=count-1 ? 'closed-back' : 'open';
    };
    const report=()=>{
      position.current=instance.getCurrentPageIndex();
      updateBookState(position.current);
      latest.current.onChange(position.current,true);
    };
    instance.on('flip',report);
    instance.on('changeState',(e:{data:unknown})=>{
      if(e.data==='flipping'||e.data==='user_fold') frame.dataset.state='open';
      else if(e.data==='read') updateBookState(instance.getCurrentPageIndex());
    });
    instance.loadFromHTML(nodes.current);
    report();

    props.api.current={
      next:()=>instance.flipNext(),
      prev:()=>instance.flipPrev(),
      go:(i)=>instance.turnToPage(i)
    };

    let start:{x:number;y:number;t:number}|null=null;
    const choose=(target:EventTarget|null,x:number,y:number)=>{
      const cell=(target as HTMLElement).closest<HTMLElement>('.photo-cell');if(!cell)return;
      if(!latest.current.editMode){
        const bounds=cell.closest('.book-page')!.getBoundingClientRect();
        const nearCorner=(x-bounds.left<28||bounds.right-x<28)&&(y-bounds.top<28||bounds.bottom-y<28);if(nearCorner)return;
      }
      latest.current.onSelect?.({page:Number(cell.dataset.page),slot:Number(cell.dataset.slot)});
    };
    const down=(e:PointerEvent)=>{if(e.pointerType!=='touch')start={x:e.clientX,y:e.clientY,t:Date.now()};};
    const up=(e:PointerEvent)=>{if(e.pointerType==='touch'||!start)return;const tap=Math.hypot(e.clientX-start.x,e.clientY-start.y)<10&&Date.now()-start.t<600;start=null;if(tap&&instance.getState()!=='flipping')choose(e.target,e.clientX,e.clientY);};

    let touch:{x:number;y:number;t:number;dragging:boolean;horizontal:boolean;rect:DOMRect;last:{x:number;y:number};panSlot:Slot|null;startCrop:Crop;cellW:number;cellH:number}|null=null;
    const local=(x:number,y:number)=>{const r=touch?.rect??host.getBoundingClientRect();return {x:x-r.left,y:y-r.top};};
    const touchStart=(e:TouchEvent)=>{
      e.stopPropagation();if(e.touches.length!==1||instance.getState()==='flipping')return;
      const t=e.touches[0],rect=host.getBoundingClientRect();
      let panSlot:Slot|null=null, startCrop:Crop={x:0.5,y:0.5,zoom:1}, cellW=120, cellH=120;
      if(latest.current.editMode){
        const cell=(e.target as HTMLElement)?.closest<HTMLElement>('.photo-cell');
        if(cell){
          const pIdx=Number(cell.dataset.page), sIdx=Number(cell.dataset.slot);
          panSlot={page:pIdx,slot:sIdx};
          const cb=cell.getBoundingClientRect();
          cellW=Math.max(40,cb.width); cellH=Math.max(40,cb.height);
          const pg=latest.current.pages?.[pIdx];
          const ph=latest.current.photos?.find(x=>x.id===pg?.photos[sIdx]);
          const existing=pg?.crops?.[sIdx];
          const isCov=pIdx===0||pIdx===count-1;
          startCrop=existing ? {...existing} : {x:0.5, y:isCov?0.5:((ph&&ph.width<ph.height)?0.25:0.45), zoom:1};
        }
      }
      touch={x:t.clientX,y:t.clientY,t:performance.now(),dragging:false,horizontal:false,rect,last:{x:t.clientX-rect.left,y:t.clientY-rect.top},panSlot,startCrop,cellW,cellH};
    };
    const touchMove=(e:TouchEvent)=>{
      e.stopPropagation();if(!touch||e.touches.length!==1)return;
      const t=e.touches[0],dx=t.clientX-touch.x,dy=t.clientY-touch.y,pos=local(t.clientX,t.clientY);
      touch.last=pos;
      // В режиме ручной правки перетягивание по фото плавно сдвигает кадр внутри рамки
      if(latest.current.editMode && touch.panSlot){
        if(Math.hypot(dx,dy)>5) touch.dragging=true;
        if(touch.dragging){
          if(e.cancelable)e.preventDefault();
          const nx=Math.max(0,Math.min(1,touch.startCrop.x - dx/(touch.cellW*1.1)));
          const ny=Math.max(0,Math.min(1,touch.startCrop.y - dy/(touch.cellH*1.1)));
          latest.current.onCrop?.(touch.panSlot,{x:nx,y:ny,zoom:touch.startCrop.zoom});
        }
        return;
      }
      if(Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.2)touch.horizontal=true;
      if(!touch.horizontal)return;
      if(e.cancelable)e.preventDefault();
      if(!touch.dragging&&Math.abs(dx)>24){
        const origin=local(touch.x,touch.y);
        instance.startUserTouch(origin);
        touch.dragging=true;
      }
      if(touch.dragging)instance.userMove(pos,true);
    };
    const touchEnd=(e:TouchEvent)=>{
      e.stopPropagation();if(!touch)return;if(e.cancelable)e.preventDefault();
      const t=e.changedTouches[0],dx=t.clientX-touch.x,dy=t.clientY-touch.y,pos=local(t.clientX,t.clientY);
      if(latest.current.editMode && touch.panSlot){
        if(!touch.dragging && Math.hypot(dx,dy)<10){
          latest.current.onSelect?.(touch.panSlot);
        }
        touch=null;
        return;
      }
      if(touch.dragging){
        instance.userStop(pos,false);
      }else if(Math.abs(dx)>28&&Math.abs(dx)>Math.abs(dy)){
        if(dx<0)instance.flipNext();else instance.flipPrev();
      }else if(Math.hypot(dx,dy)<10){
        if(latest.current.onSelect)choose(e.target,t.clientX,t.clientY);
        else if(pos.x<touch.rect.width*0.5)instance.flipPrev();else instance.flipNext();
      }
      touch=null;
    };
    const touchCancel=(e:TouchEvent)=>{e.stopPropagation();if(touch?.dragging && !touch.panSlot)instance.userStop(touch.last,false);touch=null;};

    host.addEventListener('pointerdown',down);
    host.addEventListener('pointerup',up);
    host.addEventListener('touchstart',touchStart,{capture:true,passive:true});
    host.addEventListener('touchmove',touchMove,{capture:true,passive:false});
    host.addEventListener('touchend',touchEnd,{capture:true,passive:false});
    host.addEventListener('touchcancel',touchCancel,true);

    return()=>{
      host.removeEventListener('pointerdown',down);
      host.removeEventListener('pointerup',up);
      host.removeEventListener('touchstart',touchStart,true);
      host.removeEventListener('touchmove',touchMove,true);
      host.removeEventListener('touchend',touchEnd,true);
      host.removeEventListener('touchcancel',touchCancel,true);
      instance.destroy();
      frame.remove();
      flip.current=null;
      props.api.current=null;
      nodes.current=[];
    };
  },[size.w,size.h,count,props.ratio]);

  useLayoutEffect(()=>{fill();},[props.pages,props.photos,props.urls,props.selected,props.editMode]);
  return <div className={`book-stage ${props.editMode?'is-editing':''}`} ref={stage} aria-label="Интерактивный макет фотокниги"/>;
}
