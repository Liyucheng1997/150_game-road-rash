import * as THREE from 'three';
import { patch, replaceChunk } from './atmosphere.js';
import { TEX } from './bake.js';

// 楼宇材质：单位立方体实例化即可得到一栋楼。窗格、窗内房间（视差内部映射）、灯光、层线、玻璃反射全在着色器里算。
// 实例属性 aSeed：x 风格 / y 亮灯率 / z 色相 / w 随机

export function buildingMaterial({ far = false, night = false, haze = new THREE.Color(0x222233) } = {}) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, fog: !far }), `bld-${far ? 1 : 0}-${night ? 1 : 0}`, (sh) => {
    Object.assign(sh.uniforms, { tN: { value: TEX.noise() }, tCon: { value: TEX.get('concrete') }, uHaze: { value: haze }, uNight: { value: night ? 1 : 0 } });
    sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute vec4 aSeed; varying vec4 vSd; varying vec3 vBP,vBS,vBN,vBV; varying vec3 vVPos;
      void main() { vSd=aSeed;
        #ifdef USE_INSTANCING
          mat4 iM=instanceMatrix;
        #else
          mat4 iM=mat4(1.);
        #endif
        vBS=vec3(length(iM[0].xyz),length(iM[1].xyz),length(iM[2].xyz)); vBP=position*vBS; vBN=normal;
        vec4 wp=modelMatrix*iM*vec4(position,1.); vec3 cd=wp.xyz-cameraPosition; mat3 r=mat3(modelMatrix*iM);
        vBV=vec3(dot(cd,r[0])/vBS.x,dot(cd,r[1])/vBS.y,dot(cd,r[2])/vBS.z); vVPos=(viewMatrix*wp).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec4 vSd; varying vec3 vBP,vBS,vBN,vBV,vVPos; uniform sampler2D tN,tCon; uniform vec3 uHaze${far ? ',uSunW,uSunGlow' : ''}; uniform float uNight;
      float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      vec3 bEmi; float bRough; float bMetal;
      void main() { bEmi=vec3(0.); bRough=.85; bMetal=0.;`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
      vec3 an=abs(vBN); bool roof=an.y>.5;
      vec2 u=an.x>.5?vec2(vBP.z*sign(vBN.x)*-1.,vBP.y):vec2(vBP.x*sign(vBN.z),vBP.y);
      float wid=an.x>.5?vBS.z:vBS.x;
      float sty=floor(vSd.x*4.); float fh=${far ? '4.2' : '3.3'};
      float ww=sty<1.?1.9:sty<2.?3.2:sty<3.?1.5:2.4; if(${far ? 'true' : 'false'}) ww*=1.5;
      ww=wid/max(2.,floor(wid/ww));
      vec2 cell=vec2((u.x+wid*.5)/ww,u.y/fh); vec2 id=floor(cell); vec2 f=fract(cell);
      vec2 fw=max(fwidth(cell),vec2(1e-4));
      vec2 mg=sty<1.?vec2(.16,.2):sty<2.?vec2(.04,.1):sty<3.?vec2(.22,.16):vec2(.1,.3);
      vec2 a=smoothstep(mg-fw,mg+fw,f)*smoothstep(mg-fw,mg+fw,1.-f);
      float win=a.x*a.y*step(fh*1.1,u.y)*step(u.y,vBS.y-1.2);
      float lod=smoothstep(.9,.35,max(fw.x,fw.y));
      vec3 pal=.5+.5*cos(6.2831*(vSd.z+vec3(0.,.06,.12)));
      vec3 wall=mix(vec3(.30,.29,.28),pal*vec3(.42,.38,.36),.45)*(sty<2.&&sty>=1.?.45:.9)*(.6+.6*vSd.w);
      vec4 con=texture2D(tCon,u*.12+vSd.w*7.); float gr=texture2D(tN,vec2(u.x*.02,u.y*.006)+vSd.zw).r;
      wall*=(.55+.8*con.b)*(.75+.45*gr)*${night ? '.62' : '1.'};
      wall*=1.-.35*smoothstep(.06,.0,abs(f.y-.02))*(1.-win);
      if(roof){ wall=vec3(.16)*(.6+con.b); win=0.; }
      float r1=hh(id+floor(vSd.xy*97.)), r2=hh(id*1.7+vSd.zw*53.);
      float grp=hh(vec2(floor(id.x/3.),id.y)+vSd.w*31.);
      float lit=step(1.-(.14+.5*vSd.y),r1*.6+grp*.4+.18)*uNight;
      vec3 glass=vec3(.02,.03,.045);
      vec3 warm=mix(vec3(1.,.62,.28),vec3(.62,.8,1.),step(.72,r2)); warm=mix(warm,vec3(1.,.86,.66),step(.4,r2)*step(r2,.72));
      ${far ? 'vec3 room=warm*(.35+.9*r2);' : `
      // 室内视差：把视线射进窗后的盒子房间
      vec3 v=an.x>.5?vec3(vBV.z*sign(vBN.x)*-1.,vBV.y,-abs(vBV.x)):vec3(vBV.x*sign(vBN.z),vBV.y,-abs(vBV.z));
      v=normalize(v); vec3 rp=vec3(f*vec2(ww,fh),0.); vec3 rs=vec3(ww,fh,3.4);
      vec3 tt=(vec3(step(0.,v.xy)*rs.xy,-rs.z)-rp)/(v+sign(v)*1e-4); float t=min(tt.x,min(tt.y,tt.z)); vec3 hp=rp+v*t;
      float back=step(tt.z,min(tt.x,tt.y)+.001); float dz=1.+hp.z/rs.z*.72;
      vec3 room=warm*mix(.45,.8,back)*dz*(.45+.8*r2);
      room*=.55+.45*smoothstep(.0,1.2,abs(hp.x-ww*.35*(.5+r1)))*step(.2,back)+.4*(1.-back);
      room*=mix(1.,.35+.65*step(.5,fract(f.y*16.)),step(.62,fract(r1*7.3)));
      room+=warm*1.6*smoothstep(.35,.0,length(vec2(hp.x-ww*.5,hp.y-fh+.15)))*(1.-back);`}
      diffuseColor.rgb=mix(wall,glass,win*lod+win*(1.-lod)*.6);
      bRough=mix(.85,.09,win); bMetal=0.;
      float k=${far ? '1.5' : '1.35'};
      bEmi=room*lit*win*k; bEmi=mix(warm*lit*.32*(1.-mg.x*2.)*(1.-mg.y*2.)*step(fh,u.y)*(roof?0.:1.)*k,bEmi,lod);
      ${far ? '' : `
      // 底商：橱窗和发光招牌带
      if(u.y<fh*1.1&&!roof){ float sx=fract((u.x+wid*.5)/5.5); float sid=floor((u.x+wid*.5)/5.5); float sr=hh(vec2(sid,vSd.w*77.));
        vec3 sc=.55+.45*cos(6.2831*(sr+vec3(0.,.33,.67)));
        float sw=smoothstep(.03,.05,sx)*smoothstep(.97,.95,sx); float g1=step(.35,u.y)*step(u.y,2.45)*sw; float band=step(2.65,u.y)*step(u.y,3.35)*sw;
        diffuseColor.rgb=mix(vec3(.05),sc*.35,band); bEmi=uNight*(g1*mix(vec3(1.,.8,.55),sc,.35)*(.35+.5*texture2D(tN,u*.35+sr).r*smoothstep(3.,.3,u.y))*step(.25,sr)+band*sc*1.1*step(.2,sr)); bRough=mix(.7,.1,g1); }
      // 楼顶轮廓灯
      if(vSd.w>.6&&!roof){ float e=smoothstep(.35,.0,abs(u.y-vBS.y+.35)); bEmi+=uNight*e*(.55+.45*cos(6.2831*(vSd.z*3.+vec3(0.,.33,.67))))*1.8; }`}`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=bRough;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'emissivemap_fragment', 'totalEmissiveRadiance+=bEmi;');
    if (far) {
      sh.fragmentShader = replaceChunk(sh.fragmentShader, 'fog_fragment', `float fd=length(vVPos); vec3 wd=normalize(vVPos*mat3(viewMatrix)); float sd=max(dot(wd,uSunW),0.);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,uHaze+uSunGlow*pow(sd,6.)*.5,clamp(.25+(fd-450.)*.00075+smoothstep(40.,-10.,vBP.y-20.)*.35,0.,.94));`);
    }
  });
}
