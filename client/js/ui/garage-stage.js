// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { lightField } from '../render/underglow.js';
import * as T from 'three';
import { Z32Cabin } from '../render/z32-cockpit.js';
import { customCar } from '../render/garage-car.js';

// The booth is demand-rendered. A stationary preview consumes no RAFs.
// Its context, textures and controls live only as long as the garage.
export function stage(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new T.Scene(),
    eye = new T.PerspectiveCamera(31, 1, 0.07, 70),
    night = { value: 0 };
  const cabin = new Z32Cabin(scene, night, queue);
  const hemi = new T.HemisphereLight(0xe5f3ff, 0xd2d6f5, 1.48);
  const light = (x, y, z, color, power) => {
    const l = new T.DirectionalLight(color, power);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  };
  scene.add(hemi);
  const sun = light(5, 6, 4, 0xfff4eb, 2.18),
    rim = light(-2, 3, -4, 0xb4e7ff, 2.26);
  light(-3, 1, 4, 0xb9ceff, 0.83);
  const booth = lightField(1);
  const floorMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...booth.uniforms, size: { value: new T.Vector2() }, uNight: night, accent: { value: new T.Color() } },
    vertexShader: `varying vec2 pt;void main(){pt=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: booth.glsl + `varying vec2 pt;uniform vec2 size;uniform vec3 accent;uniform float uNight;
  void main(){
   float d=length(pt);
   float r=abs(d-size.y*1.4);
   vec2 p=abs(pt)/size;
   float ao=1.-smoothstep(.68,1.2,pow(pow(p.x,4.)+pow(p.y,4.),.25));
   float pool=1.-smoothstep(0.,7.,d);
   vec2 squares=abs(fract(pt*.84)-.5)/max(fwidth(pt*.84),vec2(.001));
   float line=1.-min(1.,min(squares.x,squares.y));
   vec3 c=mix(vec3(.018,.024,.038),vec3(.133,.17,.218),pool)*(1.-.79*uNight);
   c+=.009*line+accent*(.045*exp(-r*3.)+.42*(1.-smoothstep(.009,.018+fwidth(d),r)));
   c*=1.-.966*ao;
   c+=underLight(vec3(pt.x,0.,-pt.y),vec3(.104)+.014*line,uNight);
   gl_FragColor=vec4(c,1.-smoothstep(5.,13.,d));
   #include <colorspace_fragment>
  }`,
  });
  const floor = new T.Mesh(new T.PlaneGeometry(32, 32), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -8;
  scene.add(floor);
  let car,
    view = 0.96,
    tilt = 0.225,
    focusWheel = false,
    zoom = 1,
    auto = false,
    raf,
    last,
    dead = false;
  const pointers = new Map();
  function draw(now) {
    raf = 0;
    if (dead || !car) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const { L, H, W } = car.dim;
    if (auto) view += Math.min(0.08, (now - (last || now)) / 1000) * 0.42;
    last = now;
    eye.aspect = w / h;
    renderer.setSize(w, h, false);
    const [wx, wy, wz] = car.asset.wheels[0].centre;
    const d = zoom * (focusWheel
      ? car.asset.wheel.radius * 6.4 * Math.max(1, 1 / eye.aspect)
      : Math.max(1.31 * L, (Math.hypot(W, L) * 2.21) / eye.aspect, H * 3.93));
    const x = focusWheel ? Math.abs(wx) : 0, y = focusWheel ? wy : H * 0.36, z = focusWheel ? wz : 0;
    eye.position.set(x + Math.sin(view) * Math.cos(tilt) * d, y + Math.sin(tilt) * d, z + Math.cos(view) * Math.cos(tilt) * d);
    eye.lookAt(x, y, z);
    eye.updateProjectionMatrix();
    // The stats strip and cameras sit on top of the canvas.
    if (focusWheel) eye.projectionMatrix.elements[9] -= 0.115;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    cabin.preview(car.asset.cockpit?.kind === 'z32' || car.asset.cockpit?.gt ? car : null);
    renderer.render(scene, eye);
    if (auto) queue();
  }
  function queue() {
    if (!raf && !dead) raf = requestAnimationFrame(draw);
  }
  const resize = new ResizeObserver(queue);
  resize.observe(canvas);
  const pointer = (e) => [e.clientX, e.clientY];
  const distance = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  const scale = (f) => {
    zoom = Math.max(0.4, Math.min(1.85, zoom * f));
    queue();
  };
  canvas.onpointerdown = (e) => {
    auto = false;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, pointer(e));
  };
  canvas.onpointermove = (e) => {
    const v = pointers.get(e.pointerId);
    if (!v) return;
    if (pointers.size === 2) {
      const a = distance();
      pointers.set(e.pointerId, pointer(e));
      scale(a / Math.max(1, distance()));
    } else {
      view -= (e.clientX - v[0]) * 0.009;
      if (focusWheel) view = Math.max(0.57, Math.min(2.6, view));
      tilt = Math.max(0.04, Math.min(focusWheel ? 0.52 : 1.31, tilt + (e.clientY - v[1]) * 0.007));
      pointers.set(e.pointerId, pointer(e));
      queue();
    }
  };
  canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = (e) => pointers.delete(e.pointerId);
  canvas.onwheel = (e) => {
    e.preventDefault();
    scale(Math.exp(e.deltaY * 0.001));
  };
  return {
    show(s, b, accent) {
      const fresh = customCar(s, b, night);
      car?.dispose();
      car = fresh;
      scene.add(car.group);
      booth.clear();
      booth.offer(car.underglow, car.body.matrix);
      car.precision?.update(0, queue);
      floorMat.uniforms.size.value.set(car.dim.W * 0.54, car.dim.L * 0.53);
      floorMat.uniforms.accent.value.set(accent);
      queue();
      // Some cars load their cabin atlas asynchronously.
      const map = car.asset.parts[1].material.map;
      if (map && !map.image) setTimeout(queue, 450);
    },
    camera(a) {
      auto = false;
      if (a === 'spin') {
        focusWheel = false;
        zoom = 1;
        auto = true;
      }
      else if (a === 'dark') {
        night.value = 1 - night.value;
        hemi.intensity = night.value ? 0.61 : 1.48;
        sun.intensity = night.value ? 0.6 : 2.18;
        rim.intensity = night.value ? 1.17 : 2.26;
        car?.body.children.forEach((o) => {
          if (o.material?.uniforms?.uVehicleNight) o.visible = !!night.value;
        });
      } else {
        view = { side: Math.PI / 2, rear: 2.47, front: 0.86, wheel: 1.39 }[a];
        focusWheel = a === 'wheel';
        tilt = focusWheel ? 0.108 : a === 'side' ? 0.094 : 0.194;
        zoom = 1;
      }
      queue();
    },
    dispose() {
      dead = true;
      cabin.dispose();
      resize.disconnect();
      cancelAnimationFrame(raf);
      car?.dispose();
      floor.geometry.dispose();
      floorMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
