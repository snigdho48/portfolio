// Orthographic, distant ring system. Intersect both the globe and its
// inclined equatorial plane. Foreground ring fragments hide the sphere;
// on the far side the planet clips the rings and casts its own shadow.
export const eclipseShader = /* glsl */ `
vec3 eclipse(vec3 sky, vec2 p) {
  if(abs(p.y)>1.64 || abs(p.x)>2.56) return sky;
  float d=length(p);
  float pixel=max(.0001,fwidth(d));
  float slope=.219+.021*sin(orbit*2.+seconds*.036);
  float ct=sqrt(1.-slope*slope);
  vec2 plane=vec2(p.x,p.y/slope);
  float radius=length(plane);
  float filterWidth=max(.0001,fwidth(radius));
  if(d>1.64 && radius>2.56)return sky;
  vec3 sun=normalize(vec3(.88,.42,-1.44));
  vec3 warm=vec3(.28,.88,1.);
  vec3 cold=vec3(.075,.32,.55);
  float facing=smoothstep(-.6,.96,dot(p,normalize(sun.xy))/max(.0001,d));
  float h=abs(d-1.);
  vec3 limb=mix(cold*.12,warm,facing*facing);
  sky+=limb*(.12*exp(-h*5.2)+.26*exp(-h*28.))*(1.-smoothstep(.45,.64,h));
  if(d<1.+pixel){
    vec3 n=vec3(p,sqrt(max(0.,1.-d*d)));
    float latitude=dot(n,vec3(0.,ct,slope));
    vec2 latlon=vec2(atan(n.x,n.z+.0001)*.64+seconds*.014,latitude*5.);
    vec2 curl=texture2D(noiseMap,latlon*.048).rg-.5;
    float belts=latitude+.029*curl.x+.012*curl.y;
    float wisps=texture2D(noiseMap,vec2(.012*latlon.x,belts*.49)).g;
    float stripes=.54+.17*cos(belts*31.)+.105*sin(belts*92.)+.36*wisps;
    float day=smoothstep(-.24,.56,dot(n,sun));
    float impact = latitude / (sun.y*ct+sun.z*slope);
    float ringR=length(n-sun*impact);
    float shade=1.-.74*step(impact,0.)*smoothstep(1.23,1.32,ringR)*(1.-smoothstep(2.2,2.43,ringR));
    vec3 body=mix(vec3(.0007,.003,.008),vec3(.012,.048,.073),stripes*.53);
    body+=.035*cold*stripes*max(0.,-n.y);
    body+=warm*day*stripes*shade*.61;
    body+=limb*(.8*exp(-h*85.)+.06*exp(-h*11.));
    sky=mix(sky,body,1.-smoothstep(1.-pixel,1.+pixel,d));
  }
  if(radius>1.16 && radius<2.56 && (p.y<0. || d>=1.-pixel)){
    float density=smoothstep(1.19,1.47,radius)*(1.-smoothstep(2.35,2.5,radius));
    float gap=smoothstep(1.84,1.87,radius)*(1.-smoothstep(1.91,1.94,radius));
    float lines=.6+.14*sin(radius*29.)+.16*cos(radius*72.);
    lines+=.21*cos(radius*217.)*(1.-smoothstep(.006,.027,filterWidth));
    lines+=.32*exp(-abs(radius-2.32)*150.);
    vec3 rp=vec3(p,-plane.y*ct);
    float along=dot(rp,sun);
    float shade=along<0.?smoothstep(.94,1.07,length(rp-along*sun)):1.;
    float opacity=density*(1.-.97*gap)*lines;
    vec3 color=mix(vec3(.021,.05,.08),vec3(.41,.75,.82),smoothstep(-2.,1.9,p.x));
    sky=mix(sky,color*(.1+.68*shade),opacity*.81);
  }
  // A thin prominence extending along the sunward limb.
  vec2 beacon=p-normalize(sun.xy);
  sky+=warm*exp(-length(beacon)*10.)*.39;
  sky+=vec3(.71,1.,1.)*exp(-length(beacon)*77.)*1.68;
  return sky;
}
`;
