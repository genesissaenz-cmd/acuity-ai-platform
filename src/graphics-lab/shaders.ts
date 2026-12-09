export const nucleusVertexShader = /* glsl */ `
uniform float uTime;
uniform float uNoiseFrequency;
uniform float uNoiseAmplitude;
uniform float uDisplacementStrength;
uniform float uAnimationSpeed;
uniform float uAnimationIntensity;
uniform float uEnableNoise;
uniform float uEnableDisplacement;
varying vec3 vWorldPosition;
varying vec3 vViewPosition;
varying vec3 vNormal;
varying vec2 vUv;
varying float vDisplacement;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z) * 2.0 - 1.0;
}

float valueNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}

float fieldNoise(vec3 p) {
  float result = 0.0;
  float amplitude = 0.55;
  for (int octave = 0; octave < 4; octave++) {
    result += valueNoise(p) * amplitude;
    p = p * 2.03 + vec3(7.1, 11.7, 5.3);
    amplitude *= 0.48;
  }
  return result;
}

float displacementAt(vec3 p, float time) {
  vec3 q = p * uNoiseFrequency;
  float broad = valueNoise(q + vec3(0.0, time * 0.12, -time * 0.08));
  float detail = valueNoise(q * 2.15 - vec3(time * 0.06, 0.0, time * 0.1));
  return (broad * 0.72 + detail * 0.18) * uNoiseAmplitude * uEnableNoise;
}

void main() {
  vec4 instancePosition = vec4(position, 1.0);
  vec3 objectNormal = normal;
  #ifdef USE_INSTANCING
    instancePosition = instanceMatrix * instancePosition;
    objectNormal = mat3(instanceMatrix) * objectNormal;
  #endif

  vec3 localPosition = instancePosition.xyz;
  vec3 n = normalize(objectNormal);
  float time = uTime * uAnimationSpeed;
  float amount = uEnableDisplacement * uDisplacementStrength;
  float d = displacementAt(localPosition, time) * amount * uAnimationIntensity;
  vec3 displaced = localPosition + n * d;

  // Re-sample along a local tangent frame so the displaced surface keeps coherent lighting.
  vec3 tangent = normalize(cross(n, abs(n.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 bitangent = normalize(cross(n, tangent));
  float epsilon = 0.009;
  float dT = displacementAt(localPosition + tangent * epsilon, time) * amount * uAnimationIntensity;
  float dB = displacementAt(localPosition + bitangent * epsilon, time) * amount * uAnimationIntensity;
  vec3 pT = localPosition + tangent * epsilon + n * dT;
  vec3 pB = localPosition + bitangent * epsilon + n * dB;
  vec3 displacedNormal = amount > 0.00001
    ? normalize(cross(pT - displaced, pB - displaced))
    : n;

  vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
  vec4 viewPosition = viewMatrix * worldPosition;
  vWorldPosition = worldPosition.xyz;
  vViewPosition = viewPosition.xyz;
  vNormal = normalize(mat3(viewMatrix * modelMatrix) * displacedNormal);
  vUv = uv;
  vDisplacement = d;
  gl_Position = projectionMatrix * viewPosition;
}
`;

