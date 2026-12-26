// Far-view visual layer only. World-space deterministic noise + anisotropic
// banks; the underlying road and the landmark mesh are never edited.
export const START=620;
export const FAR_X=[478,489,510,541,581,620,646,674,708,749,798,855,920,997,1088,1194,1317,1460,1626,1810];
const clamp=x=>Math.max(0,Math.min(1,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
function random(x,z){
 let h=Math.imul(x,0x1b873593)^Math.imul(z,0x85ebca6b)^0x6e624eb7;
 h=Math.imul(h^(h>>>16),0xc2b2ae35);
 return ((h^(h>>>13))>>>0)/4294967296;
}
function noise(x,z){
 const a=Math.floor(x),b=Math.floor(z);
 const u=smooth(0,1,x-a),v=smooth(0,1,z-b);
 return mix(mix(random(a,b),random(a+1,b),u),mix(random(a,b+1),random(a+1,b+1),u),v);
}
export function farRubble(x,z){
 const fade=smooth(START,722,x);
 if(fade===0)return {height:0,oxidation:0,salt:0,fade:0};
 // Long, offset waves bend across the sea like collapse lines. Two noisy
 // scales break up crests and give slopes differently aged exposed faces.
 const warp=(noise(x/247,z/232)-.5)*86+(noise(x/110,z/160)-.5)*29;
 const along=(x+z*.29+warp+7*Math.sin(z*.037))/92;
 const wave=.5+.5*Math.sin(along*2*Math.PI);
 const packet=noise(x/147+2,z/105-4);
 const rubble=noise(x/27-5,z/33+18);
 const big=(wave**2.2)*(7+30*packet);
 const low=(Math.max(0,rubble-.18)**1.7)*(9+8*packet);
 const ravine=1-.61*Math.exp(-(((z+290+(x-710)*.11)/47)**2));
 const height=fade*(big+low)*ravine;
 const oxidation=clamp(.16+.68*noise(x/44+7,z/52-5)+(height/40)*.13);
 const salt=clamp((1-wave)*.64+(1-rubble)*.24);
 return {height,oxidation,salt,fade};
}