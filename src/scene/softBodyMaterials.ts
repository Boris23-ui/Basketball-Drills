import * as THREE from 'three';

export interface SoftBodyUniforms {
  uInertia: { value: THREE.Vector3 };
  uBillow: { value: number };
  uTime: { value: number };
  uRipplePhase: { value: number };
  uRippleAmp: { value: number };
}

export type SoftBodyShaderKind = 'skin' | 'skinnedLimb' | 'cloth' | 'hair' | 'ball';

export interface SoftBodyMaterialHandle<T extends THREE.MeshStandardMaterial> {
  material: T;
  uniforms: SoftBodyUniforms;
}

/**
 * Extends a standard PBR material via `onBeforeCompile` with:
 * - Real-time GPU vertex soft-body deformation (muscle/tissue inertia, cloth drape billow, ball ripple)
 * - Anime-human subsurface warmth on skin and crisp cinematic Fresnel silhouette rim lighting
 * Preserves full Three.js PBR lighting, RoomEnvironment IBL, bump maps, and shadows.
 */
export function createSoftBodyMaterial<T extends THREE.MeshStandardMaterial>(
  material: T,
  kind: SoftBodyShaderKind,
  options?: {
    rimColor?: THREE.Color;
    rimStrength?: number;
    sssStrength?: number;
    clothInvertV?: boolean;
  }
): SoftBodyMaterialHandle<T> {
  const uniforms: SoftBodyUniforms = {
    uInertia: { value: new THREE.Vector3() },
    uBillow: { value: 0 },
    uTime: { value: 0 },
    uRipplePhase: { value: 0 },
    uRippleAmp: { value: 0 },
  };

  const rimColor = options?.rimColor ?? new THREE.Color(0xc7dcff);
  const rimStrength = options?.rimStrength ?? (kind === 'skin' ? 0.24 : kind === 'hair' ? 0.34 : 0.16);
  const sssStrength = options?.sssStrength ?? (kind === 'skin' ? 0.14 : 0.0);
  const clothInvert = options?.clothInvertV ? 1.0 : 0.0;

  material.customProgramCacheKey = () => `softbody_${kind}_${clothInvert}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uInertia = uniforms.uInertia;
    shader.uniforms.uBillow = uniforms.uBillow;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uRipplePhase = uniforms.uRipplePhase;
    shader.uniforms.uRippleAmp = uniforms.uRippleAmp;
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uSssStrength = { value: sssStrength };

    const vertexHeader = `
uniform vec3 uInertia;
uniform float uBillow;
uniform float uTime;
uniform float uRipplePhase;
uniform float uRippleAmp;
varying vec3 vSbViewNormal;
varying vec3 vSbViewPos;
`;

    let vertexDeform = '';
    let deformAfterSkinning = false;
    if (kind === 'skin') {
      // Smooth muscle-belly soft-body inertia & subtle volume-preserving radial bulge
      vertexDeform = `
  float belly = sin(clamp(uv.y, 0.0, 1.0) * 3.14159265);
  float radialBulge = 1.0 - clamp(uInertia.y * 2.6, -0.08, 0.08) * belly;
  transformed.xz *= radialBulge;
  transformed += uInertia * (0.38 * belly);
`;
    } else if (kind === 'skinnedLimb') {
      // Two-segment continuous GPU-skinned limb: pinned at proximal (0), joint (0.5), and distal (1.0);
      // organic muscle-belly inertia peaks at mid-thigh/biceps (0.25) and mid-calf/forearm (0.75)
      deformAfterSkinning = true;
      vertexDeform = `
  float limbBelly = abs(sin(clamp(uv.y, 0.0, 1.0) * 6.2831853));
  transformed += uInertia * (0.42 * limbBelly);
`;
    } else if (kind === 'cloth') {
      // Soft-body cloth hem drape: anchored near collar/waistband, free fabric ripples & billows at cuff/hem
      vertexDeform = `
  float hemWeight = ${clothInvert > 0.5 ? 'smoothstep(0.15, 0.95, uv.y)' : 'smoothstep(0.82, 0.04, uv.y)'};
  float angle = atan(position.z, position.x);
  float clothWave = sin(angle * 4.0 + uTime * 7.5) * 0.007 * (0.35 + uBillow * 1.4);
  float billowFlare = 1.0 + (uBillow * 0.11 + clothWave * 2.4) * hemWeight;
  transformed.xz *= billowFlare;
  transformed.x += uInertia.x * (0.95 * hemWeight);
  transformed.z += uInertia.z * (0.95 * hemWeight);
  transformed.y += uInertia.y * (0.45 * hemWeight) + clothWave * hemWeight;
`;
    } else if (kind === 'ball') {
      // Radial soft-body basketball shockwave on floor/hand impact
      vertexDeform = `
  float rDist = length(position.xz);
  float ripple = sin(rDist * 34.0 - uRipplePhase) * 0.0045 * uRippleAmp;
  transformed += normal * ripple;
`;
    }

    shader.vertexShader = vertexHeader + shader.vertexShader;
    if (deformAfterSkinning) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>\n${vertexDeform}`
      );
    } else {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n${vertexDeform}`
      );
    }
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
  vSbViewNormal = normalize(transformedNormal);
  vSbViewPos = -mvPosition.xyz;`
    );

    const fragHeader = `
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform float uSssStrength;
varying vec3 vSbViewNormal;
varying vec3 vSbViewPos;
`;

    // Subtle warm anime-human subsurface wrap + crisp grazing Fresnel silhouette rim highlight
    const fragEnhance = `
  vec3 sbN = normalize(vSbViewNormal);
  vec3 sbV = normalize(vSbViewPos);
  float sbNdotV = clamp(dot(sbN, sbV), 0.0, 1.0);
  float sbRim = pow(1.0 - sbNdotV, 3.8) * uRimStrength;
  float sbHalfWrap = pow(1.0 - sbNdotV, 2.2) * uSssStrength;
  gl_FragColor.rgb += vec3(0.26, 0.09, 0.05) * sbHalfWrap;
  gl_FragColor.rgb += uRimColor * sbRim;
`;

    shader.fragmentShader = fragHeader + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `${fragEnhance}\n#include <dithering_fragment>`
    );
  };

  return { material, uniforms };
}