export const nucleusFragmentShader = /* glsl */ `
uniform float uTime;
uniform float uNoiseFrequency;
uniform float uNoiseAmplitude;
uniform float uFresnelExponent;
uniform float uFresnelIntensity;
uniform float uEmissiveStrength;
uniform float uDetailIntensity;
uniform float uTransparency;
uniform float uEnergyIntensity;
uniform float uAnimationSpeed;
uniform float uAnimationIntensity;
uniform float uMaterialOpacity;
uniform float uLayer;
uniform float uIsCore;
uniform float uMaterialFrom;
uniform float uMaterialTo;
uniform float uMaterialBlend;
uniform float uDirectOutput;
uniform float uEnableNoise;
uniform float uEnableFresnel;
uniform float uEnableDetail;
uniform float uEnableEnergy;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform vec3 uBaseColor;
uniform vec3 uKeyPosition;
uniform vec3 uFillPosition;
uniform vec3 uRimPosition;
uniform vec3 uKeyColor;
uniform vec3 uFillColor;
uniform vec3 uRimColor;
uniform float uKeyPower;
uniform float uFillPower;
uniform float uRimPower;
uniform float uRoughness;
uniform float uMetalness;
varying vec3 vWorldPosition;
varying vec3 vViewPosition;
varying vec3 vNormal;
varying vec2 vUv;
varying float vDisplacement;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z) * 2.0 - 1.0;
}

float valueNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}

float fieldNoise(vec3 p) {
  float result = 0.0;
  float amplitude = 0.55;
  for (int octave = 0; octave < 4; octave++) {
    result += valueNoise(p) * amplitude;
    p = p * 2.03 + vec3(7.1, 11.7, 5.3);
    amplitude *= 0.48;
  }
  return result;
}

float lineField(float value, float width) {
  float d = abs(fract(value) - 0.5);
  return 1.0 - smoothstep(width, width + 0.035, d);
}

vec3 studyColor(float style, vec3 p, float field, float detail, float fresnel, float energy) {
  float broad = smoothstep(-0.38, 0.45, field);
  vec3 midnight = vec3(0.004, 0.010, 0.022);
  vec3 steel = mix(midnight, uSecondaryColor * 1.25, broad * 0.9);
  vec3 color = steel;

  if (style < 0.5) {
    // Neural Filament: a soft traveling current inside a dark, layered field.
    float threadA = lineField(dot(p, vec3(0.83, 1.31, 0.49)) * uNoiseFrequency * 3.4 + field * 1.7, 0.035);
    float threadB = lineField(dot(p, vec3(-0.44, 0.72, 1.24)) * uNoiseFrequency * 2.8 - field * 1.2, 0.024);
    color = mix(steel, uPrimaryColor * 0.7, (threadA * 0.12 + threadB * 0.08) * uEnableDetail);
    color += uPrimaryColor * (threadA * 0.045 + threadB * 0.025) * uEnableDetail;
    color += uSecondaryColor * (detail * 0.09 + broad * 0.08);
    color += uPrimaryColor * energy * 0.48;
    color += uPrimaryColor * fresnel * 0.12;
  } else if (style < 1.5) {
    // Photonic Intelligence: a quiet optical volume with edge-weighted reflected color.
    float caustic = pow(max(0.0, sin((field * 4.8 + dot(p, vec3(0.68, 0.26, 0.92)) * uNoiseFrequency * 1.7))), 5.0);
    vec3 optical = mix(uSecondaryColor * 0.35, uPrimaryColor * 0.8, smoothstep(0.05, 0.72, fresnel));
    color = mix(steel * 0.72, optical, 0.12 + fresnel * 0.2);
    color += optical * caustic * 0.07 * uEnableDetail;
    color += uPrimaryColor * energy * 0.22;
    color += uPrimaryColor * fresnel * 0.18;
  } else {
    // Digital Topology: restrained, accurately spaced contours over a deep substrate.
    vec3 q = p * uNoiseFrequency * 4.6;
    float gridA = lineField(q.x + 0.14 * field, 0.018);
    float gridB = lineField(q.y + 0.11 * field, 0.018);
    float gridC = lineField(q.z - 0.09 * field, 0.018);
    float contours = max(gridA * gridB, max(gridB * gridC, gridA * gridC));
    float nodes = pow(max(0.0, sin(q.x * 1.7 + field * 4.0) * sin(q.y * 1.7) * sin(q.z * 1.7)), 14.0);
    color = mix(steel * 0.72, uSecondaryColor * 0.72, detail * 0.22);
    color += uPrimaryColor * contours * 0.10 * uEnableDetail;
    color += uPrimaryColor * nodes * 0.10 * uEnableDetail;
    color += uPrimaryColor * energy * 0.32;
    color += uPrimaryColor * fresnel * 0.13;
  }

  if (uIsCore > 0.5) {
    float innerVeil = 0.5 + 0.5 * sin(dot(p, vec3(1.4, 0.9, 1.7)) * uNoiseFrequency * 2.0 + field * 3.0);
    float coreWindow = smoothstep(0.55, 0.78, innerVeil + field * 0.12);
    color = mix(vec3(0.0), uSecondaryColor * 0.12, coreWindow);
    color += uPrimaryColor * (energy * 0.5 + fresnel * 0.04);
  }
  return color;
}

vec3 lightContribution(vec3 lightPosition, vec3 lightColor, float power, vec3 normal, vec3 viewDirection) {
  vec3 delta = lightPosition - vViewPosition;
  float distanceToLight = length(delta);
  vec3 lightDirection = normalize(delta);
  float diffuse = max(dot(normal, lightDirection), 0.0);
  vec3 halfVector = normalize(lightDirection + viewDirection);
  float specularPower = mix(56.0, 9.0, clamp(uRoughness, 0.0, 1.0));
  float specular = pow(max(dot(normal, halfVector), 0.0), specularPower);
  float attenuation = 1.0 / (1.0 + 0.09 * distanceToLight + 0.032 * distanceToLight * distanceToLight);
  float metallicLift = mix(0.28, 0.52, clamp(uMetalness, 0.0, 1.0));
  return lightColor * (diffuse * 0.44 + specular * metallicLift) * power * attenuation;
}

float coreAlpha(float fresnel, float field) {
  float membrane = smoothstep(0.28, 0.56, field + 0.35);
  return (0.012 + fresnel * 0.045) * membrane;
}

void main() {
  vec3 p = vWorldPosition;
  float time = uTime * uAnimationSpeed;
  float field = fieldNoise(p * uNoiseFrequency + vec3(0.0, time * 0.07, -time * 0.045)) * uNoiseAmplitude * uEnableNoise;
  float micro = fieldNoise(p * uNoiseFrequency * 5.2 + vec3(time * 0.035, 1.7, 0.0)) * uEnableNoise;
  float detail = clamp(0.5 + micro * 0.42, 0.0, 1.0) * uDetailIntensity * uEnableDetail;
  vec3 normal = normalize(vNormal);
  vec3 viewDirection = normalize(-vViewPosition);
  float facing = max(dot(normal, viewDirection), 0.0);
  float fresnel = pow(1.0 - facing, max(0.2, uFresnelExponent)) * uEnableFresnel;

  float flowA = dot(p, vec3(0.75, 1.17, 0.42)) * uNoiseFrequency * 1.7 + field * 3.0 - time * 0.24 * uAnimationIntensity;
  float flowB = dot(p, vec3(-0.33, 0.58, 1.0)) * uNoiseFrequency * 1.25 - field * 2.2 - time * 0.17 * uAnimationIntensity;
  float currentA = pow(max(0.0, sin(flowA)), 18.0);
  float currentB = pow(max(0.0, sin(flowB)), 22.0);
  float localized = smoothstep(-0.14, 0.24, field + 0.12 * sin(time * 0.18 + p.y * 4.0));
  float energy = (currentA * 0.62 + currentB * 0.38) * localized * uEnergyIntensity * uEnableEnergy;

  vec3 fromColor = studyColor(uMaterialFrom, p, field, detail, fresnel * uFresnelIntensity, energy);
  vec3 toColor = studyColor(uMaterialTo, p, field, detail, fresnel * uFresnelIntensity, energy);
  vec3 surfaceColor = mix(fromColor, toColor, smoothstep(0.0, 1.0, uMaterialBlend));
  vec3 direct = lightContribution(uKeyPosition, uKeyColor, uKeyPower, normal, viewDirection)
    + lightContribution(uFillPosition, uFillColor, uFillPower, normal, viewDirection)
    + lightContribution(uRimPosition, uRimColor, uRimPower, normal, viewDirection);
  float hemispheric = 0.18 + 0.2 * (0.5 + 0.5 * normal.y);
  float edge = fresnel * uFresnelIntensity * 0.16;
  float emission = energy * uEmissiveStrength * (0.24 + 0.22 * detail);
  vec3 color = surfaceColor * (hemispheric + direct * 1.2) + uPrimaryColor * (edge + emission);
  color += uBaseColor * (0.08 + 0.10 * detail);

  float opacity = mix(0.26, 1.0, fresnel * 0.76 + facing * 0.24);
  float depthWeight = smoothstep(0.35, 0.92, clamp(length(vViewPosition) / 8.0, 0.0, 1.0));
  opacity *= uMaterialOpacity * (1.0 - uTransparency * 0.56) * (0.84 + depthWeight * 0.16);
  if (uIsCore > 0.5) opacity *= coreAlpha(fresnel, field);
  gl_FragColor = vec4(color, opacity);
  if (uDirectOutput > 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}
`;
