// One art-specific paint and foot-plane calibration. Positions are fractions
// of the 1536×1024 painted source; the character retains its live world scale.
export const PLATE = {url:'./machiya-street.webp',width:1536,height:1024};
export const PATH = [
  [73/1536,624/1024,862/1024], [419/1536,630/1024,868/1024],
  [828/1536,627/1024,864/1024], [1100/1536,626/1024,861/1024],
  [1328/1536,625/1024,850/1024], [1463/1536,624/1024,830/1024],
];
export const ENTRY = [456/1536,725/1024];
// Original source pixels; the transparent roof edge alone overdraws the hero.
// The building base is off the path, nearer the camera than every allowed foot.
export const FOREGROUND = {url:'./machiya-eave.webp',x:1034,y:780,w:502,h:244};
