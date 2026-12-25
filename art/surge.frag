#version 300 es
precision highp float;
in vec2 uv;
uniform float sec;
uniform sampler2D tex;
out vec4 pixel;
const mat2 spin=mat2(1.73,1.06,-1.06,1.73);
float sat(float s){return clamp(s,0.,1.);}
float ramp(float a,float b,float s){return smoothstep(a,b,s);}
float n(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return texture(tex,(i+f+.5)/256.).r;
}
float fb(vec2 p){
 float v=0.,a=.507;
 for(int i=0;i<7;i++){v+=a*n(p);a*=.5;p=spin*p+12.5;}
 return v;
}
float detail(vec2 p){
 float v=0.,a=.35;
 for(int i=0;i<7;i++){v+=a*(1.-abs(2.*n(p)-1.));a*=.69;p=spin*p+17.5;}
 return v;
}
float front(float x,float t){
 float shape=.082*sin(3.7*x-.59*t)+.067*cos(6.9*x+t*.74)+.036*sin(12.*x-.93*t);
 return .54+shape+.29*(fb(vec2(x*2.25+1.,t*.8))-.5);
}
void main(){
 float t=sec;
 vec2 st=vec2((uv.x-.5)*2.38889,uv.y);
 // A long breaking front grows in angular size as it reaches the viewer.
 float approach=1./max(.21,2.98-t*1.06);
 float open=ramp(-.01,.52,t);
 float h=approach*open;
 float horizon=.26*open;
 float x=st.x/(.32+h*.78);
 float y=(st.y-horizon)/max(.04,h);
 vec2 q=vec2(x,y);
 float edge=front(x,t);
 float scroll=t*.17;
 float rolls=fb(vec2(3.*x,3.*y-scroll));
 float seam=fb(vec2(14.*x+rolls,11.*y+t*.5));
 float chaos=detail(vec2(x*29.,y*23.+t*1.2));
 float grit=n(st*850.);
 float fracture=(rolls-.5)*.22+(seam-.5)*.125+(chaos-.5)*.11+(grit-.5)*.012;
 float below=edge-y+fracture;
 float a=ramp(-.006,.009,below);
 // Fold the lip down into the wall. Sample the same material along its flow.
 float fold=.12+.12*sin(4.*x+t*2.)+.28*rolls+.06*seam;
 float b=below-fold*.76;
 float bend=sin(3.3*x+t)*.30+sin(x*8.+t)*.04;
 vec2 stream=vec2(x+(edge-y)*bend+rolls*.14+seam*.025,y+t*.27);
 float streaks=fb(stream*vec2(18.,2.8)+vec2(seam*.6,rolls*2.));
 float strings=detail(stream*vec2(119.,12.)+streaks*2.+seam*1.6);
 float light=sat(.43+streaks*.53+strings*.37+seam*.32-1.1*abs(b)-.27);
 vec3 face=mix(vec3(.005,.078,.128),vec3(.02,.49,.55),light*light);
 face+=vec3(.34,.58,.49)*ramp(.49,.81,streaks*.77+strings*.23)*(.48+.52*light);
 face+=vec3(.23,.58,.52)*pow(sat(1.-abs(b)*4.),2.)*(.52+.48*chaos);
 face*=.58+.42*ramp(-.01,.115,b);
 vec2 vort=vec2(x*9.,y*8.+t*2.4)+vec2(rolls*4.,seam*1.4);
 float curd=fb(vort*2.3+chaos*2.);
 float frost=detail(vort*2.5+vec2(curd*4.,3.*seam));
 float clumps=fb(vort*.72+curd*.74);
 float strands=streaks*.5+strings*.35+chaos*.15;
 float rag=(clumps-.51)*.26+(curd-.5)*.164+(frost-.5)*.16;
 float lace=1.-ramp(-.03,.038,b-rag);
 lace=max(lace,ramp(.58,.78,strands-.4*b)*ramp(.12,.65,light));
 float shade=sat(.7-.95*below+(.45-rolls)*.6+.88*(clumps-.43)+.65*(frost-.45)+.3*(grit-.5));
 vec3 white=mix(vec3(.14,.33,.40),vec3(.98,.997,1.),sqrt(shade));
 white+=vec3(.09,.055,.05)*ramp(.54,.7,curd);
 vec3 col=mix(face,white,lace);
 // Wind-blown mist folds over the crest. Continuous spindrift, no glass marks.
 float fog=exp(-max(-below,0.)*18.)*ramp(.25,.78,clumps+chaos*.32)*.53;
 col=mix(vec3(.81,.94,1.),col,a);
 a=max(a,fog*open);
 // A foreshortened strip of rough ocean in front of the breaker.
 float shore=.262*open-.15*ramp(1.4,1.95,t);
 float d=max(.005,shore-st.y+.018);
 vec2 sea=vec2(st.x*.67,1.)/(d+.105);
 float rip=fb(sea*vec2(1.6,.83)+vec2(0.,t*3.2));
 float wave=fb(vec2(sea.x*4.2,sea.y*4.75+t*10.)+rip*2.);
 float fine=detail(vec2(sea.x*9.,sea.y*7.+t*13.2)+.97*wave);
 float beach=shore-st.y+(rip-.5)*.057+(wave-.51)*.021;
 vec3 base=mix(vec3(.005,.059,.095),vec3(.043,.38,.423),ramp(.25,.79,rip));
 base+=vec3(.42,.7,.78)*ramp(.45,.83,wave)*(.47+fine);
 base=mix(base,white,ramp(.55,.77,.39*wave+.25*fine+.36*rip));
 float joiner=ramp(-.045,.052,beach)*ramp(0.,.12,t);
 float breaker=(1.-ramp(.0,.122,abs(beach-.035)))*ramp(.35,.65,.43*wave+.40*fine+.28*rip);
 base=mix(base,vec3(.75,.92,.96),breaker*.73);
 col=mix(col,base,joiner);a=max(a,joiner);
 // Secondary surge on the two flanks catches up with the camera.
 for(int j=0;j<2;j++){
  float dir=j==0?-1.:1.;
  float v=t-(j==0?.73:.92);
  float reach=ramp(0.,1.5,v);
  vec2 w=vec2(st.x*dir,st.y);
  vec2 local=(w-vec2(1.31-reach*.88,reach*.26))/(.46+reach*.53);
  vec2 wind=local*vec2(3.2,3.)+vec2(t*1.15,-t*.42);
  float flow=fb(wind);
  float turbulent=fb(wind*4.+flow*3.+vec2(t,-t));
  float puffs=detail(wind*13.+turbulent*4.);
  float height=reach*(.24+.43*w.x+.115*cos(w.x*6.+t)+.68*(flow-.44)+.2*(turbulent-.48)+.13*(puffs-.5))-.12;
  float sd=height-w.y;
  float wall=ramp(-.02,.016,sd)*ramp(.0,.54,reach);
  float density=sat(.66+.64*turbulent+.66*puffs-.15*flow-.32*grit-.5);
  float thick=ramp(.02,.3,sd-.17*(flow-.5)-.24*(puffs-.5));
  vec3 surf=mix(vec3(.038,.23,.272),vec3(.94,.993,.99),density);
  surf=mix(surf,vec3(.013,.223,.291)+.57*(puffs*turbulent),thick*.9);
  col=mix(col,surf,wall);a=max(a,wall);
 }
 // The breaking lip comes over the lens in a single turbulent sweep.
 float impact=ramp(1.84,2.53,t);
 vec2 impactUV=vec2(st.x,st.y-.37)/(.36+impact*1.07);
 float bo=fb(impactUV*3.5+vec2(.28*t,-2.*t));
 float churn=fb(impactUV*11.+bo*4.+vec2(0.,-2.*t));
 float foam=detail(impactUV*36.+vec2(3.*churn,4.*bo));
 float thickness=impact*1.88-st.y+(churn-.5)*.48+(bo-.5)*.76+.38*(foam-.5);
 float cover=ramp(-.12,.19,thickness-.16)*ramp(1.84,2.19,t);
 vec3 brine=mix(vec3(.008,.182,.256),vec3(.084,.59,.65),sat(bo+.38*(foam-.5)));
 float bubbles=ramp(.31,.72,bo*.35+churn*.45+foam*.34+grit*.048-.105*thickness);
 brine=mix(brine,vec3(.93,.998,1.),bubbles);
 col=mix(col,brine,cover);a=max(a,cover);
 float end=1.-ramp(2.55,2.96,t);
 pixel=vec4(clamp(col,0.,1.),a*ramp(.0,.12,t)*end);
}
