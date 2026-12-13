// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A single original atlas for all close 300ZX instances. Fine lens embossing,
// upholstery and printed markings are too small to justify individual polygons.
// No downloads, per-car copies or runtime repainting.
import * as T from 'three';
import { CoachFinish } from './car-mesh.js';
const size = 1024;
// Pixel rectangles: x, y, width, height in the common atlas.
const tiles = {
  reflector: [8, 8, 252, 154],
  prism: [268, 8, 250, 154],
  fog: [528, 8, 192, 114],
  indicator: [728, 8, 232, 114],
  marker: [736, 132, 222, 64],
  tail: [8, 204, 460, 68],
  turn: [8, 280, 460, 65],
  reverse: [476, 204, 128, 58],
  panel: [616, 204, 398, 144],
  plate: [476, 272, 128, 71],
  hub: [8, 353, 224, 224],
  rotor: [242, 353, 176, 176],
  rubber: [430, 360, 216, 216],
  badge: [656, 358, 104, 90],
  speaker: [768, 356, 160, 160],
  emblem: [656, 456, 89, 87],
  velour: [8, 586, 238, 300],
  fabric: [254, 586, 194, 300],
  leather: [456, 586, 193, 246],
  radio: [658, 586, 352, 133],
  left: [659, 728, 124, 207],
  right: [792, 728, 124, 207],
  stick: [929, 731, 80, 80],
  shifter: [929, 824, 75, 78],
  steering: [454, 845, 192, 115],
  pad: [12, 898, 360, 88],
  glass: [754, 526, 258, 49],
};
function createSheet() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  let seed = 13;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const rect = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const text = (v, x, y, h, c, font = 'Arial') => {
    g.font = 'bold ' + h + 'px ' + font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = c;
    g.fillText(v, x, y);
  };
  const circle = (x, y, r, c) => {
    g.beginPath();
    g.arc(x, y, r, 0, 6.284);
    g.fillStyle = c;
    g.fill();
  };
  const grad = (v, ...c) => {
    c.forEach((col, i) => v.addColorStop(i / (c.length - 1), col));
    return v;
  };
  const ball = (x, y, r, ...c) => grad(g.createRadialGradient(x, y, 0, x, y, r), ...c);
  const band = (h, ...c) => grad(g.createLinearGradient(0, 0, 0, h), ...c);
  const tile = (name, fn) => {
    const [x, y, w, h] = tiles[name];
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    fn(w, h);
    g.restore();
    // Extrude the edge texels so a minified lens doesn't sample a white seam.
    for (const d of [-1, 1]) {
      const u = d === 1 ? x + w - 1 : x,
        v = d === 1 ? y + h - 1 : y;
      g.drawImage(canvas, u, y, 1, h, u + (d > 0 ? 1 : -3), y, 3, h);
      g.drawImage(canvas, x - 3, v, w + 6, 1, x - 3, v + (d > 0 ? 1 : -3), w + 6, 3);
    }
  };
  const ribs = (w, h, n, c = 'rgba(20,29,35,.36)') => {
    for (let i = 0; i < w; i += n) {
      rect(i, 0, 1.2, h, c);
      rect(i + 1.7, 0, 1.35, h, 'rgba(255,255,255,.43)');
    }
  };
  for (const name of ['reflector', 'fog', 'prism', 'indicator', 'marker', 'reverse']) {
    tile(name, (w, h) => {
      rect(0, 0, w, h, band(h, '#242934', '#879199', '#f4ead7', '#5c6265', '#c3ceca', '#f2ecdc', '#70716a'));
      if (name === 'prism') rect(0, 0, w, h, ball(w * 0.5, h * 0.5, w * 0.47, '#fafafa', '#abb6bf', '#697785', '#43494d'));
      if (name === 'indicator' || name === 'marker')
        rect(w * 0.626, 0, w * 0.38, h, band(h, '#8d390a', '#ff9923', '#e96704', '#ffa539', '#ad3e03'));
      if (name === 'marker') {
        rect(0, 0, w, h, band(h, '#47151b', '#fa292b', '#a31522', '#47151b'));
        return;
      }
      if (name === 'reflector' || name === 'fog') {
        for (let i = 0; i < 18; i++) {
          g.save();
          g.translate(w / 2, h / 2);
          g.rotate((i * Math.PI) / 9);
          rect(0, 0, w * 0.61, 3, 'rgba(252,245,223,.43)');
          g.restore();
        }
        circle(w / 2, h * 0.48, h * 0.14, band(h, '#64635b', '#fff', '#625d57'));
      }
      ribs(w, h, name === 'fog' ? 9 : 5);
      for (let j = 1; j < h; j += 4) rect(0, j, w, 1, 'rgba(255,255,255,.21)');
      rect(0, h * 0.074, w, 2, '#e3e7e7');
    });
  }
  for (const name of ['tail', 'turn'])
    tile(name, (w, h) => {
      const top = name === 'tail';
      const red = top
        ? ['#54141d', '#ec3341', '#de1329', '#991a21', '#520915']
        : ['#9b3709', '#ff8315', '#ffa52b', '#ed7506', '#75200c'];
      rect(0, 0, w, h, band(h, ...red));
      for (const c of [0.19, 0.81])
        rect(0, 0, w, h, ball(c * w, h * 0.48, w * 0.211, 'rgba(255,219,183,.51)', 'rgba(228,112,98,.14)', 'rgba(42,0,0,0)'));
      rect(0.37 * w, 0, 0.25 * w, h, band(h, ...red));
      for (let i = 0; i < w; i += 4)
        for (let y = 0; y < h; y += 4) {
          rect(i, y, 3, 1, 'rgba(46,6,5,.42)');
          rect(i, y + 1, 1, 3, 'rgba(60,0,0,.37)');
          rect(i + 1, y + 1, 2, 1, 'rgba(255,236,199,.42)');
        }
      rect(0, 2, w, 2, '#ffffff77');
      for (const i of [0.37, 0.62]) rect(w * i, 0, 2, h, '#510d1855');
    });
  tile('panel', (w, h) => {
    rect(0, 0, w, h, band(h, '#42444b', '#191920', '#29282e', '#0d0d12', '#17191d'));
    g.save();
    g.translate(w * 0.5, h * 0.39);
    g.scale(1, 0.73);
    text('300ZX', 0, 0, 66, '#abaea6', 'Arial');
    g.restore();
    rect(1, 1, w - 2, 2, '#61646b');
    circle(w * 0.5, h * 0.797, 12, '#494c4f');
    circle(w * 0.5, h * 0.797, 9, '#18191e');
    rect(w * 0.5 - 5, h * 0.797 - 1, 10, 2, '#777775');
  });
  tile('plate', (w, h) => {
    rect(0, 0, w, h, '#e6e3d4');
    text('1992', 64, 12, 12, '#9a3231');
    text('300ZX', 64, 42, 35, '#172134');
    for (const x of [16, 112]) for (const y of [8, 63]) circle(x, y, 2, '#555');
  });
  tile('hub', (w, h) => {
    rect(0, 0, w, h, ball(112, 112, 120, '#eeeae1', '#cbc9c2', '#dedbd2', '#b8babd'));
    for (let i = 0; i < 5; i++) {
      const a = (i + 0.5) * Math.PI * 0.4,
        x = 112 + 68 * Math.cos(a),
        y = 112 + 68 * Math.sin(a);
      circle(x, y, 25, ball(x, y - 8, 34, '#191b1c', '#14191b', '#959798', '#fdfdfa'));
      circle(x, y, 12, '#393939');
      circle(x, y, 9, grad(g.createLinearGradient(x, y - 9, x, y + 9), '#b2b2b0', '#e9e9e6', '#666'));
    }
    circle(112, 112, 38, '#747678');
    circle(112, 112, 36, band(154, '#858582', '#fffdfa', '#b2b2b1'));
    text('Z', 112, 113, 39, '#767777');
  });
  tile('rotor', (w, h) => {
    rect(0, 0, w, h, ball(88, 88, 92, '#111215', '#19191b', '#333334', '#666262', '#242325', '#151617'));
    for (let i = 45; i <= 81; i += 4) {
      g.beginPath();
      g.arc(88, 88, i, 0, 6.29);
      g.strokeStyle = '#272a2e77';
      g.stroke();
    }
  });
  tile('rubber', (w, h) => {
    rect(0, 0, w, h, '#fff');
    for (const j of [-1, 1]) {
      g.save();
      g.translate(108, 108);
      if (j === 1) g.rotate(Math.PI);
      [...(j === 1 ? '225/50 R16' : 'RADIAL')].forEach((ch, i) => {
        g.save();
        g.rotate((i - 4) * 0.104);
        text(ch, 0, -87, 9, '#999');
        g.restore();
      });
      g.restore();
    }
  });
  for (const k of ['badge', 'emblem'])
    tile(k, (w, h) => {
      const b = k === 'badge';
      rect(0, 0, w, h, b ? '#191d20' : '#393839');
      circle(w / 2, h / 2, h * 0.452, b ? '#edeee8' : '#777471');
      circle(w / 2, h / 2, h * 0.371, b ? '#151819' : '#292828');
      if (b) rect(0, h * 0.324, w, h * 0.35, band(h, '#7e7f7c', '#f8f7e9', '#757c79'));
      text(b ? 'NISSAN' : 'Z', w / 2, h / 2, b ? 24 : 47, b ? '#202322' : '#a8a6a1');
    });
  tile('speaker', (w, h) => {
    rect(0, 0, w, h, ball(80, 80, 80, '#303036', '#212328', '#37383b', '#121318', '#414245'));
    for (let i = 0; i < w; i += 5) for (let j = 0; j < h; j += 5) circle(i + (j % 2) * 2, j, 1.8, '#0d0e10');
  });
  for (const k of ['velour', 'fabric', 'leather', 'pad'])
    tile(k, (w, h) => {
      rect(0, 0, w, h, band(h, '#a9a8a7', '#efeded', '#d8d7d4', '#b8b7b6'));
      if (k === 'velour') {
        for (let i = 0; i < w; i += 4) rect(i, 0, 1.8, h, '#646467');
        for (let j = 0; j < h; j += 5) rect(0, j, w, 1, '#ffffff55');
      }
      for (let j = 0; j < 2500; j++) rect(rand() * w, rand() * h, 0.8, 0.8, rand() > 0.42 ? '#ffffff14' : '#0000000e');
      for (const i of [4, w - 5]) {
        rect(i, 0, 2, h, '#16171b66');
        for (let j = 0; j < h; j += 6) rect(i + 2, j, 1, 4, '#fbfafa');
      }
    });
  tile('radio', (w, h) => {
    rect(0, 0, w, h, '#16171a');
    text('BOSE', 48, 17, 21, '#dedbcf');
    rect(89, 7, 226, 22, '#09090a');
    rect(89, 29, 226, 2, '#989898');
    for (let i = 0; i < 8; i++) {
      rect(41 + i * 35, 87, 32, 20, band(130, '#151419', '#585756', '#151416'));
      text(['AM', 'FM', '1', '2', '3', '4', '5', '6'][i], 57 + i * 35, 97, 11, '#f1f2e9');
    }
    text('SEEK      SCAN             TUNE       TREB        BASS', 177, 119, 11, '#babfc0');
    for (const x of [23, 328]) circle(x, 61, 21, ball(x, 57, 23, '#505255', '#212123', '#111'));
  });
  for (const k of ['left', 'right'])
    tile(k, (w, h) => {
      rect(0, 0, w, h, '#222328');
      const labels = k === 'left' ? ['REAR', 'CRUISE', 'ON   OFF', 'FOG', 'LIGHTS'] : ['AUTO', 'ECON', 'DEF', 'OFF', 'TEMP'];
      for (let i = 0; i < 5; i++) {
        const y = 4 + i * 39;
        rect(6, y, w - 12, 35, grad(g.createLinearGradient(0, y, 0, y + 35), '#66666a', '#2d2d32', '#18191c'));
        text(labels[i], w * 0.5, y + 17, 15, '#e0e0da');
        if (i !== 2) rect(12, y + 12, 5, 9, i === 3 ? '#dfa452' : '#8c8889');
      }
    });
  tile('steering', (w, h) => {
    rect(0, 0, w, h, '#2b2a2c');
    text('SRS  AIRBAG', w / 2, h / 2, 18, '#92918b');
  });
  tile('stick', (w, h) => {
    rect(0, 0, w, h, '#39393b');
    text('OFF', 40, 23, 15, '#ddd');
    text('•••', 40, 53, 14, '#ccc');
  });
  tile('shifter', (w, h) => {
    rect(0, 0, w, h, '#232326');
    text('1  3  5', 37, 21, 16, '#aaa');
    text('2  4  R', 37, 58, 16, '#aaa');
    rect(12, 39, 51, 2, '#ccc');
    for (const xx of [12, 37, 62]) rect(xx, 31, 2, 16, '#ccc');
  });
  tile('glass', (w, h) => {
    rect(0, 0, w, h, band(h, '#979da3', '#edecec', '#b2bccc', '#cbd4db', '#919399'));
    for (let i = 0; i < w; i += 4) {
      rect(i, 1, 1, i > 144 ? 11 : 29, '#5c626b');
      rect(i + 1, 1, 1, i > 144 ? 11 : 30, '#ffffff');
      rect(i, 37, 1, 10, '#eff1ed');
    }
    for (let i = 0; i < 3; i++) rect(1, 5 + 13 * i, w - 4, 0.75, '#ebeceeaa');
  });
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.name = 'Z32 • lens prisms, switches & upholstery';
  map.anisotropy = 4;
  return map;
}

