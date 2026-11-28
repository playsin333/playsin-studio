// Both editors change the same three scenes. Keep one chronological, session-only undo stack.
export const canvasHistory=[];
let undoScene;
const changed=()=>document.dispatchEvent(new Event('studio-canvas-history'));
export function bindSceneUndo(handler){undoScene=handler}
export function recordCanvasEdit(entry){
  canvasHistory.push(entry);if(canvasHistory.length>32)canvasHistory.shift();changed();return entry;
}
export function discardCanvasEdit(entry){
  const index=canvasHistory.indexOf(entry);if(index>=0){canvasHistory.splice(index,1);changed()}
}
export function undoCanvasEdit(){
  const entry=canvasHistory.pop();if(!entry)return false;
  if(typeof entry.restoreWidget==='function')entry.restoreWidget();else undoScene(entry);
  changed();return true;
}
