import test from 'node:test';
import assert from 'node:assert/strict';
import { getLuxuryCarById, LUXURY_CARS } from './carCatalog';
import { CockpitHeadSpring, createHeadPhysicsOutput } from './cockpitPhysics';
import { getCockpitProfile } from './cockpitProfiles';

test('all 100 luxury cars map to valid, ergonomic cockpit profiles covering all 10 archetypes', () => {
  assert.equal(LUXURY_CARS.length, 100);
  const archetypes = new Set<string>();
  for (const car of LUXURY_CARS) {
    const profile = getCockpitProfile(car);
    archetypes.add(profile.archetype);
    assert.ok(profile.eyeHeight >= 0.9 && profile.eyeHeight <= 1.5, `${car.id} eyeHeight out of range`);
    assert.ok(profile.baseFov >= 65 && profile.baseFov <= 82, `${car.id} baseFov out of range`);
    assert.ok(profile.suspension.omegaN > 5 && profile.suspension.dampingRatio > 0.5);
  }
  assert.equal(archetypes.size, 10, 'Expected all 10 distinct cockpit archetypes to be used across the 100 cars');
});

test('car-specific cockpit authenticity matches real vehicle types', () => {
  const f1 = getCockpitProfile(LUXURY_CARS.find((c) => c.modelKey === 'formula-racer')!);
  assert.equal(f1.archetype, 'formula-open');
  assert.equal(f1.driverX, 0);
  assert.equal(f1.openTop, true);
  assert.equal(f1.hasHalo, true);
  assert.equal(f1.hasExposedFrontWheels, true);
  assert.equal(f1.wheelStyle, 'f1-yoke');

  const phantom = getCockpitProfile(LUXURY_CARS.find((c) => c.name.includes('Phantom'))!);
  assert.equal(phantom.archetype, 'executive');
  assert.equal(phantom.trimMaterial, 'walnut');
  assert.equal(phantom.hasHoodOrnament, true);
  assert.equal(phantom.clusterTheme, 'luxury-chronometer');

  const urus = getCockpitProfile(LUXURY_CARS.find((c) => c.name.includes('Urus'))!);
  assert.equal(urus.archetype, 'super-suv');
  assert.ok(urus.eyeHeight >= 1.3);
  assert.equal(urus.wheelStyle, 'suv-chunky');

  const gt3 = getCockpitProfile(LUXURY_CARS.find((c) => c.name.includes('GT3 RS'))!);
  assert.equal(gt3.archetype, 'track-gt');
  assert.equal(gt3.hasRollCage, true);
  assert.equal(gt3.hasWindowNet, true);
  assert.equal(gt3.clusterTheme, 'motec-race');

  const nevera = getCockpitProfile(LUXURY_CARS.find((c) => c.name.includes('Nevera'))!);
  assert.equal(nevera.isElectric, true);
  assert.equal(nevera.clusterTheme, 'ev-futuristic');
  assert.ok(nevera.suspension.engineVibration < 0.001);

  const gtr = getCockpitProfile(LUXURY_CARS.find((c) => c.name.includes('GT-R NISMO'))!);
  assert.equal(gtr.archetype, 'widebody');
  assert.equal(gtr.hasPillarGauges, true);
  assert.equal(gtr.wheelStyle, 'deep-dish-drift');

  const monza = getCockpitProfile(LUXURY_CARS.find((c) => c.name.includes('Monza SP2'))!);
  assert.equal(monza.archetype, 'roadster');
  assert.equal(monza.openTop, true);
});

test('CockpitHeadSpring second-order spring physics stays bounded and responds to gear shifts & G-force', () => {
  const spring = new CockpitHeadSpring();
  const out = createHeadPhysicsOutput();
  const f1Profile = getCockpitProfile(LUXURY_CARS.find((c) => c.modelKey === 'formula-racer')!);
  const execProfile = getCockpitProfile(LUXURY_CARS.find((c) => c.name.includes('Phantom'))!);

  // Trigger an upshift + cornering roll on F1
  spring.step(
    f1Profile,
    {
      dt: 1 / 60,
      speedMs: 55,
      maxSpeedMs: 95,
      lateralSpeed: 4,
      steerAngle: 0.4,
      bodyRoll: 0.08,
      bodyPitch: -0.04,
      rpmNorm: 0.9,
      nitroActive: true,
      drifting: false,
      onKerb: true,
      didShift: true,
      shiftDirection: 1,
      timeSec: 1.0,
    },
    out,
  );
  assert.equal(out.rightPaddlePull > 0.7, true, 'Right upshift paddle should pull immediately on shift');
  assert.equal(out.leftPaddlePull, 0);
  assert.ok(Number.isFinite(out.eyeOffsetX) && Number.isFinite(out.eyeOffsetY) && Number.isFinite(out.apexYawRad));

  // Step 120 frames at steady cornering to verify stability & apex look convergence
  for (let i = 0; i < 120; i++) {
    spring.step(
      f1Profile,
      {
        dt: 1 / 60,
        speedMs: 65,
        maxSpeedMs: 95,
        lateralSpeed: 2,
        steerAngle: 0.35,
        bodyRoll: 0.06,
        bodyPitch: -0.02,
        rpmNorm: 0.75,
        nitroActive: false,
        drifting: false,
        onKerb: false,
        didShift: false,
        shiftDirection: 0,
        timeSec: 1.0 + i / 60,
      },
      out,
    );
  }
  assert.ok(out.apexYawRad > 0.04, 'Look-to-apex yaw should steer into the corner');
  assert.ok(out.rightPaddlePull < 0.05, 'Paddle shifter should spring back to rest');

  // Compare horizon-lock and vibration between F1 and plush Executive
  assert.ok(f1Profile.suspension.omegaN > execProfile.suspension.omegaN);
  assert.ok(f1Profile.suspension.engineVibration > execProfile.suspension.engineVibration);
  assert.ok(getLuxuryCarById('car-001').id === 'car-001');
});
