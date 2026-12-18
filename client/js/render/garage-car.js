// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Identical fit in the showroom and on the road. Private fittings never
// modify a shared traffic material, geometry or seat rig.
import { underbody } from './underglow.js';
import * as T from 'three';
import { carSpec, glows } from '../../../shared/garage.js';
import { VEHICLE_KINDS } from '../../../shared/vehicle-specs.js';
import { carModelIndex, extraModels } from './car-variants.js';
import { studio } from './mvw-studio.js';
import { buildCityCar } from './city-car.js';
import { buildApex } from './apex.js';
import { createVehicleAsset } from './vehicle-assets.js';
import { omitCalipers, raceBrakes, brakeFit } from './race-brakes.js';
import { wheelFor } from './garage-wheels.js';
import { bodyKit, kitMaterial, tools } from './garage-kits.js';
import { composeVehicleWheelMatrix, makeVehicleBeamMaterial, makeVehicleLampMaterial } from './vehicle-effects.js';
import { BodyDamage } from './vehicle-damage.js';
import { roadShadows } from './vehicle-light.js';
const identity = new T.Matrix4();
const kinds = [...VEHICLE_KINDS, ...extraModels];
let regent, apex;
export function foundation(spec, build) {
  const dim = kinds[carModelIndex({ k: spec.k, id: spec.slot })];
  const asset =
    spec.model === 'taxi'
      ? (regent ??= studio(buildCityCar('taxi', true), 'regent'))
      : spec.model === 'apex' && build.wing
        ? (apex ??= studio(buildApex(true), 'aero'))
        : createVehicleAsset(dim);
  return { dim, asset };
}

