// Use the original <select> as the focus target, source of truth and form control.
// Only the open popup is replaced. A single list can live in dialogs or fullscreen.
export function bindSelects(root){
  let target=null,box=null,items=[],cursor=-1,prefix='',last=0;
  const isSelect=el=>el instanceof HTMLSelectElement&&!el.multiple&&el.size<=1&&!el.disabled;
  function close(){
    if(!target)return;
    target.removeAttribute('aria-controls');target.removeAttribute('aria-activedescendant');
    target.removeAttribute('aria-expanded');
    box.remove();items=[];box=target=null;cursor=-1;prefix='';
  }
  function mark(i,scroll=true){
    if(!target||!items[i]||items[i].getAttribute('aria-disabled')==='true')return;
    if(items[cursor])items[cursor].classList.remove('here');
    cursor=i;const row=items[i];row.classList.add('here');
    target.setAttribute('aria-activedescendant',row.id);
    if(scroll){
      const offset=row.offsetTop;
      if(offset<box.scrollTop+5)box.scrollTop=offset-5;
      if(offset+row.offsetHeight>box.scrollTop+box.clientHeight-5)box.scrollTop=offset+row.offsetHeight-box.clientHeight+5;
    }
  }
  function commit(i){
    if(!target||!items[i]||target.options[i]?.disabled)return;
    const input=target,prev=input.selectedIndex;
    close();input.focus({preventScroll:true});
    if(prev===i)return;
    input.selectedIndex=i;
    for(const kind of ['input','change'])input.dispatchEvent(new Event(kind,{bubbles:true,composed:true}));
  }
  function open(input){
    close();
    if(!isSelect(input)||!input.options.length||!input.isConnected)return;
    input.focus({preventScroll:true});
    target=input;box=document.createElement('div');box.id='csOptions';box.className='csOptions';box.setAttribute('role','listbox');
    box.setAttribute('aria-label',input.getAttribute('aria-label')||input.labels?.[0]?.firstChild?.textContent?.trim()||'Варианты');
    input.setAttribute('aria-controls',box.id);input.setAttribute('aria-expanded','true');
    const active=input.selectedIndex;
    items=Array.from(input.options,(opt,i)=>{
      const row=document.createElement('div');row.id='csOpt'+i;row.setAttribute('role','option');
      row.setAttribute('aria-selected',String(i===active));row.setAttribute('aria-disabled',String(opt.disabled));
      row.textContent=opt.label;row.hidden=opt.hidden;
      row.onpointermove=()=>mark(i,false);
      row.onmousedown=e=>e.preventDefault();
      row.onclick=e=>{e.preventDefault();e.stopPropagation();commit(i)};
      box.append(row);return row;
    });
    const holder=input.closest('.mapChoice')||input;
    const rect=holder.getBoundingClientRect();
    const modal=input.closest('dialog[open]');
    const parent=modal||root.fullscreenElement||root.querySelector('.studio')||root;
    if(typeof box.showPopover==='function')box.setAttribute('popover','manual');
    parent.append(box);if(box.hasAttribute('popover'))box.showPopover();
    const above=rect.top-13,below=innerHeight-rect.bottom-13;
    box.style.minWidth=Math.min(innerWidth-16,Math.max(rect.width,144))+'px';
    box.style.maxWidth=Math.max(100,innerWidth-16)+'px';
    const flip=below<Math.min(295,box.scrollHeight+2)&&above>below;
    box.style.maxHeight=Math.max(54,Math.min(300,flip?above:below))+'px';
    const left=Math.max(8,Math.min(rect.left,innerWidth-box.offsetWidth-8));
    box.style.left=Math.round(left)+'px';
    box.style.top=Math.round(flip?rect.top-6-box.offsetHeight:rect.bottom+6)+'px';
    mark(Math.max(0,active));
  }
  function move(delta,from=cursor){
    let i=from+delta;
    while(items[i]&&(items[i].hidden||target.options[i].disabled))i+=Math.sign(delta);
    if(items[i])mark(i);
  }
  function key(e){
    const input=e.composedPath()[0];
    if(!target&&(!isSelect(input)||input.getRootNode()!==root))return false;
    if(e.key==='Tab'){close();return false}
    if(e.ctrlKey||e.metaKey||e.isComposing)return false;
    if(e.key==='Escape'){
      if(!target)return false;
      e.preventDefault();close();return true;
    }
    const nav=['ArrowDown','ArrowUp','Home','End','PageDown','PageUp'];
    const action=['Enter',' ','F4'].includes(e.key);
    if(!action&&!nav.includes(e.key)&&e.key.length!==1)return false;
    e.preventDefault();
    if(!target){open(input);if(action||e.altKey||!target)return true}
    if(action||e.altKey&&e.key==='ArrowUp')commit(cursor);
    else if(e.key==='ArrowDown')move(1);
    else if(e.key==='ArrowUp')move(-1);
    else if(e.key==='Home')move(1,-1);
    else if(e.key==='End')move(-1,items.length);
    else if(e.key==='PageUp'||e.key==='PageDown')mark(Math.max(0,Math.min(items.length-1,cursor+(e.key==='PageUp'?-6:6))));
    else{
      const now=performance.now(),letter=e.key.toLocaleLowerCase();
      prefix=(now-last<650?prefix:'')+letter;last=now;
      let i=items.findIndex((r,j)=>!r.hidden&&!target.options[j].disabled&&r.textContent.toLocaleLowerCase().startsWith(prefix));
      if(i<0){prefix=letter;i=items.findIndex((r,j)=>!r.hidden&&!target.options[j].disabled&&r.textContent.toLocaleLowerCase().startsWith(letter))}
      if(i>=0)mark(i);
    }
    return true;
  }
  root.addEventListener('pointerdown',e=>{
    if(box&&e.composedPath().includes(box))return;
    const input=e.target.closest('select')||e.target.closest('.mapChoice')?.querySelector('select');
    if(!isSelect(input)||e.button!==0){close();return}
    e.preventDefault();e.stopPropagation();
    if(target===input)close();else open(input);
  },true);
  // Chromium opens a native picker on mousedown. Keep it closed for the same gesture.
  for(const name of ['mousedown','click'])root.addEventListener(name,e=>{
    if(isSelect(e.target)||e.target.closest('.mapChoice'))e.preventDefault();
  },true);
  root.addEventListener('focusin',e=>{if(target&&e.target!==target&&!box.contains(e.target))close()},true);
  // Search, the application tabs and the rail live outside the editor's shadow root.
  for(const name of ['pointerdown','focusin','scroll'])document.addEventListener(name,e=>{
    if(target&&!e.composedPath().includes(root))close();
  },true);
  root.addEventListener('scroll',e=>{if(target&&e.target!==box)close()},true);
  for(const event of ['resize','blur'])window.addEventListener(event,close);
  document.addEventListener('fullscreenchange',close);
  return {close,key};
}
