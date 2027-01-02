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
  'shinobi:1': {sheet:'young',col:0,row:0,gender:'male',age:21,
    head:[131,148,98,74,141,66,150,'38 56 47 39 67 27 78 12 104 7 122 12 145 6 162 14 180 29 192 55 188 77 183 98 167 120 169 137 153 148 131 148 114 149 99 136 90 122 75 119 68 109 55 99 51 79']},
  'shinobi:2': {sheet:'young',col:1,row:0,gender:'male',age:23,
    head:[148,152,123,72,167,68,156,'51 51 60 37 81 23 94 10 115 3 136 12 151 7 169 16 188 28 198 45 209 65 204 83 197 104 185 120 177 142 165 156 148 152 138 150 114 135 105 123 88 116 73 98 64 89 60 66']},
  'onmyoji:16': {sheet:'young',col:0,row:1,gender:'female',age:21,
    head:[145,157,123,64,167,62,154,'55 93 65 69 70 46 88 21 104 10 124 4 150 6 171 13 186 33 195 56 195 78 191 101 180 120 167 139 160 157 145 157 130 164 113 151 102 140 83 145 67 136 59 118']},
  'soldier:18': {sheet:'young',col:1,row:1,gender:'female',age:22,
    head:[150,154,105,68,138,58,156,'47 68 57 51 67 31 90 14 117 5 143 3 169 10 187 24 203 43 210 70 208 91 197 108 177 125 174 140 161 155 143 154 130 157 116 143 105 132 90 134 79 127 69 115 59 100 52 86']},
  'soldier:19': {sheet:'genpuku',col:0,row:0,gender:'male',age:16,head:[140,176,122,91,163,90,152,'57 64 65 40 85 17 105 5 147 2 168 8 191 26 205 48 209 72 203 100 194 119 180 134 174 154 160 175 140 176 124 165 109 147 98 140 85 124 78 102 67 91']},
  'archer:18': {sheet:'genpuku',col:1,row:0,gender:'male',age:17,head:[143,160,117,83,159,83,139,'58 77 55 57 68 41 76 23 95 13 119 4 142 4 161 9 179 19 193 31 207 54 208 73 203 94 193 107 185 129 169 148 161 160 143 160 127 160 106 148 91 132 79 116 73 96']},
  'archer:19': {sheet:'genpuku',col:2,row:0,gender:'female',age:16,head:[135,169,109,91,150,83,142,'55 81 55 59 69 40 83 25 101 12 126 7 149 9 174 19 193 38 198 58 200 76 202 95 190 116 175 134 164 154 153 169 135 169 122 168 110 153 94 146 82 131 71 115 63 101']},
  'onmyoji:17': {sheet:'genpuku',col:0,row:1,gender:'male',age:15,head:[145,151,131,75,174,76,143,'62 60 64 41 78 28 84 15 102 4 142 3 159 12 170 25 183 40 197 58 204 75 202 94 187 112 173 132 165 149 145 151 126 145 112 133 99 124 89 115 81 102 72 93 66 77']},
  'onmyoji:18': {sheet:'genpuku',col:1,row:1,gender:'female',age:16,head:[149,165,123,75,165,74,148,'58 82 65 51 79 29 104 11 127 4 153 6 175 14 191 30 200 51 204 74 201 96 194 117 180 134 168 152 162 163 149 165 130 158 114 148 102 136 88 130 76 113 66 102']},
  'kunoichi:5': {sheet:'genpuku',col:2,row:1,gender:'female',age:17,head:[149,166,101,79,146,70,153,'53 75 56 51 71 30 88 16 112 7 145 4 171 12 194 27 208 47 219 76 219 103 211 127 200 143 186 152 171 165 149 166 135 165 116 151 99 139 86 133 73 117 62 100']},
  'onmyoji:19': {sheet:'earlyGlasses',col:0,row:0,gender:'male',age:16,
    head:[142,152,140,75,171,80,151,'42 121 47 92 55 69 61 55 68 42 81 21 104 6 127 2 147 3 177 11 190 27 194 47 196 65 196 88 187 105 178 126 163 143 151 154 142 152 128 147 110 135 100 120 89 117 78 133 70 150 64 145 68 119 57 123']},
  'archer:20': {sheet:'earlyGlasses',col:1,row:0,gender:'female',age:17,
    head:[140,151,99,76,135,66,151,'54 90 57 66 68 43 84 22 105 11 125 8 149 8 173 11 190 20 211 35 218 55 217 78 207 105 190 122 173 124 157 138 146 151 136 151 115 142 99 134 85 122 68 112 61 102']},
  'shinobi:3': {sheet:'earlyGlasses',col:0,row:1,gender:'male',age:16,
    head:[148,151,122,68,161,62,150,'56 72 64 48 79 31 94 16 114 4 134 4 154 5 172 14 186 29 197 44 197 65 192 82 183 95 177 109 174 129 160 145 148 151 132 146 116 137 106 124 88 115 75 101 65 90']},
  'soldier:20': {sheet:'earlyGlasses',col:1,row:1,gender:'female',age:17,
    head:[153,155,108,69,146,63,155,'55 82 53 67 59 50 77 27 101 11 123 5 141 3 164 7 185 20 197 39 203 61 198 78 190 98 182 113 177 129 168 149 153 155 139 155 119 144 104 131 88 120 73 109 63 98']},
  'archer:21': {sheet:'idol',col:0,row:0,gender:'female',age:18,
    head:[150,175,136,85,179,80,114,'52 21 63 7 84 0 122 0 142 12 162 10 184 23 197 41 205 60 207 81 218 93 220 112 210 139 197 151 189 168 177 170 178 184 153 181 127 166 108 159 87 171 76 192 53 202 32 200 25 185 29 167 38 151 29 135 17 123 16 106 25 87 39 69 49 53']},
  'soldier:22': {sheet:'idol',col:1,row:0,gender:'female',age:19,
    head:[119,166,126,84,170,95,132,'101 0 175 0 184 18 190 41 194 62 195 84 202 107 205 128 202 144 193 156 175 160 161 156 149 156 142 169 119 166 103 156 88 150 87 142 73 141 55 134 47 120 43 102 55 81 62 65 70 49 84 37']},
  'kunoichi:6': {sheet:'idol',col:0,row:1,gender:'female',age:18,
    head:[149,171,122,101,163,94,134,'121 0 149 1 172 11 184 26 196 40 201 61 209 80 214 97 211 117 202 132 209 149 212 170 202 177 190 174 183 161 175 154 166 151 158 174 149 171 130 164 111 153 96 149 92 160 82 159 70 151 62 145 62 129 68 111 66 95 59 89 66 70 72 58 72 43 84 22 101 10']},
  'soldier:21': {sheet:'idol',col:1,row:1,gender:'female',age:20,
    head:[158,177,142,87,183,81,126,'85 8 110 0 140 0 163 9 185 15 199 28 208 46 209 70 214 87 211 104 205 119 209 133 207 166 201 183 195 192 192 178 199 148 198 131 182 145 174 167 172 183 158 177 141 165 126 164 118 158 110 144 94 146 86 166 74 179 57 183 55 173 63 151 54 128 45 117 44 98 48 77 43 69 49 50 60 33 70 21']}
};
export const PAINTED_RECRUIT_ASSET='portraits/recruits-painted-v1';
export const PAINTED_RECRUIT_SHEETS=Object.freeze({painted:PAINTED_RECRUIT_ASSET,
  young:'portraits/recruits-young-v1',genpuku:'portraits/recruits-genpuku-v1',earlyGlasses:'portraits/recruits-genpuku-glasses-v1',idol:'portraits/recruits-idol-v1'});
export function paintedPortraitAsset(p) {
  const face=paintedFace(p);
  if (!face) return null;
  const sheet=face.sheet||'painted',cols=sheet==='genpuku'?3:2;
  return {file:PAINTED_RECRUIT_SHEETS[sheet].split('/')[1]+'.webp',
    x:face.col*100/(cols-1),y:face.row*100,cols,rows:2};
}
export function paintedFaceAge(p) {return paintedFace(p)?.age || null;}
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
