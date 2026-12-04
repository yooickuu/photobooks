declare module 'page-flip' {
  export class PageFlip {
    constructor(element:HTMLElement, settings:Record<string,number|string|boolean>);
    loadFromHTML(elements:HTMLElement[]):void;
    destroy():void;
    flipNext():void;
    flipPrev():void;
    turnToPage(page:number):void;
    getCurrentPageIndex():number;
    getOrientation():string;
    getState():string;
    startUserTouch(pos:{x:number;y:number}):void;
    userMove(pos:{x:number;y:number},touch:boolean):void;
    userStop(pos:{x:number;y:number},swipe?:boolean):void;
    getSettings():Record<string,number|string|boolean>;
    on(event:string,callback:(event:{data:unknown})=>void):void;
  }
}
