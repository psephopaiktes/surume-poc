// The static shadow pass and the visible scene use the same sun projection.
const sunlight = `
vec3 lightSpace(vec3 p) {
  return vec3((p.xz+p.y*vec2(.60,.43))/23., .5-p.y*.065);
}`

export const shadowVertex = `
${sunlight}
void main(){
  gl_Position=vec4(lightSpace(position),1.);
}`

export const vertexShader = `
${sunlight}
out vec3 vColor, vNormal, world, lightPos;
out vec2 tex;
uniform float atlasSize;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vNormal=transpose(mat3(viewMatrix))*transformedNormal;
  vColor=color;
  tex=uv/atlasSize;
  vec4 local=vec4(position,1.);
  #ifdef USE_INSTANCING
    local=instanceMatrix*local;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vColor*=instanceColor;
  #endif
  world=(modelMatrix*local).xyz;
  lightPos=lightSpace(world);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`

export const fragmentShader = `
in vec3 vColor, vNormal, world, lightPos;
in vec2 tex;
uniform sampler2D paint;
uniform sampler2DShadow shade;
uniform vec3 feet;
out vec4 pixel;
void main(){
  vec3 n=normalize(vNormal);
  vec3 sun=normalize(vec3(-.60,1.,-.43));
  float illumination=max(0.,dot(n,sun));
  vec3 st=lightPos*.5+.5;
  float lit=1.;
  if(max(abs(lightPos.x),abs(lightPos.y))<.999){
    float bias=.00055+.001*(1.-illumination);
    lit=texture(shade,st-vec3(0.,0.,bias));
  }
  vec3 base=vColor;
  if(tex.x>=0.)base*=texture(paint,tex).rgb;
  float glow=clamp((base.g-base.r)*1.8,0.,1.);
  vec3 V=normalize(cameraPosition-world);
  vec3 light=vec3(.68,.74,.86)+.08*n.y+lit*illumination*vec3(.43,.39,.30);
  vec3 c=base*light;
  c+=pow(1.-max(dot(n,V),0.),3.)*vec3(.04,.08,.11);
  float spec=max(dot(n,normalize(sun+V)),0.);
  c+=lit*pow(spec,36.)*(.05+glow*.27);
  if(tex.x>=0. && n.y>.75) {
    vec2 diff=world.xz-feet.xz;
    c*=1.-.38*exp(-dot(diff,diff)*3.6)*clamp(1.-abs(feet.y-world.y),0.,1.);
  }
  float fog=smoothstep(15.,85.,distance(cameraPosition,world));
  c=mix(c,vec3(.76,.92,1.),fog*.88);
  pixel=vec4(c,1.);
}`