// Clear lamp glass and smoke-tinted windows share one geometry and draw.
// The headlamp covers need to transmit the light from the reflectors behind them.
class OpticGlass extends CoachFinish {
  customProgramCacheKey() {
    return 'z32-optics-1';
  }
  onBeforeCompile(shader) {
    super.onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    if(vColor.r>.25) {
      diffuseColor.a=gl_FrontFacing ? .138+.208*edge2 : .026;
      if(vColor.r>.92){
        outgoingLight=sky*(.021+.067*above+.086*line)+diffuseColor.rgb*sky*.35;
        diffuseColor.a=.31+.25*edge2;
      }
      outgoingLight+=sky*(.114*line+.056*above);
    }
    #include <opaque_fragment>`
    );
  }
}

export function z32Atlas(m) {
  const sets = { details: [], wheel: [], glass: [] };
  // Texture coordinates are recorded against the same vertex order as patch().
  m.skin = (key, rows, cols, fn, color = 0xffffff, uv = null, flip = false) => {
    const [x, y, w, h] = tiles[key],
      list = sets[m.pen.bucket];
    let i = 2 * m.stream().j.length;
    m.patch(rows, cols, fn, color, flip);
    for (let r = 0; r < rows.length; r++)
      for (let c = 0; c < cols.length; c++) {
        const [u, v] = uv ? uv(rows[r], cols[c]) : [c / (cols.length - 1), r / (rows.length - 1)];
        list[i++] = (x + 0.5 + u * (w - 1)) / size;
        list[i++] = 1 - (y + 0.5 + v * (h - 1)) / size;
      }
  };
  return {
    finish(a) {
      const map = typeof document !== 'undefined' ? createSheet() : null;
      for (const [key, p] of [
        ['details', a.parts[1]],
        ['wheel', a.wheel],
        ['glass', a.parts[2]],
      ]) {
        const uv = new Uint16Array(p.geometry.attributes.position.count * 2);
        sets[key].forEach((v, i) => (uv[i] = Math.round(65535 * v)));
        p.geometry.setAttribute('uv', new T.BufferAttribute(uv, 2, true));
        p.material.map = map;
      }
      // The far shader may clone the lamp material. Sample the blank corner,
      // never a UV left bound by a near vehicle.
      if (map) a.far.setAttribute('uv', new T.BufferAttribute(new Uint8Array(a.far.attributes.position.count * 2), 2, true));
      // Specular cast faces on the close wheel only. Distant traffic uses its existing solid mesh.
      const rim = a.wheel.material;
      a.wheel.material = new T.MeshPhongMaterial({ map, vertexColors: true, specular: 0x69696b, shininess: 38 });
      rim.dispose();
      // The common lamp tagger reads a solid vertex colour. The textured
      // stop cells get their daytime colour from the atlas, not two red tints.
      const { position, color, aVehicleLamp } = a.parts[1].geometry.attributes;
      for (let i = 0; i < color.count; i++) if (aVehicleLamp.getX(i) === 2 && position.getY(i) < 0.8) color.setXYZ(i, 1, 1, 1);
      if (map) a.parts[1].material.addEventListener('dispose', () => map.dispose());
      const glass = a.parts[2];
      const windows = glass.material;
      glass.material = new OpticGlass().copy(windows);
      windows.dispose();
    },
  };
}
