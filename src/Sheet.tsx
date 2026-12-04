import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
export default function Sheet({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return()=>dialog.close();},[]);
  return <dialog ref={ref} className="sheet" onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}} aria-labelledby="sheet-title"><div className="sheet-content"><div className="sheet-handle"/><header><h2 id="sheet-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Закрыть"><X size={22}/></button></header>{children}</div></dialog>;
}
