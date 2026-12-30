// CUTRIFT / The Dayline. Deterministic, procedural 9:16 plates. No input files.
// Usage: orbit scene-index width frame-count > video.rgb
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
using std::abs;
using std::min;
using std::max;
struct Light {
  float r,g,b;
  Light operator+(Light o)const{return {r+o.r,g+o.g,b+o.b};}
  Light operator*(float k)const{return {r*k,g*k,b*k};}
  Light operator*(Light o)const{return {r*o.r,g*o.g,b*o.b};}
};
float sat(float v){return max(0.f,min(1.f,v));}
float curve(float v){return v*v*(3-2*v);}
float ramp(float a,float b,float v){return curve(sat((v-a)/(b-a)));}
float sq(float x){return x*x;}
float rad(float x,float y){return sqrtf(x*x+y*y);}
template<typename T>T mix(T a,T b,float t){return a*(1-t)+b*t;}
float dice(int x,int y){
  uint32_t h=uint32_t(x)*0x1f1f5ad5u+uint32_t(y)*0x91e10da5u;
  h=(h^(h>>16))*0x7feb352du;
  h=(h^(h>>15))*0x846ca68bu;
  return float(h^(h>>16))/4294967296.f;
}
float noise(float x,float y){
  int i=floorf(x),j=floorf(y);
  float f=curve(x-i),g=curve(y-j);
  return mix(mix(dice(i,j),dice(i+1,j),f),mix(dice(i,j+1),dice(i+1,j+1),f),g);
}
float cloud(float x,float y,int n=6){
  float v=0,w=.55f;
  for(int i=0;i<n;i++){
    v+=w*noise(x,y);
    float xx=1.65f*x+1.25f*y;
    y=-1.25f*x+1.65f*y+17;
    x=xx+32;w*=.49f;
  }
  return v;
}
struct World {
  Light night,dawn,rock,air;
  float X,Y,R,tilt,sun,horizon;
};
constexpr World sets[]={
 {{4,10,22},{249,120,57},{117,42,36},{255,178,103}, .51,.635,.368,-.34,.78,1.19},
 {{4,12,26},{112,207,222},{41,94,120},{247,236,199}, .79,.48,.50,.48,.21,1.13},
 {{4,4,11},{210,60,32},{36,18,24},{255,137,51}, .45,.74,.343,-.1,.16,1.41},
 {{11,8,27},{221,112,107},{130,74,115},{254,194,164}, .24,.86,.515,-.52,.82,1.22},
 {{7,20,34},{231,166,92},{44,68,83},{255,228,153}, .67,.71,.232,.12,.33,1.02},
 {{7,12,31},{78,112,181},{52,75,125},{245,179,158}, .50,1.72,.925,-.14,.51,1.3}
};
const Light star{255,242,213},white{255,255,255},black{1,2,5};
float stars(float x,float y,float scale){
  x*=scale;y*=scale;
  int i=floorf(x),j=floorf(y);
  if(dice(i,j)<.881)return 0;
  float k=dice(i-103,j+31);
  float r=rad(x-i-.15f-.7f*dice(j,i),y-j-.15f-.7f*dice(i+1,j-28));
  return ramp(.035f+.075f*k,0,r)*(.08f+.82f*k*k);
}
Light plate(float x,float y,int id,float time,float px){
  const auto& w=sets[id];
  float t=time-.5f;
  float X=(x-.5f)*(1-.05f*t)+.5f+t*.032f,Y=(y-.9f)*(1-.05f*t)+.9f+t*.012f;
  float u=(X-w.X)/w.R,v=(Y-w.Y)/w.R,d=rad(u,v);
  float sun=rad(X-w.sun,Y-w.horizon+.09f);
  float sky=ramp(-.21f,w.horizon+.06f,Y);
  float neb=cloud(X*1.85f+id*16,Y*2.8f),streak=cloud(X*4,14*(Y+.22f*X)+3*neb,5);
  Light c=mix(w.night,w.dawn,sky*sky*.92f);
  c=c+w.air*(.012f/(.036f+sun*sun)+.09f*sat(3*(streak-.4f))*neb);
  c=c+w.air*(.014f/(.028f+abs(d-1))*ramp(1.76f,.96f,d)*.38f);
  c=c+white*((stars(X,Y,38)+stars(X,Y,72)*.66f+stars(X,Y,132)*.4f)*ramp(1.f,.12f,sky));
  // A planet rotates behind its inclined rings. Integrate a multi-scale
  // turbulent colour field in spherical, rather than screen, coordinates.
  float a=u*cosf(w.tilt)+v*sinf(w.tilt),b=-u*sinf(w.tilt)+v*cosf(w.tilt);
  float radius=rad(a,b/.215f);
  if(d<=1.f){
    float z=sqrtf(max(0.f,1.f-d*d));
    float nx=(id==1||id==3||id==5)?-.78f:.82f;
    float light=nx*u+.42f*v-.26f*z;
    float lon=atan2f(a,z)+.09f*t;
    float lat=asinf(min(1.f,max(-1.f,b)));
    float basin=cloud(lon*1.8f+id*13,lat*4.4f);
    float field=cloud(lon*5.f,lat*7+basin*3,6);
    float belt=cloud(lon*3+field,lat*50+field*4+basin*2,5);
    float flakes=cloud(lon*63,lat*99,4);
    float tex=basin*.32f+field*.48f+.2f*belt;
    if(id==0||id==3)tex=belt*.45f+field*.28f+basin*.27f;
    Light surface=mix(w.rock,w.air,ramp(.33,.81,tex));
    float cirrus=ramp(.59,.77,tex+flakes*.081f);
    surface=mix(surface,star,cirrus*.62f);
    if(id==5){
      light=-u*.6f-v*.83f-.83f*z;
      surface=mix(Light{30,59,117},Light{96,121,113},ramp(.4,.62,basin));
      surface=mix(surface,Light{199,221,235},ramp(.47,.76,field+.13f*flakes));
    }
    float lit=ramp(-.24,.66,light);
    Light globe=surface*((.115f+.91f*lit)*(.81f+.27f*flakes));
    globe=globe+w.rock*(.21f*sky);
    if(id==2)globe=Light{5,4,11}+w.rock*(.12f*field);
    float rim=powf(d,17.f)*(.24f+.9f*lit);
    globe=globe+w.air*(rim*.5f)+star*(powf(d,130)*(.11f+.58f*lit));
    if(id==2)globe=globe+star*(powf(d,250)*1.4f);
    c=mix(c,globe,ramp(1.f,1.f-px/w.R,d));
  }
  if((id==0||id==1||id==3||id==4)&&(b>0||d>1)&&radius>=1.165f&&radius<=1.877f){
    float dust=noise(radius*57,1)*.45f+noise(radius*264,2)*.55f;
    float bands=ramp(1.17,1.32,radius)*ramp(1.865,1.68,radius)*(.59f+.47f*dust);
    bands*=1-.93f*ramp(.026f,.014f,abs(radius-1.61f));
    bands*=1-.6f*ramp(.009f,.003f,abs(radius-1.7f));
    if(radius>1.84f&&radius<1.849f)bands=.57;
    float lit=ramp(-.95,.54,a*(id==0?1:-1)+.44f*b);
    c=mix(c,mix(w.rock,w.air,.26f+.60f*lit+.44f*dust),bands*.88f);
  }
  if(id==2||id==5){
    float angle=atan2f(v,u);
    float flames=cloud(cosf(angle)*18,sinf(angle)*18+.19f*t,4);
    if(d>1)c=c+w.air*(((id==5?.014f:.028f)+.013f*flames)/(.023f+abs(d-1)));
    float glow=id==2?rad(u+.705f,v+.706f):rad(u+.13f,v+.992f);
    c=c+star*((id==5?.0048f:.014f)/(.006f+glow*glow));
  }else{
    float moonX=id==0?.17f:id==1?.16f:id==4?.62f:.80f,moonY=id==1?.49f:id==3?.38f:.24f;
    float sd=rad(X-moonX,Y-moonY);
    float r=id==4?.068f:.031f;
    c=mix(c,star*(.92f-.8f*ramp(.0,r*1.8,rad(X-moonX-r*.65f,Y-moonY-r*.3f))),ramp(r,r-px,sd));
  }
  // A backlit horizon with five independently moving ridge lines.
  if(id!=5){
    float h=w.horizon;
    float veil=ramp(h-.43f,h+.011f,Y);
    c=mix(c,w.dawn,veil*.72f);
    float flare=rad(X-w.sun,Y-h+.067f);
    c=c+star*(.0037f/(.003f+flare*flare)) + star*ramp(.023f,.021f,flare);
    for(int j=0;j<5;j++){
      float A=x+.038f*t*(1+j*.49f),k=A+id*14+j*127;
      float ridge=.23f*cloud(k*4,j*9+34,8)+.04f*noise(k*48,7)+.013f*noise(k*180,5);
      float rise=abs(x-.5f)*.62f;
      float foot=h+.137f*j+.012f;
      float top=foot-ridge-rise*(.18f+j*.149f);
      if(id==4&&j>1)break;
      if(y<top)continue;
      float H=y-top;
      float plane=cloud(k*19+H*9,y*13+2,6),stone=cloud(k*97+H*53,y*56,4);
      float edge=(plane*.65f+stone*.35f)*expf(-H*19);
      Light fog=mix(w.dawn,w.night,sat(j*.235f+.13f));
      Light mountain=mix(black,fog,.54f+H*.71f);
      mountain=mountain+w.air*(edge*(.38f-j*.055f)*(.36f+noise(k*42,4)));
      if(id==1)mountain=mountain+star*(ramp(.3,.026,H)*ramp(.4,.73,plane)*(.71f-.104f*j));
      c=mix(c,mountain,ramp(top,top+px,y));
    }
    if(id==4&&y>h+.04f){
      float H=y-h;
      float wave=cloud(x*13/(H+.3f),y*97+time*1.7f);
      float shine=ramp(.28f+.13f*H,0,abs(x-w.sun+(wave-.45f)*.12f));
      c=mix(w.night,w.dawn,.2f+wave*.4f)+w.air*(ramp(.32,.68,wave)*shine*.9f);
    }
    // A relay beacon anchored to the nearest bluff.
    if(id==0||id==1||id==3){
      float xx=x+t*.102f,dx=abs(xx-.318f),height=1.325f-y;
      float ground=1.34f+.46f*(xx-.318f)+.22f*dx-.076f*cloud(xx*18,4,7);
      if(y>=ground)c=black+w.rock*(.06f+.37f*expf(-(y-ground)*25)*noise(xx*330,y*100));
      if(y<ground&&height<=.275f){
        if(dx<.0085f+.075f*sq(1-height/.275f)||(dx<.014&&height>.183&&height<.204))c=black+w.rock*(xx>.322f?.45f:.05f);
        if(height>.214f&&dx<.0017)c=w.air;
        if(dx<.013f&&height>.006f&&height<.15f&&int(height*350)%4==0&&dice(int(xx*333),int(y*350))>.6f)c=w.dawn;
      }
      if(y<ground&&height>.275f&&height<.353f&&dx<.0016)c=black;
      float r=rad(dx,y-.972f);
      c=c+Light{255,78,29}*(.000066f/(r*r+.000021f)*(.65f+.28f*cosf(time*13)));
    }
  }
  // A moving convoy traces the same diagonal across every cut.
  for(int i=0;i<3;i++){
    float dx=x-(.24f+time*.52f+i*.050f),dy=y-(.508f-time*.278f+(i==1?.058f:i*.015f));
    float q=dx*.882f-dy*.471f, r=dx*.471f+dy*.882f;
    float plume=abs(r)/(.0012f-.016f*min(q,0.f));
    if(q<0&&q>-.285f)c=c+star*(ramp(1,0,plume)*ramp(-.285,0,q)*.47f);
    if(abs(q)<.010f&&abs(r)<(.010f-q)*.32f)c=black;
    c=c+star*(.0000032f/(sq(q+.010f)+r*r+.000003f));
  }
  float grit=(dice(int(x/px),int(y/px))-.5f)*8;
  return c*(1-.42f*sq(x-.5f)-.125f*sq(y-.87f))+white*(grit/255);
}
int main(int argc,char** argv){
  if(argc!=4)return 1;
  int mode=atoi(argv[1]),W=atoi(argv[2]),N=atoi(argv[3]),H=W*16/9;
  if(W<9||W>2160||mode<0||mode>5||N<1||N>600)return 2;
  std::vector<uint8_t> pix(W*H*3);
  for(int f=0;f<N;f++){
    std::array<std::thread,4> threads;
    for(int k=0;k<4;k++)threads[k]=std::thread([&,k]{
      for(int i=k;i<H;i+=4)for(int j=0;j<W;j++){
        auto rgb=plate((j+.5f)/W,(i+.5f)/W,mode,N==1?.37f:f/float(N-1),1.f/W);
        unsigned p=(i*W+j)*3;
        for(float v:{rgb.r,rgb.g,rgb.b})pix[p++]=uint8_t(min(255.f,max(0.f,v+.5f)));
      }
    });
    for(auto& thread:threads)thread.join();
    if(std::fwrite(pix.data(),1,pix.size(),stdout)!=pix.size())return 3;
  }
}