// A fixed overhead fill on the booth's own materials. Preserve paint,
// vertex colours and impact marks under the night sky; don't brighten the
// street or change the scene's light count when a driver enters.
export function workLights(root, night, intensity = 1) {
  root.traverse((o) => {
    const mat = o.material;
    if (!mat || mat.transparent || (!mat.isMeshPhongMaterial && !mat.isMeshStandardMaterial)) return;
    const compile = mat.onBeforeCompile,
      key = mat.customProgramCacheKey();
    mat.onBeforeCompile = function (sh, renderer) {
      compile.call(this, sh, renderer);
      sh.uniforms.uServiceNight = night;
      sh.uniforms.uServicePower = { value: intensity };
      sh.fragmentShader =
        'uniform float uServiceNight, uServicePower;\n' +
        sh.fragmentShader.replace(
          '#include <lights_fragment_end>',
          `
        #include <lights_fragment_end>
        float facingUp = dot(normal, viewMatrix[1].xyz);
        float workshopLux = .29 + .34 * max(0., facingUp);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * workshopLux * uServiceNight * uServicePower;
      `
        );
    };
    mat.customProgramCacheKey = () => key + '-service';
  });
}
const matProps = { vertexColors: true, side: T.DoubleSide, specular: 0x46484f, shininess: 74 };
export function customCar(spec, build, night = { value: 0 }, shadows = false) {
  const { asset: a, dim } = foundation(spec, build),
    group = new T.Group(),
    body = new T.Group(),
    damage = new BodyDamage();
  const motion = a.motion || a.plugs,
    parts = [],
    wheel = new T.Matrix4(),
    own = [];
  group.name = 'Garage · ' + spec.name;
  group.add(body);
  body.matrixAutoUpdate = false;
  for (const [i, p] of a.parts.entries()) {
    const mat = p.lit ? makeVehicleLampMaterial(p.material, night) : p.material.clone();
    if (p.tint || i === 0) mat.color.set(build.paint);
    if (!i && build.finish) {
      mat.shininess = [74, 12, 158, 4, 52, 225, 102][build.finish];
      mat.specular?.setHex([0, 0x181818, 0x8a8e91, 0x080808, 0xabb3c0, 0xeefaff, 0xf9d4ee][build.finish]);
      if (build.finish >= 3) {
        // Keep the stock lamp, glass, instancing and damage shaders intact.
        const before = mat.onBeforeCompile, key = mat.customProgramCacheKey(), coat = build.finish;
        mat.customProgramCacheKey = () => key + '-coat-' + coat;
        mat.onBeforeCompile = function (shader, renderer) {
          before.call(this, shader, renderer);
          const effect = [
            'outgoingLight = outgoingLight * .83;',
            'outgoingLight += diffuseColor.rgb * (.04 + .22 * fEdge);',
            'outgoingLight += vec3(.78,.92,1.) * (.12 * fEdge) * length(outgoingLight);',
            'outgoingLight += mix(vec3(.08,.02,.05), vec3(.14,.18,.35), fEdge) * length(outgoingLight) * (.24 + fEdge);'
          ][coat - 3];
          shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
            '{ float fEdge = pow(1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.), 2.); ' + effect + ' }\n#include <opaque_fragment>');
        };
      }
    }
    const im = new T.InstancedMesh(p.geometry, mat, 1);
    motion?.bind(im);
    a.fitTrim?.(im.geometry, i, build);
    motion?.write(im, 0, null, 0, 0);
    if (im.geometry !== p.geometry) own.push(im.geometry);
    if (!mat.transparent) damage.bind(mat);
    roadShadows(im, shadows, p.lit);
    im.frustumCulled = false;
    body.add(im);
    parts.push(im);
  }
  const beams = new T.Mesh(a.beam, makeVehicleBeamMaterial(night));
  beams.renderOrder = 1;
  beams.visible = night.value > 0.01;
  body.add(beams);
  const g = bodyKit(spec, build, a);
  if (g) {
    const kit = new T.Mesh(g, kitMaterial());
    kit.name = 'Coachwork';
    roadShadows(kit, shadows);
    body.add(kit);
    own.push(g);
  }
  const light = build.glow ? underbody(glows[build.glow - 1], a, dim, tools[spec.model]) : null;
  if (light) {
    body.add(light.source);
    own.push(light.source.geometry);
  }
  const rims = build.rim ? wheelFor(spec, build, a) : null;
  if (rims) own.push(rims);
  const wheels = new T.InstancedMesh(
    rims || a.wheel.geometry,
    rims?.attributes.aCoachFinish ? kitMaterial(rims.userData.sheen) : rims ? new T.MeshPhongMaterial(matProps) : a.wheel.material.clone(),
    4
  );
  wheels.frustumCulled = false;
  roadShadows(wheels, shadows);
  group.add(wheels);
  const fit = brakeFit(a, rims, spec, build);
  const calipers = fit ? raceBrakes(a, fit, spec.model, build) : null;
  const clearBrake = calipers ? (g) => omitCalipers(g, spec.model, a) : null;
  const undoSpin = new T.Matrix4(), jaw = new T.Matrix4();
  if (calipers) {
    group.add(calipers);
    own.push(calipers.geometry);
    if (parts[1].geometry === a.parts[1].geometry) {
      parts[1].geometry = parts[1].geometry.clone();
      own.push(parts[1].geometry);
    }
    clearBrake(parts[1].geometry);
  }
  function setWheel(i, matrix, angle = 0) {
    wheels.setMatrixAt(i,matrix);
    if (!calipers) return;
    // Keep suspension travel, bank, steering and ground correction. Remove
    // axle spin only. The opposite mount already faces out, so its
    // local X axis is reversed relative to the car's roll axis.
    const localSpin = a.wheels[i].centre[0] < 0 ? -angle : angle;
    jaw.multiplyMatrices(matrix, undoSpin.makeRotationX(-localSpin));
    calipers.setMatrixAt(i,jaw);
    if (i === 3) calipers.instanceMatrix.needsUpdate = true;
  }
  a.wheels.forEach(({ centre }, i) => setWheel(i, composeVehicleWheelMatrix(identity, centre, 0, wheel)));
  const precision=a.precision?.bind(parts,build,wheels,clearBrake);
  return {
    setWheel,
    calipers,
    precision,
    underglow: light?.lamp,
    group,
    wheels,
    body,
    dim,
    asset: a,
    detail: parts[1],
    pose(matrix, open, steer, id, marks, now) {
      beams.visible = night.value > 0.01;
      body.matrix.copy(matrix);
      body.matrixWorldNeedsUpdate = true;
      damage.begin();
      if (marks) damage.write(0, marks, now);
      for (const im of parts) motion?.write(im, 0, open, -steer * 1.5, id);
    },
    dispose() {
      precision?.dispose();
      group.removeFromParent();
      group.traverse((o) => {
        o.material?.dispose();
        o.customDepthMaterial?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      own.forEach((g) => g.dispose());
    },
  };
}

// The optional build accompanies an id only when deliveries change. LOD
// and visibility transitions do not trigger a rebuild on every crossing.
export class PrivateFleet {
  constructor(parent, shadows, night) {
    Object.assign(this, { parent, shadows, night });
    this.drawn = new Map();
  }
  begin(records) {
    for (const [id, car] of this.drawn) {
      if (!records?.has(id)) {
        car.dispose();
        this.drawn.delete(id);
      } else car.group.visible = false;
    }
  }
  show(record) {
    let car = this.drawn.get(record.id);
    if (car?.key !== record.key) {
      car?.dispose();
      car = customCar(carSpec(record.model), record.build, this.night, this.shadows);
      if (record.workshop) workLights(car.group, this.night);
      car.key = record.key;
      this.drawn.set(record.id, car);
      this.parent.add(car.group);
    }
    car.group.visible = true;
    return car;
  }
}
