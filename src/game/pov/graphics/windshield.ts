/**
 * =============================================================================
 *  POV / JURNAL GRAFIKA KOMPUTER — Kaca Depan: Fresnel Schlick + Sunstrip
 * =============================================================================
 *
 *  Satu quad transparan di depan mata pembalap memberi ilusi kaca laminasi
 *  otomotif yang nyaris tak terlihat saat tegak lurus, tetapi memantulkan
 *  pantulan biru keperakan pada sudut grazing (sudut pandang rendah ke atas).
 *
 *  Referensi teknik:
 *  • SCHLICK FRESNEL APPROXIMATION
 *    Schlick, C., "An Inexpensive BRDF Model for Physically-based Rendering",
 *    Computer Graphics Forum 13(3), 1994 — aproksimasi Fresnel
 *    F(θ) ≈ F0 + (1 − F0)(1 − cosθ)^5, dengan F0 = 0.04 untuk kaca/air
 *    (index of refraction ≈ 1.5). Aproksimasi ini jauh lebih murah dari
 *    persamaan Fresnel lengkap dan menjadi standar industri real-time.
 *
 *  • ANTI-GLARE SUNSTRIP — pita gelap atas kaca (standar mobil balap),
 *    dibuat via smoothstep pada koordinat UV — bukan tekstur tambahan.
 *
 *  • PREMULTIPLIKASI ALPHA HALUS — alpha di-clamp ≤ 0.52 agar jalan tetap
 *    terbaca (legibility), transparansi diaduk tanpa depth-write (hindari
 *  artefak sorting dengan geometri interior).
 */

import * as THREE from 'three';

export interface WindshieldUniforms {
  uSunColor: { value: THREE.Color };
  uTintOpacity: { value: number };
}

/**
 * Schlick Fresnel Windshield Glaze Shader (Schlick 1994).
 * Ultra-light single transparent quad adding authentic curved glass edge reflections,
 * top anti-glare sunstrip band, and subtle corner depth without obscuring the road.
 */
export function createWindshieldShaderMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: WindshieldUniforms;
} {
  const uniforms: WindshieldUniforms = {
    uSunColor: { value: new THREE.Color(0xffd2a6) },
    uTintOpacity: { value: 0.24 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vViewNorm;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vViewNorm = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vViewNorm;
      varying vec3 vViewPos;
      uniform vec3 uSunColor;
      uniform float uTintOpacity;

      void main() {
        vec3 nDir = normalize(vViewNorm);
        vec3 vDir = normalize(vViewPos);
        float ndotv = clamp(abs(dot(nDir, vDir)), 0.0, 1.0);
        // Schlick Fresnel F0 = 0.04 for automotive laminated glass
        float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 5.0);

        // Top anti-glare motorsport/luxury windshield tint strip
        float sunStrip = smoothstep(0.84, 0.985, vUv.y);
        // Subtle diagonal glass specular reflection near upper corners
        float cornerMask = smoothstep(0.28, 0.52, abs(vUv.x - 0.5)) * smoothstep(0.35, 0.9, vUv.y);
        float sheen = (fresnel * 0.42 + cornerMask * 0.14);

        vec3 glassCol = mix(uSunColor * 0.72 + vec3(0.18, 0.24, 0.34), vec3(0.03, 0.05, 0.09), sunStrip);
        float alpha = clamp(sheen * uTintOpacity + sunStrip * 0.46, 0.0, 0.52);
        gl_FragColor = vec4(glassCol, alpha);
      }
    `,
  });

  return { material, uniforms };
}
