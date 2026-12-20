// The scoreboard can change the shape. Zoom only changes the scale of the map.
export function radarView(v,{board=false,alternate=false}={}){
  const square=!!(v.cl_radar_square_always||(board&&v.cl_radar_square_with_scoreboard));
  const size=alternate?v.cl_radar_scale_alternate:v.cl_radar_scale;
  const dynamic=!alternate&&!!v.cl_radar_scale_dynamic;
  return {square, size, dynamic, width:(square?290:250)*v.cl_hud_radar_scale,
    scale:Math.max(.5,size*(dynamic?2.16:2.55)),rotate:v.cl_radar_rotate?-20:0};
}

// Preserve the aspect of the map and draw each ally at a fixed pixel size,
// including edge indicators for teammates outside the view.
export function project(x,y,cx,cy,angle,zoom,square,pad=.045){
  const a=angle*Math.PI/180, cos=Math.cos(a),sin=Math.sin(a);
  const u=(x-cx)*zoom/100, w=(y-cy)*zoom/100;
  const dx=u*cos-w*sin, dy=u*sin+w*cos;
  const distance=square?Math.max(Math.abs(dx),Math.abs(dy)):Math.hypot(dx,dy);
  const fit=distance>0?Math.min(1,(.5-pad)/distance):1;
  return {x:(.5+dx*fit)*100,y:(.5+dy*fit)*100,edge:fit<1,heading:Math.atan2(dy,dx)*180/Math.PI+90};
}
