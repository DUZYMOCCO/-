// Full paintings, numbered after the legacy atlases. Ear lobes are measured on each tile.
const faces = {
  'soldier:16': {col:0,row:0,gender:'male',stud:[160,96],
    head:[142,151,77,80,112,69,158,'58 100 58 75 69 55 81 37 103 15 124 7 154 15 174 34 183 52 197 61 217 74 235 109 234 130 211 143 189 130 177 142 161 151 142 151 128 151 107 148 89 137 77 125 67 119']},
  'soldier:17': {col:1,row:0,gender:'male',stud:[163,94],
    head:[149,151,85,72,112,64,140,'65 64 73 40 90 25 104 9 128 12 146 6 164 8 175 16 198 30 198 52 188 71 184 93 168 108 169 127 164 150 145 151 129 145 119 132 101 132 87 123 77 110 69 91']},
  'archer:16': {col:0,row:1,gender:'female',stud:[102,109],
    head:[150,160,132,72,173,71,161,'49 106 46 78 63 53 69 36 85 19 105 11 124 7 157 8 184 20 197 48 203 71 200 93 195 105 198 123 195 145 183 164 175 160 155 160 144 171 121 162 112 148 96 151 79 145 63 126']},
  'archer:17': {col:1,row:1,gender:'female',stud:[181,110],
    head:[154,169,108,76,148,67,150,'56 85 53 67 60 50 77 31 97 18 114 9 145 3 166 11 191 26 204 51 208 69 207 91 196 117 195 134 205 151 209 167 201 187 183 187 171 172 154 169 138 167 123 167 116 151 101 151 84 141 75 126 66 116']},
};
export const PAINTED_RECRUIT_ASSET='portraits/recruits-painted-v1';
export function paintedFace(p) {return p ? faces[p.role+':'+p.tile]||null : null;}
export function portraitEarring(p) {
  const data=paintedFace(p);
  if (!data?.stud || (p.variant!==2 && (p.variant!==3 || data.gender!=='female'))) return null;
  const [x,y]=data.stud;
  return {x,y,shape:p.variant===2?'stud':'drop'};
}
export function drawRecruitEarring(ctx,earring) {
  if (!earring) return;
  const {x,y,shape}=earring;
  ctx.save();ctx.translate(x,y);
  if (shape==='drop') {
    ctx.strokeStyle='#78523c';ctx.lineWidth=1.6;
    ctx.beginPath();ctx.moveTo(0,1);ctx.lineTo(.8,6);ctx.stroke();
    ctx.fillStyle='#562e35';ctx.strokeStyle='#9d7450';ctx.lineWidth=.9;
    ctx.beginPath();ctx.moveTo(.8,5);ctx.quadraticCurveTo(5,9,1.35,12.5);
    ctx.quadraticCurveTo(-2.8,10,.8,5);ctx.fill();ctx.stroke();
    ctx.fillStyle='#d49483';ctx.beginPath();ctx.ellipse(.2,8.2,.72,1.3,0,0,Math.PI*2);ctx.fill();
  }
  ctx.fillStyle='#5b3d2a';ctx.beginPath();ctx.ellipse(.4,.5,2.45,2.15,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#c19a60';ctx.beginPath();ctx.ellipse(0,-.2,1.75,1.6,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#f1dcb0';ctx.beginPath();ctx.arc(-.5,-.75,.65,0,Math.PI*2);ctx.fill();
  ctx.restore();
}
