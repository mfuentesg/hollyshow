import type { AnimatedStyle } from "@hollyshow/protocol";

/** Declarations shared by every style: resolution, seconds, the three colours, noise. */
const HEAD = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
 uniform vec2 r; uniform float t; uniform vec3 a, b, c;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}`;

/** Fragment shaders for the animated backgrounds, without libraries. */
export const SHADERS: Record<AnimatedStyle, string> = {
  aurora: `void main(){vec2 p=gl_FragCoord.xy/r.y;float s=t*.05;
    vec2 q=vec2(n(p*1.3+s),n(p*1.3-s+7.));
    float x=n(p*1.6+q*1.8+vec2(s,0)), y=n(p*2.1+q*1.4-vec2(0,s)+3.);
    vec3 col=mix(a,b,smoothstep(.25,.75,x));col=mix(col,c,smoothstep(.45,.85,y));
    gl_FragColor=vec4(col+(h(gl_FragCoord.xy)-.5)/128.,1);}`,
  lights: `void main(){vec2 p=gl_FragCoord.xy/r.y;float w=r.x/r.y;
    vec3 col=a*(.55+.45*gl_FragCoord.y/r.y);
    for(int i=0;i<22;i++){float k=float(i);
      float rad=.03+.11*h(vec2(k,2)), y=fract(h(vec2(k,1))+t*(.008+.014*h(vec2(k,3))))*1.4-.2;
      vec2 o=vec2(h(vec2(k,0))*w+.05*sin(t*.15+k),y);
      float d=smoothstep(rad,rad*.45,length(p-o));
      col+=mix(b,c,h(vec2(k,4)))*d*(.10+.14*h(vec2(k,5)));}
    gl_FragColor=vec4(col,1);}`,
  silk: `void main(){vec2 p=gl_FragCoord.xy/r.y;float s=t*.08;
    for(int i=1;i<4;i++){float k=float(i);p+=vec2(sin(p.y*k*1.3+s),cos(p.x*k*1.1-s))*(.35/k);}
    float x=.5+.5*sin(p.x*2.+p.y*1.5), y=.5+.5*sin(p.y*2.6-s);
    vec3 col=mix(a,b,smoothstep(.2,.9,x));col=mix(col,c,smoothstep(.6,1.,y)*.7);
    gl_FragColor=vec4(col+(h(gl_FragCoord.xy)-.5)/128.,1);}`,
  mist: `float f(vec2 p){return n(p)*.55+n(p*2.1)*.3+n(p*4.3)*.15;}
    void main(){vec2 p=gl_FragCoord.xy/r.y;float s=t*.04;
    float x=f(p*1.8+vec2(s,0)), y=f(p*2.6-vec2(s*1.4,-s*.3)+x);
    vec3 col=mix(a*.7,b,smoothstep(.3,.8,y));col+=c*smoothstep(.55,.9,x*y*1.7)*.35;
    col*=1.-.25*gl_FragCoord.y/r.y;
    gl_FragColor=vec4(col+(h(gl_FragCoord.xy)-.5)/128.,1);}`,
  stars: `void main(){vec2 p=gl_FragCoord.xy/r.y;
    vec3 col=mix(mix(a,b,.55),a*.6,gl_FragCoord.y/r.y);
    for(int l=0;l<3;l++){float k=float(l), size=14.+k*11.;
      vec2 q=p*size+vec2(t*(.05+.04*k),t*.02), cell=floor(q), f=fract(q)-.5;
      float seed=h(cell+k*17.);
      vec2 o=(vec2(h(cell+1.),h(cell+2.))-.5)*.7;
      float glow=smoothstep(.17-.03*k,0.,length(f-o))*step(.76,seed);
      col+=mix(vec3(1),c,.4)*glow*(.65+.35*sin(t*(.6+seed)+seed*40.))*(1.-.2*k);}
    gl_FragColor=vec4(col,1);}`,
  nebula: `float f(vec2 p){return n(p)*.55+n(p*2.2)*.28+n(p*4.6)*.17;}
    void main(){vec2 p=gl_FragCoord.xy/r.y;float s=t*.025;
    float x=f(p*1.5+vec2(s,s*.5)), y=f(p*2.3+x*1.5-vec2(s,0));
    vec3 col=a*.45+b*smoothstep(.35,.8,y)*.8+c*smoothstep(.55,.85,x)*.55;
    vec2 q=p*38., cell=floor(q);
    float d=length(fract(q)-.5-(vec2(h(cell+1.),h(cell+2.))-.5)*.6);
    col+=vec3(.8)*smoothstep(.12,0.,d)*step(.94,h(cell))*(.6+.4*sin(t+h(cell)*90.));
    gl_FragColor=vec4(col,1);}`,
  water: `void main(){vec2 p=gl_FragCoord.xy/r.y*4.;float s=t*.22;vec2 q=p;
    for(int i=1;i<4;i++){float k=float(i);q+=vec2(sin(q.y*1.4+s+k),cos(q.x*1.2-s*.8+k*2.))*.55/k;}
    float v=pow(1.-abs(sin(q.x+q.y*.6)),6.);
    vec3 col=mix(a,b,.25+.45*gl_FragCoord.y/r.y)+mix(b,c,.5)*v*.45;
    gl_FragColor=vec4(col+(h(gl_FragCoord.xy)-.5)/128.,1);}`,
  crystals: `float hex(vec2 p){p=abs(p);return max(p.x*.866+p.y*.5,p.y);}
    void main(){vec2 p=gl_FragCoord.xy/r.y;float w=r.x/r.y;
    vec3 col=a*(.6+.4*gl_FragCoord.y/r.y);
    for(int i=0;i<16;i++){float k=float(i);
      float rad=.06+.17*h(vec2(k,2)), y=fract(h(vec2(k,1))+t*(.006+.01*h(vec2(k,3))))*1.5-.25;
      vec2 o=vec2(h(vec2(k,0))*w,y), d=p-o;float g=t*.04+k;
      d=mat2(cos(g),-sin(g),sin(g),cos(g))*d;float e=hex(d);
      col+=mix(b,c,h(vec2(k,4)))*(smoothstep(rad,rad*.94,e)*.17+smoothstep(.006,0.,abs(e-rad))*.38);}
    gl_FragColor=vec4(col,1);}`,
};

const VERTEX = "attribute vec2 v; void main(){gl_Position=vec4(v,0,1);}";

export interface AnimatedFrame {
  style: AnimatedStyle;
  colors: [string, string, string];
  width: number;
  height: number;
  seconds: number;
}

interface Painter {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  programs: Map<AnimatedStyle, WebGLProgram>;
}

/**
 * One WebGL context for every animated background: browsers allow only a few, and there is a
 * thumbnail per slide. Each frame is drawn here and copied to the canvas that shows it.
 */
let painter: Painter | null | undefined;

function createPainter(): Painter | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl");
  if (!gl) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  canvas.addEventListener("webglcontextlost", () => (painter = undefined));
  return { canvas, gl, programs: new Map() };
}

function program({ gl, programs }: Painter, style: AnimatedStyle): WebGLProgram | null {
  const known = programs.get(style);
  if (known) return known;
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, HEAD + SHADERS[style]],
  ] as const) {
    const s = gl.createShader(type);
    if (!p || !s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p!, 0, "v");
  gl.linkProgram(p!);
  if (!gl.getProgramParameter(p!, gl.LINK_STATUS)) return null;
  programs.set(style, p!);
  return p;
}

const rgb = (hex: string): number[] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Draws one frame into `ctx`; false when this computer cannot (the caller keeps its fallback). */
export function paintFrame(ctx: CanvasRenderingContext2D, frame: AnimatedFrame): boolean {
  // A graphics failure leaves the plain colours behind the words; it never takes the screen down.
  try {
    return paint(ctx, frame);
  } catch {
    painter = null;
    return false;
  }
}

function paint(ctx: CanvasRenderingContext2D, frame: AnimatedFrame): boolean {
  if (painter === undefined) painter = createPainter();
  if (!painter) return false;
  const p = program(painter, frame.style);
  if (!p) return false;
  const { canvas, gl } = painter;
  const { width, height } = frame;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, width, height);
  gl.useProgram(p);
  gl.uniform2f(gl.getUniformLocation(p, "r"), width, height);
  gl.uniform1f(gl.getUniformLocation(p, "t"), frame.seconds);
  (["a", "b", "c"] as const).forEach((name, i) =>
    gl.uniform3fv(gl.getUniformLocation(p, name), rgb(frame.colors[i]!)),
  );
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.drawImage(canvas, 0, 0, width, height);
  return true;
}
