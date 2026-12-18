import * as T from './vendor/three.module.min.js';
import {heightAt,rng,TAU,structures} from './world.js';

// Soft volume impressions with one depth-tested sheet batch. No screen-space halo through terrain.
export function addWeather(scene,uniforms){
  const rand=rng(26471),xyz=[],corners=[],attrs=[],order=[];
  function stack(x,y,z,kind,scale,count){
    for(let i=0;i<count;i++){
      const phase=(i+rand()*.82)/count,j=xyz.length/3,id=rand()*125;
      const a=x+(rand()-.5)*scale*.086,b=z+(rand()-.5)*scale*.076;
      for(const [u,v] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
        xyz.push(a,y,b);corners.push(u,v);attrs.push(kind,scale,phase,id);
      }
      order.push(j,j+1,j+2,j+2,j+1,j+3);
    }
  }
  // Trade smoke at the yard, loose steam at the wellheads, darker columns beyond the ruins.
  for(const [k,x,z,yaw,s] of structures){
    if(['repair','mill','shack','salt','steam'].includes(k)){
      const large=k==='repair'||k==='mill',w=large?8.6:7.4;
      const xx=x+s*(.29*w*Math.cos(yaw)-.71*Math.sin(yaw)),zz=z+s*(-.29*w*Math.sin(yaw)-.71*Math.cos(yaw));
      stack(xx,heightAt(x,z)+((large?4.73:3.6)+(k==='salt'?1.07:.23)+2.77)*s,zz,1,large?11:7,12);
    }
    if(k==='well'){
      if(x===-219&&z===-640){
        // The raised supply still runs: let part of its old plume
        // escape around the raised line's existing collar nearest the south cistern.
        stack(x,heightAt(x,z)+6.84,z,1,17,9);
        stack(-221.28,15.65,-635.07,1,7.6,12);
      }else stack(x,heightAt(x,z)+6.84,z,1,17,21);
    }
  }
  for(const [x,z,h] of [[-43,-253,46],[-113,-346,34],[76,-353,61],[170,-597,59],[-228,-199,34],[310,-581,42]]){
    stack(x,heightAt(x,z)+.3,z,0,h,29);
    stack(x,heightAt(x,z)+.17,z,3,Math.min(3.5,h*.059),9);
  }
  // Repaired courtyard valves, not a chimney plume over the outer ridge.
  stack(0,0,0,2,1,24);
  stack(-6.98,heightAt(0,0)+1.09,-9.15,1,2.9,9);
  stack(7.6,heightAt(0,0)+1.08,-15.9,1,2.45,7);
  const g=new T.BufferGeometry();g.setIndex(order);
  for(const [attr,a,n] of [['position',xyz,3],['wing',corners,2],['recipe',attrs,4]])g.setAttribute(attr,new T.Float32BufferAttribute(a,n));
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.FrontSide,
    vertexShader:`
      attribute vec2 wing;attribute vec4 recipe;
      uniform vec4 track,lamps;
      uniform float clock,originY,density;
      varying vec2 q;varying vec4 stuff;
      void main(){
        float kind=recipe.x,h=recipe.y,phase=recipe.z,id=recipe.w;
        float rate=kind>2.5?.84:kind>1.5?1.28:kind>.5?.114:.066;
        float t=fract(clock*rate+phase);vec3 center=position;
        float r=h*(.057+.18*t),f=smoothstep(.0,.095,t)*(1.-smoothstep(.29,1.,t));
        float twist=id+clock*.063;
        if(kind<1.5){
          float pulse=sin(id+t*4.13)*.056;
          center.x+=h*(t*t*.47+t*.02+pulse*t);
          center.y+=t*h;center.z+=h*(sin(id*.74+t*2.)*.053*t);
          r*=.86+.45*cos(id+4.*t);
          if(kind>.5){r*=.56;f*=.65;}
        }else if(kind<2.5){
          float speed=lamps.z;
          vec2 forward=vec2(track.w,-track.z);
          vec2 p=track.xy-forward*(sign(speed)*1.97+speed*t*.4)+track.zw*sign(cos(id))*(1.2+sin(id*14.)*t);
          center=vec3(p.x,originY+.16+t*.87,p.y);
          r=.22+.86*t;
          f*=min(1.,abs(speed)/11.)*.75;twist+=1.14*t;
        }else{
          center.x+=h*(sin(id)*.43+.3*t);center.z+=h*.23*sin(id*.21);center.y+=h*t;
          r=h*(1.-t)*.51;f=smoothstep(.0,.09,t)*(1.-smoothstep(.22,.97,t));
        }
        vec4 pos=viewMatrix*vec4(center,1.);
        float fog=exp(-density*density*pos.z*pos.z);
        float co=cos(twist),si=sin(twist);
        q=wing;stuff=vec4(kind,t,id,f*fog);
        pos.xy+=mat2(co,si,-si,co)*wing*r;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`
      uniform sampler2D grain;uniform float clock,daylight,thermal;
      varying vec2 q;varying vec4 stuff;
      void main(){
        float kind=stuff.x,t=stuff.y,id=stuff.z;
        vec4 n=texture2D(grain,q*.31+vec2(id,clock*.011));
        float fall=smoothstep(.0,.91,1.-dot(q,q)+(n.g-.5)*.69);
        float alpha=stuff.w*fall*smoothstep(.26,.61,.63*n.r+.37*n.g);
        vec3 col;
        if(kind<.5){col=mix(vec3(.071,.055,.043),vec3(.413,.349,.289),max(0.,t*.65+n.g*.5));alpha*=.51;}
        else if(kind<1.5){col=vec3(.84,.787,.717);alpha*=.54;}
        else if(kind<2.5){col=vec3(.733,.524,.319);alpha*=.56;}
        else{col=mix(vec3(1.,.75,.34),vec3(1.,.23,.044),t);alpha*=.93;}
        if(kind<2.5)col*=.18+.82*daylight;
        if(thermal>.5&&kind<2.5){col=vec3(.175,.304,.319);alpha*=.57;}
        if(alpha<.008)discard;
        gl_FragColor=vec4(col,alpha);
        #include <colorspace_fragment>
      }`,
  });
  uniforms.originY={value:0};
  const o=new T.Mesh(g,mat);o.name='遠火・煙・車輪の砂塵';o.frustumCulled=false;o.renderOrder=2;scene.add(o);
  return s=>{uniforms.originY.value=s.y};
}

export function addSigns(scene){
  const cv=document.createElement('canvas');cv.width=1024;cv.height=1024;
  const c=cv.getContext('2d'),rand=rng(39323),pos=[],uv=[],idx=[];
  const labels=[['炉 ノ 窪','#2d5655'],['ただいま、炉ノ窪','#556139'],['鉄　工','#814335'],['旧荷継場','#8a4228'],['風 切 峠','#55523a'],['樹 皮 市','#435a3f'],['潮　敷','#3e747e'],['湯 煙 峠','#844436']];
  for(let i=0;i<labels.length;i++){
    const [text,bg]=labels[i],y=i*128;
    c.fillStyle=bg;c.fillRect(0,y,1024,128);c.lineWidth=3;c.strokeStyle='#dbbe8e';c.strokeRect(5,y+6,1014,116);
    c.fillStyle='#fce7bb';c.textAlign='center';c.textBaseline='middle';c.font='900 95px "Yu Gothic", "Hiragino Kaku Gothic ProN", sans-serif';
    // This board is beside 塩溜, not at 旧荷継場. Make the west spur explicit.
    // Re-letter its existing atlas cell; all faces, draws and the random paint wear stay put.
    const spur=i===3;
    c.save();c.translate(spur?592:512,y+66);c.scale(Math.min(2.4,(spur?718:854)/c.measureText(text).width),1);c.fillText(text,0,0);c.restore();
    if(spur){
      c.beginPath();c.moveTo(72,y+66);c.lineTo(146,y+35);c.lineTo(144,y+55);
      c.lineTo(208,y+55);c.lineTo(208,y+77);c.lineTo(144,y+77);c.lineTo(146,y+97);
      c.closePath();c.fill();
    }
    for(const x of [26,998])for(const h of [23,106]){c.fillStyle='#3c2e24';c.beginPath();c.arc(x,y+h,5.8,0,TAU);c.fill()}
    for(let j=0;j<1220;j++){
      c.fillStyle=j%3===0?'#501e0f39':'#edc3992b';
      c.fillRect(rand()*1024,y+rand()*128,rand()*17,rand()*3+.55);
    }
    for(let j=0;j<43;j++){c.fillStyle='#6b3f24a3';c.fillRect(rand()*1024,y+rand()*12,rand()*35,rand()*7)}
  }
  const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  function sign(i,x,y,z,yaw,w,h){
    const start=pos.length/3;
    for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
      pos.push(x+(u-.5)*w*Math.cos(yaw),y+(v-.5)*h,z-(u-.5)*w*Math.sin(yaw));
      uv.push(.004+u*.992,1-(i+1-v*.964-.018)/8);
    }
    idx.push(start,start+1,start+2,start+2,start+1,start+3);
  }
  sign(0,0,heightAt(0,-28)+7.24,-27.588,0,4.16,1.25);
  sign(1,0,heightAt(0,-28)+7.21,-28.371,Math.PI,5.44,1.17);
  for(const [k,x,z,yaw,s] of structures){
    if(k==='repair'||k==='mill'||k==='salt'||k==='steam'){
      const big=k==='repair'||k==='mill',h=big?4.73:3.6,depth=big?3.1:2.815;
      const localZ=depth+2.14;
      sign(k==='repair'?2:k==='mill'?5:k==='salt'?6:7,x+Math.sin(yaw)*localZ*s,heightAt(x,z)+(h+(k==='salt'?1.07:.23)-1.32)*s,z+Math.cos(yaw)*localZ*s,yaw,3.3*s,.64*s);
    }
  }
  sign(3,-10.8,heightAt(-11,-221)+4.73,-219.67,.25,3.84,.93);
  // Hang from the existing pole toward the road; clear the relay hut roof in portrait.
  sign(4,-6.71,heightAt(-8.2,-88)+4.32,-87.865,0,3.15,1.04);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
  // Local lantern spill on the home gate only; retain the shared atlas and single batch.
  const colors=new Float32Array(pos.length).fill(1);
  const paint=new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('color',paint);
  const mat=new T.MeshBasicMaterial({map,vertexColors:true});const o=new T.Mesh(g,mat);o.name='峠の手描き案内板';scene.add(o);
  let lastSpill=-1;
  return s=>{
    const base=s.thermal?.21:.35+s.day*.65;
    mat.color.setScalar(base);
    const spill=s.thermal?0:Math.max(0,1-s.day*2.3);
    if(spill===lastSpill)return;
    lastSpill=spill;
    for(let i=0;i<8;i++){
      const edge=(i%4===0||i%4===3)?1:.72;
      paint.setXYZ(i,1+.54*spill*edge,1+.40*spill*edge,1+.20*spill*edge);
    }
    paint.needsUpdate=true;
  };
}

