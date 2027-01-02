import { drawRecruitEarring, paintedFace, PAINTED_RECRUIT_SHEETS, portraitEarring } from './recruit-painted-faces.js?v=3';
import { FIELD_HEADS } from './recruit-head-atlas.js?v=2';

// neck, screen-left and screen-right pupils (atlas cell pixels), then the ink
// contour in the original 160px roster. A reflected contour keeps the face forward.
const contours={
  soldier:[
    [77,83,66,41,89,36,'49 52 50 36 57 24 70 18 85 19 98 28 109 49 109 76 100 86 80 89 53 74 46 64 46 52'],
    [83,92,55,59,75,55,'43 36 52 24 71 14 92 15 112 26 131 39 127 54 110 57 100 75 97 94 81 91 69 94 54 75 49 54'],
    [85,89,57,50,76,45,'46 33 56 20 81 15 105 16 110 5 124 6 128 26 111 43 113 59 104 67 107 82 86 89 64 95 55 71 52 62'],
    [86,70,64,39,81,34,'54 31 62 15 86 8 102 14 112 30 108 51 100 57 99 68 79 70 70 71 58 50'],
    [80,86,52,50,71,43,'43 37 58 16 81 8 103 14 115 32 120 50 107 68 108 80 86 84 64 91 52 83 43 64'],
    [84,91,57,56,78,51,'41 33 60 15 95 12 109 8 126 13 134 38 121 53 117 78 100 83 98 93 84 91 72 94 58 81 51 61'],
    [82,89,57,48,76,42,'27 44 63 13 88 5 103 10 134 54 130 63 109 64 100 86 76 91 59 94 49 74 47 59 28 53'],
    [85,74,65,42,82,39,'34 43 40 24 62 9 88 3 111 11 128 33 123 57 105 65 104 73 85 74 74 76 56 68 43 62'],
    [76,85,50,49,69,44,'38 34 54 14 80 8 105 12 129 45 110 59 100 69 98 84 75 84 59 87 46 69'],
    [99,106,62,67,92,62,'31 59 49 28 88 5 117 15 141 59 129 81 115 83 113 101 94 105 79 108 60 91 51 93'],
    [88,98,81,48,111,49,'23 56 35 22 65 5 93 5 118 18 127 45 121 86 112 97 86 95 65 95 50 79 31 76'],
    [82,99,84,49,113,56,'15 49 30 30 56 13 98 6 129 25 141 50 133 71 114 84 97 103 79 98 60 88 51 96 28 93 34 68'],
  ],
  archer:[
    [82,71,62,40,80,34,'54 33 66 15 84 11 101 20 108 40 101 52 98 66 81 70 70 76 57 56'],
    [84,87,96,55,114,60,'49 46 59 21 74 11 93 14 114 29 122 57 111 89 98 90 76 82 63 72'],
    [85,83,101,47,118,52,'53 37 60 17 75 8 91 11 111 23 121 46 119 75 113 86 100 85 83 80 63 78'],
    [82,71,82,36,101,40,'43 65 56 27 78 10 97 11 110 23 116 49 100 73 78 73 61 68'],
    [85,84,96,47,112,51,'40 25 52 8 68 7 75 16 98 17 112 28 117 52 108 83 97 86 82 81 63 79 52 58'],
    [86,83,99,52,114,56,'40 53 53 22 66 12 88 16 116 31 119 61 110 87 96 86 78 78 63 68'],
    [86,84,102,43,119,47,'50 46 54 25 73 7 89 8 94 16 115 25 125 47 118 87 96 85 76 79 62 71'],
    [78,70,82,37,99,43,'42 44 44 26 63 8 89 6 110 14 115 33 105 57 88 73 69 65 50 58'],
    [90,84,100,49,116,52,'42 36 48 17 66 10 79 9 86 17 108 23 122 47 113 84 96 86 78 80 54 76'],
    [88,94,67,50,99,43,'19 47 36 16 80 2 108 4 126 31 114 64 106 89 93 94 72 87 45 91 35 75'],
    [85,92,81,44,110,47,'25 50 54 15 74 3 102 6 126 31 123 64 105 92 85 92 64 84 39 87'],
    [85,103,87,65,117,69,'23 59 29 27 56 8 99 5 125 27 136 55 117 89 97 106 77 100 64 85 47 67'],
  ],
  onmyoji:[
    [88,86,97,59,114,60,'51 50 59 26 66 12 83 5 93 17 108 24 120 51 112 86 99 88 81 79 60 88'],
    [82,73,78,35,98,32,'35 45 42 33 57 29 67 16 86 11 100 18 113 51 107 72 96 80 77 72 52 62'],
    [79,88,91,59,107,64,'52 58 62 36 75 5 88 4 103 14 112 49 118 66 105 86 95 90 73 85 62 72'],
    [85,79,99,45,111,48,'66 31 75 17 83 1 98 1 112 41 104 77 94 80 77 73 62 77'],
    [83,75,93,49,107,51,'44 29 58 20 64 5 77 2 89 14 106 25 114 54 102 76 92 77 64 72'],
    [76,68,83,37,98,44,'54 37 62 16 82 4 101 10 112 32 94 61 87 68 72 65 60 52'],
    [81,66,76,27,97,22,'31 46 43 21 64 4 86 3 110 12 120 32 104 57 96 66 72 64 43 71'],
    [84,72,92,46,108,44,'43 34 58 20 76 8 95 15 111 31 115 52 110 72 95 74 79 68 54 70'],
    [79,68,92,40,105,41,'41 61 53 44 60 15 78 4 93 10 103 30 112 54 105 90 87 74 68 66 53 70'],
    [93,95,92,51,119,46,'32 47 42 16 62 2 99 4 122 22 136 48 125 81 116 93 91 92 61 82 36 94'],
    [83,102,79,60,108,64,'37 57 49 24 66 6 91 2 109 20 117 59 111 84 94 105 69 97 44 87'],
    [89,95,54,55,79,47,'40 46 53 15 87 4 114 3 129 18 126 56 111 74 104 92 85 94 70 98 57 89 46 72'],
  ],
  shinobi:[[49,79,70,42,85,43,'1 30 20 1 65 1 91 29 85 59 72 77 51 81 23 72']],
  kunoichi:[[49,73,62,44,74,46,'6 36 13 14 33 5 59 10 80 31 72 71 63 76 50 72 20 56']],
};

