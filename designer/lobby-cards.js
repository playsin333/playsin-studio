// The storage order is part of the .dotastudio format. Dota 7052 displays
// Carnival above Trove, but Trove must remain at index 0 in existing projects.
export const lobbyCards = [
  {id:'patch', title:'Trove of Terror', height:234, y:599},
  {id:'carnival', title:'Dark Carnival', height:484, y:99}
];
const width=330;
const stockRow=y=>({x:1532/19.2,y:y/10.8,w:width/19.2,visible:true});
export function defaultLobbyCards(){
  // Keep the third record for project interchange. Never export it into Dota.
  return [...lobbyCards.map(card=>stockRow(card.y)),stockRow(599)];
}
export function currentCards(cards){
  // Upgrade the previous stock placement as a pair. Keep user positions,
  // visibility and the archived Quartero record intact.
  const old=[99,349].every((y,i)=>{
    const c=cards[i];
    return c && c.x===1532/19.2 && c.y===y/10.8 && c.w===width/19.2;
  });
  if(!old)return cards;
  return cards.map((c,i)=>i<lobbyCards.length?{...c,y:lobbyCards[i].y/10.8}:c);
}
export const maxCardWidth=slot=>Math.min(749,Math.floor(1080*width/lobbyCards[slot].height));
export function cardRect(slot,{x,y,w,visible}){
  w=Math.max(115,Math.min(maxCardWidth(slot),Math.round(w)));
  const h=Math.round(w*lobbyCards[slot].height/width);
  return {x:Math.max(0,Math.min(1920-w,Math.round(x))),y:Math.max(0,Math.min(1080-h,Math.round(y))),w,h,visible};
}
export function activeCards(cards){
  const rows=currentCards(cards);
  return lobbyCards.map(({id},slot)=>{
    const {x,y,w,visible}=rows[slot];
    return {slot,id,src:'assets/ground-'+id+'.webp',...cardRect(slot,{x:x*19.2,y:y*10.8,w:w*19.2,visible})};
  });
}
