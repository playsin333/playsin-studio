// The Immortal texture includes its own engraved plate, centered at 83% of the badge height.
function drawLeaderboardPlace(parent,place){
    if(!place)return;
    var plate=$.CreatePanel('Panel',parent,'PlaysinLeaderboardPlate');
    plate.hittest=false;plate.hittestchildren=false;
    plate.style.width='49%';plate.style.height='21%';
    plate.style.horizontalAlign='center';plate.style.verticalAlign='bottom';plate.style.marginBottom='6%';
    var number=$.CreatePanel('Label',plate,'PlaysinLeaderboardPlace');
    number.hittest=false;number.text=String(place);
    number.style.width='100%';number.style.horizontalAlign='center';number.style.verticalAlign='center';
    number.style.textAlign='center';number.style.textOverflow='shrink';
    number.style.fontSize=number.text.length>4?'12px':'14px';
    number.style.fontWeight='bold';number.style.letterSpacing=number.text.length>3?'0px':'1px';
    number.style.color='#f7e5c3';number.style.textShadow='1px 1px 1px #20160de0';
}