// Hairline-to-neck reference in the source cell, excluding crests, caps and buns.
// Normalise by the cranium, never pupil height (it varies with age and head tilt).
const crownY={
  soldier:[17,13,15,8,9,12,20,5,11,5,5,13],
  archer:[11,19,16,10,17,16,16,7,17,3,3,6],
  onmyoji:[18,11,17,11,15,5,4,11,10,5,12,6],
  shinobi:[1], kunoichi:[6],
};

// The short, broad heads need a second limit so the face never exceeds
// its shoulder socket. Keep each painting's original aspect ratio.
const headWidth={
  soldier:[64,70,68,57,73,76,74,78,71,101,93,93],
  archer:[60,62,67,67,68,66,72,68,71,85,85,90],
  onmyoji:[66,71,67,61,57,56,78,63,61,89,86,89],
  shinobi:[80], kunoichi:[67],
};

export const PORTRAIT_SHEETS={
  field:'sprites/recruit-field-heads', ...PAINTED_RECRUIT_SHEETS,
  ...Object.fromEntries(Object.keys(contours).map(role=>[role,'portraits/recruits-'+role])),
};
// Full-portrait hair/hat can be much taller than the head width. Bound
// the new sheet's crown-to-collar span without moving the neck socket.
export function paintedFieldHeadScale(paint) {
  const [,neckY,,,,,width]=paint.head;
  return paint.sheet==='idol'
    ? Math.min(19.6/width,21/neckY)
    : 19.6/width;
}
const paths=new Map();
export function rosterHead(c,images,look) {
  const {role,tile,variant}=look.portrait;
  const paint=paintedFace(look.portrait);
  if(paint?.head) {
    const [x,y,l,a,r,b,,outline]=paint.head;
    const flip=(l+r)/2<x?-1:1, scale=paintedFieldHeadScale(paint);
    c.save();c.scale(scale*flip,scale);c.translate(-x,-y);
    if(!paths.has(outline))paths.set(outline,new Path2D('M'+outline+'Z'));
    c.clip(paths.get(outline));
    c.drawImage(images[paint.sheet||'painted'],paint.col*256,paint.row*256,256,256,0,0,256,256);
    drawRecruitEarring(c,portraitEarring(look.portrait));
    c.restore();
    let left={x:flip*(l-x)*scale,y:(a-y)*scale},right={x:flip*(r-x)*scale,y:(b-y)*scale};
    if(flip<0)[left,right]=[right,left];
    return {left,right};
  }
  const cell=contours[role]?.[tile];
  let left,right;
  if(cell) {
    const [x,y,l,a,r,b,outline]=cell;
    const flip=(l+r)/2<x?-1:1, scale=19.6/Math.max(y-crownY[role][tile],headWidth[role][tile]);
    const img=images[role], n=img.width/4;
    c.save();c.scale(scale*flip,scale);c.translate(-x,-y);
    if(!paths.has(outline))paths.set(outline,new Path2D('M'+outline+'Z'));
    c.clip(paths.get(outline));
    c.drawImage(img,tile%4*n,Math.floor(tile/4)*n,n,n,0,0,n,n);
    if(variant===2){
      c.fillStyle='#35251e';c.beginPath();c.arc(r,b+19,3,0,7);c.fill();
    }else if(variant===3){
      c.translate(l-17,a-19);c.rotate(.57);c.fillStyle='#913848';c.fillRect(0,0,23,8);
      c.strokeStyle='#c28b69';c.lineWidth=2;c.strokeRect(0,0,23,8);
    }
    c.restore();
    left={x:flip*(l-x)*scale,y:(a-y)*scale};
    right={x:flip*(r-x)*scale,y:(b-y)*scale};
    if(flip<0)[left,right]=[right,left];
  } else {
    const row=['soldier','archer','onmyoji','kunoichi'].indexOf(role);
    const {rect,neck:[x,y],eyes}=FIELD_HEADS[row*4+tile-(row===3?1:12)];
    const h=19.6/(y-.078);
    const w=h*rect[2]/rect[3];
    c.drawImage(images.field,...rect,-x*w,-y*h,w,h);
    [left,right]=eyes.map(([a,b])=>({x:(a-x)*w,y:(b-y)*h}));
  }
  return {left,right};
}
